import { Cell, Fixture, Robot, WeldBead, WeldingProgram, OperationStep } from '../models/types.js';
import { PanasonicCsvWriter } from './csv-writer.js';
import { EquipmentManager } from './equipment-manager.js';
import { ShopFloorStateManager } from './state-manager.js';

export interface SimulationCallbacks {
  onStep?: (data: any) => void;
  onBeadComplete?: (bead: WeldBead, fixture: Fixture, robot: Robot) => void;
  onFixtureComplete?: (fixture: Fixture) => void;
  onStepComplete?: (step: OperationStep, cell: Cell) => void;
  onCellComplete?: (cell: Cell) => void;
  onFault?: (error: Error, cellId: string, fixtureId?: string) => void;
  queueId?: string;
}

export class StopRequestedError extends Error {
  constructor(message: string = 'Production stopped by operator') {
    super(message);
    this.name = 'StopRequestedError';
  }
}

interface ActiveJob {
  runId: number;
  abortController: AbortController;
  isRunning: boolean;
  stopRequested: boolean;
  safeReleaseEquipment: () => void;
}

export class WeldingSimulationEngine {
  private activeJobs: Map<string, ActiveJob> = new Map();
  private runCounter: number = 0;
  private speedMultiplier: number = 1.0;

  constructor(
    private stateManager: ShopFloorStateManager,
    private equipmentManager: EquipmentManager,
    private csvWriter: PanasonicCsvWriter
  ) {}

  public setSpeedMultiplier(mult: number) {
    this.speedMultiplier = mult;
  }

  public isCellSimulating(cellId: string): boolean {
    const job = this.activeJobs.get(cellId);
    return !!(job && job.isRunning);
  }

  public getEquipmentManager(): EquipmentManager {
    return this.equipmentManager;
  }

