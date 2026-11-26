import React, { useState } from 'react';
import { Plus, ArrowUp, ArrowDown, Trash2 } from 'lucide-react';

export interface ProcessOperationRow {
  id: string;
  seq: number;
  operation: string;
  from: string;
  to: string;
  cellRobot: string;
  program: string;
  cycleSeconds: string;
}

interface ProcessRoutingTableProps {
  rows: ProcessOperationRow[];
  activeSeq?: number | null;
  onUpdateRows: (rows: ProcessOperationRow[]) => void;
  onSelectRow?: (row: ProcessOperationRow) => void;
}

export const ProcessRoutingTable: React.FC<ProcessRoutingTableProps> = ({
  rows,
  activeSeq = null,
  onUpdateRows,
  onSelectRow,
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number>(0);

  const handleRowClick = (idx: number) => {
    setSelectedIdx(idx);
    if (rows[idx]) {
      onSelectRow?.(rows[idx]);
    }
  };

  const handleAddOperation = () => {
    const nextSeq = rows.length + 1;
    const newRow: ProcessOperationRow = {
      id: `OP-${Date.now()}`,
      seq: nextSeq,
      operation: 'Intermediate Tack Pass',
      from: 'Cell A',
      to: 'Cell C',
      cellRobot: 'A / R101',
      program: 'PRG-TACK-001',
      cycleSeconds: '30'
    };
    onUpdateRows([...rows, newRow]);
    setSelectedIdx(rows.length);
  };

  const handleMoveUp = () => {
    if (selectedIdx <= 0) return;
    const next = [...rows];
    const temp = next[selectedIdx - 1];
    next[selectedIdx - 1] = next[selectedIdx];
    next[selectedIdx] = temp;
    const renumbered = next.map((r, i) => ({ ...r, seq: i + 1 }));
    onUpdateRows(renumbered);
    setSelectedIdx(selectedIdx - 1);
  };

  const handleMoveDown = () => {
    if (selectedIdx >= rows.length - 1) return;
    const next = [...rows];
    const temp = next[selectedIdx + 1];
    next[selectedIdx + 1] = next[selectedIdx];
    next[selectedIdx] = temp;
    const renumbered = next.map((r, i) => ({ ...r, seq: i + 1 }));
    onUpdateRows(renumbered);
    setSelectedIdx(selectedIdx + 1);
  };

  const handleDelete = () => {
    if (rows.length <= 1) return;
    const next = rows.filter((_, i) => i !== selectedIdx);
    const renumbered = next.map((r, i) => ({ ...r, seq: i + 1 }));
    onUpdateRows(renumbered);
    setSelectedIdx(Math.max(0, selectedIdx - 1));
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200/90 shadow-sm p-3 flex flex-col h-full text-xs select-none">
      {/* Header */}
      <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 flex-wrap gap-2">
        <div className="flex items-center gap-1.5 font-bold text-slate-800 text-xs">
          <span className="text-blue-600 font-bold">⚡</span>
          <span>Process Routing & Sequence</span>
        </div>

        {/* Toolbar */}
        <div className="flex items-center gap-1">
          <button
            onClick={handleAddOperation}
            className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-600 hover:bg-blue-100 border border-blue-200 flex items-center gap-0.5 transition-colors"
          >
            <Plus size={10} /> Add Operation
          </button>
          <button
            onClick={handleMoveUp}
            disabled={selectedIdx <= 0}
            className="px-1.5 py-0.5 rounded text-[10px] text-slate-500 hover:bg-slate-100 disabled:opacity-30 border border-slate-200 flex items-center gap-0.5"
            title="Move step up"
          >
            <ArrowUp size={10} /> Move Up
          </button>
          <button
            onClick={handleMoveDown}
            disabled={selectedIdx >= rows.length - 1}
            className="px-1.5 py-0.5 rounded text-[10px] text-slate-500 hover:bg-slate-100 disabled:opacity-30 border border-slate-200 flex items-center gap-0.5"
            title="Move step down"
          >
            <ArrowDown size={10} /> Move Down
          </button>
          <button
            onClick={handleDelete}
            disabled={rows.length <= 1}
            className="px-1.5 py-0.5 rounded text-[10px] text-rose-500 hover:bg-rose-50 disabled:opacity-30 border border-rose-200 flex items-center gap-0.5"
            title="Delete step"
          >
            <Trash2 size={10} /> Delete
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-x-auto overflow-y-auto max-h-[160px]">
        <table className="w-full text-left text-[11px] border-collapse">
          <thead>
            <tr className="text-slate-400 font-mono text-[10px] border-b border-slate-100">
              <th className="pb-1.5 font-medium">#</th>
              <th className="pb-1.5 font-medium">Operation</th>
              <th className="pb-1.5 font-medium">From</th>
              <th className="pb-1.5 font-medium">To</th>
              <th className="pb-1.5 font-medium">Cell / Robot</th>
              <th className="pb-1.5 font-medium">Program</th>
              <th className="pb-1.5 font-medium text-right">Cycle (s)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50 font-sans">
            {rows.map((row, idx) => {
              const isSelected = selectedIdx === idx;
              const isActive = activeSeq === row.seq;

              return (
                <tr
                  key={row.id}
                  onClick={() => handleRowClick(idx)}
                  className={`cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-800 font-medium'
                      : isSelected
                      ? 'bg-blue-50/80 text-blue-900 font-medium'
                      : 'hover:bg-slate-50/70 text-slate-700'
                  }`}
                >
                  <td className="py-1.5 font-mono text-slate-400 text-[10px]">{row.seq}</td>
                  <td className="py-1.5 font-medium flex items-center gap-1.5">
                    {isActive && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />}
                    {row.operation}
                  </td>
                  <td className="py-1.5 font-mono text-slate-500 text-[10px]">{row.from}</td>
                  <td className="py-1.5 font-mono text-slate-500 text-[10px]">{row.to}</td>
                  <td className="py-1.5 text-slate-700 font-medium">{row.cellRobot}</td>
                  <td className="py-1.5 font-mono text-slate-500 text-[10px]">{row.program}</td>
                  <td className="py-1.5 text-right font-mono text-slate-700 font-medium">{row.cycleSeconds}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
