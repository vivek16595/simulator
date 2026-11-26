import { FastifyInstance } from 'fastify';
import { PartRoutingEngine } from '../services/routing-engine.js';
import { WebSocketHandler } from '../websocket/ws-handler.js';
import { ProductionRoute } from '../models/types.js';

export async function routingRoutes(
  app: FastifyInstance,
  options: {
    routingEngine: PartRoutingEngine;
    wsHandler: WebSocketHandler;
  }
) {
  const { routingEngine, wsHandler } = options;

  // GET /api/routing - List all defined production routes
  app.get('/api/routing', async () => {
    return routingEngine.getAllRoutes();
  });

  // GET /api/routing/:routeId - Get single route by ID
  app.get<{ Params: { routeId: string } }>('/api/routing/:routeId', async (request, reply) => {
    const route = routingEngine.getRouteById(request.params.routeId);
    if (!route) {
      return reply.status(404).send({ error: `Route '${request.params.routeId}' not found.` });
    }
    return route;
  });

  // POST /api/routing - Create a new multi-step production route
  app.post<{ Body: Partial<ProductionRoute> }>('/api/routing', async (request, reply) => {
    try {
      const created = routingEngine.createRoute(request.body);
      return reply.status(201).send(created);
    } catch (err: any) {
      return reply.status(400).send({ error: err.message });
    }
  });

  // PUT /api/routing/:routeId - Update/reorder existing route
  app.put<{ Params: { routeId: string }; Body: Partial<ProductionRoute> }>(
    '/api/routing/:routeId',
    async (request, reply) => {
      try {
        const updated = routingEngine.updateRoute(request.params.routeId, request.body);
        return updated;
      } catch (err: any) {
        return reply.status(400).send({ error: err.message });
      }
    }
  );

  // DELETE /api/routing/:routeId - Delete route
  app.delete<{ Params: { routeId: string } }>('/api/routing/:routeId', async (request, reply) => {
    try {
      routingEngine.deleteRoute(request.params.routeId);
      return { success: true, message: `Route '${request.params.routeId}' deleted.` };
    } catch (err: any) {
      return reply.status(400).send({ error: err.message });
    }
  });

  // GET /api/routing/workpieces - List all active/routed workpieces
  app.get('/api/routing/workpieces', async () => {
    return routingEngine.getAllWorkpieces();
  });

  // GET /api/routing/workpieces/:workpieceId - Get single workpiece routing state
  app.get<{ Params: { workpieceId: string } }>(
    '/api/routing/workpieces/:workpieceId',
    async (request, reply) => {
      const wp = routingEngine.getWorkpieceById(request.params.workpieceId);
      if (!wp) {
        return reply.status(404).send({ error: `Workpiece '${request.params.workpieceId}' not found.` });
      }
      return wp;
    }
  );

  // POST /api/routing/workpieces/assign - Assign a workpiece to a route
  app.post<{ Body: { workpieceId: string; routeId: string } }>(
    '/api/routing/workpieces/assign',
    async (request, reply) => {
      try {
        const { workpieceId, routeId } = request.body;
        if (!workpieceId || !routeId) {
          return reply.status(400).send({ error: 'workpieceId and routeId are required.' });
        }
        const state = routingEngine.registerWorkpieceToRoute(workpieceId.trim(), routeId.trim());
        return reply.status(201).send(state);
      } catch (err: any) {
        return reply.status(400).send({ error: err.message });
      }
    }
  );

  // POST /api/routing/workpieces/:workpieceId/transfer - Operator manual transfer trigger or retry
  app.post<{ Params: { workpieceId: string } }>(
    '/api/routing/workpieces/:workpieceId/transfer',
    async (request, reply) => {
      try {
        const state = await routingEngine.manualTriggerTransfer(request.params.workpieceId);
        return { success: true, workpiece: state };
      } catch (err: any) {
        return reply.status(400).send({ error: err.message });
      }
    }
  );

  // POST /api/routing/workpieces/:workpieceId/clear-fault - Operator intervention to clear fault and resume auto-routing
  app.post<{ Params: { workpieceId: string } }>(
    '/api/routing/workpieces/:workpieceId/clear-fault',
    async (request, reply) => {
      try {
        const state = await routingEngine.clearFaultAndResume(request.params.workpieceId);
        return { success: true, workpiece: state };
      } catch (err: any) {
        return reply.status(400).send({ error: err.message });
      }
    }
  );

  // GET /api/routing/history - Complete transfer history log
  app.get('/api/routing/history', async () => {
    return routingEngine.getRoutingHistory();
  });
}