  /**
   * Executes a complete cell simulation run through its assigned fixtures, programs, and beads.
   * If targetFixtureId is specified, only that fixture's assignment is executed.
   */
  public async executeCell(cellId: string, callbacks: SimulationCallbacks = {}, targetFixtureId?: string): Promise<boolean> {
    const cell = this.stateManager.getCellById(cellId);
    if (!cell) {
      throw new Error(`Cell '${cellId}' not found.`);
    }

    if (this.isCellSimulating(cellId)) {
      throw new Error(`Cell '${cellId}' is already actively simulating.`);
    }

    if (cell.status === 'Faulted') {
      throw new Error(`Cannot start Cell '${cellId}': Cell is in Faulted state (${cell.faultMessage || 'Interlock'}).`);
    }

    const faultedFixture = cell.fixtures.find(f => f.status === 'Faulted');
    if (faultedFixture) {
      throw new Error(`Cannot start Cell '${cellId}': Fixture '${faultedFixture.name}' is Faulted (${faultedFixture.faultMessage || 'Faulted'}).`);
    }

    const faultedRobot = cell.robots.find(r => r.status === 'Faulted');
    if (faultedRobot) {
      throw new Error(`Cannot start Cell '${cellId}': Robot '${faultedRobot.name}' is Faulted (${faultedRobot.faultMessage || 'Faulted'}).`);
    }

    // Bug 4 reset: At the start of every executeCell, reset:
    // bead.status='Pending', fixture.progressPct=0, fixture.currentBeadIndex=0, faultMessage cleared on fixtures and robots, robot.arcOn=false.
    for (const prog of cell.programs) {
      for (const sub of prog.subPrograms) {
        for (const bead of sub.beads) {
          bead.status = 'Pending';
        }
      }
    }
    for (const f of cell.fixtures) {
      f.progressPct = 0;
      f.currentBeadIndex = 0;
      f.faultMessage = undefined;
    }
    for (const r of cell.robots) {
      r.faultMessage = undefined;
      r.arcOn = false;
    }
    cell.faultMessage = undefined;

    // Track execution run and release idempotency
    const runId = ++this.runCounter;
    let equipmentReleased = false;

    const safeReleaseEquipment = () => {
      if (equipmentReleased) return;
      equipmentReleased = true;
      const currentJob = this.activeJobs.get(cellId);
      if (!currentJob || currentJob.runId === runId) {
        this.equipmentManager.releaseEquipmentForCell(cellId);
      }
    };

    // Determine execution steps: use configured operationSequence if present, otherwise fallback to assignments
    const hasSequence = Array.isArray(cell.operationSequence) && cell.operationSequence.length > 0;
    let executionSteps: OperationStep[] = hasSequence
      ? [...cell.operationSequence!]
      : cell.assignments.map((a, idx) => ({
          id: `STEP-${idx + 1}`,
          stepNumber: idx + 1,
          name: `Operation Step ${idx + 1}`,
          fixtureId: a.fixtureId,
          robotIds: a.robotIds,
          programId: a.programId,
          status: 'Pending'
        }));

    if (targetFixtureId) {
      executionSteps = executionSteps.filter(s => s.fixtureId === targetFixtureId);
      if (executionSteps.length === 0) {
        const assign = cell.assignments.find(a => a.fixtureId === targetFixtureId);
        if (assign) {
          executionSteps = [{
            id: `STEP-TARGET-${targetFixtureId}`,
            stepNumber: 1,
            name: `Targeted Step for ${targetFixtureId}`,
            fixtureId: assign.fixtureId,
            robotIds: assign.robotIds,
            programId: assign.programId,
            status: 'Pending'
          }];
        } else {
          throw new Error(`Fixture '${targetFixtureId}' is not assigned in Cell '${cellId}'.`);
        }
      }
    }

    if (executionSteps.length === 0) {
      throw new Error(`Cell '${cellId}' has no operation sequence steps or assignments to execute.`);
    }

    const activeFixtureIds = new Set(executionSteps.map(s => s.fixtureId));
    const activeRobotIds = new Set(executionSteps.flatMap(s => s.robotIds));

    // 1. Reserve equipment
    const robotIds = targetFixtureId ? Array.from(activeRobotIds) : cell.robots.map(r => r.id);
    const fixtureIds = targetFixtureId ? Array.from(activeFixtureIds) : cell.fixtures.map(f => f.id);
    this.equipmentManager.reserveEquipmentForCell(cellId, robotIds, fixtureIds);

    // Setup abort controller
    const abortCtrl = new AbortController();
    const job: ActiveJob = {
      runId,
      abortController: abortCtrl,
      isRunning: true,
      stopRequested: false,
      safeReleaseEquipment
    };
    this.activeJobs.set(cellId, job);

    // Mark cell as Running
    this.stateManager.updateCellStatus(cellId, 'Running');
    const runStartedAt = new Date().toISOString();

    let historyRecorded = false;
    const recordRunHistory = (status: 'Completed' | 'Faulted' | 'Stopped', faultReason?: string) => {
      if (historyRecorded) return;
      historyRecorded = true;

      const stepBeads = executionSteps.flatMap(step => {
        const prog = cell.programs.find(p => p.id === step.programId);
        return prog ? prog.subPrograms.flatMap(sp => sp.beads) : [];
      });
      const allProgBeads = cell.programs.flatMap(p => p.subPrograms.flatMap(s => s.beads));
      const targetBeads = stepBeads.length > 0 ? stepBeads : allProgBeads;
      const totalBeads = targetBeads.length;
      const completedBeads = targetBeads.filter(b => b.status === 'Completed').length;
      const workpieceSerials = cell.fixtures
        .filter(f => activeFixtureIds.has(f.id))
        .map(f => f.currentJobWorkSN)
        .filter((s): s is string => !!s);
      const csvFiles = this.csvWriter.getMetadataByCell(cellId);

      this.stateManager.recordHistory({
        id: `HIST-${runId}-${Date.now()}`,
        ...(callbacks.queueId ? { queueId: callbacks.queueId } : {}),
        cellId,
        cellName: cell.name,
        status,
        startedAt: runStartedAt,
        completedAt: new Date().toISOString(),
        totalBeads,
        completedBeads,
        workpieceSerials,
        csvFilesCount: csvFiles.length,
        ...(faultReason ? { faultReason } : {})
      });
    };

    /**
     * Build the set of robot IDs that actually receive at least one bead.
     * Bead i is assigned to robots[i % robotCount] within each step's robot list.
     * A robot has work only if it appears in that modulo split for at least one bead.
     */
    const workingRobotIds = new Set<string>();
    for (const step of executionSteps) {
      const prog = cell.programs.find(p => p.id === step.programId);
      if (!prog) continue;
      const beadCount = prog.subPrograms.reduce((n, sp) => n + sp.beads.length, 0);
      const stepRobots = cell.robots.filter(r => step.robotIds.includes(r.id));
      const rc = stepRobots.length;
      if (rc === 0) continue;
      for (let i = 0; i < beadCount; i++) {
        workingRobotIds.add(stepRobots[i % rc].id);
      }
    }
    // Fallback: if somehow no beads computed, treat all step-assigned robots as working
    if (workingRobotIds.size === 0) {
      executionSteps.flatMap(s => s.robotIds).forEach(id => workingRobotIds.add(id));
    }

    // Per-controller Work S/N for this run (plain number starting at 2510, shared across all beads of the run)
    const robotWorkSNs = new Map<string, string>();
    for (const r of cell.robots) {
      if (workingRobotIds.has(r.id)) {
        robotWorkSNs.set(r.id, String(this.csvWriter.getCurrentWorkSN(r.controllerSerialNumber)));
      }
    }
    const primaryWorkingRobot = cell.robots.find(r => workingRobotIds.has(r.id));
    const primaryWorkSN = primaryWorkingRobot ? robotWorkSNs.get(primaryWorkingRobot.id) : undefined;

    for (const r of cell.robots) {
      if (activeRobotIds.size === 0 || activeRobotIds.has(r.id)) {
        r.status = 'Running';
      } else {
        r.status = 'Ready';
      }
    }
    for (const f of cell.fixtures) {
      if (activeFixtureIds.has(f.id)) {
        f.status = 'Running';
        f.progressPct = 0;
        f.currentBeadIndex = 0;
        f.currentJobWorkSN = primaryWorkSN || '2510';
      } else {
        f.status = 'Ready';
        f.progressPct = 0;
      }
    }

    // Log OPREVLOG only for robots that have welding work in this run
    for (const r of cell.robots) {
      if (!workingRobotIds.has(r.id)) continue;
      await this.csvWriter.writeOprevlog(
        r.controllerSerialNumber,
        cellId,
        'First time program start',
        'Automatic cell production started',
        `Cell: ${cell.name}`,
        {
          workSN: robotWorkSNs.get(r.id),
          program: 'MASTER',
          runningOnPosition: 'Begin',
          logPosition: 'Begin'
        }
      );
    }

    try {
      // Initialize all step statuses
      for (const step of executionSteps) {
        step.status = 'Pending';
      }

      // Execute each operation step in the configured order
      for (let stepIdx = 0; stepIdx < executionSteps.length; stepIdx++) {
        if (abortCtrl.signal.aborted) {
          if (job.stopRequested || abortCtrl.signal.reason instanceof StopRequestedError || abortCtrl.signal.reason?.name === 'StopRequestedError') {
            throw new StopRequestedError('Production stopped by operator');
          }
          throw abortCtrl.signal.reason || new Error('Simulation aborted.');
        }

        const step = executionSteps[stepIdx];
        step.status = 'Running';

        const fixture = cell.fixtures.find(f => f.id === step.fixtureId);
        const program = cell.programs.find(p => p.id === step.programId);
        const assignedRobots = cell.robots.filter(r => step.robotIds.includes(r.id));

        if (!fixture || !program) {
          step.status = 'Faulted';
          throw new Error(`Step ${step.stepNumber || stepIdx + 1} configuration invalid: Fixture '${step.fixtureId}' or Program '${step.programId}' not found.`);
        }

        // Configure fixture context for this step
        fixture.currentProgramId = program.id;
        fixture.assignedRobotIds = step.robotIds;
        fixture.status = 'Running';
        fixture.progressPct = 0;

        await this.executeFixtureProgram(cell, fixture, program, assignedRobots, abortCtrl.signal, {
          ...callbacks,
          onStep: (stepData) => {
            callbacks.onStep?.({
              ...stepData,
              currentStepNumber: step.stepNumber || stepIdx + 1,
              totalSteps: executionSteps.length,
              stepName: step.name || `Step ${stepIdx + 1}`,
              stepId: step.id
            });
          }
        }, workingRobotIds, robotWorkSNs);

        step.status = 'Completed';
        callbacks.onStepComplete?.(step, cell);
      }

      // All steps completed successfully: mark active fixtures completed and all robots done
      for (const f of cell.fixtures) {
        if (activeFixtureIds.has(f.id)) {
          f.status = 'Completed';
          f.progressPct = 100;
        } else {
          f.status = 'Ready';
        }
      }

      for (const r of cell.robots) {
        r.status = 'Done';
        r.arcOn = false;
        if (workingRobotIds.has(r.id)) {
          await this.csvWriter.writeOprevlog(
            r.controllerSerialNumber,
            cellId,
            'Program normal termination',
            'Cell production run successfully completed',
            '',
            {
              workSN: robotWorkSNs.get(r.id),
              program: 'MASTER',
              runningOnPosition: 'Begin',
              logPosition: 'End'
            }
          );
          this.csvWriter.incrementWorkSN(r.controllerSerialNumber);
        }
      }

      this.stateManager.updateCellStatus(cellId, 'Completed');
      callbacks.onCellComplete?.(cell);

      // Bug 8: Record production history for Completed runs
      recordRunHistory('Completed');

      return true;

    } catch (err: any) {
      const isStop =
        err instanceof StopRequestedError ||
        err?.name === 'StopRequestedError' ||
        job?.stopRequested ||
        abortCtrl.signal.reason instanceof StopRequestedError ||
        abortCtrl.signal.reason?.name === 'StopRequestedError' ||
        err?.message === 'Production stopped by operator' ||
        err?.message === 'Simulation stopped by operator.' ||
        err?.message === 'Simulation stopped during weld bead.' ||
        err?.message === 'Simulation aborted by operator.';

      if (isStop) {
        this.stateManager.updateCellStatus(cellId, 'Stopped', 'Production stopped by operator');
        for (const f of cell.fixtures) {
          f.status = 'Stopped';
        }
        for (const r of cell.robots) {
          r.status = 'Stopped';
          r.arcOn = false;
          if (workingRobotIds.has(r.id)) {
            await this.csvWriter.writeOprevlog(
              r.controllerSerialNumber,
              cellId,
              'Program forced termination',
              'Production stopped by operator',
              '',
              {
                workSN: robotWorkSNs.get(r.id),
                program: 'MASTER',
                error: 'Production stopped by operator',
                runningOnPosition: 'Begin',
                logPosition: 'End'
              }
            );
          }
        }
        // Bug 8: Record production history for Stopped runs
        recordRunHistory('Stopped');
        throw new StopRequestedError('Production stopped by operator');
      }

      const errMsg = err.message || 'Unknown simulation fault';
      this.stateManager.updateCellStatus(cellId, 'Faulted', errMsg);
      for (const f of cell.fixtures) {
        if (f.status === 'Running') {
          f.status = 'Faulted';
          f.faultMessage = errMsg;
        }
      }
      for (const r of cell.robots) {
        r.status = 'Faulted';
        r.arcOn = false;
        r.faultMessage = errMsg;
        if (workingRobotIds.has(r.id)) {
          await this.csvWriter.writeOprevlog(
            r.controllerSerialNumber,
            cellId,
            'Program forced termination',
            `Production faulted: ${errMsg}`,
            '',
            {
              workSN: robotWorkSNs.get(r.id),
              program: 'MASTER',
              error: errMsg,
              runningOnPosition: 'Begin',
              logPosition: 'End'
            }
          );
        }
      }
      callbacks.onFault?.(err, cellId);

      // Bug 8: Record production history for Faulted runs
      recordRunHistory('Faulted', errMsg);

      throw err;
    } finally {
      safeReleaseEquipment();
      const currentJob = this.activeJobs.get(cellId);
      if (currentJob && currentJob.runId === runId) {
        currentJob.isRunning = false;
        this.activeJobs.delete(cellId);
      }
    }
  }

