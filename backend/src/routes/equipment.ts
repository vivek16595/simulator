import { FastifyInstance } from 'fastify';
import { EquipmentManager } from '../services/equipment-manager.js';
import { EquipmentRegistryItem } from '../models/types.js';

export async function equipmentRoutes(
  app: FastifyInstance,
  options: {
    equipmentManager: EquipmentManager;
  }
) {
  const { equipmentManager } = options;

  app.get('/api/equipment', async (request, reply) => {
    return equipmentManager.getAllEquipment();
  });

  app.get('/api/equipment/availability', async (request, reply) => {
    const all = equipmentManager.getAllEquipment();
    return {
      availableRobots: all.filter(e => e.type === 'robot' && e.availability === 'Available'),
      availableFixtures: all.filter(e => e.type === 'fixture' && e.availability === 'Available'),
      inUseRobots: all.filter(e => e.type === 'robot' && e.availability === 'InUse'),
      inUseFixtures: all.filter(e => e.type === 'fixture' && e.availability === 'InUse'),
      totalCount: all.length
    };
  });

  app.post<{ Body: EquipmentRegistryItem }>('/api/equipment', async (request, reply) => {
    try {
      const body = request.body as any;
      if (!body.id || typeof body.id !== 'string') {
        return reply.status(400).send({ error: 'Equipment id (string) is required.' });
      }
      if (!body.type || (body.type !== 'robot' && body.type !== 'fixture')) {
        return reply.status(400).send({ error: "Equipment type must be 'robot' or 'fixture'." });
      }
      if (!body.name || typeof body.name !== 'string') {
        return reply.status(400).send({ error: 'Equipment name (string) is required.' });
      }
      const created = equipmentManager.registerEquipment(request.body);
      return reply.status(201).send(created);
    } catch (err: any) {
      const status = err?.statusCode === 409 ? 409 : 400;
      return reply.status(status).send({ error: err.message });
    }
  });
}
