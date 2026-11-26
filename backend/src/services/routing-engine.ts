import {
  ProductionRoute,
  RouteStep,
  WorkpieceRoutingState,
  RoutingTransferRecord,
  WorkpieceRoutingStatus,
  Cell
} from '../models/types.js';
import { ShopFloorStateManager } from './state-manager.js';
import { EquipmentManager } from './equipment-manager.js';
import { WeldingSimulationEngine } from './simulation-engine.js';
import { PanasonicCsvWriter } from './csv-writer.js';

export interface RoutingCallbacks {
  onRoutingUpdated?: (data: { routes: ProductionRoute[]; workpieces: WorkpieceRoutingState[]; history: RoutingTransferRecord[] }) => void;
  onRoutingEvent?: (event: { type: string; workpieceId: string; message: string; cellId?: string; details?: any }) => void;
}

export class PartRoutingEngine {
  private routes: Map<string, ProductionRoute> = new Map();
  private workpieces: Map<string, WorkpieceRoutingState> = new Map();
  private transferHistory: RoutingTransferRecord[] = [];
  private callbacks: RoutingCallbacks = {};
  private processedCompletions: Set<string> = new Set(); // Prevent duplicate transfer triggers
  private autoRetryTimer: NodeJS.Timeout | null = null;

  constructor(
    private stateManager: ShopFloorStateManager,
    private equipmentManager: EquipmentManager,
    private simulationEngine: WeldingSimulationEngine,
    private csvWriter: PanasonicCsvWriter
  ) {
    this.seedDefaultRoute();
    this.startAutoRetryWatcher();
  }

  public setCallbacks(callbacks: RoutingCallbacks) {
    this.callbacks = callbacks;
  }

  /**
   * Controlled backend retry watcher for workpieces in holding state (Waiting_For_Destination).
   * Periodically validates destination cell readiness without frontend timers or manual intervention.
   */
  private startAutoRetryWatcher() {
    if (this.autoRetryTimer) return;
    this.autoRetryTimer = setInterval(() => {
      this.evaluateHoldingWorkpieces().catch(() => { });
    }, 2500);
  }

  private async evaluateHoldingWorkpieces() {
    const holdingWorkpieces = Array.from(this.workpieces.values()).filter(
      wp => wp.status === 'Waiting_For_Destination' && wp.nextDestinationCellId
    );

    for (const wp of holdingWorkpieces) {
      const fromCell = this.stateManager.getCellById(wp.currentCellId);
      const destCell = this.stateManager.getCellById(wp.nextDestinationCellId!);
      if (!fromCell || !destCell) continue;

      const route = this.routes.get(wp.routeId);
      if (!route) continue;

      const nextStepIndex = wp.currentStepIndex + 1;
      await this.attemptTransfer(wp, fromCell, destCell, nextStepIndex);
    }
  }

