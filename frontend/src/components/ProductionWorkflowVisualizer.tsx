import React from 'react';
import { Cell, ProductionRoute, WorkpieceRoutingState } from '../types';
import {
  ArrowRight,
  Box,
  Layers,
  Cpu,
  CheckCircle2,
  AlertTriangle,
  Play,
  RotateCcw,
  Sparkles,
  Zap,
  Activity,
  PackageCheck,
  ChevronRight
} from 'lucide-react';

interface ProductionWorkflowVisualizerProps {
  cells: Cell[];
  routes: ProductionRoute[];
  routedWorkpieces: WorkpieceRoutingState[];
  onSelectCell: (cell: Cell) => void;
  onDispatchPart: () => void;
}

export const ProductionWorkflowVisualizer: React.FC<ProductionWorkflowVisualizerProps> = ({
  cells,
  routes,
  routedWorkpieces,
  onSelectCell,
  onDispatchPart
}) => {
  // Use first configured route or fallback
  const activeRoute = routes.length > 0 ? routes[0] : null;

  // Active workpieces in production
  const activeWorkpieces = routedWorkpieces.filter(wp => wp.status !== 'Completed');
  const completedWorkpieces = routedWorkpieces.filter(wp => wp.status === 'Completed');

  // Build pipeline stages from activeRoute.steps or all cells if no route steps
  const routeSteps = activeRoute && activeRoute.steps.length > 0
    ? activeRoute.steps
    : cells.map((c, i) => ({ stepNumber: i + 1, cellId: c.id, cellName: c.name, requiredOperation: 'Welding & Assembly' }));

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
      {/* Workflow Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-pulse" />
            <h3 className="text-sm font-bold text-slate-900 tracking-tight">
              Visual Manufacturing Workflow Pipeline
            </h3>
            {activeRoute && (
              <span className="font-mono text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                {activeRoute.name}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Automated inter-cell production routing: Raw Material ➔ Sequential Robotic Cells ➔ Main Cell ➔ Finished Product
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onDispatchPart}
            className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5 shadow-sm whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5 fill-current" /> Dispatch Part (Auto-Route)
          </button>
        </div>
      </div>

      {/* Visual Pipeline Container (Horizontally Scrollable on small screens) */}
      <div className="overflow-x-auto pb-2">
        <div className="min-w-[850px] flex items-center justify-between gap-2 px-2 py-3">
          {/* Stage 1: Raw Material Infeed */}
          <div className="flex-1 max-w-[170px] bg-slate-50 border border-slate-200 rounded-xl p-3 shadow-sm text-center relative group">
            <div className="w-7 h-7 rounded-lg bg-slate-200 text-slate-700 mx-auto flex items-center justify-center mb-1.5 font-bold text-xs">
              <Box className="w-4 h-4 text-slate-600" />
            </div>
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Infeed</div>
            <div className="text-xs font-bold text-slate-900 truncate mt-0.5">Raw Material</div>
            <div className="text-[10px] text-slate-500 mt-1 font-mono">
              Ready for Cell 1
            </div>
            <div className="mt-2 text-[10px] font-semibold text-emerald-600 bg-emerald-50 py-0.5 px-1.5 rounded border border-emerald-100 inline-block">
              Continuous Feed
            </div>
          </div>

          {/* Connection: Infeed -> Cell 1 */}
          <div className="flex flex-col items-center justify-center px-1">
            <ArrowRight className="w-5 h-5 text-slate-400 stroke-[2.5]" />
          </div>

          {/* Middle Sequential Cells */}
          {routeSteps.map((step, idx) => {
            const cell = cells.find(c => c.id === step.cellId);
            const isLastStep = idx === routeSteps.length - 1;

            // Parts in this cell right now
            const cellParts = cell ? activeWorkpieces.filter(wp => wp.currentCellId === cell.id) : [];
            const isCellBusy = cell ? (cell.status === 'Running' || cellParts.some(p => p.status === 'Processing')) : false;
            const isCellFaulted = cell ? (cell.status === 'Faulted' || cell.robots.some(r => r.status === 'Faulted')) : false;
            const isCellDone = cell ? (cell.status === 'Done' || cell.status === 'Completed' || cell.fixtures[0]?.progressPct === 100) : false;

            // Transferring indicator to next cell
            const hasOutgoingTransfer = cellParts.some(p => p.status === 'Transferring' || p.status === 'Ready_For_Routing');

            let badgeClass = 'bg-slate-100 text-slate-700 border-slate-200';
            let statusLabel = 'Idle / Ready';
            if (isCellFaulted) {
              badgeClass = 'bg-rose-50 text-rose-700 border-rose-200';
              statusLabel = 'Error / Fault';
            } else if (isCellBusy) {
              badgeClass = 'bg-blue-50 text-blue-700 border-blue-200';
              statusLabel = 'Running / Busy';
            } else if (isCellDone) {
              badgeClass = 'bg-emerald-50 text-emerald-700 border-emerald-200';
              statusLabel = 'Completed';
            }

            return (
              <React.Fragment key={step.cellId + idx}>
                {/* Cell Node Card */}
                <div
                  onClick={() => cell && onSelectCell(cell)}
                  className={`flex-1 max-w-[200px] border rounded-xl p-3 cursor-pointer transition-all shadow-sm hover:shadow-md relative group ${
                    isCellBusy
                      ? 'border-blue-500 bg-blue-50/20 ring-2 ring-blue-500/10'
                      : isCellFaulted
                      ? 'border-rose-400 bg-rose-50/20'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  {/* Step Chip */}
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                      Step {step.stepNumber}
                    </span>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${badgeClass}`}>
                      {statusLabel}
                    </span>
                  </div>

                  {/* Cell Name */}
                  <div className="text-xs font-bold text-slate-900 truncate mt-1">
                    {cell ? cell.name : step.cellName || step.cellId}
                  </div>
                  <div className="font-mono text-[10px] text-slate-400 truncate">
                    {step.cellId}
                  </div>

                  {/* Operation */}
                  <div className="text-[10px] text-slate-600 line-clamp-1 mt-1 font-medium bg-slate-50 px-1.5 py-0.5 rounded border border-slate-100">
                    {step.requiredOperation || (cell ? cell.targetPartName : 'Welding Operation')}
                  </div>

                  {/* Active Part indicator */}
                  <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-between text-[10px]">
                    <span className="text-slate-400 font-medium">Active Part:</span>
                    {cellParts.length > 0 ? (
                      <span className="font-mono font-bold text-blue-600 bg-blue-50 px-1 rounded animate-pulse">
                        {cellParts[0].workpieceId}
                      </span>
                    ) : (
                      <span className="text-slate-400 italic">None</span>
                    )}
                  </div>
                </div>

                {/* Arrow Connector between cells */}
                <div className="flex flex-col items-center justify-center px-1 relative">
                  <ArrowRight className={`w-5 h-5 stroke-[2.5] ${hasOutgoingTransfer ? 'text-blue-600 animate-pulse' : 'text-slate-400'}`} />
                  {hasOutgoingTransfer && (
                    <span className="absolute -bottom-4 text-[9px] font-mono font-bold text-blue-600 whitespace-nowrap bg-blue-50 px-1 rounded border border-blue-200">
                      Transferring
                    </span>
                  )}
                </div>
              </React.Fragment>
            );
          })}

          {/* Stage Final: Main Cell & Finished Product */}
          <div className="flex-1 max-w-[180px] bg-emerald-50/50 border border-emerald-200 rounded-xl p-3 shadow-sm text-center relative group">
            <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white mx-auto flex items-center justify-center mb-1.5 font-bold text-xs shadow-sm">
              <PackageCheck className="w-4 h-4" />
            </div>
            <div className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider">Main Cell</div>
            <div className="text-xs font-bold text-slate-900 truncate mt-0.5">Finished Product</div>
            <div className="text-[10px] text-slate-500 mt-1 font-mono">
              QC Pass & Exit
            </div>
            <div className="mt-2 text-[10px] font-bold text-emerald-700 bg-white py-0.5 px-2 rounded border border-emerald-200 inline-block shadow-sm">
              {completedWorkpieces.length} Assembled
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
