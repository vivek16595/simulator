import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Search, Cpu, Box, Shield, Layers, HelpCircle } from 'lucide-react';

export interface PaletteItem {
  id: string;
  name: string;
  type: string;
  category: 'robots' | 'fixtures' | 'stations' | 'other';
  iconEmoji: string;
}

interface ComponentPaletteProps {
  onSelectItem?: (item: PaletteItem) => void;
  onDragStartItem?: (e: React.DragEvent, item: PaletteItem) => void;
}

export const ComponentPalette: React.FC<ComponentPaletteProps> = ({ onSelectItem, onDragStartItem }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [openSections, setOpenSections] = useState({
    robots: true,
    fixtures: true,
    stations: true,
    other: true,
  });

  const toggleSection = (section: keyof typeof openSections) => {
    setOpenSections(prev => ({ ...prev, [section]: !prev[section] }));
  };

  const allItems: PaletteItem[] = [
    // Robots
    { id: 'robot', name: 'Robot', type: 'Robot', category: 'robots', iconEmoji: '🤖' },

    // Fixtures
    { id: 'fixture', name: 'Fixture', type: 'Fixture', category: 'fixtures', iconEmoji: '🗜️' },

    // Stations
    { id: 'weld-cell', name: 'Welding Cell', type: 'Welding Cell', category: 'stations', iconEmoji: '🛡️' },
    { id: 'buffer', name: 'Buffer', type: 'Buffer', category: 'stations', iconEmoji: '📦' },
    { id: 'load-unload', name: 'Load / Unload Station', type: 'Load / Unload Station', category: 'stations', iconEmoji: '📥' },
    { id: 'conveyor', name: 'Conveyor', type: 'Conveyor', category: 'stations', iconEmoji: '🛤️' },
    { id: 'transfer-unit', name: 'Transfer Unit', type: 'Transfer Unit', category: 'stations', iconEmoji: '↔️' },

    // Other
    { id: 'safety-fence', name: 'Safety Fence', type: 'Safety Fence', category: 'other', iconEmoji: '🚧' },
    { id: 'sensor', name: 'Sensor', type: 'Sensor', category: 'other', iconEmoji: '📡' },
    { id: 'plc', name: 'PLC', type: 'PLC', category: 'other', iconEmoji: '💻' },
    { id: 'op-station', name: 'Operator Station', type: 'Operator Station', category: 'other', iconEmoji: '🖥️' },
  ];

  const filtered = allItems.filter(item =>
    item.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const filterByCategory = (cat: 'robots' | 'fixtures' | 'stations' | 'other') =>
    filtered.filter(i => i.category === cat);

  const handleDragStart = (e: React.DragEvent, item: PaletteItem) => {
    e.dataTransfer.setData('application/json', JSON.stringify(item));
    e.dataTransfer.setData('text/plain', item.name);
    e.dataTransfer.effectAllowed = 'copy';
    onDragStartItem?.(e, item);
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200/90 shadow-sm flex flex-col h-full select-none text-xs">
      {/* Header */}
      <div className="p-3 border-b border-slate-100 flex items-center justify-between">
        <span className="font-bold text-slate-800 text-sm">
          Components <span className="text-[11px] font-normal text-slate-400 font-sans">(Drag & Drop)</span>
        </span>
      </div>

      {/* Search Input */}
      <div className="p-2.5 border-b border-slate-100">
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search components..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 text-xs focus:outline-none focus:border-blue-500 font-sans"
          />
        </div>
      </div>

      {/* Accordion Categories */}
      <div className="p-2 space-y-2 overflow-y-auto flex-1 max-h-[580px]">
        {/* 1. Robots */}
        <div className="rounded-lg border border-slate-100 bg-slate-50/50 overflow-hidden">
          <button
            onClick={() => toggleSection('robots')}
            className="w-full px-2.5 py-1.5 flex items-center justify-between text-slate-700 font-bold text-[11px] hover:bg-slate-100/60 transition-colors"
          >
            <span className="flex items-center gap-1.5">
              {openSections.robots ? <ChevronDown size={12} className="text-blue-600" /> : <ChevronRight size={12} className="text-blue-600" />}
              Robots
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              {filterByCategory('robots').length}
            </span>
          </button>
          {openSections.robots && (
            <div className="p-1 space-y-1">
              {filterByCategory('robots').map(item => (
                <div
                  key={item.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, item)}
                  onClick={() => onSelectItem?.(item)}
                  className="px-2 py-1.5 rounded-md bg-white hover:bg-blue-50/60 border border-slate-200/80 hover:border-blue-300 cursor-grab active:cursor-grabbing transition-all flex items-center gap-2 group text-slate-700 text-[11px] shadow-2xs"
                >
                  <span className="text-base">{item.iconEmoji}</span>
                  <span className="font-medium group-hover:text-blue-700 truncate">{item.name}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 2. Fixtures */}
        <div className="rounded-lg border border-slate-100 bg-slate-50/50 overflow-hidden">
          <button
            onClick={() => toggleSection('fixtures')}
            className="w-full px-2.5 py-1.5 flex items-center justify-between text-slate-700 font-bold text-[11px] hover:bg-slate-100/60 transition-colors"
          >
            <span className="flex items-center gap-1.5">
              {openSections.fixtures ? <ChevronDown size={12} className="text-blue-600" /> : <ChevronRight size={12} className="text-blue-600" />}
              Fixtures
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              {filterByCategory('fixtures').length}
            </span>
          </button>
          {openSections.fixtures && (
            <div className="p-1 space-y-1">
              {filterByCategory('fixtures').map(item => (
                <div
                  key={item.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, item)}
                  onClick={() => onSelectItem?.(item)}
                  className="px-2 py-1.5 rounded-md bg-white hover:bg-blue-50/60 border border-slate-200/80 hover:border-blue-300 cursor-grab active:cursor-grabbing transition-all flex items-center gap-2 group text-slate-700 text-[11px] shadow-2xs"
                >
                  <span className="text-base">{item.iconEmoji}</span>
                  <span className="font-medium group-hover:text-blue-700 truncate">{item.name}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 3. Stations */}
        <div className="rounded-lg border border-slate-100 bg-slate-50/50 overflow-hidden">
          <button
            onClick={() => toggleSection('stations')}
            className="w-full px-2.5 py-1.5 flex items-center justify-between text-slate-700 font-bold text-[11px] hover:bg-slate-100/60 transition-colors"
          >
            <span className="flex items-center gap-1.5">
              {openSections.stations ? <ChevronDown size={12} className="text-blue-600" /> : <ChevronRight size={12} className="text-blue-600" />}
              Stations
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              {filterByCategory('stations').length}
            </span>
          </button>
          {openSections.stations && (
            <div className="p-1 space-y-1">
              {filterByCategory('stations').map(item => (
                <div
                  key={item.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, item)}
                  onClick={() => onSelectItem?.(item)}
                  className="px-2 py-1.5 rounded-md bg-white hover:bg-blue-50/60 border border-slate-200/80 hover:border-blue-300 cursor-grab active:cursor-grabbing transition-all flex items-center gap-2 group text-slate-700 text-[11px] shadow-2xs"
                >
                  <span className="text-base">{item.iconEmoji}</span>
                  <span className="font-medium group-hover:text-blue-700 truncate">{item.name}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 4. Other */}
        <div className="rounded-lg border border-slate-100 bg-slate-50/50 overflow-hidden">
          <button
            onClick={() => toggleSection('other')}
            className="w-full px-2.5 py-1.5 flex items-center justify-between text-slate-700 font-bold text-[11px] hover:bg-slate-100/60 transition-colors"
          >
            <span className="flex items-center gap-1.5">
              {openSections.other ? <ChevronDown size={12} className="text-blue-600" /> : <ChevronRight size={12} className="text-blue-600" />}
              Other
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              {filterByCategory('other').length}
            </span>
          </button>
          {openSections.other && (
            <div className="p-1 space-y-1">
              {filterByCategory('other').map(item => (
                <div
                  key={item.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, item)}
                  onClick={() => onSelectItem?.(item)}
                  className="px-2 py-1.5 rounded-md bg-white hover:bg-blue-50/60 border border-slate-200/80 hover:border-blue-300 cursor-grab active:cursor-grabbing transition-all flex items-center gap-2 group text-slate-700 text-[11px] shadow-2xs"
                >
                  <span className="text-base">{item.iconEmoji}</span>
                  <span className="font-medium group-hover:text-blue-700 truncate">{item.name}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
