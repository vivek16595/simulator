# Backend Architecture, Workflow & Low-Level Design (LLD)

Welding Shop-Floor Simulator - Server Engine

---

## 1. Overview & Technology Stack

| Layer | Technology | Purpose |
|---|---|---|
| **Runtime & Language** | Node.js (v18+) + TypeScript 5 | High-throughput asynchronous server |
| **HTTP Framework** | Fastify | Low-overhead REST API server (port 3001) |
| **WebSocket Engine** | `@fastify/websocket` + `ws` | Real-time event streaming (`/ws`) |
| **Part Routing Engine** | TypeScript State Machine | Autonomous inter-cell part transfer, quality gating & queue coordination |
| **Industrial Messaging** | WAMP (WebSocket Application Messaging Protocol) | Barcode scan ingestion over `/barcode` topic |
| **File I/O Engine** | Node `fs` & `path` | Panasonic controller byte-exact CSV writing |
| **Watcher & Dev** | `tsx` | TypeScript execution without pre-compilation step |

---

## 2. High-Level Backend Architecture

```mermaid
graph TD
    Client([React Frontend / Operator]) -->|REST API /api/*| FastifyServer[Fastify Server :3001]
    Client -->|WebSocket /ws| WsEndpoint[Fastify WebSocket Endpoint]
    BarcodeScanner([Physical / Simulated Barcode Gun]) -->|WAMP Publish| WampBroker[WAMP Router / Routerless Mock]

    subgraph FastifyServer [Fastify Server Core]
        Routes[Route Handlers: cells, queue, equipment, routing, csv, barcode, traceability]
    end

    Routes --> StateMgr[ShopFloorStateManager]
    Routes --> EquipMgr[EquipmentManager]
    Routes --> QueueEngine[ProductionQueueEngine]
    Routes --> SimEngine[WeldingSimulationEngine]
    Routes --> RoutingEngine[PartRoutingEngine]
    Routes --> CsvWriter[PanasonicCsvWriter]
    Routes --> WampService[WampClientService]

    WsEndpoint --> WsHandler[WebSocketHandler]
    WsHandler --> StateMgr
    WsHandler --> QueueEngine
    WsHandler --> RoutingEngine
    WsHandler --> EquipMgr

    QueueEngine -->|Orchestrates| SimEngine
    RoutingEngine -->|Inter-Cell Dispatch| SimEngine
    RoutingEngine -->|Hardware Lock Check| EquipMgr
    RoutingEngine -->|State & Workpiece Tracking| StateMgr

    SimEngine -->|100ms Telemetry Tick| WsHandler
    SimEngine -->|Weld Bead Done| CsvWriter
    SimEngine -->|Hardware Lock Check| EquipMgr
    SimEngine -->|State Updates| StateMgr

    QueueEngine -->|Cell Complete Event| RoutingEngine

    CsvWriter --> DiskStorage[(File System: data/csv-output/<ControllerSN>/)]
```

---

## 3. Core Backend Workflows (Simple Explanation)

### Workflow 1: Sequential Queue Execution Loop
```mermaid
sequenceDiagram
    autonumber
    participant Op as Frontend Client
    participant QE as ProductionQueueEngine
    participant EM as EquipmentManager
    participant SE as WeldingSimulationEngine
    participant CW as PanasonicCsvWriter
    participant WS as WebSocketHandler

    Op->>QE: POST /api/queue/start
    QE->>QE: Verify status == Idle or Paused
    QE->>QE: Pick Cell 1 from Queue
    
    QE->>EM: Validate & Lock Equipment (Robots & Fixtures)
    alt Any Equipment Locked by another Cell
        EM-->>QE: Lock Conflict Error
        QE->>WS: Broadcast QUEUE_UPDATED (status: Faulted/Blocked)
    else Hardware Available
        EM->>EM: Mark Availability = "InUse"
        QE->>SE: Start Cell Welding Simulation
        
        loop Every Bead in Program
            SE->>SE: Simulate Pre-Flow Gas (0.3s)
            SE->>SE: Arc Strike & 100ms Telemetry Loop
            SE->>WS: Broadcast SIMULATION_STEP (Current, Volt, Wire)
            SE->>SE: Weld Pass Complete
            SE->>CW: Write 100ms Waveform CSV & Append WELDEVLOG
        end

        SE-->>QE: Cell Simulation Complete
        QE->>EM: Release Hardware Locks (Availability = "Available")
        QE->>CW: Finalize Panasonic OPREVLOG
        QE->>WS: Broadcast CELL_UPDATED (Completed) & QUEUE_UPDATED

        opt More Cells in Queue
            QE->>QE: Automatically Advance to Cell 2
        end
    end
```

