import React, { useState } from 'react';
import {
  MousePointer,
  Hand,
  Grid,
  Trash2,
  ZoomIn,
  ZoomOut,
  Zap,
  CheckCircle2,
  Eye,
  Check
} from 'lucide-react';

export interface VisualCellSelection {
  cellId: 'Cell A' | 'Cell B' | 'Cell C' | 'LD-01' | 'LD-02' | 'Buffer A' | 'Buffer B' | 'QC' | 'UL-01';
  name: string;
  type: string;
  status: 'Running' | 'Idle' | 'Faulted';
  cycleMin: number;
  cycleMax: number;
  description: string;
  robots: { id: string; name: string; type: string; status: string }[];
  fixtures: { id: string; name: string; status: string }[];
  programs: { id: string; name: string; isDefault?: boolean }[];
}

interface ShopFloorVisualizerProps {
  selectedCellId: string;
  onSelectCell: (cell: VisualCellSelection) => void;
  activeStage?: string;
  isSimulating?: boolean;
}

export const ShopFloorVisualizer: React.FC<ShopFloorVisualizerProps> = ({
  selectedCellId,
  onSelectCell,
  activeStage = 'Cell A',
  isSimulating = true,
}) => {
  const [activeTool, setActiveTool] = useState<'select' | 'pan' | 'grid'>('select');
  const [viewMode, setViewMode] = useState<'2D' | '3D'>('3D');
  const [zoom, setZoom] = useState<number>(100);

  const cellAData: VisualCellSelection = {
    cellId: 'Cell A',
    name: 'Cell A — Outer Chassis (Left)',
    type: 'Welding Cell',
    status: 'Running',
    cycleMin: 52,
    cycleMax: 60,
    description: 'Outer chassis left side welding operations',
    robots: [{ id: 'R101', name: 'Welding Robot', type: 'Welding Robot', status: 'Active' }],
    fixtures: [
      { id: 'FX01', name: 'Positioning Fixture', status: 'Active' },
      { id: 'FX02', name: 'Clamp Fixture', status: 'Active' },
      { id: 'FX03', name: 'Weld Fixture', status: 'Active' }
    ],
    programs: [
      { id: 'PRG-LEFT-001', name: 'Outer_Left_Weld', isDefault: true },
      { id: 'PRG-TACK-001', name: 'Tack_Weld' },
      { id: 'PRG-POS-001', name: 'Positioning' }
    ]
  };

  const cellBData: VisualCellSelection = {
    cellId: 'Cell B',
    name: 'Cell B — Outer Chassis (Right)',
    type: 'Welding Cell',
    status: 'Running',
    cycleMin: 55,
    cycleMax: 65,
    description: 'Outer chassis right side welding operations',
    robots: [{ id: 'R201', name: 'Welding Robot', type: 'Welding Robot', status: 'Active' }],
    fixtures: [
      { id: 'FX11', name: 'Positioning Fixture', status: 'Active' },
      { id: 'FX12', name: 'Clamp Fixture', status: 'Active' },
      { id: 'FX13', name: 'Weld Fixture', status: 'Active' }
    ],
    programs: [
      { id: 'PRG-RIGHT-001', name: 'Outer_Right_Weld', isDefault: true },
      { id: 'PRG-TACK-002', name: 'Tack_Weld_Right' }
    ]
  };

  const cellCData: VisualCellSelection = {
    cellId: 'Cell C',
    name: 'Cell C — Final Assembly',
    type: 'Welding Cell',
    status: 'Running',
    cycleMin: 58,
    cycleMax: 70,
    description: 'Final structural chassis seam welding and handling pass',
    robots: [
      { id: 'R301', name: 'Welding Robot', type: 'Welding Robot', status: 'Active' },
      { id: 'R302', name: 'Handling Robot', type: 'Handling Robot', status: 'Active' }
    ],
    fixtures: [
      { id: 'FX21', name: 'Assembly Fixture', status: 'Active' },
      { id: 'FX22', name: 'Weld Fixture', status: 'Active' }
    ],
    programs: [
      { id: 'PRG-FINAL-001', name: 'Final_Seam_Weld', isDefault: true }
    ]
  };

  const isCellAActive = isSimulating && (activeStage === 'Cell A' || activeStage === 'C1');
  const isCellBActive = isSimulating && (activeStage === 'Cell B' || activeStage === 'C2');
  const isCellCActive = isSimulating && (activeStage === 'Cell C' || activeStage === 'C3');

  return (
    <div className="bg-white rounded-xl border border-slate-200/90 shadow-sm flex flex-col h-full overflow-hidden select-none">
      {/* Canvas Top Bar */}
      <div className="px-4 py-2 border-b border-slate-200/80 flex items-center justify-between bg-white z-10 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-md bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
            ⚡
          </div>
          <div>
            <div className="text-xs font-bold text-slate-800 font-hud tracking-wide">
              Factory Layout <span className="text-slate-400 font-normal">— Weld Shop Line</span>
            </div>
            <div className="text-[10px] text-slate-400 font-sans">
              Two parallel cells for outer chassis parts feeding final assembly
            </div>
          </div>
        </div>

        {/* Toolbar Controls */}
        <div className="flex items-center gap-1.5">
          {/* Tool actions */}
          <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
            <button
              onClick={() => setActiveTool('select')}
              className={`p-1 rounded text-xs transition-colors ${
                activeTool === 'select' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
              title="Select tool"
            >
              <MousePointer size={13} />
            </button>
            <button
              onClick={() => setActiveTool('pan')}
              className={`p-1 rounded text-xs transition-colors ${
                activeTool === 'pan' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
              title="Pan tool"
            >
              <Hand size={13} />
            </button>
            <button
              onClick={() => setActiveTool('grid')}
              className={`p-1 rounded text-xs transition-colors ${
                activeTool === 'grid' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
              title="Toggle blueprint grid"
            >
              <Grid size={13} />
            </button>
            <button
              className="p-1 rounded text-slate-400 hover:text-rose-600 transition-colors"
              title="Delete element"
            >
              <Trash2 size={13} />
            </button>
          </div>

          {/* Zoom controls */}
          <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs text-slate-600">
            <button
              onClick={() => setZoom(prev => Math.max(50, prev - 10))}
              className="px-1.5 py-0.5 hover:text-slate-900"
              title="Zoom Out"
            >
              <ZoomOut size={13} />
            </button>
            <span className="px-1.5 font-mono text-[11px] font-semibold">{zoom}%</span>
            <button
              onClick={() => setZoom(prev => Math.min(150, prev + 10))}
              className="px-1.5 py-0.5 hover:text-slate-900"
              title="Zoom In"
            >
              <ZoomIn size={13} />
            </button>
          </div>

          {/* 2D / 3D Mode Toggle */}
          <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs">
            <button
              onClick={() => setViewMode('2D')}
              className={`px-2 py-0.5 rounded font-bold text-[10px] font-sans transition-colors ${
                viewMode === '2D' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              2D
            </button>
            <button
              onClick={() => setViewMode('3D')}
              className={`px-2 py-0.5 rounded font-bold text-[10px] font-sans transition-colors ${
                viewMode === '3D' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              3D
            </button>
          </div>
        </div>
      </div>

      {/* Main Schematic Canvas (Soft light-gray industrial grid background) */}
      <div
        className="flex-1 relative overflow-auto p-6 min-h-[580px] flex items-center justify-center"
        style={{
          backgroundColor: '#f4f7fc',
          backgroundImage: activeTool === 'grid'
            ? 'linear-gradient(rgba(180, 200, 230, 0.3) 1px, transparent 1px), linear-gradient(90deg, rgba(180, 200, 230, 0.3) 1px, transparent 1px)'
            : 'none',
          backgroundSize: '24px 24px',
        }}
      >
        <div
          className="relative flex flex-col items-center gap-10 transition-transform duration-200 select-none max-w-[1100px] w-full"
          style={{ transform: `scale(${zoom / 100})`, transformOrigin: 'top center' }}
        >
          {/* ── TOP SECTION: CELL A (Left) + BUFFERS + CELL B (Right) ── */}
          <div className="w-full flex items-start justify-between gap-4 relative">

            {/* 1. LOAD A (LD-01) */}
            <div className="flex flex-col items-center pt-16">
              <span className="px-2.5 py-0.5 rounded-md text-[10px] font-bold font-mono tracking-wider bg-emerald-600 text-white shadow-sm mb-1">
                Load A
              </span>
              <span className="text-[9px] font-mono text-slate-500 mb-1">LD-01</span>
              {/* Roller table */}
              <div className="w-20 h-16 bg-slate-200 rounded border-2 border-slate-300 p-1.5 flex flex-col justify-between shadow-sm">
                <div className="flex flex-col gap-1">
                  {[1, 2, 3, 4].map(i => (
                    <div key={i} className="h-1 rounded bg-slate-400" />
                  ))}
                </div>
              </div>
              {/* Conveyor to Cell A */}
              <div className="flex items-center text-emerald-500 font-bold font-mono text-sm tracking-tighter mt-1 conveyor-arrow-anim">
                &gt;&gt;&gt;
              </div>
            </div>

            {/* 2. CELL A — OUTER CHASSIS (LEFT) [BOXED IN YELLOW SAFETY FENCE] */}
            <div
              onClick={() => onSelectCell(cellAData)}
              className={`relative cursor-pointer transition-all ${
                selectedCellId === 'Cell A' ? 'scale-[1.02]' : ''
              }`}
            >
              {/* Floating Header Pill */}
              <div className="flex items-center justify-between px-3 py-1 bg-white rounded-full border border-slate-300 shadow-md mb-2">
                <span className="text-[11px] font-bold text-slate-800 font-sans">
                  Cell A — Outer Chassis (Left)
                </span>
                <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.2 rounded-full border border-emerald-200 ml-2">
                  <span className={`w-1.5 h-1.5 rounded-full ${isCellAActive ? 'bg-emerald-500 animate-pulse' : 'bg-emerald-500'}`} />
                  Running
                </span>
              </div>

              {/* Yellow Safety Fence Box Container */}
              <div
                className={`relative rounded-xl p-3 bg-white border-4 transition-all shadow-md ${
                  selectedCellId === 'Cell A'
                    ? 'border-amber-400 shadow-[0_0_24px_rgba(245,158,11,0.3)] ring-2 ring-blue-500'
                    : 'border-amber-400 hover:border-amber-500'
                }`}
                style={{ width: '270px', height: '220px' }}
              >
                {/* Yellow Safety Fencing Grid Pattern */}
                <div
                  className="absolute inset-0 rounded-lg pointer-events-none opacity-20"
                  style={{
                    backgroundImage: 'repeating-linear-gradient(45deg, #f59e0b 0, #f59e0b 1px, transparent 0, transparent 8px)'
                  }}
                />

                {/* 3-Tier Signal Light Tower on Fence Post */}
                <div className="absolute -top-3 -right-2 bg-slate-800 p-1 rounded-md border border-slate-700 shadow flex flex-col gap-0.5 z-10">
                  <span className={`w-2 h-2 rounded-full ${isCellAActive ? 'bg-emerald-400 animate-ping' : 'bg-emerald-600'}`} />
                  <span className="w-2 h-2 rounded-full bg-amber-400/30" />
                  <span className="w-2 h-2 rounded-full bg-rose-400/30" />
                </div>

                {/* Cell Interior: Robot + Fixture + Controller */}
                <div className="h-full bg-slate-50 rounded-lg p-2.5 flex flex-col justify-between relative overflow-hidden">
                  {/* Top row: Industrial Robot Arm */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {/* Yellow articulated robot arm graphic */}
                      <div className="relative">
                        <svg className="w-14 h-14 text-amber-500" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <rect x="24" y="52" width="16" height="8" rx="2" fill="#d97706" />
                          <circle cx="32" cy="46" r="6" fill="#f59e0b" />
                          <line x1="32" y1="40" x2="20" y2="22" strokeWidth="3.5" />
                          <circle cx="20" cy="22" r="4" fill="#fbbf24" />
                          <line x1="20" y1="22" x2="44" y2="16" strokeWidth="3" />
                          <circle cx="44" cy="16" r="3.5" fill="#f59e0b" />
                          <line x1="44" y1="16" x2="48" y2="30" strokeWidth="2" stroke="#0ea5e9" />
                        </svg>
                        {isCellAActive && (
                          <div className="absolute top-6 right-0 arc-spark text-cyan-400">
                            <Zap size={16} fill="currentColor" />
                          </div>
                        )}
                      </div>

                      <div className="text-[10px] font-mono text-slate-700">
                        <div className="font-bold text-slate-900">R101</div>
                        <div className="text-[9px] text-slate-500">Welding Robot</div>
                      </div>
                    </div>

                    {/* Controller cabinet */}
                    <div className="w-8 h-12 bg-white rounded border border-slate-300 p-1 flex flex-col justify-between text-[7px] font-mono text-slate-500 shadow-sm">
                      <div className="w-1.5 h-1 bg-blue-500 rounded-sm" />
                      <div className="text-center font-bold">CTRL</div>
                      <div className="h-0.5 bg-slate-300 rounded" />
                    </div>
                  </div>

                  {/* Bottom: Fixture bench */}
                  <div className="bg-white rounded border border-slate-200 p-1.5 flex items-center justify-around shadow-sm text-center">
                    <div className="text-[9px] font-mono font-bold text-slate-700">FX01</div>
                    <div className="w-px h-4 bg-slate-200" />
                    <div className="text-[9px] font-mono font-bold text-slate-700">FX02</div>
                    <div className="w-px h-4 bg-slate-200" />
                    <div className="text-[9px] font-mono font-bold text-slate-700">FX03</div>
                  </div>
                </div>
              </div>

              {/* Floating Equipment Metadata Box Attached Below Cell A */}
              <div className="mt-2 bg-white rounded-lg border border-slate-200 p-2 shadow-sm text-[10px] space-y-1">
                <div className="font-bold text-slate-700 flex items-center gap-1">
                  <span>Robots (1)</span>
                </div>
                <div className="flex items-center gap-1.5 text-slate-600 pl-1 font-mono text-[9px]">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  <span className="font-bold">R101</span> Welding Robot
                </div>
                <div className="font-bold text-slate-700 pt-1 border-t border-slate-100 flex items-center gap-1">
                  <span>Fixtures (3)</span>
                </div>
                <div className="space-y-0.5 pl-1 font-mono text-[9px] text-slate-600">
                  <div><span className="font-bold">FX01</span> Positioning Fixture</div>
                  <div><span className="font-bold">FX02</span> Clamp Fixture</div>
                  <div><span className="font-bold">FX03</span> Weld Fixture</div>
                </div>
              </div>
            </div>

            {/* 3. CENTRAL BUFFERS (Buffer A & Buffer B) */}
            <div className="flex flex-col items-center gap-6 pt-10">
              {/* Buffer A */}
              <div className="flex items-center gap-2">
                <div className="flex items-center text-emerald-500 font-bold font-mono text-sm tracking-tighter conveyor-arrow-anim">
                  &gt;&gt;
                </div>
                <div className="w-24 bg-sky-50 rounded-lg border-2 border-sky-400 p-2 text-center shadow-sm">
                  <div className="text-[10px] font-bold text-blue-700 font-sans">Buffer A</div>
                  <div className="text-sm font-bold font-mono text-blue-900 mt-0.5">3 / 5</div>
                  <div className="text-[8px] font-sans text-slate-500">Parts Buffered</div>
                </div>
              </div>

              {/* Buffer B */}
              <div className="flex items-center gap-2">
                <div className="w-24 bg-sky-50 rounded-lg border-2 border-sky-400 p-2 text-center shadow-sm">
                  <div className="text-[10px] font-bold text-blue-700 font-sans">Buffer B</div>
                  <div className="text-sm font-bold font-mono text-blue-900 mt-0.5">2 / 5</div>
                  <div className="text-[8px] font-sans text-slate-500">Parts Buffered</div>
                </div>
                <div className="flex items-center text-emerald-500 font-bold font-mono text-sm tracking-tighter conveyor-arrow-anim transform rotate-180">
                  &gt;&gt;
                </div>
              </div>
            </div>

            {/* 4. CELL B — OUTER CHASSIS (RIGHT) [BOXED IN YELLOW SAFETY FENCE] */}
            <div
              onClick={() => onSelectCell(cellBData)}
              className={`relative cursor-pointer transition-all ${
                selectedCellId === 'Cell B' ? 'scale-[1.02]' : ''
              }`}
            >
              {/* Floating Header Pill */}
              <div className="flex items-center justify-between px-3 py-1 bg-white rounded-full border border-slate-300 shadow-md mb-2">
                <span className="text-[11px] font-bold text-slate-800 font-sans">
                  Cell B — Outer Chassis (Right)
                </span>
                <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.2 rounded-full border border-emerald-200 ml-2">
                  <span className={`w-1.5 h-1.5 rounded-full ${isCellBActive ? 'bg-emerald-500 animate-pulse' : 'bg-emerald-500'}`} />
                  Running
                </span>
              </div>

              {/* Yellow Safety Fence Box Container */}
              <div
                className={`relative rounded-xl p-3 bg-white border-4 transition-all shadow-md ${
                  selectedCellId === 'Cell B'
                    ? 'border-amber-400 shadow-[0_0_24px_rgba(245,158,11,0.3)] ring-2 ring-blue-500'
                    : 'border-amber-400 hover:border-amber-500'
                }`}
                style={{ width: '270px', height: '220px' }}
              >
                <div
                  className="absolute inset-0 rounded-lg pointer-events-none opacity-20"
                  style={{
                    backgroundImage: 'repeating-linear-gradient(45deg, #f59e0b 0, #f59e0b 1px, transparent 0, transparent 8px)'
                  }}
                />

                <div className="absolute -top-3 -right-2 bg-slate-800 p-1 rounded-md border border-slate-700 shadow flex flex-col gap-0.5 z-10">
                  <span className={`w-2 h-2 rounded-full ${isCellBActive ? 'bg-emerald-400 animate-ping' : 'bg-emerald-600'}`} />
                  <span className="w-2 h-2 rounded-full bg-amber-400/30" />
                  <span className="w-2 h-2 rounded-full bg-rose-400/30" />
                </div>

                <div className="h-full bg-slate-50 rounded-lg p-2.5 flex flex-col justify-between relative overflow-hidden">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="relative">
                        <svg className="w-14 h-14 text-amber-500 transform -scale-x-100" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <rect x="24" y="52" width="16" height="8" rx="2" fill="#d97706" />
                          <circle cx="32" cy="46" r="6" fill="#f59e0b" />
                          <line x1="32" y1="40" x2="20" y2="22" strokeWidth="3.5" />
                          <circle cx="20" cy="22" r="4" fill="#fbbf24" />
                          <line x1="20" y1="22" x2="44" y2="16" strokeWidth="3" />
                          <circle cx="44" cy="16" r="3.5" fill="#f59e0b" />
                          <line x1="44" y1="16" x2="48" y2="30" strokeWidth="2" stroke="#0ea5e9" />
                        </svg>
                        {isCellBActive && (
                          <div className="absolute top-6 left-0 arc-spark text-cyan-400">
                            <Zap size={16} fill="currentColor" />
                          </div>
                        )}
                      </div>

                      <div className="text-[10px] font-mono text-slate-700">
                        <div className="font-bold text-slate-900">R201</div>
                        <div className="text-[9px] text-slate-500">Welding Robot</div>
                      </div>
                    </div>

                    <div className="w-8 h-12 bg-white rounded border border-slate-300 p-1 flex flex-col justify-between text-[7px] font-mono text-slate-500 shadow-sm">
                      <div className="w-1.5 h-1 bg-blue-500 rounded-sm" />
                      <div className="text-center font-bold">CTRL</div>
                      <div className="h-0.5 bg-slate-300 rounded" />
                    </div>
                  </div>

                  <div className="bg-white rounded border border-slate-200 p-1.5 flex items-center justify-around shadow-sm text-center">
                    <div className="text-[9px] font-mono font-bold text-slate-700">FX11</div>
                    <div className="w-px h-4 bg-slate-200" />
                    <div className="text-[9px] font-mono font-bold text-slate-700">FX12</div>
                    <div className="w-px h-4 bg-slate-200" />
                    <div className="text-[9px] font-mono font-bold text-slate-700">FX13</div>
                  </div>
                </div>
              </div>

              {/* Floating Equipment Metadata Box Attached Below Cell B */}
              <div className="mt-2 bg-white rounded-lg border border-slate-200 p-2 shadow-sm text-[10px] space-y-1">
                <div className="font-bold text-slate-700 flex items-center gap-1">
                  <span>Robots (1)</span>
                </div>
                <div className="flex items-center gap-1.5 text-slate-600 pl-1 font-mono text-[9px]">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  <span className="font-bold">R201</span> Welding Robot
                </div>
                <div className="font-bold text-slate-700 pt-1 border-t border-slate-100 flex items-center gap-1">
                  <span>Fixtures (3)</span>
                </div>
                <div className="space-y-0.5 pl-1 font-mono text-[9px] text-slate-600">
                  <div><span className="font-bold">FX11</span> Positioning Fixture</div>
                  <div><span className="font-bold">FX12</span> Clamp Fixture</div>
                  <div><span className="font-bold">FX13</span> Weld Fixture</div>
                </div>
              </div>
            </div>

            {/* 5. LOAD B (LD-02) */}
            <div className="flex flex-col items-center pt-16">
              <span className="px-2.5 py-0.5 rounded-md text-[10px] font-bold font-mono tracking-wider bg-emerald-600 text-white shadow-sm mb-1">
                Load B
              </span>
              <span className="text-[9px] font-mono text-slate-500 mb-1">LD-02</span>
              <div className="w-20 h-16 bg-slate-200 rounded border-2 border-slate-300 p-1.5 flex flex-col justify-between shadow-sm">
                <div className="flex flex-col gap-1">
                  {[1, 2, 3, 4].map(i => (
                    <div key={i} className="h-1 rounded bg-slate-400" />
                  ))}
                </div>
              </div>
              <div className="flex items-center text-emerald-500 font-bold font-mono text-sm tracking-tighter mt-1 conveyor-arrow-anim transform rotate-180">
                &gt;&gt;&gt;
              </div>
            </div>
          </div>

          {/* ── CENTRAL MERGE ARROWS FROM BUFFERS TO CELL C ── */}
          <div className="flex items-center justify-center w-full my-[-10px] z-10">
            <div className="flex items-center gap-12 font-bold font-mono text-blue-600 text-base">
              <span className="flex items-center gap-1 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200 shadow-sm text-xs">
                ↓ Merge Flow
              </span>
              <span className="flex items-center gap-1 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200 shadow-sm text-xs">
                ↓ Merge Flow
              </span>
            </div>
          </div>

          {/* ── MIDDLE / BOTTOM SECTION: CELL C (Final Assembly) [BOXED IN YELLOW SAFETY FENCE] ── */}
          <div className="flex flex-col items-center relative">
            <div
              onClick={() => onSelectCell(cellCData)}
              className={`relative cursor-pointer transition-all ${
                selectedCellId === 'Cell C' ? 'scale-[1.02]' : ''
              }`}
            >
              {/* Floating Header Pill */}
              <div className="flex items-center justify-between px-3 py-1 bg-white rounded-full border border-slate-300 shadow-md mb-2 mx-auto w-fit">
                <span className="text-[11px] font-bold text-slate-800 font-sans">
                  Cell C — Final Assembly
                </span>
                <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.2 rounded-full border border-emerald-200 ml-2">
                  <span className={`w-1.5 h-1.5 rounded-full ${isCellCActive ? 'bg-emerald-500 animate-pulse' : 'bg-emerald-500'}`} />
                  Running
                </span>
              </div>

              {/* Large Yellow Safety Fence Box Container for Cell C */}
              <div
                className={`relative rounded-xl p-3 bg-white border-4 transition-all shadow-md ${
                  selectedCellId === 'Cell C'
                    ? 'border-amber-400 shadow-[0_0_24px_rgba(245,158,11,0.3)] ring-2 ring-blue-500'
                    : 'border-amber-400 hover:border-amber-500'
                }`}
                style={{ width: '380px', height: '220px' }}
              >
                <div
                  className="absolute inset-0 rounded-lg pointer-events-none opacity-20"
                  style={{
                    backgroundImage: 'repeating-linear-gradient(45deg, #f59e0b 0, #f59e0b 1px, transparent 0, transparent 8px)'
                  }}
                />

                <div className="absolute -top-3 -right-2 bg-slate-800 p-1 rounded-md border border-slate-700 shadow flex flex-col gap-0.5 z-10">
                  <span className={`w-2 h-2 rounded-full ${isCellCActive ? 'bg-emerald-400 animate-ping' : 'bg-emerald-600'}`} />
                  <span className="w-2 h-2 rounded-full bg-amber-400/30" />
                  <span className="w-2 h-2 rounded-full bg-rose-400/30" />
                </div>

                {/* Interior: Dual Robots (R301 Welding + R302 Handling) facing central fixture */}
                <div className="h-full bg-slate-50 rounded-lg p-2.5 flex flex-col justify-between relative overflow-hidden">
                  <div className="flex items-center justify-between">
                    {/* Left Robot R301 */}
                    <div className="flex items-center gap-1">
                      <div className="relative">
                        <svg className="w-12 h-12 text-amber-500" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <rect x="24" y="52" width="16" height="8" rx="2" fill="#d97706" />
                          <circle cx="32" cy="46" r="6" fill="#f59e0b" />
                          <line x1="32" y1="40" x2="20" y2="22" strokeWidth="3.5" />
                          <circle cx="20" cy="22" r="4" fill="#fbbf24" />
                          <line x1="20" y1="22" x2="44" y2="16" strokeWidth="3" />
                        </svg>
                        {isCellCActive && (
                          <div className="absolute top-4 right-0 arc-spark text-cyan-400">
                            <Zap size={14} fill="currentColor" />
                          </div>
                        )}
                      </div>
                      <div className="text-[9px] font-mono">
                        <div className="font-bold text-slate-900">R301</div>
                        <div className="text-[7px] text-slate-500">Welding</div>
                      </div>
                    </div>

                    {/* Central Welding Platform */}
                    <div className="bg-white rounded border border-slate-200 px-3 py-1 text-center shadow-sm">
                      <div className="text-[8px] font-mono text-slate-400">FINAL JIG</div>
                      <div className="text-[10px] font-mono font-bold text-blue-700">FX21 • FX22</div>
                    </div>

                    {/* Right Robot R302 */}
                    <div className="flex items-center gap-1">
                      <div className="text-[9px] font-mono text-right">
                        <div className="font-bold text-slate-900">R302</div>
                        <div className="text-[7px] text-slate-500">Handling</div>
                      </div>
                      <svg className="w-12 h-12 text-amber-500 transform -scale-x-100" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <rect x="24" y="52" width="16" height="8" rx="2" fill="#d97706" />
                        <circle cx="32" cy="46" r="6" fill="#f59e0b" />
                        <line x1="32" y1="40" x2="20" y2="22" strokeWidth="3.5" />
                        <circle cx="20" cy="22" r="4" fill="#fbbf24" />
                        <line x1="20" y1="22" x2="44" y2="16" strokeWidth="3" />
                      </svg>
                    </div>
                  </div>

                  {/* Dual Controllers */}
                  <div className="flex justify-between items-center pt-1 border-t border-slate-200">
                    <span className="text-[8px] font-mono text-slate-500">CTRL A: SN-98421</span>
                    <span className="text-[8px] font-mono text-slate-500">CTRL B: SN-98422</span>
                  </div>
                </div>
              </div>

              {/* Floating Equipment Metadata Box Attached Below Cell C */}
              <div className="mt-2 bg-white rounded-lg border border-slate-200 p-2 shadow-sm text-[10px] grid grid-cols-2 gap-2">
                <div>
                  <div className="font-bold text-slate-700">Robots (2)</div>
                  <div className="space-y-0.5 pl-1 font-mono text-[9px] text-slate-600 mt-0.5">
                    <div><span className="font-bold">R301</span> Welding Robot</div>
                    <div><span className="font-bold">R302</span> Handling Robot</div>
                  </div>
                </div>
                <div className="border-l border-slate-100 pl-2">
                  <div className="font-bold text-slate-700">Fixtures (2)</div>
                  <div className="space-y-0.5 pl-1 font-mono text-[9px] text-slate-600 mt-0.5">
                    <div><span className="font-bold">FX21</span> Assembly Fixture</div>
                    <div><span className="font-bold">FX22</span> Weld Fixture</div>
                  </div>
                </div>
              </div>
            </div>

            {/* ── OUT-FEED: QUALITY CHECK & UNLOAD STATIONS ── */}
            <div className="flex items-center gap-4 mt-6">
              {/* Quality Check Station */}
              <div className="flex items-center gap-3">
                <div className="px-3 py-1.5 rounded-xl bg-purple-50 border-2 border-purple-400 shadow-sm flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-purple-600 text-white flex items-center justify-center">
                    <Eye size={13} />
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-purple-900 font-sans">Quality Check</div>
                    <div className="text-[8px] text-purple-600 font-mono">Auto Inspection</div>
                  </div>
                </div>

                <div className="flex items-center text-blue-500 font-bold font-mono text-sm tracking-tighter conveyor-arrow-anim">
                  &gt;&gt;&gt;
                </div>
              </div>

              {/* Unload Station (UL-01) */}
              <div className="px-3 py-1.5 rounded-xl bg-emerald-50 border-2 border-emerald-400 shadow-sm flex items-center gap-2">
                <div className="w-6 h-6 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-xs">
                  ✓
                </div>
                <div>
                  <div className="text-[10px] font-bold text-emerald-900 font-sans">Unload</div>
                  <div className="text-[8px] text-emerald-600 font-mono">UL-01 Pallet</div>
                </div>
              </div>
            </div>
          </div>

          {/* ── FLOW LEGEND (Bottom Left Overlay) ── */}
          <div className="absolute bottom-2 left-2 bg-white/95 backdrop-blur-sm rounded-lg border border-slate-200 p-2.5 shadow-sm text-[10px] space-y-1.5">
            <div className="font-bold text-slate-700 pb-1 border-b border-slate-100 uppercase tracking-wider text-[9px]">
              Flow Legend
            </div>
            <div className="flex items-center gap-2 text-slate-600">
              <span className="w-4 h-1.5 rounded bg-emerald-500" />
              <span>Conveyor Flow</span>
            </div>
            <div className="flex items-center gap-2 text-slate-600">
              <span className="w-4 h-1.5 rounded bg-blue-500" />
              <span>Merge Flow</span>
            </div>
            <div className="flex items-center gap-2 text-slate-600">
              <span className="w-3.5 h-3.5 rounded border border-slate-400 bg-white" />
              <span>Station</span>
            </div>
            <div className="flex items-center gap-2 text-slate-600">
              <span className="w-3.5 h-3.5 rounded bg-sky-100 border border-sky-400" />
              <span>Buffer</span>
            </div>
            <div className="flex items-center gap-2 text-slate-600">
              <span className="w-4 h-0.5 border-b border-dashed border-slate-400" />
              <span>Optional Route</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
