import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Layers,
  Cpu,
  Box,
  Plus,
  Trash2,
  Copy,
  ZoomIn,
  ZoomOut,
  Scan,
  Maximize2,
  RotateCw,
  Save,
  FolderOpen,
  Download,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  X,
  Sparkles,
  Sliders,
  Settings,
  Grid,
  Activity,
  Move,
  Eye,
  Play,
  Square,
  Pause,
  Zap,
  PackageCheck,
  Check,
  FileSpreadsheet,
  FileText,
  Table,
  ChevronUp,
  Network,
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  PanelLeft,
  PanelRight,
  Edit2,
  GripVertical,
  GripHorizontal
} from 'lucide-react';
import {
  OPREVLOG_HEADER,
  buildOprevlogTitleLine,
  buildOprevlogFilename,
  buildOprevlogRow,
  buildOprevlogCsv,
  buildWaveformCsv,
  computeWeldSpeedMMin,
  OpLogEvent,
} from '../utils/panasonicCsv';

/* ── Local datetime helper (local time, YYYY-MM-DD HH:mm:ss.SSS) ── */
function toLocalDateTime(d: Date = new Date()): string {
  const p = (n: number, len = 2) => String(n).padStart(len, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

/* ── Type Definitions ── */
export interface GeneratedCsvReport {
  id: string;
  filename: string;
  fileType?: 'WELDEVLOG' | 'OPREVLOG' | 'WAVEFORM';
  controllerSN?: string;
  timestamp: string;
  stageId: string;
  stageName: string;
  processName: string;
  partSerial: string;
  cycleTimeSec: number;
  qualityScore: number;
  status: 'PASS' | 'WARNING';
  csvContent: string;
  robotsCount: number;
  fixturesCount: number;
  avgCurrent: number;
  avgVoltage: number;
  gasFlow: number;
  wireSpeed: number;
  summaryRows: { metric: string; value: string }[];
  telemetryRows: {
    sampleIndex: number;
    timeOffset: string;
    phase: string;
    robotId: string;
    currentA: number;
    voltageV: number;
    wireSpeedMMin: number;
    gasFlowLMin: number;
    torchTempC: number;
    status: string;
  }[];
}
export interface BeadItem {
  id: string;
  beadNumber: number;
  name: string;
  lengthMm?: number;
  spacingMm?: number;
}

export interface BeadConfiguration {
  name: string;
  totalBeads: number;
  pattern: 'Linear' | 'Circular' | 'Zigzag';
  lengthMm: number;
  spacingMm: number;
  beads: BeadItem[];
}

export interface ComponentDef {
  id: string;
  name: string;
  customName?: string;
  category: 'robot' | 'fixture' | 'station';
  type: string;
  model?: string;
  description?: string;
  isCustom?: boolean;
  controllerSerialNumber?: string;
}

export interface PlacedComponent {
  id: string;
  defId: string;
  name: string;
  category: 'robot' | 'fixture' | 'station';
  type: string;
  cellId: string | null; // ID of containing cell, or null if on floor
  x: number;
  y: number;
  rotation: number; // 0, 90, 180, 270 (default 0)
  model?: string;
  controllerSerialNumber?: string;
  cycleTimeMin?: number;
  cycleTimeMax?: number;
  weldProgram?: string;
  subProgramName?: string;
  currentMin?: number;
  currentMax?: number;
  voltageMin?: number;
  voltageMax?: number;
  wireFeedMin?: number;
  wireFeedMax?: number;
  travelSpeedMin?: number;
  travelSpeedMax?: number;
  arcTimeMin?: number;
  arcTimeMax?: number;
  fixtureId?: string;
  beadConfig?: BeadConfiguration;
}

export interface FactoryCell {
  id: string; // e.g. "C1", "C2", "C3"
  name: string;
  processName: string; // e.g. "Tack Weld", "Main Weld", "Final Assembly"
  x: number;
  y: number;
  width: number;
  height: number;
  status: 'Ready' | 'Running' | 'Idle' | 'Maintenance' | 'Error';
  programs?: ProgramDef[];
}

export interface SubProgramDef {
  name: string;
  beads: number;
  secondsPerBead: number;
  // Optional per-sub-program weld parameter ranges (override robot ranges when set)
  currentMin?: number;
  currentMax?: number;
  voltageMin?: number;
  voltageMax?: number;
  wireFeedMin?: number;
  wireFeedMax?: number;
  travelSpeedMin?: number;
  travelSpeedMax?: number;
}

export interface ProgramDef {
  id: string;
  subPrograms: SubProgramDef[];
}

/* ── Built-in Standard Component Library ── */
const DEFAULT_ROBOTS: ComponentDef[] = [
  { id: 'DEF-R-ROBOT', name: 'Robot 1', category: 'robot', type: 'Robot', model: 'Panasonic TM-1400', description: '6-Axis articulated arc welding robot' },
];

const DEFAULT_FIXTURES: ComponentDef[] = [
  { id: 'DEF-FX-FIXTURE', name: 'Fixture 1', category: 'fixture', type: 'Fixture', model: 'FX-01', description: 'Rigid pneumatic clamp and positioning fixture' },
];

export const getNormalizedDisplayType = (comp?: { type?: string; category?: string } | null): string => {
  if (!comp) return '';
  const t = (comp.type || '').toLowerCase();
  const c = (comp.category || '').toLowerCase();
  if (c === 'robot' || t.includes('robot') || t === 'robot') {
    return 'Robot';
  }
  if (c === 'fixture' || t.includes('fixture') || t.includes('clamp') || t === 'fixture') {
    return 'Fixture';
  }
  return comp.type || '';
};

const DEFAULT_STATIONS: ComponentDef[] = [
  { id: 'DEF-ST-CELL', name: 'Welding Cell', category: 'station', type: 'Welding Cell', description: 'Enclosed safety perimeter cell area' },
  { id: 'DEF-ST-LOAD', name: 'Load Station', category: 'station', type: 'Load Station', model: 'LD-01', description: 'Raw material intake & workpiece infeed' },
  { id: 'DEF-ST-UNLOAD', name: 'Unload Station', category: 'station', type: 'Unload Station', model: 'UL-01', description: 'Finished product exit & QC outfeed' },
  { id: 'DEF-ST-CONV', name: 'Conveyor', category: 'station', type: 'Conveyor', model: 'CV-ROLLER', description: 'Powered roller transfer conveyor line' },
  { id: 'DEF-ST-TRANS', name: 'Transfer Unit', category: 'station', type: 'Transfer Unit', model: 'TU-SHUTTLE', description: 'Automated shuttle & inter-cell transfer' },
];

export const getDefaultBeadConfig = (robotId: string): BeadConfiguration => ({
  name: 'Standard Seam Profile',
  totalBeads: 2,
  pattern: 'Linear',
  lengthMm: 120,
  spacingMm: 10,
  beads: [
    { id: `b-${robotId}-1`, beadNumber: 1, name: 'Bead 1' },
    { id: `b-${robotId}-2`, beadNumber: 2, name: 'Bead 2' }
  ]
});

export const controllerSerialForRobot = (robotId: string): string => robotId;

export function allocateEquipmentIdentity(
  category: 'robot' | 'fixture',
  def: Pick<ComponentDef, 'id' | 'name' | 'customName' | 'isCustom'> | null | undefined,
  placedComponents: Pick<PlacedComponent, 'id'>[],
  libraryItems: Pick<ComponentDef, 'id' | 'name' | 'customName'>[],
  options?: { isNewLibraryItem?: boolean }
): { id: string; name: string; controllerSerialNumber?: string } {
  const prefix = category === 'robot' ? 'R' : 'F';
  const label = category === 'robot' ? 'Robot' : 'Fixture';

  const extractNumber = (val?: string): number | null => {
    if (!val) return null;
    const idMatch = val.match(new RegExp(`^${prefix}(\\d+)$`, 'i'));
    if (idMatch) return parseInt(idMatch[1], 10);
    const nameMatch = val.match(new RegExp(`^${label}\\s+(\\d+)$`, 'i'));
    if (nameMatch) return parseInt(nameMatch[1], 10);
    return null;
  };

  const usedIds = new Set<string>();
  for (const p of placedComponents) {
    usedIds.add(p.id.toUpperCase());
  }
  for (const item of libraryItems) {
    if (!options?.isNewLibraryItem && def && item.id === def.id) continue;
    usedIds.add(item.id.toUpperCase());
    const libNum = extractNumber(item.id) ?? extractNumber(item.name);
    if (libNum !== null) {
      usedIds.add(`${prefix}${libNum}`);
    }
  }

  const preferredNum = def ? (extractNumber(def.id) ?? extractNumber(def.name) ?? 1) : 1;
  let num = preferredNum;
  while (usedIds.has(`${prefix}${num}`)) {
    num++;
  }

  const id = `${prefix}${num}`;
  const isDefaultNamed = !def?.customName && (!def?.name || new RegExp(`^${label}(\\s+\\d+)?$`, 'i').test(def.name));
  const name = isDefaultNamed || num !== preferredNum ? `${label} ${num}` : (def?.customName || def?.name || `${label} ${num}`);

  return category === 'robot'
    ? { id, name, controllerSerialNumber: id }
    : { id, name };
}

export const getDefaultRobotConfig = (robotId: string, cellId?: string | null) => ({
  controllerSerialNumber: controllerSerialForRobot(robotId),
  weldProgram: cellId ? `PRG-${cellId}-${robotId}` : `PRG-${robotId}-001`,
  currentMin: 210,
  currentMax: 240,
  voltageMin: 23.5,
  voltageMax: 26.0,
  wireFeedMin: 7.0,
  wireFeedMax: 8.5,
  cycleTimeMin: 48,
  cycleTimeMax: 55,
  travelSpeedMin: 415,
  travelSpeedMax: 425,
  arcTimeMin: 12.0,
  arcTimeMax: 13.0,
  fixtureId: 'F1',
  beadConfig: getDefaultBeadConfig(robotId)
});

/* ── Default Seed Factory Layout: 1 Empty Cell Only on Refresh ── */
const SEED_CELLS: FactoryCell[] = [
  {
    id: 'C1', name: 'Cell - C1', processName: 'Welding & Assembly',
    x: 135, y: 20, width: 255, height: 215, status: 'Ready',
    programs: [{ id: 'PROG_1', subPrograms: [{ name: 'SUB_1', beads: 3, secondsPerBead: 4 }] }]
  },
];

const SEED_COMPONENTS: PlacedComponent[] = [
  // Stations - Centered vertically with cell along y=122 centerline
  { id: 'LD-01', defId: 'DEF-ST-LOAD', name: 'Load Station', category: 'station', type: 'Load Station', cellId: null, x: 15, y: 72, rotation: 0, model: 'LD-01' },
  { id: 'UL-01', defId: 'DEF-ST-UNLOAD', name: 'Unload Station', category: 'station', type: 'Unload Station', cellId: null, x: 430, y: 72, rotation: 0, model: 'UL-01' },
];

const SEED_ROUTING = ['LD-01', 'C1', 'UL-01'];

export interface ProcessOperation {
  id: string;
  seq: number;
  operation: string;
  fromId: string;
  toId: string;
  cellOrRobot: string;
  program: string;
  cycleTime: string;
}

const DEFAULT_OPERATIONS: ProcessOperation[] = [
  { id: 'op-1', seq: 1, operation: 'Load', fromId: 'LD-01', toId: 'C1', cellOrRobot: '—', program: '—', cycleTime: '5' },
  { id: 'op-2', seq: 2, operation: 'Tack Weld', fromId: 'C1', toId: 'C2', cellOrRobot: 'C1 / R1', program: 'PRG-TACK-001', cycleTime: '48 – 55' },
  { id: 'op-3', seq: 3, operation: 'Main Weld', fromId: 'C2', toId: 'C3', cellOrRobot: 'C2 / R2', program: 'PRG-MAIN-001', cycleTime: '52 – 60' },
  { id: 'op-4', seq: 4, operation: 'Final Weld', fromId: 'C3', toId: 'UL-01', cellOrRobot: 'C3 / R3', program: 'PRG-FINAL-001', cycleTime: '50 – 58' },
  { id: 'op-5', seq: 5, operation: 'Unload', fromId: 'C3', toId: 'UL-01', cellOrRobot: '—', program: '—', cycleTime: '5' },
];

export const FactoryDesigner: React.FC = () => {
  /* ── 1. Component Library State (with LocalStorage persistence) ── */
  const [customRobots, setCustomRobots] = useState<ComponentDef[]>(() => {
    try {
      const saved = localStorage.getItem('factory_custom_robots_v3');
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) return [];
      // Normalise legacy types and models only; names are renumbered by allRobots useMemo
      return parsed.map((r: any) => ({
        ...r,
        type: 'Robot',
        model: r.model ? r.model.replace(/kuka/gi, 'Panasonic').trim() : r.model
      }));
    } catch {
      return [];
    }
  });

  const [customFixtures, setCustomFixtures] = useState<ComponentDef[]>(() => {
    try {
      const saved = localStorage.getItem('factory_custom_fixtures_v3');
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) return [];
      // Normalise legacy types and models only; names are renumbered by allFixtures useMemo
      return parsed.map((f: any) => ({
        ...f,
        type: 'Fixture',
        model: f.model ? f.model.replace(/kuka/gi, '').trim() : f.model
      }));
    } catch {
      return [];
    }
  });

  // Save custom definitions to local storage
  useEffect(() => {
    localStorage.setItem('factory_custom_robots_v3', JSON.stringify(customRobots));
  }, [customRobots]);

  useEffect(() => {
    localStorage.setItem('factory_custom_fixtures_v3', JSON.stringify(customFixtures));
  }, [customFixtures]);

  const allRobots = useMemo(() => {
    const customIds = new Set(customRobots.map(r => r.id));
    // Built-in always first, then custom items in their saved order.
    // Display customName if set; otherwise auto-number consecutively Robot 1, Robot 2...
    const combined = [
      ...DEFAULT_ROBOTS.filter(d => !customIds.has(d.id)),
      ...customRobots
    ];
    let autoNum = 1;
    return combined.map(r => {
      if (r.customName) return { ...r, name: r.customName };
      const m = r.id.match(/^R(\d+)$/i);
      if (m) return { ...r, name: `Robot ${parseInt(m[1], 10)}` };
      return { ...r, name: r.name || `Robot ${autoNum++}` };
    });
  }, [customRobots]);

  const allFixtures = useMemo(() => {
    const customIds = new Set(customFixtures.map(f => f.id));
    // Built-in always first, then custom items in their saved order.
    // Display customName if set; otherwise match ID number (e.g. F5 -> Fixture 5)
    const combined = [
      ...DEFAULT_FIXTURES.filter(d => !customIds.has(d.id)),
      ...customFixtures
    ];
    let autoNum = 1;
    return combined.map(f => {
      if (f.customName) return { ...f, name: f.customName };
      const m = f.id.match(/^F(\d+)$/i);
      if (m) return { ...f, name: `Fixture ${parseInt(m[1], 10)}` };
      return { ...f, name: f.name || `Fixture ${autoNum++}` };
    });
  }, [customFixtures]);
  const allStations = DEFAULT_STATIONS;

  /* ── 2. Canvas & Layout State: ALWAYS resets to 1 clean empty cell on refresh ── */
  const [cells, setCells] = useState<FactoryCell[]>(SEED_CELLS);
  const [placedComponents, setPlacedComponents] = useState<PlacedComponent[]>(SEED_COMPONENTS);
  const [routingSequence, setRoutingSequence] = useState<string[]>(SEED_ROUTING);

  // Clear stale legacy local storage entries on mount
  useEffect(() => {
    localStorage.removeItem('factory_cells_v7');
    localStorage.removeItem('factory_placed_components_v7');
    localStorage.removeItem('factory_routing_v7');
  }, []);

  /* ── 3. Route Execution / Simulation Engine State ("Running in the Route Way") ── */
  const [isRouteRunning, setIsRouteRunning] = useState<boolean>(false);
  const [activeRouteStepIndex, setActiveRouteStepIndex] = useState<number>(0);
  const [stepProgressPct, setStepProgressPct] = useState<number>(0);
  const [activePartSerial, setActivePartSerial] = useState<string>('WP-CHASSIS-101');
  const [completedPartsCount, setCompletedPartsCount] = useState<number>(0);
  const [singleRunningCellId, setSingleRunningCellId] = useState<string | null>(null);
  const [isCycleFinished, setIsCycleFinished] = useState<boolean>(false);
  const [completedCellIds, setCompletedCellIds] = useState<string[]>([]);

  /* ── 3.1. Generated CSV Telemetry Reports State (Right Down Corner Widget) ── */
  const [latestGeneratedCsv, setLatestGeneratedCsv] = useState<GeneratedCsvReport | null>(null);
  const [csvHistory, setCsvHistory] = useState<GeneratedCsvReport[]>([]);
  const [autoDownloadCsv, setAutoDownloadCsv] = useState<boolean>(false);
  const [isCsvWidgetDismissed, setIsCsvWidgetDismissed] = useState<boolean>(false);
  const [isHistoryDropdownOpen, setIsHistoryDropdownOpen] = useState<boolean>(false);
  const [previewingCsv, setPreviewingCsv] = useState<GeneratedCsvReport | null>(null);
  const [previewTab, setPreviewTab] = useState<'table' | 'raw'>('table');

  const [activeViewSection, setActiveViewSection] = useState<'designer' | 'process' | 'simulation'>('designer');

  /* ── 3.3. Cell Fault & Interlock Safety State ── */
  const [cellFaults, setCellFaults] = useState<Record<string, string | null>>({});

  // Simulation controls state
  const [partPrefix, setPartPrefix] = useState('BRKT');
  const [startNo, setStartNo] = useState('100001');
  const [continuousMode, setContinuousMode] = useState<'Continuous' | 'Single' | '10 Parts'>('Continuous');
  const [dataGenWeldLog, setDataGenWeldLog] = useState(true);
  const [dataGenOprevLog, setDataGenOprevLog] = useState(true);
  const [dataGenEventLog, setDataGenEventLog] = useState(true);

  /* ── 3.4. Resizable & Collapsible 3-Panel Layout State (with localStorage persistence) ── */
  const [leftSidebarWidth, setLeftSidebarWidth] = useState<number>(() => {
    try {
      const val = localStorage.getItem('factory_panel_left_width');
      return val ? Math.max(180, Math.min(450, parseInt(val, 10))) : 220;
    } catch {
      return 220;
    }
  });

  const [rightSidebarWidth, setRightSidebarWidth] = useState<number>(() => {
    try {
      const val = localStorage.getItem('factory_panel_right_width');
      return val ? Math.max(280, Math.min(750, parseInt(val, 10))) : 280;
    } catch {
      return 280;
    }
  });

  const [bottomPanelHeight, setBottomPanelHeight] = useState<number>(() => {
    try {
      const val = localStorage.getItem('factory_panel_bottom_height');
      return val ? Math.max(140, Math.min(500, parseInt(val, 10))) : 210;
    } catch {
      return 210;
    }
  });

  const [isLeftCollapsed, setIsLeftCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('factory_panel_left_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const [isRightCollapsed, setIsRightCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('factory_panel_right_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  // Collapsible bottom panel state (defaults to down/collapsed)
  const [isBottomCollapsed, setIsBottomCollapsed] = useState<boolean>(() => {
    try {
      const val = localStorage.getItem('factory_panel_bottom_collapsed');
      return val !== null ? val === 'true' : true;
    } catch {
      return true;
    }
  });

  // Center workspace maximize state
  const [isCenterMaximized, setIsCenterMaximized] = useState<boolean>(false);
  const preMaximizeStateRef = useRef<{ left: boolean; right: boolean; bottom: boolean } | null>(null);

  // Active dragging state for splitters
  const [activeSplitter, setActiveSplitter] = useState<'left' | 'right' | 'bottom' | null>(null);

  // Persist layout states to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('factory_panel_left_width', leftSidebarWidth.toString());
      localStorage.setItem('factory_panel_right_width', rightSidebarWidth.toString());
      localStorage.setItem('factory_panel_bottom_height', bottomPanelHeight.toString());
      localStorage.setItem('factory_panel_left_collapsed', isLeftCollapsed.toString());
      localStorage.setItem('factory_panel_right_collapsed', isRightCollapsed.toString());
      localStorage.setItem('factory_panel_bottom_collapsed', isBottomCollapsed.toString());
    } catch {
      // ignore
    }
  }, [leftSidebarWidth, rightSidebarWidth, bottomPanelHeight, isLeftCollapsed, isRightCollapsed, isBottomCollapsed]);

  // Window resize mouse drag handler for splitters
  useEffect(() => {
    if (!activeSplitter) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (activeSplitter === 'left') {
        const containerLeft = 10; // p-2.5 outer padding
        const maxAvailable = window.innerWidth - (isRightCollapsed ? 0 : rightSidebarWidth) - 300;
        const newWidth = Math.max(160, Math.min(Math.min(550, maxAvailable), e.clientX - containerLeft));
        setLeftSidebarWidth(newWidth);
      } else if (activeSplitter === 'right') {
        const containerRight = window.innerWidth - 10;
        const maxAvailable = window.innerWidth - (isLeftCollapsed ? 0 : leftSidebarWidth) - 300;
        const newWidth = Math.max(280, Math.min(Math.min(750, maxAvailable), containerRight - e.clientX));
        setRightSidebarWidth(newWidth);
      } else if (activeSplitter === 'bottom') {
        const containerBottom = window.innerHeight - 10;
        const maxAvailable = window.innerHeight - 200; // minimum workspace height
        const newHeight = Math.max(140, Math.min(Math.min(500, maxAvailable), containerBottom - e.clientY));
        setBottomPanelHeight(newHeight);
        if (isBottomCollapsed) {
          setIsBottomCollapsed(false);
        }
      }
    };

    const handleMouseUp = () => {
      setActiveSplitter(null);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = activeSplitter === 'bottom' ? 'row-resize' : 'col-resize';

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
  }, [activeSplitter, isLeftCollapsed, isRightCollapsed, leftSidebarWidth, rightSidebarWidth, isBottomCollapsed]);

  // Toggle center workspace maximization
  const handleToggleMaximizeCenter = () => {
    if (isCenterMaximized) {
      if (preMaximizeStateRef.current) {
        setIsLeftCollapsed(preMaximizeStateRef.current.left);
        setIsRightCollapsed(preMaximizeStateRef.current.right);
        setIsBottomCollapsed(preMaximizeStateRef.current.bottom);
      } else {
        setIsLeftCollapsed(false);
        setIsRightCollapsed(false);
      }
      setIsCenterMaximized(false);
      showToast('Restored workspace panels');
    } else {
      preMaximizeStateRef.current = {
        left: isLeftCollapsed,
        right: isRightCollapsed,
        bottom: isBottomCollapsed
      };
      setIsLeftCollapsed(true);
      setIsRightCollapsed(true);
      setIsBottomCollapsed(true);
      setIsCenterMaximized(true);
      showToast('Maximized center workspace');
    }
  };

  // Live raw data output state
  const PANASONIC_OEM_HEADER_0 = 'Panasonic Weld Event Log,2,Controller S/N,R1' + ','.repeat(105);
  const PANASONIC_OEM_HEADER_1 = 'Year(log timing),Month(log timing),Day(log timing),Hour(log timing),Minute(log timing),Second(log timing),Work S/N,Weld line ID,Year(recent torch ON),Month(recent torch ON),Day(recent torch ON),Hour(recent torch ON),Minute(recent torch ON),Second(recent torch ON),Year(recent torch OFF),Month(recent torch OFF),Day(recent torch OFF),Hour(recent torch OFF),Minute(recent torch OFF),Second(recent torch OFF),Status,Program,Program comment,Weld start position,Weld start position comment,Log position,Log position comment,Weld error,Command current [A],Command Ip [A],Command voltage [V],Weld speed [m/min],Current output [A],Voltage output [V],Short count,Instant arc lack time [ms],Motor current [A],Wire speed [m/min],TCH start,Arc time [s],Arc monitor time [s],Wire usage A of char.1(log start) [m],Wire usage A of char.2(log start) [m],Wire usage A of char.3(log start) [m],Wire usage A of char.4(log start) [m],Wire usage A of char.5(log start) [m],Wire usage A of char.1(log end) [m],Wire usage A of char.2(log end) [m],Wire usage A of char.3(log end) [m],Wire usage A of char.4(log end) [m],Wire usage A of char.5(log end) [m],Wire usage B of char.1(log start) [m],Wire usage B of char.2(log start) [m],Wire usage B of char.3(log start) [m],Wire usage B of char.4(log start) [m],Wire usage B of char.5(log start) [m],Wire usage B of char.1(log end) [m],Wire usage B of char.2(log end) [m],Wire usage B of char.3(log end) [m],Wire usage B of char.4(log end) [m],Wire usage B of char.5(log end) [m],Arc retry count,Stick release count,None,None,None,None,None,Current deviation,Voltage deviation,Short deviation,Instant arc lack time deviation,Motor current deviation,Variable deviation,Current deviation 2,Voltage deviation 2,Short deviation 2,Instant arc lack time deviation 2,Motor current deviation 2,Variable deviation 2,Current Upper deviation,Current Lower deviation,Voltage Upper deviation,Voltage Lower deviation,Short Upper deviation,Short Lower deviation,Variable Upper deviation,Variable Lower deviation,Current Upper deviation 2,Current Lower deviation 2,Voltage Upper deviation 2,Voltage Lower deviation 2,Short Upper deviation 2,Short Lower deviation 2,Variable Upper deviation 2,Variable Lower deviation 2,User ID,Cooperative mode,Weld char. No.,AC/DC,Tip,Material,Weld method,Pulse,Start Control,Wire diameter,Extension,Version,Special weld method';

  const [activeLogTab, setActiveLogTab] = useState<'WELDLOG' | 'OPREVLOG' | 'EVENT LOG'>('WELDLOG');
  const [liveWeldRows, setLiveWeldRows] = useState<string[]>([
    PANASONIC_OEM_HEADER_0,
    PANASONIC_OEM_HEADER_1,
    '2026,10,23,10,15,32,2510,1,2026,10,23,10,15,28,2026,10,23,10,15,32,0,SUB_1,Seam Weld Pass #1,P005,Torch In,P006,Torch Out,None,140,0,18.0,0.5,141,18.1,65,0,0.32,5.5,Touch start,4.0,4.0,6322.46,0.00,0.00,0.00,0.00,6322.83,0.00,0.00,0.00,0.00,6322.46,0.00,0.00,0.00,0.00,6322.83,0.00,0.00,0.00,0.00,0,0,None,None,None,None,None,2.4,0.2,2,0,0.02,0.0,2.1,0.2,1,0,0.01,0.0,15.0,-15.0,2.0,-2.0,10,-10,0.0,0.0,15.0,-15.0,2.0,-2.0,10,-10,0.0,0.0,robot,N/A,1,DC,STD,Steel,SP-MAG2(80:20),Invalid,STD,1.0mm,15mm,0,None',
    '2026,10,23,10,15,38,2510,2,2026,10,23,10,15,34,2026,10,23,10,15,38,0,SUB_1,Seam Weld Pass #2,P007,Torch In,P008,Torch Out,None,140,0,18.0,0.5,139,17.9,64,0,0.32,5.5,None,4.0,4.0,6322.83,0.00,0.00,0.00,0.00,6323.20,0.00,0.00,0.00,0.00,6322.83,0.00,0.00,0.00,0.00,6323.20,0.00,0.00,0.00,0.00,0,0,None,None,None,None,None,2.1,0.2,1,0,0.02,0.0,1.9,0.1,1,0,0.01,0.0,15.0,-15.0,2.0,-2.0,10,-10,0.0,0.0,15.0,-15.0,2.0,-2.0,10,-10,0.0,0.0,robot,N/A,1,DC,STD,Steel,SP-MAG2(80:20),Invalid,STD,1.0mm,15mm,0,None',
    '2026,10,23,10,15,44,2510,3,2026,10,23,10,15,40,2026,10,23,10,15,44,0,SUB_1,Seam Weld Pass #3,P009,Torch In,P010,Torch Out,None,140,0,18.0,0.5,142,18.2,66,0,0.32,5.5,None,4.0,4.0,6323.20,0.00,0.00,0.00,0.00,6323.57,0.00,0.00,0.00,0.00,6323.20,0.00,0.00,0.00,0.00,6323.57,0.00,0.00,0.00,0.00,0,0,None,None,None,None,None,2.6,0.3,2,0,0.02,0.0,2.3,0.2,1,0,0.01,0.0,15.0,-15.0,2.0,-2.0,10,-10,0.0,0.0,15.0,-15.0,2.0,-2.0,10,-10,0.0,0.0,robot,N/A,1,DC,STD,Steel,SP-MAG2(80:20),Invalid,STD,1.0mm,15mm,0,None'
  ]);
  const [liveOprevRows, setLiveOprevRows] = useState<string[]>([
    buildOprevlogTitleLine('R1'),
    OPREVLOG_HEADER,
    buildOprevlogRow('First time program start', {
      workSN: 2510,
      program: 'MASTER',
      runningOnPosition: 'Begin',
      logPosition: 'Begin',
    }),
  ]);
  const [liveEventRows, setLiveEventRows] = useState<string[]>([
    '[13:42:10.214] [INFO] Workpiece BRKT-100001 fed from Load Station LD-01',
    '[13:42:11.050] [CELL-C1] Fixture FX-01 pneumatic clamps engaged (6.2 bar)',
    '[13:42:13.200] [WELD] Robot R-101 arc struck. Tack pass active (198A / 23.4V)',
    '[13:42:22.361] [CELL-C2] Part received at Cell C2. PRG-MAIN-001 synchronized',
    '[13:42:35.007] [ROBOT-R201] Continuous seam weld nominal. Wire feed 7.4 m/min',
    '[13:43:02.115] [CELL-C3] Final weld completed. Outfeed conveyer to UL-01'
  ]);

  // Properties form state for selected entity
  const [propWeldProgram, setPropWeldProgram] = useState('PROG_1');
  const [propSubProgramName, setPropSubProgramName] = useState('SUB_1');
  const [propCurrentMin, setPropCurrentMin] = useState(200);
  const [propCurrentMax, setPropCurrentMax] = useState(240);
  const [propVoltageMin, setPropVoltageMin] = useState(23.0);
  const [propVoltageMax, setPropVoltageMax] = useState(26.0);
  const [propWireFeedMin, setPropWireFeedMin] = useState(6.5);
  const [propWireFeedMax, setPropWireFeedMax] = useState(8.5);
  const [propTravelSpeedMin, setPropTravelSpeedMin] = useState(415);
  const [propTravelSpeedMax, setPropTravelSpeedMax] = useState(425);
  const [propCycleTimeMin, setPropCycleTimeMin] = useState(48);
  const [propCycleTimeMax, setPropCycleTimeMax] = useState(60);
  const [propFixtureId, setPropFixtureId] = useState('FX-02');
  const [expandedSubProgs, setExpandedSubProgs] = useState<Record<string, boolean>>({});

  // Bead Configuration form state for selected robot
  const [propBeadConfigName, setPropBeadConfigName] = useState('Standard Seam Profile');
  const [propBeadPattern, setPropBeadPattern] = useState<'Linear' | 'Circular' | 'Zigzag'>('Linear');
  const [propBeadLength, setPropBeadLength] = useState(120);
  const [propBeadSpacing, setPropBeadSpacing] = useState(10);
  const [propBeads, setPropBeads] = useState<BeadItem[]>([
    { id: 'b-1', beadNumber: 1, name: 'Bead 1' },
    { id: 'b-2', beadNumber: 2, name: 'Bead 2' }
  ]);
  const [propSecPerBead, setPropSecPerBead] = useState(4.0);
  const [selectedBeadIndex, setSelectedBeadIndex] = useState<number | null>(null);
  const [editingBeadId, setEditingBeadId] = useState<string | null>(null);
  const [editingBeadName, setEditingBeadName] = useState('');
  const loggedBeadIndicesRef = useRef<Set<string>>(new Set());
  const wireOdometerRef = useRef(6322.46);

  // Synchronized refs for fresh access inside timers without stale closures
  const activeRouteStepIndexRef = useRef(activeRouteStepIndex);
  activeRouteStepIndexRef.current = activeRouteStepIndex;

  const activePartSerialRef = useRef(activePartSerial);
  activePartSerialRef.current = activePartSerial;

  const cellsRef = useRef(cells);
  cellsRef.current = cells;

  const placedComponentsRef = useRef(placedComponents);
  placedComponentsRef.current = placedComponents;

  const routingSequenceRef = useRef(routingSequence);
  routingSequenceRef.current = routingSequence;

  const autoDownloadCsvRef = useRef(autoDownloadCsv);
  autoDownloadCsvRef.current = autoDownloadCsv;

  const singleRunningCellIdRef = useRef(singleRunningCellId);
  singleRunningCellIdRef.current = singleRunningCellId;

  const cellFaultsRef = useRef(cellFaults);
  cellFaultsRef.current = cellFaults;

  const dataGenWeldLogRef = useRef(dataGenWeldLog);
  dataGenWeldLogRef.current = dataGenWeldLog;

  const dataGenOprevLogRef = useRef(dataGenOprevLog);
  dataGenOprevLogRef.current = dataGenOprevLog;

  const dataGenEventLogRef = useRef(dataGenEventLog);
  dataGenEventLogRef.current = dataGenEventLog;

  const stepProgressPctRef = useRef(0);
  const lastBeadTorchOffRef = useRef<Record<string, Date>>({});
  const runWorkSnMapRef = useRef<Record<string, Record<string, string>>>({});
  const runWorkSnFailedRef = useRef<Record<string, boolean>>({});
  const runWorkSnAllocatingRef = useRef<Record<string, Promise<boolean> | undefined>>({});
  const runBeadTravelSpeedRef = useRef<Record<string, Record<number, number>>>({});

  const lastLoggedMilestoneRef = useRef<string>('');

  const allocateWorkSnsForCellRun = async (stageId: string, partSerial: string): Promise<boolean> => {
    const runKey = `${stageId}::${partSerial}`;
    if (runWorkSnMapRef.current[runKey]) return true;
    const existingPromise = runWorkSnAllocatingRef.current[runKey];
    if (existingPromise) return existingPromise;

    const promise = (async () => {
      const targetCell = cellsRef.current.find(c => c.id === stageId);
      if (!targetCell) return true;
      const cellRobots = placedComponentsRef.current.filter(
        p => p.cellId === stageId && p.category === 'robot'
      );
      if (cellRobots.length === 0) {
        runWorkSnMapRef.current[runKey] = {};
        return true;
      }

      const programBeads = buildProgramBeadList(targetCell.programs?.[0]);
      const beadCount = programBeads.length > 0
        ? programBeads.length
        : Math.max(1, (cellRobots[0].beadConfig?.beads?.length || 2));

      // Only robots that receive at least 1 bead under idx % cellRobots.length are working robots
      const workingCtrlSns = new Set<string>();
      for (let i = 0; i < Math.min(cellRobots.length, beadCount); i++) {
        const r = cellRobots[i];
        workingCtrlSns.add(r.controllerSerialNumber || controllerSerialForRobot(r.id));
      }

      const allocated: Record<string, string> = {};
      for (const ctrlSN of workingCtrlSns) {
        try {
          const resp = await fetch(`/api/work-sn/${encodeURIComponent(ctrlSN)}/next`, {
            method: 'POST'
          });
          if (!resp.ok) {
            throw new Error(`HTTP ${resp.status}`);
          }
          const data = await resp.json();
          if (data?.workSN === undefined || data?.workSN === null) {
            throw new Error('Missing workSN in response');
          }
          allocated[ctrlSN] = String(data.workSN);
        } catch (err: any) {
          runWorkSnFailedRef.current[runKey] = true;
          const msg = `Error: Backend unreachable for Work S/N (${ctrlSN}: ${err?.message || 'network error'}). CSV files were not written.`;
          showToast(msg);
          setLiveEventRows(old => [...old.slice(-25), `[${new Date().toLocaleTimeString()}] [ERROR] ${msg}`]);
          return false;
        }
      }

      runWorkSnFailedRef.current[runKey] = false;
      runWorkSnMapRef.current[runKey] = allocated;
      return true;
    })();

    runWorkSnAllocatingRef.current[runKey] = promise;
    try {
      return await promise;
    } finally {
      delete runWorkSnAllocatingRef.current[runKey];
    }
  };

  // Scroll ref for the Live Raw Data log content area (auto-scroll to latest row)
  const logScrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll the log content to the bottom whenever rows change
  useEffect(() => {
    if (logScrollRef.current) {
      logScrollRef.current.scrollTop = logScrollRef.current.scrollHeight;
    }
  }, [liveWeldRows, liveOprevRows, liveEventRows, activeLogTab]);

  // Active step ID currently processing in the route or single cell mode
  const currentRunningStageId = useMemo(() => {
    if (!isRouteRunning) return null;
    if (singleRunningCellId) return singleRunningCellId;
    return routingSequence[activeRouteStepIndex] || null;
  }, [isRouteRunning, singleRunningCellId, activeRouteStepIndex, routingSequence]);

  // CSV Direct Download Helper via Browser Blob
  const triggerDownloadCsv = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  interface ProgramBeadEntry {
    globalIdx: number;
    beadNoInSub: number;
    subProgName: string;
    secondsPerBead: number;
    isFirstOfSub: boolean;
    cumulativeSec: number;
    subCurMin?: number;
    subCurMax?: number;
    subVoltMin?: number;
    subVoltMax?: number;
    subWireMin?: number;
    subWireMax?: number;
    subSpeedMin?: number;
    subSpeedMax?: number;
  }

  const buildProgramBeadList = (cellProg?: ProgramDef): ProgramBeadEntry[] => {
    if (!cellProg || !cellProg.subPrograms || cellProg.subPrograms.length === 0) return [];
    const entries: ProgramBeadEntry[] = [];
    let cumSec = 0;
    let globalIdx = 0;
    cellProg.subPrograms.forEach(sub => {
      const count = Math.max(1, sub.beads || 1);
      const spb = sub.secondsPerBead > 0 ? sub.secondsPerBead : 4.0;
      for (let b = 1; b <= count; b++) {
        cumSec += spb;
        entries.push({
          globalIdx,
          beadNoInSub: b,
          subProgName: sub.name || 'SUB_1',
          secondsPerBead: spb,
          isFirstOfSub: b === 1,
          cumulativeSec: cumSec,
          subCurMin: sub.currentMin,
          subCurMax: sub.currentMax,
          subVoltMin: sub.voltageMin,
          subVoltMax: sub.voltageMax,
          subWireMin: sub.wireFeedMin,
          subWireMax: sub.wireFeedMax,
          subSpeedMin: sub.travelSpeedMin,
          subSpeedMax: sub.travelSpeedMax,
        });
        globalIdx++;
      }
    });
    return entries;
  };

  // Factory Cell CSV Generator Helper
  const generateStageCsv = (stageId: string, partSerial: string): GeneratedCsvReport => {
    const targetCell = cellsRef.current.find(c => c.id === stageId);
    const targetFloorStation = placedComponentsRef.current.find(p => p.id === stageId);

    const stageName = targetCell ? targetCell.name : targetFloorStation ? targetFloorStation.name : stageId;
    const processName = targetCell ? targetCell.processName : targetFloorStation ? targetFloorStation.type : 'Manufacturing Operation';

    const robots = targetCell
      ? placedComponentsRef.current.filter(p => p.cellId === targetCell.id && p.category === 'robot')
      : [];
    const fixtures = targetCell
      ? placedComponentsRef.current.filter(p => p.cellId === targetCell.id && p.category === 'fixture')
      : [];

    const primaryRobot = robots[0] || {
      id: `R${stageId.replace(/\D/g, '') || '1'}`,
      name: 'Robot',
      model: 'Panasonic TM-1400',
      weldProgram: `PRG-${stageId}-001`,
      currentMin: 210,
      currentMax: 240,
      voltageMin: 23.5,
      voltageMax: 26.0,
      wireFeedMin: 7.0,
      wireFeedMax: 8.5,
      travelSpeedMin: 415,
      travelSpeedMax: 425,
      cycleTimeMin: 48,
      cycleTimeMax: 55
    };

    const cellProgram = targetCell?.programs?.[0];
    const programBeads = buildProgramBeadList(cellProgram);
    const hasProgramBeads = programBeads.length > 0;

    const cycleTimeSec = hasProgramBeads
      ? Number(programBeads[programBeads.length - 1].cumulativeSec.toFixed(1))
      : Number(((primaryRobot.cycleTimeMin ?? 48) + Math.random() * ((primaryRobot.cycleTimeMax ?? 55) - (primaryRobot.cycleTimeMin ?? 48))).toFixed(1));
    const rCurMin = primaryRobot.currentMin ?? 210;
    const rCurMax = primaryRobot.currentMax ?? 240;
    const rVoltMin = primaryRobot.voltageMin ?? 23.5;
    const rVoltMax = primaryRobot.voltageMax ?? 26.0;
    const rWireMin = primaryRobot.wireFeedMin ?? 7.0;
    const rWireMax = primaryRobot.wireFeedMax ?? 8.5;

    const avgCurrent = Number(((rCurMin + rCurMax) / 2 + (Math.random() * 2 - 1)).toFixed(1));
    const avgVoltage = Number(((rVoltMin + rVoltMax) / 2 + (Math.random() * 0.4 - 0.2)).toFixed(1));
    const wireSpeed = Number(((rWireMin + rWireMax) / 2 + (Math.random() * 0.3 - 0.15)).toFixed(1));
    const gasFlow = 15.0;
    const qualityScore = Number((99.1 + Math.random() * 0.8).toFixed(1));

    const robot1Id = primaryRobot.id;
    const cellSubProgram = cellProgram?.subPrograms?.[0];
    const robot1Program = primaryRobot.weldProgram || cellProgram?.id || `PRG-${stageId}-001`;
    const robot1SubProgram = primaryRobot.subProgramName || cellSubProgram?.name || 'SUB_1';

    const now = new Date();
    const timestamp = now.toLocaleDateString() + ' ' + now.toLocaleTimeString();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const filename = `${yyyy}${mm}${dd}WELDEVLOG00.csv`;

    const summaryRows = [
      { metric: 'Report ID', value: `RUN-${Date.now()}-${stageId}` },
      { metric: 'Generated At', value: now.toISOString() },
      { metric: 'Timestamp', value: timestamp },
      { metric: 'Part Serial Number', value: partSerial },
      { metric: 'Stage ID', value: stageId },
      { metric: 'Stage / Cell Name', value: stageName },
      { metric: 'Process / Operation', value: processName },
      { metric: 'Active Weld Program', value: robot1Program },
      { metric: 'Overall Status', value: 'PASS' },
      { metric: 'Quality Score', value: `${qualityScore}%` },
      { metric: 'Cycle Time (s)', value: `${cycleTimeSec}s` },
      { metric: 'Assigned Robots Count', value: String(robots.length) },
      { metric: 'Assigned Robots List', value: robots.length > 0 ? robots.map(r => `${r.name} [${r.id}] (Model: ${r.model || 'Standard'}, Program: ${r.weldProgram || robot1Program})`).join('; ') : `Default Robot [${robot1Id}] (${robot1Program})` },
      { metric: 'Assigned Fixtures Count', value: String(fixtures.length) },
      { metric: 'Assigned Fixtures List', value: fixtures.map(f => `${f.name} [${f.id}]`).join('; ') || 'Standard Fixture [FX-01]' },
      { metric: 'Avg Weld Current (A)', value: `${avgCurrent} A` },
      { metric: 'Avg Arc Voltage (V)', value: `${avgVoltage} V` },
      { metric: 'Avg Wire Feed Speed (m/min)', value: `${wireSpeed} m/min` },
      { metric: 'Shielding Gas Flow (L/min)', value: `${gasFlow} L/min` },
      { metric: 'Shield Gas Blend', value: 'Ar 80% / CO2 20%' },
      { metric: 'Inspection Verdict', value: 'PASSED (0 Porosity / Defect Free)' },
      { metric: 'Supervisory Node', value: 'PARASONIC-EDGE-AI-NODE-01' }
    ];

    const fallbackBeads: BeadItem[] = (targetCell && (targetCell as any).beads && (targetCell as any).beads.length > 0)
      ? (targetCell as any).beads
      : propBeads && propBeads.length > 0
        ? propBeads
        : [
          { id: 'b-1', beadNumber: 1, name: 'Bead 1' },
          { id: 'b-2', beadNumber: 2, name: 'Bead 2' },
          { id: 'b-3', beadNumber: 3, name: 'Bead 3' }
        ];

    const csvEntries: ProgramBeadEntry[] = hasProgramBeads
      ? programBeads
      : fallbackBeads.map((bead, idx) => ({
        globalIdx: idx,
        beadNoInSub: bead.beadNumber || (idx + 1),
        subProgName: robot1SubProgram,
        secondsPerBead: 4.0,
        isFirstOfSub: (bead.beadNumber || (idx + 1)) === 1,
        cumulativeSec: (idx + 1) * 4.0,
      }));

    const telemetryRows = csvEntries.map((entry, idx) => {
      const execRobot = robots[idx % Math.max(1, robots.length)] || primaryRobot;
      const cMin = entry.subCurMin ?? execRobot.currentMin ?? 210;
      const cMax = entry.subCurMax ?? execRobot.currentMax ?? 240;
      const vMin = entry.subVoltMin ?? execRobot.voltageMin ?? 23.5;
      const vMax = entry.subVoltMax ?? execRobot.voltageMax ?? 26.0;
      const wMin = entry.subWireMin ?? execRobot.wireFeedMin ?? 7.0;
      const wMax = entry.subWireMax ?? execRobot.wireFeedMax ?? 8.5;
      const entryCur = hasProgramBeads
        ? Math.round((cMin + cMax) / 2 + (idx % 2 === 0 ? 1 : -1))
        : Math.round(avgCurrent + (idx % 2 === 0 ? 1 : -1));
      const entryVolt = hasProgramBeads
        ? Number(((vMin + vMax) / 2 + (idx % 2 === 0 ? 0.1 : -0.1)).toFixed(1))
        : Number((avgVoltage + (idx % 2 === 0 ? 0.1 : -0.1)).toFixed(1));
      const entryWire = hasProgramBeads
        ? Number(((wMin + wMax) / 2).toFixed(1))
        : wireSpeed;
      return {
        sampleIndex: idx + 1,
        timeOffset: `${(entry.cumulativeSec - entry.secondsPerBead).toFixed(1)}s`,
        phase: `Weld Bead #${entry.beadNoInSub} (${entry.subProgName})`,
        robotId: execRobot.id,
        currentA: entryCur,
        voltageV: entryVolt,
        wireSpeedMMin: entryWire,
        gasFlowLMin: gasFlow,
        torchTempC: Number((180 + idx * 35.5).toFixed(1)),
        status: 'Weld Seam OK (Status 0)'
      };
    });

    // Build authentic Panasonic OEM 109-column WELDEVLOG CSV string
    const controllerSN = primaryRobot.controllerSerialNumber || controllerSerialForRobot(primaryRobot.id || stageId);
    const headerRow1 = `Panasonic Weld Event Log,2,Controller S/N,${controllerSN}` + ','.repeat(105) + '\r\n';
    const headerRow2 = PANASONIC_OEM_HEADER_1 + '\r\n';

    const runKey = `${stageId}::${partSerial}`;
    const numericWorkSN = runWorkSnMapRef.current[runKey]?.[controllerSN] || '';
    let wireOdo = wireOdometerRef.current || 6322.46;

    const totalCycleMs = csvEntries.reduce((acc, e) => acc + Math.round(e.secondsPerBead * 1000), 0);
    let cursorMs = now.getTime() - totalCycleMs;

    const oemDataRows = csvEntries.map((entry, idx) => {
      const execRobot = robots[idx % Math.max(1, robots.length)] || primaryRobot;
      const beadNo = entry.beadNoInSub;
      const arcSec = entry.secondsPerBead;
      const beadDurationMs = Math.round(arcSec * 1000);
      const beadTorchOn = new Date(cursorMs);
      const beadTorchOff = new Date(cursorMs + beadDurationMs);
      cursorMs += beadDurationMs;
      const beadLogTime = beadTorchOff;
      const pStart = `P${String(beadNo * 2 + 3).padStart(3, '0')}`;
      const pEnd = `P${String(beadNo * 2 + 4).padStart(3, '0')}`;

      const cMin = entry.subCurMin ?? execRobot.currentMin ?? 210;
      const cMax = entry.subCurMax ?? execRobot.currentMax ?? 240;
      const vMin = entry.subVoltMin ?? execRobot.voltageMin ?? 23.5;
      const vMax = entry.subVoltMax ?? execRobot.voltageMax ?? 26.0;
      const wMin = entry.subWireMin ?? execRobot.wireFeedMin ?? 7.0;
      const wMax = entry.subWireMax ?? execRobot.wireFeedMax ?? 8.5;
      const spMin = entry.subSpeedMin ?? execRobot.travelSpeedMin ?? 415;
      const spMax = entry.subSpeedMax ?? execRobot.travelSpeedMax ?? 425;
      if (!runBeadTravelSpeedRef.current[runKey]) {
        runBeadTravelSpeedRef.current[runKey] = {};
      }
      const beadTravelSpeed =
        runBeadTravelSpeedRef.current[runKey][entry.globalIdx] ??
        Math.round((spMin + spMax) / 2);
      runBeadTravelSpeedRef.current[runKey][entry.globalIdx] = beadTravelSpeed;
      const beadWeldSpeedMMin = computeWeldSpeedMMin(beadTravelSpeed);

      const beadWireSpeed = hasProgramBeads
        ? Number((wMin + Math.random() * (wMax - wMin)).toFixed(1))
        : wireSpeed;
      const curWire = Number(wireOdo.toFixed(2));
      const consumedWire = Number(((arcSec * beadWireSpeed) / 60).toFixed(2));
      const endWire = Number((curWire + consumedWire).toFixed(2));
      wireOdo = endWire;
      wireOdometerRef.current = endWire;

      const beadCurrent = hasProgramBeads
        ? Math.floor(cMin + Math.random() * (cMax - cMin + 1))
        : Math.round(avgCurrent + (idx % 2 === 0 ? 1 : -1));
      const beadVolt = hasProgramBeads
        ? Number((vMin + Math.random() * (vMax - vMin)).toFixed(1))
        : Number((avgVoltage + (idx % 2 === 0 ? 0.1 : -0.1)).toFixed(1));
      const curDev = Number((Math.abs(beadCurrent - cMin) * 0.1 + 1.5).toFixed(1));
      const voltDev = Number((Math.abs(beadVolt - vMin) * 0.1 + 0.2).toFixed(1));
      const touchMarker = entry.isFirstOfSub ? 'Touch start' : 'None';

      return [
        beadLogTime.getFullYear(), beadLogTime.getMonth() + 1, beadLogTime.getDate(), beadLogTime.getHours(), beadLogTime.getMinutes(), beadLogTime.getSeconds(),
        numericWorkSN,
        beadNo,
        beadTorchOn.getFullYear(), beadTorchOn.getMonth() + 1, beadTorchOn.getDate(), beadTorchOn.getHours(), beadTorchOn.getMinutes(), beadTorchOn.getSeconds(),
        beadTorchOff.getFullYear(), beadTorchOff.getMonth() + 1, beadTorchOff.getDate(), beadTorchOff.getHours(), beadTorchOff.getMinutes(), beadTorchOff.getSeconds(),
        0,
        entry.subProgName,
        `Seam Weld Pass #${beadNo}`,
        pStart, 'Torch In', pEnd, 'Torch Out',
        'None',
        beadCurrent, 0, beadVolt, beadWeldSpeedMMin,
        beadCurrent, beadVolt, 64 + (idx % 3), 0, 0.32, beadWireSpeed,
        touchMarker, arcSec.toFixed(1), arcSec.toFixed(1),
        curWire, 0.00, 0.00, 0.00, 0.00,
        endWire, 0.00, 0.00, 0.00, 0.00,
        curWire, 0.00, 0.00, 0.00, 0.00,
        endWire, 0.00, 0.00, 0.00, 0.00,
        0, 0,
        'None', 'None', 'None', 'None', 'None',
        curDev, voltDev, 2, 0, 0.02, 0.0,
        Number((curDev * 0.9).toFixed(1)), Number((voltDev * 0.9).toFixed(1)), 1, 0, 0.01, 0.0,
        15.0, -15.0, 2.0, -2.0, 10, -10, 0.0, 0.0,
        15.0, -15.0, 2.0, -2.0, 10, -10, 0.0, 0.0,
        'robot', 'N/A', 1, 'DC', 'STD', 'Steel', 'SP-MAG2(80:20)', 'Invalid', 'STD', '1.0mm', '15mm', 0, 'None'
      ].join(',');
    });

    const csvContent = headerRow1 + headerRow2 + oemDataRows.join('\r\n') + '\r\n';

    return {
      id: `RUN-${Date.now()}-${stageId}`,
      filename,
      fileType: 'WELDEVLOG',
      controllerSN,
      timestamp,
      stageId,
      stageName,
      processName,
      partSerial,
      cycleTimeSec,
      qualityScore,
      status: 'PASS',
      csvContent,
      robotsCount: robots.length,
      fixturesCount: fixtures.length,
      avgCurrent,
      avgVoltage,
      gasFlow,
      wireSpeed,
      summaryRows,
      telemetryRows
    };
  };

  const generateStageOprevAndWaveforms = (
    stageId: string,
    partSerial: string,
    weldevReport: GeneratedCsvReport
  ): GeneratedCsvReport[] => {
    const targetCell = cellsRef.current.find(c => c.id === stageId);
    const robots = targetCell
      ? placedComponentsRef.current.filter(p => p.cellId === targetCell.id && p.category === 'robot')
      : [];
    if (robots.length === 0) return [];

    const cellProgram = targetCell?.programs?.[0];
    const programBeads = buildProgramBeadList(cellProgram);
    const csvEntries: ProgramBeadEntry[] = programBeads.length > 0
      ? programBeads
      : [
        { globalIdx: 0, beadNoInSub: 1, subProgName: robots[0].subProgramName || 'SUB_1', secondsPerBead: 4.0, isFirstOfSub: true, cumulativeSec: 4.0 },
        { globalIdx: 1, beadNoInSub: 2, subProgName: robots[0].subProgramName || 'SUB_1', secondsPerBead: 4.0, isFirstOfSub: false, cumulativeSec: 8.0 },
      ];

    const now = new Date();
    const totalCycleMs = csvEntries.reduce((acc, e) => acc + Math.round(e.secondsPerBead * 1000), 0);
    const runStart = new Date(now.getTime() - totalCycleMs);
    let cursorMs = runStart.getTime();

    // Group beads per working robot (same i % robots.length split as backend)
    const perRobotBeads = new Map<string, Array<{ entry: ProgramBeadEntry; start: Date; end: Date }>>();
    csvEntries.forEach((entry, idx) => {
      const execRobot = robots[idx % robots.length] || robots[0];
      const durMs = Math.round(entry.secondsPerBead * 1000);
      const bStart = new Date(cursorMs);
      const bEnd = new Date(cursorMs + durMs);
      cursorMs += durMs;
      const list = perRobotBeads.get(execRobot.id) || [];
      list.push({ entry, start: bStart, end: bEnd });
      perRobotBeads.set(execRobot.id, list);
    });

    const extraReports: GeneratedCsvReport[] = [];

    for (const robot of robots) {
      const assigned = perRobotBeads.get(robot.id);
      if (!assigned || assigned.length === 0) continue; // Working-robot filter

      const ctrlSN = robot.controllerSerialNumber || controllerSerialForRobot(robot.id);
      const workSN = runWorkSnMapRef.current[`${stageId}::${partSerial}`]?.[ctrlSN];
      if (!workSN) continue; // Do not write files without a backend-allocated Work S/N

      // Build 98-column OPREVLOG events matching backend simulation-engine.ts
      const opEvents: Array<{ eventCode: OpLogEvent; opts: Parameters<typeof buildOprevlogRow>[1] }> = [];
      opEvents.push({
        eventCode: 'First time program start',
        opts: { workSN, program: 'MASTER', runningOnPosition: 'Begin', logPosition: 'Begin', timestamp: runStart }
      });

      let activeSub = '';
      let callIdx = 0;
      let totalArcSec = 0;
      assigned.forEach(({ entry, start, end }) => {
        totalArcSec += entry.secondsPerBead;
        if (entry.subProgName !== activeSub) {
          if (activeSub) {
            opEvents.push({
              eventCode: 'Called program normal termination',
              opts: { workSN, program: activeSub, runningOnPosition: `CALL${callIdx}-Begin`, logPosition: `CALL${callIdx}-End`, timestamp: start }
            });
          }
          callIdx++;
          activeSub = entry.subProgName;
          opEvents.push({
            eventCode: 'Called program start',
            opts: { workSN, program: activeSub, runningOnPosition: `CALL${callIdx}-Begin`, logPosition: `CALL${callIdx}-Begin`, timestamp: start }
          });
        }

        // Build 8-line / 13-column Waveform CSV for this bead
        const cMin = entry.subCurMin ?? robot.currentMin ?? 210;
        const cMax = entry.subCurMax ?? robot.currentMax ?? 240;
        const vMin = entry.subVoltMin ?? robot.voltageMin ?? 23.5;
        const vMax = entry.subVoltMax ?? robot.voltageMax ?? 26.0;
        const wMin = entry.subWireMin ?? robot.wireFeedMin ?? 7.0;
        const wMax = entry.subWireMax ?? robot.wireFeedMax ?? 8.5;
        const spMin = entry.subSpeedMin ?? robot.travelSpeedMin ?? 415;
        const spMax = entry.subSpeedMax ?? robot.travelSpeedMax ?? 425;
        const beadTravelSpeed =
          runBeadTravelSpeedRef.current[`${stageId}::${partSerial}`]?.[entry.globalIdx] ??
          Math.round((spMin + spMax) / 2);
        const wf = buildWaveformCsv(
          ctrlSN,
          workSN,
          {
            beadNumber: entry.beadNoInSub,
            subProgramName: entry.subProgName,
            programName: robot.weldProgram || cellProgram?.id || 'PROG_1',
            targetCurrent: Math.round((cMin + cMax) / 2),
            targetVoltage: Number(((vMin + vMax) / 2).toFixed(1)),
            wireFeedRate: Number(((wMin + wMax) / 2).toFixed(1)),
            travelSpeed: beadTravelSpeed,
            durationSeconds: entry.secondsPerBead,
          },
          start,
          end
        );

        extraReports.push({
          ...weldevReport,
          id: `WF-${Date.now()}-${ctrlSN}-${entry.globalIdx}`,
          filename: wf.fileName,
          fileType: 'WAVEFORM',
          controllerSN: ctrlSN,
          partSerial,
          csvContent: wf.content,
        });
      });

      if (activeSub) {
        opEvents.push({
          eventCode: 'Called program normal termination',
          opts: { workSN, program: activeSub, runningOnPosition: `CALL${callIdx}-Begin`, logPosition: `CALL${callIdx}-End`, timestamp: now }
        });
      }

      opEvents.push({
        eventCode: 'Program normal termination',
        opts: {
          workSN,
          program: 'MASTER',
          runningOnPosition: 'Begin',
          logPosition: 'End',
          runningTime: Number((totalCycleMs / 1000).toFixed(1)),
          arcOnTime: Number(totalArcSec.toFixed(1)),
          powerOnTime: Number((totalCycleMs / 1000).toFixed(1)),
          timestamp: now,
        }
      });

      const oprevContent = buildOprevlogCsv(ctrlSN, opEvents);
      extraReports.push({
        ...weldevReport,
        id: `OP-${Date.now()}-${ctrlSN}`,
        filename: buildOprevlogFilename(now),
        fileType: 'OPREVLOG',
        controllerSN: ctrlSN,
        partSerial,
        csvContent: oprevContent,
      });
    }

    return extraReports;
  };

  const generateAndRegisterCsv = (stageId: string, partSerial: string) => {
    // Only generate welding CSV reports for actual robotic welding cells (not LD-01 or UL-01 transfer stations)
    const isWeldingCell = cellsRef.current.some(c => c.id === stageId);
    if (!isWeldingCell) return;

    const runKey = `${stageId}::${partSerial}`;
    if (runWorkSnFailedRef.current[runKey]) return;

    const report = generateStageCsv(stageId, partSerial);
    const extraReports = generateStageOprevAndWaveforms(stageId, partSerial, report);
    if (extraReports.length === 0) return;
    const allReports = [report, ...extraReports];

    // Save OPREVLOG and Waveform files to backend/data/csv-output/<controllerSN>/
    extraReports.forEach(r => {
      if (!r.controllerSN) return;
      fetch('/api/csv-output/save-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          controllerSN: r.controllerSN,
          fileName: r.filename,
          content: r.csvContent,
          cellId: stageId,
        }),
      }).catch(err => {
        showToast(`Failed to save ${r.filename}: ${err?.message || 'backend unreachable'}`);
      });
    });

    setLatestGeneratedCsv(report);
    setCsvHistory(prev => [...allReports, ...prev].slice(0, 50));
    (window as any).__factoryDesignerCsvReports = allReports;
    setIsCsvWidgetDismissed(false);

    if (autoDownloadCsvRef.current) {
      allReports.forEach(r => triggerDownloadCsv(r.filename, r.csvContent));
      showToast(`Cell ${report.stageName} run completed! CSVs downloaded.`);
    } else {
      showToast(`Cell ${report.stageName} run completed! CSV ready in Live Raw Data panel.`);
    }

    // Clear per-run caches so the next completed part always allocates a fresh Work S/N
    delete runWorkSnMapRef.current[runKey];
    delete runWorkSnFailedRef.current[runKey];
    delete runBeadTravelSpeedRef.current[runKey];
  };

  // Fault management helper: Trips or clears an interlock fault on a cell
  const handleToggleCellFault = (cellId: string, customReason?: string) => {
    setCellFaults(prev => {
      const isCurrentlyFaulted = !!prev[cellId];
      if (isCurrentlyFaulted) {
        // Clear fault
        const next = { ...prev };
        delete next[cellId];
        const cellName = cells.find(c => c.id === cellId)?.name || cellId;
        showToast(`Cleared fault on ${cellName}. Ready to resume.`);
        setLiveEventRows(old => [
          ...old.slice(-25),
          `[${new Date().toLocaleTimeString()}] [FAULT CLEARED] ${cellName} restored to Ready state.`
        ]);
        return next;
      } else {
        // Trip fault
        const reason = customReason || 'Wire Feed Jam Alarm (E-STOP)';
        const cellName = cells.find(c => c.id === cellId)?.name || cellId;
        showToast(`[FAULT TRIPPED] ${cellName}: ${reason}`);
        setLiveEventRows(old => [
          ...old.slice(-25),
          `[${new Date().toLocaleTimeString()}] [ALARM TRIPPED] ${cellName} faulted: ${reason}`
        ]);
        const cellRobots = placedComponentsRef.current.filter(p => p.cellId === cellId && p.category === 'robot');
        if (cellRobots.length > 0 && dataGenOprevLogRef.current) {
          const primaryRobot = cellRobots[0];
          const ctrlSN = primaryRobot.controllerSerialNumber || controllerSerialForRobot(primaryRobot.id);
          const faultWorkSN = runWorkSnMapRef.current[`${cellId}::${activePartSerialRef.current}`]?.[ctrlSN];
          if (faultWorkSN) {
            const faultRow = buildOprevlogRow('Program forced termination', {
              workSN: faultWorkSN,
              program: 'MASTER',
              error: reason,
              runningOnPosition: 'Begin',
              logPosition: 'End',
            });
            setLiveOprevRows(old => {
              const title = old[0]?.startsWith('Panasonic Operation Event Log') ? old[0] : buildOprevlogTitleLine(ctrlSN);
              return [title, OPREVLOG_HEADER, ...old.slice(2).slice(-30), faultRow];
            });
          }
        }
        // If this cell or route is actively running, halt execution immediately!
        setIsRouteRunning(false);
        return { ...prev, [cellId]: reason };
      }
    });
  };

  // Interlock Helper: Checks whether a welding cell has both a robot and a fixture assigned
  const checkCellEquipment = (cellId: string, comps: PlacedComponent[] = placedComponentsRef.current) => {
    const robots = comps.filter(p => p.cellId === cellId && (p.category === 'robot' || (p.type && p.type.toLowerCase().includes('robot'))));
    const fixtures = comps.filter(p => p.cellId === cellId && (p.category === 'fixture' || (p.type && (p.type.toLowerCase().includes('fixture') || p.type.toLowerCase().includes('clamp')))));

    const hasRobots = robots.length > 0;
    const hasFixtures = fixtures.length > 0;

    if (!hasRobots && !hasFixtures) {
      return { ok: false, reason: 'missing both an assigned robot and fixture' };
    }
    if (!hasRobots) {
      return { ok: false, reason: 'missing an assigned robot' };
    }
    if (!hasFixtures) {
      return { ok: false, reason: 'missing an assigned fixture' };
    }
    return { ok: true, reason: '' };
  };

  // Start full route execution
  const handleStartRoute = async () => {
    // 1. Check if starting stage or active stage has a fault
    const startingStageId = routingSequence[activeRouteStepIndex] || cells[0]?.id;
    if (startingStageId && cellFaults[startingStageId]) {
      showToast(`Cannot start: Cell ${startingStageId} has an unresolved fault (${cellFaults[startingStageId]}). Clear it first.`);
      return;
    }

    // 2. Interlock Check: Ensure at least one welding cell on the line is equipped with both robot & fixture
    const weldingStages = routingSequence.filter(stageId => cells.some(c => c.id === stageId));
    const equippedStages = weldingStages.filter(stageId => checkCellEquipment(stageId, placedComponents).ok);

    if (weldingStages.length > 0 && equippedStages.length === 0) {
      showToast('Cannot start: No cells have robots and fixtures assigned. Please add equipment to at least 1 cell.');
      if (dataGenEventLogRef.current) {
        setLiveEventRows(old => [
          ...old.slice(-25),
          `[${new Date().toLocaleTimeString()}] [INTERLOCK BLOCKED] Production start aborted: No cells on the line have robots and fixtures assigned.`
        ]);
      }
      return;
    }

    setSingleRunningCellId(null);
    setIsCycleFinished(false);
    lastLoggedMilestoneRef.current = '';
    loggedBeadIndicesRef.current.clear();
    const partSerial = `${partPrefix}-${startNo}`;
    const effectivePartSerial = (activeRouteStepIndex >= routingSequence.length - 1 && stepProgressPct >= 100) || stepProgressPct >= 100
      ? partSerial
      : activePartSerial;
    const firstStage = (activeRouteStepIndex >= routingSequence.length - 1 && stepProgressPct >= 100)
      ? routingSequence[0]
      : (routingSequence[activeRouteStepIndex] || cells[0]?.id);

    if (firstStage && cells.some(c => c.id === firstStage)) {
      const firstKey = `${firstStage}::${effectivePartSerial}`;
      delete runWorkSnMapRef.current[firstKey];
      delete runWorkSnFailedRef.current[firstKey];
      const ok = await allocateWorkSnsForCellRun(firstStage, effectivePartSerial);
      if (!ok) return;
    }

    if (activeRouteStepIndex >= routingSequence.length - 1 && stepProgressPct >= 100) {
      setActiveRouteStepIndex(0);
      stepProgressPctRef.current = 0;
      setStepProgressPct(0);
      setCompletedCellIds([]);
      setActivePartSerial(partSerial);
    } else if (stepProgressPct >= 100) {
      stepProgressPctRef.current = 0;
      setStepProgressPct(0);
      setCompletedCellIds([]);
      setActivePartSerial(partSerial);
    }
    setIsRouteRunning(true);
    setIsBottomCollapsed(true);
    showToast('Started production route in sequence. Cells will run in order and stop automatically when all complete.');
  };

  // Start single cell execution
  const handleRunSingleCell = async (cellId: string) => {
    if (cellFaults[cellId]) {
      showToast(`Cannot run ${cellId}: Unresolved fault (${cellFaults[cellId]}). Clear it first.`);
      return;
    }
    const targetCell = cells.find(c => c.id === cellId);
    const cellName = targetCell?.name || cellId;

    // Interlock Check: Cell must have BOTH robot and fixture assigned!
    const equipCheck = checkCellEquipment(cellId, placedComponents);
    if (!equipCheck.ok) {
      showToast(`[INTERLOCK BLOCKED] ${cellName} cannot run: ${equipCheck.reason}! Assign at least 1 robot and 1 fixture.`);
      if (dataGenEventLogRef.current) {
        setLiveEventRows(old => [
          ...old.slice(-25),
          `[${new Date().toLocaleTimeString()}] [INTERLOCK BLOCKED] ${cellName} run blocked: ${equipCheck.reason}. Requires at least 1 robot and 1 fixture.`
        ]);
      }
      return;
    }

    const partSerial = activePartSerialRef.current;
    const runKey = `${cellId}::${partSerial}`;
    delete runWorkSnMapRef.current[runKey];
    delete runWorkSnFailedRef.current[runKey];
    const ok = await allocateWorkSnsForCellRun(cellId, partSerial);
    if (!ok) return;

    setSingleRunningCellId(cellId);
    setCompletedCellIds(prev => prev.filter(id => id !== cellId));
    setIsCycleFinished(false);
    lastLoggedMilestoneRef.current = '';
    loggedBeadIndicesRef.current.clear();
    lastBeadTorchOffRef.current = {};
    stepProgressPctRef.current = 0;
    setStepProgressPct(0);
    setIsRouteRunning(true);
    setIsBottomCollapsed(true);
    showToast(`Started ${cellName}. Will automatically stop when 100% done.`);
  };

  // Route & Cell Execution Loop (Sequentially advances, blocks on fault, stops automatically when all complete)
  useEffect(() => {
    if (!isRouteRunning) return;

    const intervalMs = 60;
    let lastTickTime = performance.now();
    const timer = setInterval(() => {
      const nowPerf = performance.now();
      const elapsedMs = Math.min(500, Math.max(0, nowPerf - lastTickTime));
      lastTickTime = nowPerf;

      // 1. Immediate Safety Check: Is the currently executing stage faulted?
      const currentStageId = singleRunningCellIdRef.current || routingSequenceRef.current[activeRouteStepIndexRef.current];
      if (currentStageId && cellFaultsRef.current[currentStageId]) {
        setIsRouteRunning(false);
        const cellObj = cellsRef.current.find(c => c.id === currentStageId);
        const cellName = cellObj?.name || currentStageId;
        const faultReason = cellFaultsRef.current[currentStageId];
        showToast(`[SAFETY INTERLOCK] Fault in ${cellName} (${faultReason})! Welding halted. Cannot advance.`);
        if (dataGenEventLogRef.current) {
          setLiveEventRows(old => [
            ...old.slice(-25),
            `[${new Date().toLocaleTimeString()}] [SAFETY HALT] ${cellName} faulted: ${faultReason}. Sequence cannot proceed to next cell.`
          ]);
        }
        return;
      }

      const prev = stepProgressPctRef.current;
      const partSerial = activePartSerialRef.current;
      const isWeldingCell = cellsRef.current.some(c => c.id === currentStageId);

      // 2. Interlock Equipment Check: Welding cell cannot run without both a robot and a fixture
      if (isWeldingCell) {
        const equipCheck = checkCellEquipment(currentStageId, placedComponentsRef.current);
        if (!equipCheck.ok) {
          const cellObj = cellsRef.current.find(c => c.id === currentStageId);
          const cellName = cellObj?.name || currentStageId;

          if (singleRunningCellIdRef.current) {
            // In single cell run mode, empty cell cannot execute
            setIsRouteRunning(false);
            setSingleRunningCellId(null);
            showToast(`[INTERLOCK] ${cellName} cannot run: ${equipCheck.reason}!`);
            if (dataGenEventLogRef.current) {
              setLiveEventRows(old => [
                ...old.slice(-25),
                `[${new Date().toLocaleTimeString()}] [INTERLOCK] ${cellName} single-cell run halted: ${equipCheck.reason}.`
              ]);
            }
            return;
          }

          // In route sequence mode: DO NOT RUN the empty cell! Bypass it and proceed to next stage immediately
          if (dataGenEventLogRef.current) {
            setLiveEventRows(old => [
              ...old.slice(-25),
              `[${new Date().toLocaleTimeString()}] [BYPASS] ${cellName} is empty (${equipCheck.reason}) — skipped in sequence.`
            ]);
          }

          const currentIdx = activeRouteStepIndexRef.current;
          const nextIdx = currentIdx + 1;
          if (nextIdx >= routingSequenceRef.current.length) {
            // Reached final stage in route
            setIsRouteRunning(false);
            setIsCycleFinished(true);
            setCompletedPartsCount(c => c + 1);
            stepProgressPctRef.current = 100;
            setStepProgressPct(100);
            return;
          }

          // Advance immediately past this empty cell!
          setActiveRouteStepIndex(nextIdx);
          stepProgressPctRef.current = 0;
          setStepProgressPct(0);
          lastLoggedMilestoneRef.current = '';
          loggedBeadIndicesRef.current.clear();
          return;
        }
      }

      // Material handling station event logging at start
      if (!isWeldingCell && prev === 0 && lastLoggedMilestoneRef.current !== `${currentStageId}-start`) {
        lastLoggedMilestoneRef.current = `${currentStageId}-start`;
        if (dataGenEventLogRef.current) {
          const actionText = currentStageId === 'LD-01' ? 'Workpiece infeed clamped & indexed' : 'Workpiece received from final cell for unload';
          setLiveEventRows(old => [
            ...old.slice(-25),
            `[${new Date().toLocaleTimeString()}] [${currentStageId}] ${actionText} (${partSerial}).`
          ]);
        }
      }

      // Welding Cell Milestones: program-driven bead execution
      if (isWeldingCell) {
        const cellRobots = placedComponentsRef.current.filter(
          p => p.cellId === currentStageId && p.category === 'robot'
        );

        if (cellRobots.length === 0) {
          const noWeldWarnKey = `${currentStageId}-no-weld-robot-warn-${partSerial}`;
          if (!loggedBeadIndicesRef.current.has(noWeldWarnKey)) {
            loggedBeadIndicesRef.current.add(noWeldWarnKey);
            if (dataGenEventLogRef.current) {
              setLiveEventRows(old => [
                ...old.slice(-25),
                `[${currentStageId}] No welding robot assigned: no weld data generated`
              ]);
            }
          }
        } else {
          const primaryRobot = cellRobots[0];
          const stageCell = cellsRef.current.find(c => c.id === currentStageId);
          const cellProg = stageCell?.programs?.[0];
          const prog = primaryRobot.weldProgram || cellProg?.id || `PRG-${primaryRobot.id.replace('-', '')}-001`;

          const programBeads = buildProgramBeadList(cellProg);
          const hasProgramBeads = programBeads.length > 0;

          let flatBeads: ProgramBeadEntry[] = programBeads;
          if (!hasProgramBeads) {
            // Fallback: use robot's beadConfig when cell has no programs
            const robotBeadConfig = primaryRobot.beadConfig || getDefaultBeadConfig(primaryRobot.id);
            const fallbackBeads: BeadItem[] = (robotBeadConfig.beads && robotBeadConfig.beads.length > 0)
              ? robotBeadConfig.beads
              : [
                { id: 'b-1', beadNumber: 1, name: 'Bead 1' },
                { id: 'b-2', beadNumber: 2, name: 'Bead 2' }
              ];
            const defaultSpb = 4.0;
            let cumSec = 0;
            flatBeads = fallbackBeads.map((bead, i) => {
              cumSec += defaultSpb;
              return {
                globalIdx: i,
                beadNoInSub: bead.beadNumber || (i + 1),
                subProgName: primaryRobot.subProgramName || cellProg?.subPrograms?.[0]?.name || 'SUB_1',
                secondsPerBead: defaultSpb,
                isFirstOfSub: i === 0,
                cumulativeSec: cumSec,
              };
            });
          }

          const totalBeads = flatBeads.length;
          if (totalBeads === 0) return;

          // Total cycle duration = sum of all bead secondsPerBead
          const totalCycleSec = flatBeads[totalBeads - 1].cumulativeSec;
          const elapsedSec = (prev / 100) * totalCycleSec;

          // Check each bead: fires when elapsed simulated seconds >= its cumulative seconds
          flatBeads.forEach((entry, bIdx) => {
            const isFinalBead = bIdx === totalBeads - 1;
            const shouldTrigger = isFinalBead
              ? prev >= 100
              : elapsedSec >= entry.cumulativeSec - 1e-6;

            if (shouldTrigger) {
              const milestoneKey = `${currentStageId}-bead-sub${entry.subProgName}-b${entry.beadNoInSub}-g${bIdx}-${partSerial}`;
              if (!loggedBeadIndicesRef.current.has(milestoneKey)) {
                loggedBeadIndicesRef.current.add(milestoneKey);
                const timeStr = toLocalDateTime();

                // Executing robot cycles across cell robots
                const executingRobot = cellRobots[bIdx % cellRobots.length] || primaryRobot;
                const robot = executingRobot.id;

                // Weld parameter ranges: sub-program overrides robot, robot overrides defaults
                const curMin = entry.subCurMin ?? executingRobot.currentMin ?? 210;
                const curMax = entry.subCurMax ?? executingRobot.currentMax ?? 240;
                const vMin = entry.subVoltMin ?? executingRobot.voltageMin ?? 23.5;
                const vMax = entry.subVoltMax ?? executingRobot.voltageMax ?? 26.0;
                const wfMin = entry.subWireMin ?? executingRobot.wireFeedMin ?? 7.0;
                const wfMax = entry.subWireMax ?? executingRobot.wireFeedMax ?? 8.5;
                const spMin = entry.subSpeedMin ?? executingRobot.travelSpeedMin ?? 415;
                const spMax = entry.subSpeedMax ?? executingRobot.travelSpeedMax ?? 425;

                const currentA = Math.floor(curMin + Math.random() * (curMax - curMin + 1));
                const voltageV = (vMin + Math.random() * (vMax - vMin)).toFixed(1);
                const wireFeed = (wfMin + Math.random() * (wfMax - wfMin)).toFixed(1);
                const beadTravelSpeed = Math.floor(spMin + Math.random() * (spMax - spMin + 1));
                const runKey = `${currentStageId}::${partSerial}`;
                if (!runBeadTravelSpeedRef.current[runKey]) {
                  runBeadTravelSpeedRef.current[runKey] = {};
                }
                runBeadTravelSpeedRef.current[runKey][bIdx] = beadTravelSpeed;
                const weldSpeedMMin = computeWeldSpeedMMin(beadTravelSpeed);
                const arcDurationSec = hasProgramBeads
                  ? entry.secondsPerBead
                  : Number(((executingRobot.arcTimeMin ?? 12.0) + Math.random() * ((executingRobot.arcTimeMax ?? 13.0) - (executingRobot.arcTimeMin ?? 12.0))).toFixed(2)) || 4.0;

                if (dataGenWeldLogRef.current) {
                  const now = new Date();
                  const subKey = `${currentStageId}-${entry.subProgName}-${partSerial}`;
                  const prevOff = !entry.isFirstOfSub ? lastBeadTorchOffRef.current[subKey] : undefined;
                  const torchOnDate = prevOff ?? new Date(now.getTime() - Math.round(arcDurationSec * 1000));
                  const torchOffDate = prevOff
                    ? new Date(torchOnDate.getTime() + Math.round(arcDurationSec * 1000))
                    : now;
                  lastBeadTorchOffRef.current[subKey] = torchOffDate;
                  const ctrlSN = executingRobot.controllerSerialNumber || controllerSerialForRobot(executingRobot.id);
                  const runKey = `${currentStageId}::${partSerial}`;
                  const numericWorkSN = runWorkSnMapRef.current[runKey]?.[ctrlSN];
                  if (numericWorkSN && !runWorkSnFailedRef.current[runKey]) {
                    const beadNum = entry.beadNoInSub;
                    const pStart = `P${String(beadNum * 2 + 3).padStart(3, '0')}`;
                    const pEnd = `P${String(beadNum * 2 + 4).padStart(3, '0')}`;
                    const curWire = Number(wireOdometerRef.current.toFixed(2));
                    const wireDelta = Number(((arcDurationSec * parseFloat(wireFeed)) / 60).toFixed(2));
                    const endWire = Number((curWire + wireDelta).toFixed(2));
                    wireOdometerRef.current = endWire;
                    const curDev = Number((Math.abs(currentA - curMin) * 0.1 + 1.4).toFixed(1));
                    const voltDev = Number((Math.abs(parseFloat(voltageV) - vMin) * 0.1 + 0.2).toFixed(1));
                    // "Touch start" on the first bead of EACH sub-program
                    const touchMarker = entry.isFirstOfSub ? 'Touch start' : 'None';

                    const oemRow = [
                      torchOffDate.getFullYear(), torchOffDate.getMonth() + 1, torchOffDate.getDate(), torchOffDate.getHours(), torchOffDate.getMinutes(), torchOffDate.getSeconds(),
                      numericWorkSN,
                      beadNum,
                      torchOnDate.getFullYear(), torchOnDate.getMonth() + 1, torchOnDate.getDate(), torchOnDate.getHours(), torchOnDate.getMinutes(), torchOnDate.getSeconds(),
                      torchOffDate.getFullYear(), torchOffDate.getMonth() + 1, torchOffDate.getDate(), torchOffDate.getHours(), torchOffDate.getMinutes(), torchOffDate.getSeconds(),
                      0,
                      entry.subProgName,
                      `Bead #${beadNum} (${entry.subProgName} pass ${beadNum})`,
                      pStart, 'Torch In', pEnd, 'Torch Out',
                      'None',
                      currentA, 0, voltageV, weldSpeedMMin,
                      currentA, voltageV, Math.floor(62 + Math.random() * 6), 0, 0.32, wireFeed,
                      touchMarker, arcDurationSec.toFixed(1), arcDurationSec.toFixed(1),
                      curWire, 0.00, 0.00, 0.00, 0.00,
                      endWire, 0.00, 0.00, 0.00, 0.00,
                      curWire, 0.00, 0.00, 0.00, 0.00,
                      endWire, 0.00, 0.00, 0.00, 0.00,
                      0, 0,
                      'None', 'None', 'None', 'None', 'None',
                      curDev, voltDev, 2, 0, 0.02, 0.0,
                      Number((curDev * 0.9).toFixed(1)), Number((voltDev * 0.9).toFixed(1)), 1, 0, 0.01, 0.0,
                      15.0, -15.0, 2.0, -2.0, 10, -10, 0.0, 0.0,
                      15.0, -15.0, 2.0, -2.0, 10, -10, 0.0, 0.0,
                      'robot', 'N/A', 1, 'DC', 'STD', 'Steel', 'SP-MAG2(80:20)', 'Invalid', 'STD', '1.0mm', '15mm', 0, 'None'
                    ].join(',');

                    setLiveWeldRows(old => {
                      const header0 = old[0] || PANASONIC_OEM_HEADER_0;
                      const header1 = old[1] || PANASONIC_OEM_HEADER_1;
                      const dataRows = old.slice(2);
                      return [header0, header1, ...dataRows.slice(-30), oemRow];
                    });

                    // Asynchronously save to backend
                    fetch('/api/csv-output/append-raw', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        controllerSN: ctrlSN,
                        cellId: currentStageId,
                        workSN: numericWorkSN,
                        row: oemRow
                      })
                    }).catch(() => { });
                  }
                }

                if (dataGenEventLogRef.current) {
                  const finishMsg = isFinalBead
                    ? `${entry.subProgName} Bead #${entry.beadNoInSub} completed by ${robot}: ${currentA}A / ${voltageV}V. Cell operation finished: PASS.`
                    : `${entry.subProgName} Bead #${entry.beadNoInSub} completed by ${robot}: ${currentA}A / ${voltageV}V (${prog})`;
                  setLiveEventRows(old => [
                    ...old.slice(-25),
                    `[${timeStr.slice(11, 19)}] [${currentStageId}] ${finishMsg}`
                  ]);
                }
              }
            }
          });
        }
      }

      // Check if current stage has reached 100% completion
      if (prev >= 100) {
        // Milestone: Stage Completion telemetry for welding cell
        const milestoneKey = `${currentStageId}-done-${partSerial}`;
        if (isWeldingCell && lastLoggedMilestoneRef.current !== milestoneKey) {
          lastLoggedMilestoneRef.current = milestoneKey;

          const cellRobots = placedComponentsRef.current.filter(
            p => p.cellId === currentStageId && p.category === 'robot'
          );

          if (cellRobots.length > 0 && dataGenOprevLogRef.current) {
            const primaryRobot = cellRobots[0];
            const ctrlSN = primaryRobot.controllerSerialNumber || controllerSerialForRobot(primaryRobot.id);
            const workSN = runWorkSnMapRef.current[`${currentStageId}::${partSerial}`]?.[ctrlSN];
            if (workSN) {
              const stageCell = cellsRef.current.find(c => c.id === currentStageId);
              const programBeads = buildProgramBeadList(stageCell?.programs?.[0]);
              const cycleTimeNum = programBeads.length > 0
                ? Number(programBeads[programBeads.length - 1].cumulativeSec.toFixed(1))
                : Number((primaryRobot.cycleTimeMin ?? 48).toFixed(1));
              const opLine = buildOprevlogRow('Program normal termination', {
                workSN,
                program: 'MASTER',
                runningOnPosition: 'Begin',
                logPosition: 'End',
                runningTime: cycleTimeNum,
                arcOnTime: cycleTimeNum,
                powerOnTime: cycleTimeNum,
              });
              setLiveOprevRows(old => {
                const title = old[0]?.startsWith('Panasonic Operation Event Log') ? old[0] : buildOprevlogTitleLine(ctrlSN);
                const header = OPREVLOG_HEADER;
                const dataRows = old.slice(2);
                return [title, header, ...dataRows.slice(-30), opLine];
              });
            }
          }

          if (cellRobots.length > 0) {
            generateAndRegisterCsv(currentStageId, partSerial);
          }
        } else if (!isWeldingCell && lastLoggedMilestoneRef.current !== `${currentStageId}-done`) {
          lastLoggedMilestoneRef.current = `${currentStageId}-done`;
          if (dataGenEventLogRef.current) {
            const finishText = currentStageId === 'LD-01' ? 'Workpiece infeed transfer complete -> C1' : 'Workpiece unloaded to finished bin -> PASS';
            setLiveEventRows(old => [
              ...old.slice(-25),
              `[${new Date().toLocaleTimeString()}] [${currentStageId}] ${finishText}`
            ]);
          }
        }

        // Case A: Running single cell mode -> AUTOMATICALLY STOP WHEN 100% DONE
        if (singleRunningCellIdRef.current) {
          const finishedCellId = singleRunningCellIdRef.current;
          setIsRouteRunning(false);
          setSingleRunningCellId(null);
          setIsCycleFinished(false);
          setCompletedCellIds(prev => Array.from(new Set([...prev, finishedCellId])));
          setCompletedPartsCount(c => c + 1);
          stepProgressPctRef.current = 100;
          setStepProgressPct(100);
          showToast(`Cell ${finishedCellId} reached 100%! Automatically stopped.`);
          return;
        }

        // Case B: Running route mode in sequence order:
        const currentIdx = activeRouteStepIndexRef.current;
        const nextIdx = currentIdx + 1;

        // Mark current stage cell as completed
        if (isWeldingCell) {
          setCompletedCellIds(prev => Array.from(new Set([...prev, currentStageId])));
        }

        // Check if ALL cells in the sequence have completed:
        if (nextIdx >= routingSequenceRef.current.length) {
          // Reached final stage in route (100% Done for all cells) -> AUTOMATICALLY STOP
          setIsRouteRunning(false);
          setIsCycleFinished(true);
          setCompletedPartsCount(c => c + 1);
          setCompletedCellIds(prev => Array.from(new Set([...prev, ...cells.map(c => c.id)])));
          stepProgressPctRef.current = 100;
          setStepProgressPct(100);
          showToast(`All cells completed welding in sequence! Line stopped automatically.`);
          if (dataGenEventLogRef.current) {
            setLiveEventRows(old => [
              ...old.slice(-25),
              `[${new Date().toLocaleTimeString()}] [LINE COMPLETE] All cells completed welding in sequence. Process stopped automatically.`
            ]);
          }
          return;
        }

        // Check: IF THERE IS ANY FAULT IN NEXT CELL OR IN CURRENT CELL -> DO NOT GO TO ANOTHER CELL!
        const nextStageId = routingSequenceRef.current[nextIdx];
        if (nextStageId && cellFaultsRef.current[nextStageId]) {
          // Next cell has a fault! Halt sequence immediately, do NOT advance!
          setIsRouteRunning(false);
          const nextCellObj = cellsRef.current.find(c => c.id === nextStageId);
          const nextCellName = nextCellObj?.name || nextStageId;
          const faultReason = cellFaultsRef.current[nextStageId];
          showToast(`[INTERLOCK TRIP] Next cell ${nextCellName} has an active fault (${faultReason})! Sequence halted.`);
          if (dataGenEventLogRef.current) {
            setLiveEventRows(old => [
              ...old.slice(-25),
              `[${new Date().toLocaleTimeString()}] [INTERLOCK BLOCKED] Cannot advance to ${nextCellName}: Unresolved fault (${faultReason}). Line halted.`
            ]);
          }
          stepProgressPctRef.current = 100;
          setStepProgressPct(100);
          return;
        }

        // Also check: If current cell has a fault that just triggered:
        if (currentStageId && cellFaultsRef.current[currentStageId]) {
          setIsRouteRunning(false);
          stepProgressPctRef.current = 100;
          setStepProgressPct(100);
          return;
        }

        // Clean sequence transition: cell1 completed -> go to next cell2!
        if (nextStageId && cellsRef.current.some(c => c.id === nextStageId)) {
          const nextKey = `${nextStageId}::${partSerial}`;
          delete runWorkSnMapRef.current[nextKey];
          delete runWorkSnFailedRef.current[nextKey];
          void allocateWorkSnsForCellRun(nextStageId, partSerial);
        }
        setActiveRouteStepIndex(nextIdx);
        stepProgressPctRef.current = 0;
        setStepProgressPct(0);
        lastLoggedMilestoneRef.current = '';
        loggedBeadIndicesRef.current.clear();
        lastBeadTorchOffRef.current = {};
        const nextCellObj = cellsRef.current.find(c => c.id === nextStageId);
        const nextCellName = nextCellObj?.name || nextStageId;
        if (dataGenEventLogRef.current) {
          setLiveEventRows(old => [
            ...old.slice(-25),
            `[${new Date().toLocaleTimeString()}] [SEQUENCE] Stage ${currentIdx + 1} completed. Advanced to next cell: ${nextCellName}.`
          ]);
        }
        return;
      }

      // Normal progress increment:
      // Material handling stations (LD-01, UL-01) advance faster since they are quick infeed/outfeed transfers
      let increment = (isWeldingCell ? 2 : 4) * (elapsedMs / 60);
      if (isWeldingCell) {
        const activeCell = cellsRef.current.find(c => c.id === currentStageId);
        const progBeads = buildProgramBeadList(activeCell?.programs?.[0]);
        if (progBeads.length > 0) {
          const totalCycleSec = progBeads[progBeads.length - 1].cumulativeSec;
          if (totalCycleSec > 0) {
            increment = ((elapsedMs / 1000) / totalCycleSec) * 100;
          }
        }
      }
      const nextPct = Math.min(100, prev + increment);
      stepProgressPctRef.current = nextPct;
      setStepProgressPct(nextPct);
    }, intervalMs);

    return () => clearInterval(timer);
  }, [isRouteRunning]);

  // Update cell statuses based on route execution & faults
  const effectiveCellStatuses = useMemo(() => {
    const statusMap: Record<string, 'Ready' | 'Running' | 'Idle' | 'Completed' | 'Error'> = {};
    cells.forEach(c => {
      // 1. If cell has an active fault, status is Error
      if (cellFaults[c.id]) {
        statusMap[c.id] = 'Error';
        return;
      }

      // 2. Interlock check: If cell is missing robot or fixture, it does not run and cannot be completed
      const isEquipped = checkCellEquipment(c.id, placedComponents).ok;
      if (!isEquipped) {
        statusMap[c.id] = isRouteRunning ? 'Idle' : 'Ready';
        return;
      }

      // 3. If running and this is the active stage
      if (isRouteRunning && currentRunningStageId === c.id) {
        statusMap[c.id] = 'Running';
      } else if (completedCellIds.includes(c.id)) {
        statusMap[c.id] = 'Completed';
      } else if (!isRouteRunning) {
        statusMap[c.id] = 'Ready';
      } else {
        const cellStepIdx = routingSequence.indexOf(c.id);
        if (cellStepIdx !== -1 && cellStepIdx < activeRouteStepIndex) {
          statusMap[c.id] = 'Completed';
        } else {
          statusMap[c.id] = 'Idle';
        }
      }
    });
    return statusMap;
  }, [cells, isRouteRunning, currentRunningStageId, routingSequence, activeRouteStepIndex, isCycleFinished, singleRunningCellId, cellFaults, placedComponents, completedCellIds]);

  /* ── 4. Interactive Canvas Controls ── */
  const [selectedId, setSelectedId] = useState<string | null>('C1');
  const [zoom, setZoom] = useState<number>(1.0);
  const [sidebarExpanded, setSidebarExpanded] = useState<{ robots: boolean; fixtures: boolean; stations: boolean; routing: boolean; simulation: boolean }>({
    robots: false,
    fixtures: false,
    stations: false,
    routing: true,
    simulation: true
  });

  // Custom Component Creation / Edit Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [modalCategory, setModalCategory] = useState<'robot' | 'fixture'>('robot');
  const [editingComponent, setEditingComponent] = useState<ComponentDef | null>(null);
  const [newCompName, setNewCompName] = useState('');
  const [newCompModel, setNewCompModel] = useState('');
  const [newCompDesc, setNewCompDesc] = useState('');

  // Toast Notification
  const [toast, setToast] = useState<{ type: 'success' | 'info'; text: string } | null>(null);
  const showToast = (text: string, type: 'success' | 'info' = 'success') => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3000);
  };

  // Canvas Reference & Dragging state for free floor components & cells
  const canvasRef = useRef<HTMLDivElement>(null);

  // Auto-fit canvas view to screen on mount if canvas width is constrained
  useEffect(() => {
    if (canvasRef.current) {
      const availableW = canvasRef.current.clientWidth - 32;
      if (availableW < 990 && availableW > 300) {
        const fitScale = Math.min(1.0, Math.max(0.6, Math.floor((availableW / 990) * 10) / 10));
        setZoom(fitScale);
      }
    }
  }, []);

  const [isDraggingNode, setIsDraggingNode] = useState(false);
  const [dragItemInfo, setDragItemInfo] = useState<{ id: string; isCell: boolean; startX: number; startY: number; initX: number; initY: number } | null>(null);

  /* ── 5. Helper: Selected Entity Resolution ── */
  const selectedCell = useMemo(() => cells.find(c => c.id === selectedId), [cells, selectedId]);
  const selectedComponent = useMemo(() => placedComponents.find(p => p.id === selectedId), [placedComponents, selectedId]);

  /* Synchronize properties form with selectedComponent whenever selection changes */
  useEffect(() => {
    if (selectedComponent && selectedComponent.category === 'robot') {
      const progVal = selectedComponent.weldProgram || `PROG_1`;
      setPropWeldProgram(progVal);
      setPropSubProgramName((selectedComponent as any).subProgramName || 'SUB_1');
      setPropCurrentMin(selectedComponent.currentMin ?? 210);
      setPropCurrentMax(selectedComponent.currentMax ?? 240);
      setPropVoltageMin(selectedComponent.voltageMin ?? 23.5);
      setPropVoltageMax(selectedComponent.voltageMax ?? 26.0);
      setPropWireFeedMin(selectedComponent.wireFeedMin ?? 7.0);
      setPropWireFeedMax(selectedComponent.wireFeedMax ?? 8.5);
      setPropTravelSpeedMin(selectedComponent.travelSpeedMin ?? 415);
      setPropTravelSpeedMax(selectedComponent.travelSpeedMax ?? 425);
      setPropCycleTimeMin(selectedComponent.cycleTimeMin ?? 48);
      setPropCycleTimeMax(selectedComponent.cycleTimeMax ?? 55);
      setPropSecPerBead(selectedComponent.arcTimeMin ?? 4.0);
      setPropFixtureId(selectedComponent.fixtureId || 'FX-01');
      const cfg = selectedComponent.beadConfig || getDefaultBeadConfig(selectedComponent.id);
      setPropBeadConfigName(cfg.name || 'Standard Seam Profile');
      setPropBeadPattern(cfg.pattern || 'Linear');
      setPropBeadLength(cfg.lengthMm ?? 120);
      setPropBeadSpacing(cfg.spacingMm ?? 10);
      setPropBeads(cfg.beads && cfg.beads.length > 0 ? cfg.beads : getDefaultBeadConfig(selectedComponent.id).beads);
      setSelectedBeadIndex(null);
      setEditingBeadId(null);
    }
  }, [selectedId, selectedComponent?.id]);

  const handleUpdateSelectedComponent = (updates: Partial<PlacedComponent>) => {
    if (!selectedComponent) return;
    setPlacedComponents(prev => prev.map(p => (p.id === selectedComponent.id ? { ...p, ...updates } : p)));
  };

  /* ── 6. Component Library Quick Add & Edit Handlers ── */
  const handleAddRobotQuick = () => {
    const { id, name, controllerSerialNumber } = allocateEquipmentIdentity(
      'robot',
      null,
      placedComponents,
      allRobots,
      { isNewLibraryItem: true }
    );
    const newDef: ComponentDef = {
      id,
      name,
      category: 'robot',
      type: 'Robot',
      model: 'Panasonic TM-1400',
      controllerSerialNumber: controllerSerialNumber || controllerSerialForRobot(id),
      description: '6-Axis articulated arc welding robot',
      isCustom: true
    };
    setCustomRobots(prev => [...prev, newDef]);
    showToast(`Added ${name} (${id}) to library`);
  };

  const handleAddFixtureQuick = () => {
    const { id, name } = allocateEquipmentIdentity(
      'fixture',
      null,
      placedComponents,
      allFixtures,
      { isNewLibraryItem: true }
    );
    const newDef: ComponentDef = {
      id,
      name,
      category: 'fixture',
      type: 'Fixture',
      model: 'FX-01',
      description: 'Rigid pneumatic clamp and positioning fixture',
      isCustom: true
    };
    setCustomFixtures(prev => [...prev, newDef]);
    showToast(`Added ${name} (${id}) to library`);
  };

  const handleOpenEditModal = (comp: ComponentDef) => {
    setModalCategory(comp.category === 'robot' ? 'robot' : 'fixture');
    setEditingComponent(comp);
    setNewCompName(comp.customName || comp.name || '');
    setNewCompModel(comp.model || '');
    setNewCompDesc(comp.description || '');
    setIsCreateModalOpen(true);
  };

  const handleSaveCustomComponent = (e: React.FormEvent) => {
    e.preventDefault();

    const fallbackName = editingComponent?.name || (modalCategory === 'robot' ? 'Robot' : 'Fixture');
    const trimmedName = newCompName.trim();
    const resolvedName = trimmedName || fallbackName;

    if (editingComponent) {
      // Store customName if user entered a new name (or already had a customName); clear if emptied
      const nextCustomName = trimmedName
        ? (editingComponent.customName || trimmedName !== editingComponent.name ? trimmedName : undefined)
        : undefined;

      if (modalCategory === 'robot') {
        const isDefault = DEFAULT_ROBOTS.some(d => d.id === editingComponent.id);
        if (isDefault) {
          setCustomRobots(prev => {
            const idx = prev.findIndex(r => r.id === editingComponent.id);
            const updated: ComponentDef = {
              ...editingComponent,
              name: resolvedName,
              customName: nextCustomName,
              model: newCompModel.trim() || undefined,
              description: newCompDesc.trim() || undefined,
              isCustom: true
            };
            if (idx >= 0) {
              const copy = [...prev];
              copy[idx] = updated;
              return copy;
            }
            return [...prev, updated];
          });
        } else {
          setCustomRobots(prev =>
            prev.map(r =>
              r.id === editingComponent.id
                ? {
                  ...r,
                  name: resolvedName,
                  customName: nextCustomName,
                  model: newCompModel.trim() || undefined,
                  description: newCompDesc.trim() || undefined
                }
                : r
            )
          );
        }
        showToast(`Updated robot '${resolvedName}'`);
      } else {
        const isDefault = DEFAULT_FIXTURES.some(d => d.id === editingComponent.id);
        if (isDefault) {
          setCustomFixtures(prev => {
            const idx = prev.findIndex(f => f.id === editingComponent.id);
            const updated: ComponentDef = {
              ...editingComponent,
              name: resolvedName,
              customName: nextCustomName,
              model: newCompModel.trim() || undefined,
              description: newCompDesc.trim() || undefined,
              isCustom: true
            };
            if (idx >= 0) {
              const copy = [...prev];
              copy[idx] = updated;
              return copy;
            }
            return [...prev, updated];
          });
        } else {
          setCustomFixtures(prev =>
            prev.map(f =>
              f.id === editingComponent.id
                ? {
                  ...f,
                  name: resolvedName,
                  customName: nextCustomName,
                  model: newCompModel.trim() || undefined,
                  description: newCompDesc.trim() || undefined
                }
                : f
            )
          );
        }
        showToast(`Updated fixture '${resolvedName}'`);
      }
    } else {
      const generatedId = `CUSTOM-${modalCategory.toUpperCase()}-${Date.now().toString().slice(-5)}`;
      const newDef: ComponentDef = {
        id: generatedId,
        name: resolvedName,
        category: modalCategory,
        type: modalCategory === 'robot' ? 'Robot' : 'Fixture',
        model: newCompModel.trim() || (modalCategory === 'fixture' ? generatedId : undefined),
        description: newCompDesc.trim() || undefined,
        isCustom: true
      };

      if (modalCategory === 'robot') {
        setCustomRobots(prev => [...prev, newDef]);
        showToast(`Custom Robot '${newDef.name}' added to library!`);
      } else {
        setCustomFixtures(prev => [...prev, newDef]);
        showToast(`Custom Fixture '${newDef.name}' added to library!`);
      }
    }

    setIsCreateModalOpen(false);
    setEditingComponent(null);
  };

  /* Delete Custom Robot or Fixture from Component Library */
  const handleDeleteCustomComponent = (id: string, category: 'robot' | 'fixture', name: string) => {
    if (category === 'robot') {
      setCustomRobots(prev => prev.filter(r => r.id !== id));
      setPlacedComponents(prev => prev.filter(p => p.defId !== id));
      showToast(`Deleted custom robot '${name}' from library`);
    } else {
      setCustomFixtures(prev => prev.filter(f => f.id !== id));
      setPlacedComponents(prev => prev.filter(p => p.defId !== id));
      showToast(`Deleted custom fixture '${name}' from library`);
    }
  };

  /* ── 7. Create Cell Action ── */
  const handleCreateCell = () => {
    const existingNums = cells
      .map(c => {
        const m = c.id.match(/^C(\d+)$/i);
        return m ? parseInt(m[1], 10) : 0;
      })
      .filter(n => n > 0);
    const nextNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : cells.length + 1;
    const newCellId = `C${nextNum}`;

    const maxCellX = cells.length > 0 ? Math.max(...cells.map(c => c.x + c.width)) : 100;
    const newX = maxCellX + 35;
    const newY = 20;

    const newCell: FactoryCell = {
      id: newCellId,
      name: `Cell - ${newCellId}`,
      processName: 'Welding & Assembly',
      x: newX,
      y: newY,
      width: 255,
      height: 215,
      status: 'Ready',
      programs: [{ id: `PROG_${nextNum}`, subPrograms: [{ name: 'SUB_1', beads: 3, secondsPerBead: 4 }] }]
    };

    setCells(prev => [...prev, newCell]);
    setIsCycleFinished(false);
    setCompletedCellIds(prev => prev.filter(id => id !== newCellId));

    // Position Unload Station (UL-01) after the new cell so it never overlaps
    setPlacedComponents(prev => prev.map(p => {
      if (p.id === 'UL-01') {
        return { ...p, x: newX + newCell.width + 35 };
      }
      return p;
    }));

    setRoutingSequence(prev => {
      const unloadIdx = prev.indexOf('UL-01');
      if (unloadIdx !== -1) {
        const next = [...prev];
        next.splice(unloadIdx, 0, newCellId);
        return next;
      }
      return [...prev, newCellId];
    });

    setSelectedId(newCellId);
    showToast(`Created Cell '${newCell.name}' (ID: ${newCellId})`);
  };

  /* ── 8. Drag-and-Drop: Left Sidebar onto Cell or Canvas Floor ── */
  const handleSidebarDragStart = (e: React.DragEvent, def: ComponentDef) => {
    e.dataTransfer.setData('application/json', JSON.stringify(def));
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleCanvasDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const dataStr = e.dataTransfer.getData('application/json');
    if (!dataStr) return;

    try {
      const def: ComponentDef = JSON.parse(dataStr);
      if (!canvasRef.current) return;

      const rect = canvasRef.current.getBoundingClientRect();
      const dropX = Math.round((e.clientX - rect.left) / zoom);
      const dropY = Math.round((e.clientY - rect.top) / zoom);

      // Check if dropped inside a cell boundary
      const targetCell = cells.find(
        c => dropX >= c.x && dropX <= c.x + c.width && dropY >= c.y && dropY <= c.y + c.height
      );

      if (def.category === 'station' && def.type === 'Welding Cell') {
        handleCreateCell();
        return;
      }

      // Normalize category (supports both 'robot'/'robots' and 'fixture'/'fixtures')
      const isRobot = def.category === 'robot' || (def as any).category === 'robots';
      const isFixture = def.category === 'fixture' || (def as any).category === 'fixtures';
      const normCategory: 'robot' | 'fixture' | 'station' | 'other' = isRobot ? 'robot' : isFixture ? 'fixture' : def.category;

      let newId = '';
      let newName = '';

      if (isRobot) {
        const allocated = allocateEquipmentIdentity('robot', def, placedComponents, allRobots);
        newId = allocated.id;
        newName = allocated.name;
      } else if (isFixture) {
        const allocated = allocateEquipmentIdentity('fixture', def, placedComponents, allFixtures);
        newId = allocated.id;
        newName = allocated.name;
      } else {
        const prefix = 'ST';
        const existingPrefixCounts = placedComponents.filter(p => p.id.startsWith(prefix)).length;
        newId = `${prefix}-${String(existingPrefixCounts + 1).padStart(2, '0')}`;
        newName = def.name;
      }

      // When assigned to a cell, rotation defaults to 0 and position is auto-aligned by the cell's grid layout
      const robotConfig = isRobot ? getDefaultRobotConfig(newId, targetCell?.id) : {};
      const newPlaced: PlacedComponent = {
        id: newId,
        defId: def.id,
        name: newName,
        category: normCategory,
        type: isRobot ? 'Robot' : isFixture ? 'Fixture' : def.type,
        cellId: targetCell ? targetCell.id : null,
        x: targetCell ? 0 : Math.round(dropX / 20) * 20, // Snap to 20px grid if free on floor
        y: targetCell ? 0 : Math.round(dropY / 20) * 20,
        rotation: 0, // Clean upright orientation!
        model: def.model ? def.model.replace(/kuka/gi, 'Panasonic').trim() : (isRobot ? 'Panasonic TM-1400' : isFixture ? 'FX-01' : undefined),
        ...robotConfig
      };

      setPlacedComponents(prev => [...prev, newPlaced]);
      setSelectedId(newPlaced.id);

      if (targetCell) {
        showToast(`Added ${newPlaced.name} (${newPlaced.id}) into ${targetCell.name} (Aligned)`);
      } else {
        showToast(`Placed ${newPlaced.name} (${newPlaced.id}) on floor canvas`);
      }
    } catch (err) {
      console.error('Failed to parse dropped component:', err);
    }
  };

  /* ── 9. Moving Cells or Floor Items ── */
  const handleNodeMouseDown = (e: React.MouseEvent, id: string, isCell: boolean) => {
    e.stopPropagation();
    setSelectedId(id);
    setIsDraggingNode(true);

    const initialItem = isCell
      ? cells.find(c => c.id === id)
      : placedComponents.find(p => p.id === id);

    if (initialItem) {
      setDragItemInfo({
        id,
        isCell,
        startX: e.clientX,
        startY: e.clientY,
        initX: initialItem.x,
        initY: initialItem.y
      });
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent) => {
    if (!isDraggingNode || !dragItemInfo) return;

    const deltaX = (e.clientX - dragItemInfo.startX) / zoom;
    const deltaY = (e.clientY - dragItemInfo.startY) / zoom;

    // Snap to 10px grid for clean alignment
    const newX = Math.max(10, Math.round((dragItemInfo.initX + deltaX) / 10) * 10);
    const newY = Math.max(10, Math.round((dragItemInfo.initY + deltaY) / 10) * 10);

    if (dragItemInfo.isCell) {
      setCells(prev => prev.map(c => (c.id === dragItemInfo.id ? { ...c, x: newX, y: newY } : c)));
    } else {
      // Free floor component moved
      setPlacedComponents(prev =>
        prev.map(p => {
          if (p.id !== dragItemInfo.id) return p;

          // Check if dragged into a cell
          const centerPointX = newX + 40;
          const centerPointY = newY + 35;
          const containingCell = cells.find(
            c => centerPointX >= c.x && centerPointX <= c.x + c.width && centerPointY >= c.y && centerPointY <= c.y + c.height
          );

          return {
            ...p,
            x: containingCell ? 0 : newX,
            y: containingCell ? 0 : newY,
            cellId: containingCell ? containingCell.id : null,
            rotation: 0
          };
        })
      );
    }
  };

  const handleCanvasMouseUp = () => {
    setIsDraggingNode(false);
    setDragItemInfo(null);
  };

  /* ── 10. Delete Selected Item ── */
  const handleDeleteSelected = () => {
    if (!selectedId) return;

    if (selectedCell) {
      setCells(prev => {
        const remaining = prev.filter(c => c.id !== selectedId);
        const lastCell = remaining[remaining.length - 1];
        if (lastCell) {
          setPlacedComponents(comps =>
            comps.map(p => {
              if (p.id === 'UL-01') {
                return { ...p, x: lastCell.x + lastCell.width + 35 };
              }
              if (p.cellId === selectedId) {
                return { ...p, cellId: null };
              }
              return p;
            })
          );
        } else {
          setPlacedComponents(comps =>
            comps.map(p => (p.cellId === selectedId ? { ...p, cellId: null } : p))
          );
        }
        return remaining;
      });
      setRoutingSequence(prev => prev.filter(id => id !== selectedId));
      showToast(`Cell '${selectedCell.name}' deleted.`);
      setSelectedId(null);
    } else if (selectedComponent) {
      setPlacedComponents(prev => prev.filter(p => p.id !== selectedId));
      setRoutingSequence(prev => prev.filter(id => id !== selectedId));
      showToast(`Component '${selectedComponent.name}' deleted.`);
      setSelectedId(null);
    }
  };

  /* ── 11. Duplicate Selected Item ── */
  const handleDuplicateSelected = () => {
    if (selectedComponent) {
      let newId = '';
      let newName = '';
      if (selectedComponent.category === 'robot') {
        let num = 1;
        while (placedComponents.some(p => p.id === `R${num}`)) {
          num++;
        }
        newId = `R${num}`;
        newName = `Robot ${num}`;
      } else if (selectedComponent.category === 'fixture') {
        let num = 1;
        while (placedComponents.some(p => p.id === `F${num}`)) {
          num++;
        }
        newId = `F${num}`;
        newName = `Fixture ${num}`;
      } else {
        const prefix = 'ST';
        const count = placedComponents.filter(p => p.id.startsWith(prefix)).length + 1;
        newId = `${prefix}-${String(count).padStart(2, '0')}`;
        newName = `${selectedComponent.name} (Copy)`;
      }

      const duplicated: PlacedComponent = {
        ...selectedComponent,
        id: newId,
        name: newName,
        type: selectedComponent.category === 'robot' ? 'Robot' : selectedComponent.category === 'fixture' ? 'Fixture' : selectedComponent.type,
        rotation: 0,
        weldProgram: selectedComponent.weldProgram ? `${selectedComponent.weldProgram}-COPY` : `PRG-${newId}-001`
      };

      setPlacedComponents(prev => [...prev, duplicated]);
      setSelectedId(newId);
      showToast(`Duplicated ${selectedComponent.name} as ${newId}`);
    }
  };

  /* ── 12. Save, Load, and Export ── */
  const handleSaveLayout = () => {
    localStorage.setItem('factory_saved_cells_v8', JSON.stringify(cells));
    localStorage.setItem('factory_saved_components_v8', JSON.stringify(placedComponents));
    localStorage.setItem('factory_saved_routing_v8', JSON.stringify(routingSequence));
    showToast('Factory layout saved successfully!');
  };

  const handleResetToDefault = () => {
    const savedCells = localStorage.getItem('factory_saved_cells_v8');
    const savedComponents = localStorage.getItem('factory_saved_components_v8');
    const savedRouting = localStorage.getItem('factory_saved_routing_v8');

    if (savedCells && window.confirm('Load your previously saved layout? (Click Cancel to reset to 1 empty cell)')) {
      try {
        const parsedCells = JSON.parse(savedCells);
        const parsedComps = JSON.parse(savedComponents || '[]');
        const parsedRouting = JSON.parse(savedRouting || '[]');

        const sanitizedComps: PlacedComponent[] = Array.isArray(parsedComps) ? parsedComps.map((p: any) => {
          let cat = p.category;
          let typ = p.type;
          let name = p.name;
          if (cat === 'robot' || (typ && typ.toLowerCase().includes('robot'))) {
            cat = 'robot';
            typ = 'Robot';
            if (['Welding Robot', 'Handling Robot', 'Tack Weld Robot', 'Inspection Robot', 'Custom Robot'].includes(name)) {
              const numMatch = (p.id || '').match(/\d+/);
              name = numMatch ? `Robot ${parseInt(numMatch[0], 10)}` : 'Robot';
            }
          } else if (cat === 'fixture' || (typ && (typ.toLowerCase().includes('fixture') || typ.toLowerCase().includes('clamp')))) {
            cat = 'fixture';
            typ = 'Fixture';
            if (['Weld Fixture', 'Positioning Fixture', 'Clamp Station', 'Clamp Fixture', 'Checking Fixture', 'Custom Fixture'].includes(name)) {
              const numMatch = (p.id || '').match(/\d+/);
              name = numMatch ? `Fixture ${parseInt(numMatch[0], 10)}` : 'Fixture';
            }
          }
          return {
            ...p,
            category: cat,
            type: typ,
            name,
            model: p.model ? p.model.replace(/kuka/gi, 'Panasonic').trim() : p.model
          };
        }) : [];

        setCells(Array.isArray(parsedCells) ? parsedCells : SEED_CELLS);
        setPlacedComponents(sanitizedComps);
        setRoutingSequence(Array.isArray(parsedRouting) ? parsedRouting : SEED_ROUTING);
        setSelectedId('C1');
        setIsRouteRunning(false);
        setActiveRouteStepIndex(0);
        stepProgressPctRef.current = 0;
        setStepProgressPct(0);
        lastLoggedMilestoneRef.current = '';
        showToast('Loaded saved factory layout.');
      } catch (err) {
        console.error('Failed to parse saved layout from localStorage:', err);
        setCells(SEED_CELLS);
        setPlacedComponents(SEED_COMPONENTS);
        setRoutingSequence(SEED_ROUTING);
        setSelectedId('C1');
        setIsRouteRunning(false);
        setActiveRouteStepIndex(0);
        stepProgressPctRef.current = 0;
        setStepProgressPct(0);
        lastLoggedMilestoneRef.current = '';
        showToast('Reset to 1 empty cell.');
      }
    } else {
      setCells(SEED_CELLS);
      setPlacedComponents(SEED_COMPONENTS);
      setRoutingSequence(SEED_ROUTING);
      setSelectedId('C1');
      setIsRouteRunning(false);
      setActiveRouteStepIndex(0);
      stepProgressPctRef.current = 0;
      setStepProgressPct(0);
      lastLoggedMilestoneRef.current = '';
      showToast('Factory layout reset to 1 empty cell.');
    }
  };

  const handleExportJson = () => {
    const data = {
      cells,
      placedComponents,
      routingSequence,
      customRobots,
      customFixtures,
      exportedAt: new Date().toISOString(),
      version: '3.0'
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `robotic_welding_factory_layout_${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Factory layout exported as JSON file.');
  };

  /* ── 13. Dynamic SVG Routing Connections ── */
  const connectionPaths = useMemo(() => {
    const paths: Array<{ fromId: string; toId: string; x1: number; y1: number; x2: number; y2: number; isCurrentlyActive: boolean }> = [];

    for (let i = 0; i < routingSequence.length - 1; i++) {
      const fromId = routingSequence[i];
      const toId = routingSequence[i + 1];

      let p1 = { x: 0, y: 0 };
      let p2 = { x: 0, y: 0 };

      const cell1 = cells.find(c => c.id === fromId);
      const comp1 = placedComponents.find(p => p.id === fromId);
      if (cell1) {
        p1 = { x: cell1.x + cell1.width, y: cell1.y + cell1.height / 2 };
      } else if (comp1) {
        p1 = { x: comp1.x + 96, y: comp1.y + 45 };
      }

      const cell2 = cells.find(c => c.id === toId);
      const comp2 = placedComponents.find(p => p.id === toId);
      if (cell2) {
        p2 = { x: cell2.x, y: cell2.y + cell2.height / 2 };
      } else if (comp2) {
        p2 = { x: comp2.x, y: comp2.y + 45 };
      }

      const isCurrentlyActive = isRouteRunning && activeRouteStepIndex === i;

      if (p1.x > 0 && p2.x > 0) {
        paths.push({ fromId, toId, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, isCurrentlyActive });
      }
    }
    return paths;
  }, [routingSequence, cells, placedComponents, isRouteRunning, activeRouteStepIndex]);

  // Floor stations that are not inside cells
  const floorComponents = useMemo(() => placedComponents.filter(p => !p.cellId), [placedComponents]);

  return (
    <div className="flex flex-col h-screen w-screen p-2.5 gap-2.5 select-none overflow-hidden font-sans" style={{ backgroundColor: '#060c18' }}>
      {/* ── TOP ACTION BAR (Header) ── */}
      <header style={{ backgroundColor: '#091322', border: '1px solid #162840' }} className="h-12 rounded-xl px-4 flex items-center justify-between shrink-0 shadow-md relative">
        {/* Left: Brand / Title */}
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 shadow-sm" style={{ backgroundColor: '#f59e0b' }}>
            <Zap className="w-4 h-4 fill-current text-slate-950" />
          </div>
          <h1 className="text-sm font-bold text-white tracking-wide whitespace-nowrap">
            Robotic Welding – Raw Data Generator
          </h1>
        </div>

        {/* Center: Navigation Mode Pill (Centered) */}
        <div className="flex items-center">
          <button
            type="button"
            onClick={() => setActiveViewSection('designer')}
            className="px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 transition-all font-bold text-xs shadow-sm cursor-pointer"
            style={{ backgroundColor: '#2563eb', color: '#ffffff' }}
          >
            <span className="w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold" style={{ backgroundColor: 'rgba(255,255,255,0.25)', color: '#fff' }}>1</span>
            <span>Factory Designer</span>
          </button>
        </div>

        {/* Right Action Buttons */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCreateCell}
            className="text-xs py-1 px-3 flex items-center gap-1.5 whitespace-nowrap rounded-lg font-bold transition-colors shadow-sm"
            style={{ backgroundColor: '#2563eb', color: '#ffffff' }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
          <button
            type="button"
            onClick={handleResetToDefault}
            className="py-1 px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors"
            style={{ backgroundColor: '#0e1c31', color: '#94b8d9', border: '1px solid #1e3458' }}
            title="Open default layout"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>Open</span>
          </button>
          <button
            type="button"
            onClick={handleSaveLayout}
            className="py-1 px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors"
            style={{ backgroundColor: '#0e1c31', color: '#94b8d9', border: '1px solid #1e3458' }}
            title="Save layout"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="py-1 px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors"
            style={{ backgroundColor: '#0e1c31', color: '#94b8d9', border: '1px solid #1e3458' }}
            title="Export layout"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>
        </div>
      </header>

      {/* Toast message notification */}
      {toast && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-xs px-4 py-2 rounded-lg shadow-xl flex items-center gap-2 animate-fade-in border border-slate-700">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          <span>{toast.text}</span>
        </div>
      )}

      {/* ── 3-COLUMN MAIN WORKSPACE ── */}
      <div className="flex flex-1 min-h-0 gap-2.5 relative">
        {/* ── SECTION A: LEFT SIDEBAR - COMPONENT LIBRARY ── */}
        <aside
          style={{
            backgroundColor: '#091322',
            border: isLeftCollapsed ? 'none' : '1px solid #162840',
            width: isLeftCollapsed ? 0 : `${leftSidebarWidth}px`,
            minWidth: isLeftCollapsed ? 0 : undefined,
            maxWidth: isLeftCollapsed ? 0 : undefined,
            opacity: isLeftCollapsed ? 0 : 1,
            pointerEvents: isLeftCollapsed ? 'none' : 'auto',
            transition: activeSplitter === 'left' ? 'none' : 'width 0.2s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.15s ease'
          }}
          className="rounded-xl flex flex-col shrink-0 shadow-md overflow-hidden select-none"
        >
          <div className="p-2.5 flex items-center justify-between border-b shrink-0" style={{ borderColor: '#162840', backgroundColor: '#0b1728' }}>
            <span className="text-xs font-bold text-slate-200 tracking-wide uppercase flex items-center gap-1.5 truncate">
              <Box className="w-3.5 h-3.5 shrink-0" style={{ color: '#3b82f6' }} />
              <span className="truncate">Components</span>
            </span>
            <button
              type="button"
              onClick={() => setIsLeftCollapsed(true)}
              className="p-1 hover:bg-[#162840] rounded text-slate-400 hover:text-white transition-colors cursor-pointer shrink-0"
              title="Collapse Components panel"
            >
              <PanelLeftClose className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-2">
            {/* 1. Robots Category */}
            <div className="rounded-lg overflow-hidden" style={{ border: '1px solid #162840', backgroundColor: '#081120' }}>
              <div className="flex items-center justify-between px-2.5 py-1.5" style={{ backgroundColor: '#0b1728', borderBottom: '1px solid #162840' }}>
                <button
                  type="button"
                  onClick={() => setSidebarExpanded(prev => ({ ...prev, robots: !prev.robots }))}
                  className="flex items-center gap-1.5 text-xs font-bold text-left flex-1 cursor-pointer"
                  style={{ color: '#94b8d9', backgroundColor: 'transparent', border: 'none' }}
                >
                  {sidebarExpanded.robots ? <ChevronDown className="w-3.5 h-3.5" style={{ color: '#4a7fa8' }} /> : <ChevronRight className="w-3.5 h-3.5" style={{ color: '#4a7fa8' }} />}
                  <Cpu className="w-3.5 h-3.5" style={{ color: '#f59e0b' }} />
                  <span>Robots ({allRobots.length})</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddRobotQuick}
                  className="p-0.5 rounded transition-colors hover:text-white cursor-pointer"
                  style={{ color: '#4a7fa8', backgroundColor: 'transparent', border: 'none' }}
                  title="Add Robot"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>

              {sidebarExpanded.robots && (
                <div className="p-1.5 space-y-1">
                  {allRobots.map(robot => (
                    <div
                      key={robot.id}
                      draggable
                      onDragStart={e => handleSidebarDragStart(e, robot)}
                      className="p-1.5 rounded-lg cursor-grab active:cursor-grabbing transition-all flex items-center justify-between group"
                      style={{ border: '1px solid #162840', backgroundColor: '#070e1c' }}
                    >
                      <div className="min-w-0 flex-1 mr-1 flex items-center gap-1.5">
                        <Cpu className="w-3 h-3 shrink-0" style={{ color: '#f59e0b' }} />
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold truncate" style={{ color: '#c0d8f0' }}>{robot.name}</div>
                          <div className="text-[9px] font-mono truncate" style={{ color: '#4a7fa8' }}>{robot.id}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenEditModal(robot);
                          }}
                          className="p-0.5 text-slate-400 hover:text-sky-300 hover:bg-sky-950/40 rounded transition-colors cursor-pointer"
                          title={`Edit '${robot.name}'`}
                        >
                          <Edit2 className="w-3 h-3 text-sky-400" />
                        </button>
                        {(robot.isCustom || robot.id.startsWith('CUSTOM-') || !DEFAULT_ROBOTS.some(d => d.id === robot.id)) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteCustomComponent(robot.id, 'robot', robot.name);
                            }}
                            className="p-0.5 text-slate-400 hover:text-rose-400 hover:bg-rose-950/40 rounded transition-colors cursor-pointer"
                            title={`Delete custom robot '${robot.name}'`}
                          >
                            <Trash2 className="w-3 h-3 text-rose-400" />
                          </button>
                        )}
                        <Move className="w-3 h-3 shrink-0" style={{ color: '#2a4a6a' }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 2. Fixtures Category */}
            <div className="rounded-lg overflow-hidden" style={{ border: '1px solid #162840', backgroundColor: '#081120' }}>
              <div className="flex items-center justify-between px-2.5 py-1.5" style={{ backgroundColor: '#0b1728', borderBottom: '1px solid #162840' }}>
                <button
                  type="button"
                  onClick={() => setSidebarExpanded(prev => ({ ...prev, fixtures: !prev.fixtures }))}
                  className="flex items-center gap-1.5 text-xs font-bold text-left flex-1 cursor-pointer"
                  style={{ color: '#94b8d9', backgroundColor: 'transparent', border: 'none' }}
                >
                  {sidebarExpanded.fixtures ? <ChevronDown className="w-3.5 h-3.5" style={{ color: '#4a7fa8' }} /> : <ChevronRight className="w-3.5 h-3.5" style={{ color: '#4a7fa8' }} />}
                  <Sliders className="w-3.5 h-3.5" style={{ color: '#38bdf8' }} />
                  <span>Fixtures ({allFixtures.length})</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddFixtureQuick}
                  className="p-0.5 rounded transition-colors hover:text-white cursor-pointer"
                  style={{ color: '#4a7fa8', backgroundColor: 'transparent', border: 'none' }}
                  title="Add Fixture"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>

              {sidebarExpanded.fixtures && (
                <div className="p-1.5 space-y-1">
                  {allFixtures.map(fixture => (
                    <div
                      key={fixture.id}
                      draggable
                      onDragStart={e => handleSidebarDragStart(e, fixture)}
                      className="p-1.5 rounded-lg cursor-grab active:cursor-grabbing transition-all flex items-center justify-between group"
                      style={{ border: '1px solid #162840', backgroundColor: '#070e1c' }}
                    >
                      <div className="min-w-0 flex-1 mr-1 flex items-center gap-1.5">
                        <Sliders className="w-3 h-3 shrink-0" style={{ color: '#38bdf8' }} />
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold truncate" style={{ color: '#c0d8f0' }}>{fixture.name}</div>
                          <div className="text-[9px] font-mono truncate" style={{ color: '#4a7fa8' }}>{fixture.id}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenEditModal(fixture);
                          }}
                          className="p-0.5 text-slate-400 hover:text-sky-300 hover:bg-sky-950/40 rounded transition-colors cursor-pointer"
                          title={`Edit '${fixture.name}'`}
                        >
                          <Edit2 className="w-3 h-3 text-sky-400" />
                        </button>
                        {(fixture.isCustom || fixture.id.startsWith('CUSTOM-') || !DEFAULT_FIXTURES.some(d => d.id === fixture.id)) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteCustomComponent(fixture.id, 'fixture', fixture.name);
                            }}
                            className="p-0.5 text-slate-400 hover:text-rose-400 hover:bg-rose-950/40 rounded transition-colors cursor-pointer"
                            title={`Delete custom fixture '${fixture.name}'`}
                          >
                            <Trash2 className="w-3 h-3 text-rose-400" />
                          </button>
                        )}
                        <Move className="w-3 h-3 shrink-0" style={{ color: '#2a4a6a' }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 3. Simulation Engine Category (The Slide Way) */}
            <div className="rounded-lg overflow-hidden" style={{ border: '1px solid #162840', backgroundColor: '#081120' }}>
              <div className="flex items-center justify-between px-2.5 py-1.5" style={{ backgroundColor: '#0b1728', borderBottom: '1px solid #162840' }}>
                <button
                  type="button"
                  onClick={() => setSidebarExpanded(prev => ({ ...prev, simulation: !prev.simulation }))}
                  className="flex items-center gap-1.5 text-xs font-bold text-left flex-1 cursor-pointer"
                  style={{ color: '#94b8d9', backgroundColor: 'transparent', border: 'none' }}
                >
                  {sidebarExpanded.simulation ? <ChevronDown className="w-3.5 h-3.5" style={{ color: '#4a7fa8' }} /> : <ChevronRight className="w-3.5 h-3.5" style={{ color: '#4a7fa8' }} />}
                  <Play className="w-3.5 h-3.5 text-emerald-400 fill-current" />
                  <span>Simulation Engine</span>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <span className={`w-2 h-2 rounded-full ${isRouteRunning ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`} />
                  <span className={`text-[9px] font-mono font-bold ${isRouteRunning ? 'text-emerald-400' : isCycleFinished ? 'text-blue-400' : 'text-slate-400'}`}>
                    {isRouteRunning ? 'RUNNING' : isCycleFinished ? 'DONE' : 'IDLE'}
                  </span>
                </div>
              </div>

              {sidebarExpanded.simulation && (
                <div className="p-2 space-y-2.5 text-slate-200">
                  {/* Simulation Control */}
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                      Simulation Control
                    </label>
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={handleStartRoute}
                        disabled={isRouteRunning}
                        className="w-full py-1.5 px-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Start</span>
                      </button>

                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setIsRouteRunning(false)}
                          disabled={!isRouteRunning}
                          style={{ backgroundColor: '#102038', border: '1px solid #1d3557' }}
                          className="py-1 px-2 hover:bg-[#162c4c] disabled:opacity-40 text-slate-200 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                        >
                          <Pause className="w-3 h-3 fill-current text-amber-400" />
                          <span>Pause</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setIsRouteRunning(false);
                            setSingleRunningCellId(null);
                            setIsCycleFinished(false);
                            setCompletedCellIds([]);
                            setActiveRouteStepIndex(0);
                            stepProgressPctRef.current = 0;
                            setStepProgressPct(0);
                            lastLoggedMilestoneRef.current = '';
                            loggedBeadIndicesRef.current.clear();
                            setCellFaults({});
                            showToast('Simulation stopped & reset.');
                          }}
                          style={{ backgroundColor: '#102038', border: '1px solid #1d3557' }}
                          className="py-1 px-2 hover:bg-[#162c4c] text-slate-200 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                        >
                          <Square className="w-3 h-3 fill-current text-rose-400" />
                          <span>Stop</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const activeStage = currentRunningStageId || selectedId || cells[0]?.id;
                          if (activeStage) {
                            handleToggleCellFault(activeStage, 'Simulated Wire Feed Jam / E-STOP');
                          }
                        }}
                        style={{
                          backgroundColor: Object.keys(cellFaults).length > 0 ? '#dc2626' : '#142035',
                          border: `1px solid ${Object.keys(cellFaults).length > 0 ? '#ef4444' : '#243550'}`
                        }}
                        className={`w-full py-1 px-2 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer ${Object.keys(cellFaults).length > 0
                          ? 'text-white shadow-xs animate-pulse hover:bg-rose-700'
                          : 'text-amber-400 hover:bg-[#1a2c47]'
                          }`}
                        title="Trip a safety fault in active cell to test safety interlock"
                      >
                        <AlertTriangle className="w-3 h-3" />
                        <span>
                          {Object.keys(cellFaults).length > 0
                            ? `Clear Fault (${Object.keys(cellFaults).length})`
                            : 'Trip Fault in Cell'}
                        </span>
                      </button>
                    </div>
                  </div>


                  {/* Data Generation */}
                  <div className="border-t pt-2" style={{ borderColor: '#162840' }}>
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                      Data Generation
                    </label>
                    <div className="space-y-1 text-[11px] text-slate-300">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={dataGenWeldLog}
                          onChange={e => setDataGenWeldLog(e.target.checked)}
                          className="rounded bg-slate-800 border-slate-700 text-blue-500 focus:ring-blue-600 h-3 w-3"
                        />
                        <span>WELDLOG (Bead Data)</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={dataGenOprevLog}
                          onChange={e => setDataGenOprevLog(e.target.checked)}
                          className="rounded bg-slate-800 border-slate-700 text-blue-500 focus:ring-blue-600 h-3 w-3"
                        />
                        <span>OPREVLOG (Program Data)</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={dataGenEventLog}
                          onChange={e => setDataGenEventLog(e.target.checked)}
                          className="rounded bg-slate-800 border-slate-700 text-blue-500 focus:ring-blue-600 h-3 w-3"
                        />
                        <span>Production Event Log</span>
                      </label>
                    </div>
                  </div>

                  {/* Part Generation */}
                  <div className="border-t pt-2" style={{ borderColor: '#162840' }}>
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                      Part Generation
                    </label>
                    <div className="space-y-1.5 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-slate-400">Prefix</span>
                        <input
                          type="text"
                          value={partPrefix}
                          onChange={e => setPartPrefix(e.target.value)}
                          style={{ backgroundColor: '#060d1a', border: '1px solid #162840', color: '#f1f5f9' }}
                          className="w-20 rounded px-1.5 py-0.5 text-xs font-mono text-right"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-slate-400">Start No.</span>
                        <input
                          type="text"
                          value={startNo}
                          onChange={e => setStartNo(e.target.value)}
                          style={{ backgroundColor: '#060d1a', border: '1px solid #162840', color: '#f1f5f9' }}
                          className="w-20 rounded px-1.5 py-0.5 text-xs font-mono text-right"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-slate-400">Mode</span>
                        <select
                          value={continuousMode}
                          onChange={e => setContinuousMode(e.target.value as any)}
                          style={{ backgroundColor: '#060d1a', border: '1px solid #162840', color: '#f1f5f9' }}
                          className="w-20 rounded px-1.5 py-0.5 text-[10px] font-mono"
                        >
                          <option value="Continuous">Continuous</option>
                          <option value="Single">Single</option>
                          <option value="10 Parts">10 Parts</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* Left Draggable Vertical Splitter with Accessible Hit Zone */}
        {!isLeftCollapsed && (
          <div
            onMouseDown={(e) => { e.preventDefault(); setActiveSplitter('left'); }}
            className={`w-3.5 -mx-1.5 shrink-0 relative group cursor-col-resize flex items-center justify-center transition-colors rounded-xs select-none z-20 ${activeSplitter === 'left' ? 'bg-blue-500/25' : 'hover:bg-blue-500/20'
              }`}
            title="Drag to resize Components panel (Double-click to collapse)"
            onDoubleClick={() => setIsLeftCollapsed(true)}
          >
            <div className={`w-[2px] h-12 rounded-full transition-colors ${activeSplitter === 'left' ? 'bg-blue-400 shadow-sm shadow-blue-400/80' : 'bg-slate-600/70 group-hover:bg-blue-400'
              }`} />
          </div>
        )}

        {/* ── SECTION B: CENTER FACTORY WORKSPACE CANVAS ── */}
        <main className="flex-1 flex flex-col min-w-0 rounded-xl overflow-hidden shadow-md" style={{ backgroundColor: '#070e1c', border: '1px solid #162840' }}>
          {/* Canvas Toolbar */}
          <div className="px-3 py-2 flex items-center justify-between shrink-0 z-10 border-b flex-wrap gap-2" style={{ backgroundColor: '#091322', borderColor: '#162840' }}>
            <div className="flex items-center gap-2">
              {isLeftCollapsed && (
                <button
                  type="button"
                  onClick={() => setIsLeftCollapsed(false)}
                  className="p-1 hover:bg-[#162840] rounded text-slate-300 hover:text-white transition-colors cursor-pointer flex items-center gap-1 bg-[#0b1728] border border-[#162840]"
                  title="Expand Components panel"
                >
                  <PanelLeftOpen className="w-3.5 h-3.5 text-blue-400" />
                  <span className="text-[10px] font-semibold text-slate-300 pr-0.5">Components</span>
                </button>
              )}
              <Grid className="w-3.5 h-3.5" style={{ color: '#3b82f6' }} />
              <span className="text-xs font-bold tracking-wide" style={{ color: '#c8ddf0' }}>
                Factory Designer – Shop Floor Layout
              </span>
            </div>

            {/* Canvas Controls: Selection, Duplicate, Zoom, Maximize */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="p-1.5 rounded-lg transition-colors font-bold"
                style={{ color: '#ffffff', backgroundColor: '#2563eb' }}
                title="Select Tool"
              >
                <Move className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={handleDuplicateSelected}
                disabled={!selectedComponent}
                className="p-1.5 rounded-lg disabled:opacity-30 transition-colors"
                style={{ color: '#7ba3c8', backgroundColor: '#0e1c31' }}
                title="Duplicate selected component"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={handleResetToDefault}
                className="p-1.5 rounded-lg transition-colors"
                style={{ color: '#7ba3c8', backgroundColor: '#0e1c31' }}
                title="Reset layout to default"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={handleDeleteSelected}
                disabled={!selectedId}
                className="p-1.5 rounded-lg disabled:opacity-30 transition-colors"
                style={{ color: '#f87171', backgroundColor: '#200e12', border: '1px solid #451a20' }}
                title="Delete selected item"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>

              <div className="h-3.5 w-[1px] mx-1" style={{ backgroundColor: '#162840' }} />

              <button
                type="button"
                onClick={() => setZoom(z => Math.max(0.5, Math.round((z - 0.1) * 10) / 10))}
                className="p-1.5 rounded-lg transition-colors"
                style={{ color: '#7ba3c8', backgroundColor: '#0e1c31' }}
                title="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>

              <span className="font-mono text-xs font-semibold px-1 min-w-[38px] text-center" style={{ color: '#94b8d9' }}>
                {Math.round(zoom * 100)}%
              </span>

              <button
                type="button"
                onClick={() => setZoom(z => Math.min(2.0, Math.round((z + 0.1) * 10) / 10))}
                className="p-1.5 rounded-lg transition-colors"
                style={{ color: '#7ba3c8', backgroundColor: '#0e1c31' }}
                title="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  if (canvasRef.current) {
                    const availableW = canvasRef.current.clientWidth - 32;
                    const fitScale = Math.min(1.0, Math.max(0.6, Math.floor((availableW / 990) * 10) / 10));
                    setZoom(fitScale);
                  } else {
                    setZoom(1.0);
                  }
                }}
                className="p-1.5 rounded-lg transition-colors text-xs font-medium cursor-pointer hover:bg-[#162840]"
                style={{ color: '#7ba3c8', backgroundColor: '#0e1c31' }}
                title="Fit to Screen"
              >
                <Scan className="w-3.5 h-3.5" />
              </button>

              <div className="h-3.5 w-[1px] mx-1" style={{ backgroundColor: '#162840' }} />

              {/* Maximize / Restore Center Workspace */}
              <button
                type="button"
                onClick={handleToggleMaximizeCenter}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1 text-xs font-semibold ${isCenterMaximized ? 'bg-blue-600 text-white shadow-xs' : 'text-[#7ba3c8] bg-[#0e1c31] hover:bg-[#162840]'
                  }`}
                title={isCenterMaximized ? "Restore Layout Panels (Exit Full Workspace)" : "Maximize Center Workspace (Hide Sidebars)"}
              >
                {isCenterMaximized ? (
                  <>
                    <Minimize2 className="w-3.5 h-3.5 text-amber-300" />
                    <span className="text-[10px] text-amber-200">Restore</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-3.5 h-3.5" />
                  </>
                )}
              </button>

              {isRightCollapsed && (
                <button
                  type="button"
                  onClick={() => setIsRightCollapsed(false)}
                  className="p-1 hover:bg-[#162840] rounded text-slate-300 hover:text-white transition-colors cursor-pointer flex items-center gap-1 bg-[#0b1728] border border-[#162840] ml-1"
                  title="Expand Properties panel"
                >
                  <span className="text-[10px] font-semibold text-slate-300 pl-0.5">Properties</span>
                  <PanelRightOpen className="w-3.5 h-3.5 text-blue-400" />
                </button>
              )}
            </div>
          </div>

          {/* Interactive Scaled Canvas Container */}
          <div
            ref={canvasRef}
            onDragOver={e => e.preventDefault()}
            onDrop={handleCanvasDrop}
            onMouseMove={handleCanvasMouseMove}
            onMouseUp={handleCanvasMouseUp}
            onClick={() => setSelectedId(null)}
            className="flex-1 min-h-0 overflow-auto relative p-4 designer-grid-dark cursor-default"
          >
            {/* Zoom Transform Wrapper */}
            <div
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: 'top left',
                width: '990px',
                height: '240px',
                position: 'relative'
              }}
            >
              {/* SVG Layer for Routing Connection Lines */}
              <svg className="absolute inset-0 pointer-events-none w-full h-full z-0">
                <defs>
                  <marker
                    id="arrowhead-default"
                    markerWidth="8"
                    markerHeight="6"
                    refX="7"
                    refY="3"
                    orient="auto"
                  >
                    <polygon points="0 0, 8 3, 0 6" fill="#94a3b8" />
                  </marker>
                  <marker
                    id="arrowhead-active"
                    markerWidth="9"
                    markerHeight="7"
                    refX="8"
                    refY="3.5"
                    orient="auto"
                  >
                    <polygon points="0 0, 9 3.5, 0 7" fill="#10b981" />
                  </marker>
                </defs>

                {connectionPaths.map((c, i) => (
                  <g key={`${c.fromId}-${c.toId}-${i}`}>
                    {/* Background line */}
                    <path
                      d={`M ${c.x1} ${c.y1} C ${c.x1 + 35} ${c.y1}, ${c.x2 - 35} ${c.y2}, ${c.x2} ${c.y2}`}
                      fill="none"
                      stroke={c.isCurrentlyActive ? '#a7f3d0' : '#e2e8f0'}
                      strokeWidth={c.isCurrentlyActive ? 6 : 4}
                      strokeOpacity={c.isCurrentlyActive ? 0.7 : 0.5}
                    />
                    {/* Main path */}
                    <path
                      d={`M ${c.x1} ${c.y1} C ${c.x1 + 35} ${c.y1}, ${c.x2 - 35} ${c.y2}, ${c.x2} ${c.y2}`}
                      fill="none"
                      stroke={c.isCurrentlyActive ? '#10b981' : '#64748b'}
                      strokeWidth={c.isCurrentlyActive ? 2.5 : 2}
                      strokeDasharray={c.isCurrentlyActive ? '6,3' : '4,4'}
                      markerEnd={c.isCurrentlyActive ? 'url(#arrowhead-active)' : 'url(#arrowhead-default)'}
                      className={c.isCurrentlyActive ? 'animate-pulse' : ''}
                    />
                  </g>
                ))}
              </svg>

              {/* ── PLACED CELLS (With Aligned Internal Component Bays!) ── */}
              {cells.map(cell => {
                const isSelected = selectedId === cell.id;
                const cellStatus = effectiveCellStatuses[cell.id] || 'Ready';
                const isCellFaulted = cellStatus === 'Error' || !!cellFaults[cell.id];
                const isCellRunning = cellStatus === 'Running';

                // Find assigned robots and fixtures
                const cellRobots = placedComponents.filter(p => p.cellId === cell.id && p.category === 'robot');
                const cellFixtures = placedComponents.filter(p => p.cellId === cell.id && p.category === 'fixture');

                return (
                  <div
                    key={cell.id}
                    onClick={e => {
                      e.stopPropagation();
                      setSelectedId(cell.id);
                    }}
                    onMouseDown={e => handleNodeMouseDown(e, cell.id, true)}
                    style={{
                      left: `${cell.x}px`,
                      top: `${cell.y}px`,
                      width: `${Math.max(cell.width || 255, 255)}px`,
                      height: `${Math.max(cell.height || 215, 215)}px`
                    }}
                    className={`absolute rounded-2xl border-2 transition-all cursor-move flex flex-col justify-between p-2.5 bg-white shadow-md select-none overflow-hidden ${isCellFaulted
                      ? 'border-rose-500 ring-4 ring-rose-500/25 shadow-rose-500/10 shadow-xl z-20'
                      : isCellRunning
                        ? 'border-emerald-500 ring-4 ring-emerald-500/20 shadow-xl z-20'
                        : isSelected
                          ? 'border-blue-600 ring-4 ring-blue-500/15 shadow-xl z-10'
                          : 'border-slate-300 hover:border-slate-400 z-1'
                      }`}
                  >
                    {/* 1. Cell Header */}
                    <div className="flex items-center justify-between pb-1.5 border-b border-slate-100 gap-1.5 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <span className="font-mono text-xs font-bold text-white bg-slate-900 px-1.5 py-0.5 rounded shrink-0">
                          {cell.id}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 leading-tight truncate">{cell.name}</div>
                          <div className="text-[10px] text-blue-600 font-semibold truncate leading-tight">{cell.processName}</div>
                        </div>
                      </div>

                      {/* Industrial Beacon Light & Cell Quick Action */}
                      <div className="flex items-center gap-1 shrink-0">
                        {isCellFaulted && (
                          <span className="text-[9px] font-bold font-mono px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300 animate-pulse flex items-center gap-0.5 shrink-0">
                            <AlertTriangle className="w-2.5 h-2.5 text-rose-600" />
                            FAULT
                          </span>
                        )}
                        {!isCellFaulted && isCellRunning && (
                          <span className="text-[9px] font-bold font-mono px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 animate-pulse border border-emerald-300 shrink-0">
                            RUN
                          </span>
                        )}

                        {/* Fault toggle button */}
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            handleToggleCellFault(cell.id);
                          }}
                          className={`p-1 px-1.5 rounded text-[10px] font-bold flex items-center gap-0.5 transition-colors cursor-pointer border shrink-0 ${isCellFaulted
                            ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-700 shadow-xs'
                            : 'bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 border-slate-200'
                            }`}
                          title={isCellFaulted ? `Click to clear fault in ${cell.name}` : `Simulate/Trip fault in ${cell.name}`}
                        >
                          <AlertTriangle className={`w-2.5 h-2.5 ${isCellFaulted ? 'text-white' : 'text-amber-500'}`} />
                          <span>{isCellFaulted ? 'Clear' : 'Fault'}</span>
                        </button>

                        {!isRouteRunning && !isCellFaulted && (
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              handleRunSingleCell(cell.id);
                            }}
                            className={`p-1 px-1.5 rounded text-[10px] font-bold flex items-center gap-0.5 transition-colors cursor-pointer border shrink-0 ${cellRobots.length === 0 || cellFixtures.length === 0
                              ? 'bg-slate-100 text-slate-400 border-slate-200 hover:bg-amber-50 hover:text-amber-700'
                              : 'bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 hover:border-emerald-200 border-slate-200'
                              }`}
                            title={
                              cellRobots.length === 0 && cellFixtures.length === 0
                                ? `Cannot run: No robot and no fixture assigned`
                                : cellRobots.length === 0
                                  ? `Cannot run: No robot assigned`
                                  : cellFixtures.length === 0
                                    ? `Cannot run: No fixture assigned`
                                    : `Run ${cell.name} to 100% (Auto-stops)`
                            }
                          >
                            <Play className="w-2.5 h-2.5 fill-current" />
                            <span>Run</span>
                          </button>
                        )}
                        <span
                          className={`w-2.5 h-2.5 rounded-full border border-white shadow-xs shrink-0 ${isCellFaulted
                            ? 'bg-rose-500 animate-ping ring-2 ring-rose-300'
                            : isCellRunning
                              ? 'bg-emerald-500 animate-pulse ring-2 ring-emerald-300'
                              : cellStatus === 'Completed'
                                ? 'bg-emerald-500 ring-2 ring-emerald-200'
                                : 'bg-slate-300'
                            }`}
                          title={`Status: ${isCellFaulted ? 'FAULT: ' + (cellFaults[cell.id] || 'Interlock Error') : cellStatus}`}
                        />
                      </div>
                    </div>

                    {/* 2. Structured Aligned Component Bays Inside Cell */}
                    <div className="flex-1 flex flex-col gap-2 my-2 min-h-0 overflow-y-auto pr-0.5">
                      {/* A. Robots Bay (Clean Row of Assigned Robots) */}
                      <div className="bg-indigo-50/40 border border-indigo-100 rounded-xl p-2">
                        <div className="text-[10px] font-bold text-indigo-900 flex items-center justify-between mb-1.5 px-0.5">
                          <span className="flex items-center gap-1">
                            <Cpu className="w-3 h-3 text-indigo-600" />
                            Assigned Robots ({cellRobots.length})
                          </span>
                          {isCellRunning && (
                            <span className="text-[9px] font-mono text-amber-600 font-bold flex items-center gap-0.5 animate-pulse">
                              <Zap className="w-2.5 h-2.5 fill-current" /> ARC ON
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          {cellRobots.map(robot => (
                            <div
                              key={robot.id}
                              onClick={e => {
                                e.stopPropagation();
                                setSelectedId(robot.id);
                              }}
                              className={`p-1.5 rounded-lg border bg-white flex flex-col items-center text-center cursor-pointer transition-all shadow-2xs ${selectedId === robot.id
                                ? 'border-indigo-600 ring-2 ring-indigo-400/30'
                                : 'border-indigo-100 hover:border-indigo-300'
                                }`}
                            >
                              <div className="w-6 h-6 rounded-md bg-indigo-50 text-indigo-600 flex items-center justify-center mb-1">
                                <Cpu className="w-3.5 h-3.5" />
                              </div>
                              <div className="text-[10px] font-bold text-slate-800 truncate w-full">{robot.name}</div>
                              <span className="text-[9px] font-mono font-bold text-indigo-700 bg-indigo-50 px-1 rounded mt-0.5">
                                {robot.id}
                              </span>
                            </div>
                          ))}

                          {cellRobots.length === 0 && (
                            <div className="col-span-2 text-center py-2 text-[10px] text-slate-400 italic">
                              Drop robots here from library
                            </div>
                          )}
                        </div>
                      </div>

                      {/* B. Fixtures Bay (Clean Row of Assigned Fixtures) */}
                      <div className="bg-amber-50/40 border border-amber-100 rounded-xl p-2">
                        <div className="text-[10px] font-bold text-amber-900 flex items-center justify-between mb-1.5 px-0.5">
                          <span className="flex items-center gap-1">
                            <Sliders className="w-3 h-3 text-amber-600" />
                            Assigned Fixtures ({cellFixtures.length})
                          </span>
                          {isCellRunning && (
                            <span className="text-[9px] font-mono text-emerald-700 font-bold">
                              CLAMP LOCKED
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          {cellFixtures.map(fixture => (
                            <div
                              key={fixture.id}
                              onClick={e => {
                                e.stopPropagation();
                                setSelectedId(fixture.id);
                              }}
                              className={`p-1.5 rounded-lg border bg-white flex flex-col items-center text-center cursor-pointer transition-all shadow-2xs ${selectedId === fixture.id
                                ? 'border-amber-600 ring-2 ring-amber-400/30'
                                : 'border-amber-100 hover:border-amber-300'
                                }`}
                            >
                              <div className="w-6 h-6 rounded-md bg-amber-50 text-amber-600 flex items-center justify-center mb-1">
                                <Sliders className="w-3.5 h-3.5" />
                              </div>
                              <div className="text-[10px] font-bold text-slate-800 truncate w-full">{fixture.name}</div>
                              <span className="text-[9px] font-mono font-bold text-amber-700 bg-amber-50 px-1 rounded mt-0.5">
                                {fixture.id}
                              </span>
                            </div>
                          ))}

                          {cellFixtures.length === 0 && (
                            <div className="col-span-2 text-center py-2 text-[10px] text-slate-400 italic">
                              Drop fixtures here from library
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* 3. Cell Footer with Live Progress Bar, Completed Badge, or Fault Alert */}
                    <div className="pt-2 border-t border-slate-100">
                      {isCellFaulted ? (
                        <div className="flex justify-between items-center text-[10px] font-bold text-rose-700 bg-rose-50 px-2 py-1.5 rounded-lg border border-rose-200">
                          <span className="flex items-center gap-1 min-w-0">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                            <span className="truncate">Fault: {cellFaults[cell.id] || 'Interlock Error'}</span>
                          </span>
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              handleToggleCellFault(cell.id);
                            }}
                            className="px-2 py-0.5 bg-rose-600 hover:bg-rose-700 text-white rounded text-[9px] font-bold shrink-0 shadow-xs cursor-pointer ml-1"
                          >
                            Reset
                          </button>
                        </div>
                      ) : isCellRunning ? (
                        <div className="space-y-1">
                          <div className="flex justify-between text-[10px] font-bold">
                            <span className="text-emerald-700 flex items-center gap-1">
                              <Zap className="w-3 h-3 fill-current text-amber-500 animate-bounce" />
                              Welding Part: {activePartSerial}
                            </span>
                            <span className="font-mono text-emerald-700">{Math.round(stepProgressPct)}%</span>
                          </div>
                          <div className="w-full bg-emerald-100 h-1.5 rounded-full overflow-hidden">
                            <div
                              className="bg-emerald-500 h-full transition-all duration-75"
                              style={{ width: `${Math.round(stepProgressPct)}%` }}
                            />
                          </div>
                        </div>
                      ) : cellStatus === 'Completed' ? (
                        <div className="flex justify-between items-center text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200">
                          <span className="flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Operation 100% Done (Stopped)</span>
                          </span>
                          <span className="font-mono font-bold">100%</span>
                        </div>
                      ) : (
                        <div className="text-[10px] text-slate-400 flex items-center justify-between">
                          <span>Perimeter Safety Cell</span>
                          <span className="font-mono font-semibold text-slate-500">ID: {cell.id}</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* ── PLACED FLOOR COMPONENTS (Load, Unload, Conveyors, Standalone Items) ── */}
              {floorComponents.map(comp => {
                const isSelected = selectedId === comp.id;
                const isCurrentActive = isRouteRunning && currentRunningStageId === comp.id;

                let icon = <Box className="w-5 h-5 text-slate-600" />;
                let badgeColor = 'bg-slate-100 text-slate-700 border-slate-200';
                let cardBorder = 'border-slate-200';

                if (comp.type.includes('Load')) {
                  icon = <Box className="w-5 h-5 text-emerald-600" />;
                  badgeColor = 'bg-emerald-50 text-emerald-700 border-emerald-200';
                  cardBorder = 'border-emerald-300';
                } else if (comp.type.includes('Unload')) {
                  icon = <PackageCheck className="w-5 h-5 text-purple-600" />;
                  badgeColor = 'bg-purple-50 text-purple-700 border-purple-200';
                  cardBorder = 'border-purple-300';
                } else if (comp.category === 'robot') {
                  icon = <Cpu className="w-5 h-5 text-indigo-600" />;
                  badgeColor = 'bg-indigo-50 text-indigo-700 border-indigo-200';
                  cardBorder = 'border-indigo-200';
                } else if (comp.category === 'fixture') {
                  icon = <Sliders className="w-5 h-5 text-amber-600" />;
                  badgeColor = 'bg-amber-50 text-amber-700 border-amber-200';
                  cardBorder = 'border-amber-200';
                }

                return (
                  <div
                    key={comp.id}
                    onClick={e => {
                      e.stopPropagation();
                      setSelectedId(comp.id);
                    }}
                    onMouseDown={e => handleNodeMouseDown(e, comp.id, false)}
                    style={{
                      left: `${comp.x}px`,
                      top: `${comp.y}px`
                    }}
                    className={`absolute w-24 p-2.5 rounded-xl border bg-white shadow-sm cursor-move transition-all flex flex-col items-center text-center z-10 ${isCurrentActive
                      ? 'border-emerald-500 ring-4 ring-emerald-500/30 shadow-lg scale-105'
                      : isSelected
                        ? 'border-blue-600 ring-4 ring-blue-500/20 shadow-lg scale-105'
                        : `${cardBorder} hover:border-slate-400 hover:shadow-md`
                      }`}
                  >
                    <div className="mb-1">{icon}</div>
                    <div className="text-[11px] font-bold text-slate-900 truncate w-full">{comp.name}</div>
                    <span className={`mt-1 font-mono text-[9px] font-bold px-1.5 py-0.5 rounded border ${badgeColor}`}>
                      {comp.id}
                    </span>

                    {/* Active Infeed/Outfeed Status Indicator */}
                    {isCurrentActive && (
                      <span className="mt-1 text-[8px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 animate-pulse">
                        ACTIVE FEED
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </main>

        {/* Right Draggable Vertical Splitter with Accessible Hit Zone */}
        {!isRightCollapsed && (
          <div
            onMouseDown={(e) => { e.preventDefault(); setActiveSplitter('right'); }}
            className={`w-3.5 -mx-1.5 shrink-0 relative group cursor-col-resize flex items-center justify-center transition-colors rounded-xs select-none z-20 ${activeSplitter === 'right' ? 'bg-blue-500/25' : 'hover:bg-blue-500/20'
              }`}
            title="Drag to resize Properties panel (Double-click to toggle width)"
            onDoubleClick={() => setRightSidebarWidth(prev => prev > 350 ? 280 : 460)}
          >
            <div className={`w-[2px] h-12 rounded-full transition-colors ${activeSplitter === 'right' ? 'bg-blue-400 shadow-sm shadow-blue-400/80' : 'bg-slate-600/70 group-hover:bg-blue-400'
              }`} />
          </div>
        )}

        {/* ── SECTION C: RIGHT PROPERTIES PANEL (RESIZABLE & CUSTOMIZABLE) ── */}
        <aside
          style={{
            backgroundColor: '#091322',
            border: isRightCollapsed ? 'none' : '1px solid #162840',
            width: isRightCollapsed ? 0 : `${rightSidebarWidth}px`,
            minWidth: isRightCollapsed ? 0 : undefined,
            maxWidth: isRightCollapsed ? 0 : undefined,
            opacity: isRightCollapsed ? 0 : 1,
            pointerEvents: isRightCollapsed ? 'none' : 'auto',
            transition: activeSplitter === 'right' ? 'none' : 'width 0.2s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.15s ease'
          }}
          className="rounded-xl flex flex-col shrink-0 shadow-md overflow-hidden select-none relative group/aside"
        >
          {/* Integrated Left Edge Drag Handle on Properties Panel Card */}
          {!isRightCollapsed && (
            <div
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setActiveSplitter('right');
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setRightSidebarWidth(prev => prev > 350 ? 280 : 460);
              }}
              className={`absolute left-0 top-0 bottom-0 w-3 -translate-x-1 cursor-col-resize z-30 group/handle flex items-center justify-center transition-colors select-none ${activeSplitter === 'right' ? 'bg-blue-500/30' : 'hover:bg-blue-500/25'
                }`}
              title="Drag border to resize Properties panel (Double click to toggle wide/normal)"
            >
              <div className={`w-[2px] h-full transition-colors ${activeSplitter === 'right' ? 'bg-blue-400 shadow-sm shadow-blue-400/80' : 'bg-transparent group-hover/handle:bg-blue-400'
                }`} />
              <div className={`absolute top-1/2 -translate-y-1/2 p-0.5 rounded bg-[#091322] border border-[#162840] shadow-md pointer-events-none transition-all ${activeSplitter === 'right' ? 'opacity-100 scale-110 border-blue-400' : 'opacity-0 group-hover/handle:opacity-100 group-hover/handle:border-blue-400'
                }`}>
                <GripVertical className="w-3 h-3 text-blue-400" />
              </div>
            </div>
          )}

          <div className="p-2.5 px-3 flex items-center justify-between border-b shrink-0 h-10 select-none" style={{ borderColor: '#162840', backgroundColor: '#0b1728' }}>
            <div className="flex items-center gap-2 min-w-0">
              <Settings className="w-3.5 h-3.5 shrink-0 text-blue-400" />
              <span className="text-xs font-bold tracking-wider uppercase text-slate-200 whitespace-nowrap">
                Properties
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {selectedId && (
                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded text-sky-400 bg-sky-950/60 border border-sky-800/80">
                  {selectedId}
                </span>
              )}
              {selectedId && (
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="p-1 text-slate-400 hover:text-white hover:bg-slate-800/60 rounded transition-colors cursor-pointer"
                  title="Deselect"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsRightCollapsed(true)}
                className="p-1 hover:bg-[#162840] rounded text-slate-400 hover:text-white transition-colors cursor-pointer ml-0.5"
                title="Collapse Properties panel"
              >
                <PanelRightClose className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 space-y-3 text-xs">
            {/* CASE 1: CELL SELECTED */}
            {selectedCell && (
              <div className="space-y-2.5">
                <div className="p-2 rounded-lg text-xs" style={{ backgroundColor: '#071222', border: '1px solid #162840' }}>
                  <div className="font-bold flex items-center justify-between" style={{ color: '#60a5fa' }}>
                    <span>Manufacturing Cell</span>
                    <span className="font-mono text-[10px] px-1.5 py-0.2 rounded" style={{ backgroundColor: '#0f2747', border: '1px solid #1e4a7a', color: '#93c5fd' }}>{selectedCell.id}</span>
                  </div>
                  <div className="text-[10px] mt-0.5" style={{ color: '#7ba3c8' }}>Enclosed safety perimeter cell</div>
                </div>

                {/* Direct Cell Run Action */}
                {(() => {
                  const rCount = placedComponents.filter(p => p.cellId === selectedCell.id && p.category === 'robot').length;
                  const fCount = placedComponents.filter(p => p.cellId === selectedCell.id && p.category === 'fixture').length;
                  const isEquipped = rCount > 0 && fCount > 0;
                  return (
                    <button
                      type="button"
                      onClick={() => handleRunSingleCell(selectedCell.id)}
                      disabled={isRouteRunning || !!cellFaults[selectedCell.id]}
                      className="w-full py-1.5 px-3 disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer"
                      style={{
                        backgroundColor: cellFaults[selectedCell.id]
                          ? '#7f1d1d'
                          : !isEquipped
                            ? '#334155'
                            : '#059669'
                      }}
                      title={!isEquipped ? 'Cell requires at least 1 robot and 1 fixture assigned before it can run' : ''}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>
                        {cellFaults[selectedCell.id]
                          ? 'Cell Faulted (Blocked)'
                          : !isEquipped
                            ? 'Cannot Run (Needs Robot & Fixture)'
                            : 'Run This Cell (Auto-stops at 100%)'}
                      </span>
                    </button>
                  );
                })()}

                {/* Safety Interlock & Fault Injection Box */}
                <div
                  className="p-2.5 rounded-lg text-xs flex items-center justify-between gap-2"
                  style={{
                    backgroundColor: cellFaults[selectedCell.id] ? '#2a0e14' : '#081726',
                    border: `1px solid ${cellFaults[selectedCell.id] ? '#7f1d1d' : '#162840'}`
                  }}
                >
                  <div className="min-w-0 flex-1 pr-1">
                    <div className="text-[10px] font-bold flex items-center gap-1 uppercase tracking-wider" style={{ color: cellFaults[selectedCell.id] ? '#f87171' : '#38bdf8' }}>
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{cellFaults[selectedCell.id] ? 'FAULT TRIPPED' : 'SAFETY INTERLOCK'}</span>
                    </div>
                    <div className="text-[10px] truncate mt-0.5" style={{ color: cellFaults[selectedCell.id] ? '#fca5a5' : '#7ba3c8' }}>
                      {cellFaults[selectedCell.id] ? cellFaults[selectedCell.id] : 'Status: Normal (Ready)'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleCellFault(selectedCell.id)}
                    className={`py-1 px-2.5 rounded text-[10px] font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap ${cellFaults[selectedCell.id]
                      ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-xs'
                      : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40'
                      }`}
                  >
                    {cellFaults[selectedCell.id] ? 'Clear Fault' : 'Trip Fault'}
                  </button>
                </div>

                {/* Cell Name */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider block" style={{ color: '#8ca8c7' }}>Cell Name</label>
                  <input
                    type="text"
                    value={selectedCell.name}
                    onChange={e => {
                      const val = e.target.value;
                      setCells(prev => prev.map(c => (c.id === selectedCell.id ? { ...c, name: val } : c)));
                    }}
                    className="w-full rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-blue-500"
                    style={{ backgroundColor: '#060d1a', border: '1px solid #1e3050', color: '#f1f5f9' }}
                  />
                </div>

                {/* Process Name / Operation */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider block" style={{ color: '#8ca8c7' }}>Operation</label>
                  <input
                    type="text"
                    value={selectedCell.processName}
                    onChange={e => {
                      const val = e.target.value;
                      setCells(prev => prev.map(c => (c.id === selectedCell.id ? { ...c, processName: val } : c)));
                    }}
                    placeholder="e.g. Tack Weld"
                    className="w-full rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-blue-500"
                    style={{ backgroundColor: '#060d1a', border: '1px solid #1e3050', color: '#f1f5f9' }}
                  />
                </div>

                {/* Assigned Robots */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-wider block" style={{ color: '#8ca8c7' }}>
                    Assigned Robots ({placedComponents.filter(p => p.cellId === selectedCell.id && p.category === 'robot').length})
                  </label>

                  <div className="space-y-1">
                    {placedComponents
                      .filter(p => p.cellId === selectedCell.id && p.category === 'robot')
                      .map(robot => (
                        <div
                          key={robot.id}
                          onClick={() => setSelectedId(robot.id)}
                          className="p-1.5 px-2 rounded-lg flex items-center justify-between text-xs cursor-pointer hover:border-indigo-500 transition-colors"
                          style={{ backgroundColor: '#070e1c', border: '1px solid #162840' }}
                          title="Click to configure robot properties"
                        >
                          <div className="min-w-0 flex-1 pr-1">
                            <div className="font-semibold text-[11px] truncate" style={{ color: '#c0d8f0' }}>{robot.name}</div>
                            <div className="font-mono text-[9px] truncate" style={{ color: '#4a7fa8' }}>{robot.id} • {robot.model || getNormalizedDisplayType(robot)} • {robot.weldProgram || 'PRG-AUTO'}</div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPlacedComponents(prev => prev.map(p => (p.id === robot.id ? { ...p, cellId: null } : p)));
                              showToast(`Unassigned ${robot.name} from ${selectedCell.name}`);
                            }}
                            className="p-1 text-slate-400 hover:text-rose-400 rounded shrink-0"
                            title="Remove from Cell"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                  </div>

                  {/* Add Robot Dropdown */}
                  <select
                    value=""
                    onChange={e => {
                      const defId = e.target.value;
                      if (!defId) return;
                      const def = allRobots.find(r => r.id === defId);
                      if (!def) return;

                      const { id: newId, name: newName } = allocateEquipmentIdentity(
                        'robot',
                        def,
                        placedComponents,
                        allRobots
                      );
                      const robotConfig = getDefaultRobotConfig(newId, selectedCell.id);
                      const newRobot: PlacedComponent = {
                        id: newId,
                        defId: def.id,
                        name: newName,
                        category: 'robot',
                        type: 'Robot',
                        cellId: selectedCell.id,
                        x: 0,
                        y: 0,
                        rotation: 0,
                        model: def.model ? def.model.replace(/kuka/gi, 'Panasonic').trim() : 'Panasonic TM-1400',
                        ...robotConfig
                      };
                      setPlacedComponents(prev => [...prev, newRobot]);
                      setSelectedId(newRobot.id);
                      showToast(`Added ${newRobot.name} (${newRobot.id}) into ${selectedCell.name}`);
                    }}
                    className="w-full rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                    style={{ backgroundColor: '#060d1a', border: '1px solid #1e3050', color: '#94b8d9' }}
                  >
                    <option value="">+ Add Robot to Cell...</option>
                    {allRobots.map(r => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.model || getNormalizedDisplayType(r)})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Assigned Fixtures */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-wider block" style={{ color: '#8ca8c7' }}>
                    Assigned Fixtures ({placedComponents.filter(p => p.cellId === selectedCell.id && p.category === 'fixture').length})
                  </label>

                  <div className="space-y-1">
                    {placedComponents
                      .filter(p => p.cellId === selectedCell.id && p.category === 'fixture')
                      .map(fixture => (
                        <div key={fixture.id} className="p-1.5 px-2 rounded-lg flex items-center justify-between text-xs" style={{ backgroundColor: '#070e1c', border: '1px solid #162840' }}>
                          <div className="min-w-0 flex-1 pr-1">
                            <div className="font-semibold text-[11px] truncate" style={{ color: '#c0d8f0' }}>{fixture.name}</div>
                            <div className="font-mono text-[9px] truncate" style={{ color: '#4a7fa8' }}>{fixture.id} • {getNormalizedDisplayType(fixture)}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setPlacedComponents(prev => prev.map(p => (p.id === fixture.id ? { ...p, cellId: null } : p)));
                              showToast(`Unassigned ${fixture.name} from ${selectedCell.name}`);
                            }}
                            className="p-1 text-slate-400 hover:text-rose-400 rounded shrink-0"
                            title="Remove from Cell"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                  </div>

                  {/* Add Fixture Dropdown */}
                  <select
                    value=""
                    onChange={e => {
                      const defId = e.target.value;
                      if (!defId) return;
                      const def = allFixtures.find(f => f.id === defId);
                      if (!def) return;

                      const { id: newId, name: newName } = allocateEquipmentIdentity(
                        'fixture',
                        def,
                        placedComponents,
                        allFixtures
                      );
                      const newFixture: PlacedComponent = {
                        id: newId,
                        defId: def.id,
                        name: newName,
                        category: 'fixture',
                        type: 'Fixture',
                        cellId: selectedCell.id,
                        x: 0,
                        y: 0,
                        rotation: 0,
                        model: def.model ? def.model.replace(/kuka/gi, '').trim() : 'FX-01'
                      };
                      setPlacedComponents(prev => [...prev, newFixture]);
                      showToast(`Added ${newFixture.name} into ${selectedCell.name}`);
                    }}
                    className="w-full rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                    style={{ backgroundColor: '#060d1a', border: '1px solid #1e3050', color: '#94b8d9' }}
                  >
                    <option value="">+ Add Fixture to Cell...</option>
                    {allFixtures.map(f => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({getNormalizedDisplayType(f)})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Programs (Panasonic OEM — per Cell) */}
                <div className="space-y-2 pt-2" style={{ borderTop: '1px solid #162840' }}>
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-bold uppercase tracking-wider block" style={{ color: '#8ca8c7' }}>
                      Programs ({(selectedCell.programs || []).length})
                    </label>
                  </div>

                  {(selectedCell.programs && selectedCell.programs.length > 0
                    ? selectedCell.programs
                    : [{ id: 'PROG_1', subPrograms: [{ name: 'SUB_1', beads: 3, secondsPerBead: 4 }] } as ProgramDef]
                  ).map((prog, pIdx) => (
                    <div
                      key={pIdx}
                      className="p-2 rounded-lg space-y-2"
                      style={{ backgroundColor: '#070e1c', border: '1px solid #162840' }}
                    >
                      {/* Program Header */}
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={prog.id}
                          onChange={e => {
                            const val = e.target.value;
                            const progs = [...(selectedCell.programs || [{ id: 'PROG_1', subPrograms: [{ name: 'SUB_1', beads: 3, secondsPerBead: 4 }] }])];
                            progs[pIdx] = { ...progs[pIdx], id: val };
                            setCells(prev => prev.map(c => c.id === selectedCell.id ? { ...c, programs: progs } : c));
                          }}
                          placeholder="e.g. PROG_1"
                          className="flex-1 min-w-0 bg-transparent text-xs font-mono font-bold focus:outline-none focus:ring-1 focus:ring-blue-500 rounded px-1.5 py-0.5"
                          style={{ color: '#f1f5f9' }}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const progs = [...(selectedCell.programs || [])];
                            progs.splice(pIdx, 1);
                            setCells(prev => prev.map(c => c.id === selectedCell.id ? { ...c, programs: progs } : c));
                          }}
                          className="shrink-0 whitespace-nowrap text-[11px] font-semibold hover:opacity-80 transition-opacity flex items-center gap-0.5 cursor-pointer"
                          style={{ color: '#fb7185' }}
                          title="Delete Program"
                        >
                          &times; program
                        </button>
                      </div>

                      {/* Sub-Programs */}
                      <div className="space-y-1.5">
                        {prog.subPrograms.map((sp, sIdx) => {
                          const subKey = `${selectedCell.id}-${pIdx}-${sIdx}`;
                          const isExpanded = !!expandedSubProgs[subKey];
                          const updateSubField = (patch: Partial<SubProgramDef>) => {
                            const progs = [...(selectedCell.programs || [{ id: 'PROG_1', subPrograms: [{ name: 'SUB_1', beads: 3, secondsPerBead: 4 }] }])];
                            const subs = [...progs[pIdx].subPrograms];
                            subs[sIdx] = { ...subs[sIdx], ...patch };
                            progs[pIdx] = { ...progs[pIdx], subPrograms: subs };
                            setCells(prev => prev.map(c => c.id === selectedCell.id ? { ...c, programs: progs } : c));
                          };
                          const subTotalSec = (sp.beads || 0) * (sp.secondsPerBead || 0);
                          return (
                            <div key={sIdx} className="rounded-md p-1.5 space-y-1.5" style={{ backgroundColor: '#050c18', border: '1px solid #162840' }}>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={sp.name}
                                  onChange={e => updateSubField({ name: e.target.value })}
                                  placeholder="sub-program name"
                                  className="flex-1 min-w-0 rounded-md px-2 py-1 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-blue-400"
                                  style={{ backgroundColor: '#071222', border: '1px solid #1e3050', color: '#e2e8f0' }}
                                />
                                <input
                                  type="number"
                                  min={1}
                                  value={sp.beads}
                                  onChange={e => updateSubField({ beads: Number(e.target.value) || 1 })}
                                  className="w-12 rounded-md px-1.5 py-1 text-xs font-mono text-center focus:outline-none focus:ring-1 focus:ring-blue-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                  style={{ backgroundColor: '#071222', border: '1px solid #1e3050', color: '#38bdf8' }}
                                  title="Beads count"
                                />
                                <input
                                  type="number"
                                  min={0.5}
                                  step={0.5}
                                  value={sp.secondsPerBead}
                                  onChange={e => updateSubField({ secondsPerBead: Number(e.target.value) || 1 })}
                                  className="w-12 rounded-md px-1.5 py-1 text-xs font-mono text-center focus:outline-none focus:ring-1 focus:ring-blue-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                  style={{ backgroundColor: '#071222', border: '1px solid #1e3050', color: '#38bdf8' }}
                                  title="Seconds per bead"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const progs = [...(selectedCell.programs || [])];
                                    const subs = [...progs[pIdx].subPrograms];
                                    subs.splice(sIdx, 1);
                                    progs[pIdx] = { ...progs[pIdx], subPrograms: subs };
                                    setCells(prev => prev.map(c => c.id === selectedCell.id ? { ...c, programs: progs } : c));
                                  }}
                                  className="w-5 h-5 flex items-center justify-center hover:opacity-80 text-sm font-bold transition-opacity cursor-pointer rounded shrink-0"
                                  style={{ color: '#fb7185' }}
                                  title="Remove sub-program"
                                >
                                  &times;
                                </button>
                              </div>

                              <div className="flex items-center justify-between text-[10px]">
                                <button
                                  type="button"
                                  onClick={() => setExpandedSubProgs(prev => ({ ...prev, [subKey]: !prev[subKey] }))}
                                  className="hover:opacity-80 font-semibold flex items-center gap-1 cursor-pointer"
                                  style={{ color: '#38bdf8' }}
                                >
                                  <span>{isExpanded ? '▾' : '▸'}</span>
                                  <span>Weld parameters</span>
                                </button>
                                <span className="font-mono" style={{ color: '#94a3b8' }}>
                                  {sp.beads || 0} &times; {sp.secondsPerBead || 0}s ({subTotalSec.toFixed(1)}s)
                                </span>
                              </div>

                              {isExpanded && (
                                <div className="pt-1.5 space-y-1.5 text-[10px]" style={{ borderTop: '1px solid #162840' }}>
                                  {[
                                    { label: 'Current (A)', minKey: 'currentMin' as const, maxKey: 'currentMax' as const, step: '1' },
                                    { label: 'Voltage (V)', minKey: 'voltageMin' as const, maxKey: 'voltageMax' as const, step: '0.1' },
                                    { label: 'Wire Feed (m/min)', minKey: 'wireFeedMin' as const, maxKey: 'wireFeedMax' as const, step: '0.1' },
                                    { label: 'Travel Speed', minKey: 'travelSpeedMin' as const, maxKey: 'travelSpeedMax' as const, step: '1' },
                                  ].map(param => (
                                    <div key={param.minKey} className="flex items-center justify-between gap-2">
                                      <span className="truncate" style={{ color: '#94a3b8' }}>{param.label}</span>
                                      <div className="flex items-center gap-1 shrink-0">
                                        <input
                                          type="number"
                                          step={param.step}
                                          value={sp[param.minKey] ?? ''}
                                          placeholder="robot"
                                          onChange={e => {
                                            const raw = e.target.value;
                                            updateSubField({ [param.minKey]: raw === '' ? undefined : Number(raw) });
                                          }}
                                          className="w-14 rounded px-1.5 py-0.5 text-[11px] font-mono text-center focus:outline-none focus:ring-1 focus:ring-blue-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                          style={{ backgroundColor: '#071222', border: '1px solid #1e3050', color: '#f1f5f9' }}
                                          title="Min (leave empty for robot default)"
                                        />
                                        <span style={{ color: '#64748b' }}>–</span>
                                        <input
                                          type="number"
                                          step={param.step}
                                          value={sp[param.maxKey] ?? ''}
                                          placeholder="robot"
                                          onChange={e => {
                                            const raw = e.target.value;
                                            updateSubField({ [param.maxKey]: raw === '' ? undefined : Number(raw) });
                                          }}
                                          className="w-14 rounded px-1.5 py-0.5 text-[11px] font-mono text-center focus:outline-none focus:ring-1 focus:ring-blue-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                          style={{ backgroundColor: '#071222', border: '1px solid #1e3050', color: '#f1f5f9' }}
                                          title="Max (leave empty for robot default)"
                                        />
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex items-center justify-between pt-1 text-[10px] font-mono" style={{ borderTop: '1px dashed #162840' }}>
                        <span style={{ color: '#8ca8c7' }}>Total cycle:</span>
                        <span className="font-bold" style={{ color: '#22d3ee' }}>
                          {prog.subPrograms.reduce((sum, s) => sum + (s.beads || 0) * (s.secondsPerBead || 0), 0).toFixed(1)}s
                        </span>
                      </div>

                      {/* + Sub-program */}
                      <button
                        type="button"
                        onClick={() => {
                          const progs = [...(selectedCell.programs || [{ id: 'PROG_1', subPrograms: [{ name: 'SUB_1', beads: 3, secondsPerBead: 4 }] }])];
                          const subs = [...progs[pIdx].subPrograms];
                          subs.push({ name: `SUB_${subs.length + 1}`, beads: 3, secondsPerBead: 4 });
                          progs[pIdx] = { ...progs[pIdx], subPrograms: subs };
                          setCells(prev => prev.map(c => c.id === selectedCell.id ? { ...c, programs: progs } : c));
                        }}
                        className="text-[11px] font-medium px-2 py-0.5 rounded border border-dashed hover:opacity-85 transition-opacity flex items-center gap-1 cursor-pointer"
                        style={{ backgroundColor: '#081726', color: '#38bdf8', borderColor: 'rgba(56, 189, 248, 0.45)' }}
                      >
                        + Sub-program
                      </button>
                    </div>
                  ))}

                  {/* + Program */}
                  <button
                    type="button"
                    onClick={() => {
                      const progs = [...(selectedCell.programs || [])];
                      progs.push({
                        id: `PROG_${progs.length + 1}`,
                        subPrograms: [{ name: 'SUB_1', beads: 3, secondsPerBead: 4 }]
                      });
                      setCells(prev => prev.map(c => c.id === selectedCell.id ? { ...c, programs: progs } : c));
                    }}
                    className="w-full py-1.5 px-2 rounded-lg text-xs font-medium border border-dashed hover:opacity-85 transition-opacity flex items-center justify-center gap-1 cursor-pointer"
                    style={{ backgroundColor: '#071222', color: '#60a5fa', borderColor: 'rgba(96, 165, 250, 0.4)' }}
                  >
                    + Program
                  </button>
                </div>

                {/* Delete Cell */}
                <div className="pt-2" style={{ borderTop: '1px solid #162840' }}>
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="w-full py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    style={{ backgroundColor: '#200e12', color: '#f87171', border: '1px solid #451a20' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete Cell
                  </button>
                </div>
              </div>
            )}

            {/* CASE 2: COMPONENT SELECTED */}
            {selectedComponent && (
              <div className="space-y-2.5">
                <div className="p-2 rounded-lg text-xs" style={{ backgroundColor: '#071222', border: '1px solid #162840' }}>
                  <div className="font-bold flex items-center justify-between" style={{ color: '#60a5fa' }}>
                    <span>{selectedComponent.category.toUpperCase()} COMPONENT</span>
                    <span className="font-mono text-[10px] px-1.5 py-0.2 rounded" style={{ backgroundColor: '#0f2747', border: '1px solid #1e4a7a', color: '#93c5fd' }}>
                      {selectedComponent.id}
                    </span>
                  </div>
                  <div className="text-[10px] mt-0.5" style={{ color: '#7ba3c8' }}>{selectedComponent.name} • {getNormalizedDisplayType(selectedComponent)}</div>
                </div>

                {/* Type Dropdown */}
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold shrink-0 w-24" style={{ color: '#8ca8c7' }}>Type</label>
                  <select
                    value={getNormalizedDisplayType(selectedComponent)}
                    onChange={e => {
                      const val = e.target.value;
                      setPlacedComponents(prev => prev.map(p => (p.id === selectedComponent.id ? { ...p, type: val } : p)));
                    }}
                    className="flex-1 rounded-lg px-2 py-1 text-xs font-medium focus:outline-none"
                    style={{ backgroundColor: '#060d1a', border: '1px solid #1e3050', color: '#f1f5f9' }}
                  >
                    <option value="Robot">Robot</option>
                    <option value="Fixture">Fixture</option>
                    <option value="Load Station">Load Station</option>
                    <option value="Unload Station">Unload Station</option>
                  </select>
                </div>

                {/* ID input */}
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold shrink-0 w-24" style={{ color: '#8ca8c7' }}>ID</label>
                  <input
                    type="text"
                    value={selectedComponent.id}
                    onChange={e => {
                      const val = e.target.value;
                      setPlacedComponents(prev => prev.map(p => (p.id === selectedComponent.id ? { ...p, id: val } : p)));
                    }}
                    className="flex-1 rounded-lg px-2 py-1 text-xs font-mono font-bold focus:outline-none"
                    style={{ backgroundColor: '#060d1a', border: '1px solid #1e3050', color: '#f1f5f9' }}
                  />
                </div>

                {/* Model input */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider block" style={{ color: '#8ca8c7' }}>Model</label>
                  <input
                    type="text"
                    value={selectedComponent.model || ''}
                    onChange={e => {
                      const val = e.target.value;
                      handleUpdateSelectedComponent({ model: val });
                    }}
                    placeholder="e.g. Panasonic TM-1400"
                    className="w-full rounded-lg px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                    style={{ backgroundColor: '#060d1a', border: '1px solid #1e3050', color: '#f1f5f9' }}
                  />
                </div>

                {/* Cell dropdown */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider block" style={{ color: '#8ca8c7' }}>Cell Assignment</label>
                  <select
                    value={selectedComponent.cellId || ''}
                    onChange={e => {
                      const val = e.target.value || null;
                      handleUpdateSelectedComponent({ cellId: val });
                      showToast(val ? `Assigned into ${val}` : 'Moved to Free Floor');
                    }}
                    className="w-full rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                    style={{ backgroundColor: '#060d1a', border: '1px solid #1e3050', color: '#f1f5f9' }}
                  >
                    <option value="">None (Free Floor)</option>
                    {cells.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.id})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Fixture dropdown */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider block" style={{ color: '#8ca8c7' }}>Fixture</label>
                  <select
                    value={propFixtureId}
                    onChange={e => {
                      const val = e.target.value;
                      setPropFixtureId(val);
                      handleUpdateSelectedComponent({ fixtureId: val });
                    }}
                    className="w-full rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                    style={{ backgroundColor: '#060d1a', border: '1px solid #1e3050', color: '#f1f5f9' }}
                  >
                    <option value="FX-01">FX-01 (Weld Table)</option>
                    <option value="FX-02">FX-02 (Rotary Tilt)</option>
                    <option value="FX-03">FX-03 (Pneu Clamp)</option>
                    <option value="FX-04">FX-04 (Final Jig)</option>
                    <option value="None">None</option>
                  </select>
                </div>

                {/* Program & Sub-Program Specification (Panasonic OEM Architecture) */}
                <div className="p-2.5 rounded-lg text-xs space-y-2" style={{ backgroundColor: '#071222', border: '1px solid #162840' }}>
                  <div className="flex items-center justify-between pb-1" style={{ borderBottom: '1px solid #162840' }}>
                    <div className="flex items-center gap-1.5">
                      <FileSpreadsheet className="w-3.5 h-3.5 text-blue-400" />
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                        Program &amp; Sub-Programs
                      </span>
                    </div>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded font-bold text-sky-400 bg-sky-950/60 border border-sky-800/80">
                      {propWeldProgram}
                    </span>
                  </div>

                  {/* Main Program */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider block" style={{ color: '#8ca8c7' }}>
                      Program Name
                    </label>
                    <input
                      type="text"
                      value={propWeldProgram}
                      onChange={e => {
                        const val = e.target.value;
                        setPropWeldProgram(val);
                        handleUpdateSelectedComponent({ weldProgram: val });
                      }}
                      placeholder="e.g. PROG_1"
                      className="w-full rounded px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                      style={{ backgroundColor: '#060d1a', border: '1px solid #1e3050', color: '#f1f5f9' }}
                    />
                  </div>
                </div>

                {/* Cycle Time (s) Min / Max */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider block" style={{ color: '#8ca8c7' }}>Cycle Time (s)</label>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 flex items-center gap-1.5 bg-[#060d1a] border border-[#1e3050] rounded-lg px-2 py-1">
                      <span className="text-[10px] text-slate-400">Min</span>
                      <input
                        type="number"
                        value={propCycleTimeMin}
                        onChange={e => {
                          const val = Number(e.target.value);
                          setPropCycleTimeMin(val);
                          handleUpdateSelectedComponent({ cycleTimeMin: val });
                        }}
                        className="w-full text-xs font-mono bg-transparent text-white focus:outline-none text-right [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                      <span className="text-[10px] text-slate-400">s</span>
                    </div>
                    <div className="flex-1 flex items-center gap-1.5 bg-[#060d1a] border border-[#1e3050] rounded-lg px-2 py-1">
                      <span className="text-[10px] text-slate-400">Max</span>
                      <input
                        type="number"
                        value={propCycleTimeMax}
                        onChange={e => {
                          const val = Number(e.target.value);
                          setPropCycleTimeMax(val);
                          handleUpdateSelectedComponent({ cycleTimeMax: val });
                        }}
                        className="w-full text-xs font-mono bg-transparent text-white focus:outline-none text-right [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                      <span className="text-[10px] text-slate-400">s</span>
                    </div>
                  </div>
                </div>

                {/* Default weld parameters */}
                <div className="pt-2 space-y-2" style={{ borderTop: '1px solid #162840' }}>
                  <label className="text-[10px] font-bold uppercase tracking-wider block" style={{ color: '#8ca8c7' }}>Default weld parameters</label>

                  {/* Current (A) */}
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-[10px] font-semibold shrink-0 w-20 truncate" style={{ color: '#8ca8c7' }}>Current (A)</span>
                    <div className="flex items-center gap-1.5 flex-1 justify-end">
                      <input
                        type="number"
                        value={propCurrentMin}
                        onChange={e => {
                          const val = Number(e.target.value);
                          setPropCurrentMin(val);
                          handleUpdateSelectedComponent({ currentMin: val });
                        }}
                        className="w-16 rounded px-1.5 py-1 text-xs font-mono text-center focus:outline-none focus:ring-1 focus:ring-blue-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        style={{ backgroundColor: '#060d1a', border: '1px solid #1e3050', color: '#f1f5f9' }}
                      />
                      <span className="text-slate-500">–</span>
                      <input
                        type="number"
                        value={propCurrentMax}
                        onChange={e => {
                          const val = Number(e.target.value);
                          setPropCurrentMax(val);
                          handleUpdateSelectedComponent({ currentMax: val });
                        }}
                        className="w-16 rounded px-1.5 py-1 text-xs font-mono text-center focus:outline-none focus:ring-1 focus:ring-blue-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        style={{ backgroundColor: '#060d1a', border: '1px solid #1e3050', color: '#f1f5f9' }}
                      />
                    </div>
                  </div>

                  {/* Voltage (V) */}
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-[10px] font-semibold shrink-0 w-20 truncate" style={{ color: '#8ca8c7' }}>Voltage (V)</span>
                    <div className="flex items-center gap-1.5 flex-1 justify-end">
                      <input
                        type="number"
                        step="0.1"
                        value={propVoltageMin}
                        onChange={e => {
                          const val = Number(e.target.value);
                          setPropVoltageMin(val);
                          handleUpdateSelectedComponent({ voltageMin: val });
                        }}
                        className="w-16 rounded px-1.5 py-1 text-xs font-mono text-center focus:outline-none focus:ring-1 focus:ring-blue-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        style={{ backgroundColor: '#060d1a', border: '1px solid #1e3050', color: '#f1f5f9' }}
                      />
                      <span className="text-slate-500">–</span>
                      <input
                        type="number"
                        step="0.1"
                        value={propVoltageMax}
                        onChange={e => {
                          const val = Number(e.target.value);
                          setPropVoltageMax(val);
                          handleUpdateSelectedComponent({ voltageMax: val });
                        }}
                        className="w-16 rounded px-1.5 py-1 text-xs font-mono text-center focus:outline-none focus:ring-1 focus:ring-blue-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        style={{ backgroundColor: '#060d1a', border: '1px solid #1e3050', color: '#f1f5f9' }}
                      />
                    </div>
                  </div>

                  {/* Wire Feed (m/min) */}
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-[10px] font-semibold shrink-0 w-20 truncate" style={{ color: '#8ca8c7' }}>Wire Feed</span>
                    <div className="flex items-center gap-1.5 flex-1 justify-end">
                      <input
                        type="number"
                        step="0.1"
                        value={propWireFeedMin}
                        onChange={e => {
                          const val = Number(e.target.value);
                          setPropWireFeedMin(val);
                          handleUpdateSelectedComponent({ wireFeedMin: val });
                        }}
                        className="w-16 rounded px-1.5 py-1 text-xs font-mono text-center focus:outline-none focus:ring-1 focus:ring-blue-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        style={{ backgroundColor: '#060d1a', border: '1px solid #1e3050', color: '#f1f5f9' }}
                      />
                      <span className="text-slate-500">–</span>
                      <input
                        type="number"
                        step="0.1"
                        value={propWireFeedMax}
                        onChange={e => {
                          const val = Number(e.target.value);
                          setPropWireFeedMax(val);
                          handleUpdateSelectedComponent({ wireFeedMax: val });
                        }}
                        className="w-16 rounded px-1.5 py-1 text-xs font-mono text-center focus:outline-none focus:ring-1 focus:ring-blue-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        style={{ backgroundColor: '#060d1a', border: '1px solid #1e3050', color: '#f1f5f9' }}
                      />
                    </div>
                  </div>

                  {/* Travel Speed */}
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-[10px] font-semibold shrink-0 w-20 truncate" style={{ color: '#8ca8c7' }}>Travel Speed</span>
                    <div className="flex items-center gap-1.5 flex-1 justify-end">
                      <input
                        type="number"
                        value={propTravelSpeedMin}
                        onChange={e => {
                          const val = Number(e.target.value);
                          setPropTravelSpeedMin(val);
                          handleUpdateSelectedComponent({ travelSpeedMin: val });
                        }}
                        className="w-16 rounded px-1.5 py-1 text-xs font-mono text-center focus:outline-none focus:ring-1 focus:ring-blue-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        style={{ backgroundColor: '#060d1a', border: '1px solid #1e3050', color: '#f1f5f9' }}
                      />
                      <span className="text-slate-500">–</span>
                      <input
                        type="number"
                        value={propTravelSpeedMax}
                        onChange={e => {
                          const val = Number(e.target.value);
                          setPropTravelSpeedMax(val);
                          handleUpdateSelectedComponent({ travelSpeedMax: val });
                        }}
                        className="w-16 rounded px-1.5 py-1 text-xs font-mono text-center focus:outline-none focus:ring-1 focus:ring-blue-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        style={{ backgroundColor: '#060d1a', border: '1px solid #1e3050', color: '#f1f5f9' }}
                      />
                    </div>
                  </div>
                </div>

                {/* Apply Button */}
                <div className="pt-2" style={{ borderTop: '1px solid #162840' }}>
                  <button
                    type="button"
                    onClick={() => {
                      handleUpdateSelectedComponent({
                        weldProgram: propWeldProgram,
                        currentMin: propCurrentMin,
                        currentMax: propCurrentMax,
                        voltageMin: propVoltageMin,
                        voltageMax: propVoltageMax,
                        wireFeedMin: propWireFeedMin,
                        wireFeedMax: propWireFeedMax,
                        travelSpeedMin: propTravelSpeedMin,
                        travelSpeedMax: propTravelSpeedMax,
                        cycleTimeMin: propCycleTimeMin,
                        cycleTimeMax: propCycleTimeMax,
                        fixtureId: propFixtureId
                      });
                      showToast(`Applied configuration to ${selectedComponent.name} (${selectedComponent.id})`);
                    }}
                    className="w-full py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Apply Configuration</span>
                  </button>
                </div>

                {/* Actions: Duplicate / Delete */}
                <div className="pt-2 flex gap-2" style={{ borderTop: '1px solid #162840' }}>
                  <button
                    type="button"
                    onClick={handleDuplicateSelected}
                    className="flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    style={{ backgroundColor: '#0e1c31', color: '#94b8d9', border: '1px solid #1e3458' }}
                  >
                    <Copy className="w-3.5 h-3.5" /> Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    style={{ backgroundColor: '#200e12', color: '#f87171', border: '1px solid #451a20' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </div>
              </div>
            )}

            {/* CASE 3: NOTHING SELECTED */}
            {!selectedCell && !selectedComponent && (
              <div className="space-y-3 text-xs flex flex-col h-full">
                <div className="p-3 rounded-xl text-center" style={{ backgroundColor: '#071020', border: '1px dashed #1e3050' }}>
                  <Eye className="w-6 h-6 mx-auto mb-1.5" style={{ color: '#4a7fa8' }} />
                  <p className="font-bold text-[11px]" style={{ color: '#c0d8f0' }}>No Component Selected</p>
                  <p className="text-[10px] mt-1 leading-relaxed" style={{ color: '#4a7fa8' }}>Click any cell or component on the canvas to inspect and edit its properties.</p>
                </div>

                <div className="rounded-xl p-3 space-y-2" style={{ backgroundColor: '#081120', border: '1px solid #162840' }}>
                  <h4 className="font-bold text-[10px] uppercase tracking-wider pb-1" style={{ color: '#7ba3c8', borderBottom: '1px solid #162840' }}>Layout Overview</h4>
                  <div className="flex justify-between py-1.5 text-[11px]" style={{ borderBottom: '1px solid #142035' }}>
                    <span style={{ color: '#94b8d9' }}>Total Cells:</span>
                    <span className="font-mono font-bold text-white">{cells.length}</span>
                  </div>
                  <div className="flex justify-between py-1.5 text-[11px]" style={{ borderBottom: '1px solid #142035' }}>
                    <span style={{ color: '#94b8d9' }}>Robots on Floor:</span>
                    <span className="font-mono font-bold text-white">{placedComponents.filter(p => p.category === 'robot').length}</span>
                  </div>
                  <div className="flex justify-between py-1.5 text-[11px]" style={{ borderBottom: '1px solid #142035' }}>
                    <span style={{ color: '#94b8d9' }}>Fixtures Installed:</span>
                    <span className="font-mono font-bold text-white">{placedComponents.filter(p => p.category === 'fixture').length}</span>
                  </div>
                  <div className="flex justify-between py-1.5 text-[11px]">
                    <span style={{ color: '#94b8d9' }}>Routing Stages:</span>
                    <span className="font-mono font-bold" style={{ color: '#38bdf8' }}>{routingSequence.length} Steps</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>



      {/* ── MODAL: CREATE CUSTOM COMPONENT (+) ── */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-fade-in">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/80">
              <div className="flex items-center gap-2">
                {modalCategory === 'robot' ? (
                  <Cpu className="w-4 h-4 text-indigo-600" />
                ) : (
                  <Sliders className="w-4 h-4 text-amber-600" />
                )}
                <h3 className="text-sm font-bold text-slate-900">
                  {editingComponent ? 'Edit' : 'Create New'} {modalCategory === 'robot' ? 'Robot' : 'Fixture'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsCreateModalOpen(false);
                  setEditingComponent(null);
                }}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomComponent} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Component Name</label>
                <input
                  type="text"
                  value={newCompName}
                  onChange={e => setNewCompName(e.target.value)}
                  placeholder={editingComponent?.name || (modalCategory === 'robot' ? 'Robot' : 'Fixture')}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500 transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Model / ID Code</label>
                <input
                  type="text"
                  value={newCompModel}
                  onChange={e => setNewCompModel(e.target.value)}
                  placeholder={modalCategory === 'robot' ? 'e.g. Panasonic TM-1400' : 'e.g. Rotary Table RT-500'}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500 transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Optional Description</label>
                <textarea
                  rows={2}
                  value={newCompDesc}
                  onChange={e => setNewCompDesc(e.target.value)}
                  placeholder={modalCategory === 'robot' ? 'Operational specifications, payload, reach, or weld specs...' : 'e.g. clamp type, table size, load capacity...'}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500 transition-colors"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreateModalOpen(false);
                    setEditingComponent(null);
                  }}
                  className="btn-ghost text-xs py-1.5 px-3"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary text-xs py-1.5 px-4 shadow-sm"
                >
                  {editingComponent ? 'Save Changes' : 'Save to Library'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}



      {/* ── 5. CSV DATA PREVIEW MODAL ── */}
      {previewingCsv && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] animate-in fade-in-50 zoom-in-95">
            {/* Modal Header */}
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200">
                  <FileSpreadsheet className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <span>{previewingCsv.filename}</span>
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                      {previewingCsv.qualityScore}% Quality PASS
                    </span>
                  </h3>
                  <div className="text-xs text-slate-500">
                    {previewingCsv.stageName} • {previewingCsv.processName} • Part: {previewingCsv.partSerial} • {previewingCsv.timestamp}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setPreviewingCsv(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Tab switch */}
            <div className="px-4 pt-3 bg-white border-b border-slate-100 flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setPreviewTab('table')}
                className={`pb-2 px-2 font-bold border-b-2 transition-all flex items-center gap-1.5 ${previewTab === 'table'
                  ? 'border-emerald-600 text-emerald-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
              >
                <Table className="w-3.5 h-3.5" />
                <span>Formatted Data Table</span>
              </button>

              <button
                type="button"
                onClick={() => setPreviewTab('raw')}
                className={`pb-2 px-2 font-bold border-b-2 transition-all flex items-center gap-1.5 ${previewTab === 'raw'
                  ? 'border-emerald-600 text-emerald-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Raw CSV File</span>
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 overflow-y-auto flex-1 space-y-4">
              {previewTab === 'table' ? (
                <>
                  {/* Summary Metric Parameters */}
                  <div>
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Run Summary & Parameters
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {previewingCsv.summaryRows.map((s, idx) => (
                        <div key={idx} className="p-2 rounded-lg bg-slate-50 border border-slate-200/80">
                          <div className="text-[10px] text-slate-400 font-semibold">{s.metric}</div>
                          <div className="text-xs font-bold text-slate-900 truncate mt-0.5">{s.value}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Time Series Telemetry Table */}
                  <div>
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-amber-500 fill-current" />
                      Time-Series Weld Telemetry Log
                    </h4>
                    <div className="border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-slate-100 text-slate-600 font-bold border-b border-slate-200">
                          <tr>
                            <th className="p-2">#</th>
                            <th className="p-2">Time</th>
                            <th className="p-2">Phase</th>
                            <th className="p-2">Robot</th>
                            <th className="p-2">Current</th>
                            <th className="p-2">Voltage</th>
                            <th className="p-2">Wire Feed</th>
                            <th className="p-2">Gas Flow</th>
                            <th className="p-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {previewingCsv.telemetryRows.map(row => (
                            <tr key={row.sampleIndex} className="hover:bg-slate-50">
                              <td className="p-2 font-mono text-slate-400">{row.sampleIndex}</td>
                              <td className="p-2 font-mono text-slate-600">{row.timeOffset}</td>
                              <td className="p-2 font-semibold text-slate-800">{row.phase}</td>
                              <td className="p-2 font-mono font-bold text-indigo-700">{row.robotId}</td>
                              <td className="p-2 font-mono text-slate-700">{row.currentA} A</td>
                              <td className="p-2 font-mono text-slate-700">{row.voltageV} V</td>
                              <td className="p-2 font-mono text-slate-700">{row.wireSpeedMMin} m/min</td>
                              <td className="p-2 font-mono text-slate-700">{row.gasFlowLMin} L/min</td>
                              <td className="p-2">
                                <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded text-[10px] font-semibold">
                                  {row.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              ) : (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs text-slate-500 font-medium">Standard RFC-4180 Comma Separated Values</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(previewingCsv.csvContent);
                        showToast('CSV content copied to clipboard!');
                      }}
                      className="text-xs text-blue-600 hover:text-blue-800 font-semibold flex items-center gap-1"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy to Clipboard</span>
                    </button>
                  </div>
                  <pre className="bg-slate-900 text-slate-100 font-mono text-xs p-3.5 rounded-xl overflow-x-auto max-h-[380px] border border-slate-800 leading-relaxed selection:bg-emerald-500 selection:text-white">
                    {previewingCsv.csvContent}
                  </pre>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                Generated from active route telemetry
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewingCsv(null)}
                  className="btn-ghost text-xs py-1.5 px-3"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => triggerDownloadCsv(previewingCsv.filename, previewingCsv.csvContent)}
                  className="btn-primary text-xs py-1.5 px-4 flex items-center gap-1.5 shadow-sm bg-emerald-600 hover:bg-emerald-700 border-emerald-700 text-white"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download .CSV File</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
