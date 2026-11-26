import React, { useState } from 'react';
import { Cell, WorkpieceRoutingState, ProductionRoute } from '../types';
import {
  X,
  Play,
  Square,
  AlertTriangle,
  RotateCcw,
  CheckCircle2,
  Clock,
  Layers,
  Cpu,
  Box,
  ArrowRight,
  ArrowLeft,
  Activity,
  ShieldAlert,
  Sliders,
  Sparkles
} from 'lucide-react';
import { api } from '../services/api';

interface CellDetailsModalProps {
  cell: Cell | null;
  isOpen: boolean;
  onClose: () => void;
  onRefresh: () => void;
  routedWorkpieces?: WorkpieceRoutingState[];
  routes?: ProductionRoute[];
  allCells?: Cell[];
}

export const CellDetailsModal: React.FC<CellDetailsModalProps> = ({
  cell,
  isOpen,
  onClose,
  onRefresh,
  routedWorkpieces = [],
  routes = [],
  allCells = []
}) => {
  const [loading, setLoading] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  if (!isOpen || !cell) return null;

  // Find workpieces in this cell
  const currentWorkpieces = routedWorkpieces.filter(
    wp => wp.currentCellId === cell.id && wp.status !== 'Completed'
  );

  // Incoming parts: routed parts whose nextDestination is this cell
  const incomingWorkpieces = routedWorkpieces.filter(
    wp => wp.nextDestinationCellId === cell.id && wp.currentCellId !== cell.id && wp.status !== 'Completed'
  );

  // Outgoing parts: current parts ready to move to next destination
  const outgoingWorkpieces = routedWorkpieces.filter(
    wp => wp.currentCellId === cell.id && (wp.status === 'Ready_For_Routing' || wp.status === 'Transferring' || wp.status === 'Waiting_For_Destination')
  );

  const primaryFixture = cell.fixtures[0];
  const progressPct = primaryFixture?.progressPct || 0;
  const isDone = cell.status === 'Done' || cell.status === 'Completed' || progressPct === 100;
  const isRunning = cell.status === 'Running' && !isDone;
  const isFaulted = cell.status === 'Faulted' || cell.robots.some(r => r.status === 'Faulted') || cell.fixtures.some(f => f.status === 'Faulted');

  // Status mapping
  let statusBadgeClass = 'badge-ready';
  let statusText: string = cell.status;
  if (isFaulted) {
    statusBadgeClass = 'badge-faulted';
    statusText = 'Error / Faulted';
  } else if (isRunning) {
    statusBadgeClass = 'badge-running';
    statusText = 'Running';
  } else if (isDone) {
    statusBadgeClass = 'badge-done';
    statusText = 'Completed / Done';
  } else if (cell.status === 'Draft') {
    statusBadgeClass = 'badge-draft';
    statusText = 'Under Maintenance / Draft';
  } else {
    statusBadgeClass = 'badge-waiting';
    statusText = 'Idle / Ready';
  }

  const handleStart = async () => {
    try {
      setLoading(true);
      setActionMsg(null);
      await api.startManualWeld(cell.id);
      setActionMsg({ type: 'success', text: `Operation started in Cell '${cell.name}'` });
      onRefresh();
    } catch (err: any) {
      setActionMsg({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  const handleStop = async () => {
    try {
      setLoading(true);
      setActionMsg(null);
      await api.stopCell(cell.id);
      setActionMsg({ type: 'success', text: `Cell '${cell.name}' stopped` });
      onRefresh();
    } catch (err: any) {
      setActionMsg({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  const handleClearFault = async () => {
    try {
      setLoading(true);
      setActionMsg(null);
      await api.updateCell(cell.id, {
        status: 'Ready',
        faultMessage: undefined,
        robots: cell.robots.map(r => ({ ...r, status: 'Ready', faultMessage: undefined })),
        fixtures: cell.fixtures.map(f => ({ ...f, status: 'Ready', faultMessage: undefined }))
      });
      setActionMsg({ type: 'success', text: 'Faults cleared. Cell restored to Ready.' });
      onRefresh();
    } catch (err: any) {
      setActionMsg({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold text-sm shadow-sm">
              <Layers className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900 tracking-tight">{cell.name}</h3>
                <span className="font-mono text-xs font-semibold px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-700">
                  {cell.id}
                </span>
                <span className={`badge ${statusBadgeClass}`}>
                  <span className="w-1.5 h-1.5 rounded-full bg-current" />
                  {statusText}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">{cell.description || 'Configured Manufacturing & Welding Cell'}</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {actionMsg && (
            <div
              className={`p-3 rounded-lg text-xs font-medium flex items-center justify-between ${
                actionMsg.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}
            >
              <span>{actionMsg.text}</span>
              <button onClick={() => setActionMsg(null)} className="text-xs underline ml-2">Dismiss</button>
            </div>
          )}

          {/* Section 1: Parts Currently Being Manufactured */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                <Box className="w-4 h-4 text-blue-600" />
                Parts Currently In Process / Manufacturing
              </h4>
              <span className="text-xs font-mono text-slate-500">
                {currentWorkpieces.length} Active Part(s)
              </span>
            </div>

            {currentWorkpieces.length > 0 ? (
              <div className="space-y-2">
                {currentWorkpieces.map(wp => (
                  <div key={wp.workpieceId} className="bg-white border border-slate-200 rounded-lg p-3 flex items-center justify-between gap-3 shadow-sm">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 font-mono font-bold text-xs">
                        WP
                      </div>
                      <div>
                        <div className="font-mono font-bold text-slate-900 text-xs">{wp.workpieceId}</div>
                        <div className="text-[11px] text-slate-500">
                          Route: <span className="font-semibold text-slate-700">{wp.routeName}</span> (Step {wp.currentStepIndex + 1})
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <div className="text-[10px] text-slate-400 font-medium">Route Progress</div>
                        <div className="font-mono text-xs font-bold text-slate-800">{wp.progressPct}%</div>
                      </div>
                      <span className={`badge ${
                        wp.status === 'Processing' ? 'badge-running' :
                        wp.status === 'Ready_For_Routing' ? 'badge-ready' :
                        wp.status === 'Waiting_For_Destination' ? 'badge-draft' :
                        wp.status === 'Faulted' ? 'badge-faulted' : 'badge-waiting'
                      }`}>
                        {wp.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-white border border-dashed border-slate-200 rounded-lg p-4 text-center">
                <p className="text-xs text-slate-600 font-medium">
                  Assigned Target: <span className="font-bold text-slate-900">{cell.targetPartName || 'Automotive Chassis Sub-Assembly'}</span>
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  No active serial workpiece currently loaded. Dispatch a new part from the workflow bar to initiate auto-routing.
                </p>
              </div>
            )}
          </div>

          {/* Section 2: Incoming & Outgoing Parts Flow */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Incoming Parts */}
            <div className="border border-slate-200 rounded-xl p-4 bg-white shadow-sm">
              <div className="flex items-center gap-2 mb-2 text-slate-800 text-xs font-bold">
                <ArrowLeft className="w-4 h-4 text-emerald-600" />
                <span>Incoming Parts (Infeed)</span>
                <span className="ml-auto text-[11px] font-mono text-slate-400">{incomingWorkpieces.length} queued</span>
              </div>
              {incomingWorkpieces.length > 0 ? (
                <div className="space-y-1.5 mt-2">
                  {incomingWorkpieces.map(wp => (
                    <div key={wp.workpieceId} className="p-2 bg-emerald-50/50 border border-emerald-100 rounded text-xs flex justify-between items-center">
                      <span className="font-mono font-semibold text-slate-800">{wp.workpieceId}</span>
                      <span className="text-[10px] text-slate-500">From: {wp.currentCellName}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic py-2">No incoming parts queued from upstream cells.</p>
              )}
            </div>

            {/* Outgoing Parts */}
            <div className="border border-slate-200 rounded-xl p-4 bg-white shadow-sm">
              <div className="flex items-center gap-2 mb-2 text-slate-800 text-xs font-bold">
                <ArrowRight className="w-4 h-4 text-blue-600" />
                <span>Outgoing Parts (Outfeed Destination)</span>
                <span className="ml-auto text-[11px] font-mono text-slate-400">{outgoingWorkpieces.length} ready</span>
              </div>
              {outgoingWorkpieces.length > 0 ? (
                <div className="space-y-1.5 mt-2">
                  {outgoingWorkpieces.map(wp => (
                    <div key={wp.workpieceId} className="p-2 bg-blue-50/50 border border-blue-100 rounded text-xs flex justify-between items-center">
                      <span className="font-mono font-semibold text-slate-800">{wp.workpieceId}</span>
                      <span className="text-[10px] text-blue-700 font-semibold">
                        To: {wp.nextDestinationCellName || 'Main Cell (Final Exit)'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic py-2">Parts route automatically upon operation completion.</p>
              )}
            </div>
          </div>

          {/* Section 3: Equipment: Assigned Robots & Fixtures */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Robots */}
            <div className="border border-slate-200 rounded-xl p-4 bg-white shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs font-bold text-slate-900 flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-indigo-600" />
                  Assigned Robots ({cell.robots.length})
                </h4>
              </div>
              <div className="space-y-2.5">
                {cell.robots.map(robot => (
                  <div key={robot.id} className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                    <div className="flex items-center justify-between font-semibold text-slate-900">
                      <span>{robot.name}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                        robot.status === 'Running' || robot.arcOn ? 'bg-blue-100 text-blue-700' :
                        robot.status === 'Faulted' ? 'bg-rose-100 text-rose-700' : 'bg-slate-200 text-slate-700'
                      }`}>
                        {robot.arcOn ? 'ARC ACTIVE' : robot.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
                      <span>Model: {robot.model || 'Panasonic TM-1400'}</span>
                      <span className="font-mono">{robot.controllerSerialNumber}</span>
                    </div>
                    {robot.liveTelemetry && (
                      <div className="mt-2 pt-2 border-t border-slate-200/80 grid grid-cols-3 gap-2 text-[10px] font-mono text-slate-600">
                        <div>Cur: <span className="font-bold text-slate-900">{robot.liveTelemetry.current}A</span></div>
                        <div>Volt: <span className="font-bold text-slate-900">{robot.liveTelemetry.voltage}V</span></div>
                        <div>Wire: <span className="font-bold text-slate-900">{robot.liveTelemetry.wireFeed}m/m</span></div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Fixtures & Programs */}
            <div className="border border-slate-200 rounded-xl p-4 bg-white shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs font-bold text-slate-900 flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-amber-600" />
                  Fixtures & Welding Tools ({cell.fixtures.length})
                </h4>
              </div>
              <div className="space-y-2.5">
                {cell.fixtures.map(fixture => (
                  <div key={fixture.id} className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                    <div className="flex items-center justify-between font-semibold text-slate-900">
                      <span>{fixture.name}</span>
                      <span className="font-mono text-[10px] bg-slate-200 px-1.5 py-0.5 rounded">{fixture.id}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      Program: <span className="font-semibold text-slate-700">{fixture.currentProgramId || 'PRG-AUTO-01'}</span>
                    </div>
                    <div className="mt-2">
                      <div className="flex justify-between text-[10px] text-slate-500 mb-1">
                        <span>Bead Progress: {fixture.currentBeadIndex} / {fixture.totalBeads || 3}</span>
                        <span className="font-bold font-mono">{fixture.progressPct || 0}%</span>
                      </div>
                      <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                        <div
                          className="bg-blue-600 h-full transition-all duration-300"
                          style={{ width: `${fixture.progressPct || 0}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Section 4: Errors, Maintenance & Fault Status */}
          {isFaulted && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 text-xs">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <h5 className="font-bold text-rose-900">Cell Fault / Safety Interlock Alert</h5>
                  <p className="text-rose-700 mt-0.5">
                    {cell.faultMessage || 'Unresolved hardware error detected. Operations are blocked until cleared.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleClearFault}
                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs rounded-lg shadow-sm transition-colors"
                >
                  Clear Fault & Reset
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer / Actions */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="text-[11px] text-slate-500">
            Created: {new Date(cell.createdAt).toLocaleDateString()} • Real-Time Database State
          </div>

          <div className="flex items-center gap-2">
            {isFaulted ? (
              <button
                type="button"
                onClick={handleClearFault}
                disabled={loading}
                className="btn-danger text-xs py-1.5 px-3 flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset Faults
              </button>
            ) : isRunning ? (
              <button
                type="button"
                onClick={handleStop}
                disabled={loading}
                className="btn-danger text-xs py-1.5 px-3 flex items-center gap-1.5"
              >
                <Square className="w-3.5 h-3.5" /> Stop Operation
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStart}
                disabled={loading}
                className="btn-primary text-xs py-1.5 px-4 flex items-center gap-1.5 shadow-sm"
              >
                <Play className="w-3.5 h-3.5 fill-current" /> Run Cell Process
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="btn-ghost text-xs py-1.5 px-3"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