  private async executeFixtureProgram(
    cell: Cell,
    fixture: Fixture,
    program: WeldingProgram,
    robots: Robot[],
    abortSignal: AbortSignal,
    callbacks: SimulationCallbacks,
    workingRobotIds: Set<string>,
    robotWorkSNs: Map<string, string>
  ): Promise<void> {
    const allBeads: { subId: string; bead: WeldBead }[] = [];
    for (const sub of program.subPrograms) {
      for (const bead of sub.beads) {
        allBeads.push({ subId: sub.id, bead });
      }
    }

    fixture.totalBeads = allBeads.length;
    for (const b of allBeads) {
      b.bead.status = 'Pending';
    }
    const workSN = fixture.currentJobWorkSN || '2510';

    const robotCount = robots.length;
    let activeSubId: string | null = null;
    let callIdx = 0;

    for (let i = 0; i < allBeads.length; i++) {
      if (abortSignal.aborted) {
        if (abortSignal.reason instanceof StopRequestedError || abortSignal.reason?.name === 'StopRequestedError') {
          throw new StopRequestedError('Production stopped by operator');
        }
        throw abortSignal.reason || new Error('Simulation stopped by operator.');
      }

      const { subId, bead } = allBeads[i];
      if (subId !== activeSubId) {
        if (activeSubId !== null) {
          for (const r of robots) {
            if (!workingRobotIds.has(r.id)) continue;
            await this.csvWriter.writeOprevlog(
              r.controllerSerialNumber,
              cell.id,
              'Called program normal termination',
              `Sub-program ${activeSubId} completed`,
              '',
              {
                workSN: robotWorkSNs.get(r.id) || workSN,
                program: activeSubId,
                runningOnPosition: `CALL${callIdx}-Begin`,
                logPosition: `CALL${callIdx}-End`
              }
            );
          }
        }
        activeSubId = subId;
        callIdx += 1;
        for (const r of robots) {
          if (!workingRobotIds.has(r.id)) continue;
          await this.csvWriter.writeOprevlog(
            r.controllerSerialNumber,
            cell.id,
            'Called program start',
            `Sub-program ${subId} started`,
            '',
            {
              workSN: robotWorkSNs.get(r.id) || workSN,
              program: subId,
              runningOnPosition: `CALL${callIdx}-Begin`,
              logPosition: `CALL${callIdx}-Begin`
            }
          );
        }
      }
      fixture.currentBeadIndex = i + 1;
      fixture.currentSubProgramId = subId;
      bead.status = 'Welding';

      // Split beads between robots (bead index i goes to robot i % robotCount)
      const activeRobot = robotCount > 0 ? robots[i % robotCount] : undefined;

      // Update arcOn, telemetry and currentBead only for the robot that is welding that bead
      for (const r of robots) {
        if (r === activeRobot) {
          r.arcOn = true;
          r.currentFixtureId = fixture.id;
          r.currentBead = bead.beadNumber;
        } else {
          r.arcOn = false;
        }
      }

      // Record bead start time before the 100 ms loop begins
      const beadStartTime = new Date();

      // Simulate bead progress over duration
      const durationMs = Math.max(10, (bead.durationSeconds * 1000) / this.speedMultiplier);
      const stepIntervalMs = Math.max(5, Math.min(100, Math.round(durationMs / 5)));
      const steps = Math.max(2, Math.round(durationMs / stepIntervalMs));

      for (let s = 1; s <= steps; s++) {
        if (abortSignal.aborted) {
          if (abortSignal.reason instanceof StopRequestedError || abortSignal.reason?.name === 'StopRequestedError') {
            throw new StopRequestedError('Production stopped by operator');
          }
          throw abortSignal.reason || new Error('Simulation stopped during weld bead.');
        }

        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => {
            abortSignal.removeEventListener('abort', onAbort);
            resolve();
          }, stepIntervalMs);
          const onAbort = () => {
            clearTimeout(timer);
            abortSignal.removeEventListener('abort', onAbort);
            if (abortSignal.reason instanceof StopRequestedError || abortSignal.reason?.name === 'StopRequestedError') {
              reject(new StopRequestedError('Production stopped by operator'));
            } else {
              reject(abortSignal.reason || new Error('Simulation stopped.'));
            }
          };
          if (abortSignal.aborted) {
            onAbort();
          } else {
            abortSignal.addEventListener('abort', onAbort, { once: true });
          }
        });

