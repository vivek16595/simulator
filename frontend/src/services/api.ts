import {
  Cell,
  OperationStep,
  EquipmentRegistryItem,
  ProductionQueue,
  CsvFileMetadata,
  BarcodeScanRecord,
  ProductionHistoryRecord,
  EventLog,
  ProductionRoute,
  WorkpieceRoutingState,
  RoutingTransferRecord
} from '../types';

const API_BASE = typeof window !== 'undefined' && window.location.port === '5173'
  ? `http://${window.location.hostname || '127.0.0.1'}:3001/api`
  : '/api';

async function request<T>(url: string, options?: RequestInit, returnNullOn404 = false): Promise<T> {
  const res = await fetch(url, options);
  if (returnNullOn404 && res.status === 404) {
    return null as T;
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return res.json();
}

export const api = {
  // Cells
  async getCells(): Promise<Cell[]> {
    return request<Cell[]>(`${API_BASE}/cells`);
  },

  async getCell(cellId: string): Promise<Cell> {
    return request<Cell>(`${API_BASE}/cells/${cellId}`);
  },

  async createCell(cell: Partial<Cell>): Promise<Cell> {
    return request<Cell>(`${API_BASE}/cells`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cell)
    });
  },

  async updateCell(cellId: string, updates: Partial<Cell>): Promise<Cell> {
    return request<Cell>(`${API_BASE}/cells/${cellId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    });
  },

  async updateCellSequence(cellId: string, sequence: OperationStep[]): Promise<Cell> {
    return request<Cell>(`${API_BASE}/cells/${cellId}/sequence`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sequence })
    });
  },

  async validateCellSequence(cellId: string): Promise<{ valid: boolean; errors: string[] }> {
    return request<{ valid: boolean; errors: string[] }>(`${API_BASE}/cells/${cellId}/validate-sequence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
  },

  async deleteCell(cellId: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(`${API_BASE}/cells/${cellId}`, {
      method: 'DELETE'
    });
  },

  async startManualWeld(cellId: string, fixtureId?: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(`${API_BASE}/cells/${cellId}/manual-start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fixtureId })
    });
  },

  async stopCell(cellId: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(`${API_BASE}/cells/${cellId}/stop`, {
      method: 'POST'
    });
  },

  async injectFault(cellId: string, fixtureId?: string, reason?: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(`${API_BASE}/cells/${cellId}/fault`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fixtureId, reason })
    });
  },

  async clearFault(cellId: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(`${API_BASE}/cells/${cellId}/clear-fault`, {
      method: 'POST'
    });
  },

  // Equipment
  async getEquipment(): Promise<EquipmentRegistryItem[]> {
    return request<EquipmentRegistryItem[]>(`${API_BASE}/equipment`);
  },

  async getEquipmentAvailability(): Promise<any> {
    return request<any>(`${API_BASE}/equipment/availability`);
  },

  async registerEquipment(item: EquipmentRegistryItem): Promise<EquipmentRegistryItem> {
    return request<EquipmentRegistryItem>(`${API_BASE}/equipment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item)
    });
  },

  // Production Queue
  async getQueue(): Promise<ProductionQueue> {
    return request<ProductionQueue>(`${API_BASE}/production/queues`);
  },

  async addCellToQueue(cellId: string): Promise<ProductionQueue> {
    return request<ProductionQueue>(`${API_BASE}/production/queues/add-cell`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cellId })
    });
  },

  async reorderQueue(orderedItemIds: string[]): Promise<ProductionQueue> {
    return request<ProductionQueue>(`${API_BASE}/production/queues/reorder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedItemIds })
    });
  },

  async startQueue(): Promise<ProductionQueue> {
    return request<ProductionQueue>(`${API_BASE}/production/queues/start`, {
      method: 'POST'
    });
  },

  async pauseQueue(): Promise<ProductionQueue> {
    return request<ProductionQueue>(`${API_BASE}/production/queues/pause`, {
      method: 'POST'
    });
  },

  async resumeQueue(): Promise<ProductionQueue> {
    return request<ProductionQueue>(`${API_BASE}/production/queues/resume`, {
      method: 'POST'
    });
  },

  async stopQueue(): Promise<ProductionQueue> {
    return request<ProductionQueue>(`${API_BASE}/production/queues/stop`, {
      method: 'POST'
    });
  },

  async retryCell(cellId: string): Promise<ProductionQueue> {
    return request<ProductionQueue>(`${API_BASE}/production/queues/retry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cellId })
    });
  },

  // CSV
  async getCsvFiles(cellId?: string, controllerSN?: string): Promise<CsvFileMetadata[]> {
    const query = new URLSearchParams();
    if (cellId) query.set('cellId', cellId);
    if (controllerSN) query.set('controllerSN', controllerSN);
    return request<CsvFileMetadata[]>(`${API_BASE}/csv-output?${query.toString()}`);
  },

  async getCsvFileContent(path: string): Promise<{ content: string }> {
    return request<{ content: string }>(`${API_BASE}/csv-output/content?path=${encodeURIComponent(path)}`);
  },

  // Barcode
  async scanBarcode(cellId: string, barcode: string): Promise<BarcodeScanRecord> {
    return request<BarcodeScanRecord>(`${API_BASE}/barcode/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cellId, barcode })
    });
  },

  async getBarcodeHistory(): Promise<BarcodeScanRecord[]> {
    return request<BarcodeScanRecord[]>(`${API_BASE}/barcode/history`);
  },

  // Traceability & History
  async getProductionHistory(): Promise<ProductionHistoryRecord[]> {
    return request<ProductionHistoryRecord[]>(`${API_BASE}/production/history`);
  },

  async getEvents(): Promise<EventLog[]> {
    return request<EventLog[]>(`${API_BASE}/events`);
  },

  async getTraceability(workSN: string): Promise<any> {
    return request<any>(`${API_BASE}/traceability/${workSN}`, undefined, true);
  },

  // Part Routing
  async getRoutes(): Promise<ProductionRoute[]> {
    return request<ProductionRoute[]>(`${API_BASE}/routing`);
  },

  async getRoute(routeId: string): Promise<ProductionRoute> {
    return request<ProductionRoute>(`${API_BASE}/routing/${routeId}`);
  },

  async createRoute(route: Partial<ProductionRoute>): Promise<ProductionRoute> {
    return request<ProductionRoute>(`${API_BASE}/routing`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(route)
    });
  },

  async updateRoute(routeId: string, updates: Partial<ProductionRoute>): Promise<ProductionRoute> {
    return request<ProductionRoute>(`${API_BASE}/routing/${routeId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    });
  },

  async deleteRoute(routeId: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(`${API_BASE}/routing/${routeId}`, {
      method: 'DELETE'
    });
  },

  async getRoutedWorkpieces(): Promise<WorkpieceRoutingState[]> {
    return request<WorkpieceRoutingState[]>(`${API_BASE}/routing/workpieces`);
  },

  async getWorkpieceRouting(workpieceId: string): Promise<WorkpieceRoutingState> {
    return request<WorkpieceRoutingState>(`${API_BASE}/routing/workpieces/${workpieceId}`);
  },

  async assignWorkpieceRoute(workpieceId: string, routeId: string): Promise<WorkpieceRoutingState> {
    return request<WorkpieceRoutingState>(`${API_BASE}/routing/workpieces/assign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workpieceId, routeId })
    });
  },

  async transferWorkpiece(workpieceId: string): Promise<{ success: boolean; workpiece: WorkpieceRoutingState }> {
    return request<{ success: boolean; workpiece: WorkpieceRoutingState }>(`${API_BASE}/routing/workpieces/${workpieceId}/transfer`, {
      method: 'POST'
    });
  },

  async clearWorkpieceFault(workpieceId: string): Promise<{ success: boolean; workpiece: WorkpieceRoutingState }> {
    return request<{ success: boolean; workpiece: WorkpieceRoutingState }>(`${API_BASE}/routing/workpieces/${workpieceId}/clear-fault`, {
      method: 'POST'
    });
  },

  async getRoutingHistory(): Promise<RoutingTransferRecord[]> {
    return request<RoutingTransferRecord[]>(`${API_BASE}/routing/history`);
  }
};
