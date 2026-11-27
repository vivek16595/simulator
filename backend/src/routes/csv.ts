import { FastifyInstance } from 'fastify';
import fs from 'fs';
import path from 'path';
import { PanasonicCsvWriter, PathTraversalError } from '../services/csv-writer.js';
import { ShopFloorStateManager } from '../services/state-manager.js';

export async function csvRoutes(
  app: FastifyInstance,
  options: {
    csvWriter: PanasonicCsvWriter;
    stateManager?: ShopFloorStateManager;
  }
) {
  const { csvWriter, stateManager } = options;

  app.get<{ Querystring: { cellId?: string; controllerSN?: string } }>(
    '/api/csv-output',
    async (request) => {
      const { cellId, controllerSN } = request.query;
      let files = csvWriter.getAllMetadata();
      if (cellId) {
        const cell = stateManager?.getCellById(cellId);
        files = csvWriter.getMetadataByCell(cellId, cell);
      }
      if (controllerSN) {
        files = files.filter(f => f.controllerSN === controllerSN);
      }
      return files;
    }
  );

  app.get<{ Querystring: { path: string } }>('/api/csv-output/content', async (request, reply) => {
    try {
      const rawPath = request.query.path;
      if (!rawPath || typeof rawPath !== 'string') {
        return reply.status(403).send({ error: 'Forbidden: path parameter is required' });
      }

      // Allow only .csv files
      if (!rawPath.toLowerCase().endsWith('.csv')) {
        return reply.status(403).send({ error: 'Forbidden: only .csv files are allowed' });
      }

      // Exactly ONE allowed base folder (from csvWriter.getOutputBaseDir(), which defaults to config.csvOutputDir)
      const allowedBaseDir = csvWriter.getOutputBaseDir();
      if (!fs.existsSync(allowedBaseDir)) {
        fs.mkdirSync(allowedBaseDir, { recursive: true });
      }
      const realBaseDir = await fs.promises.realpath(allowedBaseDir);

      const isInsideAllowedDir = (parent: string, child: string): boolean => {
        const p = process.platform === 'win32' ? parent.toLowerCase() : parent;
        const c = process.platform === 'win32' ? child.toLowerCase() : child;
        const rel = path.relative(p, c);
        return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
      };

      const resolved = path.resolve(rawPath);

      // Path containment check before accessing disk
      if (!isInsideAllowedDir(realBaseDir, resolved)) {
        return reply.status(403).send({ error: 'Forbidden: path is outside allowed directory' });
      }

      // Resolve realpath (resolves symlinks)
      let realTarget: string;
      try {
        realTarget = await fs.promises.realpath(resolved);
      } catch (err: any) {
        if (err.code === 'ENOENT') {
          return reply.status(404).send({ error: `File not found: ${rawPath}` });
        }
        return reply.status(404).send({ error: err.message });
      }

      // Verify that after resolving symlinks, the real target is still inside allowed base directory
      if (!isInsideAllowedDir(realBaseDir, realTarget)) {
        return reply.status(403).send({ error: 'Forbidden: path is outside allowed directory' });
      }

      const content = await csvWriter.getFileContent(realTarget);
      return { content };
    } catch (err: any) {
      return reply.status(404).send({ error: err.message });
    }
  });

  app.post<{
    Body: {
      controllerSN: string;
      cellId?: string;
      workSN?: string;
      row: string;
      [key: string]: any;
    }
  }>('/api/csv-output/append-raw', async (request, reply) => {
    try {
      const body = request.body;
      if (!body || typeof body !== 'object') {
        return reply.status(400).send({ error: 'Invalid body: request body is required' });
      }

      const { controllerSN, cellId, workSN, row } = body;

      // 1. controllerSN: required string matching /^[A-Za-z0-9_-]{1,40}$/
      if (typeof controllerSN !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(controllerSN)) {
        return reply.status(400).send({
          error: 'Invalid controllerSN: must be 1 to 40 alphanumeric characters, underscores, or hyphens'
        });
      }

      // 2. cellId: optional; any string up to 60 characters with no control characters
      if (cellId !== undefined && cellId !== null) {
        if (typeof cellId !== 'string' || cellId.length > 60 || /[\x00-\x1F\x7F]/.test(cellId)) {
          return reply.status(400).send({
            error: 'Invalid cellId: must be a string up to 60 characters without control characters'
          });
        }
      }

      // 3. workSN: optional; digits only, max 12 characters
      if (workSN !== undefined && workSN !== null) {
        if (typeof workSN !== 'string' || !/^\d{1,12}$/.test(workSN)) {
          return reply.status(400).send({
            error: 'Invalid workSN: must contain digits only with a maximum of 12 characters'
          });
        }
      }

      // 4. row: required non-empty string, max 4000 characters, with no "\r" or "\n" inside it
      if (typeof row !== 'string' || row.length === 0 || row.length > 4000 || /[\r\n]/.test(row)) {
        return reply.status(400).send({
          error: 'Invalid row: must be a non-empty string up to 4000 characters without newline characters'
        });
      }

      const filePath = await csvWriter.appendRawWeldevlogRow(
        controllerSN,
        cellId ?? 'CELL-01',
        workSN ?? '2510',
        row
      );
      return { ok: true, filePath };
    } catch (err: any) {
      if (
        err instanceof PathTraversalError ||
        err?.name === 'PathTraversalError' ||
        err?.message?.includes('path traversal') ||
        err?.message?.includes('Path traversal')
      ) {
        return reply.status(400).send({ error: 'Invalid controllerSN: path traversal detected' });
      }
      app.log.error(err);
      return reply.status(500).send({ error: 'Failed to write CSV row' });
    }
  });

  app.post<{
    Body: {
      controllerSN: string;
      fileName: string;
      content: string;
      cellId?: string;
      [key: string]: any;
    }
  }>('/api/csv-output/save-file', async (request, reply) => {
    try {
      const body = request.body;
      if (!body || typeof body !== 'object') {
        return reply.status(400).send({ error: 'Invalid body: request body is required' });
      }

      const { controllerSN, fileName, content, cellId } = body;

      if (typeof controllerSN !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(controllerSN)) {
        return reply.status(400).send({
          error: 'Invalid controllerSN: must be 1 to 40 alphanumeric characters, underscores, or hyphens'
        });
      }

      if (
        typeof fileName !== 'string' ||
        !/^(\d{8}OPREVLOG00\.csv|W\d{10}00000\d{14}\.csv)$/.test(fileName)
      ) {
        return reply.status(400).send({
          error: 'Invalid fileName: must match YYYYMMDDOPREVLOG00.csv or W<10-digit>00000<14-digit>.csv'
        });
      }

      if (cellId !== undefined && cellId !== null) {
        if (typeof cellId !== 'string' || cellId.length > 60 || /[\x00-\x1F\x7F]/.test(cellId)) {
          return reply.status(400).send({
            error: 'Invalid cellId: must be a string up to 60 characters without control characters'
          });
        }
      }

      if (typeof content !== 'string' || content.length === 0 || content.length > 2_000_000) {
        return reply.status(400).send({
          error: 'Invalid content: must be a non-empty string'
        });
      }

      const filePath = await csvWriter.saveRawCsvFile(
        controllerSN,
        fileName,
        content,
        cellId ?? 'CELL-01'
      );
      return { ok: true, filePath };
    } catch (err: any) {
      if (
        err instanceof PathTraversalError ||
        err?.name === 'PathTraversalError' ||
        err?.message?.includes('path traversal') ||
        err?.message?.includes('Path traversal')
      ) {
        return reply.status(400).send({ error: 'Invalid path: path traversal detected' });
      }
      app.log.error(err);
      return reply.status(500).send({ error: 'Failed to save CSV file' });
    }
  });

  app.post<{ Params: { controllerSN: string } }>(
    '/api/work-sn/:controllerSN/next',
    async (request, reply) => {
      const { controllerSN } = request.params;
      if (typeof controllerSN !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(controllerSN)) {
        return reply.status(400).send({
          error: 'Invalid controllerSN: must be 1 to 40 alphanumeric characters, underscores, or hyphens'
        });
      }
      const workSN = csvWriter.allocateNextWorkSN(controllerSN);
      return { ok: true, controllerSN, workSN };
    }
  );
}
