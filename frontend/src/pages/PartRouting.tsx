import React, { useState } from 'react';
import { useShopFloor } from '../context/ShopFloorContext';
import { api } from '../services/api';
import { RouteStep } from '../types';
import {
  Route,
  Plus,
  Play,
  ArrowRight,
  ShieldAlert,
  AlertTriangle,
  RotateCcw,
  CheckCircle2,
  Clock,
  Layers,
  Trash2,
  MoveUp,
  MoveDown,
  Radio,
  RefreshCw
} from 'lucide-react';

export const PartRoutingPage: React.FC = () => {
  const { cells, routes, routedWorkpieces, routingHistory, refreshAll } = useShopFloor();

  // Create Route Form State
  const [routeName, setRouteName] = useState('');
  const [routeDescription, setRouteDescription] = useState('');
  const [targetPartId, setTargetPartId] = useState('');
  const [selectedSteps, setSelectedSteps] = useState<Array<{ cellId: string; requiredOperation: string }>>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Workpiece Assignment State
  const [assignWorkpieceId, setAssignWorkpieceId] = useState('');
  const [assignRouteId, setAssignRouteId] = useState('');
  const [assignLoading, setAssignLoading] = useState(false);

  // Manual Transfer Trigger State
  const [transferringWpId, setTransferringWpId] = useState<string | null>(null);

  // Helper to add a step to route under construction
  const addStepToBuilder = (cellId: string) => {
    const cell = cells.find(c => c.id === cellId);
    if (!cell) return;
    setSelectedSteps(prev => [
      ...prev,
      {
        cellId,
        requiredOperation: `Stage ${prev.length + 1}: ${cell.targetPartName || cell.name} Procedure`
      }
    ]);
  };

  const removeStepFromBuilder = (index: number) => {
    setSelectedSteps(prev => prev.filter((_, i) => i !== index));
  };

  const moveStepOrder = (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === selectedSteps.length - 1) return;
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    const newSteps = [...selectedSteps];
    const temp = newSteps[index];
    newSteps[index] = newSteps[targetIdx];
    newSteps[targetIdx] = temp;
    setSelectedSteps(newSteps);
  };

  // Submit New Route
  const handleCreateRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!routeName.trim()) {
      setFormError('Please enter a Route Name.');
      return;
    }

    if (selectedSteps.length === 0) {
      setFormError('Please add at least one cell step to the production route.');
      return;
    }

    try {
      setIsSubmitting(true);
      const steps: RouteStep[] = selectedSteps.map((s, idx) => ({
        stepNumber: idx + 1,
        cellId: s.cellId,
        requiredOperation: s.requiredOperation
      }));

      await api.createRoute({
        name: routeName.trim(),
        description: routeDescription.trim() || undefined,
        partId: targetPartId.trim() || undefined,
        steps
      });

      setFormSuccess(`Route '${routeName}' created successfully with ${steps.length} sequential cell stages.`);
      setRouteName('');
      setRouteDescription('');
      setTargetPartId('');
      setSelectedSteps([]);
      await refreshAll();
    } catch (err: any) {
      setFormError(err.message || 'Failed to create route');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Assign Workpiece
  const handleAssignWorkpiece = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignWorkpieceId.trim() || !assignRouteId) return;

    try {
      setAssignLoading(true);
      await api.assignWorkpieceRoute(assignWorkpieceId.trim(), assignRouteId);
      setAssignWorkpieceId('');
      await refreshAll();
    } catch (err: any) {
      alert(`Assignment Error: ${err.message}`);
    } finally {
      setAssignLoading(false);
    }
  };

  // Handle Clear Fault Intervention
  const handleClearFault = async (workpieceId: string) => {
    try {
      setTransferringWpId(workpieceId);
      await api.clearWorkpieceFault(workpieceId);
      await refreshAll();
    } catch (err: any) {
      alert(`Fault Intervention Error: ${err.message}`);
    } finally {
      setTransferringWpId(null);
    }
  };

  // Delete Route
  const handleDeleteRoute = async (routeId: string) => {
    if (!confirm('Are you sure you want to delete this route configuration?')) return;
    try {
      await api.deleteRoute(routeId);
      await refreshAll();
    } catch (err: any) {
      alert(err.message);
    }
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Page Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-slate-100 border border-slate-200 text-slate-800">
              <Route className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 tracking-tight flex items-center gap-2">
                Cell-to-Cell Part Routing System
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-semibold">
                  Line Automation
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Automated workpiece movements across sequential robotic welding cells with hardware lock validation and Panasonic CSV checks.
              </p>
            </div>
          </div>
        </div>

        <button
          onClick={() => refreshAll()}
          className="btn-secondary text-xs flex items-center gap-1.5 self-start md:self-center"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh State
        </button>
      </div>

      {/* Grid: A. Create Routing & B. Routing Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Section A: Create Routing Builder */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-blue-600" /> Create Production Route
              </h3>
              <span className="text-[10px] font-mono text-slate-400">Multi-Step Builder</span>
            </div>

            {formError && (
              <div className="mt-3 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 text-rose-500" />
                <span>{formError}</span>
              </div>
            )}

            {formSuccess && (
              <div className="mt-3 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>{formSuccess}</span>
              </div>
            )}

            <form onSubmit={handleCreateRoute} className="space-y-3 mt-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Route Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={routeName}
                  onChange={(e) => setRouteName(e.target.value)}
                  placeholder="e.g. Line 1: Cell A → Cell B → Cell C"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-xs text-slate-900 focus:bg-white outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Target Workpiece / Part ID
                  </label>
                  <input
                    type="text"
                    value={targetPartId}
                    onChange={(e) => setTargetPartId(e.target.value)}
                    placeholder="e.g. BC-CHASSIS-2026-9042"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-xs text-slate-900 font-mono focus:bg-white outline-none"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">Correlated with barcode scans</span>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                  <input
                    type="text"
                    value={routeDescription}
                    onChange={(e) => setRouteDescription(e.target.value)}
                    placeholder="e.g. Primary root seam to secondary flange"
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-xs text-slate-900 focus:bg-white outline-none"
                  />
                </div>
              </div>

              {/* Add Cell Stages */}
              <div className="pt-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center justify-between">
                  <span>Add Sequential Cell Steps:</span>
                  <span className="text-[11px] text-slate-500 font-mono">({selectedSteps.length} Steps Selected)</span>
                </label>
                <div className="flex flex-wrap gap-1.5 p-2 bg-slate-50 rounded-lg border border-slate-200">
                  {cells.map((cell) => (
                    <button
                      key={cell.id}
                      type="button"
                      onClick={() => addStepToBuilder(cell.id)}
                      className="px-2.5 py-1 text-[11px] font-mono rounded bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 transition-colors flex items-center gap-1 font-medium shadow-xs"
                    >
                      <Plus className="w-3 h-3 text-blue-600" /> {cell.id} ({cell.name})
                    </button>
                  ))}
                </div>
              </div>

              {/* Selected Steps Sequence */}
              {selectedSteps.length > 0 && (
                <div className="space-y-1.5 mt-2 max-h-44 overflow-y-auto pr-1">
                  {selectedSteps.map((step, idx) => {
                    const cell = cells.find(c => c.id === step.cellId);
                    return (
                      <div
                        key={idx}
                        className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-5 h-5 rounded-full bg-slate-900 text-white font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <span className="font-mono font-bold text-slate-900 block truncate">
                              {step.cellId} • {cell?.name || 'Cell'}
                            </span>
                            <span className="text-[10px] text-slate-500 truncate block">
                              {step.requiredOperation}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0 ml-2">
                          <button
                            type="button"
                            onClick={() => moveStepOrder(idx, 'up')}
                            disabled={idx === 0}
                            className="p-1 rounded text-slate-400 hover:text-slate-800 hover:bg-slate-200 disabled:opacity-20"
                            title="Move Up"
                          >
                            <MoveUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveStepOrder(idx, 'down')}
                            disabled={idx === selectedSteps.length - 1}
                            className="p-1 rounded text-slate-400 hover:text-slate-800 hover:bg-slate-200 disabled:opacity-20"
                            title="Move Down"
                          >
                            <MoveDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeStepFromBuilder(idx)}
                            className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                            title="Remove Step"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting || selectedSteps.length === 0}
                className="w-full mt-3 py-2 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs transition-colors shadow-sm flex items-center justify-center gap-2 disabled:opacity-40"
              >
                <Plus className="w-4 h-4" /> Create Route Sequence
              </button>
            </form>
          </div>
        </div>

        {/* Section B: Configured Production Routes & Workpiece Launcher */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-slate-700" /> Configured Routes ({routes.length})
              </h3>
              <p className="text-[11px] text-slate-400">Active route configurations ready for workpiece assignment</p>
            </div>

            {/* Quick Workpiece Assignment Modal trigger */}
            <form onSubmit={handleAssignWorkpiece} className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Workpiece / Barcode ID"
                value={assignWorkpieceId}
                onChange={(e) => setAssignWorkpieceId(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 font-mono focus:bg-white outline-none w-40"
              />
              <select
                value={assignRouteId}
                onChange={(e) => setAssignRouteId(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 focus:bg-white outline-none"
              >
                <option value="">Select Route</option>
                {routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={assignLoading || !assignWorkpieceId.trim() || !assignRouteId}
                className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1 shadow-sm disabled:opacity-40"
              >
                <Play className="w-3.5 h-3.5 fill-current" /> Route
              </button>
            </form>
          </div>

          {/* List of Configured Routes */}
          <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
            {routes.length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-xs">
                No routes configured yet. Use Section A to define your first production sequence.
              </div>
            ) : (
              routes.map((route) => (
                <div
                  key={route.id}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900 text-sm tracking-tight">{route.name}</span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white text-slate-700 border border-slate-200">
                          {route.id}
                        </span>
                      </div>
                      {route.description && (
                        <p className="text-xs text-slate-500 mt-0.5">{route.description}</p>
                      )}
                    </div>

                    <button
                      onClick={() => handleDeleteRoute(route.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
                      title="Delete Route"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Visual Step Pipeline: Cell 1 -> Cell 2 -> Cell 3 */}
                  <div className="p-3 bg-white rounded-lg border border-slate-200 overflow-x-auto">
                    <div className="flex items-center gap-2 min-w-max">
                      {route.steps.map((st, i) => {
                        const cell = cells.find(c => c.id === st.cellId);
                        const isLast = i === route.steps.length - 1;
                        return (
                          <React.Fragment key={st.stepNumber}>
                            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-2.5 min-w-[170px]">
                              <div className="w-6 h-6 rounded-md bg-slate-900 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                                {st.stepNumber}
                              </div>
                              <div className="min-w-0">
                                <span className="font-mono text-xs font-bold text-slate-900 block truncate">
                                  {st.cellId}
                                </span>
                                <span className="text-[10px] text-slate-500 block truncate">
                                  {cell?.name || 'Robotic Cell'}
                                </span>
                              </div>
                            </div>

                            {!isLast ? (
                              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                            ) : (
                              <div className="flex items-center gap-1 text-[11px] font-mono text-emerald-700 pl-1 shrink-0 font-semibold">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                <span>Exit</span>
                              </div>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Section C: Active Routing Workpieces */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-sm">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <Radio className="w-4 h-4 text-blue-600" /> Active Workpiece Routing Monitor ({routedWorkpieces.length})
            </h3>
            <p className="text-[11px] text-slate-500">
              Live location, step progress, hardware readiness, and automated transfer control
            </p>
          </div>
        </div>

        {routedWorkpieces.length === 0 ? (
          <div className="text-center py-10 text-slate-400 text-xs">
            No workpieces are actively in production routing. Assign a workpiece or scan a barcode to begin.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {routedWorkpieces.map((wp) => {
              const isCompleted = wp.status === 'Completed';
              const isBlocked = wp.status === 'Blocked' || wp.status === 'Faulted';
              const isWaiting = wp.status === 'Waiting_For_Destination';
              const isReadyForRouting = wp.status === 'Ready_For_Routing';
              const isTransferring = wp.status === 'Transferring';

              const statusColor = isCompleted
                ? 'badge-done'
                : isBlocked
                ? 'badge-faulted'
                : isWaiting
                ? 'badge-draft'
                : isReadyForRouting
                ? 'badge-ready'
                : 'badge-running';

              return (
                <div
                  key={wp.workpieceId}
                  className="p-4 rounded-xl bg-white border border-slate-200 hover:border-slate-300 transition-all shadow-sm flex flex-col justify-between space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-sm font-bold text-slate-900 tracking-tight">
                        {wp.workpieceId}
                      </span>
                      <span className={`badge ${statusColor}`}>
                        {wp.status.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <div className="text-xs text-slate-500">
                      Route: <span className="text-slate-900 font-semibold">{wp.routeName}</span>
                    </div>

                    {/* Progress Bar */}
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 mb-1">
                        <span>Progress</span>
                        <span className="text-slate-900 font-bold">{wp.progressPct}%</span>
                      </div>
                      <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            isCompleted
                              ? 'bg-emerald-500'
                              : isBlocked
                              ? 'bg-rose-500'
                              : 'bg-blue-600'
                          }`}
                          style={{ width: `${wp.progressPct}%` }}
                        />
                      </div>
                    </div>

                    {/* Cell Positions */}
                    <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                        <span className="text-[10px] text-slate-400 block uppercase font-mono font-bold">Current Cell</span>
                        <span className="font-mono text-slate-900 font-bold block truncate mt-0.5">
                          {wp.currentCellId}
                        </span>
                        <span className="text-[10px] text-slate-500 truncate block">
                          {wp.currentCellName}
                        </span>
                      </div>

                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                        <span className="text-[10px] text-slate-400 block uppercase font-mono font-bold">Next Destination</span>
                        <span className="font-mono text-slate-900 font-bold block truncate mt-0.5">
                          {wp.nextDestinationCellId || 'Final Exit'}
                        </span>
                        <span className="text-[10px] text-slate-500 truncate block">
                          {wp.nextDestinationCellName || (isCompleted ? 'Line Complete' : 'Pending Stage')}
                        </span>
                      </div>
                    </div>

                    {/* Fault Message */}
                    {wp.faultReason && (
                      <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-500 mt-0.5" />
                        <span>{wp.faultReason}</span>
                      </div>
                    )}
                  </div>

                  {/* Actions Row */}
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-400">
                      <Clock className="w-3 h-3 text-slate-400" />
                      <span>{wp.lastTransferTime ? new Date(wp.lastTransferTime.replace(' ', 'T')).toLocaleTimeString() : '—'}</span>
                    </div>

                    {isCompleted ? (
                      <span className="text-emerald-700 font-mono text-[11px] font-semibold flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> All Operations Done
                      </span>
                    ) : isBlocked ? (
                      <button
                        onClick={() => handleClearFault(wp.workpieceId)}
                        disabled={transferringWpId === wp.workpieceId}
                        className="btn-danger text-xs py-1 px-2.5 flex items-center gap-1"
                      >
                        {transferringWpId === wp.workpieceId ? (
                          <RefreshCw className="w-3 h-3 animate-spin" />
                        ) : (
                          <RotateCcw className="w-3 h-3" />
                        )}
                        <span>Clear & Resume</span>
                      </button>
                    ) : isWaiting ? (
                      <div className="flex items-center gap-1.5 text-amber-700 font-mono text-[10px] bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                        <span>Holding for Destination</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-blue-700 font-mono text-[10px] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-pulse" />
                        <span>Auto Routing Active</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section D: Routing History Log */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-slate-600" /> Cell-to-Cell Transfer History ({routingHistory.length})
            </h3>
            <p className="text-[11px] text-slate-500">
              Audit log of logical workpiece movements, hardware verification, and Panasonic CSV checks
            </p>
          </div>
        </div>

        {routingHistory.length === 0 ? (
          <div className="text-center py-10 text-slate-400 text-xs">
            No transfer history records yet. Transfers will log here automatically during multi-cell routing execution.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr>
                  <th>Transfer ID</th>
                  <th>Workpiece ID</th>
                  <th>From Cell</th>
                  <th>Destination Cell</th>
                  <th>Transfer Time</th>
                  <th>Result</th>
                  <th>CSV Verification</th>
                  <th>Details / Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {routingHistory.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500">{rec.id}</td>
                    <td className="py-2.5 px-4 font-mono font-bold text-slate-900">{rec.workpieceId}</td>
                    <td className="py-2.5 px-4">
                      <span className="font-mono text-slate-900 font-semibold">{rec.fromCellId}</span>
                      <span className="text-[10px] text-slate-500 block">{rec.fromCellName}</span>
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="font-mono text-slate-900 font-semibold">{rec.toCellId}</span>
                      <span className="text-[10px] text-slate-500 block">{rec.toCellName}</span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500">
                      {new Date(rec.transferTime.replace(' ', 'T')).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`badge ${
                          rec.result === 'Success'
                            ? 'badge-ready'
                            : rec.result === 'Waiting'
                            ? 'badge-draft'
                            : 'badge-faulted'
                        }`}
                      >
                        {rec.result}
                      </span>
                    </td>
                    <td className="py-2.5 px-4">
                      {rec.csvVerified ? (
                        <span className="text-emerald-700 flex items-center gap-1 font-mono text-[11px] font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Verified
                        </span>
                      ) : (
                        <span className="text-slate-400 font-mono text-[11px]">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-[11px] text-slate-600 max-w-xs truncate">
                      {rec.errorReason || (rec.result === 'Success' ? 'Operations verified and transferred cleanly' : '—')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
