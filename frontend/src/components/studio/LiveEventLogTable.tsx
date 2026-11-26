import React from 'react';
import { FileText } from 'lucide-react';

export interface EventLogItem {
  id: string;
  time: string;
  event: string;
  details: string;
  type: 'Info' | 'Success' | 'Warning' | 'Error';
}

interface LiveEventLogTableProps {
  logs: EventLogItem[];
  onClear?: () => void;
}

export const LiveEventLogTable: React.FC<LiveEventLogTableProps> = ({ logs, onClear }) => {
  const renderTypeDot = (type: string) => {
    switch (type) {
      case 'Success':
        return <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />;
      case 'Warning':
        return <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />;
      case 'Error':
        return <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" />;
      case 'Info':
      default:
        return <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" />;
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200/90 shadow-sm p-3 flex flex-col h-full text-xs">
      {/* Header */}
      <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
        <div className="flex items-center gap-1.5 font-bold text-slate-800 text-xs">
          <FileText size={14} className="text-blue-600" />
          <span>Event Log</span>
          <span className="px-1.5 py-0.2 rounded text-[10px] font-bold font-sans bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center gap-1 ml-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> Live
          </span>
        </div>
        {onClear && (
          <button
            onClick={onClear}
            className="text-[10px] font-medium text-slate-400 hover:text-slate-600 px-1.5 py-0.5 rounded hover:bg-slate-100 transition-colors"
          >
            Clear
          </button>
        )}
      </div>

      {/* Table */}
      <div className="flex-1 overflow-x-auto overflow-y-auto max-h-[160px]">
        <table className="w-full text-left text-[11px] border-collapse">
          <thead>
            <tr className="text-slate-400 font-mono text-[10px] border-b border-slate-100">
              <th className="pb-1.5 font-medium">Time</th>
              <th className="pb-1.5 font-medium">Event</th>
              <th className="pb-1.5 font-medium">Details</th>
              <th className="pb-1.5 font-medium text-right">Type</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50 font-sans">
            {logs.map((log) => (
              <tr key={log.id} className="hover:bg-slate-50/60 transition-colors">
                <td className="py-1.5 font-mono text-slate-400 text-[10px] whitespace-nowrap">{log.time}</td>
                <td className="py-1.5 font-medium text-slate-700 whitespace-nowrap">{log.event}</td>
                <td className="py-1.5 text-slate-500 truncate max-w-[140px]">{log.details}</td>
                <td className="py-1.5 text-right whitespace-nowrap">
                  <span className="inline-flex items-center gap-1 text-[10px] text-slate-600">
                    {renderTypeDot(log.type)} {log.type}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
