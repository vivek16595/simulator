# Frontend Architecture, Workflow & Low-Level Design (LLD)

Welding Shop-Floor Simulator - Client Web Application

---

## 1. Overview & Technology Stack

| Layer | Technology | Purpose |
|---|---|---|
| **Core Framework** | React 18 + TypeScript | Component-driven UI with strict type safety |
| **Build & Dev Tool** | Vite 5 | Sub-second HMR, proxy management, and tree-shaken bundler |
| **Design System** | Modern SaaS CSS Architecture | Modern SaaS styling (`.app-shell`, `.sidebar-nav`, `.app-content-area`) |
| **CAD & Layout Engine** | SVG / HTML5 Canvas 2D | Visual plant floor designer with component drag, rotation, and line routing |
| **Motion Simulation** | HTML5 Canvas 2D API | 60 FPS articulated robot kinematics, torch arcs & particle sparks |
| **Icons** | Lucide React | Clean industrial & automation iconography |
| **Real-Time Data** | Native Browser WebSockets | Sub-100ms bidirectional telemetry streaming (`/ws`) |
| **HTTP Transport** | Fetch API (`services/api.ts`) | REST CRUD operations for cells, queue, equipment, and part routing |

---

## 2. High-Level Frontend Architecture

```mermaid
graph TD
    User([Shop Floor Operator]) --> Shell[App Shell: Sidebar Nav + Content Area]
    
    subgraph UI_Layer [Presentation Layer]
        Navbar[Navbar: Left Sidebar Navigation, Clock, WS Beacon]
        FactoryDesigner[Factory Designer: Plant CAD Layout & CSV Gen]
        ShopFloorCreator[Shop-Floor Creator: Drag-and-Drop Cell Studio]
        Dashboard[Dashboard: KPI Stats, Live Pipeline Visualizer, Cell Grid]
        CellMgmt[Cell Management: Create Wizard, Filter, Details Modal]
        PartRouting[Part Routing: Multi-Stage Route Builder & Part Tracker]
        ProdQueue[Production Queue: Sequence Controls, Priority Shift]
        Equipment[Equipment Registry: Hardware Locks & Availability]
        Traceability[Part Traceability: WAMP Barcode Terminal]
        History[Production History: Completed Runs Ledger]
        Faults[Faults & Events: Interlock Tester & Alarm Log]
        CsvViewer[CSV Outputs: Panasonic Waveform/Log Viewer]
    end

    Shell --> Navbar
    Shell --> FactoryDesigner
    Shell --> ShopFloorCreator
    Shell --> Dashboard
    Shell --> CellMgmt
    Shell --> PartRouting
    Shell --> ProdQueue
    Shell --> Equipment
    Shell --> Traceability
    Shell --> History
    Shell --> Faults
    Shell --> CsvViewer

    subgraph State_Layer [State & Transport Layer]
        Context[ShopFloorContext: Central Reactive Store]
        ApiClient[services/api.ts: REST API Client]
        WsClient[WebSocket Engine: Auto-reconnect & Event Hub]
    end

    Dashboard --> Context
    CellMgmt --> Context
    PartRouting --> Context
    ProdQueue --> Context
    Equipment --> Context
    Traceability --> Context
    History --> Context
    Faults --> Context
    CsvViewer --> Context
    FactoryDesigner --> Context
    ShopFloorCreator --> Context

    Context --> ApiClient
    Context --> WsClient

    ApiClient --> BackendREST[(Fastify Backend :3001/api)]
    WsClient --> BackendWS[(WebSocket Server :3001/ws)]
```

---

## 3. Core Frontend Workflows (Simple Explanation)

### Workflow 1: Initial Page Load & Auto-Sync
1. Jab operator browser me `http://localhost:5173` open karta hai, `ShopFloorProvider` mount hota hai.
2. `ShopFloorContext` turant do parallel operations trigger karta hai:
   - **REST Initial Fetch (`refreshAll`)**: Cells, Queue, Routes, Routed Workpieces, Equipment, Events, aur CSV metadata load karta hai.
   - **WebSocket Connection (`ws://localhost:3001/ws`)**: Agar dev mode hai to direct backend port 3001 se connect hota hai.
3. Jab WebSocket connect hota hai, Navbar me red `OFFLINE` badge green `LIVE` beacon me convert ho jata hai.
4. Backend instantly `SNAPSHOT` message bhejta hai jo context state ko hydrate karta hai.

---

### Workflow 2: Factory Designer CAD Studio & Simulation
1. Operator sidebar se **Factory Designer** tab open karta hai:
   - Floor layout canvas render hota hai jisme cells (`C1`, `C2`, `C3`), stations (`Load`, `Unload`), robots, aur fixtures placed hote hain.
