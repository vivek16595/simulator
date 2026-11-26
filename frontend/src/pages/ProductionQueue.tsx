import React from 'react';
import { useShopFloor } from '../context/ShopFloorContext';
import { QueueControlPanel } from '../components/QueueControlPanel';
import { ListOrdered, AlertOctagon, ShieldCheck, FileSpreadsheet } from 'lucide-react';

export const ProductionQueuePage: React.FC = () => {
  const { queue, cells, refreshAll } = useShopFloor();

  return (
    <div className="space-y-5">
      {/* Overview Info Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
        <div className="flex items-center gap-2 mb-1">
          <div className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center">
            <ListOrdered className="w-4 h-4 text-slate-800" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">Production Queue Execution</h2>
        </div>
        <p className="text-xs text-slate-500 max-w-2xl">
          Sequential multi-cell dispatcher. Validates complete readiness, locks assigned physical robots and fixtures, verifies completion of all required weld passes, and ensures Panasonic CSV logs are written to disk before initiating subsequent cells.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 pt-4 border-t border-slate-100">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="text-xs text-slate-700 font-medium">Backend Completion Verification</span>
          </div>
          <div className="flex items-center gap-2.5">
            <AlertOctagon className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="text-xs text-slate-700 font-medium">Fault Interlock & Safety Pause</span>
          </div>
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-4 h-4 text-blue-600 shrink-0" />
            <span className="text-xs text-slate-700 font-medium">Panasonic CSV Log Handshake</span>
          </div>
        </div>
      </div>

      {/* Main Queue Control Panel */}
      <QueueControlPanel queue={queue} cells={cells} onRefresh={refreshAll} />
    </div>
  );
};
