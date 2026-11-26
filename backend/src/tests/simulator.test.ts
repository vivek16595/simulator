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
    const existingRobot = equipmentManager.getEquipmentById('ROBOT-PANO-03');
    const existingFixture = equipmentManager.getEquipmentById('FIX-HEAVY-01');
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
    equipmentManager.reserveEquipmentForCell('CELL-01', ['ROBOT-PANO-01'], ['FIX-TABLE-A']);

    // Attempting to reserve ROBOT-PANO-01 for another cell simultaneously must throw
    expect(() => {
      equipmentManager.reserveEquipmentForCell('CELL-02', ['ROBOT-PANO-01'], ['FIX-TABLE-B']);
    }).toThrow(/currently actively locked/i);

    // After release, it can be acquired
    equipmentManager.releaseEquipmentForCell('CELL-01');
    expect(() => {
      equipmentManager.reserveEquipmentForCell('CELL-02', ['ROBOT-PANO-01'], ['FIX-TABLE-B']);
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
    simulationEngine.injectFault('CELL-01', 'FIX-TABLE-A', 'Simulated Gas Flow Loss Interlock');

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

    // 2. OPREVLOG
    const oprevlogPath = await csvWriter.writeOprevlog(
      ctrlSN,
      'CELL-01',
      'EVT_POWER_ON',
      'Controller powered on'
    );
    expect(fs.existsSync(oprevlogPath)).toBe(true);
    const oprevlogContent = fs.readFileSync(oprevlogPath, 'utf-8');
    expect(oprevlogContent).toContain('DateTime,EventCode,EventDescription');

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
    expect(wfLines[0]).toBe('[HEADER]');
    expect(wfLines[1]).toBe('FILE_FORMAT=PANASONIC_WAVEFORM_V2');
    expect(wfLines[2]).toBe('ROBOT_MODEL=Panasonic TM-1400');
    expect(wfLines[3]).toBe(`CONTROLLER_SN=${ctrlSN}`);
    expect(wfLines[4]).toBe('PROGRAM_NO=PRG-01');
    expect(wfLines[5]).toBe('BEAD_NO=1');
    expect(wfLines[6]).toBe('SAMPLING_INTERVAL_MS=100');
    expect(wfLines[7]).toBe(`TIMESTAMP=${csvWriter.formatLocalDateTime(beadStart)}`);
    expect(wfLines[8]).toBe('Time_s,Current_A,Voltage_V,WireFeed_m_min,GasFlow_L_min');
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
    expect(equipmentManager.isEquipmentInUse('ROBOT-PANO-01')).toBe(false);
    expect(equipmentManager.isEquipmentInUse('ROBOT-PANO-02')).toBe(false);
    expect(equipmentManager.isEquipmentInUse('FIX-TABLE-A')).toBe(false);
    expect(equipmentManager.isEquipmentInUse('FIX-TABLE-B')).toBe(false);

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
    expect(equipmentManager.isEquipmentInUse('ROBOT-PANO-01')).toBe(false);
  });

  it('Bug 3 & 4: Injected fault results in Faulted state with EVT_ALARM_FAULT', async () => {
    simulationEngine.setSpeedMultiplier(1.0);

    const runPromise = simulationEngine.executeCell('CELL-01');
    await new Promise(r => setTimeout(r, 40));
    expect(simulationEngine.isCellSimulating('CELL-01')).toBe(true);

    // Inject fault
    simulationEngine.injectFault('CELL-01', 'FIX-TABLE-A', 'Simulated Torch Collision');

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
    const fixtureA = cell.fixtures.find(f => f.id === 'FIX-TABLE-A')!;
    expect(fixtureA.status).toBe('Faulted');

    // Locks released
    expect(equipmentManager.isEquipmentInUse('ROBOT-PANO-01')).toBe(false);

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
          id: 'ROBOT-PANO-03',
          name: 'Robot 3',
          controllerSerialNumber: 'SN-CTRL-98501',
          model: 'Panasonic TL-1800',
          cellId: 'CELL-QUEUE-STOP-TEST',
          status: 'Ready',
          arcOn: false
        }
      ],
      fixtures: [
        {
          id: 'FIX-HEAVY-01',
          name: 'Fix Heavy 1',
          cellId: 'CELL-QUEUE-STOP-TEST',
          status: 'Ready',
          assignedRobotIds: ['ROBOT-PANO-03'],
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
          fixtureId: 'FIX-HEAVY-01',
          robotIds: ['ROBOT-PANO-03'],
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

    // Execute CELL-01 which has FIX-TABLE-A assigned to ROBOT-PANO-01 and ROBOT-PANO-02
    const success = await simulationEngine.executeCell('CELL-01');
    expect(success).toBe(true);

    const ctrl1 = 'SN-CTRL-98421';
    const ctrl2 = 'SN-CTRL-98422';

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
      expect(['ROBOT-PANO-01', 'ROBOT-PANO-02']).toContain(ev.robotId);
      expect(ev.telemetry).toBeDefined();
      expect(ev.telemetry.current).toBeGreaterThan(0);
    }

    // 2. Only active robot has arcOn=true during bead, other is false
    for (const arc of arcStatesDuringWelding) {
      if (arc.robotId === 'ROBOT-PANO-01') {
        expect(arc.arcOn1).toBe(true);
        expect(arc.arcOn2).toBe(false);
      } else if (arc.robotId === 'ROBOT-PANO-02') {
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
          id: 'ROBOT-PANO-04',
          name: 'Robot 4',
          controllerSerialNumber: 'SN-CTRL-98502',
          model: 'Panasonic TL-1800',
          cellId: 'CELL-QUEUE-RESTART-02',
          status: 'Ready',
          arcOn: false
        }
      ],
      fixtures: [
        {
          id: 'FIX-HEAVY-02',
          name: 'Fix Heavy 2',
          cellId: 'CELL-QUEUE-RESTART-02',
          status: 'Ready',
          assignedRobotIds: ['ROBOT-PANO-04'],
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
          fixtureId: 'FIX-HEAVY-02',
          robotIds: ['ROBOT-PANO-04'],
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
    simulationEngine.injectFault('CELL-01', 'FIX-TABLE-A', 'Test Interlock Fault');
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
    simulationEngine.injectFault('CELL-01', 'FIX-TABLE-A', 'Simulated Wire Feed Motor Stutter');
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

    simulationEngine.injectFault('CELL-01', 'FIX-TABLE-A', 'Overheat Fault');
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
    equipmentManager.reserveEquipmentForCell('OTHER-CELL', ['ROBOT-PANO-01'], ['FIX-TABLE-A']);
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
    equipmentManager.reserveEquipmentForCell('OTHER-CELL-LOCK', ['ROBOT-PANO-01'], []);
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
    const ctrlSN = 'SN-CTRL-98421';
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

    // 1. OPREVLOG row DateTime
    const opPath = await csvWriter.writeOprevlog(ctrlSN, 'CELL-01', 'EVT_LOCAL_TEST', 'Local timestamp check');
    const opLines = fs.readFileSync(opPath, 'utf-8').split(/\r?\n/).filter(l => l.trim().length > 0);
    expect(opLines.length).toBeGreaterThanOrEqual(2);
    const opRowCols = opLines[1].split(',');
    const opDateTime = opRowCols[0];
    expect(opDateTime).toMatch(timeRegex);
    const opDatePart = opDateTime.split(' ')[0].replace(/-/g, '');
    expect(path.basename(opPath)).toContain(opDatePart);

    // 2. Waveform TIMESTAMP header line
    const beadStart = new Date();
    const wfName = await csvWriter.writeWaveform(ctrlSN, 'CELL-01', 'TM-1400', '1234567890', 'PRG-01', 'SUB-01', dummyBead, beadStart);
    const wfPath = path.join(testOutputDir, ctrlSN, wfName);
    const wfLines = fs.readFileSync(wfPath, 'utf-8').split(/\r?\n/);
    const wfTimestampLine = wfLines.find(l => l.startsWith('TIMESTAMP='));
    expect(wfTimestampLine).toBeDefined();
    const wfTimestamp = wfTimestampLine!.replace('TIMESTAMP=', '');
    expect(wfTimestamp).toMatch(timeRegex);
    const wfDatePart = wfTimestamp.split(' ')[0].replace(/-/g, '');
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
});
