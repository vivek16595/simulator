import React, { useState } from 'react';
import { ProductionQueue, Cell } from '../types';
import { 
  Play, 
  Pause, 
  Square, 
  RotateCcw, 
  ChevronUp, 
  ChevronDown, 
  FileSpreadsheet, 
  AlertTriangle,
  Layers,
  ArrowRight
} from 'lucide-react';
import { api } from '../services/api';

interface QueueControlPanelProps {
  queue: ProductionQueue | null;
  cells: Cell[];
  onRefresh: () => void;
}

export const QueueControlPanel: React.FC<QueueControlPanelProps> = ({ queue, cells, onRefresh }) => {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!queue) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500 shadow-sm">
        <div className="w-5 h-5 border-2 border-slate-200 border-t-slate-800 rounded-full animate-spin mx-auto mb-3" />
        Connecting to Sequential Production Queue Engine...
      </div>
    );
  }

  const handleStart = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      await api.startQueue();
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handlePause = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      await api.pauseQueue();
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResume = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      await api.resumeQueue();
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleStop = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      await api.stopQueue();
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRetry = async (cellId: string) => {
    try {
      setLoading(true);
      setErrorMsg(null);
      await api.retryCell(cellId);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  const moveItem = async (index: number, direction: 'UP' | 'DOWN') => {
    if (queue.status === 'Running') return;
    const targetIdx = direction === 'UP' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= queue.items.length) return;

    const newItems = [...queue.items];
    const temp = newItems[index];
    newItems[index] = newItems[targetIdx];
    newItems[targetIdx] = temp;

    const orderedIds = newItems.map((it) => it.queueItemId);
    try {
      setLoading(true);
      await api.reorderQueue(orderedIds);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleAddCell = async (cellId: string) => {
    try {
      setLoading(true);
      setErrorMsg(null);
      await api.addCellToQueue(cellId);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  const currentItem = queue.items[queue.currentItemIndex] || queue.items.find(it => it.status === 'Running');
  const availableToAdd = cells.filter(
    (c) => !queue.items.some((it) => it.cellId === c.id && it.status !== 'Completed')
  );

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="font-bold text-base text-slate-900 tracking-tight">
              Sequential Production Queue
            </span>
            <span className={`badge ${
              queue.status === 'Running' ? 'badge-running' : 
              queue.status === 'Paused' ? 'badge-draft' : 
              queue.status === 'Faulted' ? 'badge-faulted' : 
              queue.status === 'Stopped' ? 'badge-stopped' :
              queue.status === 'Completed' ? 'badge-completed' : 'badge-ready'
            }`}>
              {queue.status}
            </span>
            {queue.status === 'Running' && queue.pauseRequested && (
              <span className="text-[11px] font-medium text-amber-700">
                Pausing after current cell finishes…
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            Executes cells sequentially: each cell starts strictly after the previous cell finishes all weld passes and writes CSV files.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          {queue.status !== 'Running' && queue.status !== 'Paused' ? (
            <button
              onClick={handleStart}
              disabled={loading || queue.items.length === 0}
              className="btn-primary text-xs py-2 px-4 shadow-sm"
            >
              <Play className="w-3.5 h-3.5 fill-current" /> {queue.status === 'Stopped' ? 'Restart Queue' : 'Start Queue'}
            </button>
          ) : queue.status === 'Running' ? (
            <button
              onClick={handlePause}
              disabled={loading || !!queue.pauseRequested}
              className="btn-secondary text-xs py-2 px-4"
            >
              <Pause className="w-3.5 h-3.5" /> {queue.pauseRequested ? 'Pause requested' : 'Pause'}
            </button>
          ) : (
            <button
              onClick={handleResume}
              disabled={loading}
              className="btn-primary text-xs py-2 px-4"
            >
              <Play className="w-3.5 h-3.5 fill-current" /> Resume
            </button>
          )}

          {(queue.status === 'Running' || queue.status === 'Paused') && (
            <button
              onClick={handleStop}
              disabled={loading}
              className="btn-danger text-xs py-2 px-4"
            >
              <Square className="w-3.5 h-3.5 fill-current" /> Stop Queue
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 my-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Currently Executing Cell Banner */}
      {currentItem && (
        <div className="my-4 p-4 rounded-xl border border-blue-200 bg-blue-50/70 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-pulse" />
            <div>
              <div className="text-[10px] uppercase font-mono tracking-wider text-blue-700 font-bold">
                Active Execution
              </div>
              <div className="text-sm font-bold text-slate-900 font-mono">
                Position #{currentItem.order}: {currentItem.cellName} ({currentItem.cellId})
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono">
            <span className="text-slate-500">CSV Status:</span>
            <span className={`badge ${
              currentItem.csvStatus === 'Writing' ? 'badge-running' :
              currentItem.csvStatus === 'Completed' ? 'badge-completed' :
              currentItem.csvStatus === 'Failed' ? 'badge-faulted' : 'badge-waiting'
            }`}>
              {currentItem.csvStatus}
            </span>
          </div>
        </div>
      )}

      {/* Queue Items Table */}
      <div className="mt-5 space-y-2.5">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center justify-between mb-2">
          <span>Scheduled Execution Sequence ({queue.items.length})</span>
          {availableToAdd.length > 0 && queue.status !== 'Running' && (
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-slate-500 font-normal">Add Cell:</span>
              {availableToAdd.map(c => (
                <button
                  key={c.id}
                  onClick={() => handleAddCell(c.id)}
                  disabled={loading}
                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[10px] text-slate-800 font-mono font-medium transition-colors"
                >
                  + {c.id}
                </button>
              ))}
            </div>
          )}
        </div>

        {queue.items.length === 0 ? (
          <div className="p-8 text-center bg-slate-50 border border-dashed border-slate-200 rounded-xl text-slate-400 text-xs">
            Queue is currently empty. Add cells to construct the sequential execution schedule.
          </div>
        ) : (
          queue.items.map((item, index) => {
            const isRunning = item.status === 'Running';
            const isFaulted = item.status === 'Faulted';
            return (
              <div
                key={item.queueItemId}
                className={`p-3.5 rounded-xl border flex items-center justify-between transition-all ${
                  isRunning
                    ? 'border-blue-300 bg-blue-50/40 shadow-sm'
                    : isFaulted
                    ? 'border-rose-200 bg-rose-50/50'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-3">
                  {/* Position number */}
                  <div className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200 font-mono text-xs font-bold text-slate-700 flex items-center justify-center">
                    {index + 1}
                  </div>

                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 tracking-tight">{item.cellName}</span>
                      <span className="font-mono text-[10px] text-slate-500">({item.cellId})</span>
                      <span className={`badge ${
                        item.status === 'Ready' ? 'badge-ready' :
                        item.status === 'Running' ? 'badge-running' :
                        item.status === 'Completed' ? 'badge-completed' :
                        item.status === 'Faulted' ? 'badge-faulted' :
                        item.status === 'Stopped' ? 'badge-stopped' :
                        item.status === 'Blocked' ? 'badge-blocked' : 'badge-waiting'
                      }`}>
                        {item.status}
                      </span>
                    </div>

                    {item.status === 'Stopped' && (
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Stopped by operator
                      </div>
                    )}
                    {item.error && (
                      <div className="text-[11px] text-rose-600 mt-0.5">
                        {item.status === 'Faulted' ? `Failure reason: ${item.error}` : item.error}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {/* CSV File Counter */}
                  {item.generatedCsvFiles.length > 0 && (
                    <span className="text-xs font-mono text-slate-700 flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                      <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" /> {item.generatedCsvFiles.length} files
                    </span>
                  )}

                  {/* Retry Action */}
                  {isFaulted && (
                    <button
                      onClick={() => handleRetry(item.cellId)}
                      disabled={loading}
                      className="px-2.5 py-1 rounded bg-amber-50 text-amber-700 border border-amber-200 text-xs flex items-center gap-1 hover:bg-amber-100"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Retry Cell
                    </button>
                  )}

                  {/* Reorder Buttons */}
                  {queue.status !== 'Running' && (
                    <div className="flex items-center gap-0.5">
                      <button
                        onClick={() => moveItem(index, 'UP')}
                        disabled={index === 0 || loading}
                        className="p-1 rounded text-slate-400 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-20 transition-colors"
                        title="Move Up"
                      >
                        <ChevronUp className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => moveItem(index, 'DOWN')}
                        disabled={index === queue.items.length - 1 || loading}
                        className="p-1 rounded text-slate-400 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-20 transition-colors"
                        title="Move Down"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