---

### Workflow 2: Hardware Reservation & Mutual Exclusion Locks
Kyunki shop floor par physical robots aur fixtures limited hote hain, do cells ek hi robot ko simultaneously use nahi kar sakte:
1. Jab cell start hota hai, `EquipmentManager.lockEquipment(cellId, [robotIds, fixtureIds])` call hota hai.
2. Agar koi hardware pehle se kisi running cell ke lock me hai, to execution instantly block ho jati hai aur safety event log hota hai.
3. Cell execution finish (ya stopped/faulted) hone par `EquipmentManager.releaseEquipment(cellId)` hardware availability ko `Available` set karta hai.

---

### Workflow 3: Panasonic Controller CSV Generation Handshake
Har cell run ke baad backend exact Panasonic byte format me files disk par save karta hai:
- Directory: `<backendDir>/data/csv-output/<ControllerSerialNumber>/` (overridable via `CSV_OUTPUT_DIR` environment variable)
- Files generated:
  1. **Daily WELDEVLOG (`YYYYMMDDWELDEVLOG00.csv`)**: Exact 109-column OEM append log containing per-weld timing, arc monitor parameters, wire consumption, and alarm codes.
  2. **Daily OPREVLOG (`YYYYMMDDOPREVLOG00.csv`)**: 98-column Panasonic OEM operational events log. Title line: `Panasonic Operation Event Log,2,Controller S/N,<controllerSN>`. Header row: `Year(log timing),Month(log timing),...,User ID` (98 columns). Data rows: six separate date/time integer columns (not zero-padded), Work S/N, Log event (`First time program start` / `Called program start` / `Called program normal termination` / `Program normal termination` / `Program forced termination`), Error, Program, load factors, collision torques, timers, and User ID.
  3. **Waveform Telemetry (`W<10-digit WorkSN>00000<YYYYMMDDHHMMSS>[_ms][_counter].csv`)**: Exact 8-line reference header with 100ms physical sampling telemetry time-series (13 columns per row).

#### Timestamp Convention:
- **OPREVLOG timestamps**: Six separate un-padded integer columns (Year, Month, Day, Hour, Minute, Second) matching the Panasonic `opTimestamp()` reference format.
- **Waveform Log start/end**: Zero-padded `YYYY,MM,DD,HH,MM,SS` in the `Log start,...,Log end,...` header line.
- **WELDEVLOG timestamps**: Six separate calendar integer columns (`Year(log timing),...`) in local time, ensuring rows near midnight align with the local date in the file name.
- **In API Metadata & WebSocket Payloads**: Standard ISO 8601 strings (`.toISOString()`) are preserved for API consistency (`createdAt`, `startedAt`, `completedAt`, `timestamp`, `scannedAt`).

---

### Workflow 4: Autonomous Multi-Cell Part Routing & Inter-Cell Transfer
Jab ek product (e.g. `BC-CHASSIS-2026-9042`) multi-stage production line se gujarta hai (Cell 1: Tack Weld -> Cell 2: Main Weld -> Cell 3: Final Weld):

```mermaid
sequenceDiagram
    autonumber
    participant Op as Barcode Gun / Operator
    participant RE as PartRoutingEngine
    participant C1 as Cell 1 (Stage 1)
    participant C2 as Cell 2 (Stage 2)
    participant EM as EquipmentManager
    participant WS as WebSocketHandler

    Op->>RE: POST /api/routing/workpieces/assign (WorkpieceId, RouteId)
    RE->>RE: Assign to Route & Set Status: "In_Cell" (Cell 1)
    RE->>C1: Trigger Stage 1 Welding Operation
    RE->>WS: Broadcast ROUTING_UPDATED & ROUTING_EVENT

    Note over C1: Cell 1 completes beads & generates CSV
    C1->>RE: handleCellProductionCompleted(Cell 1)

    RE->>RE: Quality Gate: Verify 100% complete, CSV exists, no alarms
    
    alt Next Destination Cell 2 is Available & Ready
        RE->>EM: Check Hardware Availability & Locks for Cell 2
        RE->>RE: Transfer Workpiece to Cell 2 (Status: "Transferring" -> "In_Cell")
        RE->>C2: Automatically Start Stage 2 Welding
        RE->>WS: Broadcast ROUTING_UPDATED
    else Cell 2 is Busy or Maintenance
        RE->>RE: Place Workpiece in Holding State: "Waiting_For_Destination"
        RE->>WS: Broadcast ROUTING_EVENT ("Workpiece waiting for Cell 2")
        Note over RE: Background Auto-Retry Watcher (every 2.5s)
        RE->>RE: Detect Cell 2 became Idle & Available
        RE->>C2: Initiate Transfer & Start Stage 2
    end

    Note over C2: Final stage completed
    C2->>RE: handleCellProductionCompleted(Cell 2)
    RE->>RE: Mark Workpiece: "Completed" & Log to Production Routing History
    RE->>WS: Broadcast ROUTING_UPDATED ("Route Completed")
```

