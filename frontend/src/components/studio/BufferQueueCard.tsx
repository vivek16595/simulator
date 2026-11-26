import React from 'react';
import { Layers } from 'lucide-react';

export interface BufferPartItem {
  id: number;
  partId: string;
  model: string;
  status: 'Waiting' | 'In Process' | 'Transferred';
  inTime: string;
}

interface BufferQueueCardProps {
  title: string;
  capacityText: string;
  items: BufferPartItem[];
}

export const BufferQueueCard: React.FC<BufferQueueCardProps> = ({
  title,
  capacityText,
  items,
}) => {
  return (
    <div className="bg-white rounded-xl border border-slate-200/90 shadow-sm p-3 flex flex-col h-full text-xs">
      {/* Header */}
      <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
        <div className="flex items-center gap-1.5 font-bold text-slate-800 text-xs">
          <Layers size={14} className="text-blue-600" />
          <span>{title}</span>
        </div>
        <span className="px-2 py-0.5 rounded text-[10px] font-bold font-mono bg-blue-50 text-blue-600 border border-blue-200">
          {capacityText}
        </span>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-x-auto">
        <table className="w-full text-left text-[11px] border-collapse">
          <thead>
            <tr className="text-slate-400 font-mono text-[10px] border-b border-slate-100">
              <th className="pb-1.5 font-medium">#</th>
              <th className="pb-1.5 font-medium">Part ID</th>
              <th className="pb-1.5 font-medium">Model</th>
              <th className="pb-1.5 font-medium">Status</th>
              <th className="pb-1.5 font-medium text-right">In Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50 font-sans">
            {items.map((item) => (
              <tr key={item.id} className="hover:bg-slate-50/60 transition-colors">
                <td className="py-1.5 font-mono text-slate-400 text-[10px]">{item.id}</td>
                <td className="py-1.5 font-mono font-medium text-slate-700">{item.partId}</td>
                <td className="py-1.5 text-slate-600">{item.model}</td>
                <td className="py-1.5">
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-50 text-blue-600 border border-blue-200">
                    {item.status}
                  </span>
                </td>
                <td className="py-1.5 text-right font-mono text-slate-400 text-[10px]">{item.inTime}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
