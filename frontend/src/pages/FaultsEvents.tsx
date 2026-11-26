import React, { useState } from 'react';
import { useShopFloor } from '../context/ShopFloorContext';
import { AlertTriangle, AlertOctagon } from 'lucide-react';
import { api } from '../services/api';

export const FaultsEvents: React.FC = () => {
  const { events, cells, refreshAll } = useShopFloor();
  const [targetCellId, setTargetCellId] = useState(cells[0]?.id || 'CELL-01');
  const [faultReason, setFaultReason] = useState('Arc Extinguishment & Shielding Gas Pressure Loss');
  const [loading, setLoading] = useState(false);

  const handleInject = async () => {
    try {
      setLoading(true);
      await api.injectFault(targetCellId, undefined, faultReason);
      refreshAll();
    } catch (err: any) {
      alert(`Fault Injection error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Overview & Fault Injection Tool */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
        <div className="flex items-center gap-2 mb-1">
          <div className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center">
            <AlertTriangle className="w-4 h-4 text-amber-700" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">Faults & Operational Alarm Events</h2>
        </div>
        <p className="text-xs text-slate-500 max-w-xl">
          Industrial alarm log viewer and safety interlock validation terminal. Test queue safety behavior by injecting simulated robot faults.
        </p>

        {/* Fault Injection Panel */}
        <div className="mt-4 pt-4 border-t border-slate-100 bg-slate-50 p-4 rounded-xl border border-slate-200">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 mb-1.5 flex items-center gap-1.5">
            <AlertOctagon className="w-4 h-4 text-rose-600" /> Safety Interlock Fault Injection Tester
          </h4>
          <p className="text-[11px] text-slate-500 mb-3">
            Injecting a fault into an active cell will stop its weld arc, record the failure into Panasonic OPREVLOG, and block subsequent queued cells until an operator confirms a retry.
          </p>

          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="w-full sm:w-56">
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Target Cell</label>
              <select
                value={targetCellId}
                onChange={(e) => setTargetCellId(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs text-slate-900 outline-none font-mono"
              >
                {cells.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id} ({c.name})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 w-full">
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Fault Description / Alarm Code</label>
              <input
                type="text"
                value={faultReason}
                onChange={(e) => setFaultReason(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs text-slate-900 font-mono outline-none"
              />
            </div>

            <button
              onClick={handleInject}
              disabled={loading}
              className="btn-danger text-xs py-2 px-4 self-end w-full sm:w-auto h-[35px]"
            >
              Inject Interlock Fault
            </button>
          </div>
        </div>
      </div>

      {/* Events Stream Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="p-4 border-b border-slate-100 font-semibold text-xs text-slate-700 uppercase tracking-wider">
          Recorded Operational Alarms & Events Stream
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr>
                <th>Event ID</th>
                <th>Level</th>
                <th>Timestamp</th>
                <th>Associated Cell</th>
                <th>Alarm Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {events.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    No alarms or events logged.
                  </td>
                </tr>
              ) : (
                events.map((evt) => (
                  <tr key={evt.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">{evt.id}</td>
                    <td className="py-3 px-4">
                      <span className={`badge ${
                        evt.level === 'error' ? 'badge-faulted' :
                        evt.level === 'warn' ? 'badge-draft' : 'badge-ready'
                      }`}>
                        {evt.level}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">
                      {new Date(evt.timestamp.replace(' ', 'T')).toLocaleTimeString()}
                    </td>
                    <td className="py-3 px-4 font-mono font-medium text-slate-800">
                      {evt.cellId || 'GLOBAL'}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{evt.message}</td>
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