#### Key Rules of Part Routing:
1. **Quality Interlock**: Ek cell se agle cell me tabhi part transfer hoga jab current cell ke saare beads complete honge, Panasonic CSV output disk par verify hogi, aur koi unresolved alarm nahi hoga.
2. **Buffer / Holding States**: Agar agla cell busy ho, to part drop nahi hota; wo `Waiting_For_Destination` buffer state me hold ho jata hai. Backend ka background watcher auto-retry karke cell free hote hi aage push karta hai.
3. **Collision Avoidance**: Agar destination cell me koi aur part process ho raha hai, transfer interlock activate ho jata hai aur system fault event log karta hai.
4. **Manual Recovery**: Operator dashboard se directly `POST /api/routing/workpieces/clear-fault` call karke faulted part ko recover kar sakta hai.

---

## 4. Low-Level System Design (LLD)

### A. Core Services & Class Architecture

#### 1. `ShopFloorStateManager` (`services/state-manager.ts`)
- In-memory authoritative store for:
  - `Map<string, Cell>`
  - `ProductionHistoryRecord[]`
  - `EventLog[]`
- Handles cell CRUD operations and event stream recording.

#### 2. `EquipmentManager` (`services/equipment-manager.ts`)
- Manages equipment inventory:
  - `Map<string, EquipmentRegistryItem>`
  - `activeLocks: Map<string, string>` (EquipmentID -> CellID)
- Methods:
  - `registerEquipment(item)`
  - `validateAndLockEquipment(cellId, robotIds, fixtureIds)`
  - `releaseEquipment(cellId)`
  - `getAllEquipment()`

#### 3. `WeldingSimulationEngine` (`services/simulation-engine.ts`)
- Industrial physics and motion simulation loop:
  - Timer tick: `100ms`
  - Gaussian noise on Arc Current (`targetCurrent ± 5A`) and Arc Voltage (`targetVoltage ± 0.8V`).
  - State machine per bead: `Pending -> PreFlow -> ArcStrike -> Welding -> CraterFill -> PostFlow -> Completed`.
  - Methods:
    - `startManualCellWeld(cellId)`
    - `stopCellWeld(cellId)`
    - `injectFault(cellId, fixtureId, reason)`

#### 4. `ProductionQueueEngine` (`services/queue-engine.ts`)
- Sequential dispatcher state machine:
  - States: `Idle -> Running -> Paused -> Completed / Faulted`
  - Methods:
    - `startQueue()`
    - `pauseQueue()`
    - `resumeQueue()`
    - `stopQueue()`
    - `reorderQueue(orderedQueueItemIds)`
    - `retryCell(cellId)`

#### 5. `PartRoutingEngine` (`services/routing-engine.ts`)
- Autonomous multi-stage line routing & workpiece lifecycle manager:
  - Internal Stores:
    - `routes: Map<string, ProductionRoute>`
    - `workpieces: Map<string, WorkpieceRoutingState>`
    - `transferHistory: RoutingTransferRecord[]`
    - `processedCompletions: Set<string>`
  - Autonomous Features:
    - `startAutoRetryWatcher()`: 2500ms background periodic poll that scans for holding workpieces (`Waiting_For_Destination`) and automatically resumes transfer when destination cells clear.
    - `handleBarcodeScanned(cellId, barcode)`: Correlates incoming WAMP/REST scans to predefined part routes.
    - `handleCellProductionCompleted(cell)`: Intercepts simulation completion, verifies CSVs on disk, checks alarms, and auto-dispatches to the next cell.
  - Methods:
    - `getAllRoutes()`: `ProductionRoute[]`
    - `getRouteById(routeId)`: `ProductionRoute | undefined`
    - `createRoute(data)`: `ProductionRoute`
    - `updateRoute(routeId, updates)`: `ProductionRoute`
    - `deleteRoute(routeId)`: `boolean`
    - `getAllWorkpieces()`: `WorkpieceRoutingState[]`
    - `getWorkpieceById(workpieceId)`: `WorkpieceRoutingState | undefined`
    - `registerWorkpieceToRoute(workpieceId, routeId)`: `WorkpieceRoutingState`
    - `transferWorkpiece(workpieceId)`: Manual transfer trigger
    - `clearWorkpieceFault(workpieceId)`: Alarm reset and route resume

