import React, { useState } from 'react';
import { Plus, Trash2, Cpu, Box, FileText, Check } from 'lucide-react';
import { VisualCellSelection } from './ShopFloorVisualizer';

interface PropertiesInspectorProps {
  selectedCell: VisualCellSelection;
  onUpdateCell: (updated: VisualCellSelection) => void;
  onSelectCellId: (cellId: 'Cell A' | 'Cell B' | 'Cell C') => void;
}

export const PropertiesInspector: React.FC<PropertiesInspectorProps> = ({
  selectedCell,
  onUpdateCell,
  onSelectCellId,
}) => {
  const [activeTab, setActiveTab] = useState<'General' | 'Robots' | 'Fixtures' | 'Programs'>('General');
  const [saveNotice, setSaveNotice] = useState(false);

  const handleCellChange = (cellId: 'Cell A' | 'Cell B' | 'Cell C') => {
    onSelectCellId(cellId);
  };

  const handleFieldChange = (field: keyof VisualCellSelection, value: any) => {
    onUpdateCell({ ...selectedCell, [field]: value });
  };

  const handleAddRobot = () => {
    const nextNum = selectedCell.robots.length + 1;
    const newRobot = {
      id: `R${nextNum}01`,
      name: 'Auxiliary Welding Robot',
      type: 'Welding Robot',
      status: 'Active'
    };
    onUpdateCell({
      ...selectedCell,
      robots: [...selectedCell.robots, newRobot]
    });
  };

  const handleRemoveRobot = (id: string) => {
    if (selectedCell.robots.length <= 1) return;
    onUpdateCell({
      ...selectedCell,
      robots: selectedCell.robots.filter(r => r.id !== id)
    });
  };

  const handleAddFixture = () => {
    const nextNum = selectedCell.fixtures.length + 1;
    const newFix = {
      id: `FX0${nextNum}`,
      name: 'Secondary Clamp Fixture',
      status: 'Active'
    };
    onUpdateCell({
      ...selectedCell,
      fixtures: [...selectedCell.fixtures, newFix]
    });
  };

  const handleRemoveFixture = (id: string) => {
    if (selectedCell.fixtures.length <= 1) return;
    onUpdateCell({
      ...selectedCell,
      fixtures: selectedCell.fixtures.filter(f => f.id !== id)
    });
  };

  const handleAddProgram = () => {
    const nextNum = selectedCell.programs.length + 1;
    const newProg = {
      id: `PRG-CUSTOM-00${nextNum}`,
      name: 'Custom_Weld_Pass'
    };
    onUpdateCell({
      ...selectedCell,
      programs: [...selectedCell.programs, newProg]
    });
  };

  const handleRemoveProgram = (id: string) => {
    if (selectedCell.programs.length <= 1) return;
    onUpdateCell({
      ...selectedCell,
      programs: selectedCell.programs.filter(p => p.id !== id)
    });
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200/90 shadow-sm flex flex-col h-full text-xs select-none">
      {/* Header with Cell Selector Dropdown */}
      <div className="p-3 border-b border-slate-100 flex items-center justify-between">
        <div className="font-bold text-slate-800 text-sm">
          Cell Properties
        </div>
        <select
          value={selectedCell.cellId}
          onChange={(e) => handleCellChange(e.target.value as any)}
          className="bg-slate-50 border border-slate-200 rounded px-2.5 py-1 text-slate-700 text-xs font-semibold focus:outline-none focus:border-blue-500 cursor-pointer"
        >
          <option value="Cell A">Cell A (Left)</option>
          <option value="Cell B">Cell B (Right)</option>
          <option value="Cell C">Cell C (Final)</option>
        </select>
      </div>

      {/* Tabs */}
      <div className="px-3 pt-2 flex items-center gap-1 border-b border-slate-100">
        {(['General', 'Robots', 'Fixtures', 'Programs'] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-2.5 py-1.5 text-[11px] font-semibold border-b-2 transition-all ${
              activeTab === tab
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {tab}
            {tab === 'Robots' && ` (${selectedCell.robots.length})`}
            {tab === 'Fixtures' && ` (${selectedCell.fixtures.length})`}
          </button>
        ))}
      </div>

      {/* Body Content */}
      <div className="p-3.5 space-y-3.5 overflow-y-auto max-h-[580px] flex-1">
        {/* Cell Thumbnail Preview & Basic Meta */}
        <div className="flex items-center gap-3 p-2 bg-slate-50 rounded-lg border border-slate-200">
          <div className="w-16 h-14 bg-gradient-to-br from-amber-500/20 to-blue-500/20 rounded border border-amber-400/40 flex items-center justify-center text-amber-500 text-xl font-bold shadow-inner">
            🤖
          </div>
          <div className="min-w-0">
            <div className="font-bold text-slate-800 font-sans">{selectedCell.name}</div>
            <div className="text-[10px] text-slate-500 font-mono mt-0.5">{selectedCell.type}</div>
            <div className="flex items-center gap-1 text-[10px] text-emerald-600 font-medium mt-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              {selectedCell.status}
            </div>
          </div>
        </div>

        {/* General Details */}
        <div className="space-y-2">
          <div>
            <label className="text-[10px] text-slate-400 font-medium block mb-0.5">Cell Name</label>
            <input
              type="text"
              value={selectedCell.name}
              onChange={(e) => handleFieldChange('name', e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded px-2.5 py-1 text-slate-800 text-xs font-sans focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-slate-400 font-medium block mb-0.5">Type</label>
              <input
                type="text"
                value={selectedCell.type}
                readOnly
                className="w-full bg-slate-100 border border-slate-200 rounded px-2 py-1 text-slate-600 text-xs"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 font-medium block mb-0.5">Status</label>
              <div className="px-2 py-1 bg-emerald-50 border border-emerald-200 rounded text-emerald-700 font-medium flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                {selectedCell.status}
              </div>
            </div>
          </div>

          <div>
            <label className="text-[10px] text-slate-400 font-medium block mb-0.5">Cycle Time (s)</label>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-slate-400 font-mono">Min</span>
                <input
                  type="number"
                  value={selectedCell.cycleMin}
                  onChange={(e) => handleFieldChange('cycleMin', Number(e.target.value))}
                  className="w-full bg-slate-50 border border-slate-200 rounded px-2 py-1 text-slate-800 text-xs font-mono"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-slate-400 font-mono">Max</span>
                <input
                  type="number"
                  value={selectedCell.cycleMax}
                  onChange={(e) => handleFieldChange('cycleMax', Number(e.target.value))}
                  className="w-full bg-slate-50 border border-slate-200 rounded px-2 py-1 text-slate-800 text-xs font-mono"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="text-[10px] text-slate-400 font-medium block mb-0.5">Description</label>
            <input
              type="text"
              value={selectedCell.description}
              onChange={(e) => handleFieldChange('description', e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded px-2 py-1 text-slate-800 text-xs font-sans"
            />
          </div>
        </div>

        {/* Section: Robots in Cell */}
        <div className="pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-slate-800">Robots in Cell</span>
            <button
              onClick={handleAddRobot}
              className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1 transition-colors"
            >
              <Plus size={10} /> Add Robot
            </button>
          </div>
          <div className="space-y-1.5">
            {selectedCell.robots.map(r => (
              <div
                key={r.id}
                className="p-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between"
              >
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded bg-amber-100 text-amber-600 flex items-center justify-center font-bold">
                    🤖
                  </div>
                  <div>
                    <div className="text-[11px] font-bold text-slate-800 font-mono">{r.id} <span className="font-sans font-normal text-slate-600">{r.name}</span></div>
                    <span className="inline-flex items-center gap-1 text-[9px] text-emerald-600 font-medium">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Active
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => handleRemoveRobot(r.id)}
                  disabled={selectedCell.robots.length <= 1}
                  className="text-slate-400 hover:text-rose-500 p-1 disabled:opacity-30"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Section: Fixtures in Cell */}
        <div className="pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-slate-800">Fixtures in Cell</span>
            <button
              onClick={handleAddFixture}
              className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1 transition-colors"
            >
              <Plus size={10} /> Add Fixture
            </button>
          </div>
          <div className="space-y-1.5">
            {selectedCell.fixtures.map(f => (
              <div
                key={f.id}
                className="p-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between"
              >
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded bg-blue-100 text-blue-600 flex items-center justify-center font-bold">
                    🗜️
                  </div>
                  <div>
                    <div className="text-[11px] font-bold text-slate-800 font-mono">{f.id} <span className="font-sans font-normal text-slate-600">{f.name}</span></div>
                    <span className="inline-flex items-center gap-1 text-[9px] text-emerald-600 font-medium">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Active
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => handleRemoveFixture(f.id)}
                  disabled={selectedCell.fixtures.length <= 1}
                  className="text-slate-400 hover:text-rose-500 p-1 disabled:opacity-30"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Section: Weld Programs */}
        <div className="pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-slate-800">Weld Programs</span>
            <button
              onClick={handleAddProgram}
              className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1 transition-colors"
            >
              <Plus size={10} /> Add Program
            </button>
          </div>
          <div className="space-y-1.5">
            {selectedCell.programs.map(p => (
              <div
                key={p.id}
                className="p-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between"
              >
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded bg-purple-100 text-purple-600 flex items-center justify-center font-bold">
                    📄
                  </div>
                  <div>
                    <div className="text-[11px] font-bold text-slate-800 font-mono">
                      {p.id} <span className="font-sans font-normal text-slate-600">{p.name}</span>
                    </div>
                    {p.isDefault && (
                      <span className="text-[9px] font-bold font-mono bg-blue-100 text-blue-700 px-1 rounded">
                        Default
                      </span>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => handleRemoveProgram(p.id)}
                  disabled={selectedCell.programs.length <= 1}
                  className="text-slate-400 hover:text-rose-500 p-1 disabled:opacity-30"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
