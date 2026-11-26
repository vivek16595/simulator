import fs from 'fs';
import { FastifyInstance } from 'fastify';
import { ShopFloorStateManager } from '../services/state-manager.js';
import { PanasonicCsvWriter } from '../services/csv-writer.js';

export async function traceabilityRoutes(
  app: FastifyInstance,
  options: {
    stateManager: ShopFloorStateManager;
    csvWriter: PanasonicCsvWriter;
  }
) {
  const { stateManager, csvWriter } = options;

  app.get('/api/production/history', async () => {
    return stateManager.getHistory();
  });

  app.get('/api/events', async () => {
    return stateManager.getEvents();
  });

  app.get<{ Params: { workSN: string } }>('/api/traceability/:workSN', async (request, reply) => {
    const { workSN } = request.params;
    const allFiles = csvWriter.getAllMetadata();
    const normalize = (val: string) => val.replace(/\D/g, '').padStart(10, '0');
    const normalizedQuery = normalize(workSN);

    const relatedFiles = allFiles.filter(f => {
      // For WAVEFORM: match single workSN field or filename (10-digit serial at chars 2..11)
      if (f.fileType === 'WAVEFORM') {
        if (f.workSN && normalize(f.workSN) === normalizedQuery) return true;
        if (f.workSN === workSN) return true;
        const wfMatch = f.fileName?.match(/^W(\d{10})(?:00000)?\d{14}/);
        if (wfMatch && wfMatch[1] === normalizedQuery) return true;
        return false;
      }
      // For WELDEVLOG / OPREVLOG: match against accumulated workSNs array or workSN field
      const sns = f.workSNs ?? (f.workSN ? [f.workSN] : []);
      return sns.some(s => normalize(s) === normalizedQuery || s === workSN);
    });

    if (relatedFiles.length === 0) {
      return reply.status(404).send({ error: `No records found for workSN '${workSN}'` });
    }

    // beadRecordsCount = number of WELDEVLOG rows for that workSN
    let beadRecordsCount = 0;
    const weldevlogFiles = relatedFiles.filter(f => f.fileType === 'WELDEVLOG');
    for (const file of weldevlogFiles) {
      try {
        if (fs.existsSync(file.path)) {
          const content = await fs.promises.readFile(file.path, 'utf-8');
          const lines = content.split(/\r?\n/).filter(line => line.trim().length > 0);
          for (let i = 2; i < lines.length; i++) {
            const cols = lines[i].split(',');
            const rowWorkSN = cols[6]?.trim();
            if (rowWorkSN && (rowWorkSN === workSN || normalize(rowWorkSN) === normalizedQuery)) {
              beadRecordsCount++;
            }
          }
        }
      } catch {
        // ignore
      }
    }

    // Fallback if no WELDEVLOG file on disk or count is 0 but waveforms exist
    if (beadRecordsCount === 0) {
      const waveformCount = relatedFiles.filter(f => f.fileType === 'WAVEFORM').length;
      if (waveformCount > 0) {
        beadRecordsCount = waveformCount;
      }
    }

    return {
      workSN,
      associatedCsvFiles: relatedFiles,
      beadRecordsCount
    };
  });
}