  private seedDefaultRoute() {
    const cells = this.stateManager.getAllCells();
    const cell1 = cells[0];
    const cell2 = cells.length > 1 ? cells[1] : null;

    const steps: RouteStep[] = [
      {
        stepNumber: 1,
        cellId: cell1 ? cell1.id : 'CELL-01',
        cellName: cell1 ? cell1.name : 'Primary Robotic Welding Cell 1',
        requiredOperation: 'Root Seam Joint & Crossmember Welding'
      }
    ];

    if (cell2) {
      steps.push({
        stepNumber: 2,
        cellId: cell2.id,
        cellName: cell2.name,
        requiredOperation: 'Secondary Flange Weld & Gusset Sealing'
      });
    }

    const defaultRoute: ProductionRoute = {
      id: 'ROUTE-CHASSIS-01',
      name: 'Automotive Chassis Sub-Frame Multi-Cell Line',
      description: 'Sequential robotic welding pass across dedicated primary and secondary cells',
      partId: 'BC-CHASSIS-2026-9042',
      steps,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    this.routes.set(defaultRoute.id, defaultRoute);
  }

  // --- Route Configuration API ---

  public getAllRoutes(): ProductionRoute[] {
    return Array.from(this.routes.values());
  }

  public getRouteById(routeId: string): ProductionRoute | undefined {
    return this.routes.get(routeId);
  }

  public createRoute(data: Partial<ProductionRoute>): ProductionRoute {
    if (!data.name || !data.steps || data.steps.length === 0) {
      throw new Error('Route name and at least one step are required.');
    }

    // Validate that each cell in steps exists
    const populatedSteps: RouteStep[] = [];
    for (let i = 0; i < data.steps.length; i++) {
      const step = data.steps[i];
      const cell = this.stateManager.getCellById(step.cellId);
      if (!cell) {
        throw new Error(`Step ${i + 1}: Cell '${step.cellId}' does not exist.`);
      }
      populatedSteps.push({
        stepNumber: i + 1,
        cellId: cell.id,
        cellName: cell.name,
        requiredOperation: step.requiredOperation || `Stage ${i + 1} Automated Weld Procedure`
      });
    }

    const routeId = data.id || `ROUTE-${Date.now().toString().slice(-6)}`;
    const route: ProductionRoute = {
      id: routeId,
      name: data.name.trim(),
      description: data.description || 'Custom multi-cell production route',
      partId: data.partId?.trim(),
      steps: populatedSteps,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    this.routes.set(route.id, route);
    this.notifyUpdate();
    return route;
  }

  public updateRoute(routeId: string, updates: Partial<ProductionRoute>): ProductionRoute {
    const existing = this.routes.get(routeId);
    if (!existing) {
      throw new Error(`Route '${routeId}' not found.`);
    }

    let populatedSteps = existing.steps;
    if (updates.steps) {
      if (updates.steps.length === 0) {
        throw new Error('Route must have at least one step.');
      }
      populatedSteps = updates.steps.map((s, idx) => {
        const cell = this.stateManager.getCellById(s.cellId);
        return {
          stepNumber: idx + 1,
          cellId: s.cellId,
          cellName: cell?.name || s.cellName || s.cellId,
          requiredOperation: s.requiredOperation || `Stage ${idx + 1} Procedure`
        };
      });
    }

    const updated: ProductionRoute = {
      ...existing,
      ...updates,
      steps: populatedSteps,
      id: routeId,
      updatedAt: new Date().toISOString()
    };

    this.routes.set(routeId, updated);
    this.notifyUpdate();
    return updated;
  }

  public deleteRoute(routeId: string): boolean {
    const isAssigned = Array.from(this.workpieces.values()).some(
      wp => wp.routeId === routeId && wp.status !== 'Completed'
    );
    if (isAssigned) {
      throw new Error(`Cannot delete Route '${routeId}': active workpieces are currently assigned to this route.`);
    }
    const res = this.routes.delete(routeId);
    if (res) this.notifyUpdate();
    return res;
  }

  // --- Workpiece Tracking & Routing Management ---

  public getAllWorkpieces(): WorkpieceRoutingState[] {
    return Array.from(this.workpieces.values());
  }

  public getWorkpieceById(workpieceId: string): WorkpieceRoutingState | undefined {
    return this.workpieces.get(workpieceId);
  }

  public getRoutingHistory(): RoutingTransferRecord[] {
    return [...this.transferHistory];
  }

  /**
   * Assign a workpiece (barcode) to a route and place it into Step 1 cell.
   */
  public registerWorkpieceToRoute(workpieceId: string, routeId: string): WorkpieceRoutingState {
    const route = this.routes.get(routeId);
    if (!route || route.steps.length === 0) {
      throw new Error(`Route '${routeId}' not found or has no steps.`);
    }

    const firstStep = route.steps[0];
    const firstCell = this.stateManager.getCellById(firstStep.cellId);
    if (!firstCell) {
      throw new Error(`Initial cell '${firstStep.cellId}' for route '${route.name}' does not exist.`);
    }

    const existing = this.workpieces.get(workpieceId);
    if (existing && existing.status !== 'Completed') {
      throw new Error(`Workpiece '${workpieceId}' is already actively routed in ${existing.currentCellName} (Status: ${existing.status}).`);
    }

    const nextStep = route.steps.length > 1 ? route.steps[1] : undefined;
    const nextCell = nextStep ? this.stateManager.getCellById(nextStep.cellId) : undefined;

    const wpState: WorkpieceRoutingState = {
      workpieceId,
      routeId: route.id,
      routeName: route.name,
      currentStepIndex: 0,
      currentCellId: firstCell.id,
      currentCellName: firstCell.name,
      nextDestinationCellId: nextCell?.id,
      nextDestinationCellName: nextCell?.name,
      status: 'In_Cell',
      progressPct: 0,
      lastTransferTime: new Date().toISOString(),
      history: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    // Associate current workpiece serial with cell fixture
    if (firstCell.fixtures.length > 0) {
      firstCell.fixtures[0].currentJobWorkSN = workpieceId;
    }

    this.workpieces.set(workpieceId, wpState);

    this.emitEvent('WORKPIECE_ENTERED_CELL', workpieceId, `Workpiece '${workpieceId}' entered initial cell '${firstCell.name}'.`, firstCell.id, {
      routeId: route.id,
      stepNumber: 1
    });

    // FULLY AUTOMATIC ROUTING: Automatically trigger production operations in Cell 1
    this.triggerCellProcessing(wpState, firstCell);

    this.notifyUpdate();
    return wpState;
  }

  /**
   * Called when barcode is scanned. If workpiece is mapped or recognized, links routing state.
   */
  public handleBarcodeScanned(cellId: string, barcode: string) {
    const existing = this.workpieces.get(barcode);
    if (existing) {
      this.emitEvent('BARCODE_CORRELATED', barcode, `Barcode scan correlated with route '${existing.routeName}' at cell '${cellId}'.`, cellId);
      return;
    }

    // Auto-match with route with matching partId or default route
    const matchingRoute = Array.from(this.routes.values()).find(
      r => r.partId && barcode.toLowerCase().includes(r.partId.toLowerCase())
    ) || Array.from(this.routes.values())[0];

    if (matchingRoute) {
      try {
        this.registerWorkpieceToRoute(barcode, matchingRoute.id);
      } catch (err: any) {
        // Silently preserve if already active
      }
    }
  }

  /**
   * Called when a cell finishes production.
   * Authoritatively verifies operations, CSV files, fault status, and evaluates next destination routing.
   */
  public async handleCellProductionCompleted(cell: Cell): Promise<void> {
    const cellId = cell.id;

    // Find all workpieces currently in this cell
    const activeWorkpieces = Array.from(this.workpieces.values()).filter(
      wp => wp.currentCellId === cellId && (wp.status === 'In_Cell' || wp.status === 'Processing')
    );

    if (activeWorkpieces.length === 0) {
      return;
    }

    for (const wp of activeWorkpieces) {
      const completionKey = `${wp.workpieceId}-${cellId}-${wp.currentStepIndex}`;
      if (this.processedCompletions.has(completionKey)) {
        continue; // Prevent duplicate transfer evaluation
      }

      this.processedCompletions.add(completionKey);

      await this.evaluateAndAdvanceWorkpiece(wp, cell);
    }
  }

  /**
   * Core routing logic:
   * 1. Verify operations completed
   * 2. Verify CSV files generated
   * 3. Verify no unresolved fixture/robot faults
   * 4. Check if final step or next step exists
   * 5. If next cell exists, check availability and initiate transfer
   */
  private async evaluateAndAdvanceWorkpiece(wp: WorkpieceRoutingState, cell: Cell): Promise<void> {
    const route = this.routes.get(wp.routeId);
    if (!route) {
      wp.status = 'Faulted';
      wp.faultReason = `Associated route '${wp.routeId}' no longer exists.`;
      this.notifyUpdate();
      return;
    }

    // 1. Verify all required operations completed
    const allFixturesDone = cell.fixtures.every(
      f => f.status === 'Completed' || f.status === 'Done' || f.progressPct === 100
    );
    if (!allFixturesDone) {
      wp.status = 'Blocked';
      wp.faultReason = `Operations in Cell '${cell.name}' not 100% completed.`;
      this.emitEvent('ROUTING_BLOCKED', wp.workpieceId, wp.faultReason, cell.id);
      this.notifyUpdate();
      return;
    }

    // 2. Verify CSV generation completed successfully
    const cellCsvs = this.csvWriter.getMetadataByCell(cell.id);
    if (!cellCsvs || cellCsvs.length === 0) {
      wp.status = 'Blocked';
      wp.faultReason = `Required Panasonic CSV output files for Cell '${cell.id}' have not been generated.`;
      this.emitEvent('ROUTING_BLOCKED', wp.workpieceId, wp.faultReason, cell.id);
      this.notifyUpdate();
      return;
    }

    // 3. Verify no unresolved robot or fixture fault exists
    const hasRobotFault = cell.robots.some(r => r.status === 'Faulted');
    const hasFixtureFault = cell.fixtures.some(f => f.status === 'Faulted');
    if (hasRobotFault || hasFixtureFault || cell.status === 'Faulted') {
      wp.status = 'Faulted';
      wp.faultReason = cell.faultMessage || 'Unresolved hardware fault on robot or fixture in completed cell.';
      this.emitEvent('ROUTING_FAULT', wp.workpieceId, wp.faultReason, cell.id);
      this.notifyUpdate();
      return;
    }

    // Mark workpiece Ready for Routing
    wp.status = 'Ready_For_Routing';
    this.emitEvent('WORKPIECE_READY_FOR_ROUTING', wp.workpieceId, `Workpiece '${wp.workpieceId}' completed operations in Cell '${cell.name}'. Ready for routing.`, cell.id);

    const isFinalStep = wp.currentStepIndex >= route.steps.length - 1;
    if (isFinalStep) {
      // Completed final route step!
      wp.status = 'Completed';
      wp.progressPct = 100;
      wp.nextDestinationCellId = undefined;
      wp.nextDestinationCellName = undefined;
      wp.updatedAt = new Date().toISOString();

      const transferRecord: RoutingTransferRecord = {
        id: `TRANS-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        workpieceId: wp.workpieceId,
        routeId: route.id,
        fromCellId: cell.id,
        fromCellName: cell.name,
        toCellId: 'FINAL_EXIT',
        toCellName: 'Production Line Exit (Done)',
        stepNumber: wp.currentStepIndex + 1,
        transferTime: new Date().toISOString(),
        result: 'Success',
        csvVerified: true,
        verifiedCsvFiles: cellCsvs.map(c => c.fileName)
      };

      wp.history.push(transferRecord);
      this.transferHistory.unshift(transferRecord);

      this.emitEvent('ROUTING_COMPLETED', wp.workpieceId, `Workpiece '${wp.workpieceId}' completed all production route steps successfully.`, cell.id);
      this.notifyUpdate();
      return;
    }

    // Evaluate next destination cell
    const nextStepIndex = wp.currentStepIndex + 1;
    const nextStep = route.steps[nextStepIndex];
    const destinationCell = this.stateManager.getCellById(nextStep.cellId);

    if (!destinationCell) {
      wp.status = 'Faulted';
      wp.faultReason = `Destination cell '${nextStep.cellId}' for Step ${nextStep.stepNumber} does not exist.`;
      this.emitEvent('ROUTING_FAULT', wp.workpieceId, wp.faultReason, cell.id);
      this.notifyUpdate();
      return;
    }

    wp.nextDestinationCellId = destinationCell.id;
    wp.nextDestinationCellName = destinationCell.name;

    // Check destination availability
    await this.attemptTransfer(wp, cell, destinationCell, nextStepIndex);
  }

  /**
   * Attempt transferring workpiece from source cell to destination cell
   */
  public async attemptTransfer(
    wp: WorkpieceRoutingState,
    fromCell: Cell,
    destCell: Cell,
    destStepIndex: number
  ): Promise<{ success: boolean; reason?: string }> {
    const route = this.routes.get(wp.routeId);
    if (!route) {
      throw new Error(`Route '${wp.routeId}' not found.`);
    }

    // Verify destination cell readiness
    const isDestSimulating = this.simulationEngine.isCellSimulating(destCell.id);
    const isDestRunning = destCell.status === 'Running' || isDestSimulating;
    const isDestFaulted = destCell.status === 'Faulted';

    // Verify equipment availability
    const destRobots = destCell.robots.map(r => r.id);
    const destFixtures = destCell.fixtures.map(f => f.id);
    const anyInUse = [...destRobots, ...destFixtures].some(id => this.equipmentManager.isEquipmentInUse(id));
    const anyFaulted = [...destRobots, ...destFixtures].some(id => {
      const eq = this.equipmentManager.getEquipmentById(id);
      return eq && eq.availability === 'Faulted';
    });
    const eqAvail = !anyInUse && !anyFaulted;

    if (isDestRunning || isDestFaulted || !eqAvail) {
      // Cell 2 is busy or unavailable: hold safely in current cell
      wp.status = 'Waiting_For_Destination';
      wp.holdingState = true;
      wp.faultReason = isDestFaulted
        ? `Destination Cell '${destCell.name}' is Faulted (${destCell.faultMessage || 'Interlock'}).`
        : `Destination Cell '${destCell.name}' is busy or equipment is reserved. Holding workpiece safely in ${fromCell.name}.`;

      const waitingRecord: RoutingTransferRecord = {
        id: `TRANS-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        workpieceId: wp.workpieceId,
        routeId: route.id,
        fromCellId: fromCell.id,
        fromCellName: fromCell.name,
        toCellId: destCell.id,
        toCellName: destCell.name,
        stepNumber: destStepIndex + 1,
        transferTime: new Date().toISOString(),
        result: 'Waiting',
        errorReason: wp.faultReason,
        csvVerified: true
      };

      this.transferHistory.unshift(waitingRecord);
      this.emitEvent('ROUTING_WAITING_FOR_DESTINATION', wp.workpieceId, wp.faultReason, destCell.id);
      this.notifyUpdate();
      return { success: false, reason: wp.faultReason };
    }

    // Destination is Ready and Available! Perform Transfer
    wp.status = 'Transferring';
    wp.holdingState = false;
    wp.faultReason = undefined;
    this.emitEvent('TRANSFER_STARTED', wp.workpieceId, `Transfer started: Workpiece '${wp.workpieceId}' moving from Cell '${fromCell.name}' to Cell '${destCell.name}'.`, fromCell.id);
    this.notifyUpdate();

    // Release fromCell workpiece lock safely
    if (fromCell.fixtures.length > 0 && fromCell.fixtures[0].currentJobWorkSN === wp.workpieceId) {
      fromCell.fixtures[0].currentJobWorkSN = undefined;
    }

    // Assign to destination cell
    wp.currentStepIndex = destStepIndex;
    wp.currentCellId = destCell.id;
    wp.currentCellName = destCell.name;
    const nextFollowingStep = route.steps[destStepIndex + 1];
    const nextFollowingCell = nextFollowingStep ? this.stateManager.getCellById(nextFollowingStep.cellId) : undefined;
    wp.nextDestinationCellId = nextFollowingCell?.id;
    wp.nextDestinationCellName = nextFollowingCell?.name;
    wp.lastTransferTime = new Date().toISOString();
    wp.status = 'In_Cell';
    wp.progressPct = Math.round((destStepIndex / route.steps.length) * 100);
    wp.updatedAt = new Date().toISOString();

    if (destCell.fixtures.length > 0) {
      destCell.fixtures[0].currentJobWorkSN = wp.workpieceId;
      destCell.fixtures[0].progressPct = 0;
      destCell.fixtures[0].status = 'Ready';
    }

    const verifiedCsvs = this.csvWriter.getMetadataByCell(fromCell.id).map(c => c.fileName);
    const successRecord: RoutingTransferRecord = {
      id: `TRANS-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      workpieceId: wp.workpieceId,
      routeId: route.id,
      fromCellId: fromCell.id,
      fromCellName: fromCell.name,
      toCellId: destCell.id,
      toCellName: destCell.name,
      stepNumber: destStepIndex + 1,
      transferTime: new Date().toISOString(),
      result: 'Success',
      csvVerified: true,
      verifiedCsvFiles: verifiedCsvs
    };

    wp.history.push(successRecord);
    this.transferHistory.unshift(successRecord);

    this.emitEvent('WORKPIECE_ARRIVED_AT_CELL', wp.workpieceId, `Workpiece '${wp.workpieceId}' arrived at Cell '${destCell.name}'. Ready for operations.`, destCell.id);

    // Auto-trigger processing in destination cell
    this.triggerCellProcessing(wp, destCell);

    this.notifyUpdate();
    return { success: true };
  }

  /**
   * Start processing the transferred workpiece in the destination cell
   */
  private triggerCellProcessing(wp: WorkpieceRoutingState, cell: Cell) {
    if (this.simulationEngine.isCellSimulating(cell.id) || cell.status === 'Running') {
      return;
    }

    wp.status = 'Processing';
    this.emitEvent('CELL_PROCESSING_STARTED', wp.workpieceId, `Cell '${cell.name}' started welding operations for Workpiece '${wp.workpieceId}'.`, cell.id);

    this.simulationEngine
      .executeCell(cell.id, {
        onCellComplete: (completedCell) => {
          this.handleCellProductionCompleted(completedCell).catch(() => { });
        },
        onFault: (err, cellId) => {
          wp.status = 'Faulted';
          wp.faultReason = err.message;
          this.emitEvent('ROUTING_FAULT', wp.workpieceId, `Cell '${cell.name}' faulted during routing execution: ${err.message}`, cellId);
          this.notifyUpdate();
        }
      })
      .catch((err) => {
        wp.status = 'Faulted';
        wp.faultReason = err.message;
        this.notifyUpdate();
      });
  }

  /**
   * Manual Operator Transfer / Retry Button
   */
  public async manualTriggerTransfer(workpieceId: string): Promise<WorkpieceRoutingState> {
    const wp = this.workpieces.get(workpieceId);
    if (!wp) {
      throw new Error(`Workpiece '${workpieceId}' not found.`);
    }

    const route = this.routes.get(wp.routeId);
    if (!route) {
      throw new Error(`Route '${wp.routeId}' not found.`);
    }

    if (wp.status === 'Completed') {
      throw new Error(`Workpiece '${workpieceId}' has already completed its route.`);
    }

    const fromCell = this.stateManager.getCellById(wp.currentCellId);
    if (!fromCell) {
      throw new Error(`Current cell '${wp.currentCellId}' not found.`);
    }

    // If currently In_Cell and not completed operations, run current cell first
    if (wp.status === 'In_Cell') {
      this.triggerCellProcessing(wp, fromCell);
      this.notifyUpdate();
      return wp;
    }

    const nextStepIndex = wp.currentStepIndex + 1;
    if (nextStepIndex >= route.steps.length) {
      wp.status = 'Completed';
      wp.progressPct = 100;
      this.notifyUpdate();
      return wp;
    }

    const nextStep = route.steps[nextStepIndex];
    const destCell = this.stateManager.getCellById(nextStep.cellId);
    if (!destCell) {
      throw new Error(`Destination cell '${nextStep.cellId}' not found.`);
    }

    const transferResult = await this.attemptTransfer(wp, fromCell, destCell, nextStepIndex);
    if (!transferResult.success) {
      throw new Error(transferResult.reason || 'Transfer could not be completed.');
    }

    return wp;
  }

  /**
   * Operator Fault Intervention: Clears fault on workpiece and resumes automatic routing.
   */
  public async clearFaultAndResume(workpieceId: string): Promise<WorkpieceRoutingState> {
    const wp = this.workpieces.get(workpieceId);
    if (!wp) {
      throw new Error(`Workpiece '${workpieceId}' not found.`);
    }

    wp.faultReason = undefined;
    const currentCell = this.stateManager.getCellById(wp.currentCellId);
    if (!currentCell) {
      throw new Error(`Current cell '${wp.currentCellId}' not found.`);
    }

    // Check if current cell is already finished
    const allFixturesDone = currentCell.fixtures.every(
      f => f.status === 'Completed' || f.status === 'Done' || f.progressPct === 100
    );

    if (allFixturesDone) {
      wp.status = 'Ready_For_Routing';
      await this.evaluateAndAdvanceWorkpiece(wp, currentCell);
    } else {
      wp.status = 'In_Cell';
      this.triggerCellProcessing(wp, currentCell);
    }

    this.emitEvent('FAULT_CLEARED_RESUMED', wp.workpieceId, `Operator cleared fault on Workpiece '${wp.workpieceId}'. Automatic routing resumed.`, currentCell.id);
    this.notifyUpdate();
    return wp;
  }

  private emitEvent(type: string, workpieceId: string, message: string, cellId?: string, details?: any) {
    this.callbacks.onRoutingEvent?.({
      type,
      workpieceId,
      message,
      cellId,
      details
    });
  }

  private notifyUpdate() {
    this.callbacks.onRoutingUpdated?.({
      routes: this.getAllRoutes(),
      workpieces: this.getAllWorkpieces(),
      history: this.getRoutingHistory()
    });
  }
}
