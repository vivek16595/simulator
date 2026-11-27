import React, { useCallback, useEffect, useState } from 'react';
import { ProductionHistoryRecord } from '../types';
import { History, FileSpreadsheet, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import { useShopFloor } from '../context/ShopFloorContext';

export const ProductionHistoryPage: React.FC = () => {
  const { queue, cells } = useShopFloor();
  const [history, setHistory] = useState<ProductionHistoryRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchHistory = useCallback(() => {
    setLoading(true);
    setErrorMsg(null);
    api.getProductionHistory()
      .then(setHistory)
      .catch((err: any) => setErrorMsg(err?.message || 'Unable to load production history.'))
      .finally(() => setLoading(false));
  }, []);

  const queueStatus = queue?.status;
  const cellStatusesKey = cells.map((c) => `${c.id}:${c.status}`).join(',');

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory, queueStatus, cellStatusesKey]);

  return (
    <div className="space-y-5">
      {/* Top Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center">
              <History className="w-4 h-4 text-slate-800" />
            </div>
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">Production History</h2>
          </div>
          <p className="text-xs text-slate-500 max-w-xl">
            Historical audit record of completed, stopped, and faulted cell welding production runs with timestamp verification.
          </p>
          {errorMsg && (
            <p className="mt-2 text-xs text-rose-600 font-medium">{errorMsg}</p>
          )}
        </div>
        <button
          type="button"
          onClick={fetchHistory}
          disabled={loading}
          className="btn-secondary text-xs py-1.5 px-3 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* History Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr>
                <th>Run ID</th>
                <th>Cell</th>
                <th>Outcome</th>
                <th>Start Time</th>
                <th>Completion Time</th>
                <th>Beads Welded</th>
                <th>CSV Artifacts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    {loading ? 'Loading production history...' : 'No completed production runs recorded yet. Start the production queue or run a manual cell weld to populate history.'}
                  </td>
                </tr>
              ) : (
                history.map((record) => (
                  <tr key={record.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-900">{record.id}</td>
                    <td className="py-3.5 px-4 font-medium text-slate-900">
                      {record.cellName} <span className="font-mono text-[11px] text-slate-400">({record.cellId})</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`badge ${
                        record.status === 'Completed' ? 'badge-completed' :
                        record.status === 'Stopped' ? 'badge-stopped' : 'badge-faulted'
                      }`}>
                        {record.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-600">
                      {new Date(record.startedAt.replace(' ', 'T')).toLocaleTimeString()}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-600">
                      {new Date(record.completedAt.replace(' ', 'T')).toLocaleTimeString()}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-semibold text-slate-900">
                      {record.completedBeads} / {record.totalBeads}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-700">
                      <span className="inline-flex items-center gap-1.5">
                        <FileSpreadsheet className="w-3.5 h-3.5 text-slate-400" />
                        {record.csvFilesCount} files
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
