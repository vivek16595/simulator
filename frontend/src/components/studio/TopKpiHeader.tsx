import React, { useState, useEffect } from 'react';
import { Box, BarChart3, Gauge, Layers, AlertTriangle, TrendingUp } from 'lucide-react';

interface TopKpiHeaderProps {
  totalParts?: number;
  oee?: number;
  throughput?: number;
  queueLoadCurrent?: number;
  queueLoadTotal?: number;
  activeFaults?: number;
  isSimulating?: boolean;
}

export const TopKpiHeader: React.FC<TopKpiHeaderProps> = ({
  totalParts = 1248,
  oee = 92.3,
  throughput = 120,
  queueLoadCurrent = 5,
  queueLoadTotal = 10,
  activeFaults = 0,
  isSimulating = true,
}) => {
  const [currentDateTime, setCurrentDateTime] = useState('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const dayName = days[now.getDay()];
      const day = now.getDate();
      const month = months[now.getMonth()];
      const year = now.getFullYear();
      const timeStr = now.toTimeString().split(' ')[0];
      setCurrentDateTime(`${dayName}, ${day} ${month} ${year} ${timeStr}`);
    };

    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 select-none">
      {/* 1. Total Production */}
      <div className="bg-white rounded-xl p-3.5 border border-slate-200/90 shadow-sm flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 shrink-0">
          <Box size={20} strokeWidth={2.2} />
        </div>
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider font-sans truncate">
            Total Production
          </div>
          <div className="text-xl font-bold text-slate-900 font-sans tracking-tight leading-none mt-1">
            {totalParts.toLocaleString()}
          </div>
          <div className="text-[10px] text-slate-400 font-sans mt-0.5">Parts</div>
        </div>
      </div>

      {/* 2. OEE */}
      <div className="bg-white rounded-xl p-3.5 border border-slate-200/90 shadow-sm flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shrink-0">
          <BarChart3 size={20} strokeWidth={2.2} />
        </div>
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider font-sans truncate">
            OEE
          </div>
          <div className="text-xl font-bold text-slate-900 font-sans tracking-tight leading-none mt-1">
            {oee.toFixed(1)}%
          </div>
          <div className="text-[10px] text-emerald-600 font-semibold font-sans mt-0.5 flex items-center gap-0.5">
            <TrendingUp size={11} /> +2.1%
          </div>
        </div>
      </div>

      {/* 3. Throughput */}
      <div className="bg-white rounded-xl p-3.5 border border-slate-200/90 shadow-sm flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600 shrink-0">
          <Gauge size={20} strokeWidth={2.2} />
        </div>
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider font-sans truncate">
            Throughput
          </div>
          <div className="text-xl font-bold text-slate-900 font-sans tracking-tight leading-none mt-1">
            {throughput}
          </div>
          <div className="text-[10px] text-slate-400 font-sans mt-0.5">Parts / Hour</div>
        </div>
      </div>

      {/* 4. Queue Load */}
      <div className="bg-white rounded-xl p-3.5 border border-slate-200/90 shadow-sm flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
          <Layers size={20} strokeWidth={2.2} />
        </div>
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider font-sans truncate">
            Queue Load
          </div>
          <div className="text-xl font-bold text-slate-900 font-sans tracking-tight leading-none mt-1">
            {queueLoadCurrent} / {queueLoadTotal}
          </div>
          <div className="text-[10px] text-slate-400 font-sans mt-0.5">Total Parts</div>
        </div>
      </div>

      {/* 5. Active Faults */}
      <div className="bg-white rounded-xl p-3.5 border border-slate-200/90 shadow-sm flex items-center gap-3">
        <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border ${
          activeFaults > 0 ? 'bg-rose-50 border-rose-200 text-rose-600' : 'bg-slate-50 border-slate-200 text-slate-500'
        }`}>
          <AlertTriangle size={20} strokeWidth={2.2} />
        </div>
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider font-sans truncate">
            Active Faults
          </div>
          <div className="text-xl font-bold text-slate-900 font-sans tracking-tight leading-none mt-1">
            {activeFaults}
          </div>
          <div className="text-[10px] text-emerald-600 font-semibold font-sans mt-0.5 truncate">
            {activeFaults === 0 ? 'All Systems OK' : `${activeFaults} Interlocks`}
          </div>
        </div>
      </div>

      {/* 6. Date & Time Status */}
      <div className="bg-white rounded-xl p-3.5 border border-slate-200/90 shadow-sm flex flex-col justify-center">
        <div className="text-xs font-semibold text-slate-800 font-mono tracking-tight truncate">
          {currentDateTime || 'Mon, 4 Nov 2026 14:32:18'}
        </div>
        <div className="flex items-center gap-1.5 mt-1.5">
          <span className={`w-2 h-2 rounded-full ${isSimulating ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
          <span className="text-[11px] font-medium text-emerald-700 font-sans">
            {isSimulating ? 'Simulation Active' : 'Simulation Paused'}
          </span>
        </div>
      </div>
    </div>
  );
};
