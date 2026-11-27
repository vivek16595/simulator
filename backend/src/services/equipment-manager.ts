import { EquipmentRegistryItem, Robot, Fixture } from '../models/types.js';

const VALID_EQUIPMENT_ID_REGEX = /^[A-Za-z0-9_-]{1,40}$/;

function createEquipmentError(message: string, statusCode: number): Error {
  const err = new Error(message) as Error & { statusCode?: number };
  err.statusCode = statusCode;
  return err;
}

export class EquipmentManager {
  private registry: Map<string, EquipmentRegistryItem> = new Map();
  // Tracks active execution lock by equipmentId -> cellId
  private activeLocks: Map<string, string> = new Map();

  constructor() {
    this.seedDefaultEquipment();
  }

  private seedDefaultEquipment() {
    // Seed initial physical equipment pool for easy testing and reuse
    const defaultRobots: EquipmentRegistryItem[] = [
      {
        id: 'R1',
        type: 'robot',
        name: 'Robot 1',
        model: 'Panasonic TM-1400',
        controllerSerialNumber: 'R1',
        currentCellId: 'CELL-01',
        availability: 'Available'
      },
      {
        id: 'R2',
        type: 'robot',
        name: 'Robot 2',
        model: 'Panasonic TM-1400',
        controllerSerialNumber: 'R2',
        currentCellId: 'CELL-01',
        availability: 'Available'
      },
      {
        id: 'R3',
        type: 'robot',
        name: 'Robot 3',
        model: 'Panasonic TL-1800',
        controllerSerialNumber: 'R3',
        currentCellId: null,
        availability: 'Available'
      },
      {
        id: 'R4',
        type: 'robot',
        name: 'Robot 4',
        model: 'Panasonic TL-1800',
        controllerSerialNumber: 'R4',
        currentCellId: null,
        availability: 'Available'
      }
    ];

    const defaultFixtures: EquipmentRegistryItem[] = [
      {
        id: 'F1',
        type: 'fixture',
        name: 'Fixture 1',
        model: 'Panasonic Positioner RJR-500',
        currentCellId: 'CELL-01',
        availability: 'Available'
      },
      {
        id: 'F2',
        type: 'fixture',
        name: 'Fixture 2',
        model: 'Panasonic Positioner RJR-500',
        currentCellId: 'CELL-01',
        availability: 'Available'
      },
      {
        id: 'F3',
        type: 'fixture',
        name: 'Fixture 3',
        model: 'Heavy Duty Indexer HD-1000',
        currentCellId: null,
        availability: 'Available'
      },
      {
        id: 'F4',
        type: 'fixture',
        name: 'Fixture 4',
        model: 'Heavy Duty Indexer HD-1000',
        currentCellId: null,
        availability: 'Available'
      }
    ];

    for (const item of [...defaultRobots, ...defaultFixtures]) {
      this.registry.set(item.id, item);
    }
  }

  public getAllEquipment(): EquipmentRegistryItem[] {
    return Array.from(this.registry.values()).map(item => {
      const activeCellId = this.activeLocks.get(item.id);
      return {
        ...item,
        availability: activeCellId ? 'InUse' : item.availability
      };
    });
  }

  public getEquipmentById(id: string): EquipmentRegistryItem | undefined {
    const item = this.registry.get(id);
    if (!item) return undefined;
    const activeCellId = this.activeLocks.get(item.id);
    return {
      ...item,
      availability: activeCellId ? 'InUse' : item.availability
    };
  }

  public registerEquipment(item: EquipmentRegistryItem): EquipmentRegistryItem {
    if (!item.id || typeof item.id !== 'string' || !VALID_EQUIPMENT_ID_REGEX.test(item.id)) {
      throw createEquipmentError(
        `Invalid equipment ID '${item.id}'. Must be 1-40 characters using only letters, numbers, _ or -.`,
        400
      );
    }

    if (this.registry.has(item.id)) {
      throw createEquipmentError(`Equipment with ID '${item.id}' already exists in registry.`, 409);
    }

    const finalSerial =
      item.type === 'robot'
        ? (item.controllerSerialNumber && typeof item.controllerSerialNumber === 'string' && item.controllerSerialNumber.trim()
            ? item.controllerSerialNumber.trim()
            : item.id)
        : item.controllerSerialNumber;

    if (item.type === 'robot' && finalSerial) {
      const duplicateSerial = Array.from(this.registry.values()).find(
        r => r.type === 'robot' && r.controllerSerialNumber === finalSerial
      );
      if (duplicateSerial) {
        throw createEquipmentError(
          `Controller serial number '${finalSerial}' is already in use by '${duplicateSerial.name}' (${duplicateSerial.id}).`,
          409
        );
      }
    }

    const stored: EquipmentRegistryItem = {
      ...item,
      ...(item.type === 'robot' ? { controllerSerialNumber: finalSerial } : {}),
      availability: 'Available'
    };

    this.registry.set(item.id, stored);
    return stored;
  }

  /**
   * Reserving equipment for cell execution.
   * Throws if any robot or fixture is already locked / in use by another cell.
   */
  public reserveEquipmentForCell(cellId: string, robotIds: string[], fixtureIds: string[]): void {
    const allIds = [...robotIds, ...fixtureIds];

    // Check if any item is currently locked by a DIFFERENT cell
    for (const eqId of allIds) {
      const activeCell = this.activeLocks.get(eqId);
      if (activeCell && activeCell !== cellId) {
        const item = this.registry.get(eqId);
        throw new Error(
          `Equipment '${item?.name || eqId}' is currently actively locked by Cell '${activeCell}'. Cannot execute simultaneously.`
        );
      }

      const item = this.registry.get(eqId);
      if (item && item.availability === 'Faulted') {
        throw new Error(`Equipment '${item.name}' is currently in Faulted state.`);
      }
    }

    // Acquire lock
    for (const eqId of allIds) {
      this.activeLocks.set(eqId, cellId);
      const item = this.registry.get(eqId);
      if (item) {
        item.availability = 'InUse';
      }
    }
  }

  /**
   * Releases locks when a cell completes, faults, or stops.
   */
  public releaseEquipmentForCell(cellId: string): void {
    for (const [eqId, lockedByCell] of Array.from(this.activeLocks.entries())) {
      if (lockedByCell === cellId) {
        this.activeLocks.delete(eqId);
        const item = this.registry.get(eqId);
        if (item && item.availability === 'InUse') {
          item.availability = 'Available';
        }
      }
    }
  }

  public isEquipmentInUse(eqId: string): boolean {
    return this.activeLocks.has(eqId);
  }

  public getLockedCell(eqId: string): string | undefined {
    return this.activeLocks.get(eqId);
  }

  public setEquipmentStatus(eqId: string, status: 'Available' | 'Reserved' | 'InUse' | 'Faulted'): void {
    const item = this.registry.get(eqId);
    if (item) {
      item.availability = status;
    }
  }
}
