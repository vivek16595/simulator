import { describe, it, expect, beforeEach, beforeAll, afterAll, vi } from 'vitest';
import { ShopFloorStateManager } from '../services/state-manager.js';
import { EquipmentManager } from '../services/equipment-manager.js';
import { PanasonicCsvWriter } from '../services/csv-writer.js';
import { WeldingSimulationEngine } from '../services/simulation-engine.js';
import { ProductionQueueEngine } from '../services/queue-engine.js';
import { WampClientService } from '../services/wamp-client.js';
import { buildApp } from '../server.js';
import { Cell } from '../models/types.js';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('Welding Shop-Floor Simulator - Acceptance Test Suite', () => {
  let stateManager: ShopFloorStateManager;
  let equipmentManager: EquipmentManager;
  let csvWriter: PanasonicCsvWriter;
  let simulationEngine: WeldingSimulationEngine;
  let queueEngine: ProductionQueueEngine;
  let wampClient: WampClientService;
  let testOutputDir: string;
  let tempRootDir: string;

  beforeAll(() => {
    tempRootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'parasonic-test-'));
  });

  afterAll(() => {
    fs.rmSync(tempRootDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    testOutputDir = path.join(tempRootDir, `run-${Date.now()}`);
    stateManager = new ShopFloorStateManager();
    equipmentManager = new EquipmentManager();
    csvWriter = new PanasonicCsvWriter(testOutputDir);
    wampClient = new WampClientService();
    simulationEngine = new WeldingSimulationEngine(stateManager, equipmentManager, csvWriter);
    // Speed up simulation time for deterministic fast tests
    simulationEngine.setSpeedMultiplier(100.0);
    queueEngine = new ProductionQueueEngine(stateManager, simulationEngine, csvWriter);
  });

  // Scenario 1: Create a cell with new robots and fixtures
  it('Scenario 1: Creates a cell with new robots and fixtures', () => {
    const newCell: Cell = {
      id: 'CELL-NEW-01',
      name: 'Custom Fabricator Cell',
      description: 'Newly fabricated cell with fresh robots',
      status: 'Ready',
      robots: [
        {
          id: 'ROBOT-CUSTOM-01',
          name: 'Custom Arm 1',
          controllerSerialNumber: 'SN-CUSTOM-1001',
          model: 'Panasonic TM-1400',
          cellId: 'CELL-NEW-01',
          status: 'Ready',
          arcOn: false
        }
      ],
      fixtures: [
        {
          id: 'FIX-CUSTOM-01',
          name: 'Custom Bed 1',
          cellId: 'CELL-NEW-01',
          status: 'Ready',
          assignedRobotIds: ['ROBOT-CUSTOM-01'],
          currentBeadIndex: 0,
          totalBeads: 1,
          progressPct: 0
        }
      ],
      programs: [
        {
          id: 'PRG-CUSTOM-01',
          name: 'Simple Flange Program',
          workpieceType: 'Plate',
          subPrograms: [
            {
              id: 'SUB-1',
              name: 'Seam 1',
              description: 'Linear fillet',
              beads: [
                {
                  beadNumber: 1,
                  targetCurrent: 180,
                  targetVoltage: 22,
                  travelSpeed: 40,
                  wireFeedRate: 7.0,
                  gasFlowRate: 14.0,
                  durationSeconds: 0.1,
                  lengthMm: 50,
                  status: 'Pending'
                }
              ]
            }
          ]
        }
      ],
      assignments: [
        {
          fixtureId: 'FIX-CUSTOM-01',
          robotIds: ['ROBOT-CUSTOM-01'],
          programId: 'PRG-CUSTOM-01'
        }
      ],
      createdAt: new Date().toISOString()
    };

    const created = stateManager.createCell(newCell);
    expect(created.id).toBe('CELL-NEW-01');
    expect(created.status).toBe('Ready');
    expect(stateManager.getCellById('CELL-NEW-01')).toBeDefined();
  });

  // Scenario 2: Create a cell using compatible existing equipment
  it('Scenario 2: Creates a cell using compatible existing equipment from registry', () => {
    const existingRobot = equipmentManager.getEquipmentById('R3');
    const existingFixture = equipmentManager.getEquipmentById('F3');
    expect(existingRobot).toBeDefined();
    expect(existingFixture).toBeDefined();

    const reuseCell: Cell = {
      id: 'CELL-REUSE-02',
      name: 'Reused Heavy Duty Cell',
      description: 'Cell built reusing idle physical equipment',
      status: 'Ready',
      robots: [
        {
          id: existingRobot!.id,
          name: existingRobot!.name,
          controllerSerialNumber: existingRobot!.controllerSerialNumber!,
          model: existingRobot!.model!,
          cellId: 'CELL-REUSE-02',
          status: 'Ready',
          arcOn: false
        }
      ],
      fixtures: [
        {
          id: existingFixture!.id,
          name: existingFixture!.name,
          cellId: 'CELL-REUSE-02',
          status: 'Ready',
          assignedRobotIds: [existingRobot!.id],
          currentBeadIndex: 0,
          totalBeads: 1,
          progressPct: 0
        }
      ],
      programs: [
        {
          id: 'PRG-HEAVY-01',
          name: 'Heavy Plate Program',
          workpieceType: 'Heavy Plate',
          subPrograms: [
            {
              id: 'SUB-1',
              name: 'Root',
              description: 'Root pass',
              beads: [
                {
                  beadNumber: 1,
                  targetCurrent: 200,
                  targetVoltage: 24,
                  travelSpeed: 45,
                  wireFeedRate: 8,
                  gasFlowRate: 15,
                  durationSeconds: 0.1,
                  lengthMm: 80,
                  status: 'Pending'
                }
              ]
            }
          ]
        }
      ],
      assignments: [
        {
          fixtureId: existingFixture!.id,
          robotIds: [existingRobot!.id],
          programId: 'PRG-HEAVY-01'
        }
      ],
      createdAt: new Date().toISOString()
    };

    const created = stateManager.createCell(reuseCell);
    expect(created.id).toBe('CELL-REUSE-02');
    expect(created.status).toBe('Ready');
  });

  // Scenario 3: Reject duplicate cell IDs
  it('Scenario 3: Rejects duplicate cell IDs', () => {
    const cell1 = stateManager.getCellById('CELL-01');
    expect(() => {
      stateManager.createCell({ ...cell1!, name: 'Duplicate Name' });
    }).toThrow(/already exists/i);
  });

  // Scenario 4: Reject invalid robot, fixture, or program assignments
  it('Scenario 4: Rejects or sets Draft when cell assignments are invalid', () => {
    const invalidCell: Cell = {
      id: 'CELL-INVALID-04',
      name: 'Unassigned Cell',
      description: 'Missing fixture assignments',
      status: 'Ready',
      robots: [],
      fixtures: [],
      programs: [],
      assignments: [],
      createdAt: new Date().toISOString()
    };

    const created = stateManager.createCell(invalidCell);
    expect(created.status).toBe('Draft'); // Must not be considered Ready
  });

  // Scenario 5: Prevent one physical robot from running in two cells simultaneously
  it('Scenario 5: Prevents one physical robot from running in two cells simultaneously', () => {
    equipmentManager.reserveEquipmentForCell('CELL-01', ['R1'], ['F1']);

    // Attempting to reserve R1 for another cell simultaneously must throw
    expect(() => {
      equipmentManager.reserveEquipmentForCell('CELL-02', ['R1'], ['F2']);
    }).toThrow(/currently actively locked/i);

    // After release, it can be acquired
    equipmentManager.releaseEquipmentForCell('CELL-01');
    expect(() => {
      equipmentManager.reserveEquipmentForCell('CELL-02', ['R1'], ['F2']);
    }).not.toThrow();
  });

  // Scenario 6 & 8: Execute Cell A completely before Cell B starts
  it('Scenario 6 & 8: Executes Cell A completely before Cell B starts and verifies sequential execution', async () => {
    // Setup Cell B
    const cellB: Cell = {
      id: 'CELL-02',
      name: 'Secondary Cell B',
      description: 'Cell B',
      status: 'Ready',
      robots: [
        {
          id: 'ROBOT-B-01',
          name: 'Robot B1',
          controllerSerialNumber: 'SN-B-01',
          model: 'Panasonic TM-1400',
          cellId: 'CELL-02',
          status: 'Ready',
          arcOn: false
        }
      ],
      fixtures: [
        {
          id: 'FIX-B-01',
          name: 'Fixture B1',
          cellId: 'CELL-02',
          status: 'Ready',
          assignedRobotIds: ['ROBOT-B-01'],
          currentBeadIndex: 0,
          totalBeads: 1,
          progressPct: 0
        }
      ],
      programs: [
        {
          id: 'PRG-B-01',
          name: 'Program B',
          workpieceType: 'Box',
          subPrograms: [
            {
              id: 'SUB-B1',
              name: 'Seam',
              description: 'Seam',
              beads: [
                {
                  beadNumber: 1,
                  targetCurrent: 190,
                  targetVoltage: 23,
                  travelSpeed: 45,
                  wireFeedRate: 8,
                  gasFlowRate: 15,
                  durationSeconds: 0.1,
                  lengthMm: 50,
                  status: 'Pending'
                }
              ]
            }
          ]
        }
      ],
      assignments: [
        {
          fixtureId: 'FIX-B-01',
          robotIds: ['ROBOT-B-01'],
          programId: 'PRG-B-01'
        }
      ],
      createdAt: new Date().toISOString()
    };
    stateManager.createCell(cellB);

    queueEngine.setQueueItems([
      { cellId: 'CELL-01', order: 1 },
      { cellId: 'CELL-02', order: 2 }
    ]);

    const initialQ = queueEngine.getQueue();
    expect(initialQ.items[0].cellId).toBe('CELL-01');
    expect(initialQ.items[1].cellId).toBe('CELL-02');
    expect(initialQ.items[1].status).toBe('Waiting');

    // Start Queue
    await queueEngine.startQueue();

    // Wait until queue finishes
    await new Promise(resolve => setTimeout(resolve, 800));

    const finalQ = queueEngine.getQueue();
    expect(finalQ.status).toBe('Completed');
    expect(finalQ.items[0].status).toBe('Completed');
    expect(finalQ.items[1].status).toBe('Completed');
  });

  // Scenario 9: Inject a fixture fault in Cell A and verify Cell B does not start
  it('Scenario 9: Fixture fault in Cell A prevents Cell B from starting automatically', async () => {
    // Add Cell 02
    const cellB: Cell = {
      id: 'CELL-02-FAULT-TEST',
      name: 'Cell 2 Fault Test',
      description: 'Waiting cell',
      status: 'Ready',
      robots: [
        {
          id: 'ROBOT-FAULT-B',
          name: 'Robot B',
          controllerSerialNumber: 'SN-FAULT-B',
          model: 'Panasonic TM-1400',
          cellId: 'CELL-02-FAULT-TEST',
          status: 'Ready',
          arcOn: false
        }
      ],
      fixtures: [
        {
          id: 'FIX-FAULT-B',
          name: 'Fix B',
          cellId: 'CELL-02-FAULT-TEST',
          status: 'Ready',
          assignedRobotIds: ['ROBOT-FAULT-B'],
          currentBeadIndex: 0,
          totalBeads: 1,
          progressPct: 0
        }
      ],
      programs: [
        {
          id: 'PRG-FB',
          name: 'PRG',
          workpieceType: 'P',
          subPrograms: [
            {
              id: 'SUB-1',
              name: 'S',
              description: '',
              beads: [
                {
                  beadNumber: 1,
                  targetCurrent: 180,
                  targetVoltage: 22,
                  travelSpeed: 40,
                  wireFeedRate: 7,
                  gasFlowRate: 14,
                  durationSeconds: 0.1,
                  lengthMm: 30,
                  status: 'Pending'
                }
              ]
            }
          ]
        }
      ],
      assignments: [
        {
          fixtureId: 'FIX-FAULT-B',
          robotIds: ['ROBOT-FAULT-B'],
          programId: 'PRG-FB'
        }
      ],
      createdAt: new Date().toISOString()
    };
    stateManager.createCell(cellB);

    queueEngine.setQueueItems([
      { cellId: 'CELL-01', order: 1 },
      { cellId: 'CELL-02-FAULT-TEST', order: 2 }
    ]);

    // Inject fault immediately into Cell A
    simulationEngine.injectFault('CELL-01', 'F1', 'Simulated Gas Flow Loss Interlock');

    // Attempt start
    await queueEngine.startQueue();
    await new Promise(resolve => setTimeout(resolve, 400));

    const q = queueEngine.getQueue();
    expect(q.status).toBe('Faulted');
    expect(q.items[0].status).toBe('Faulted');
    // Cell B must remain Blocked or Waiting, NEVER Running or Completed!
    expect(['Waiting', 'Blocked']).toContain(q.items[1].status);
  });

  // Scenario 10: Operator retry allowed only when permitted
  it('Scenario 10: Allows retry of faulted cell and resumes progression', async () => {
    // Clear fault in cell
    stateManager.updateCellStatus('CELL-01', 'Ready');
    const cell1 = stateManager.getCellById('CELL-01');
    if (cell1) {
      for (const f of cell1.fixtures) f.status = 'Ready';
      for (const r of cell1.robots) r.status = 'Ready';
    }

    // Set queue item as faulted first
    const q = queueEngine.getQueue();
    if (q.items.length > 0) {
      q.items[0].status = 'Faulted';
      await queueEngine.retryCell('CELL-01');
      await new Promise(resolve => setTimeout(resolve, 600));

      const updatedQ = queueEngine.getQueue();
      expect(updatedQ.items[0].status).toBe('Completed');
    }
  });

  // Scenario 12 & 13: Panasonic CSV formats (WELDEVLOG, OPREVLOG, 8-line Waveform)
  it('Scenario 12 & 13: Generates Panasonic-format WELDEVLOG, OPREVLOG, and exact 8-line header Waveform files', async () => {
    const dummyBead = {
      beadNumber: 1,
      targetCurrent: 200,
      targetVoltage: 24.0,
      travelSpeed: 45,
      wireFeedRate: 8.5,
      gasFlowRate: 15.0,
      durationSeconds: 1.0,
      lengthMm: 100,
      status: 'Completed' as const
    };

    const ctrlSN = 'SN-CTRL-TEST-01';
    const workSN = '1234567890';

    // 1. WELDEVLOG
    const weldevlogPath = await csvWriter.writeWeldevlog(
      ctrlSN,
      'CELL-01',
      workSN,
      'PRG-01',
      'SUB-01',
      dummyBead
    );
    expect(fs.existsSync(weldevlogPath)).toBe(true);
    const weldevlogContent = fs.readFileSync(weldevlogPath, 'utf-8');
    expect(weldevlogContent).toContain('Panasonic Weld Event Log');
    expect(weldevlogContent).toContain('Year(log timing),Month(log timing)');
    expect(weldevlogContent).toContain(workSN);

    // 2. OPREVLOG (98-column Panasonic format)
    const oprevlogPath = await csvWriter.writeOprevlog(
      ctrlSN,
      'CELL-01',
      'First time program start',
      'Controller powered on'
    );
    expect(fs.existsSync(oprevlogPath)).toBe(true);
    const oprevlogContent = fs.readFileSync(oprevlogPath, 'utf-8');
    // Title line
    expect(oprevlogContent).toContain(`Panasonic Operation Event Log,2,Controller S/N,${ctrlSN}`);
    // 98-column header
    expect(oprevlogContent).toContain('Year(log timing),Month(log timing)');
    expect(oprevlogContent).toContain('User ID');
    // Data row contains correct event and has 98 columns
    const opLines = oprevlogContent.split(/\r?\n/).filter(l => l.trim().length > 0);
    // opLines[0]=title, opLines[1]=header, opLines[2]=first data row
    expect(opLines.length).toBeGreaterThanOrEqual(3);
    const dataRow = opLines[2];
    expect(dataRow).toContain('First time program start');
    const dataCols = dataRow.split(',');
    expect(dataCols.length).toBe(98);

    // 3. Waveform (exact 8-line header)
    const beadStart = new Date(Date.now() - 2000);
    const wfFileName = await csvWriter.writeWaveform(
      ctrlSN,
      'CELL-01',
      'Panasonic TM-1400',
      workSN,
      'PRG-01',
      'SUB-01',
      dummyBead,
      beadStart
    );
    expect(wfFileName).toMatch(/^W\d{10}00000\d{14}(_\d+)*\.csv$/);

    // Test workSN starting with 'W' does not result in double 'WW' and produces W003197375900000<14 digits>.csv
    const wfFileNameWithW = await csvWriter.writeWaveform(
      ctrlSN,
      'CELL-01',
      'Panasonic TM-1400',
      'W031973759',
      'PRG-01',
      'SUB-01',
      dummyBead
    );
    expect(wfFileNameWithW).toMatch(/^W\d{10}00000\d{14}(_\d+)*\.csv$/);
    expect(wfFileNameWithW).toMatch(/^W003197375900000\d{14}\.csv$/);
    expect(wfFileNameWithW).not.toMatch(/^WW/);

    const wfPath = path.join(testOutputDir, ctrlSN, wfFileName);
    expect(fs.existsSync(wfPath)).toBe(true);

    // Duplicate filename test: calling writeWaveform with same timestamp appends suffix instead of overwriting
    const wfDuplicate = await csvWriter.writeWaveform(
      ctrlSN,
      'CELL-01',
      'Panasonic TM-1400',
      workSN,
      'PRG-01',
      'SUB-01',
      dummyBead,
      beadStart
    );
    expect(wfDuplicate).not.toBe(wfFileName);
    expect(wfDuplicate).toMatch(/^W\d{10}00000\d{14}(_\d+)*\.csv$/);
    expect(wfDuplicate).toMatch(/_\d{3}(_\d+)*\.csv$/);
    expect(fs.existsSync(path.join(testOutputDir, ctrlSN, wfDuplicate))).toBe(true);

    const wfLines = fs.readFileSync(wfPath, 'utf-8').split(/\r?\n/);
    // Exact 8-line reference header
    expect(wfLines[0]).toContain(`Panasonic Weld Waveform,2,Controller S/N,${ctrlSN}`);
    expect(wfLines[1]).toMatch(/^Log start,\d{4},\d{2},\d{2},\d{2},\d{2},\d{2},Log end,/);
    expect(wfLines[2]).toBe('Sampling [ms],100');
    expect(wfLines[3]).toMatch(/^None,,None,,/);
    // Line 4: arc monitor
    expect(wfLines[4]).toContain('Arc monitor number 1');
    // Line 5: Work S/N line
    expect(wfLines[5]).toContain('Work S/N');
    expect(wfLines[5]).toContain('Weld line ID');
    expect(wfLines[5]).toContain('User ID,robot');
    // Line 6: weld char
    expect(wfLines[6]).toContain('Weld char. No.');
    // Line 7: 13-column sample header
    expect(wfLines[7]).toBe('Program,Position,Weld error,Command current [A],Command voltage [V],Weld speed [m/min],Current output [A],Voltage output [V],Short count,Instant arc-lack time [ms],Motor current [A],Wire speed [m/min],Pulse frequency [Hz]');
    // Line 8+: 13-column data rows
    expect(wfLines[8]).toBeDefined();
    const sampleCols = wfLines[8].split(',');
    expect(sampleCols.length).toBe(13);
  });

  // Scenario 14: Barcode scanning does NOT write to controller CSV files
  it('Scenario 14: Publishes barcode scans to WAMP and does NOT write them to controller CSVs', async () => {
    const scan = await wampClient.publishBarcode('CELL-01', 'BARCODE-WORKPIECE-998877', {
      workSN: '9988770011'
    });
    expect(scan.publishedSuccessfully).toBe(false);
    expect(scan.reason).toBe('WAMP disabled');
    expect(scan.barcode).toBe('BARCODE-WORKPIECE-998877');

    // Verify CSV outputs contain zero references to barcode string
    const allMeta = csvWriter.getAllMetadata();
    for (const meta of allMeta) {
      const content = fs.readFileSync(meta.path, 'utf-8');
      expect(content).not.toContain('BARCODE-WORKPIECE-998877');
    }
  });

  // Scenario 15: Manual fixture control and queue cannot create duplicate execution
  it('Scenario 15: Prevents concurrent manual start while cell is actively simulating', async () => {
    // Start simulation
    const promise = simulationEngine.executeCell('CELL-01');
    expect(simulationEngine.isCellSimulating('CELL-01')).toBe(true);

    // Concurrent manual start attempt must be rejected
    await expect(simulationEngine.executeCell('CELL-01')).rejects.toThrow(/already actively simulating/i);

    const result = await promise;
    expect(result).toBe(true);
    expect(stateManager.getCellById('CELL-01')?.status).toBe('Completed');
  });

  // Scenario 7: Execute three cells in the correct queue order
  it('Scenario 7: Executes three cells sequentially in exact order (1 -> 2 -> 3)', async () => {
    // Cell 2 & Cell 3 setup
    const cell2: Cell = {
      id: 'CELL-TRI-02',
      name: 'Tri Cell 2',
      description: 'Second cell',
      status: 'Ready',
      robots: [{ id: 'R-TRI-2', name: 'R2', controllerSerialNumber: 'SN-T-2', model: 'M', cellId: 'CELL-TRI-02', status: 'Ready', arcOn: false }],
      fixtures: [{ id: 'F-TRI-2', name: 'F2', cellId: 'CELL-TRI-02', status: 'Ready', assignedRobotIds: ['R-TRI-2'], currentBeadIndex: 0, totalBeads: 1, progressPct: 0 }],
      programs: [{ id: 'P2', name: 'P', workpieceType: 'W', subPrograms: [{ id: 'S1', name: 'S', description: '', beads: [{ beadNumber: 1, targetCurrent: 200, targetVoltage: 24, travelSpeed: 45, wireFeedRate: 8, gasFlowRate: 15, durationSeconds: 0.05, lengthMm: 50, status: 'Pending' }] }] }],
      assignments: [{ fixtureId: 'F-TRI-2', robotIds: ['R-TRI-2'], programId: 'P2' }],
      createdAt: new Date().toISOString()
    };

    const cell3: Cell = {
      id: 'CELL-TRI-03',
      name: 'Tri Cell 3',
      description: 'Third cell',
      status: 'Ready',
      robots: [{ id: 'R-TRI-3', name: 'R3', controllerSerialNumber: 'SN-T-3', model: 'M', cellId: 'CELL-TRI-03', status: 'Ready', arcOn: false }],
      fixtures: [{ id: 'F-TRI-3', name: 'F3', cellId: 'CELL-TRI-03', status: 'Ready', assignedRobotIds: ['R-TRI-3'], currentBeadIndex: 0, totalBeads: 1, progressPct: 0 }],
      programs: [{ id: 'P3', name: 'P', workpieceType: 'W', subPrograms: [{ id: 'S1', name: 'S', description: '', beads: [{ beadNumber: 1, targetCurrent: 200, targetVoltage: 24, travelSpeed: 45, wireFeedRate: 8, gasFlowRate: 15, durationSeconds: 0.05, lengthMm: 50, status: 'Pending' }] }] }],
      assignments: [{ fixtureId: 'F-TRI-3', robotIds: ['R-TRI-3'], programId: 'P3' }],
      createdAt: new Date().toISOString()
    };

    stateManager.createCell(cell2);
    stateManager.createCell(cell3);

    queueEngine.setQueueItems([
      { cellId: 'CELL-01', order: 1 },
      { cellId: 'CELL-TRI-02', order: 2 },
      { cellId: 'CELL-TRI-03', order: 3 }
    ]);

    await queueEngine.startQueue();
    await new Promise(resolve => setTimeout(resolve, 800));

    const finalQ = queueEngine.getQueue();
    expect(finalQ.status).toBe('Completed');
    expect(finalQ.items[0].status).toBe('Completed');
    expect(finalQ.items[1].status).toBe('Completed');
    expect(finalQ.items[2].status).toBe('Completed');
  });

  // Scenario 11: CSV write failure prevents a false successful completion
  it('Scenario 11: Propagates CSV write failure and prevents false successful completion', async () => {
    // Inject a write failure on csvWriter
    const originalMethod = csvWriter.writeWeldevlog;
    csvWriter.writeWeldevlog = async () => {
      throw new Error('Disk full / write I/O error');
    };

    await expect(simulationEngine.executeCell('CELL-01')).rejects.toThrow(/Disk full/);

    const cell = stateManager.getCellById('CELL-01');
    expect(cell?.status).toBe('Faulted');

    // Restore method
    csvWriter.writeWeldevlog = originalMethod;
  });

  // Scenario 18: Interrupted backend does not automatically restart a previously active job unsafely
  it('Scenario 18: Restarts in safe Idle state without automatically resuming active weld arcs', () => {
    // New engine instance simulates fresh backend start
    const freshStateManager = new ShopFloorStateManager();
    const freshSimEngine = new WeldingSimulationEngine(freshStateManager, equipmentManager, csvWriter);
    const freshQueueEngine = new ProductionQueueEngine(freshStateManager, freshSimEngine, csvWriter);

    const q = freshQueueEngine.getQueue();
    expect(q.status).toBe('Idle'); // Safe idle state
    const cells = freshStateManager.getAllCells();
    for (const c of cells) {
      expect(c.status).not.toBe('Running'); // No active running job
      for (const r of c.robots) {
        expect(r.arcOn).toBe(false); // Arc must be off
      }
    }
  });

  it('Marks cell as Done when operation sequence completes, even if cell has unexecuted fixtures', async () => {
    const multiFixtureCell: Cell = {
      id: 'CELL-MULTI-FIX',
      name: 'Multi Fixture Test Cell',
      description: 'Cell with two fixtures',
      status: 'Ready',
      robots: [{ id: 'R-MULTI-1', name: 'R1', controllerSerialNumber: 'SN-M-1', model: 'M', cellId: 'CELL-MULTI-FIX', status: 'Ready', arcOn: false }],
      fixtures: [
        { id: 'FIX-USED', name: 'Used Fixture', cellId: 'CELL-MULTI-FIX', status: 'Ready', assignedRobotIds: ['R-MULTI-1'], currentBeadIndex: 0, totalBeads: 1, progressPct: 0 },
        { id: 'FIX-UNUSED', name: 'Unused Fixture', cellId: 'CELL-MULTI-FIX', status: 'Ready', assignedRobotIds: [], currentBeadIndex: 0, totalBeads: 0, progressPct: 0 }
      ],
      programs: [{ id: 'P-TEST', name: 'P', workpieceType: 'W', subPrograms: [{ id: 'S1', name: 'S', description: '', beads: [{ beadNumber: 1, targetCurrent: 180, targetVoltage: 22, travelSpeed: 50, wireFeedRate: 7, gasFlowRate: 14, durationSeconds: 0.05, lengthMm: 40, status: 'Pending' }] }] }],
      assignments: [{ fixtureId: 'FIX-USED', robotIds: ['R-MULTI-1'], programId: 'P-TEST' }],
      operationSequence: [{
        id: 'STEP-1',
        stepNumber: 1,
        name: 'Step 1',
        fixtureId: 'FIX-USED',
        robotIds: ['R-MULTI-1'],
        programId: 'P-TEST',
        status: 'Pending'
      }],
      createdAt: new Date().toISOString()
    };

    stateManager.createCell(multiFixtureCell);
    const result = await simulationEngine.executeCell('CELL-MULTI-FIX');
    expect(result).toBe(true);

    const updated = stateManager.getCellById('CELL-MULTI-FIX');
    expect(updated?.status).toBe('Completed');
    expect(updated?.fixtures.find(f => f.id === 'FIX-USED')?.status).toBe('Completed');
    expect(updated?.fixtures.find(f => f.id === 'FIX-UNUSED')?.status).toBe('Ready');
  });

  it('Traceability lookup matches workSN in both W-prefixed and 10-digit padded form returning WELDEVLOG and WAVEFORM', async () => {
    const rawWorkSN = 'W031973759';
    const paddedWorkSN = '0031973759';
    const ctrl = 'SN-TRACE-TEST';
    const dummyBead = {
      beadNo: 1,
      targetCurrent_A: 200,
      targetVoltage_V: 22,
      targetWireFeed_m_min: 8.5,
      targetGasFlow_L_min: 15,
      actualCurrent_A: 201.5,
      actualVoltage_V: 22.3,
      actualWireFeed_m_min: 8.6,
      actualGasFlow_L_min: 15.1,
      weldTime_s: 3.5,
      status: 'OK',
    } as any;

    // Write WELDEVLOG with rawWorkSN
    await csvWriter.writeWeldevlog(ctrl, 'CELL-01', rawWorkSN, 'PRG-01', 'SUB-01', dummyBead);
    // Write Waveform with rawWorkSN
    await csvWriter.writeWaveform(ctrl, 'CELL-01', 'Panasonic TM-1400', rawWorkSN, 'PRG-01', 'SUB-01', dummyBead);

    const allFiles = csvWriter.getAllMetadata();
    const normalize = (val: string) => val.replace(/\D/g, '').padStart(10, '0');

    // Query 1: with W-prefix (e.g. W031973759)
    const norm1 = normalize(rawWorkSN);
    const results1 = allFiles.filter(f => (f.workSN && normalize(f.workSN) === norm1) || f.workSN === rawWorkSN);
    const types1 = results1.map(f => f.fileType);
    expect(types1).toContain('WELDEVLOG');
    expect(types1).toContain('WAVEFORM');

    // Query 2: with 10-digit padded form (0031973759)
    const norm2 = normalize(paddedWorkSN);
    const results2 = allFiles.filter(f => (f.workSN && normalize(f.workSN) === norm2) || f.workSN === paddedWorkSN);
    const types2 = results2.map(f => f.fileType);
    expect(types2).toContain('WELDEVLOG');
    expect(types2).toContain('WAVEFORM');
    expect(results1.length).toBe(results2.length);
  });

  it('Bug 3 & 4: Operator stop results in Stopped, no EVT_ALARM_FAULT, locks released, and successful restart', async () => {
    simulationEngine.setSpeedMultiplier(1.0);

    const runPromise = simulationEngine.executeCell('CELL-01');
    await new Promise(r => setTimeout(r, 40));
    expect(simulationEngine.isCellSimulating('CELL-01')).toBe(true);

    // Operator stop
    simulationEngine.stopCell('CELL-01');

    let threwStopError = false;
    try {
      await runPromise;
    } catch (err: any) {
      if (err.name === 'StopRequestedError' || err.message.includes('Production stopped by operator')) {
        threwStopError = true;
      }
    }
    expect(threwStopError).toBe(true);

    // Assert states
    const cell = stateManager.getCellById('CELL-01')!;
    expect(cell.status).toBe('Stopped');
    for (const r of cell.robots) {
      expect(r.status).toBe('Stopped');
      expect(r.arcOn).toBe(false);
    }
    for (const f of cell.fixtures) {
      expect(f.status).toBe('Stopped');
    }

    // Assert locks are released
    expect(equipmentManager.isEquipmentInUse('R1')).toBe(false);
    expect(equipmentManager.isEquipmentInUse('R2')).toBe(false);
    expect(equipmentManager.isEquipmentInUse('F1')).toBe(false);
    expect(equipmentManager.isEquipmentInUse('F2')).toBe(false);

    // Check OPREVLOG entries for robot controller
    const ctrlSN = cell.robots[0].controllerSerialNumber;
    const oprevFile = path.join(testOutputDir, ctrlSN, `OPREVLOG_${ctrlSN}.csv`);
    if (fs.existsSync(oprevFile)) {
      const oprevContent = fs.readFileSync(oprevFile, 'utf-8');
      expect(oprevContent).toContain('EVT_AUTO_STOP');
      expect(oprevContent).not.toContain('EVT_ALARM_FAULT');
    }

    // Assert cell can be restarted successfully after Stopped
    simulationEngine.setSpeedMultiplier(100.0);
    expect(simulationEngine.isCellSimulating('CELL-01')).toBe(false);
    const restarted = await simulationEngine.executeCell('CELL-01');
    expect(restarted).toBe(true);
    expect(stateManager.getCellById('CELL-01')!.status).toBe('Completed');
    expect(equipmentManager.isEquipmentInUse('R1')).toBe(false);
  });

  it('Bug 3 & 4: Injected fault results in Faulted state with EVT_ALARM_FAULT', async () => {
    simulationEngine.setSpeedMultiplier(1.0);

    const runPromise = simulationEngine.executeCell('CELL-01');
    await new Promise(r => setTimeout(r, 40));
    expect(simulationEngine.isCellSimulating('CELL-01')).toBe(true);

    // Inject fault
    simulationEngine.injectFault('CELL-01', 'F1', 'Simulated Torch Collision');

    let threwFault = false;
    try {
      await runPromise;
    } catch (err: any) {
      if (err.message.includes('Simulated Torch Collision')) {
        threwFault = true;
      }
    }
    expect(threwFault).toBe(true);

    const cell = stateManager.getCellById('CELL-01')!;
    expect(cell.status).toBe('Faulted');
    for (const r of cell.robots) {
      expect(r.status).toBe('Faulted');
      expect(r.arcOn).toBe(false);
    }
    const fixtureA = cell.fixtures.find(f => f.id === 'F1')!;
    expect(fixtureA.status).toBe('Faulted');

    // Locks released
    expect(equipmentManager.isEquipmentInUse('R1')).toBe(false);

    // Check OPREVLOG has EVT_ALARM_FAULT
    const ctrlSN = cell.robots[0].controllerSerialNumber;
    const oprevFile = path.join(testOutputDir, ctrlSN, `OPREVLOG_${ctrlSN}.csv`);
    if (fs.existsSync(oprevFile)) {
      const oprevContent = fs.readFileSync(oprevFile, 'utf-8');
      expect(oprevContent).toContain('EVT_ALARM_FAULT');
      expect(oprevContent).toContain('Simulated Torch Collision');
    }
  });

  it('Bug 3: In queue-engine, stopped cell leaves queue item Stopped and queue Stopped, without blocking later cells', async () => {
    // Add second cell to test that it is not blocked
    const cell2: Cell = {
      id: 'CELL-QUEUE-STOP-TEST',
      name: 'Cell Queue Stop Test',
      description: 'Second cell',
      status: 'Ready',
      robots: [
        {
          id: 'R3',
          name: 'Robot 3',
          controllerSerialNumber: 'R3',
          model: 'Panasonic TL-1800',
          cellId: 'CELL-QUEUE-STOP-TEST',
          status: 'Ready',
          arcOn: false
        }
      ],
      fixtures: [
        {
          id: 'F3',
          name: 'Fix Heavy 1',
          cellId: 'CELL-QUEUE-STOP-TEST',
          status: 'Ready',
          assignedRobotIds: ['R3'],
          currentBeadIndex: 0,
          totalBeads: 1,
          progressPct: 0
        }
      ],
      programs: [
        {
          id: 'PRG-Q2',
          name: 'PRG 2',
          workpieceType: 'P',
          subPrograms: [
            {
              id: 'SUB-1',
              name: 'S',
              description: '',
              beads: [
                {
                  beadNumber: 1,
                  targetCurrent: 180,
                  targetVoltage: 22,
                  travelSpeed: 40,
                  wireFeedRate: 7,
                  gasFlowRate: 14,
                  durationSeconds: 0.1,
                  lengthMm: 30,
                  status: 'Pending'
                }
              ]
            }
          ]
        }
      ],
      assignments: [
        {
          fixtureId: 'F3',
          robotIds: ['R3'],
          programId: 'PRG-Q2'
        }
      ],
      createdAt: new Date().toISOString()
    };
    stateManager.createCell(cell2);

    queueEngine.setQueueItems([
      { cellId: 'CELL-01', order: 1 },
      { cellId: 'CELL-QUEUE-STOP-TEST', order: 2 }
    ]);

    simulationEngine.setSpeedMultiplier(1.0);
    await queueEngine.startQueue();
    await new Promise(r => setTimeout(r, 40));

    // Stop queue while item 1 is running
    queueEngine.stopQueue();
    await new Promise(r => setTimeout(r, 80));

    const q = queueEngine.getQueue();
    expect(q.status).toBe('Stopped');
    expect(q.items[0].status).toBe('Stopped');
    // Subsequent cell MUST NOT be marked 'Blocked'
    expect(q.items[1].status).not.toBe('Blocked');
    expect(['Waiting', 'Ready']).toContain(q.items[1].status);
  });

  it('Bug 5: With 2 robots on a fixture, no bead number appears in both controllers WELDEVLOG files', async () => {
    simulationEngine.setSpeedMultiplier(100.0);

    // Execute CELL-01 which has F1 assigned to R1 and R2
    const success = await simulationEngine.executeCell('CELL-01');
    expect(success).toBe(true);

    const ctrl1 = 'R1';
    const ctrl2 = 'R2';

    // Find WELDEVLOG files in testOutputDir for both controllers
    const dir1 = path.join(testOutputDir, ctrl1);
    const dir2 = path.join(testOutputDir, ctrl2);

    expect(fs.existsSync(dir1)).toBe(true);
    expect(fs.existsSync(dir2)).toBe(true);

    const file1 = fs.readdirSync(dir1).find(f => f.includes('WELDEVLOG'));
    const file2 = fs.readdirSync(dir2).find(f => f.includes('WELDEVLOG'));

    expect(file1).toBeDefined();
    expect(file2).toBeDefined();

    const parseBeadNumbers = (filePath: string): number[] => {
      const content = fs.readFileSync(filePath, 'utf-8');
      const lines = content.trim().split(/\r?\n/);
      const dataLines = lines.slice(2);
      const beads: number[] = [];
      for (const line of dataLines) {
        if (!line.trim()) continue;
        const cols = line.split(',');
        const beadNo = parseInt(cols[7], 10);
        if (!isNaN(beadNo)) {
          beads.push(beadNo);
        }
      }
      return beads;
    };

    const beads1 = parseBeadNumbers(path.join(dir1, file1!));
    const beads2 = parseBeadNumbers(path.join(dir2, file2!));

    expect(beads1.length).toBeGreaterThan(0);
    expect(beads2.length).toBeGreaterThan(0);

    // No bead number appears in both controllers' WELDEVLOG files
    const intersection = beads1.filter(b => beads2.includes(b));
    expect(intersection).toEqual([]);

    // CELL-01 has 3 beads total: bead 1 & 3 on robot 1, bead 2 on robot 2
    expect(beads1).toEqual([1, 3]);
    expect(beads2).toEqual([2]);
  });

  it('Bug 5 Verification: onStep includes robotId, arcOn toggles per active robot, and 1-robot fixture logs all beads', async () => {
    simulationEngine.setSpeedMultiplier(50.0);

    const onStepEvents: any[] = [];
    const arcStatesDuringWelding: { robotId: string; arcOn1: boolean; arcOn2: boolean }[] = [];

    const cell = stateManager.getCellById('CELL-01')!;

    await simulationEngine.executeCell('CELL-01', {
      onStep: (step) => {
        onStepEvents.push(step);
        arcStatesDuringWelding.push({
          robotId: step.robotId,
          arcOn1: cell.robots[0].arcOn,
          arcOn2: cell.robots[1].arcOn
        });
      }
    });

    // 1. onStep has robotId and telemetry from that robot
    expect(onStepEvents.length).toBeGreaterThan(0);
    for (const ev of onStepEvents) {
      expect(ev.robotId).toBeDefined();
      expect(['R1', 'R2']).toContain(ev.robotId);
      expect(ev.telemetry).toBeDefined();
      expect(ev.telemetry.current).toBeGreaterThan(0);
    }

    // 2. Only active robot has arcOn=true during bead, other is false
    for (const arc of arcStatesDuringWelding) {
      if (arc.robotId === 'R1') {
        expect(arc.arcOn1).toBe(true);
        expect(arc.arcOn2).toBe(false);
      } else if (arc.robotId === 'R2') {
        expect(arc.arcOn1).toBe(false);
        expect(arc.arcOn2).toBe(true);
      }
    }

    // Both robots have arcOn=false after completion
    expect(cell.robots[0].arcOn).toBe(false);
    expect(cell.robots[1].arcOn).toBe(false);

    // 3. 1 robot on a fixture produces identical output (all beads to 1 controller)
    const singleRobotCell: Cell = {
      id: 'CELL-SINGLE-ROBOT',
      name: 'Single Robot Cell',
      description: 'Cell with 1 robot',
      status: 'Ready',
      robots: [
        {
          id: 'ROBOT-SINGLE-01',
          name: 'Single Robot',
          controllerSerialNumber: 'SN-SINGLE-CTRL-01',
          model: 'Panasonic TM-1400',
          cellId: 'CELL-SINGLE-ROBOT',
          status: 'Ready',
          arcOn: false
        }
      ],
      fixtures: [
        {
          id: 'FIX-SINGLE-01',
          name: 'Single Fix',
          cellId: 'CELL-SINGLE-ROBOT',
          status: 'Ready',
          assignedRobotIds: ['ROBOT-SINGLE-01'],
          currentBeadIndex: 0,
          totalBeads: 3,
          progressPct: 0
        }
      ],
      programs: [
        {
          id: 'PRG-SINGLE',
          name: 'PRG Single',
          workpieceType: 'P',
          subPrograms: [
            {
              id: 'SUB-1',
              name: 'S',
              description: '',
              beads: [
                {
                  beadNumber: 1,
                  targetCurrent: 180,
                  targetVoltage: 22,
                  travelSpeed: 40,
                  wireFeedRate: 7,
                  gasFlowRate: 14,
                  durationSeconds: 0.1,
                  lengthMm: 30,
                  status: 'Pending'
                },
                {
                  beadNumber: 2,
                  targetCurrent: 190,
                  targetVoltage: 23,
                  travelSpeed: 42,
                  wireFeedRate: 7.5,
                  gasFlowRate: 14,
                  durationSeconds: 0.1,
                  lengthMm: 30,
                  status: 'Pending'
                },
                {
                  beadNumber: 3,
                  targetCurrent: 200,
                  targetVoltage: 24,
                  travelSpeed: 45,
                  wireFeedRate: 8,
                  gasFlowRate: 15,
                  durationSeconds: 0.1,
                  lengthMm: 30,
                  status: 'Pending'
                }
              ]
            }
          ]
        }
      ],
      assignments: [
        {
          fixtureId: 'FIX-SINGLE-01',
          robotIds: ['ROBOT-SINGLE-01'],
          programId: 'PRG-SINGLE'
        }
      ],
      createdAt: new Date().toISOString()
    };
    stateManager.createCell(singleRobotCell);

    const singleSuccess = await simulationEngine.executeCell('CELL-SINGLE-ROBOT');
    expect(singleSuccess).toBe(true);

    const singleDir = path.join(testOutputDir, 'SN-SINGLE-CTRL-01');
    const singleWeldevlog = fs.readdirSync(singleDir).find(f => f.includes('WELDEVLOG'))!;
    const singleContent = fs.readFileSync(path.join(singleDir, singleWeldevlog), 'utf-8');
    const lines = singleContent.trim().split(/\r?\n/).slice(2);
    const beadNos = lines.map(l => parseInt(l.split(',')[7], 10));
    expect(beadNos).toEqual([1, 2, 3]);
  });

  it('Step 2 Leftover: stopQueue works while Paused, and starting queue resets Stopped items to Ready/Waiting while preserving Completed', async () => {
    const cellB: Cell = {
      id: 'CELL-QUEUE-RESTART-02',
      name: 'Queue Restart Cell 2',
      description: 'Second cell for restart test',
      status: 'Ready',
      robots: [
        {
          id: 'R4',
          name: 'Robot 4',
          controllerSerialNumber: 'R4',
          model: 'Panasonic TL-1800',
          cellId: 'CELL-QUEUE-RESTART-02',
          status: 'Ready',
          arcOn: false
        }
      ],
      fixtures: [
        {
          id: 'F4',
          name: 'Fix Heavy 2',
          cellId: 'CELL-QUEUE-RESTART-02',
          status: 'Ready',
          assignedRobotIds: ['R4'],
          currentBeadIndex: 0,
          totalBeads: 1,
          progressPct: 0
        }
      ],
      programs: [
        {
          id: 'PRG-QR2',
          name: 'PRG QR2',
          workpieceType: 'P',
          subPrograms: [
            {
              id: 'SUB-1',
              name: 'S',
              description: '',
              beads: [
                {
                  beadNumber: 1,
                  targetCurrent: 180,
                  targetVoltage: 22,
                  travelSpeed: 40,
                  wireFeedRate: 7,
                  gasFlowRate: 14,
                  durationSeconds: 0.1,
                  lengthMm: 30,
                  status: 'Pending'
                }
              ]
            }
          ]
        }
      ],
      assignments: [
        {
          fixtureId: 'F4',
          robotIds: ['R4'],
          programId: 'PRG-QR2'
        }
      ],
      createdAt: new Date().toISOString()
    };
    stateManager.createCell(cellB);

    queueEngine.setQueueItems([
      { cellId: 'CELL-01', order: 1 },
      { cellId: 'CELL-QUEUE-RESTART-02', order: 2 }
    ]);

    // 1. Start queue at moderate speed
    simulationEngine.setSpeedMultiplier(1.0);
    await queueEngine.startQueue();
    await new Promise(r => setTimeout(r, 40));

    // Pause queue while item 1 is running (under Bug 10, status stays Running with pauseRequested = true until cell finishes)
    queueEngine.pauseQueue();
    const pausedState = queueEngine.getQueue();
    expect(pausedState.status).toBe('Running');
    expect(pausedState.pauseRequested).toBe(true);

    // Confirm stopQueue works while Paused
    queueEngine.stopQueue();
    const stoppedQueue = queueEngine.getQueue();
    expect(stoppedQueue.status).toBe('Stopped');
    expect(stoppedQueue.items[0].status).toBe('Stopped');
    expect(stoppedQueue.items[1].status).not.toBe('Blocked');

    await new Promise(r => setTimeout(r, 50));

    // 2. Restart queue with speedMultiplier = 100
    simulationEngine.setSpeedMultiplier(100.0);
    await queueEngine.startQueue();

    // Wait for queue execution to run through both cells
    await new Promise(r => setTimeout(r, 400));

    const completedQueue = queueEngine.getQueue();
    expect(completedQueue.status).toBe('Completed');
    expect(completedQueue.items[0].status).toBe('Completed');
    expect(completedQueue.items[1].status).toBe('Completed');
    expect(completedQueue.items[0].csvStatus).toBe('Completed');
    expect(completedQueue.items[1].csvStatus).toBe('Completed');
  });

  it('Bug 6: clearFault sets cell, robots and fixtures back to Ready and clears faultMessage', () => {
    simulationEngine.injectFault('CELL-01', 'F1', 'Test Interlock Fault');
    const cell = stateManager.getCellById('CELL-01')!;
    expect(cell.status).toBe('Faulted');
    expect(cell.faultMessage).toBe('Test Interlock Fault');

    simulationEngine.clearFault('CELL-01');
    expect(cell.status).toBe('Ready');
    expect(cell.faultMessage).toBeUndefined();
    for (const f of cell.fixtures) {
      expect(f.status).toBe('Ready');
      expect(f.faultMessage).toBeUndefined();
    }
    for (const r of cell.robots) {
      expect(r.status).toBe('Ready');
      expect(r.faultMessage).toBeUndefined();
      expect(r.arcOn).toBe(false);
    }
  });

  it('Bug 6 & 7: Faulted cell can be retried via retryCell and completes, with clearFault and live queue callbacks', async () => {
    const liveEvents: string[] = [];

    queueEngine.setCallbacks({
      onQueueUpdated: () => liveEvents.push('QUEUE_UPDATED'),
      onCellStep: () => liveEvents.push('SIMULATION_STEP'),
      onBeadComplete: (bead, fixture, robot, cellId) => liveEvents.push(`ROBOT_UPDATED:${cellId}:${robot.id}`),
      onFixtureComplete: (fixture, cellId) => liveEvents.push(`FIXTURE_UPDATED:${cellId}:${fixture.id}`),
      onCellStart: (cell) => liveEvents.push(`CELL_STARTED:${cell.id}`),
      onCellFault: (cellId) => liveEvents.push(`CELL_FAULTED:${cellId}`),
      onCellComplete: (cell) => liveEvents.push(`CELL_COMPLETED:${cell.id}`)
    });

    queueEngine.setQueueItems([
      { cellId: 'CELL-01', order: 1 }
    ]);

    // 1. Start queue and inject fault
    simulationEngine.setSpeedMultiplier(1.0);
    await queueEngine.startQueue();
    await new Promise(r => setTimeout(r, 40));

    // Inject fault into Cell 1
    simulationEngine.injectFault('CELL-01', 'F1', 'Simulated Wire Feed Motor Stutter');
    await new Promise(r => setTimeout(r, 60));

    // Confirm cell, robots and fixtures are Faulted
    const cellAfterFault = stateManager.getCellById('CELL-01')!;
    expect(cellAfterFault.status).toBe('Faulted');
    expect(cellAfterFault.fixtures.some(f => f.status === 'Faulted')).toBe(true);
    expect(cellAfterFault.robots.some(r => r.status === 'Faulted')).toBe(true);

    const queueAfterFault = queueEngine.getQueue();
    expect(queueAfterFault.status).toBe('Faulted');
    expect(queueAfterFault.items[0].status).toBe('Faulted');

    // 2. Retry the faulted cell without manual state manipulation
    simulationEngine.setSpeedMultiplier(100.0);
    await queueEngine.retryCell('CELL-01');

    // Wait for cell to execute and complete
    await new Promise(r => setTimeout(r, 400));

    // Verify cell and queue completed
    const cellAfterRetry = stateManager.getCellById('CELL-01')!;
    expect(cellAfterRetry.status).toBe('Completed');
    expect(cellAfterRetry.faultMessage).toBeUndefined();
    expect(cellAfterRetry.fixtures.every(f => f.status === 'Completed')).toBe(true);
    expect(cellAfterRetry.robots.every(r => r.status === 'Done')).toBe(true);

    const queueAfterRetry = queueEngine.getQueue();
    expect(queueAfterRetry.status).toBe('Completed');
    expect(queueAfterRetry.items[0].status).toBe('Completed');

    // 3. Verify live callbacks were fired
    expect(liveEvents).toContain('CELL_STARTED:CELL-01');
    expect(liveEvents).toContain('CELL_FAULTED:CELL-01');
    expect(liveEvents.some(e => e.startsWith('ROBOT_UPDATED:CELL-01'))).toBe(true);
    expect(liveEvents.some(e => e.startsWith('FIXTURE_UPDATED:CELL-01'))).toBe(true);
    expect(liveEvents).toContain('CELL_COMPLETED:CELL-01');
  });

  it('Bug 6: clearFault throws if cell is currently simulating', async () => {
    simulationEngine.setSpeedMultiplier(1.0);
    const runPromise = simulationEngine.executeCell('CELL-01');
    await new Promise(r => setTimeout(r, 40));
    expect(simulationEngine.isCellSimulating('CELL-01')).toBe(true);

    expect(() => simulationEngine.clearFault('CELL-01')).toThrow(/actively simulating/);

    // Stop cell to clean up
    simulationEngine.stopCell('CELL-01');
    await runPromise.catch(() => {});
  });

  it('Bug 7: WebSocket broadcasts include CELL_UPDATED with status Faulted on fault, and status Completed at end', async () => {
    const broadcastLog: { type: string; payload: any }[] = [];

    // Simulate server.ts wiring with mock wsHandler
    queueEngine.setCallbacks({
      onQueueUpdated: (q) => broadcastLog.push({ type: 'QUEUE_UPDATED', payload: q }),
      onCellStep: (step) => broadcastLog.push({ type: 'SIMULATION_STEP', payload: step }),
      onBeadComplete: (bead, fixture, robot, cellId) =>
        broadcastLog.push({ type: 'ROBOT_UPDATED', payload: { cellId, robot } }),
      onFixtureComplete: (fixture, cellId) =>
        broadcastLog.push({ type: 'FIXTURE_UPDATED', payload: { cellId, fixture } }),
      onCellComplete: (completedCell) =>
        broadcastLog.push({ type: 'CELL_UPDATED', payload: { ...completedCell } }),
      onCellFault: (cellId, error) => {
        broadcastLog.push({ type: 'FAULT_INJECTED', payload: { cellId, error } });
        const cell = stateManager.getCellById(cellId);
        if (cell) {
          broadcastLog.push({ type: 'CELL_UPDATED', payload: { ...cell } });
        }
      },
      onCellStart: (cell) => broadcastLog.push({ type: 'CELL_UPDATED', payload: { ...cell } }),
      onCellStop: (cell) => broadcastLog.push({ type: 'CELL_UPDATED', payload: { ...cell } })
    });

    queueEngine.setQueueItems([
      { cellId: 'CELL-01', order: 1 }
    ]);

    // Phase 1: Fault
    simulationEngine.setSpeedMultiplier(1.0);
    await queueEngine.startQueue();
    await new Promise(r => setTimeout(r, 40));

    simulationEngine.injectFault('CELL-01', 'F1', 'Overheat Fault');
    await new Promise(r => setTimeout(r, 60));

    // Check broadcast types in order so far
    const faultBroadcasts = broadcastLog.filter(b => b.type === 'CELL_UPDATED' && b.payload?.status === 'Faulted');
    expect(faultBroadcasts.length).toBeGreaterThan(0);
    expect(faultBroadcasts[0].payload.status).toBe('Faulted');

    // Phase 2: Retry to completion
    simulationEngine.setSpeedMultiplier(100.0);
    await queueEngine.retryCell('CELL-01');
    await new Promise(r => setTimeout(r, 400));

    // Confirm broadcast types in order
    const broadcastTypes = broadcastLog.map(b => b.type);
    expect(broadcastTypes).toContain('CELL_UPDATED');
    expect(broadcastTypes).toContain('SIMULATION_STEP');
    expect(broadcastTypes).toContain('ROBOT_UPDATED');
    expect(broadcastTypes).toContain('FIXTURE_UPDATED');
    expect(broadcastTypes).toContain('FAULT_INJECTED');
    expect(broadcastTypes).toContain('QUEUE_UPDATED');

    // Final CELL_UPDATED broadcast must have status Completed
    const cellUpdatedBroadcasts = broadcastLog.filter(b => b.type === 'CELL_UPDATED');
    const lastCellUpdated = cellUpdatedBroadcasts[cellUpdatedBroadcasts.length - 1];
    expect(lastCellUpdated.payload.status).toBe('Completed');

    // Also confirm the fault update was captured earlier
    const faultedCellUpdated = cellUpdatedBroadcasts.find(b => b.payload.status === 'Faulted');
    expect(faultedCellUpdated).toBeDefined();
    expect(faultedCellUpdated!.payload.status).toBe('Faulted');
  });

  it('Cleanup Step 4: CELL_UPDATED with status Completed is broadcast exactly once per cell run', async () => {
    const completedBroadcasts: any[] = [];

    queueEngine.setCallbacks({
      onCellComplete: (cell) => {
        if (cell.status === 'Completed') {
          completedBroadcasts.push({ type: 'CELL_UPDATED', status: cell.status });
        }
      }
    });

    queueEngine.setQueueItems([{ cellId: 'CELL-01', order: 1 }]);
    simulationEngine.setSpeedMultiplier(100.0);
    await queueEngine.startQueue();
    // Wait for the run to finish
    await new Promise(r => setTimeout(r, 600));

    expect(completedBroadcasts.length).toBe(1);
    expect(completedBroadcasts[0].status).toBe('Completed');
  });

  it('Bug 8: After each cell run ends, exactly one ProductionHistoryRecord is recorded in /api/production/history and QueueItem.workpieceSerialNumbers is filled', async () => {
    // 1. Manual run record test
    simulationEngine.setSpeedMultiplier(100.0);
    expect(stateManager.getHistory().length).toBe(0);

    const manualResult = await simulationEngine.executeCell('CELL-01');
    expect(manualResult).toBe(true);

    const historyAfterManual = stateManager.getHistory();
    expect(historyAfterManual.length).toBe(1);
    const manualRec = historyAfterManual[0];
    expect(manualRec.cellId).toBe('CELL-01');
    expect(manualRec.status).toBe('Completed');
    expect(manualRec.queueId).toBeUndefined();
    expect(manualRec.totalBeads).toBe(3);
    expect(manualRec.completedBeads).toBe(3);
    expect(manualRec.workpieceSerials.length).toBeGreaterThan(0);
    expect(manualRec.csvFilesCount).toBeGreaterThan(0);
    expect(manualRec.startedAt).toBeDefined();
    expect(manualRec.completedAt).toBeDefined();

    // 2. Queue run record test
    queueEngine.setQueueItems([{ cellId: 'CELL-01', order: 1 }]);
    await queueEngine.startQueue();
    await new Promise(r => setTimeout(r, 600));

    const historyAfterQueue = stateManager.getHistory();
    expect(historyAfterQueue.length).toBe(2);
    const queueRec = historyAfterQueue[0];
    expect(queueRec.cellId).toBe('CELL-01');
    expect(queueRec.status).toBe('Completed');
    expect(queueRec.queueId).toBe('DEFAULT-QUEUE');
    expect(queueRec.workpieceSerials.length).toBeGreaterThan(0);

    // QueueItem.workpieceSerialNumbers must be filled
    const q = queueEngine.getQueue();
    expect(q.items[0].workpieceSerialNumbers.length).toBeGreaterThan(0);
    expect(q.items[0].workpieceSerialNumbers).toEqual(queueRec.workpieceSerials);

    // 3. Faulted run record test
    simulationEngine.setSpeedMultiplier(1.0);
    const runFaultPromise = simulationEngine.executeCell('CELL-01');
    await new Promise(r => setTimeout(r, 40));
    simulationEngine.injectFault('CELL-01', undefined, 'Interlock triggered');
    try {
      await runFaultPromise;
    } catch {}

    const historyAfterFault = stateManager.getHistory();
    expect(historyAfterFault.length).toBe(3);
    const faultRec = historyAfterFault[0];
    expect(faultRec.status).toBe('Faulted');
    expect(faultRec.faultReason).toContain('Interlock triggered');

    // 4. Stopped run record test
    simulationEngine.clearFault('CELL-01');
    const runStopPromise = simulationEngine.executeCell('CELL-01');
    await new Promise(r => setTimeout(r, 40));
    simulationEngine.stopCell('CELL-01');
    try {
      await runStopPromise;
    } catch {}

    const historyAfterStop = stateManager.getHistory();
    expect(historyAfterStop.length).toBe(4);
    const stopRec = historyAfterStop[0];
    expect(stopRec.status).toBe('Stopped');
  });

  it('Bug 9: Daily WELDEVLOG preserves multiple workSNs in metadata workSNs array, beadRecordsCount counts rows, and returns 404 when no match', async () => {
    const ctrl = 'SN-TRACE-DAILY';
    const workSN1 = 'W111111111';
    const workSN2 = 'W222222222';
    const dummyBead1 = { beadNumber: 1, durationSeconds: 0.1, targetCurrent: 200, targetVoltage: 24, wireFeedRate: 8, gasFlowRate: 15, lengthMm: 50, travelSpeed: 40, status: 'Pending' } as any;
    const dummyBead2 = { beadNumber: 2, durationSeconds: 0.1, targetCurrent: 210, targetVoltage: 25, wireFeedRate: 8.5, gasFlowRate: 15, lengthMm: 60, travelSpeed: 45, status: 'Pending' } as any;

    // Write 2 beads for workSN1
    await csvWriter.writeWeldevlog(ctrl, 'CELL-01', workSN1, 'PRG-01', 'SUB-01', dummyBead1);
    await csvWriter.writeWaveform(ctrl, 'CELL-01', 'Panasonic TM-1400', workSN1, 'PRG-01', 'SUB-01', dummyBead1);
    await csvWriter.writeWeldevlog(ctrl, 'CELL-01', workSN1, 'PRG-01', 'SUB-01', dummyBead2);
    await csvWriter.writeWaveform(ctrl, 'CELL-01', 'Panasonic TM-1400', workSN1, 'PRG-01', 'SUB-01', dummyBead2);

    // Write 1 bead for workSN2 to the SAME daily log
    await csvWriter.writeWeldevlog(ctrl, 'CELL-01', workSN2, 'PRG-01', 'SUB-01', dummyBead1);
    await csvWriter.writeWaveform(ctrl, 'CELL-01', 'Panasonic TM-1400', workSN2, 'PRG-01', 'SUB-01', dummyBead1);

    // Check metadata store: daily WELDEVLOG must have workSNs containing both workSN1 and workSN2
    const dailyMeta = csvWriter.getAllMetadata().find(f => f.fileType === 'WELDEVLOG' && f.controllerSN === ctrl);
    expect(dailyMeta).toBeDefined();
    expect(dailyMeta?.workSNs).toContain(workSN1);
    expect(dailyMeta?.workSNs).toContain(workSN2);

    // Setup Fastify app to test /api/traceability/:workSN
    const Fastify = (await import('fastify')).default;
    const { traceabilityRoutes } = await import('../routes/traceability.js');
    const app = Fastify();
    await app.register(traceabilityRoutes, { stateManager, csvWriter });

    // Query workSN1: should return 200, associated files, and beadRecordsCount === 2
    const res1 = await app.inject({ method: 'GET', url: `/api/traceability/${workSN1}` });
    expect(res1.statusCode).toBe(200);
    const body1 = JSON.parse(res1.body);
    expect(body1.workSN).toBe(workSN1);
    expect(body1.beadRecordsCount).toBe(2);
    expect(body1.associatedCsvFiles.some((f: any) => f.fileType === 'WELDEVLOG')).toBe(true);

    // Query workSN2: should return 200 and beadRecordsCount === 1
    const res2 = await app.inject({ method: 'GET', url: `/api/traceability/${workSN2}` });
    expect(res2.statusCode).toBe(200);
    const body2 = JSON.parse(res2.body);
    expect(body2.beadRecordsCount).toBe(1);

    // Query unknown workSN: must return 404
    const res404 = await app.inject({ method: 'GET', url: '/api/traceability/W999999999' });
    expect(res404.statusCode).toBe(404);
  });

  it('Quick check 1: If executeCell throws before run starts (equipment locked, already simulating, faulted), no ProductionHistoryRecord is written', async () => {
    expect(stateManager.getHistory().length).toBe(0);

    // 1. Faulted pre-check
    stateManager.updateCellStatus('CELL-01', 'Faulted', 'Pre-existing fault');
    await expect(simulationEngine.executeCell('CELL-01')).rejects.toThrow(/Faulted/);
    expect(stateManager.getHistory().length).toBe(0);

    simulationEngine.clearFault('CELL-01');

    // 2. Cell already simulating
    simulationEngine.setSpeedMultiplier(1.0);
    const activeRun = simulationEngine.executeCell('CELL-01');
    await new Promise(r => setTimeout(r, 40));
    await expect(simulationEngine.executeCell('CELL-01')).rejects.toThrow(/already actively simulating/);

    // Clean up active run with stopCell
    simulationEngine.stopCell('CELL-01');
    try { await activeRun; } catch {}
    const historyCount = stateManager.getHistory().length;

    // 3. Equipment locked
    equipmentManager.reserveEquipmentForCell('OTHER-CELL', ['R1'], ['F1']);
    await expect(simulationEngine.executeCell('CELL-01')).rejects.toThrow(/currently in use|Equipment/);
    expect(stateManager.getHistory().length).toBe(historyCount);
  });

  it('Quick check 2: For a stopped run, completedBeads must be less than totalBeads and equal the number of beads with status Completed', async () => {
    simulationEngine.setSpeedMultiplier(5.0);
    let stopTriggered = false;

    const runPromise = simulationEngine.executeCell('CELL-01', {
      onBeadComplete: (bead) => {
        if (!stopTriggered && bead.beadNumber === 1) {
          stopTriggered = true;
          simulationEngine.stopCell('CELL-01');
        }
      }
    });

    try {
      await runPromise;
    } catch {}

    const history = stateManager.getHistory();
    const stoppedRecord = history.find(h => h.status === 'Stopped');
    expect(stoppedRecord).toBeDefined();
    expect(stoppedRecord!.completedBeads).toBeLessThan(stoppedRecord!.totalBeads);

    const cell = stateManager.getCellById('CELL-01')!;
    const actualCompletedBeads = cell.programs.flatMap(p => p.subPrograms.flatMap(s => s.beads)).filter(b => b.status === 'Completed').length;
    expect(stoppedRecord!.completedBeads).toBe(actualCompletedBeads);
    expect(stoppedRecord!.completedBeads).toBe(1);
    expect(stoppedRecord!.totalBeads).toBe(3);
  });

  it('Quick check 3: CELL_UPDATED Completed is broadcast exactly once per run and item only marked Completed when executeCell returns true', async () => {
    const completedBroadcasts: any[] = [];

    queueEngine.setCallbacks({
      onCellComplete: (cell) => {
        if (cell.status === 'Completed') {
          completedBroadcasts.push({ type: 'CELL_UPDATED', status: cell.status });
        }
      }
    });

    queueEngine.setQueueItems([{ cellId: 'CELL-01', order: 1 }]);
    simulationEngine.setSpeedMultiplier(100.0);
    await queueEngine.startQueue();
    await new Promise(r => setTimeout(r, 600));

    expect(completedBroadcasts.length).toBe(1);
    expect(completedBroadcasts[0].status).toBe('Completed');

    // Verify: If executeCell returns false, queue item is NOT marked Completed
    const executeCellSpy = vi.spyOn(simulationEngine, 'executeCell').mockResolvedValueOnce(false);
    queueEngine.setQueueItems([{ cellId: 'CELL-01', order: 1 }]);
    await queueEngine.startQueue();
    await new Promise(r => setTimeout(r, 200));

    const q = queueEngine.getQueue();
    expect(q.items[0].status).not.toBe('Completed');
    expect(q.items[0].csvStatus).toBe('Failed');
    executeCellSpy.mockRestore();
  });

  it('Bug 10: pauseQueue sets pauseRequested=true while cell runs, status switches to Paused only after cell finishes, and resumeQueue clears it', async () => {
    // 2 cells
    stateManager.createCell({
      id: 'CELL-PAUSE-02',
      name: 'Second Queue Cell',
      description: 'Second cell for pause test',
      status: 'Ready',
      robots: [{ id: 'ROBOT-PAUSE-02', name: 'Arm P2', controllerSerialNumber: 'SN-P2', model: 'Panasonic TM-1400', cellId: 'CELL-PAUSE-02', status: 'Ready', arcOn: false }],
      fixtures: [{ id: 'FIX-PAUSE-02', name: 'Table P2', cellId: 'CELL-PAUSE-02', status: 'Ready', assignedRobotIds: ['ROBOT-PAUSE-02'], currentBeadIndex: 0, totalBeads: 1, progressPct: 0 }],
      programs: [{ id: 'PRG-P2', name: 'P2', workpieceType: 'Sheet', subPrograms: [{ id: 'SUB-P2', name: 'S2', description: '', beads: [{ beadNumber: 1, targetCurrent: 200, targetVoltage: 24, travelSpeed: 45, wireFeedRate: 8, gasFlowRate: 15, durationSeconds: 0.2, lengthMm: 50, status: 'Pending' }] }] }],
      assignments: [{ fixtureId: 'FIX-PAUSE-02', robotIds: ['ROBOT-PAUSE-02'], programId: 'PRG-P2' }],
      createdAt: new Date().toISOString()
    });

    queueEngine.setQueueItems([
      { cellId: 'CELL-01', order: 1 },
      { cellId: 'CELL-PAUSE-02', order: 2 }
    ]);

    simulationEngine.setSpeedMultiplier(25.0);
    await queueEngine.startQueue();
    await new Promise(r => setTimeout(r, 40));

    // While cell 1 is running, pauseQueue sets pauseRequested=true, status stays Running
    queueEngine.pauseQueue();
    const runningPaused = queueEngine.getQueue();
    expect(runningPaused.status).toBe('Running');
    expect(runningPaused.pauseRequested).toBe(true);

    // Speed up to complete cell 1
    simulationEngine.setSpeedMultiplier(100.0);
    await new Promise(r => setTimeout(r, 800));

    // After cell finishes, status switches to Paused and pauseRequested is false
    const afterCellFinishes = queueEngine.getQueue();
    expect(afterCellFinishes.status).toBe('Paused');
    expect(afterCellFinishes.pauseRequested).toBe(false);
    expect(afterCellFinishes.items[0].status).toBe('Completed');
    expect(afterCellFinishes.items[1].status).toBe('Ready');

    // Calling resumeQueue clears pause and resumes queue
    queueEngine.resumeQueue();
    const resumed = queueEngine.getQueue();
    expect(resumed.status).toBe('Running');
    expect(resumed.pauseRequested).toBe(false);

    await new Promise(r => setTimeout(r, 600));
    expect(queueEngine.getQueue().status).toBe('Completed');
  });

  it('Bug 11: deleteCell blocked when active in queue and removes finished items; updateCell refused while Queued or Running', async () => {
    stateManager.createCell({
      id: 'CELL-DEL-01',
      name: 'Cell To Delete',
      description: 'Test cell for deletion and update',
      status: 'Ready',
      robots: [{ id: 'ROBOT-DEL-01', name: 'Arm Del', controllerSerialNumber: 'SN-DEL-01', model: 'Panasonic TM-1400', cellId: 'CELL-DEL-01', status: 'Ready', arcOn: false }],
      fixtures: [{ id: 'FIX-DEL-01', name: 'Table Del', cellId: 'CELL-DEL-01', status: 'Ready', assignedRobotIds: ['ROBOT-DEL-01'], currentBeadIndex: 0, totalBeads: 1, progressPct: 0 }],
      programs: [{ id: 'PRG-DEL', name: 'P-Del', workpieceType: 'Sheet', subPrograms: [{ id: 'SUB-DEL', name: 'S-Del', description: '', beads: [{ beadNumber: 1, targetCurrent: 200, targetVoltage: 24, travelSpeed: 45, wireFeedRate: 8, gasFlowRate: 15, durationSeconds: 0.1, lengthMm: 50, status: 'Pending' }] }] }],
      assignments: [{ fixtureId: 'FIX-DEL-01', robotIds: ['ROBOT-DEL-01'], programId: 'PRG-DEL' }],
      createdAt: new Date().toISOString()
    });

    // Setup Fastify app with cellRoutes
    const Fastify = (await import('fastify')).default;
    const { cellRoutes } = await import('../routes/cells.js');
    const mockWs = { broadcast: vi.fn() } as any;
    const app = Fastify();
    await app.register(cellRoutes, { stateManager, simulationEngine, wsHandler: mockWs, equipmentManager, queueEngine });

    // 1. Put CELL-DEL-01 in queue (status Waiting / Ready)
    queueEngine.setQueueItems([{ cellId: 'CELL-DEL-01', order: 1 }]);

    // Deleting active cell in queue must fail with 400
    const delResActive = await app.inject({ method: 'DELETE', url: '/api/cells/CELL-DEL-01' });
    expect(delResActive.statusCode).toBe(400);
    expect(JSON.parse(delResActive.body).error).toMatch(/active items in the production queue/i);
    expect(stateManager.getCellById('CELL-DEL-01')).toBeDefined();

    // 2. Mark queue item as Completed
    queueEngine.getQueue().items[0].status = 'Completed';

    // Deleting now allowed: removes finished queue items and deletes cell
    const delResAllowed = await app.inject({ method: 'DELETE', url: '/api/cells/CELL-DEL-01' });
    expect(delResAllowed.statusCode).toBe(200);
    expect(stateManager.getCellById('CELL-DEL-01')).toBeUndefined();
    expect(queueEngine.getQueue().items.some(it => it.cellId === 'CELL-DEL-01')).toBe(false);

    // 3. updateCell refused while Queued or Running
    stateManager.createCell({
      id: 'CELL-UPD-01',
      name: 'Cell To Update',
      description: 'Test cell for update',
      status: 'Ready',
      robots: [{ id: 'ROBOT-UPD-01', name: 'Arm Upd', controllerSerialNumber: 'SN-UPD-01', model: 'Panasonic TM-1400', cellId: 'CELL-UPD-01', status: 'Ready', arcOn: false }],
      fixtures: [{ id: 'FIX-UPD-01', name: 'Table Upd', cellId: 'CELL-UPD-01', status: 'Ready', assignedRobotIds: ['ROBOT-UPD-01'], currentBeadIndex: 0, totalBeads: 1, progressPct: 0 }],
      programs: [{ id: 'PRG-UPD', name: 'P-Upd', workpieceType: 'Sheet', subPrograms: [{ id: 'SUB-UPD', name: 'S-Upd', description: '', beads: [{ beadNumber: 1, targetCurrent: 200, targetVoltage: 24, travelSpeed: 45, wireFeedRate: 8, gasFlowRate: 15, durationSeconds: 0.1, lengthMm: 50, status: 'Pending' }] }] }],
      assignments: [{ fixtureId: 'FIX-UPD-01', robotIds: ['ROBOT-UPD-01'], programId: 'PRG-UPD' }],
      createdAt: new Date().toISOString()
    });

    // When Queued:
    stateManager.updateCellStatus('CELL-UPD-01', 'Queued');
    const putQueued = await app.inject({ method: 'PUT', url: '/api/cells/CELL-UPD-01', payload: { name: 'New Name' } });
    expect(putQueued.statusCode).toBe(400);
    expect(JSON.parse(putQueued.body).error).toMatch(/actively running or queued/i);

    // When Running:
    stateManager.updateCellStatus('CELL-UPD-01', 'Running');
    const putRunning = await app.inject({ method: 'PUT', url: '/api/cells/CELL-UPD-01', payload: { name: 'New Name' } });
    expect(putRunning.statusCode).toBe(400);
    expect(JSON.parse(putRunning.body).error).toMatch(/actively running or queued/i);

    // When Ready:
    stateManager.updateCellStatus('CELL-UPD-01', 'Ready');
    const putReady = await app.inject({ method: 'PUT', url: '/api/cells/CELL-UPD-01', payload: { name: 'Updated Name' } });
    expect(putReady.statusCode).toBe(200);
    expect(stateManager.getCellById('CELL-UPD-01')?.name).toBe('Updated Name');
  });

  it('Bug 12: manual-start pre-checks return 409 synchronously without FAULT_INJECTED, honors fixtureId, and refuses while queue has cell active', async () => {
    const Fastify = (await import('fastify')).default;
    const { cellRoutes } = await import('../routes/cells.js');
    const broadcastEvents: any[] = [];
    const mockWs = {
      broadcast: (type: string, payload: any) => {
        broadcastEvents.push({ type, payload });
      }
    } as any;
    const app = Fastify();
    await app.register(cellRoutes, { stateManager, simulationEngine, wsHandler: mockWs, equipmentManager, queueEngine });

    // Pre-check 1: Cell faulted -> 409, no FAULT_INJECTED broadcast
    stateManager.updateCellStatus('CELL-01', 'Faulted', 'Manual test fault');
    broadcastEvents.length = 0;
    const faultRes = await app.inject({ method: 'POST', url: '/api/cells/CELL-01/manual-start' });
    expect(faultRes.statusCode).toBe(409);
    expect(JSON.parse(faultRes.body).error).toMatch(/Faulted/i);
    expect(broadcastEvents.some(e => e.type === 'FAULT_INJECTED')).toBe(false);

    simulationEngine.clearFault('CELL-01');

    // Pre-check 2: Equipment locked by another cell -> 409, no FAULT_INJECTED broadcast
    equipmentManager.reserveEquipmentForCell('OTHER-CELL-LOCK', ['R1'], []);
    broadcastEvents.length = 0;
    const lockRes = await app.inject({ method: 'POST', url: '/api/cells/CELL-01/manual-start' });
    expect(lockRes.statusCode).toBe(409);
    expect(JSON.parse(lockRes.body).error).toMatch(/locked|in use/i);
    expect(broadcastEvents.some(e => e.type === 'FAULT_INJECTED')).toBe(false);

    equipmentManager.releaseEquipmentForCell('OTHER-CELL-LOCK');

    // Pre-check 3: Refuse manual start while queue is Running with this cell active
    queueEngine.setQueueItems([{ cellId: 'CELL-01', order: 1 }]);
    simulationEngine.setSpeedMultiplier(1.0);
    await queueEngine.startQueue();
    await new Promise(r => setTimeout(r, 40));

    const queueRunningRes = await app.inject({ method: 'POST', url: '/api/cells/CELL-01/manual-start' });
    expect(queueRunningRes.statusCode).toBe(409);
    expect(JSON.parse(queueRunningRes.body).error).toMatch(/Queue is currently running with this cell active/i);

    // Stop queue
    queueEngine.stopQueue();
    await new Promise(r => setTimeout(r, 50));
    simulationEngine.clearFault('CELL-01');

    // Pre-check 4 & Feature: Honor optional fixtureId: runs only that fixture's assignment
    stateManager.createCell({
      id: 'CELL-MULTI-TARGET',
      name: 'Cell Multi Target',
      description: 'Cell with 2 fixtures for fixtureId test',
      status: 'Ready',
      robots: [
        { id: 'ROBOT-TGT-01', name: 'Arm T1', controllerSerialNumber: 'SN-T1', model: 'Panasonic TM-1400', cellId: 'CELL-MULTI-TARGET', status: 'Ready', arcOn: false },
        { id: 'ROBOT-TGT-02', name: 'Arm T2', controllerSerialNumber: 'SN-T2', model: 'Panasonic TM-1400', cellId: 'CELL-MULTI-TARGET', status: 'Ready', arcOn: false }
      ],
      fixtures: [
        { id: 'FIX-TGT-A', name: 'Table A', cellId: 'CELL-MULTI-TARGET', status: 'Ready', assignedRobotIds: ['ROBOT-TGT-01'], currentBeadIndex: 0, totalBeads: 1, progressPct: 0 },
        { id: 'FIX-TGT-B', name: 'Table B', cellId: 'CELL-MULTI-TARGET', status: 'Ready', assignedRobotIds: ['ROBOT-TGT-02'], currentBeadIndex: 0, totalBeads: 1, progressPct: 0 }
      ],
      programs: [
        { id: 'PRG-TGT-A', name: 'P-A', workpieceType: 'Sheet', subPrograms: [{ id: 'SUB-A', name: 'S-A', description: '', beads: [{ beadNumber: 1, targetCurrent: 200, targetVoltage: 24, travelSpeed: 45, wireFeedRate: 8, gasFlowRate: 15, durationSeconds: 0.1, lengthMm: 50, status: 'Pending' }] }] },
        { id: 'PRG-TGT-B', name: 'P-B', workpieceType: 'Sheet', subPrograms: [{ id: 'SUB-B', name: 'S-B', description: '', beads: [{ beadNumber: 1, targetCurrent: 210, targetVoltage: 25, travelSpeed: 45, wireFeedRate: 8, gasFlowRate: 15, durationSeconds: 0.1, lengthMm: 50, status: 'Pending' }] }] }
      ],
      assignments: [
        { fixtureId: 'FIX-TGT-A', robotIds: ['ROBOT-TGT-01'], programId: 'PRG-TGT-A' },
        { fixtureId: 'FIX-TGT-B', robotIds: ['ROBOT-TGT-02'], programId: 'PRG-TGT-B' }
      ],
      createdAt: new Date().toISOString()
    });

    simulationEngine.setSpeedMultiplier(100.0);
    const targetRes = await app.inject({
      method: 'POST',
      url: '/api/cells/CELL-MULTI-TARGET/manual-start',
      payload: { fixtureId: 'FIX-TGT-A' }
    });
    expect(targetRes.statusCode).toBe(200);

    // Wait for simulation to finish
    await new Promise(r => setTimeout(r, 500));

    const finalCell = stateManager.getCellById('CELL-MULTI-TARGET')!;
    const fixA = finalCell.fixtures.find(f => f.id === 'FIX-TGT-A')!;
    const fixB = finalCell.fixtures.find(f => f.id === 'FIX-TGT-B')!;
    expect(fixA.status).toBe('Completed');
    expect(fixB.status).toBe('Ready');
  });

  it('Step 6 Verification 1: executeCell with targetFixtureId on 2-fixture cell releases locks, records history for target only, and enables subsequent full run', async () => {
    stateManager.createCell({
      id: 'CELL-TARGET-VERIF',
      name: 'Cell Target Verif',
      description: 'Cell for targeted verification',
      status: 'Ready',
      robots: [
        { id: 'ROBOT-TV-01', name: 'Arm TV1', controllerSerialNumber: 'SN-TV1', model: 'Panasonic TM-1400', cellId: 'CELL-TARGET-VERIF', status: 'Ready', arcOn: false },
        { id: 'ROBOT-TV-02', name: 'Arm TV2', controllerSerialNumber: 'SN-TV2', model: 'Panasonic TM-1400', cellId: 'CELL-TARGET-VERIF', status: 'Ready', arcOn: false }
      ],
      fixtures: [
        { id: 'FIX-TV-A', name: 'Table TV A', cellId: 'CELL-TARGET-VERIF', status: 'Ready', assignedRobotIds: ['ROBOT-TV-01'], currentBeadIndex: 0, totalBeads: 2, progressPct: 0 },
        { id: 'FIX-TV-B', name: 'Table TV B', cellId: 'CELL-TARGET-VERIF', status: 'Ready', assignedRobotIds: ['ROBOT-TV-02'], currentBeadIndex: 0, totalBeads: 1, progressPct: 0 }
      ],
      programs: [
        {
          id: 'PRG-TV-A',
          name: 'P-TV-A',
          workpieceType: 'Sheet',
          subPrograms: [{
            id: 'SUB-TV-A',
            name: 'S-A',
            description: '',
            beads: [
              { beadNumber: 1, targetCurrent: 200, targetVoltage: 24, travelSpeed: 45, wireFeedRate: 8, gasFlowRate: 15, durationSeconds: 0.1, lengthMm: 50, status: 'Pending' },
              { beadNumber: 2, targetCurrent: 210, targetVoltage: 25, travelSpeed: 45, wireFeedRate: 8, gasFlowRate: 15, durationSeconds: 0.1, lengthMm: 50, status: 'Pending' }
            ]
          }]
        },
        {
          id: 'PRG-TV-B',
          name: 'P-TV-B',
          workpieceType: 'Sheet',
          subPrograms: [{
            id: 'SUB-TV-B',
            name: 'S-B',
            description: '',
            beads: [
              { beadNumber: 3, targetCurrent: 220, targetVoltage: 25, travelSpeed: 45, wireFeedRate: 8, gasFlowRate: 15, durationSeconds: 0.1, lengthMm: 50, status: 'Pending' }
            ]
          }]
        }
      ],
      assignments: [
        { fixtureId: 'FIX-TV-A', robotIds: ['ROBOT-TV-01'], programId: 'PRG-TV-A' },
        { fixtureId: 'FIX-TV-B', robotIds: ['ROBOT-TV-02'], programId: 'PRG-TV-B' }
      ],
      createdAt: new Date().toISOString()
    });

    simulationEngine.setSpeedMultiplier(100.0);
    const histBefore = stateManager.getHistory().length;

    // 1. Run only FIX-TV-A
    const runResult = await simulationEngine.executeCell('CELL-TARGET-VERIF', {}, 'FIX-TV-A');
    expect(runResult).toBe(true);

    const cellAfterTarget = stateManager.getCellById('CELL-TARGET-VERIF')!;
    expect(cellAfterTarget.status).toBe('Completed');
    expect(cellAfterTarget.status).not.toBe('Running');
    expect(cellAfterTarget.status).not.toBe('Faulted');

    // All equipment locks must be released
    expect(equipmentManager.isEquipmentInUse('ROBOT-TV-01')).toBe(false);
    expect(equipmentManager.isEquipmentInUse('ROBOT-TV-02')).toBe(false);
    expect(equipmentManager.isEquipmentInUse('FIX-TV-A')).toBe(false);
    expect(equipmentManager.isEquipmentInUse('FIX-TV-B')).toBe(false);

    // Exactly one history record written with totalBeads/completedBeads for FIX-TV-A only (2 beads)
    const histAfterTarget = stateManager.getHistory();
    expect(histAfterTarget.length).toBe(histBefore + 1);
    const targetHist = histAfterTarget[0];
    expect(targetHist.totalBeads).toBe(2);
    expect(targetHist.completedBeads).toBe(2);

    // 2. Second normal full-cell run must still work and reset all fixtures at start
    const fullRunResult = await simulationEngine.executeCell('CELL-TARGET-VERIF');
    expect(fullRunResult).toBe(true);

    const cellAfterFull = stateManager.getCellById('CELL-TARGET-VERIF')!;
    expect(cellAfterFull.status).toBe('Completed');
    const fixA = cellAfterFull.fixtures.find(f => f.id === 'FIX-TV-A')!;
    const fixB = cellAfterFull.fixtures.find(f => f.id === 'FIX-TV-B')!;
    expect(fixA.status).toBe('Completed');
    expect(fixB.status).toBe('Completed');
    expect(equipmentManager.isEquipmentInUse('ROBOT-TV-01')).toBe(false);
    expect(equipmentManager.isEquipmentInUse('ROBOT-TV-02')).toBe(false);

    const histAfterFull = stateManager.getHistory();
    expect(histAfterFull.length).toBe(histBefore + 2);
    const fullHist = histAfterFull[0];
    expect(fullHist.totalBeads).toBe(3);
    expect(fullHist.completedBeads).toBe(3);
  });

  it('Step 6 Verification 2: stopQueue clears pauseRequested so restarting does not pause itself', async () => {
    queueEngine.setQueueItems([
      { cellId: 'CELL-01', order: 1 }
    ]);

    simulationEngine.setSpeedMultiplier(10.0);
    await queueEngine.startQueue();
    await new Promise(r => setTimeout(r, 40));

    // Pause during run
    queueEngine.pauseQueue();
    expect(queueEngine.getQueue().pauseRequested).toBe(true);

    // Stop queue
    queueEngine.stopQueue();
    const stoppedQueue = queueEngine.getQueue();
    expect(stoppedQueue.status).toBe('Stopped');
    expect(stoppedQueue.pauseRequested).toBe(false);

    // Allow stop to cleanly settle
    await new Promise(r => setTimeout(r, 60));

    // Start queue again: must not pause itself, should complete
    simulationEngine.setSpeedMultiplier(100.0);
    await queueEngine.startQueue();
    await new Promise(r => setTimeout(r, 600));

    const finalQueue = queueEngine.getQueue();
    expect(finalQueue.status).toBe('Completed');
    expect(finalQueue.pauseRequested).toBe(false);
  });

  it('Step 6 Verification 3: If pause is requested during the LAST cell, the queue must end Completed (not Paused)', async () => {
    queueEngine.setQueueItems([
      { cellId: 'CELL-01', order: 1 }
    ]);

    simulationEngine.setSpeedMultiplier(15.0);
    await queueEngine.startQueue();
    await new Promise(r => setTimeout(r, 40));

    // Pause requested during CELL-01 (the only/last cell in queue)
    queueEngine.pauseQueue();
    const runningQueue = queueEngine.getQueue();
    expect(runningQueue.status).toBe('Running');
    expect(runningQueue.pauseRequested).toBe(true);

    // Speed up and let the cell finish
    simulationEngine.setSpeedMultiplier(100.0);
    await new Promise(r => setTimeout(r, 600));

    // Because this was the last cell, queue must end Completed, not Paused
    const finishedQueue = queueEngine.getQueue();
    expect(finishedQueue.status).toBe('Completed');
    expect(finishedQueue.pauseRequested).toBe(false);
    expect(finishedQueue.items[0].status).toBe('Completed');
  });

  // Bug 13: GET /api/csv-output/content security and directory traversal protection
  it('Bug 13: GET /api/csv-output/content rejects path traversal and files outside csvOutputDir with 403', async () => {
    const Fastify = (await import('fastify')).default;
    const { csvRoutes } = await import('../routes/csv.js');

    const app = Fastify();
    await app.register(csvRoutes, { csvWriter });

    // 1. Path traversal: ../../package.json must be rejected with 403
    const traversalRes = await app.inject({
      method: 'GET',
      url: '/api/csv-output/content?path=../../package.json'
    });
    expect(traversalRes.statusCode).toBe(403);
    expect(JSON.parse(traversalRes.body).error).toMatch(/forbidden|access denied/i);

    // 2. Absolute path outside the allowed output directory must be rejected with 403
    const outsidePath = path.resolve(process.cwd(), 'package.json');
    const outsideRes = await app.inject({
      method: 'GET',
      url: `/api/csv-output/content?path=${encodeURIComponent(outsidePath)}`
    });
    expect(outsideRes.statusCode).toBe(403);
    expect(JSON.parse(outsideRes.body).error).toMatch(/forbidden|access denied/i);

    // 3. Absolute path to a non-csv or outside csv file
    const outsideCsv = path.resolve(process.cwd(), 'data', 'outside.csv');
    const outsideCsvRes = await app.inject({
      method: 'GET',
      url: `/api/csv-output/content?path=${encodeURIComponent(outsideCsv)}`
    });
    expect(outsideCsvRes.statusCode).toBe(403);

    // 4. Legitimate CSV file inside output directory is allowed with 200
    const ctrlDir = path.join(testOutputDir, 'SN-TEST-VALID');
    fs.mkdirSync(ctrlDir, { recursive: true });
    const validFile = path.join(ctrlDir, 'test_output.csv');
    fs.writeFileSync(validFile, 'Header1,Header2\r\nVal1,Val2\r\n', 'utf-8');

    const validRes = await app.inject({
      method: 'GET',
      url: `/api/csv-output/content?path=${encodeURIComponent(validFile)}`
    });
    expect(validRes.statusCode).toBe(200);
    const body = JSON.parse(validRes.body);
    expect(body.content).toContain('Header1,Header2');
  });

  // Bug 14: Barcode publication reasons, frontend response, and zero CSV footprint
  it('Bug 14: publishBarcode reports publishedSuccessfully=false with reason, and barcode is never written to CSV', async () => {
    const Fastify = (await import('fastify')).default;
    const { barcodeRoutes } = await import('../routes/barcode.js');

    // 1. WAMP disabled: returns publishedSuccessfully=false and reason='WAMP disabled'
    wampClient.setDisabled(true);
    const resDisabled = await wampClient.publishBarcode('CELL-01', 'BARCODE-TEST-DISABLED');
    expect(resDisabled.publishedSuccessfully).toBe(false);
    expect(resDisabled.reason).toBe('WAMP disabled');
    expect(resDisabled.barcode).toBe('BARCODE-TEST-DISABLED');

    // 2. WAMP enabled (not implemented): returns publishedSuccessfully=false and reason='WAMP publish not implemented'
    wampClient.setDisabled(false);
    const resEnabled = await wampClient.publishBarcode('CELL-01', 'BARCODE-TEST-ENABLED');
    expect(resEnabled.publishedSuccessfully).toBe(false);
    expect(resEnabled.reason).toBe('WAMP publish not implemented');
    expect(resEnabled.barcode).toBe('BARCODE-TEST-ENABLED');

    // 3. REST endpoint /api/barcode/scan returns scan result for frontend rendering
    const dummyWs = { broadcast: vi.fn() } as any;
    const app = Fastify();
    await app.register(barcodeRoutes, { wampClient, wsHandler: dummyWs });

    wampClient.setDisabled(true);
    const scanResponse = await app.inject({
      method: 'POST',
      url: '/api/barcode/scan',
      payload: { cellId: 'CELL-01', barcode: 'BARCODE-FRONTEND-RENDER' }
    });
    expect(scanResponse.statusCode).toBe(200);
    const scanBody = JSON.parse(scanResponse.body);
    expect(scanBody.barcode).toBe('BARCODE-FRONTEND-RENDER');
    expect(scanBody.publishedSuccessfully).toBe(false);
    expect(scanBody.reason).toBe('WAMP disabled');
    expect(dummyWs.broadcast).toHaveBeenCalledWith('BARCODE_SCANNED', expect.objectContaining({
      barcode: 'BARCODE-FRONTEND-RENDER'
    }));

    // 4. Confirm barcode is never written to any CSV file during simulation
    await simulationEngine.executeCell('CELL-01');
    const allMeta = csvWriter.getAllMetadata();
    expect(allMeta.length).toBeGreaterThan(0);
    for (const meta of allMeta) {
      const content = fs.readFileSync(meta.path, 'utf-8');
      expect(content).not.toContain('BARCODE-TEST-DISABLED');
      expect(content).not.toContain('BARCODE-TEST-ENABLED');
      expect(content).not.toContain('BARCODE-FRONTEND-RENDER');
    }
  });

  // Bug 15: scanExistingFilesFromDisk leaves cellId empty, and getMetadataByCell matches by controllerSN
  it('Bug 15: scanExistingFilesFromDisk leaves cellId empty, and getMetadataByCell matches by controllerSN against cell robots', async () => {
    // 1. Create files on disk under two different controller SNs before initializing csvWriter
    const preExistingDir = path.join(tempRootDir, `pre-existing-${Date.now()}`);
    const ctrlA = 'SN-PRE-CTRL-A';
    const ctrlB = 'SN-PRE-CTRL-B';
    fs.mkdirSync(path.join(preExistingDir, ctrlA), { recursive: true });
    fs.mkdirSync(path.join(preExistingDir, ctrlB), { recursive: true });

    const fileA = path.join(preExistingDir, ctrlA, '20261026_WELDEVLOG.csv');
    const fileB = path.join(preExistingDir, ctrlB, '20261026_WELDEVLOG.csv');
    fs.writeFileSync(fileA, 'HEADER\r\nCOLUMNS\r\n', 'utf-8');
    fs.writeFileSync(fileB, 'HEADER\r\nCOLUMNS\r\n', 'utf-8');

    // 2. Initialize writer pointing to preExistingDir
    const preWriter = new PanasonicCsvWriter(preExistingDir);
    const scanned = preWriter.getAllMetadata();
    expect(scanned.length).toBe(2);

    // Confirm cellId is left empty (not hardcoded to 'CELL-01')
    for (const meta of scanned) {
      expect(meta.cellId).toBe('');
    }

    // 3. Configure cell in stateManager with robot on ctrlA
    const cellA: Cell = {
      id: 'CELL-ROBOT-A',
      name: 'Cell for Robot A',
      description: 'Cell for Robot A',
      status: 'Ready',
      robots: [{ id: 'R-A', name: 'Robot A', controllerSerialNumber: ctrlA, model: 'M', cellId: 'CELL-ROBOT-A', status: 'Ready', arcOn: false }],
      fixtures: [{ id: 'F-A', name: 'Fixture A', cellId: 'CELL-ROBOT-A', status: 'Ready', assignedRobotIds: ['R-A'], currentBeadIndex: 0, totalBeads: 1, progressPct: 0 }],
      programs: [{ id: 'P-A', name: 'Prog A', workpieceType: 'WP', subPrograms: [{ id: 'S1', name: 'Sub', description: '', beads: [{ beadNumber: 1, targetCurrent: 200, targetVoltage: 24, travelSpeed: 45, wireFeedRate: 8, gasFlowRate: 15, durationSeconds: 0.05, lengthMm: 50, status: 'Pending' }] }] }],
      assignments: [{ fixtureId: 'F-A', robotIds: ['R-A'], programId: 'P-A' }],
      createdAt: new Date().toISOString()
    };
    stateManager.createCell(cellA);
    preWriter.setStateManager(stateManager);

    // 4. getMetadataByCell('CELL-ROBOT-A') matches fileA by controllerSN and excludes fileB
    const cellAMeta = preWriter.getMetadataByCell('CELL-ROBOT-A');
    expect(cellAMeta.length).toBe(1);
    expect(cellAMeta[0].controllerSN).toBe(ctrlA);
    expect(cellAMeta[0].fileName).toBe('20261026_WELDEVLOG.csv');

    // 5. In queue run, queue-engine generatedCsvFiles reflects only matching cell CSVs
    const preSimEngine = new WeldingSimulationEngine(stateManager, equipmentManager, preWriter);
    preSimEngine.setSpeedMultiplier(100.0);
    const preQueueEngine = new ProductionQueueEngine(stateManager, preSimEngine, preWriter);

    preQueueEngine.setQueueItems([{ cellId: 'CELL-ROBOT-A', order: 1 }]);
    await preQueueEngine.startQueue();
    await new Promise(r => setTimeout(r, 600));

    const q = preQueueEngine.getQueue();
    expect(q.status).toBe('Completed');
    expect(q.items[0].generatedCsvFiles).toContain('20261026_WELDEVLOG.csv');
    // Must NOT contain fileB from ctrlB
    for (const fName of q.items[0].generatedCsvFiles) {
      expect(fName).not.toContain(ctrlB);
    }
  });

  // Step 7 Verification 1: GET /api/csv-output/content containment, missing file (404), sibling folder (403), and symlink (403)
  it('Step 7 Verification 1: GET /api/csv-output/content handles missing files with 404, sibling folder with 403, and symlinks with 403', async () => {
    const Fastify = (await import('fastify')).default;
    const { csvRoutes } = await import('../routes/csv.js');

    const app = Fastify();
    await app.register(csvRoutes, { csvWriter, stateManager });

    // 1. Missing file inside allowed folder must return 404 (not 500)
    const missingInsidePath = path.join(testOutputDir, 'SN-NONEXISTENT', 'missing_file.csv');
    const missingRes = await app.inject({
      method: 'GET',
      url: `/api/csv-output/content?path=${encodeURIComponent(missingInsidePath)}`
    });
    expect(missingRes.statusCode).toBe(404);
    expect(JSON.parse(missingRes.body).error).toMatch(/not found/i);

    // 2. Sibling folder like "csv-output-evil" must return 403
    const siblingDir = `${testOutputDir}-evil`;
    fs.mkdirSync(siblingDir, { recursive: true });
    const siblingFile = path.join(siblingDir, 'evil_payload.csv');
    fs.writeFileSync(siblingFile, 'EVIL_DATA\r\n', 'utf-8');

    const siblingRes = await app.inject({
      method: 'GET',
      url: `/api/csv-output/content?path=${encodeURIComponent(siblingFile)}`
    });
    expect(siblingRes.statusCode).toBe(403);
    expect(JSON.parse(siblingRes.body).error).toMatch(/forbidden|outside/i);

    // Clean up sibling directory
    try { fs.rmSync(siblingDir, { recursive: true, force: true }); } catch {}

    // 3. Symlink pointing outside the folder must return 403 (skip if OS permissions deny symlink creation)
    let symlinkCreated = false;
    const outsideTarget = path.resolve(process.cwd(), 'outside_test.csv');
    const symlinkPath = path.join(testOutputDir, 'symlink_outside.csv');
    fs.writeFileSync(outsideTarget, 'SECRET_OUTSIDE_DATA\r\n', 'utf-8');

    try {
      fs.symlinkSync(outsideTarget, symlinkPath, 'file');
      symlinkCreated = true;
    } catch {
      // OS does not allow creating symlinks (e.g. Windows non-elevated Developer Mode)
      // Per prompt: skip the symlink test if the OS does not allow it
    }

    if (symlinkCreated) {
      try {
        const symlinkRes = await app.inject({
          method: 'GET',
          url: `/api/csv-output/content?path=${encodeURIComponent(symlinkPath)}`
        });
        expect(symlinkRes.statusCode).toBe(403);
        expect(JSON.parse(symlinkRes.body).error).toMatch(/forbidden|outside/i);
      } finally {
        try { fs.unlinkSync(symlinkPath); } catch {}
      }
    }
    try { fs.unlinkSync(outsideTarget); } catch {}
  });

  // Step 7 Verification 2 & 3: New writer on same folder restores disk files and GET /api/csv-output?cellId matches by controllerSN
  it('Step 7 Verification 2 & 3: Restart on same folder matches scanned disk files by controllerSN in GET /api/csv-output?cellId', async () => {
    const Fastify = (await import('fastify')).default;
    const { csvRoutes } = await import('../routes/csv.js');

    // 1. Write legitimate files for CELL-01
    const dummyBead = {
      beadNumber: 1,
      targetCurrent: 200,
      targetVoltage: 24,
      travelSpeed: 45,
      wireFeedRate: 8,
      gasFlowRate: 15,
      durationSeconds: 0.1,
      lengthMm: 50,
      status: 'Completed' as const
    };
    const ctrlSN = 'R1';
    await csvWriter.writeWeldevlog(ctrlSN, 'CELL-01', '1234567890', 'PRG-01', 'SUB-01', dummyBead);
    await csvWriter.writeWaveform(ctrlSN, 'CELL-01', 'Panasonic TM-1400', '1234567890', 'PRG-01', 'SUB-01', dummyBead);

    // 2. Create a brand new PanasonicCsvWriter on the exact same folder (simulating a service restart)
    const restartedWriter = new PanasonicCsvWriter(testOutputDir, stateManager);
    const scanned = restartedWriter.getAllMetadata();
    expect(scanned.length).toBeGreaterThan(0);
    // Confirm raw scanned files from disk have empty cellId
    for (const f of scanned) {
      expect(f.cellId).toBe('');
    }

    // 3. Register fastify app with the restarted writer and stateManager
    const app = Fastify();
    await app.register(csvRoutes, { csvWriter: restartedWriter, stateManager });

    // 4. Request GET /api/csv-output?cellId=CELL-01: must match files via controllerSN
    const res = await app.inject({
      method: 'GET',
      url: '/api/csv-output?cellId=CELL-01'
    });
    expect(res.statusCode).toBe(200);
    const cellFiles = JSON.parse(res.body);
    expect(cellFiles.length).toBeGreaterThan(0);
    expect(cellFiles.some((f: any) => f.controllerSN === ctrlSN)).toBe(true);
  });

  // ─── Bug 19: Body validation tests ───────────────────────────────────────────

  describe('Bug 19: Body validation on POST/PUT routes', () => {
    it('POST /api/cells with valid { id, name } returns 201', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/cells',
        payload: { id: 'CELL-VAL-01', name: 'Validation Test Cell', assignments: [], robots: [], fixtures: [], programs: [] }
      });
      expect(res.statusCode).toBe(201);
    });

    it('POST /api/cells with missing name returns 400', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/cells',
        payload: { id: 'CELL-VAL-02' }
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toMatch(/name/i);
    });

    it('POST /api/cells with missing id returns 400', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/cells',
        payload: { name: 'No ID Cell' }
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toMatch(/id/i);
    });

    it('PUT /api/cells/:cellId/sequence with valid array returns 200', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'PUT',
        url: '/api/cells/CELL-01/sequence',
        payload: { sequence: [] }
      });
      expect(res.statusCode).toBe(200);
    });

    it('PUT /api/cells/:cellId/sequence with invalid sequence returns 400', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'PUT',
        url: '/api/cells/CELL-01/sequence',
        payload: { sequence: 'not-array' }
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toMatch(/sequence/i);
    });

    it('POST /api/cells allows extra unknown fields (frontend payload)', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/cells',
        payload: {
          id: 'CELL-VAL-FE-01',
          name: 'Frontend Cell',
          createdAt: new Date().toISOString(),
          status: 'Idle',
          programs: [],
          assignments: [],
          robots: [],
          fixtures: [],
          extraUnknownField: 'should be allowed'
        }
      });
      expect(res.statusCode).toBe(201);
    });

    it('POST /api/production/queues/items with valid { items: [] } returns 200', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/production/queues/items',
        payload: { items: [] }
      });
      expect(res.statusCode).toBe(200);
    });

    it('POST /api/production/queues/items with missing items returns 400', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/production/queues/items',
        payload: {}
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toMatch(/items/i);
    });

    it('POST /api/production/queues/add-cell with { cellId } returns non-500', async () => {
      const { app, stateManager } = await buildApp();
      stateManager.createCell({ id: 'CELL-AQ-01', name: 'AddQ Cell', assignments: [], robots: [], fixtures: [], programs: [] } as any);
      const res = await app.inject({
        method: 'POST',
        url: '/api/production/queues/add-cell',
        payload: { cellId: 'CELL-AQ-01' }
      });
      // 200 or 400 depending on queue state — just not 500 and not 400 for validation
      expect(res.statusCode).not.toBe(500);
      expect(res.statusCode).not.toBe(400);
    });

    it('POST /api/production/queues/add-cell with missing cellId returns 400', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/production/queues/add-cell',
        payload: {}
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toMatch(/cellId/i);
    });

    it('POST /api/production/queues/reorder with { orderedItemIds: [] } returns non-500', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/production/queues/reorder',
        payload: { orderedItemIds: [] }
      });
      expect(res.statusCode).not.toBe(500);
      expect(res.statusCode).not.toBe(400);
    });

    it('POST /api/production/queues/reorder with missing orderedItemIds returns 400', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/production/queues/reorder',
        payload: {}
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toMatch(/orderedItemIds/i);
    });

    it('POST /api/production/queues/retry with missing cellId returns 400', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/production/queues/retry',
        payload: {}
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toMatch(/cellId/i);
    });

    it('POST /api/production/queues/retry with valid { cellId } returns non-500', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/production/queues/retry',
        payload: { cellId: 'CELL-01' }
      });
      expect(res.statusCode).not.toBe(500);
    });

    it('POST /api/equipment with valid { id, type, name } returns 201', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/equipment',
        payload: { id: 'EQ-VAL-01', type: 'robot', name: 'Validation Robot', availability: 'Available' }
      });
      expect(res.statusCode).toBe(201);
    });

    it('POST /api/equipment with invalid type returns 400', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/equipment',
        payload: { id: 'EQ-VAL-02', type: 'crane', name: 'Bad Type' }
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toMatch(/type/i);
    });

    it('POST /api/equipment with missing name returns 400', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/equipment',
        payload: { id: 'EQ-VAL-03', type: 'fixture' }
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toMatch(/name/i);
    });

    it('POST /api/equipment with invalid id returns 400', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/equipment',
        payload: { id: 'bad id!', type: 'robot', name: 'Invalid ID Robot' }
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toMatch(/Invalid equipment ID/i);
    });

    it('POST /api/equipment with duplicate id returns 409', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/equipment',
        payload: { id: 'R1', type: 'robot', name: 'Duplicate Robot' }
      });
      expect(res.statusCode).toBe(409);
      expect(JSON.parse(res.body).error).toMatch(/already exists/i);
    });

    it('POST /api/equipment for robot without controllerSerialNumber defaults it to id', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/equipment',
        payload: { id: 'R5', type: 'robot', name: 'Robot 5' }
      });
      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.body);
      expect(body.id).toBe('R5');
      expect(body.controllerSerialNumber).toBe('R5');
    });

    it('POST /api/equipment with duplicate controllerSerialNumber returns 409', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/equipment',
        payload: { id: 'R5', type: 'robot', name: 'Robot 5', controllerSerialNumber: 'R1' }
      });
      expect(res.statusCode).toBe(409);
      expect(JSON.parse(res.body).error).toMatch(/Controller serial number 'R1' is already in use/i);
    });

    it('POST /api/barcode/scan with { cellId, barcode } returns 200', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/barcode/scan',
        payload: { cellId: 'CELL-01', barcode: 'SN-TEST-001' }
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.body);
      // publishedSuccessfully false since WAMP is disabled in tests, but scan result is returned
      expect(typeof body.publishedSuccessfully).toBe('boolean');
    });

    it('POST /api/barcode/scan with missing barcode returns 400', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/barcode/scan',
        payload: { cellId: 'CELL-01' }
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toMatch(/barcode/i);
    });

    // ─── Step 8 Quick Verification: Route body validations ────────────────────────

    it('PUT /api/cells/:cellId with valid body returns 200', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'PUT',
        url: '/api/cells/CELL-01',
        payload: { name: 'Valid Updated Cell Name', extraField: 'allowed' }
      });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.body).name).toBe('Valid Updated Cell Name');
    });

    it('PUT /api/cells/:cellId with invalid body returns 400', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'PUT',
        url: '/api/cells/CELL-01',
        payload: { name: 12345 }
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toMatch(/name/i);
    });

    it('POST /api/cells/:cellId/manual-start with valid body returns non-400', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/cells/CELL-01/manual-start',
        payload: { fixtureId: 'FIX-01', extraParam: true }
      });
      expect(res.statusCode).not.toBe(400);
    });

    it('POST /api/cells/:cellId/manual-start with invalid body returns 400', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/cells/CELL-01/manual-start',
        payload: { fixtureId: 99999 }
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toMatch(/fixtureId/i);
    });

    it('POST /api/cells/:cellId/fault with valid body returns 200', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/cells/CELL-01/fault',
        payload: { reason: 'Torch tip jammed', extraData: 42 }
      });
      expect(res.statusCode).toBe(200);
    });

    it('POST /api/cells/:cellId/fault with invalid body returns 400', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/cells/CELL-01/fault',
        payload: { reason: 12345 }
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toMatch(/reason/i);
    });

    it('POST /api/cells/:cellId/clear-fault with valid body returns non-400', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/cells/CELL-01/clear-fault',
        payload: { extraInfo: 'ok' }
      });
      expect(res.statusCode).not.toBe(400);
    });

    it('POST /api/cells/:cellId/clear-fault with invalid body returns 400', async () => {
      const { app } = await buildApp();
      const res = await app.inject({
        method: 'POST',
        url: '/api/cells/CELL-01/clear-fault',
        payload: [1, 2, 3]
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toMatch(/object/i);
    });
  });

  // ─── Step 8 Quick Verification 1: CSV internal timestamps use local format ───

  it('Step 8 Quick Check 1: CSV internal timestamps use local format YYYY-MM-DD HH:mm:ss.SSS and date part matches filename', async () => {
    const timeRegex = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}$/;
    const ctrlSN = 'SN-CTRL-LOCALTIME-01';
    const dummyBead = {
      beadNumber: 1,
      targetCurrent: 200,
      targetVoltage: 24,
      travelSpeed: 45,
      wireFeedRate: 8,
      gasFlowRate: 15,
      durationSeconds: 0.1,
      lengthMm: 50,
      status: 'Completed' as const
    };

    // 1. OPREVLOG row: timestamp is now 6 separate columns (Year,Month,Day,Hour,Minute,Second)
    // The new 98-column format has: title(line0), header(line1), data rows(line2+)
    const opPath = await csvWriter.writeOprevlog(ctrlSN, 'CELL-01', 'First time program start', 'Local timestamp check');
    const opLines = fs.readFileSync(opPath, 'utf-8').split(/\r?\n/).filter(l => l.trim().length > 0);
    expect(opLines.length).toBeGreaterThanOrEqual(3); // title + header + at least one data row
    // Build a datetime from the 6 timestamp columns in the first data row (opLines[2])
    const opRowCols = opLines[2].split(',');
    const year = opRowCols[0].trim();
    const month = opRowCols[1].trim().padStart(2, '0');
    const day = opRowCols[2].trim().padStart(2, '0');
    const hour = opRowCols[3].trim().padStart(2, '0');
    const min = opRowCols[4].trim().padStart(2, '0');
    const sec = opRowCols[5].trim().padStart(2, '0');
    // Verify they look like plausible date/time parts
    expect(Number(year)).toBeGreaterThanOrEqual(2024);
    expect(Number(month)).toBeGreaterThanOrEqual(1);
    expect(Number(day)).toBeGreaterThanOrEqual(1);
    // Filename date part must match YYYYMMDD derived from these columns
    const opDatePart = `${year}${month}${day}`;
    expect(path.basename(opPath)).toContain(opDatePart);
    void hour; void min; void sec;

    // 2. Waveform: new 8-line reference header uses "Log start,YYYY,MM,DD,HH,MM,SS,Log end,..." format
    const beadStart = new Date();
    const wfName = await csvWriter.writeWaveform(ctrlSN, 'CELL-01', 'TM-1400', '1234567890', 'PRG-01', 'SUB-01', dummyBead, beadStart);
    const wfPath = path.join(testOutputDir, ctrlSN, wfName);
    const wfLines = fs.readFileSync(wfPath, 'utf-8').split(/\r?\n/);
    // Line 1 is "Log start,YYYY,MM,DD,HH,MM,SS,Log end,YYYY,MM,DD,HH,MM,SS"
    const logStartLine = wfLines[1];
    expect(logStartLine).toMatch(/^Log start,\d{4},\d{2},\d{2},\d{2},\d{2},\d{2},Log end,/);
    // Extract date from Log start for filename check
    const logParts = logStartLine.split(',');
    // logParts: ['Log start', 'YYYY', 'MM', 'DD', 'HH', 'MM', 'SS', 'Log end', ...]
    const wfDatePart = `${logParts[1]}${logParts[2]}${logParts[3]}`;
    expect(path.basename(wfPath)).toContain(wfDatePart);

    // 3. WELDEVLOG row DateTime (via OEM 109-column appendRawWeldevlogRow & writeWeldevlog timing)
    const localNowStr = csvWriter.formatLocalDateTime(beadStart);
    expect(localNowStr).toMatch(timeRegex);
    const rawWelRow = `${localNowStr},1234567890,PRG-01,SUB-01,1,2.5,210,24,8.5,15,OK,0000\r\n`;
    const welPath = await csvWriter.appendRawWeldevlogRow(ctrlSN, 'CELL-01', '1234567890', rawWelRow);
    const welLines = fs.readFileSync(welPath, 'utf-8').split(/\r?\n/).filter(l => l.trim().length > 0);
    const welDataRow = welLines[welLines.length - 1];
    const welDateTime = welDataRow.split(',')[0];
    expect(welDateTime).toMatch(timeRegex);
    const welDatePart = welDateTime.split(' ')[0].replace(/-/g, '');
    expect(path.basename(welPath)).toContain(welDatePart);

    // Also check writeWeldevlog date columns match filename date part
    const weldevlogPath = await csvWriter.writeWeldevlog(ctrlSN, 'CELL-01', '1234567890', 'PRG-01', 'SUB-01', dummyBead);
    const welContentLines = fs.readFileSync(weldevlogPath, 'utf-8').split(/\r?\n/).filter(l => l.trim().length > 0);
    const oemCols = welContentLines[welContentLines.length - 1].split(',');
    const oemDatePart = `${oemCols[0]}${String(oemCols[1]).padStart(2, '0')}${String(oemCols[2]).padStart(2, '0')}`;
    expect(path.basename(weldevlogPath)).toContain(oemDatePart);
  });

  describe('POST /api/csv-output/append-raw validation and security', () => {
    let app: any;

    beforeAll(async () => {
      const Fastify = (await import('fastify')).default;
      const { csvRoutes } = await import('../routes/csv.js');
      app = Fastify();
      await app.register(csvRoutes, { csvWriter, stateManager });
    });

    it('a valid body is accepted and the row is appended', async () => {
      const rowContent = '2026-11-25 10:00:00.000,1234567890,PRG-01,SUB-01,1,2.5,210,24,8.5,15,OK,0000';
      const res = await app.inject({
        method: 'POST',
        url: '/api/csv-output/append-raw',
        payload: {
          controllerSN: 'SN-APPEND-VALID',
          cellId: 'CELL-01',
          workSN: '1234567890',
          row: rowContent
        }
      });

      expect(res.statusCode).toBe(200);
      const data = JSON.parse(res.body);
      expect(data.ok).toBe(true);
      expect(data.filePath).toBeDefined();
      expect(fs.existsSync(data.filePath)).toBe(true);
      const fileText = fs.readFileSync(data.filePath, 'utf-8');
      expect(fileText).toContain(rowContent);
    });

    it('controllerSN "../../evil" is rejected with 400 and no folder or file is created outside the output folder', async () => {
      const evilPath = path.resolve(testOutputDir, '../../evil');
      if (fs.existsSync(evilPath)) {
        fs.rmSync(evilPath, { recursive: true, force: true });
      }

      const res = await app.inject({
        method: 'POST',
        url: '/api/csv-output/append-raw',
        payload: {
          controllerSN: '../../evil',
          row: 'some,row,data'
        }
      });

      expect(res.statusCode).toBe(400);
      const body = JSON.parse(res.body);
      expect(body.error).toMatch(/controllerSN/i);
      expect(fs.existsSync(evilPath)).toBe(false);
      expect(fs.existsSync(path.resolve(process.cwd(), 'evil'))).toBe(false);
    });

    it('a row containing "\\n" is rejected with 400', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/csv-output/append-raw',
        payload: {
          controllerSN: 'SN-APPEND-VALID',
          row: 'first line\nsecond line'
        }
      });

      expect(res.statusCode).toBe(400);
      const body = JSON.parse(res.body);
      expect(body.error).toMatch(/row/i);
    });

    it('a missing row is rejected with 400', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/csv-output/append-raw',
        payload: {
          controllerSN: 'SN-APPEND-VALID'
        }
      });

      expect(res.statusCode).toBe(400);
      const body = JSON.parse(res.body);
      expect(body.error).toMatch(/row/i);
    });

    it('a cellId with spaces is still accepted', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/csv-output/append-raw',
        payload: {
          controllerSN: 'SN-APPEND-SPACES',
          cellId: 'CELL 02 WITH SPACES',
          row: '2026-11-25 10:00:00.000,1234567890,PRG-01,SUB-01,1,2.5,210,24,8.5,15,OK,0000'
        }
      });

      expect(res.statusCode).toBe(200);
      const data = JSON.parse(res.body);
      expect(data.ok).toBe(true);
      expect(fs.existsSync(data.filePath)).toBe(true);
    });
  });

  // ─── CSV-Filter tests ────────────────────────────────────────────────────────
  describe('CSV-Filter: working-robot OPREVLOG gate', () => {
    /** Helper: build a minimal Cell object */
    function makeFilterCell(overrides: Partial<Cell> & { id: string; name: string }): Cell {
      return {
        description: 'CSV filter test cell',
        status: 'Ready',
        robots: [],
        fixtures: [],
        programs: [],
        assignments: [],
        createdAt: new Date().toISOString(),
        ...overrides,
      };
    }

    it('CSV-Filter (a): Robot2 not assigned to any step gets no folder', async () => {
      const filterDir = path.join(tempRootDir, 'csv-filter-a');
      const localWriter = new PanasonicCsvWriter(filterDir);
      const localState = new ShopFloorStateManager();
      const localEquip = new EquipmentManager();
      const localEngine = new WeldingSimulationEngine(localState, localEquip, localWriter);
      localEngine.setSpeedMultiplier(100);

      const cell: Cell = makeFilterCell({
        id: 'CELL-FA',
        name: 'Filter A Cell',
        robots: [
          {
            id: 'R1', name: 'Robot 1', controllerSerialNumber: 'SN-FA-R1',
            model: 'TM-1400', cellId: 'CELL-FA', status: 'Ready', arcOn: false
          },
          {
            id: 'R2', name: 'Robot 2', controllerSerialNumber: 'SN-FA-R2',
            model: 'TM-1400', cellId: 'CELL-FA', status: 'Ready', arcOn: false
          },
        ],
        fixtures: [
          {
            id: 'FIX-FA', name: 'Fixture A', cellId: 'CELL-FA',
            status: 'Ready', assignedRobotIds: ['R1'], currentBeadIndex: 0,
            totalBeads: 2, progressPct: 0
          },
        ],
        programs: [
          {
            id: 'PRG-FA', name: 'Prog FA', workpieceType: 'Plate',
            subPrograms: [
              {
                id: 'SUB-FA', name: 'Sub FA', description: 'Sub FA', beads: [
                  { beadNumber: 1, durationSeconds: 0.01, targetCurrent: 200, targetVoltage: 24, travelSpeed: 40, wireFeedRate: 8, gasFlowRate: 15, lengthMm: 50, status: 'Pending' },
                  { beadNumber: 2, durationSeconds: 0.01, targetCurrent: 200, targetVoltage: 24, travelSpeed: 40, wireFeedRate: 8, gasFlowRate: 15, lengthMm: 50, status: 'Pending' },
                ]
              }
            ]
          }
        ],
        assignments: [{ fixtureId: 'FIX-FA', robotIds: ['R1'], programId: 'PRG-FA' }],
        operationSequence: [
          { id: 'SQ-FA', stepNumber: 1, name: 'Step FA', fixtureId: 'FIX-FA', robotIds: ['R1'], programId: 'PRG-FA', status: 'Pending' }
        ],
      });

      localState.createCell(cell);

      await localEngine.executeCell('CELL-FA');

      // Robot 1 (working) must have its OPREVLOG folder
      const r1Dir = path.join(filterDir, 'SN-FA-R1');
      expect(fs.existsSync(r1Dir)).toBe(true);

      // Its OPREVLOG must contain both START and COMPLETE (new 98-col format event strings)
      const r1Files = fs.readdirSync(r1Dir).filter(f => f.includes('OPREVLOG'));
      expect(r1Files.length).toBeGreaterThan(0);
      const r1Content = fs.readFileSync(path.join(r1Dir, r1Files[0]), 'utf8');
      expect(r1Content).toContain('First time program start');
      expect(r1Content).toContain('Program normal termination');

      // Robot 2 (not assigned to any step) must NOT have a folder
      const r2Dir = path.join(filterDir, 'SN-FA-R2');
      expect(fs.existsSync(r2Dir)).toBe(false);
    });

    it('CSV-Filter (b): 2 robots on a fixture with 1 bead: only first robot folder exists', async () => {
      const filterDir = path.join(tempRootDir, 'csv-filter-b');
      const localWriter = new PanasonicCsvWriter(filterDir);
      const localState = new ShopFloorStateManager();
      const localEquip = new EquipmentManager();
      const localEngine = new WeldingSimulationEngine(localState, localEquip, localWriter);
      localEngine.setSpeedMultiplier(100);

      const cell: Cell = makeFilterCell({
        id: 'CELL-FB',
        name: 'Filter B Cell',
        robots: [
          {
            id: 'R1', name: 'Robot 1', controllerSerialNumber: 'SN-FB-R1',
            model: 'TM-1400', cellId: 'CELL-FB', status: 'Ready', arcOn: false
          },
          {
            id: 'R2', name: 'Robot 2', controllerSerialNumber: 'SN-FB-R2',
            model: 'TM-1400', cellId: 'CELL-FB', status: 'Ready', arcOn: false
          },
        ],
        fixtures: [
          {
            id: 'FIX-FB', name: 'Fixture B', cellId: 'CELL-FB',
            status: 'Ready', assignedRobotIds: ['R1', 'R2'], currentBeadIndex: 0,
            totalBeads: 1, progressPct: 0
          },
        ],
        programs: [
          {
            id: 'PRG-FB', name: 'Prog FB', workpieceType: 'Plate',
            subPrograms: [
              {
                id: 'SUB-FB', name: 'Sub FB', description: 'Sub FB', beads: [
                  // Only 1 bead → goes to robot[0 % 2] = R1
                  { beadNumber: 1, durationSeconds: 0.01, targetCurrent: 200, targetVoltage: 24, travelSpeed: 40, wireFeedRate: 8, gasFlowRate: 15, lengthMm: 50, status: 'Pending' },
                ]
              }
            ]
          }
        ],
        assignments: [{ fixtureId: 'FIX-FB', robotIds: ['R1', 'R2'], programId: 'PRG-FB' }],
        operationSequence: [
          { id: 'SQ-FB', stepNumber: 1, name: 'Step FB', fixtureId: 'FIX-FB', robotIds: ['R1', 'R2'], programId: 'PRG-FB', status: 'Pending' }
        ],
      });

      localState.createCell(cell);

      await localEngine.executeCell('CELL-FB');

      // R1 got bead 0 (0 % 2 === 0) → folder must exist
      expect(fs.existsSync(path.join(filterDir, 'SN-FB-R1'))).toBe(true);
      // R2 got no bead (1 bead total, only index 0) → NO folder
      expect(fs.existsSync(path.join(filterDir, 'SN-FB-R2'))).toBe(false);
    });

    it('CSV-Filter (c): 2 robots, 4 beads: both folders exist and bead numbers are disjoint in WELDEVLOG', async () => {
      const filterDir = path.join(tempRootDir, 'csv-filter-c');
      const localWriter = new PanasonicCsvWriter(filterDir);
      const localState = new ShopFloorStateManager();
      const localEquip = new EquipmentManager();
      const localEngine = new WeldingSimulationEngine(localState, localEquip, localWriter);
      localEngine.setSpeedMultiplier(100);

      const cell: Cell = makeFilterCell({
        id: 'CELL-FC',
        name: 'Filter C Cell',
        robots: [
          {
            id: 'R1', name: 'Robot 1', controllerSerialNumber: 'SN-FC-R1',
            model: 'TM-1400', cellId: 'CELL-FC', status: 'Ready', arcOn: false
          },
          {
            id: 'R2', name: 'Robot 2', controllerSerialNumber: 'SN-FC-R2',
            model: 'TM-1400', cellId: 'CELL-FC', status: 'Ready', arcOn: false
          },
        ],
        fixtures: [
          {
            id: 'FIX-FC', name: 'Fixture C', cellId: 'CELL-FC',
            status: 'Ready', assignedRobotIds: ['R1', 'R2'], currentBeadIndex: 0,
            totalBeads: 4, progressPct: 0
          },
        ],
        programs: [
          {
            id: 'PRG-FC', name: 'Prog FC', workpieceType: 'Plate',
            subPrograms: [
              {
                id: 'SUB-FC', name: 'Sub FC', description: 'Sub FC', beads: [
                  // 4 beads: R1 gets beads 1,3 (i=0,2); R2 gets beads 2,4 (i=1,3)
                  { beadNumber: 1, durationSeconds: 0.01, targetCurrent: 200, targetVoltage: 24, travelSpeed: 40, wireFeedRate: 8, gasFlowRate: 15, lengthMm: 50, status: 'Pending' },
                  { beadNumber: 2, durationSeconds: 0.01, targetCurrent: 200, targetVoltage: 24, travelSpeed: 40, wireFeedRate: 8, gasFlowRate: 15, lengthMm: 50, status: 'Pending' },
                  { beadNumber: 3, durationSeconds: 0.01, targetCurrent: 200, targetVoltage: 24, travelSpeed: 40, wireFeedRate: 8, gasFlowRate: 15, lengthMm: 50, status: 'Pending' },
                  { beadNumber: 4, durationSeconds: 0.01, targetCurrent: 200, targetVoltage: 24, travelSpeed: 40, wireFeedRate: 8, gasFlowRate: 15, lengthMm: 50, status: 'Pending' },
                ]
              }
            ]
          }
        ],
        assignments: [{ fixtureId: 'FIX-FC', robotIds: ['R1', 'R2'], programId: 'PRG-FC' }],
        operationSequence: [
          { id: 'SQ-FC', stepNumber: 1, name: 'Step FC', fixtureId: 'FIX-FC', robotIds: ['R1', 'R2'], programId: 'PRG-FC', status: 'Pending' }
        ],
      });

      localState.createCell(cell);

      await localEngine.executeCell('CELL-FC');

      // Both robots had beads → both folders must exist
      const r1Dir = path.join(filterDir, 'SN-FC-R1');
      const r2Dir = path.join(filterDir, 'SN-FC-R2');
      expect(fs.existsSync(r1Dir)).toBe(true);
      expect(fs.existsSync(r2Dir)).toBe(true);

      /** Extract bead numbers from column index 7 (Weld line ID, 0-based) of WELDEVLOG */
      function extractBeadNumbers(dir: string): Set<number> {
        const files = fs.existsSync(dir)
          ? fs.readdirSync(dir).filter(f => f.includes('WELDEVLOG'))
          : [];
        const beads = new Set<number>();
        for (const f of files) {
          const lines = fs.readFileSync(path.join(dir, f), 'utf8').split(/\r?\n/).filter(Boolean);
          for (let li = 2; li < lines.length; li++) {
            const cols = lines[li].split(',');
            const bn = parseInt(cols[7], 10);
            if (!isNaN(bn)) beads.add(bn);
          }
        }
        return beads;
      }

      const r1Beads = extractBeadNumbers(r1Dir);
      const r2Beads = extractBeadNumbers(r2Dir);

      // Each robot must have recorded its 2 beads (1,3 and 2,4)
      expect(r1Beads.size).toBe(2);
      expect(r2Beads.size).toBe(2);

      // The two sets must be disjoint (no bead welded by both)
      const intersection = [...r1Beads].filter(b => r2Beads.has(b));
      expect(intersection).toHaveLength(0);
    });

    it('CSV-Filter (d): injectFault on running cell writes EVT_ALARM_FAULT only for working robots', async () => {
      const filterDir = path.join(tempRootDir, 'csv-filter-d');
      const localWriter = new PanasonicCsvWriter(filterDir);
      const localState = new ShopFloorStateManager();
      const localEquip = new EquipmentManager();
      const localEngine = new WeldingSimulationEngine(localState, localEquip, localWriter);
      localEngine.setSpeedMultiplier(10);

      const cell: Cell = makeFilterCell({
        id: 'CELL-FD',
        name: 'Filter D Cell',
        robots: [
          {
            id: 'R1', name: 'Robot 1', controllerSerialNumber: 'SN-FD-R1',
            model: 'TM-1400', cellId: 'CELL-FD', status: 'Ready', arcOn: false
          },
          {
            id: 'R2', name: 'Robot 2', controllerSerialNumber: 'SN-FD-R2',
            model: 'TM-1400', cellId: 'CELL-FD', status: 'Ready', arcOn: false
          },
        ],
        fixtures: [
          {
            id: 'FIX-FD', name: 'Fixture D', cellId: 'CELL-FD',
            status: 'Ready', assignedRobotIds: ['R1'], currentBeadIndex: 0,
            totalBeads: 1, progressPct: 0
          },
        ],
        programs: [
          {
            id: 'PRG-FD', name: 'Prog FD', workpieceType: 'Plate',
            subPrograms: [
              {
                id: 'SUB-FD', name: 'Sub FD', description: 'Sub FD', beads: [
                  { beadNumber: 1, durationSeconds: 2, targetCurrent: 200, targetVoltage: 24, travelSpeed: 40, wireFeedRate: 8, gasFlowRate: 15, lengthMm: 50, status: 'Pending' },
                ]
              }
            ]
          }
        ],
        assignments: [{ fixtureId: 'FIX-FD', robotIds: ['R1'], programId: 'PRG-FD' }],
        operationSequence: [
          { id: 'SQ-FD', stepNumber: 1, name: 'Step FD', fixtureId: 'FIX-FD', robotIds: ['R1'], programId: 'PRG-FD', status: 'Pending' }
        ],
      });

      localState.createCell(cell);

      let faultTriggered = false;
      await expect(
        localEngine.executeCell('CELL-FD', {
          onStep: () => {
            if (!faultTriggered) {
              faultTriggered = true;
              localEngine.injectFault('CELL-FD', 'FIX-FD', 'Test arc loss fault');
            }
          }
        })
      ).rejects.toThrow('Test arc loss fault');

      // Robot 1 (working) must have its OPREVLOG with START and ALARM_FAULT (new 98-col format)
      const r1Dir = path.join(filterDir, 'SN-FD-R1');
      expect(fs.existsSync(r1Dir)).toBe(true);
      const r1Files = fs.readdirSync(r1Dir).filter(f => f.includes('OPREVLOG'));
      expect(r1Files.length).toBeGreaterThan(0);
      const r1Content = fs.readFileSync(path.join(r1Dir, r1Files[0]), 'utf8');
      expect(r1Content).toContain('First time program start');
      expect(r1Content).toContain('Program forced termination');

      // Robot 2 (no work) must have no folder and no OPREVLOG file
      const r2Dir = path.join(filterDir, 'SN-FD-R2');
      expect(fs.existsSync(r2Dir)).toBe(false);
    });
  });

  // ─── New format tests (requirement point 4) ─────────────────────────────────

  it('Format test 1: OPREVLOG data row has exactly 98 columns', async () => {
    const ctrlSN = 'SN-FMT-TEST-01';
    const opPath = await csvWriter.writeOprevlog(
      ctrlSN, 'CELL-01', 'First time program start', 'Format column count check'
    );
    const lines = fs.readFileSync(opPath, 'utf-8').split(/\r?\n/).filter(l => l.trim().length > 0);
    // lines[0] = title, lines[1] = header, lines[2] = first data row
    expect(lines.length).toBeGreaterThanOrEqual(3);
    const headerCols = lines[1].split(',');
    expect(headerCols.length).toBe(98);
    const dataCols = lines[2].split(',');
    expect(dataCols.length).toBe(98);
  });

  it('Format test 2: Waveform has 8-line header and 13-column sample rows', async () => {
    const ctrlSN = 'SN-FMT-WF-01';
    const bead = {
      beadNumber: 1, targetCurrent: 200, targetVoltage: 24, travelSpeed: 45,
      wireFeedRate: 8.5, gasFlowRate: 15, durationSeconds: 0.3, lengthMm: 50,
      status: 'Completed' as const
    };
    const beadStart = new Date(Date.now() - 500);
    const beadEnd = new Date();
    const wfName = await csvWriter.writeWaveform(
      ctrlSN, 'CELL-01', 'TM-1400', '2510', 'PRG-01', 'SUB-01', bead, beadStart, beadEnd
    );
    const wfPath = path.join(testOutputDir, ctrlSN, wfName);
    const lines = fs.readFileSync(wfPath, 'utf-8').split(/\r?\n/).filter(l => l.trim().length > 0);
    // 8 header lines + at least 1 data row
    expect(lines.length).toBeGreaterThanOrEqual(9);
    // Check exact header structure
    expect(lines[0]).toContain('Panasonic Weld Waveform,2,Controller S/N');
    expect(lines[1]).toMatch(/^Log start,\d{4},\d{2},\d{2},\d{2},\d{2},\d{2},Log end,/);
    expect(lines[2]).toBe('Sampling [ms],100');
    expect(lines[3]).toMatch(/^None,,None,,/);
    expect(lines[4]).toContain('Arc monitor number 1');
    expect(lines[5]).toContain('Work S/N');
    expect(lines[6]).toContain('Weld char. No.');
    expect(lines[7]).toBe('Program,Position,Weld error,Command current [A],Command voltage [V],Weld speed [m/min],Current output [A],Voltage output [V],Short count,Instant arc-lack time [ms],Motor current [A],Wire speed [m/min],Pulse frequency [Hz]');
    // All data rows must have 13 columns
    for (let i = 8; i < lines.length; i++) {
      expect(lines[i].split(',').length).toBe(13);
    }
  });

  it('Format test 3: Work S/N increments per run and survives recreating the writer', async () => {
    const snDir = path.join(tempRootDir, 'work-sn-persist');
    const ctrlSN = 'SN-WSN-TEST';

    // First writer: get initial SN, run a job, increment
    const writer1 = new PanasonicCsvWriter(snDir);
    const initial = writer1.getCurrentWorkSN(ctrlSN);
    expect(initial).toBeGreaterThanOrEqual(2510);
    writer1.incrementWorkSN(ctrlSN);
    const afterFirst = writer1.getCurrentWorkSN(ctrlSN);
    expect(afterFirst).toBe(initial + 1);

    // Second writer (new instance, same dir): must read persisted state
    const writer2 = new PanasonicCsvWriter(snDir);
    expect(writer2.getCurrentWorkSN(ctrlSN)).toBe(initial + 1);

    // Increment again on writer2
    writer2.incrementWorkSN(ctrlSN);
    const writer3 = new PanasonicCsvWriter(snDir);
    expect(writer3.getCurrentWorkSN(ctrlSN)).toBe(initial + 2);
  });

  it('Format test 4: Operator stop writes "Program forced termination" in OPREVLOG', async () => {
    const ctrlSN = 'SN-FMT-STOP-01';
    await csvWriter.writeOprevlog(ctrlSN, 'CELL-01', 'Program forced termination', 'Operator stop', '', {
      error: 'OPERATOR_STOP'
    });
    const dirFiles = fs.readdirSync(path.join(testOutputDir, ctrlSN));
    const opFile = dirFiles.find(f => f.includes('OPREVLOG'));
    expect(opFile).toBeDefined();
    const content = fs.readFileSync(path.join(testOutputDir, ctrlSN, opFile!), 'utf-8');
    expect(content).toContain('Program forced termination');
    expect(content).toContain('OPERATOR_STOP');
  });

  it('Format test 5: A stopped run still logs both start and forced termination rows', async () => {
    const filterDir = path.join(tempRootDir, 'fmt-stop-run');
    const localWriter = new PanasonicCsvWriter(filterDir);
    const localState = new ShopFloorStateManager();
    const localEquip = new EquipmentManager();
    const localEngine = new WeldingSimulationEngine(localState, localEquip, localWriter);
    localEngine.setSpeedMultiplier(10);

    const cell: Cell = {
      id: 'CELL-FMT5',
      name: 'Format Test 5',
      description: 'Stopped run log check',
      status: 'Ready',
      robots: [{ id: 'R1', name: 'Robot 1', controllerSerialNumber: 'SN-FMT5-R1', model: 'TM-1400', cellId: 'CELL-FMT5', status: 'Ready', arcOn: false }],
      fixtures: [{ id: 'FIX-FMT5', name: 'Fix FMT5', cellId: 'CELL-FMT5', status: 'Ready', assignedRobotIds: ['R1'], currentBeadIndex: 0, totalBeads: 1, progressPct: 0 }],
      programs: [{
        id: 'PRG-FMT5', name: 'Prog FMT5', workpieceType: 'Plate',
        subPrograms: [{
          id: 'SUB-FMT5', name: 'Sub FMT5', description: '', beads: [
            { beadNumber: 1, durationSeconds: 2, targetCurrent: 200, targetVoltage: 24, travelSpeed: 40, wireFeedRate: 8, gasFlowRate: 15, lengthMm: 50, status: 'Pending' }
          ]
        }]
      }],
      assignments: [{ fixtureId: 'FIX-FMT5', robotIds: ['R1'], programId: 'PRG-FMT5' }],
      operationSequence: [{ id: 'SQ-FMT5', stepNumber: 1, name: 'Step FMT5', fixtureId: 'FIX-FMT5', robotIds: ['R1'], programId: 'PRG-FMT5', status: 'Pending' }],
      createdAt: new Date().toISOString()
    };

    localState.createCell(cell);

    let injected = false;
    await expect(
      localEngine.executeCell('CELL-FMT5', {
        onStep: () => {
          if (!injected) {
            injected = true;
            localEngine.injectFault('CELL-FMT5', 'FIX-FMT5', 'Simulated stop');
          }
        }
      })
    ).rejects.toThrow('Simulated stop');

    const r1Dir = path.join(filterDir, 'SN-FMT5-R1');
    expect(fs.existsSync(r1Dir)).toBe(true);
    const opFiles = fs.readdirSync(r1Dir).filter(f => f.includes('OPREVLOG'));
    expect(opFiles.length).toBeGreaterThan(0);
    const content = fs.readFileSync(path.join(r1Dir, opFiles[0]), 'utf-8');
    // Must have start event AND forced termination (stop)
    expect(content).toContain('First time program start');
    expect(content).toContain('Program forced termination');
  });

  describe('POST /api/csv-output/save-file and POST /api/work-sn/:controllerSN/next', () => {
    it('accepts valid OPREVLOG and waveform files, writes to controller folder, and appends OPREVLOG rows', async () => {
      const Fastify = (await import('fastify')).default;
      const { csvRoutes } = await import('../routes/csv.js');
      const localDir = path.join(tempRootDir, 'save-file-valid');
      const localWriter = new PanasonicCsvWriter(localDir);
      const app = Fastify();
      await app.register(csvRoutes, { csvWriter: localWriter, stateManager });

      const ctrlSN = 'R1';
      const opFileName = '20261127OPREVLOG00.csv';
      const opTitle = `Panasonic Operation Event Log,2,Controller S/N,${ctrlSN}`;
      const opHeader = 'Year(log timing),Month(log timing),Day(log timing),Hour(log timing),Minute(log timing),Second(log timing),Work S/N,Log event';
      const opRow1 = '2026,11,27,14,0,0,2510,First time program start';
      const opRow2 = '2026,11,27,14,0,4,2510,Program normal termination';

      const res1 = await app.inject({
        method: 'POST',
        url: '/api/csv-output/save-file',
        payload: {
          controllerSN: ctrlSN,
          fileName: opFileName,
          cellId: 'CELL-01',
          content: `${opTitle}\r\n${opHeader}\r\n${opRow1}\r\n`
        }
      });
      expect(res1.statusCode).toBe(200);
      const opPath = path.join(localDir, ctrlSN, opFileName);
      expect(fs.existsSync(opPath)).toBe(true);

      // Second save appends only the row (title line appears once)
      const res2 = await app.inject({
        method: 'POST',
        url: '/api/csv-output/save-file',
        payload: {
          controllerSN: ctrlSN,
          fileName: opFileName,
          cellId: 'CELL-01',
          content: `${opTitle}\r\n${opHeader}\r\n${opRow2}\r\n`
        }
      });
      expect(res2.statusCode).toBe(200);
      const opLines = fs.readFileSync(opPath, 'utf-8').split(/\r?\n/).filter(Boolean);
      expect(opLines.filter(l => l.startsWith('Panasonic Operation Event Log')).length).toBe(1);
      expect(opLines.length).toBe(4); // title + 98-col header + 2 rows

      // Waveform file
      const wfFileName = 'W00000025100000020261127140000.csv';
      const wfContent = [
        `Panasonic Weld Waveform,2,Controller S/N,${ctrlSN}`,
        'Log start,2026,11,27,14,00,00,Log end,2026,11,27,14,00,02',
        'Sampling [ms],100',
        'None,,None,,None,,None,,None,',
        'Arc monitor number 1, ,Deviation items 1, ,Deviation limit 1, ,Monitor output 1, ,Arc monitor number 2, ,Deviation items 2, ,Deviation limit 2, ,Monitor output 2, ,Arc monitor time [s],3.0',
        'Work S/N,2510,Weld line ID,1,User ID,robot,Cooperative mode,N/A',
        'Weld char. No.,1,AC/DC,DC,Tip,STD,Material,Steel,Weld method,SP-MAG2(80:20),Pulse,Invalid,Start Control,STD,Wire diameter,1.0mm,Extension,15mm,Version,000,Special weld method,None',
        'Program,Position,Weld error,Command current [A],Command voltage [V],Weld speed [m/min],Current output [A],Voltage output [V],Short count,Instant arc-lack time [ms],Motor current [A],Wire speed [m/min],Pulse frequency [Hz]',
        'SUB_1,P005,,225,24.8,0.75,225,25.0,3,0.0,0.31,7.80,0'
      ].join('\r\n') + '\r\n';

      const resWf = await app.inject({
        method: 'POST',
        url: '/api/csv-output/save-file',
        payload: {
          controllerSN: ctrlSN,
          fileName: wfFileName,
          cellId: 'CELL-01',
          content: wfContent
        }
      });
      expect(resWf.statusCode).toBe(200);
      const wfPath = path.join(localDir, ctrlSN, wfFileName);
      expect(fs.existsSync(wfPath)).toBe(true);

      // Registered in metadata for CSV Outputs and Traceability
      const meta = localWriter.getAllMetadata();
      expect(meta.some(m => m.fileName === opFileName && m.controllerSN === ctrlSN && m.fileType === 'OPREVLOG')).toBe(true);
      expect(meta.some(m => m.fileName === wfFileName && m.controllerSN === ctrlSN && m.fileType === 'WAVEFORM')).toBe(true);

      await app.close();
    });

    it('rejects bad fileName, bad controllerSN, and ../../x.csv with 400', async () => {
      const Fastify = (await import('fastify')).default;
      const { csvRoutes } = await import('../routes/csv.js');
      const app = Fastify();
      await app.register(csvRoutes, { csvWriter, stateManager });

      const badFile = await app.inject({
        method: 'POST',
        url: '/api/csv-output/save-file',
        payload: { controllerSN: 'R1', fileName: 'random.csv', content: 'a,b,c' }
      });
      expect(badFile.statusCode).toBe(400);

      const traversalFile = await app.inject({
        method: 'POST',
        url: '/api/csv-output/save-file',
        payload: { controllerSN: 'R1', fileName: '../../x.csv', content: 'a,b,c' }
      });
      expect(traversalFile.statusCode).toBe(400);

      const badCtrl = await app.inject({
        method: 'POST',
        url: '/api/csv-output/save-file',
        payload: { controllerSN: '../evil', fileName: '20261127OPREVLOG00.csv', content: 'a,b,c' }
      });
      expect(badCtrl.statusCode).toBe(400);

      await app.close();
    });

    it('work-sn route returns different numbers on consecutive calls and persists across store recreation', async () => {
      const Fastify = (await import('fastify')).default;
      const { csvRoutes } = await import('../routes/csv.js');
      const snDir = path.join(tempRootDir, 'work-sn-route');

      const writer1 = new PanasonicCsvWriter(snDir);
      const app1 = Fastify();
      await app1.register(csvRoutes, { csvWriter: writer1, stateManager });

      const r1 = await app1.inject({ method: 'POST', url: '/api/work-sn/R1/next' });
      expect(r1.statusCode).toBe(200);
      const sn1 = JSON.parse(r1.body).workSN;
      expect(sn1).toBe(2510);

      const r2 = await app1.inject({ method: 'POST', url: '/api/work-sn/R1/next' });
      expect(r2.statusCode).toBe(200);
      const sn2 = JSON.parse(r2.body).workSN;
      expect(sn2).toBe(2511);
      expect(sn2).not.toBe(sn1);
      await app1.close();

      // Re-create the store and verify persistence
      const writer2 = new PanasonicCsvWriter(snDir);
      const app2 = Fastify();
      await app2.register(csvRoutes, { csvWriter: writer2, stateManager });

      const r3 = await app2.inject({ method: 'POST', url: '/api/work-sn/R1/next' });
      expect(r3.statusCode).toBe(200);
      const sn3 = JSON.parse(r3.body).workSN;
      expect(sn3).toBe(2512);
      await app2.close();
    });

    it('WELDEVLOG weld speed [m/min] equals Waveform weld speed [m/min] for the same bead', async () => {
      const speedDir = path.join(tempRootDir, 'weld-speed-sync');
      const localWriter = new PanasonicCsvWriter(speedDir);
      const ctrlSN = 'R1';

      for (const travelSpeed of [42, 420]) {
        const bead = {
          beadNumber: 1,
          targetCurrent: 210,
          targetVoltage: 24.0,
          travelSpeed,
          wireFeedRate: 7.8,
          gasFlowRate: 15.0,
          durationSeconds: 0.4,
          lengthMm: 50,
          status: 'Completed' as const,
        };
        const start = new Date(Date.now() - 400);
        const end = new Date();
        const welPath = await localWriter.writeWeldevlog(ctrlSN, 'CELL-01', '2510', 'PRG-01', 'SUB-01', bead);
        const wfName = await localWriter.writeWaveform(ctrlSN, 'CELL-01', 'TM-1400', '2510', 'PRG-01', 'SUB-01', bead, start, end);

        const welLines = fs.readFileSync(welPath, 'utf-8').split(/\r?\n/).filter(Boolean);
        const welHeaderCols = welLines[1].split(',');
        const welSpeedIdx = welHeaderCols.indexOf('Weld speed [m/min]');
        expect(welSpeedIdx).toBeGreaterThan(-1);
        const lastWelRow = welLines[welLines.length - 1].split(',');
        const welSpeedVal = lastWelRow[welSpeedIdx];

        const wfLines = fs.readFileSync(path.join(speedDir, ctrlSN, wfName), 'utf-8').split(/\r?\n/).filter(Boolean);
        const wfHeaderCols = wfLines[7].split(',');
        const wfSpeedIdx = wfHeaderCols.indexOf('Weld speed [m/min]');
        expect(wfSpeedIdx).toBeGreaterThan(-1);

        expect(welSpeedVal).toBe('0.42');
        for (let i = 8; i < wfLines.length; i++) {
          expect(wfLines[i].split(',')[wfSpeedIdx]).toBe(welSpeedVal);
        }
      }
    });

    it('Work S/N safeguard: missing state/work-sn.json scans existing folder and starts at highest + 1 (2514 -> 2515)', async () => {
      const guardDir = path.join(tempRootDir, 'work-sn-guard-2514');
      const ctrlDir = path.join(guardDir, 'R1');
      fs.mkdirSync(ctrlDir, { recursive: true });

      // Weld log with Work S/N 2512
      fs.writeFileSync(
        path.join(ctrlDir, '20261127WELDEVLOG00.csv'),
        [
          'Panasonic Weld Event Log,2,Controller S/N,R1',
          'Year(log timing),Month(log timing),Day(log timing),Hour(log timing),Minute(log timing),Second(log timing),Work S/N,Weld line ID',
          '2026,11,27,15,0,0,2512,1'
        ].join('\r\n') + '\r\n',
        'utf-8'
      );

      // Event log with Work S/N 2513
      fs.writeFileSync(
        path.join(ctrlDir, '20261127OPREVLOG00.csv'),
        [
          'Panasonic Operation Event Log,2,Controller S/N,R1',
          'Year(log timing),Month(log timing),Day(log timing),Hour(log timing),Minute(log timing),Second(log timing),Work S/N,Event',
          '2026,11,27,15,1,0,2513,First time program start'
        ].join('\r\n') + '\r\n',
        'utf-8'
      );

      // Waveform filename with Work S/N 2514
      fs.writeFileSync(
        path.join(ctrlDir, 'W00000025140000020261127150200.csv'),
        'header\r\n',
        'utf-8'
      );

      // No state/work-sn.json exists
      const localWriter = new PanasonicCsvWriter(guardDir);
      expect(localWriter.getCurrentWorkSN('R1')).toBe(2515);
      expect(localWriter.allocateNextWorkSN('R1')).toBe(2515);
      expect(localWriter.allocateNextWorkSN('R1')).toBe(2516);
    });

    it('Work S/N safeguard: empty or missing folder starts at 2510', async () => {
      const guardDir = path.join(tempRootDir, 'work-sn-guard-empty');
      fs.mkdirSync(path.join(guardDir, 'R2'), { recursive: true });

      const localWriter = new PanasonicCsvWriter(guardDir);
      expect(localWriter.getCurrentWorkSN('R2')).toBe(2510);
      expect(localWriter.getCurrentWorkSN('R_MISSING')).toBe(2510);
      expect(localWriter.allocateNextWorkSN('R2')).toBe(2510);
    });

    it('Work S/N safeguard: ignores old W-style (W762859119) and 101 values', async () => {
      const guardDir = path.join(tempRootDir, 'work-sn-guard-legacy');
      const ctrlDir = path.join(guardDir, 'R3');
      fs.mkdirSync(ctrlDir, { recursive: true });

      fs.writeFileSync(
        path.join(ctrlDir, '20261127WELDEVLOG00.csv'),
        [
          'Panasonic Weld Event Log,2,Controller S/N,R3',
          'Year(log timing),Month(log timing),Day(log timing),Hour(log timing),Minute(log timing),Second(log timing),Work S/N,Weld line ID',
          '2026,11,27,10,0,0,W762859119,1',
          '2026,11,27,10,5,0,101,1'
        ].join('\r\n') + '\r\n',
        'utf-8'
      );
      fs.writeFileSync(
        path.join(ctrlDir, '20261127OPREVLOG00.csv'),
        [
          'Panasonic Operation Event Log,2,Controller S/N,R3',
          'Year(log timing),Month(log timing),Day(log timing),Hour(log timing),Minute(log timing),Second(log timing),Work S/N,Event',
          '2026,11,27,10,5,0,101,Program normal termination'
        ].join('\r\n') + '\r\n',
        'utf-8'
      );
      fs.writeFileSync(
        path.join(ctrlDir, 'W00000001010000020261127100500.csv'),
        'header\r\n',
        'utf-8'
      );

      const localWriter = new PanasonicCsvWriter(guardDir);
      expect(localWriter.getCurrentWorkSN('R3')).toBe(2510);
      expect(localWriter.allocateNextWorkSN('R3')).toBe(2510);
    });

    it('Work S/N safeguard: ignores old clock-based waveform values > 999999 (e.g. W0762859119...)', async () => {
      const guardDir = path.join(tempRootDir, 'work-sn-guard-clock');
      const ctrlDir = path.join(guardDir, 'R4');
      fs.mkdirSync(ctrlDir, { recursive: true });

      // Old clock-based waveform filename (0762859119 > 999999)
      fs.writeFileSync(
        path.join(ctrlDir, 'W07628591190000020261127123059.csv'),
        'header\r\n',
        'utf-8'
      );

      const localWriter = new PanasonicCsvWriter(guardDir);
      expect(localWriter.getCurrentWorkSN('R4')).toBe(2510);

      // Alongside a valid 2514 waveform, it must ignore 0762859119 and return 2515
      fs.writeFileSync(
        path.join(ctrlDir, 'W00000025140000020261127123500.csv'),
        'header\r\n',
        'utf-8'
      );
      expect(localWriter.getCurrentWorkSN('R4')).toBe(2515);
      expect(localWriter.allocateNextWorkSN('R4')).toBe(2515);
    });
  });
});
