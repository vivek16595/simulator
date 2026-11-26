import { Cell, ProductionQueue, QueueItem, QueueItemStatus, QueueOverallStatus, Robot, Fixture, WeldBead } from '../models/types.js';
import { PanasonicCsvWriter } from './csv-writer.js';
import { WeldingSimulationEngine, StopRequestedError } from './simulation-engine.js';
import { ShopFloorStateManager } from './state-manager.js';

export interface QueueCallbacks {
  onQueueUpdated?: (queue: ProductionQueue) => void;
  onCellStep?: (data: any) => void;
  onCellFault?: (cellId: string, error: string) => void;
  onCellComplete?: (cell: Cell) => void;
  onBeadComplete?: (bead: WeldBead, fixture: Fixture, robot: Robot, cellId: string) => void;
  onFixtureComplete?: (fixture: Fixture, cellId: string) => void;
  onCellStart?: (cell: Cell) => void;
  onCellStop?: (cell: Cell) => void;
}

export class ProductionQueueEngine {
  private queue: ProductionQueue = {
    id: 'DEFAULT-QUEUE',
    name: 'Main Shop-Floor Sequential Queue',
    status: 'Idle',
    items: [],
    currentItemIndex: -1
  };

  private isProcessing: boolean = false;
  private isPaused: boolean = false;
  private callbacks: QueueCallbacks = {};

  constructor(
    private stateManager: ShopFloorStateManager,
    private simulationEngine: WeldingSimulationEngine,
    private csvWriter: PanasonicCsvWriter
  ) {
    this.seedDefaultQueue();
  }

  private seedDefaultQueue() {
    const cell1 = this.stateManager.getCellById('CELL-01');
    if (cell1) {
      this.queue.items.push({
        queueItemId: `ITEM-${Date.now()}-1`,
        cellId: cell1.id,
        cellName: cell1.name,
        order: 1,
        status: 'Ready',
        csvStatus: 'Pending',
        generatedCsvFiles: [],
        workpieceSerialNumbers: []
      });
    }
  }

  public setCallbacks(callbacks: QueueCallbacks) {
    this.callbacks = callbacks;
  }

  public getQueue(): ProductionQueue {
    return { ...this.queue, items: [...this.queue.items] };
  }

  public setQueueItems(items: Array<{ cellId: string; order: number }>): ProductionQueue {
    if (this.queue.status === 'Running') {
      throw new Error('Cannot reorder or modify queue while it is actively executing.');
    }

    const newItems: QueueItem[] = [];
    for (let i = 0; i < items.length; i++) {
      const { cellId, order } = items[i];
      const cell = this.stateManager.getCellById(cellId);
      if (!cell) {
        throw new Error(`Cell '${cellId}' not found.`);
      }

      const isReady = this.stateManager.validateCellReadiness(cell);
      newItems.push({
        queueItemId: `ITEM-${Date.now()}-${i + 1}`,
        cellId: cell.id,
        cellName: cell.name,
        order: order || i + 1,
        status: isReady ? (i === 0 ? 'Ready' : 'Waiting') : 'Waiting',
        csvStatus: 'Pending',
        generatedCsvFiles: [],
        workpieceSerialNumbers: []
      });
    }

    // Sort by order
    newItems.sort((a, b) => a.order - b.order);
    this.queue.items = newItems;
    this.queue.status = 'Idle';
    this.queue.currentItemIndex = -1;

    this.notifyUpdate();
    return this.getQueue();
  }