#### 6. `PanasonicCsvWriter` (`services/csv-writer.ts`)
- Ensures byte-level file structure compatibility with industrial Panasonic robot controllers:
  - Prepares directories under `backend/data/csv-output/<controller serial>/` (override via `CSV_OUTPUT_DIR` environment variable). By default, each seed robot's controller serial equals its robot id (`R1`, `R2`, etc.).
  - **Daily WELDEVLOG (`YYYYMMDDWELDEVLOG00.csv`)**:
    - Row 1: `Panasonic Weld Event Log,2,Controller S/N,<controllerSN>,,,,,...`
    - Row 2: Exact 109-column OEM header (`Year(log timing),Month(log timing),Day(log timing),Hour(log timing),Minute(log timing),Second(log timing),Work S/N,...Special weld method`)
    - Data rows: Local calendar integer values, commanded and actual currents/voltages, wire feed odometer, arc monitor deviations, torch ON/OFF timestamps, and alarm codes.
  - **Daily OPREVLOG (`YYYYMMDDOPREVLOG00.csv`)** — 98-column Panasonic OEM format:
    - Row 1 (title): `Panasonic Operation Event Log,2,Controller S/N,<controllerSN>`
    - Row 2 (header): `Year(log timing),Month(log timing),Day(log timing),Hour(log timing),Minute(log timing),Second(log timing),Work S/N,Log event,Error,Error subcode,Program,Program comment,...,User ID` (98 columns)
    - Data rows: Six un-padded integer timestamp columns, then Work S/N (plain integer, starts at 2510), then `Log event` string (`First time program start`, `Called program start`, `Called program normal termination`, `Program normal termination`, `Program forced termination`), Error text (fault reason if applicable), Program name, 27-axis avg load factors, 27-axis peak load factors, 6 collision torques, 11 timer fields, GI registers, and `User ID=robot`. Only working robots (assigned and receiving at least one bead) get OPREVLOG rows.
  - **Exact 8-line Waveform Header (`W<10-digit WorkSN>00000<YYYYMMDDHHMMSS>[_ms][_counter].csv`)** matching the Panasonic reference controller format:
    ```csv
    Panasonic Weld Waveform,2,Controller S/N,R1
    Log start,2026,11,27,10,30,00,Log end,2026,11,27,10,30,02
    Sampling [ms],100
    None,,None,,None,,None,,None,
    Arc monitor number 1, ,Deviation items 1, ,Deviation limit 1, ,Monitor output 1, ,Arc monitor number 2, ,Deviation items 2, ,Deviation limit 2, ,Monitor output 2, ,Arc monitor time [s],3.0
    Work S/N,2510,Weld line ID,1,User ID,robot,Cooperative mode,N/A
    Weld char. No.,1,AC/DC,DC,Tip,STD,Material,Steel,Weld method,SP-MAG2(80:20),Pulse,Invalid,Start Control,STD,Wire diameter,1.0mm,Extension,15mm,Version,000,Special weld method,None
    Program,Position,Weld error,Command current [A],Command voltage [V],Weld speed [m/min],Current output [A],Voltage output [V],Short count,Instant arc-lack time [ms],Motor current [A],Wire speed [m/min],Pulse frequency [Hz]
    ```
    Followed by 13-column 100ms time-series sample rows from bead start to bead end time.
  - **Work S/N**: Plain integer per controller, starting at 2510, incrementing by 1 per completed part run, persisted across server restarts in `backend/data/csv-output/state/work-sn.json`. All beads of one robot's run share the same Work S/N. The traceability route matches both plain numbers and the older `W`-prefixed form.

---

### B. REST API Endpoints Specification