2. Operator naye components (Robots, Rotary Positioners, Clamps) palette se canvas me drag kar sakta hai, unki position aur rotation adjust kar sakta hai.
3. **Start Process Route** click karne par line simulation start hoti hai:
   - Part step-by-step advance karta hai: `LD-01 -> C1 -> C2 -> C3 -> UL-01`.
   - Real-time sparks, cycle time counter, aur telemetry graphs animate hote hain.
4. Finished part hone par **Generated CSV Reports** generate hoti hain jisme byte-exact Panasonic Waveform data download ya preview kiya ja sakta hai.
5. Top bar me mode switcher se operator seamlessly **Cell Recipe Studio** (`ShopFloorCreator`) me switch karke cell-level recipes customize kar sakta hai.

---

### Workflow 3: Multi-Stage Part Routing & Tracking
1. Operator **Routing** tab me jaata hai.
2. **Define New Route** modal ya inline builder se multi-cell workflow define karta hai:
   - Step 1: Cell 1 (Tack Joint)
   - Step 2: Cell 2 (Main Weld)
   - Step 3: Cell 3 (Final Cosmetic Weld)
3. **Dispatch Part** button click karne se naya workpiece serial number generate hota hai aur backend ko assign request jaati hai.
4. **Live Routed Workpieces** table me part ki live stage, progress percentage, aur transfer status dikhti hai:
   - Agar destination cell busy ho, part `Waiting_For_Destination` buffer state me show hota hai.
   - Backend auto-retry se destination free hote hi automatically advance ho jata hai.
   - Fault hone par operator "Clear & Resume" click kar sakta hai.

---

### Workflow 4: Cell Creation (Option A vs Option B)
```mermaid
sequenceDiagram
    autonumber
    actor Operator
    participant UI as CreateCellModal
    participant Context as ShopFloorContext
    participant API as api.createCell()
    participant Backend as Fastify REST

    Operator->>UI: Click "+ Create Cell"
    UI->>Operator: Present Choice: Option A (New) or Option B (Reuse)
    
    alt Option A (New Dedicated Hardware)
        Operator->>UI: Enters Cell Name, Robot Name, Serial Number, Beads
        UI->>API: POST /api/cells (new robot & fixture IDs)
    else Option B (Reuse Existing Hardware from Pool)
        Operator->>UI: Selects Available Robots & Fixtures from list
        UI->>API: POST /api/cells (hardware locks validated)
    end

    API->>Backend: Write to State Manager
    Backend-->>API: 201 Created (Cell Object)
    API-->>Context: refreshAll()
    Context-->>UI: Modal Closes, Cell Card appears in Grid
```

---

### Workflow 5: Sequential Production Execution
1. Operator **Production Queue** tab me jaata hai.
2. Cells ko `↑` / `↓` buttons se reorder karta hai (Priority scheduling).
3. Operator **Start Queue** button click karta hai:
   - Request jaati hai: `POST /api/queue/start`.
   - Backend sequentially execute karta hai: Pehla cell run hota hai, har bead weld hoti hai, Panasonic CSV likhi jaati hai.
   - Live progress bar har cell card par update hoti hai.
   - Ek cell complete hone ke baad automatically agla cell start hota hai.
4. Agar kisi cell me error ya E-STOP aaye:
   - Queue automatically **Paused** ho jaati hai.
   - Operator ko **Retry Cell** button dikhta hai.

---

## 4. Low-Level System Design (LLD)

### A. State Management Store (`ShopFloorContext.tsx`)

#### State Variables
| State Variable | Type | Description |
|---|---|---|
| `cells` | `Cell[]` | List of all configured shop-floor welding cells |
| `queue` | `ProductionQueue \| null` | Current sequential execution queue state |
| `equipment` | `EquipmentRegistryItem[]` | Pool of physical robots and tooling fixtures |
| `routes` | `ProductionRoute[]` | Multi-cell manufacturing routes |
| `routedWorkpieces` | `WorkpieceRoutingState[]` | In-flight workpieces traversing manufacturing routes |
| `routingHistory` | `RoutingTransferRecord[]` | Audit history of inter-cell workpiece transfers |
| `events` | `EventLog[]` | Alarm logs and system notifications |
| `csvFiles` | `CsvFileMetadata[]` | Generated Panasonic CSV files on disk |
| `isConnected` | `boolean` | Live WebSocket connection status |
| `selectedCellId` | `string` | Currently focused cell for live canvas visualizer |
| `latestSimulationStep` | `SimulationStep \| null` | Real-time 100ms telemetry data point |