  public addCellToQueue(cellId: string): ProductionQueue {
    if (this.queue.status === 'Running') {
      throw new Error('Cannot add cells while queue is running.');
    }

    const cell = this.stateManager.getCellById(cellId);
    if (!cell) {
      throw new Error(`Cell '${cellId}' not found.`);
    }

    // Check if cell is already in queue
    const exists = this.queue.items.some(it => it.cellId === cellId && it.status !== 'Completed');
    if (exists) {
      throw new Error(`Cell '${cell.name}' is already in the production queue.`);
    }

    const nextOrder = this.queue.items.length + 1;
    const isReady = this.stateManager.validateCellReadiness(cell);

    this.queue.items.push({
      queueItemId: `ITEM-${Date.now()}-${nextOrder}`,
      cellId: cell.id,
      cellName: cell.name,
      order: nextOrder,
      status: this.queue.items.length === 0 && isReady ? 'Ready' : 'Waiting',
      csvStatus: 'Pending',
      generatedCsvFiles: [],
      workpieceSerialNumbers: []
    });

    this.notifyUpdate();
    return this.getQueue();
  }

  public reorderItems(orderedItemIds: string[]): ProductionQueue {
    if (this.queue.status === 'Running') {
      throw new Error('Cannot reorder queue while it is running.');
    }

    const reordered: QueueItem[] = [];
    for (let i = 0; i < orderedItemIds.length; i++) {
      const item = this.queue.items.find(it => it.queueItemId === orderedItemIds[i]);
      if (item) {
        item.order = i + 1;
        item.status = (i === 0 && item.status !== 'Completed') ? 'Ready' : 'Waiting';
        reordered.push(item);
      }
    }

    this.queue.items = reordered;
    this.notifyUpdate();
    return this.getQueue();
  }

  private resetStoppedItems(): void {
    let isFirst = true;
    for (const item of this.queue.items) {
      if (item.status === 'Stopped') {
        item.status = isFirst ? 'Ready' : 'Waiting';
        item.csvStatus = 'Pending';
        item.error = undefined;
        isFirst = false;
      }
    }
  }

  /**
   * Starts sequential queue execution.
   */
  public async startQueue(): Promise<ProductionQueue> {
    if (this.queue.status === 'Running') {
      return this.getQueue(); // Idempotent: Ignore duplicate start
    }

    if (this.queue.items.length === 0) {
      throw new Error('Production queue is empty.');
    }

    // Reset Stopped items to Ready (first) or Waiting (subsequent); Completed items stay completed
    this.resetStoppedItems();

    this.queue.status = 'Running';
    this.queue.pauseRequested = false;
    this.queue.startedAt = this.queue.startedAt || new Date().toISOString();
    this.isPaused = false;
    this.notifyUpdate();

    // Trigger sequential loop in background
    if (!this.isProcessing) {
      this.processQueueLoop().catch(err => {
        if (!(err instanceof StopRequestedError || err?.name === 'StopRequestedError')) {
          this.queue.status = 'Faulted';
          this.notifyUpdate();
        }
      });
    }

    return this.getQueue();
  }

  public pauseQueue(): ProductionQueue {
    if (this.queue.status !== 'Running') {
      return this.getQueue();
    }
    this.isPaused = true;
    if (this.isProcessing) {
      this.queue.pauseRequested = true;
    } else {
      this.queue.status = 'Paused';
      this.queue.pauseRequested = false;
    }
    this.notifyUpdate();
    return this.getQueue();
  }

  public resumeQueue(): ProductionQueue {
    if (this.queue.status !== 'Paused' && !this.queue.pauseRequested) {
      return this.getQueue();
    }
    this.resetStoppedItems();
    this.isPaused = false;
    this.queue.pauseRequested = false;
    this.queue.status = 'Running';
    this.notifyUpdate();

    if (!this.isProcessing) {
      this.processQueueLoop().catch(() => {});
    }
    return this.getQueue();
  }

  public stopQueue(): ProductionQueue {
    this.isPaused = false;
    this.queue.pauseRequested = false;
    this.queue.status = 'Stopped';

    // Stop current active cell simulation safely (works whether Running or Paused)
    for (const item of this.queue.items) {
      if (item.status === 'Running' || this.simulationEngine.isCellSimulating(item.cellId)) {
        this.simulationEngine.stopCell(item.cellId);
        item.status = 'Stopped';
        item.completedAt = new Date().toISOString();
        const stoppedCell = this.stateManager.getCellById(item.cellId);
        if (stoppedCell) {
          this.callbacks.onCellStop?.(stoppedCell);
        }
      }
    }

    this.notifyUpdate();
    return this.getQueue();
  }

