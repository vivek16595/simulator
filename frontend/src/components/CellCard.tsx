import React, { useState } from 'react';
import { Cell } from '../types';
import { Play, Square, AlertOctagon, Trash2, Cpu, Box, FileText, Zap, QrCode } from 'lucide-react';
import { api } from '../services/api';
import { CellQrModal } from './CellQrModal';

interface CellCardProps {
  cell: Cell;
  onRefresh: () => void;
  onSelect?: () => void;
  isSelected?: boolean;
}

const STATUS_CONFIG: Record<string, { dot: string; badge: string }> = {
  Ready:     { dot: 'bg-emerald-500', badge: 'badge-ready' },
  Running:   { dot: 'bg-blue-500',    badge: 'badge-running' },
  Completed: { dot: 'bg-emerald-500', badge: 'badge-done' },
  Done:      { dot: 'bg-emerald-500', badge: 'badge-done' },
  Faulted:   { dot: 'bg-rose-500',    badge: 'badge-faulted' },
  Stopped:   { dot: 'bg-slate-400',   badge: 'badge-stopped' },
  Draft:     { dot: 'bg-amber-500',   badge: 'badge-draft' },
};

export const CellCard: React.FC<CellCardProps> = ({ cell, onRefresh, onSelect, isSelected }) => {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isQrOpen, setIsQrOpen] = useState(false);

  const primaryFixture = cell.fixtures[0];
  const progressPct = primaryFixture?.progressPct || 0;
  const isDone = cell.status === 'Done' || cell.status === 'Completed' || progressPct === 100;
  const isRunning = cell.status === 'Running' && !isDone;
  const cfg = isDone ? STATUS_CONFIG.Done : (STATUS_CONFIG[cell.status] || { dot: 'bg-slate-400', badge: 'badge-waiting' });

  const run = async (fn: () => Promise<unknown>) => {
    try {
      setLoading(true);
      setErrorMsg(null);
      await fn();
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <div
        onClick={onSelect}
        className={`bg-white border rounded-xl p-5 cursor-pointer transition-all shadow-sm ${
          isSelected
            ? 'border-blue-600 ring-2 ring-blue-500/15 shadow-md'
            : 'border-slate-200 hover:border-slate-300 hover:shadow-md'
        }`}
      >
        {/* Top row: ID, Status badge, and QR Code button */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
              {cell.id}
            </span>
            <span className={`badge ${cfg.badge}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
              {isDone ? 'Done' : cell.status}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isRunning && (
              <span className="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-pulse" />
                Active
              </span>
            )}

            {/* QR Passport Button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsQrOpen(true);
              }}
              title="View Cell QR Code & Passport"
              className="inline-flex items-center gap-1 text-xs font-mono font-medium text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded px-2 py-1 transition-colors"
            >
              <QrCode size={12} />
              <span>QR</span>
            </button>
          </div>
        </div>

        {/* Name, Target Part / Art Name, and description */}
        <div className="flex justify-between items-start mb-3.5">
          <div className="min-w-0 flex-1 mr-2">
            <h4 className="text-sm font-bold text-slate-900 truncate tracking-tight">
              {cell.name}
            </h4>

            {/* Target Part Pill Badge */}
            <div className="mt-1 flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-xs text-slate-600 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded truncate max-w-full">
                <span className="text-slate-400 font-medium">Part:</span>
                <span className="font-medium text-slate-800">{cell.targetPartName || 'General Assembly'}</span>
              </span>
            </div>

            {cell.description && (
              <p className="text-xs text-slate-500 mt-1 truncate">
                {cell.description}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              run(() => api.deleteCell(cell.id));
            }}
            disabled={isRunning || cell.status === 'Queued'}
            className="text-slate-400 hover:text-rose-600 p-1 rounded hover:bg-rose-50 transition-colors"
            title="Delete Cell"
          >
            <Trash2 size={14} />
          </button>
        </div>

        {/* Metrics strip */}
        <div className="grid grid-cols-4 gap-2 p-2.5 bg-slate-50 border border-slate-100 rounded-lg mb-3.5 text-center">
          <div>
            <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Robots</div>
            <div className="text-xs font-bold text-slate-800 font-mono mt-0.5">{cell.robots.length}</div>
          </div>
          <div>
            <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Fixtures</div>
            <div className="text-xs font-bold text-slate-800 font-mono mt-0.5">{cell.fixtures.length}</div>
          </div>
          <div>
            <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Programs</div>
            <div className="text-xs font-bold text-slate-800 font-mono mt-0.5">{cell.programs.length}</div>
          </div>
          <div>
            <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Steps</div>
            <div className="text-xs font-bold text-slate-800 font-mono mt-0.5">{cell.operationSequence?.length || cell.assignments.length}</div>
          </div>
        </div>

        {/* Progress bar */}
        {(isRunning || (isDone && progressPct > 0)) && (
          <div className="mb-3.5">
            <div className="flex justify-between items-center text-xs mb-1.5 font-mono">
              <span className={`font-semibold ${isDone ? 'text-emerald-700' : 'text-blue-700'}`}>
                {isDone ? '100% Completed' : `${progressPct}% In Progress`}
              </span>
              <span className="text-slate-500 text-[11px]">
                {isDone ? 'Finished' : `Bead ${primaryFixture?.currentBeadIndex || 0}/${primaryFixture?.totalBeads || 0}`}
              </span>
            </div>
            <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isDone ? 'bg-emerald-500' : 'bg-blue-600'
                }`}
                style={{ width: isDone ? '100%' : `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Fault message */}
        {cell.status === 'Faulted' && cell.faultMessage && (
          <div className="p-2 mb-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            {cell.faultMessage}
          </div>
        )}

        {/* Error message */}
        {errorMsg && (
          <div className="p-2 mb-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            {errorMsg}
          </div>
        )}

        {/* Action row */}
        <div className="flex items-center justify-between pt-3 border-t border-slate-100">
          <div className="flex items-center gap-2">
            {isRunning ? (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    run(() => api.stopCell(cell.id));
                  }}
                  disabled={loading}
                  className="btn-danger text-xs py-1.5 px-3"
                >
                  <Square size={11} className="fill-current" /> Stop
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    run(() => api.injectFault(cell.id, primaryFixture?.id, 'Manual E-STOP'));
                  }}
                  disabled={loading}
                  className="inline-flex items-center gap-1 text-xs font-medium text-rose-700 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg px-2.5 py-1.5 transition-colors"
                >
                  <AlertOctagon size={11} /> E-STOP
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect?.();
                    run(() => api.startManualWeld(cell.id));
                  }}
                  disabled={loading || cell.status === 'Draft' || cell.status === 'Faulted'}
                  className="btn-primary text-xs py-1.5 px-3.5"
                >
                  <Play size={11} className="fill-current" /> Start Weld
                </button>
                {cell.status === 'Faulted' && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      run(() => api.clearFault(cell.id));
                    }}
                    disabled={loading}
                    className="inline-flex items-center gap-1 text-xs font-medium text-rose-700 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg px-2.5 py-1.5 transition-colors"
                  >
                    Clear Fault
                  </button>
                )}
              </>
            )}
          </div>

          <span className="text-[11px] font-mono text-slate-400">
            {cell.createdAt ? new Date(cell.createdAt).toLocaleDateString() : '—'}
          </span>
        </div>
      </div>

      {/* QR Code Passport Modal */}
      <CellQrModal
        cell={cell}
        isOpen={isQrOpen}
        onClose={() => setIsQrOpen(false)}
      />
    </>
  );
};