        const beadProgressFraction = s / steps;
        const overallProgress = ((i + beadProgressFraction) / allBeads.length) * 100;
        fixture.progressPct = Math.round(overallProgress);

        // Update robot telemetry only for the robot that is welding that bead
        if (activeRobot) {
          activeRobot.liveTelemetry = {
            current: bead.targetCurrent + (Math.random() - 0.5) * 4,
            voltage: bead.targetVoltage + (Math.random() - 0.5) * 0.8,
            wireFeed: bead.wireFeedRate + (Math.random() - 0.5) * 0.2,
            gasFlow: bead.gasFlowRate + (Math.random() - 0.5) * 0.1,
            motorTorque: 45 + Math.random() * 10,
            temperature: 52 + (s * 0.2)
          };
        }

        callbacks.onStep?.({
          cellId: cell.id,
          fixtureId: fixture.id,
          robotId: activeRobot?.id,
          beadNumber: bead.beadNumber,
          stepProgressPct: fixture.progressPct,
          telemetry: activeRobot?.liveTelemetry
        });
      }

      // Bead completed
      const beadEndTime = new Date();
      bead.status = 'Completed';
      bead.actualCurrent = bead.targetCurrent + (Math.random() - 0.5) * 2;
      bead.actualVoltage = bead.targetVoltage + (Math.random() - 0.5) * 0.4;

      // Arc off and generate CSV files only for the active welding robot
      if (activeRobot) {
        activeRobot.arcOn = false;
        const robotWorkSN = robotWorkSNs.get(activeRobot.id) || workSN;

        // Generate Panasonic Waveform File (1 per bead per controller)
        const wfFile = await this.csvWriter.writeWaveform(
          activeRobot.controllerSerialNumber,
          cell.id,
          activeRobot.model,
          robotWorkSN,
          program.id,
          subId,
          bead,
          beadStartTime,
          beadEndTime
        );
        bead.waveformFile = wfFile;

        // Write WELDEVLOG row
        await this.csvWriter.writeWeldevlog(
          activeRobot.controllerSerialNumber,
          cell.id,
          robotWorkSN,
          program.id,
          subId,
          bead,
          'OK'
        );

        callbacks.onBeadComplete?.(bead, fixture, activeRobot);
      }
    }

    if (activeSubId !== null) {
      for (const r of robots) {
        if (!workingRobotIds.has(r.id)) continue;
        await this.csvWriter.writeOprevlog(
          r.controllerSerialNumber,
          cell.id,
          'Called program normal termination',
          `Sub-program ${activeSubId} completed`,
          '',
          {
            workSN: robotWorkSNs.get(r.id) || workSN,
            program: activeSubId,
            runningOnPosition: `CALL${callIdx}-Begin`,
            logPosition: `CALL${callIdx}-End`
          }
        );
      }
    }

    // Ensure all assigned robots have arc off when fixture completes
    for (const r of robots) {
      r.arcOn = false;
    }

    fixture.status = 'Completed';
    fixture.progressPct = 100;
    callbacks.onFixtureComplete?.(fixture);
  }

  public stopCell(cellId: string): void {
    const job = this.activeJobs.get(cellId);
    const cell = this.stateManager.getCellById(cellId);
    if (cell) {
      this.stateManager.updateCellStatus(cellId, 'Stopped', 'Production stopped by operator');
      for (const f of cell.fixtures) {
        f.status = 'Stopped';
      }
      for (const r of cell.robots) {
        r.status = 'Stopped';
        r.arcOn = false;
      }
    }

    if (job) {
      job.stopRequested = true;
      job.isRunning = false;
      job.abortController.abort(new StopRequestedError('Production stopped by operator'));
      job.safeReleaseEquipment();
    } else {
      this.equipmentManager.releaseEquipmentForCell(cellId);
    }
  }

  public injectFault(cellId: string, fixtureId?: string, reason: string = 'Injected E-STOP / Arc Loss Fault'): void {
    const job = this.activeJobs.get(cellId);
    const cell = this.stateManager.getCellById(cellId);
    if (cell) {
      this.stateManager.updateCellStatus(cellId, 'Faulted', reason);
      if (fixtureId) {
        const fixture = cell.fixtures.find(f => f.id === fixtureId);
        if (fixture) {
          fixture.status = 'Faulted';
          fixture.faultMessage = reason;
        }
      }
      for (const r of cell.robots) {
        r.status = 'Faulted';
        r.arcOn = false;
        r.faultMessage = reason;
      }
    }

    if (job) {
      job.isRunning = false;
      job.abortController.abort(new Error(reason));
      job.safeReleaseEquipment();
    } else {
      this.equipmentManager.releaseEquipmentForCell(cellId);
    }
  }

  public clearFault(cellId: string): void {
    if (this.isCellSimulating(cellId)) {
      throw new Error(`Cannot clear fault on Cell '${cellId}': Cell is currently actively simulating.`);
    }

    const cell = this.stateManager.getCellById(cellId);
    if (!cell) return;

    this.stateManager.updateCellStatus(cellId, 'Ready');
    cell.faultMessage = undefined;

    for (const f of cell.fixtures) {
      if (f.status === 'Faulted') {
        f.status = 'Ready';
      }
      f.faultMessage = undefined;
      const eq = this.equipmentManager.getEquipmentById(f.id);
      if (eq && eq.availability === 'Faulted') {
        this.equipmentManager.setEquipmentStatus(f.id, 'Available');
      }
    }

    for (const r of cell.robots) {
      if (r.status === 'Faulted') {
        r.status = 'Ready';
      }
      r.faultMessage = undefined;
      r.arcOn = false;
      const eq = this.equipmentManager.getEquipmentById(r.id);
      if (eq && eq.availability === 'Faulted') {
        this.equipmentManager.setEquipmentStatus(r.id, 'Available');
      }
    }

    this.stateManager.logEvent('info', `Fault cleared for Cell '${cellId}'. Equipment reset to Ready.`, cellId);
  }
}
