import { FastifyInstance } from 'fastify';
import { ShopFloorStateManager } from '../services/state-manager.js';
import { WeldingSimulationEngine, StopRequestedError } from '../services/simulation-engine.js';
import { WebSocketHandler } from '../websocket/ws-handler.js';
import { PartRoutingEngine } from '../services/routing-engine.js';
import { EquipmentManager } from '../services/equipment-manager.js';
import { ProductionQueueEngine } from '../services/queue-engine.js';
import { Cell, OperationStep } from '../models/types.js';

export async function cellRoutes(
  app: FastifyInstance,
  options: {
    stateManager: ShopFloorStateManager;
    simulationEngine: WeldingSimulationEngine;
    wsHandler: WebSocketHandler;
    routingEngine?: PartRoutingEngine;
    equipmentManager?: EquipmentManager;
    queueEngine?: ProductionQueueEngine;
  }
) {
  const { stateManager, simulationEngine, wsHandler, routingEngine, equipmentManager, queueEngine } = options;

  app.get('/api/cells', async (request, reply) => {
    return stateManager.getAllCells();
  });

  app.get<{ Params: { cellId: string } }>('/api/cells/:cellId', async (request, reply) => {
    const cell = stateManager.getCellById(request.params.cellId);
    if (!cell) {
      return reply.status(404).send({ error: `Cell '${request.params.cellId}' not found.` });
    }
    return cell;
  });

  app.post<{ Body: Cell }>('/api/cells', async (request, reply) => {
    try {
      const body = request.body as any;
      if (!body.id || typeof body.id !== 'string') {
        return reply.status(400).send({ error: 'Cell id (string) is required.' });
      }
      if (!body.name || typeof body.name !== 'string') {
        return reply.status(400).send({ error: 'Cell name (string) is required.' });
      }
      const created = stateManager.createCell(request.body);
      wsHandler.broadcast('CELL_UPDATED', created);
      return reply.status(201).send(created);
    } catch (err: any) {
      return reply.status(400).send({ error: err.message });
    }
  });

  app.put<{ Params: { cellId: string }; Body: Partial<Cell> }>(
    '/api/cells/:cellId',
    async (request, reply) => {
      try {
        const body = request.body as any;
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          return reply.status(400).send({ error: 'Request body must be an object.' });
        }
        if (body.name !== undefined && typeof body.name !== 'string') {
          return reply.status(400).send({ error: 'Cell name must be a string.' });
        }
        if (body.description !== undefined && typeof body.description !== 'string') {
          return reply.status(400).send({ error: 'Cell description must be a string.' });
        }
        if (body.robots !== undefined && !Array.isArray(body.robots)) {
          return reply.status(400).send({ error: 'robots must be an array.' });
        }
        if (body.fixtures !== undefined && !Array.isArray(body.fixtures)) {
          return reply.status(400).send({ error: 'fixtures must be an array.' });
        }
        if (body.assignments !== undefined && !Array.isArray(body.assignments)) {
          return reply.status(400).send({ error: 'assignments must be an array.' });
        }
        const updated = stateManager.updateCell(request.params.cellId, request.body);
        wsHandler.broadcast('CELL_UPDATED', updated);
        return updated;
      } catch (err: any) {
        return reply.status(400).send({ error: err.message });
      }
    }
  );

  app.put<{ Params: { cellId: string }; Body: { sequence: OperationStep[] } }>(
    '/api/cells/:cellId/sequence',
    async (request, reply) => {
      try {
        const body = request.body as any;
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          return reply.status(400).send({ error: 'Request body must be an object.' });
        }
        const { sequence } = body;
        if (!Array.isArray(sequence)) {
          return reply.status(400).send({ error: 'Sequence must be an array of OperationStep items.' });
        }
        const updated = stateManager.updateCellSequence(request.params.cellId, sequence);
        wsHandler.broadcast('CELL_UPDATED', updated);
        return updated;
      } catch (err: any) {
        return reply.status(400).send({ error: err.message });
      }
    }
  );

  app.post<{ Params: { cellId: string } }>(
    '/api/cells/:cellId/validate-sequence',
    async (request, reply) => {
      const cell = stateManager.getCellById(request.params.cellId);
      if (!cell) {
        return reply.status(404).send({ error: `Cell '${request.params.cellId}' not found.` });
      }
      return stateManager.validateCellSequence(cell);
    }
  );

  app.delete<{ Params: { cellId: string } }>('/api/cells/:cellId', async (request, reply) => {
    try {
      const { cellId } = request.params;
      if (queueEngine) {
        if (queueEngine.hasActiveQueueItem(cellId)) {
          return reply.status(400).send({
            error: `Cannot delete cell '${cellId}' because it has active items in the production queue.`
          });
        }
        queueEngine.removeItemsForCell(cellId);
      }
      stateManager.deleteCell(cellId);
      wsHandler.broadcast('CELL_UPDATED', { id: cellId, deleted: true });
      return { success: true, message: `Cell '${cellId}' deleted.` };
    } catch (err: any) {
      return reply.status(400).send({ error: err.message });
    }
  });

  app.post<{ Params: { cellId: string }; Body?: { fixtureId?: string } }>(
    '/api/cells/:cellId/manual-start',
    async (request, reply) => {
      const { cellId } = request.params;
      const body = request.body as any;
      if (body !== undefined && body !== null) {
        if (typeof body !== 'object' || Array.isArray(body)) {
          return reply.status(400).send({ error: 'Request body must be an object.' });
        }
        if (body.fixtureId !== undefined && typeof body.fixtureId !== 'string') {
          return reply.status(400).send({ error: 'fixtureId must be a string if provided.' });
        }
      }
      const fixtureId = body?.fixtureId;

      const cell = stateManager.getCellById(cellId);
      if (!cell) {
        return reply.status(404).send({ error: `Cell '${cellId}' not found.` });
      }

      // Pre-check 1: Refuse manual start while queue is Running with this cell active
      if (queueEngine) {
        const q = queueEngine.getQueue();
        if (q.status === 'Running') {
          const isCellActiveInQueue = q.items.some(
            it => it.cellId === cellId && (it.status === 'Running' || it.status === 'Ready')
          );
          if (isCellActiveInQueue) {
            return reply.status(409).send({
              error: `Cannot manually start Cell '${cellId}': Queue is currently running with this cell active.`
            });
          }
        }
      }

      // Pre-check 2: Cell not actively simulating
      if (simulationEngine.isCellSimulating(cellId)) {
        return reply.status(409).send({ error: `Cell '${cellId}' is already actively simulating.` });
      }

      // Pre-check 3: Cell not faulted
      if (cell.status === 'Faulted') {
        return reply.status(409).send({ error: `Cannot start Cell '${cellId}': Cell is in Faulted state (${cell.faultMessage || 'Interlock'}).` });
      }
      const faultedFixture = cell.fixtures.find(f => f.status === 'Faulted');
      if (faultedFixture) {
        return reply.status(409).send({ error: `Cannot start Cell '${cellId}': Fixture '${faultedFixture.name}' is Faulted (${faultedFixture.faultMessage || 'Faulted'}).` });
      }
      const faultedRobot = cell.robots.find(r => r.status === 'Faulted');
      if (faultedRobot) {
        return reply.status(409).send({ error: `Cannot start Cell '${cellId}': Robot '${faultedRobot.name}' is Faulted (${faultedRobot.faultMessage || 'Faulted'}).` });
      }

      // Pre-check 4: Equipment free (not locked by another cell)
      const eqMgr = equipmentManager || simulationEngine.getEquipmentManager();
      if (eqMgr) {
        let robotIdsToCheck: string[] = [];
        let fixtureIdsToCheck: string[] = [];
        if (fixtureId) {
          const assign = cell.assignments.find(a => a.fixtureId === fixtureId);
          if (!assign) {
            return reply.status(409).send({ error: `Fixture '${fixtureId}' is not assigned in Cell '${cellId}'.` });
          }
          fixtureIdsToCheck = [fixtureId];
          robotIdsToCheck = assign.robotIds;
        } else {
          robotIdsToCheck = cell.robots.map(r => r.id);
          fixtureIdsToCheck = cell.fixtures.map(f => f.id);
        }

        for (const rId of robotIdsToCheck) {
          const lockedCell = eqMgr.getLockedCell(rId);
          if (lockedCell && lockedCell !== cellId) {
            return reply.status(409).send({ error: `Robot '${rId}' is currently actively locked by Cell '${lockedCell}'.` });
          }
        }
        for (const fId of fixtureIdsToCheck) {
          const lockedCell = eqMgr.getLockedCell(fId);
          if (lockedCell && lockedCell !== cellId) {
            return reply.status(409).send({ error: `Fixture '${fId}' is currently actively locked by Cell '${lockedCell}'.` });
          }
        }
      }

      // All pre-checks passed! Run simulation in background
      simulationEngine
        .executeCell(cellId, {
          onStep: (step) => wsHandler.broadcast('SIMULATION_STEP', step),
          onBeadComplete: (bead, fixture, robot) =>
            wsHandler.broadcast('ROBOT_UPDATED', { cellId: cell.id, robot }),
          onFixtureComplete: (fixture) =>
            wsHandler.broadcast('FIXTURE_UPDATED', { cellId: cell.id, fixture }),
          onStepComplete: (step, completedCell) =>
            wsHandler.broadcast('CELL_UPDATED', completedCell),
          onCellComplete: (completedCell) => {
            wsHandler.broadcast('CELL_UPDATED', completedCell);
            routingEngine?.handleCellProductionCompleted(completedCell).catch(() => {});
          }
        }, fixtureId)
        .then(() => {
          const finalCell = stateManager.getCellById(cellId);
          if (finalCell) {
            wsHandler.broadcast('CELL_UPDATED', finalCell);
          }
        })
        .catch((err) => {
          if (!(err instanceof StopRequestedError || err?.name === 'StopRequestedError')) {
            wsHandler.broadcast('FAULT_INJECTED', { cellId: cell.id, error: err.message });
          }
        });

      wsHandler.broadcast('CELL_UPDATED', cell);
      return { success: true, message: `Manual weld execution initiated for Cell '${cell.id}'.` };
    }
  );

  app.post<{ Params: { cellId: string } }>('/api/cells/:cellId/stop', async (request, reply) => {
    simulationEngine.stopCell(request.params.cellId);
    const cell = stateManager.getCellById(request.params.cellId);
    if (cell) {
      wsHandler.broadcast('CELL_UPDATED', cell);
    }
    return { success: true, message: `Cell '${request.params.cellId}' stopped.` };
  });

  app.post<{ Params: { cellId: string }; Body?: { fixtureId?: string; reason?: string } }>(
    '/api/cells/:cellId/fault',
    async (request, reply) => {
      const body = request.body as any;
      if (body !== undefined && body !== null) {
        if (typeof body !== 'object' || Array.isArray(body)) {
          return reply.status(400).send({ error: 'Request body must be an object.' });
        }
        if (body.fixtureId !== undefined && typeof body.fixtureId !== 'string') {
          return reply.status(400).send({ error: 'fixtureId must be a string if provided.' });
        }
        if (body.reason !== undefined && typeof body.reason !== 'string') {
          return reply.status(400).send({ error: 'reason must be a string if provided.' });
        }
      }
      const reason = body?.reason || 'Operator Injected Fault';
      simulationEngine.injectFault(request.params.cellId, body?.fixtureId, reason);
      const cell = stateManager.getCellById(request.params.cellId);
      if (cell) {
        wsHandler.broadcast('FAULT_INJECTED', { cellId: cell.id, error: reason });
        wsHandler.broadcast('CELL_UPDATED', cell);
      }
      return { success: true, message: `Fault injected into Cell '${request.params.cellId}'.` };
    }
  );

  app.post<{ Params: { cellId: string } }>(
    '/api/cells/:cellId/clear-fault',
    async (request, reply) => {
      const body = request.body as any;
      if (body !== undefined && body !== null) {
        if (typeof body !== 'object' || Array.isArray(body)) {
          return reply.status(400).send({ error: 'Request body must be an object if provided.' });
        }
      }
      const { cellId } = request.params;
      const cell = stateManager.getCellById(cellId);
      if (!cell) {
        return reply.status(404).send({ error: `Cell '${cellId}' not found.` });
      }

      if (simulationEngine.isCellSimulating(cellId)) {
        return reply.status(409).send({ error: `Cannot clear fault: Cell '${cellId}' is currently simulating.` });
      }

      try {
        simulationEngine.clearFault(cellId);
      } catch (err: any) {
        return reply.status(409).send({ error: err.message });
      }

      const updatedCell = stateManager.getCellById(cellId);

      wsHandler.broadcast('CELL_UPDATED', updatedCell);
      wsHandler.broadcast('FAULT_CLEARED', { cellId, timestamp: new Date().toISOString() });

      return { success: true, message: `Fault cleared for Cell '${cellId}'.`, cell: updatedCell };
    }
  );
}
