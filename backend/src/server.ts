import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyWebsocket from '@fastify/websocket';
import { config } from './config/index.js';
import { ShopFloorStateManager } from './services/state-manager.js';
import { EquipmentManager } from './services/equipment-manager.js';
import { PanasonicCsvWriter } from './services/csv-writer.js';
import { WampClientService } from './services/wamp-client.js';
import { WeldingSimulationEngine } from './services/simulation-engine.js';
import { ProductionQueueEngine } from './services/queue-engine.js';
import { WebSocketHandler } from './websocket/ws-handler.js';
import { cellRoutes } from './routes/cells.js';
import { equipmentRoutes } from './routes/equipment.js';
import { queueRoutes } from './routes/queue.js';
import { csvRoutes } from './routes/csv.js';
import { barcodeRoutes } from './routes/barcode.js';
import { traceabilityRoutes } from './routes/traceability.js';

import { PartRoutingEngine } from './services/routing-engine.js';
import { routingRoutes } from './routes/routing.js';

export async function buildApp() {
  const isProd = process.env.NODE_ENV === 'production';
  const app = Fastify({
    logger: {
      level: isProd ? 'warn' : 'info'
    }
  });

  // Global error handler
  app.setErrorHandler((error, request, reply) => {
    const statusCode = error.statusCode && error.statusCode >= 400 && error.statusCode < 600
      ? error.statusCode
      : 500;
    app.log.error(error);
    reply.status(statusCode).send({ error: error.message || 'Internal Server Error' });
  });

  await app.register(cors, {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS']
  });

  await app.register(fastifyWebsocket);

  // Initialize Core Services
  const stateManager = new ShopFloorStateManager();
  const equipmentManager = new EquipmentManager();
  const csvWriter = new PanasonicCsvWriter(undefined, stateManager);
  const wampClient = new WampClientService();
  const simulationEngine = new WeldingSimulationEngine(stateManager, equipmentManager, csvWriter);
  const queueEngine = new ProductionQueueEngine(stateManager, simulationEngine, csvWriter);
  const routingEngine = new PartRoutingEngine(stateManager, equipmentManager, simulationEngine, csvWriter);
  const wsHandler = new WebSocketHandler(stateManager, queueEngine, equipmentManager, csvWriter);
  wsHandler.setRoutingEngine(routingEngine);

  // Wire queue callbacks to live WebSocket broadcaster and routing engine
  queueEngine.setCallbacks({
    onQueueUpdated: (q) => wsHandler.broadcast('QUEUE_UPDATED', q),
    onCellStep: (step) => wsHandler.broadcast('SIMULATION_STEP', step),
    onBeadComplete: (bead, fixture, robot, cellId) =>
      wsHandler.broadcast('ROBOT_UPDATED', { cellId, robot }),
    onFixtureComplete: (fixture, cellId) =>
      wsHandler.broadcast('FIXTURE_UPDATED', { cellId, fixture }),
    onCellComplete: (completedCell) => {
      wsHandler.broadcast('CELL_UPDATED', completedCell);
      routingEngine.handleCellProductionCompleted(completedCell).catch(() => { });
    },
    onCellFault: (cellId, error) => {
      wsHandler.broadcast('FAULT_INJECTED', { cellId, error });
      const cell = stateManager.getCellById(cellId);
      if (cell) {
        wsHandler.broadcast('CELL_UPDATED', cell);
      }
    },
    onCellStart: (cell) => wsHandler.broadcast('CELL_UPDATED', cell),
    onCellStop: (cell) => wsHandler.broadcast('CELL_UPDATED', cell)
  });

  // Wire routing callbacks to live WebSocket broadcaster
  routingEngine.setCallbacks({
    onRoutingUpdated: (data) => wsHandler.broadcast('ROUTING_UPDATED', data),
    onRoutingEvent: (evt) => {
      wsHandler.broadcast('ROUTING_EVENT', evt);
      stateManager.logEvent(
        evt.type.includes('FAULT') || evt.type.includes('BLOCKED') ? 'error' : 'info',
        `[Routing] ${evt.message}`,
        evt.cellId
      );
    }
  });

  // WebSocket Endpoint
  app.get('/ws', { websocket: true }, (connection: any) => {
    const socket = connection.socket || connection;
    wsHandler.handleConnection(socket);
  });

  // Healthcheck
  app.get('/api/health', async () => {
    return { status: 'healthy', timestamp: new Date().toISOString() };
  });

  stateManager.setQueueValidator(
    (cellId) => {
      if (queueEngine.hasActiveQueueItem(cellId)) {
        return {
          canDelete: false,
          reason: `Cannot delete cell '${cellId}' because it has active items in the production queue.`
        };
      }
      return { canDelete: true };
    },
    (cellId) => {
      queueEngine.removeItemsForCell(cellId);
    }
  );

  // Register REST Routes
  await app.register(cellRoutes, { stateManager, simulationEngine, wsHandler, routingEngine, equipmentManager, queueEngine });
  await app.register(equipmentRoutes, { equipmentManager });
  await app.register(queueRoutes, { queueEngine, wsHandler });
  await app.register(routingRoutes, { routingEngine, wsHandler });
  await app.register(csvRoutes, { csvWriter, stateManager });
  await app.register(barcodeRoutes, { wampClient, wsHandler, routingEngine });
  await app.register(traceabilityRoutes, { stateManager, csvWriter });

  return {
    app,
    stateManager,
    equipmentManager,
    csvWriter,
    wampClient,
    simulationEngine,
    queueEngine,
    routingEngine,
    wsHandler
  };
}

// Start Server when invoked directly
async function startServer() {
  const { app } = await buildApp();
  try {
    await app.listen({ port: config.port, host: config.host });
    console.log(`[Welding Simulator Backend] Running at http://${config.host}:${config.port}`);
    console.log(`[WebSocket Server] Listening at ws://${config.host}:${config.port}/ws`);
    const wampReason = config.wamp.disabled
      ? (process.env.WAMP_DISABLED === 'true' ? 'WAMP_DISABLED environment variable is set to true' : 'WAMP_URL is not configured')
      : `connected to ${config.wamp.url} (realm: ${config.wamp.realm})`;
    console.log(`[WAMP] ${config.wamp.disabled ? 'Disabled' : 'Enabled'}: ${wampReason}`);
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

if (process.argv[1]?.includes('server.ts') || process.argv[1]?.includes('server.js')) {
  startServer();
}
