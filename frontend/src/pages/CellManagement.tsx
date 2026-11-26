import React, { useState } from 'react';
import { useShopFloor } from '../context/ShopFloorContext';
import { CreateCellModal } from '../components/CreateCellModal';
import { CellCard } from '../components/CellCard';
import { Plus, Search, Layers } from 'lucide-react';

export const CellManagement: React.FC = () => {
  const { cells, equipment, refreshAll } = useShopFloor();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');

  const filteredCells = cells.filter((c) => {
    const isCellDone = c.status === 'Done' || c.status === 'Completed' || (c.fixtures[0]?.progressPct === 100);
    const matchesStatus =
      filterStatus === 'ALL' ||
      c.status === filterStatus ||
      (filterStatus === 'Done' && isCellDone) ||
      (filterStatus === 'Completed' && isCellDone);
    const matchesSearch =
      c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.id.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesStatus && matchesSearch;
  });

  return (
    <div className="space-y-5">
      {/* Top Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center">
              <Layers className="w-4 h-4 text-slate-800" />
            </div>
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">Cell Management</h2>
          </div>
          <p className="text-xs text-slate-500 max-w-xl">
            Configure, manage, and monitor multi-robot welding cells. Assign existing shop-floor equipment or define dedicated hardware.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="btn-primary text-xs py-2 px-4 shadow-sm whitespace-nowrap self-start sm:self-center"
        >
          <Plus className="w-3.5 h-3.5" /> Create Cell
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search by Cell ID or Name..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:bg-white outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto">
          {['ALL', 'Ready', 'Running', 'Done', 'Draft', 'Faulted'].map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilterStatus(status)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                filterStatus === status
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 bg-transparent'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Grid of Cells */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredCells.map((cell) => (
          <CellCard key={cell.id} cell={cell} onRefresh={refreshAll} />
        ))}
      </div>

      {filteredCells.length === 0 && (
        <div className="p-12 text-center bg-white border border-dashed border-slate-300 rounded-xl text-slate-500 text-xs">
          No cells found matching your criteria. Click &quot;Create Cell&quot; to add a new cell configuration.
        </div>
      )}

      {/* Create Cell Modal */}
      <CreateCellModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onCreated={refreshAll}
        availableEquipment={equipment}
        existingCells={cells}
      />
    </div>
  );
};
