# Welding Shop-Floor Simulator

Industrial Automation, Multi-Cell Management & Sequential Production Execution Engine.

---

## 📚 System Documentation

The complete architecture, operational workflows, and Low-Level Design (LLD) are documented in:

1. **[Frontend Architecture, Workflow & LLD](./FRONTEND_ARCHITECTURE_AND_LLD.md)**:
   - React 18 & TypeScript component tree
   - ShopFloorContext state store & WebSocket event dispatcher
   - 60 FPS HTML5 Canvas kinematic welding visualizer
   - User workflows (Cell creation Option A/B, queue reordering, barcode terminal)
   - Universal industrial CSS design tokens and responsive breakpoints

2. **[Backend Architecture, Workflow & LLD](./BACKEND_ARCHITECTURE_AND_LLD.md)**:
   - Fastify REST server & WebSocket broadcasting engine
   - ProductionQueueEngine sequential execution state machine with `pauseRequested` support
   - EquipmentManager hardware reservation locks & availability pool
   - WeldingSimulationEngine (100ms telemetry tick with realistic electrical noise)
   - Panasonic controller CSV writer (OEM 109-column WELDEVLOG; 98-column OPREVLOG; 8-line reference header Waveform files with 13-column 100ms sample rows)
   - Work S/N: plain integer per controller (starts at 2510, increments per completed part), persisted in `csv-output/state/work-sn.json`
   - Only working robots (assigned to a step and receiving ≥1 bead) get OPREVLOG, WELDEVLOG, and Waveform files
   - ISO-8601 strings in API metadata; OPREVLOG uses six un-padded integer timestamp columns; Waveform uses zero-padded `Log start` columns
   - WAMP client service with scan status reasons (`/barcode` topic publishing)
   - Multi-layer request validation, backend-anchored config (`CSV_OUTPUT_DIR` / `STORAGE_DIR`), and directory containment security

---

## 🚀 How to Run the Project

### 1. Start Backend Server
```powershell
cd backend
npm run dev
```
- REST API: `http://localhost:3001`
- WebSocket Server: `ws://localhost:3001/ws`

### 2. Start Frontend Dev Client
```powershell
cd frontend
npm run dev
```
- Web Application: **[http://localhost:5173](http://localhost:5173)**

---

## 🔌 Core API Routes Summary

### Cells & Simulation
- `GET /api/cells` - List all configured cells
- `GET /api/cells/:cellId` - Get cell details
- `POST /api/cells` - Create cell (validates `id` and `name`)
- `PUT /api/cells/:cellId` - Update cell configuration (blocked while cell is Queued or Running)
- `DELETE /api/cells/:cellId` - Delete cell (blocked if active in queue)
- `POST /api/cells/:cellId/manual-start` - Start cell weld with pre-checks and optional `fixtureId`
- `POST /api/cells/:cellId/stop` - Emergency stop active cell
- `POST /api/cells/:cellId/fault` - Inject fault (`fixtureId`, `reason`)
- `POST /api/cells/:cellId/clear-fault` - Clear cell fault and restore equipment to Ready
- `PUT /api/cells/:cellId/sequence` - Update cell operation step sequence
- `POST /api/cells/:cellId/validate-sequence` - Validate cell operation step sequence

### Production Queues & History
- `GET /api/production/queues` - Queue state and items (`pauseRequested: boolean`)
- `POST /api/production/queues/items` - Set queue items array
- `POST /api/production/queues/add-cell` - Append cell to execution queue (`cellId`)
- `POST /api/production/queues/reorder` - Reorder execution sequence (`orderedItemIds`)
- `POST /api/production/queues/start` - Start sequential queue execution
- `POST /api/production/queues/pause` - Request pause at cell boundary (`pauseRequested: true`)
- `POST /api/production/queues/resume` - Resume paused queue
- `POST /api/production/queues/stop` - Abort queue execution
- `POST /api/production/queues/retry` - Retry faulted cell in queue (`cellId`)
- `GET /api/production/history` - Historical production records (`ProductionHistoryRecord[]`)
- `GET /api/events` - Audit event logs

### Panasonic CSV Outputs & Traceability
- Output folder: `backend/data/csv-output/<controller serial>/` (by default the controller serial equals the robot id, e.g. `R1`, `R2`)
- `GET /api/csv-output` - Query generated CSV metadata (filters by `cellId`, `controllerSN`)
- `GET /api/csv-output/content?path=...` - Read CSV file (enforces strict directory containment; 403 on traversal/non-CSV, 404 on missing)
- `POST /api/csv-output/append-raw` - Append raw 109-column OEM WELDEVLOG record
- `GET /api/traceability/:workSN` - Workpiece traceability lookup across WELDEVLOG and Waveform files

### Equipment & Barcode Scanning
- `GET /api/equipment` - List registered equipment and active locks
- `GET /api/equipment/availability` - Available vs InUse counts
- `POST /api/equipment` - Register equipment (`id`, `type`, `name`)
- `POST /api/barcode/scan` - Publish barcode scan (returns `publishedSuccessfully` and `reason`)
- `GET /api/barcode/history` - Scan audit history
