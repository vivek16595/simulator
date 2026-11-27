import React, { useState, useMemo } from 'react';
import { useShopFloor } from '../context/ShopFloorContext';
import { api } from '../services/api';
import { Cell, WorkpieceRoutingState } from '../types';
import { CreateCellModal } from '../components/CreateCellModal';
import { CellDetailsModal } from '../components/CellDetailsModal';
import { RouteSequenceModal } from '../components/RouteSequenceModal';
import { ProductionWorkflowVisualizer } from '../components/ProductionWorkflowVisualizer';
import {
  Layers,
  Cpu,
  Box,
  Play,
  Square,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Search,
  ArrowRight,
  Clock,
  ShieldAlert,
  RefreshCw,
  Radio,
  PackageCheck,
  Sliders,
  ChevronRight,
  Activity,
  Check,
  Zap,
  ArrowUpRight
} from 'lucide-react';

export const Dashboard: React.FC = () => {
  const {
    cells,
    routes,
    routedWorkpieces,
    routingHistory,
    equipment,
    isConnected,
    refreshAll
  } = useShopFloor();

  // Modals state
  const [isCreateCellOpen, setIsCreateCellOpen] = useState(false);
  const [isRouteSequenceOpen, setIsRouteSequenceOpen] = useState(false);
  const [selectedCellForDetails, setSelectedCellForDetails] = useState<Cell | null>(null);

  // Filters & Search for Cells
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Running' | 'Busy' | 'Idle' | 'Maintenance' | 'Error'>('ALL');

  // Dispatch Part Notification
  const [dispatchLoading, setDispatchLoading] = useState(false);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Dispatch a new workpiece into Step 1 cell with automatic routing
  const handleDispatchNewPart = async () => {
    try {
      setDispatchLoading(true);
      setNotification(null);

      // Use default route or first available
      const route = routes.length > 0 ? routes[0] : null;
      if (!route || route.steps.length === 0) {
        throw new Error('No production route defined. Please click "Configure Route" to define a cell sequence.');
      }

      // Generate a unique workpiece serial
      const workpieceId = `WP-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

      await api.assignWorkpieceRoute(workpieceId, route.id);
      await refreshAll();

      setNotification({
        type: 'success',
        text: `Part '${workpieceId}' dispatched into ${route.steps[0].cellName || route.steps[0].cellId}. Automated production routing initiated!`
      });

      // Auto-clear notification after 5s
      setTimeout(() => setNotification(null), 5000);
    } catch (err: any) {
      setNotification({ type: 'error', text: err.message });
    } finally {
      setDispatchLoading(false);
    }
  };

  // Metrics computation for Main Cell Overview
  const metrics = useMemo(() => {
    const totalCells = cells.length;
    let runningCount = 0;
    let busyCount = 0;
    let idleCount = 0;
    let maintenanceCount = 0;
    let errorCount = 0;

    cells.forEach(c => {
      const isFaulted = c.status === 'Faulted' || c.robots.some(r => r.status === 'Faulted') || c.fixtures.some(f => f.status === 'Faulted');
      const isDone = c.status === 'Done' || c.status === 'Completed' || (c.fixtures[0]?.progressPct === 100);
      const isRunning = c.status === 'Running' && !isDone;

      if (isFaulted) errorCount++;
      else if (isRunning) runningCount++;
      else if (c.status === 'Draft') maintenanceCount++;
      else if (isDone) busyCount++;
      else idleCount++;
    });

    const activeParts = routedWorkpieces.filter(wp => wp.status !== 'Completed');
    const completedParts = routedWorkpieces.filter(wp => wp.status === 'Completed');
    const processingParts = routedWorkpieces.filter(wp => wp.status === 'Processing' || wp.status === 'In_Cell');
    const waitingParts = routedWorkpieces.filter(wp => wp.status === 'Waiting_For_Destination' || wp.status === 'Ready_For_Routing' || wp.status === 'Transferring');

    // Overall production progress across active parts
    const avgProgress = activeParts.length > 0
      ? Math.round(activeParts.reduce((acc, wp) => acc + (wp.progressPct || 0), 0) / activeParts.length)
      : (completedParts.length > 0 ? 100 : 0);

    return {
      totalCells,
      runningCount,
      busyCount,
      idleCount,
      maintenanceCount,
      errorCount,
      activePartsCount: activeParts.length,
      completedPartsCount: completedParts.length,
      processingPartsCount: processingParts.length,
      waitingPartsCount: waitingParts.length,
      avgProgress
    };
  }, [cells, routedWorkpieces]);

  // Filtered cells list
  const filteredCells = useMemo(() => {
    return cells.filter(cell => {
      const matchesSearch =
        cell.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        cell.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (cell.targetPartName && cell.targetPartName.toLowerCase().includes(searchTerm.toLowerCase()));

      if (!matchesSearch) return false;

      const isFaulted = cell.status === 'Faulted' || cell.robots.some(r => r.status === 'Faulted') || cell.fixtures.some(f => f.status === 'Faulted');
      const isDone = cell.status === 'Done' || cell.status === 'Completed' || (cell.fixtures[0]?.progressPct === 100);
      const isRunning = cell.status === 'Running' && !isDone;

      if (statusFilter === 'ALL') return true;
      if (statusFilter === 'Running') return isRunning;
      if (statusFilter === 'Busy') return isDone || isRunning;
      if (statusFilter === 'Idle') return cell.status === 'Ready' || cell.status === 'Idle';
      if (statusFilter === 'Maintenance') return cell.status === 'Draft';
      if (statusFilter === 'Error') return isFaulted;
      return true;
    });
  }, [cells, searchTerm, statusFilter]);

  return (
    <div className="space-y-5 select-none font-sans text-slate-800 pb-10">
      {/* ── TOP CONTROL BANNER & HEADER ── */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-sm shadow-sm">
              <Layers className="w-4 h-4 text-blue-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold text-slate-900 tracking-tight">
                  Manufacturing Cell Management & Production Workflow
                </h1>
                <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                  isConnected
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${isConnected ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'}`} />
                  {isConnected ? 'Live WAMP & DB Connected' : 'Reconnecting...'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Dynamic cell orchestration, automated inter-cell workpiece routing, and real-time shop-floor tracking
              </p>
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center flex-wrap gap-2 self-start lg:self-center">
          <button
            type="button"
            onClick={handleDispatchNewPart}
            disabled={dispatchLoading}
            className="btn-primary text-xs py-2 px-3.5 flex items-center gap-1.5 shadow-sm whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5 fill-current text-blue-400" />
            <span>{dispatchLoading ? 'Dispatching...' : 'Dispatch Part (Auto-Route)'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsRouteSequenceOpen(true)}
            className="btn-ghost text-xs py-2 px-3 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Sliders className="w-3.5 h-3.5 text-slate-500" />
            <span>Configure Route</span>
          </button>

          <button
            type="button"
            onClick={() => setIsCreateCellOpen(true)}
            className="inline-flex items-center gap-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-semibold py-2 px-3 rounded-lg transition-colors shadow-sm whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Cell</span>
          </button>

          <button
            type="button"
            onClick={refreshAll}
            title="Refresh database"
            className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg border border-slate-200 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Notification banner */}
      {notification && (
        <div
          className={`p-3.5 rounded-xl text-xs font-medium flex items-center justify-between shadow-sm animate-fade-in ${
            notification.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-rose-50 text-rose-800 border border-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {notification.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{notification.text}</span>
          </div>
          <button onClick={() => setNotification(null)} className="text-xs font-bold underline ml-3">
            Dismiss
          </button>
        </div>
      )}

      {/* ── ROW 1: MAIN CELL OVERVIEW & PRODUCTION KPIS (Requirement 5) ── */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Total Cells */}
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span className="font-semibold text-slate-600">Connected Cells</span>
            <Layers className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl font-bold font-mono text-slate-900">{metrics.totalCells}</div>
          <div className="text-[10px] text-slate-500 mt-1 flex items-center gap-1.5 font-medium">
            <span className="text-emerald-600 font-bold">{metrics.runningCount} Running</span>
            <span>•</span>
            <span className="text-slate-600">{metrics.idleCount} Idle</span>
          </div>
        </div>

        {/* Parts in Production */}
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span className="font-semibold text-slate-600">In Production</span>
            <Box className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-xl font-bold font-mono text-slate-900">{metrics.activePartsCount}</div>
          <div className="text-[10px] text-slate-500 mt-1">
            Active moving parts
          </div>
        </div>

        {/* Processing Now */}
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span className="font-semibold text-slate-600">Processing</span>
            <Zap className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-xl font-bold font-mono text-blue-600">{metrics.processingPartsCount}</div>
          <div className="text-[10px] text-slate-500 mt-1">
            In active weld cycle
          </div>
        </div>

        {/* Waiting / Queued */}
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span className="font-semibold text-slate-600">Waiting Next Cell</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl font-bold font-mono text-slate-800">{metrics.waitingPartsCount}</div>
          <div className="text-[10px] text-slate-500 mt-1">
            Transfer holding state
          </div>
        </div>

        {/* Completed Parts */}
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span className="font-semibold text-slate-600">Finished Product</span>
            <PackageCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-bold font-mono text-emerald-600">{metrics.completedPartsCount}</div>
          <div className="text-[10px] text-slate-500 mt-1">
            Delivered to Main Cell
          </div>
        </div>

        {/* Overall Progress */}
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span className="font-semibold text-slate-600">Line Progress</span>
            <Activity className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-xl font-bold font-mono text-slate-900">{metrics.avgProgress}%</div>
          <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-1.5">
            <div className="bg-blue-600 h-full transition-all duration-300" style={{ width: `${metrics.avgProgress}%` }} />
          </div>
        </div>
      </div>

      {/* ── ROW 2: VISUAL MANUFACTURING WORKFLOW PIPELINE (Requirement 3 & 6) ── */}
      <ProductionWorkflowVisualizer
        cells={cells}
        routes={routes}
        routedWorkpieces={routedWorkpieces}
        onSelectCell={(cell) => setSelectedCellForDetails(cell)}
        onDispatchPart={handleDispatchNewPart}
      />

      {/* ── ROW 3: ALL MANUFACTURING CELLS GRID (Requirement 1 & 2) ── */}
      <div className="space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-slate-900 tracking-tight">
              Manufacturing Cells
            </h2>
            <span className="text-xs font-mono font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full border border-slate-200">
              {filteredCells.length} / {cells.length}
            </span>
          </div>

          {/* Search & Status Filters */}
          <div className="flex items-center flex-wrap gap-2">
            <div className="relative w-48 sm:w-60">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search cell name or ID..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto">
              {(['ALL', 'Running', 'Busy', 'Idle', 'Maintenance', 'Error'] as const).map(tab => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                    statusFilter === tab
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Dynamic Cells Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredCells.map(cell => {
            const isFaulted = cell.status === 'Faulted' || cell.robots.some(r => r.status === 'Faulted') || cell.fixtures.some(f => f.status === 'Faulted');
            const primaryFixture = cell.fixtures[0];
            const progressPct = primaryFixture?.progressPct || 0;
            const isDone = cell.status === 'Done' || cell.status === 'Completed' || progressPct === 100;
            const isRunning = cell.status === 'Running' && !isDone;

            // Find current active routed workpiece in this cell
            const currentPart = routedWorkpieces.find(wp => wp.currentCellId === cell.id && wp.status !== 'Completed');

            // Incoming & Outgoing parts for this cell
            const incomingParts = routedWorkpieces.filter(wp => wp.nextDestinationCellId === cell.id && wp.currentCellId !== cell.id && wp.status !== 'Completed');
            const outgoingParts = routedWorkpieces.filter(wp => wp.currentCellId === cell.id && (wp.status === 'Ready_For_Routing' || wp.status === 'Transferring'));

            let statusPillClass = 'badge-waiting';
            let statusLabel = 'Idle';
            let dotColor = 'bg-slate-400';

            if (isFaulted) {
              statusPillClass = 'badge-faulted';
              statusLabel = 'Error';
              dotColor = 'bg-rose-500';
            } else if (isRunning) {
              statusPillClass = 'badge-running';
              statusLabel = 'Running';
              dotColor = 'bg-emerald-500 animate-pulse';
            } else if (isDone) {
              statusPillClass = 'badge-done';
              statusLabel = 'Busy / Complete';
              dotColor = 'bg-blue-500';
            } else if (cell.status === 'Draft') {
              statusPillClass = 'badge-draft';
              statusLabel = 'Under Maintenance';
              dotColor = 'bg-amber-500';
            }

            return (
              <div
                key={cell.id}
                onClick={() => setSelectedCellForDetails(cell)}
                className={`bg-white border rounded-xl p-5 cursor-pointer transition-all shadow-sm hover:shadow-md relative group flex flex-col justify-between ${
                  isRunning
                    ? 'border-blue-500 ring-2 ring-blue-500/10'
                    : isFaulted
                    ? 'border-rose-400'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div>
                  {/* Top Header: ID & Status */}
                  <div className="flex items-center justify-between mb-2.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-slate-800 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                        {cell.id}
                      </span>
                      <span className={`badge ${statusPillClass}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                        {statusLabel}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedCellForDetails(cell);
                      }}
                      className="text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-0.5"
                    >
                      <span>Details</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Cell Name & Description */}
                  <h3 className="text-sm font-bold text-slate-900 tracking-tight truncate">
                    {cell.name}
                  </h3>
                  <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                    {cell.description || 'Automated robotic manufacturing cell'}
                  </p>

                  {/* Current Manufacturing / Processing Item */}
                  <div className="mt-3.5 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-500 font-medium">Manufacturing Part:</span>
                      <span className="font-mono font-bold text-slate-900 truncate max-w-[140px]">
                        {currentPart ? currentPart.workpieceId : cell.targetPartName || 'Crossmember Assembly'}
                      </span>
                    </div>

                    {currentPart && (
                      <div className="flex items-center justify-between text-[10px] text-slate-500">
                        <span>Route Status:</span>
                        <span className="font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.2 rounded">
                          {currentPart.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Equipment: Robots & Fixtures Count */}
                  <div className="grid grid-cols-2 gap-2 mt-3 text-xs">
                    <div className="p-2 border border-slate-100 rounded-lg bg-white flex items-center gap-2">
                      <Cpu className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-[10px] text-slate-400 font-medium">Robots</div>
                        <div className="font-bold text-slate-900 truncate">
                          {cell.robots.length > 0 ? `${cell.robots.length} Assigned` : 'None'}
                        </div>
                      </div>
                    </div>

                    <div className="p-2 border border-slate-100 rounded-lg bg-white flex items-center gap-2">
                      <Sliders className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-[10px] text-slate-400 font-medium">Fixtures</div>
                        <div className="font-bold text-slate-900 truncate">
                          {cell.fixtures.length > 0 ? `${cell.fixtures.length} Active` : 'None'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Production Progress Bar */}
                  <div className="mt-3.5">
                    <div className="flex items-center justify-between text-[10px] font-medium text-slate-500 mb-1">
                      <span>Operation Progress</span>
                      <span className="font-mono font-bold text-slate-800">{progressPct}%</span>
                    </div>
                    <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                      <div
                        className="bg-blue-600 h-full transition-all duration-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Card Footer: Routing Status Indicators */}
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[10px]">
                  <div className="flex items-center gap-1 text-slate-500">
                    <span className="font-medium">Infeed:</span>
                    <span className="font-mono text-slate-700">
                      {incomingParts.length > 0 ? `${incomingParts.length} Queued` : 'Open'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 text-slate-500">
                    <span className="font-medium">Outfeed:</span>
                    <span className="font-mono text-blue-700 font-semibold">
                      {outgoingParts.length > 0 ? `${outgoingParts.length} Ready` : 'Direct'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {filteredCells.length === 0 && (
          <div className="bg-white border border-dashed border-slate-300 rounded-xl p-12 text-center text-xs text-slate-500">
            No manufacturing cells match your filter. Click &quot;Create Cell&quot; to configure a new cell.
          </div>
        )}
      </div>

      {/* ── ROW 4: REAL-TIME PART TRACKING & ROUTING AUDIT (Requirement 4 & 5) ── */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <Box className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-900 tracking-tight">
                Live Part Tracking & Automatic Routing Monitor
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Real-time workpiece location tracking, transfer verification, and complete production routing history
            </p>
          </div>

          <span className="text-xs font-mono font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200">
            {routedWorkpieces.length} Total Parts Logged
          </span>
        </div>

        {/* Active Workpieces Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-400 font-semibold text-[11px] uppercase tracking-wider">
                <th className="py-2.5 px-3">Workpiece ID</th>
                <th className="py-2.5 px-3">Assigned Route</th>
                <th className="py-2.5 px-3">Current Location</th>
                <th className="py-2.5 px-3">Next Destination</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Route Progress</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {routedWorkpieces.length > 0 ? (
                routedWorkpieces.map(wp => (
                  <tr key={wp.workpieceId} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-900">
                      {wp.workpieceId}
                    </td>
                    <td className="py-2.5 px-3 font-medium">
                      {wp.routeName}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="inline-flex items-center gap-1 font-semibold text-slate-800 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                        {wp.currentCellName}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      {wp.nextDestinationCellName ? (
                        <span className="text-blue-700 font-semibold flex items-center gap-1">
                          <ArrowRight className="w-3 h-3" />
                          {wp.nextDestinationCellName}
                        </span>
                      ) : (
                        <span className="text-emerald-700 font-semibold flex items-center gap-1">
                          <Check className="w-3 h-3" />
                          Main Cell (Complete)
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={`badge ${
                        wp.status === 'Processing' ? 'badge-running' :
                        wp.status === 'Completed' ? 'badge-done' :
                        wp.status === 'Waiting_For_Destination' ? 'badge-draft' :
                        wp.status === 'Faulted' ? 'badge-faulted' : 'badge-waiting'
                      }`}>
                        {wp.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <div className="w-20 bg-slate-100 h-1.5 rounded-full overflow-hidden">
                          <div
                            className={`h-full ${wp.status === 'Completed' ? 'bg-emerald-500' : 'bg-blue-600'}`}
                            style={{ width: `${wp.progressPct}%` }}
                          />
                        </div>
                        <span className="font-mono text-[10px] text-slate-500">{wp.progressPct}%</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {wp.status === 'Waiting_For_Destination' ? (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api.transferWorkpiece(wp.workpieceId);
                              refreshAll();
                            } catch (err: any) {
                              setNotification({ type: 'error', text: err.message });
                            }
                          }}
                          className="px-2 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 rounded text-[11px] font-semibold transition-colors"
                        >
                          Retry Move
                        </button>
                      ) : wp.status === 'Faulted' ? (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api.clearWorkpieceFault(wp.workpieceId);
                              refreshAll();
                            } catch (err: any) {
                              setNotification({ type: 'error', text: err.message });
                            }
                          }}
                          className="px-2 py-1 bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 rounded text-[11px] font-semibold transition-colors"
                        >
                          Clear & Resume
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400 font-mono">Automated</span>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400 text-xs italic">
                    No active parts in production. Click &quot;Dispatch Part (Auto-Route)&quot; to begin.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── MODALS ── */}
      {/* 1. Create Cell Modal */}
      <CreateCellModal
        isOpen={isCreateCellOpen}
        onClose={() => setIsCreateCellOpen(false)}
        onCreated={refreshAll}
        availableEquipment={equipment}
        existingCells={cells}
      />

      {/* 2. Cell Details Modal */}
      <CellDetailsModal
        cell={selectedCellForDetails}
        isOpen={!!selectedCellForDetails}
        onClose={() => setSelectedCellForDetails(null)}
        onRefresh={refreshAll}
        routedWorkpieces={routedWorkpieces}
        routes={routes}
        allCells={cells}
      />

      {/* 3. Route Sequence Modal */}
      <RouteSequenceModal
        isOpen={isRouteSequenceOpen}
        onClose={() => setIsRouteSequenceOpen(false)}
        onSaved={refreshAll}
        cells={cells}
        routes={routes}
      />

      {/* Footer */}
      <div className="text-[11px] text-slate-400 font-sans flex items-center justify-between pt-2 px-1">
        <span>Manufacturing Cell Orchestration & Routing Engine v2.0</span>
        <span className="font-mono">Auto-Transfer Active | Panasonic Welder Integration</span>
      </div>
    </div>
  );
};