#### WebSocket Event Dispatch Matrix
```typescript
switch (msg.type) {
  case 'SNAPSHOT':
    setCells(msg.payload.cells);
    setQueue(msg.payload.queue);
    setEquipment(msg.payload.equipment);
    if (msg.payload.routes) setRoutes(msg.payload.routes);
    if (msg.payload.workpieces) setRoutedWorkpieces(msg.payload.workpieces);
    break;

  case 'CELL_UPDATED':
    updateCellInList(msg.payload);
    break;

  case 'SIMULATION_STEP':
    setLatestSimulationStep(msg.payload);
    break;

  case 'QUEUE_UPDATED':
    setQueue(msg.payload);
    break;

  case 'ROUTING_UPDATED':
    setRoutes(msg.payload.routes || []);
    setRoutedWorkpieces(msg.payload.workpieces || []);
    setRoutingHistory(msg.payload.history || []);
    break;

  case 'ROUTING_EVENT':
    addRoutingEventNotification(msg.payload);
    break;
}
```

---

### B. Canvas 2D Motion Engine (`WeldVisualizer.tsx`)

The visualizer uses a 60 FPS `requestAnimationFrame` loop to animate the robotic articulated arm:
1. **Coordinate Geometry**:
   - Robot base fixed at `(220, 80)`.
   - Tooling table fixed at `(140, 220, width: 420, height: 35)`.
   - Workpiece clamped at table center.
2. **Kinematic Inverse Motion**:
   - Weld bead tip calculates `torchX = workpieceX + (workpieceWidth * progressPct)`.
   - Robot elbow joint dynamically interpolates midpoint `((baseX + torchX)/2 - 30, (baseY + torchY)/2 - 20)`.
3. **Arc Emission Physics**:
   - If `isWelding == true`:
     - Canvas draws high-intensity white electric core with radial blur (`shadowBlur = 25`, `shadowColor = #00e5ff`).
     - Emits randomized sparks per frame with varying angle and radial distance (`angle = Math.random() * Math.PI - Math.PI`).

---

### C. Directory Structure

```text
frontend/
├── index.html                   # HTML entry point with fonts & meta
├── package.json                 # Dependencies (React, Lucide, Vite)
├── vite.config.ts               # Proxy configuration & port 5173
├── src/
│   ├── main.tsx                 # React DOM root render
│   ├── App.tsx                  # SaaS shell layout & multi-tab navigation router
│   ├── index.css                # Modern SaaS design tokens & layout utilities
│   ├── types/
│   │   └── index.ts             # Domain TypeScript interfaces (Cell, Route, Workpiece, etc.)
│   ├── context/
│   │   └── ShopFloorContext.tsx # Central WebSocket/REST provider & hook
│   ├── services/
│   │   └── api.ts               # REST API fetch functions (Cells, Routing, Queue, CSV)
│   ├── components/
│   │   ├── Navbar.tsx           # SaaS sidebar navigation, clock & live connection beacon
│   │   ├── CellCard.tsx         # Cell HUD card with control buttons
│   │   ├── WeldVisualizer.tsx   # Canvas 2D live motion visualizer
│   │   ├── QueueControlPanel.tsx# Sequential queue controller
│   │   ├── CreateCellModal.tsx  # Option A / Option B wizard modal
│   │   ├── CellDetailsModal.tsx # Detailed cell inspection modal
│   │   ├── RouteSequenceModal.tsx # Route step sequence builder modal
│   │   ├── ProductionWorkflowVisualizer.tsx # Live pipeline diagram stepper
│   │   └── CsvModal.tsx         # Panasonic CSV inspector modal
│   └── pages/
│       ├── FactoryDesigner.tsx  # Interactive plant-level CAD designer & CSV generator
│       ├── ShopFloorCreator.tsx # Drag-and-drop cell recipe configuration studio
│       ├── Dashboard.tsx        # KPI metrics, workflow stepper & main monitor
│       ├── CellManagement.tsx   # Cell grid with search & filter
│       ├── PartRouting.tsx      # Multi-stage routing manager & workpiece tracker
│       ├── ProductionQueue.tsx  # Queue execution dashboard
│       ├── EquipmentRegistry.tsx# Hardware items pool & reservation locks
│       ├── PartTraceability.tsx # Barcode terminal & part history
│       ├── ProductionHistory.tsx# Historical runs table
│       ├── FaultsEvents.tsx     # E-STOP fault injection & logs
│       └── CsvOutputs.tsx       # Panasonic CSV file manager
```