  public async retryCell(cellId: string): Promise<ProductionQueue> {
    const item = this.queue.items.find(it => it.cellId === cellId && it.status === 'Faulted');
    if (!item) {
      throw new Error(`Cell '${cellId}' is not in a Faulted state in the queue.`);
    }

    // Bug 6: Clear fault on cell, fixtures, and robots before restarting
    this.simulationEngine.clearFault(cellId);

    item.status = 'Ready';
    item.error = undefined;
    item.csvStatus = 'Pending';
    this.queue.status = 'Running';
    this.isPaused = false;
    this.notifyUpdate();

    if (!this.isProcessing) {
      this.processQueueLoop().catch(() => {});
    }

    return this.getQueue();
  }

  private async processQueueLoop(): Promise<void> {
    this.isProcessing = true;

    try {
      while (this.queue.status === 'Running' && !this.isPaused) {
        // Find next item to run: either Ready or first Waiting
        let nextIndex = this.queue.items.findIndex(it => it.status === 'Running');
        if (nextIndex === -1) {
          nextIndex = this.queue.items.findIndex(it => it.status === 'Ready');
        }
        if (nextIndex === -1) {
          nextIndex = this.queue.items.findIndex(it => it.status === 'Waiting');
        }

        // All items completed or no executable items
        if (nextIndex === -1) {
          const hasFaulted = this.queue.items.some(it => it.status === 'Faulted');
          const hasStopped = this.queue.items.some(it => it.status === 'Stopped');
          this.queue.status = hasFaulted ? 'Faulted' : (hasStopped ? 'Stopped' : 'Completed');
          this.queue.completedAt = new Date().toISOString();
          this.notifyUpdate();
          break;
        }

        this.queue.currentItemIndex = nextIndex;
        const currentItem = this.queue.items[nextIndex];

        // Mark remaining waiting items as Blocked / Waiting
        for (let j = nextIndex + 1; j < this.queue.items.length; j++) {
          if (this.queue.items[j].status !== 'Completed' && this.queue.items[j].status !== 'Faulted') {
            this.queue.items[j].status = 'Waiting';
          }
        }

        currentItem.status = 'Running';
        currentItem.startedAt = new Date().toISOString();
        currentItem.csvStatus = 'Writing';
        const runningCell = this.stateManager.getCellById(currentItem.cellId);
        if (runningCell) {
          currentItem.workpieceSerialNumbers = runningCell.fixtures
            .map(f => f.currentJobWorkSN)
            .filter((s): s is string => !!s);
          this.callbacks.onCellStart?.(runningCell);
        }
        this.notifyUpdate();

        try {
          // Execute cell simulation to authoritative completion with live callbacks.
          // Pass onCellComplete so executeCell fires it exactly once; do NOT fire it again here.
          const ranToCompletion = await this.simulationEngine.executeCell(currentItem.cellId, {
            queueId: this.queue.id,
            onStep: (step) => this.callbacks.onCellStep?.(step),
            onBeadComplete: (bead, fixture, robot) =>
              this.callbacks.onBeadComplete?.(bead, fixture, robot, currentItem.cellId),
            onFixtureComplete: (fixture) =>
              this.callbacks.onFixtureComplete?.(fixture, currentItem.cellId),
            onCellComplete: (completedCell) =>
              this.callbacks.onCellComplete?.(completedCell)
          });

          if (!ranToCompletion) {
            // Incomplete run (stopped or otherwise did not finish) — do not mark Completed
            currentItem.csvStatus = 'Failed';
            this.notifyUpdate();
            break;
          }

          // Verify authoritative completion & CSV generation
          const completedCell = this.stateManager.getCellById(currentItem.cellId);
          const cellCsvs = this.csvWriter.getMetadataByCell(currentItem.cellId, completedCell);
          currentItem.generatedCsvFiles = cellCsvs.map(c => c.fileName);
          currentItem.csvStatus = 'Completed';
          currentItem.status = 'Completed';
          currentItem.completedAt = new Date().toISOString();

          // Bug 8: Fill workpiece serial numbers from fixtures
          if (completedCell) {
            currentItem.workpieceSerialNumbers = completedCell.fixtures
              .map(f => f.currentJobWorkSN)
              .filter((s): s is string => !!s);
          }

          // Prepare next item as Ready
          if (nextIndex + 1 < this.queue.items.length) {
            this.queue.items[nextIndex + 1].status = 'Ready';
          }

          // executeCell already updated cell status to Completed and fired onCellComplete.
          // Do NOT call updateCellStatus or onCellComplete again here.

          this.notifyUpdate();
        } catch (cellErr: any) {
          const isStop =
            cellErr instanceof StopRequestedError ||
            cellErr?.name === 'StopRequestedError' ||
            this.stateManager.getCellById(currentItem.cellId)?.status === 'Stopped' ||
            (this.queue.status as string) === 'Stopped';

          if (isStop) {
            currentItem.status = 'Stopped';
            currentItem.completedAt = new Date().toISOString();
            this.queue.status = 'Stopped';
            const stoppedCell = this.stateManager.getCellById(currentItem.cellId);
            if (stoppedCell) {
              currentItem.workpieceSerialNumbers = stoppedCell.fixtures
                .map(f => f.currentJobWorkSN)
                .filter((s): s is string => !!s);
              this.callbacks.onCellStop?.(stoppedCell);
            }
            this.notifyUpdate();
            break;
          }

          // Cell faulted!
          const errMsg = cellErr.message || 'Execution error';
          currentItem.status = 'Faulted';
          currentItem.error = errMsg;
          currentItem.csvStatus = 'Failed';
          currentItem.completedAt = new Date().toISOString();
          const faultedCell = this.stateManager.getCellById(currentItem.cellId);
          if (faultedCell) {
            currentItem.workpieceSerialNumbers = faultedCell.fixtures
              .map(f => f.currentJobWorkSN)
              .filter((s): s is string => !!s);
          }

          // Block subsequent cells
          for (let k = nextIndex + 1; k < this.queue.items.length; k++) {
            this.queue.items[k].status = 'Blocked';
          }

          this.queue.status = 'Faulted';
          this.callbacks.onCellFault?.(currentItem.cellId, errMsg);
          this.notifyUpdate();
          break; // Stop queue: Do NOT automatically start next cell!
        }

        const hasRemainingItems = this.queue.items.some(
          it => it.status !== 'Completed' && it.status !== 'Faulted' && it.status !== 'Stopped'
        );

        if (this.isPaused) {
          if (!hasRemainingItems) {
            this.queue.status = 'Completed';
            this.queue.completedAt = new Date().toISOString();
          } else {
            this.queue.status = 'Paused';
          }
          this.queue.pauseRequested = false;
          this.notifyUpdate();
          break;
        }
      }
    } finally {
      this.isProcessing = false;
    }
  }

  public hasActiveQueueItem(cellId: string): boolean {
    return this.queue.items.some(
      it => it.cellId === cellId &&
            it.status !== 'Completed' &&
            it.status !== 'Stopped' &&
            it.status !== 'Faulted'
    );
  }

  public removeItemsForCell(cellId: string): void {
    this.queue.items = this.queue.items.filter(it => it.cellId !== cellId);
    this.queue.items.forEach((item, idx) => {
      item.order = idx + 1;
    });
    this.notifyUpdate();
  }

  private notifyUpdate() {
    this.callbacks.onQueueUpdated?.(this.getQueue());
  }
}