#### Cells & Execution Management
| Method | Endpoint | Description |
|---|---|---|
| **GET** | `/api/health` | System health check and uptime timestamp |
| **GET** | `/api/cells` | Fetch list of all configured cells |
| **GET** | `/api/cells/:cellId` | Fetch cell details by ID |
| **POST** | `/api/cells` | Create new cell (validates `id` and `name`; allows extra fields) |
| **PUT** | `/api/cells/:cellId` | Update cell configuration (refuses if cell is Queued/Running) |
| **DELETE** | `/api/cells/:cellId` | Delete cell (refuses 400 if active in queue; cleans up finished items) |
| **POST** | `/api/cells/:cellId/manual-start` | Synchronous pre-checks (409 if simulating/faulted/locked/queue running); optional `fixtureId` parameter |
| **POST** | `/api/cells/:cellId/stop` | Immediate operator stop (locks released, cell status Stopped) |
| **POST** | `/api/cells/:cellId/fault` | Injects fault with optional `fixtureId` and `reason` |
| **POST** | `/api/cells/:cellId/clear-fault` | Clears fault state, resets cell/equipment to Ready, broadcasts `FAULT_CLEARED` |
| **PUT** | `/api/cells/:cellId/sequence` | Update cell operation step sequence |
| **POST** | `/api/cells/:cellId/validate-sequence` | Validate cell operation sequence |

#### Production Queue & History
| Method | Endpoint | Description |
|---|---|---|
| **GET** | `/api/production/queues` | Current queue status, items array, `pauseRequested: boolean` |
| **POST** | `/api/production/queues/items` | Set complete queue item sequence (`items: Array<{ cellId, order }>`) |
| **POST** | `/api/production/queues/add-cell` | Append cell to execution queue (`cellId: string`) |
| **POST** | `/api/production/queues/reorder` | Reorder execution sequence (`orderedItemIds: string[]`) |
| **POST** | `/api/production/queues/start` | Start sequential queue execution |
| **POST** | `/api/production/queues/pause` | Pause queue at next cell boundary (`pauseRequested: true` during run) |
| **POST** | `/api/production/queues/resume` | Resume paused queue, clears `pauseRequested` |
| **POST** | `/api/production/queues/stop` | Stop queue execution and clear `pauseRequested` |
| **POST** | `/api/production/queues/retry` | Clear cell fault and retry execution in queue (`cellId: string`) |
| **GET** | `/api/production/history` | Historical execution records (`ProductionHistoryRecord[]`) |
| **GET** | `/api/events` | Audit event logs with level and timestamp |

#### Panasonic CSV File Outputs & Traceability
| Method | Endpoint | Description |
|---|---|---|
| **GET** | `/api/csv-output` | Query CSV metadata store (supports `cellId` and `controllerSN` filters; matches scanned disk files by robot controller serial numbers) |
| **GET** | `/api/csv-output/content?path=...` | Read CSV file content. Validates that `path` is within `config.csvOutputDir` via `realpath` and `path.relative`. Returns **403** for traversal attempts or non-CSV files; **404** if file does not exist |
| **POST** | `/api/csv-output/append-raw` | Append raw 109-column OEM WELDEVLOG record |
| **GET** | `/api/traceability/:workSN` | Retrieve all associated WELDEVLOG and WAVEFORM CSVs and `beadRecordsCount` |

#### Equipment & Barcode
| Method | Endpoint | Description |
|---|---|---|
| **GET** | `/api/equipment` | List equipment items & active hardware locks |
| **GET** | `/api/equipment/availability` | List available vs in-use robots and fixtures |
| **POST** | `/api/equipment` | Register equipment into factory pool (`id`, `type`, `name`) |
| **POST** | `/api/barcode/scan` | Ingest barcode scan (`{ cellId, barcode }`). Returns `{ id, cellId, barcode, scannedAt, publishedSuccessfully, reason?: 'WAMP disabled' \| 'WAMP publish not implemented' }` |
| **GET** | `/api/barcode/history` | Barcode scan log history |

#### Autonomous Part Routing
| Method | Endpoint | Description |
|---|---|---|
| **GET** | `/api/routing` | List defined multi-cell part routes |
| **GET** | `/api/routing/:routeId` | Fetch route by ID |
| **POST** | `/api/routing` | Create new route |
| **PUT** | `/api/routing/:routeId` | Update route |
| **DELETE** | `/api/routing/:routeId` | Delete route |
| **GET** | `/api/routing/workpieces` | List routed workpieces and transfer statuses |
| **GET** | `/api/routing/workpieces/:id` | Fetch specific workpiece routing state |
| **POST** | `/api/routing/workpieces/assign` | Assign workpiece barcode to route |
| **POST** | `/api/routing/workpieces/transfer` | Advance workpiece along route |
| **POST** | `/api/routing/workpieces/clear-fault` | Clear route interlock fault |
| **GET** | `/api/routing/history` | Part transfer audit history |

---

### C. System Infrastructure & Robustness Features

1. **Path Resolution & Overrides**:
   - Anchored to backend directory via `fileURLToPath(import.meta.url)`. Running from repository root or `backend/` always targets the identical `data/csv-output` and `data/storage` folders.
   - Optional environment variables `CSV_OUTPUT_DIR` and `STORAGE_DIR` override storage locations.
2. **Fastify Logger & Global Error Handler**:
   - Structured JSON logging enabled at `warn` (production) or `info` (development).
   - Global error handler intercepts unhandled exceptions and formats standard `{ error: message }` responses.
3. **Request Body Validation**:
   - Strict validation on required fields and datatypes on all POST/PUT routes returns HTTP 400 with descriptive error messages.
   - Extra unknown fields are allowed for forward-compatibility with client payloads.
4. **Queue Lifecycle & Pause Boundary**:
   - `pauseQueue()` transitions status to `Paused` at cell boundary; during active execution, status remains `Running` with `pauseRequested: true`.
   - `resumeQueue()` and `stopQueue()` clear `pauseRequested`.
5. **Path Traversal Security**:
   - `GET /api/csv-output/content` uses `path.relative` and `fs.realpath` containment verification. Sibling directories, symlinks targeting outside folders, and relative traversal sequences return HTTP 403; non-existent files return HTTP 404.

---

### C. WebSocket Streaming Events (`/ws`)

| Event Type | Direction | Payload Description |
|---|---|---|
| `SNAPSHOT` | Server -> Client | Full initial state hydration (cells, queue, equipment, routes) |
| `CELL_UPDATED` | Server -> Client | Single cell state mutation (status, progress, current bead) |
| `SIMULATION_STEP` | Server -> Client | 100ms real-time electrical telemetry (A, V, Wire, Temp) |
| `QUEUE_UPDATED` | Server -> Client | Queue state transition, item progress, or sequence shift |
| `ROUTING_UPDATED` | Server -> Client | Full routing update (active routes, workpieces, history) |
| `ROUTING_EVENT` | Server -> Client | Discrete routing audit events (`WORKPIECE_TRANSFERRED`, `ROUTING_BLOCKED`, etc.) |
| `FAULT_INJECTED` | Server -> Client | E-STOP, interlock trip, or hardware conflict alert |
| `EQUIPMENT_UPDATED`| Server -> Client | Hardware pool lock/availability status changes |

---

### D. Directory Structure

```text
backend/
├── package.json                 # Dependencies (Fastify, ws, tsx, vitest)
├── tsconfig.json                # TypeScript ESNext config
├── data/                        # Persistent output storage
│   ├── csv-output/              # Controller folders: <SN>/
│   └── storage/                 # State persistence backups
├── src/
│   ├── server.ts                # Fastify app initialization, route wiring & listen
│   ├── config/
│   │   └── index.ts             # Port 3001, storage paths, WAMP config
│   ├── models/
│   │   └── types.ts             # Domain models (Cell, Robot, Fixture, Queue, Routing)
│   ├── services/
│   │   ├── state-manager.ts     # In-memory cell, history & event state
│   │   ├── equipment-manager.ts # Hardware registry & reservation locks
│   │   ├── simulation-engine.ts # 100ms physics & telemetry simulation engine
│   │   ├── queue-engine.ts      # Multi-cell sequential executor
│   │   ├── routing-engine.ts    # Autonomous multi-stage routing engine & holding watcher
│   │   ├── csv-writer.ts        # Panasonic byte-accurate CSV generator
│   │   └── wamp-client.ts       # Industrial WAMP pub/sub handler
│   ├── websocket/
│   │   └── ws-handler.ts        # WebSocket connection & event broadcast hub
│   ├── routes/
│   │   ├── cells.ts             # /api/cells (CRUD & manual start/stop)
│   │   ├── queue.ts             # /api/queue (start, pause, reorder, retry)
│   │   ├── routing.ts           # /api/routing (routes, workpieces, transfers)
│   │   ├── equipment.ts         # /api/equipment (register, locks)
│   │   ├── csv.ts               # /api/csv (metadata list, file preview)
│   │   ├── barcode.ts           # /api/barcode (scan publication)
│   │   └── traceability.ts      # /api/traceability (workpiece lookup)
│   └── tests/
│       └── simulator.test.ts    # Vitest simulation test suite (15 unit tests)
```
