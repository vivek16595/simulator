import React, { useEffect, useRef, useState } from 'react';
import { Cell } from '../types';
import { Zap, Gauge, Flame, Wind, Layers, Cpu } from 'lucide-react';

interface WeldVisualizerProps {
  cell: Cell | null;
  cells?: Cell[];
  onSelectCell?: (cellId: string) => void;
}

export const WeldVisualizer: React.FC<WeldVisualizerProps> = ({ cell, cells, onSelectCell }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cellRef = useRef<Cell | null>(cell);

  // Keep cellRef current on every render
  useEffect(() => {
    cellRef.current = cell;
  }, [cell]);

  const [selectedFixtureId, setSelectedFixtureId] = useState<string | null>(null);

  // Reset selected fixture when cell changes
  useEffect(() => {
    setSelectedFixtureId(null);
  }, [cell?.id]);

  const isWelding = cell?.robots.some(r => r.arcOn) || cell?.status === 'Running';
  const primaryRobot = cell?.robots.find(r => r.arcOn) || cell?.robots[0];
  const primaryFixture = (selectedFixtureId && cell?.fixtures.find(f => f.id === selectedFixtureId))
    || cell?.fixtures.find(f => f.status === 'Running' || (f.progressPct > 0 && f.progressPct < 100))
    || cell?.fixtures[0];
  const progressPct = primaryFixture?.progressPct || 0;
  const isDone = cell?.status === 'Done' || cell?.status === 'Completed' || progressPct === 100;

  const telemetry = primaryRobot?.liveTelemetry || {
    current: isWelding ? 208.4 : 0,
    voltage: isWelding ? 24.2 : 0,
    wireFeed: isWelding ? 8.6 : 0,
    gasFlow: isWelding ? 15.1 : 0
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let sparkTick = 0;
    let smoothProgress = progressPct;

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const currentCell = cellRef.current;
      const curPrimaryFixture = (selectedFixtureId && currentCell?.fixtures.find(f => f.id === selectedFixtureId))
        || currentCell?.fixtures.find(f => f.status === 'Running' || (f.progressPct > 0 && f.progressPct < 100))
        || currentCell?.fixtures[0];
      const targetPct = curPrimaryFixture?.progressPct || 0;
      const curIsWelding = currentCell?.robots.some(r => r.arcOn) || currentCell?.status === 'Running';
      const curIsDone = currentCell?.status === 'Done' || currentCell?.status === 'Completed' || targetPct === 100;

      // Smooth progress interpolation
      smoothProgress += (targetPct - smoothProgress) * 0.15;
      if (Math.abs(targetPct - smoothProgress) < 0.05) smoothProgress = targetPct;

      const progress = smoothProgress / 100;

      // ── 1. Background Grid ──
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.07)';
      ctx.lineWidth = 1;
      for (let x = 0; x < canvas.width; x += 30) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
      }
      for (let y = 0; y < canvas.height; y += 30) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
      }

      // ── 2. Overhead Rail / Gantry ──
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;
      ctx.fillRect(40, 20, canvas.width - 80, 16);
      ctx.strokeRect(40, 20, canvas.width - 80, 16);

      // ── 3. Tooling Fixture Table ──
      const tableX = 80;
      const tableY = 210;
      const tableW = canvas.width - 160;
      const tableH = 38;

      // Table body
      ctx.fillStyle = '#0e182e';
      ctx.strokeStyle = 'rgba(0, 245, 255, 0.4)';
      ctx.lineWidth = 1.5;
      ctx.fillRect(tableX, tableY, tableW, tableH);
      ctx.strokeRect(tableX, tableY, tableW, tableH);

      // Table legs
      ctx.fillStyle = '#0a1020';
      ctx.fillRect(tableX + 20, tableY + tableH, 20, 25);
      ctx.fillRect(tableX + tableW - 40, tableY + tableH, 20, 25);
      ctx.fillRect(tableX + tableW / 2 - 10, tableY + tableH, 20, 25);

      // Pneumatic Clamping Jaws
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(tableX + 25, tableY - 14, 22, 14);
      ctx.fillRect(tableX + tableW - 47, tableY - 14, 22, 14);

      // Clamping Bolts
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(tableX + 36, tableY - 7, 3, 0, Math.PI * 2);
      ctx.arc(tableX + tableW - 36, tableY - 7, 3, 0, Math.PI * 2);
      ctx.fill();

      // ── 4. Workpiece ──
      const wpX = tableX + 55;
      const wpY = tableY - 16;
      const wpW = tableW - 110;
      const wpH = 16;

      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1;
      ctx.fillRect(wpX, wpY, wpW, wpH);
      ctx.strokeRect(wpX, wpY, wpW, wpH);

      // Joint V-Groove Seam Centerline
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(wpX, wpY + wpH / 2);
      ctx.lineTo(wpX + wpW, wpY + wpH / 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // ── 5. Deposited Weld Bead ──
      const beadLength = wpW * Math.min(1, Math.max(0, progress));
      if (beadLength > 0) {
        if (curIsDone) {
          // Completed metallic emerald bead
          ctx.fillStyle = '#00e676';
          ctx.shadowColor = '#00e676';
          ctx.shadowBlur = 12;
          ctx.fillRect(wpX, wpY + 3, beadLength, 10);
          ctx.shadowBlur = 0;
        } else {
          // Molten glowing cyan bead
          const beadGrad = ctx.createLinearGradient(wpX, wpY, wpX + beadLength, wpY);
          beadGrad.addColorStop(0, '#0284c7');
          beadGrad.addColorStop(0.85, '#00e5ff');
          beadGrad.addColorStop(1, '#ffffff');

          ctx.fillStyle = beadGrad;
          ctx.shadowColor = '#00e5ff';
          ctx.shadowBlur = 14;
          ctx.fillRect(wpX, wpY + 3, beadLength, 10);
          ctx.shadowBlur = 0;
        }

        // Bead ripple texture
        ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
        for (let bx = wpX + 8; bx < wpX + beadLength - 4; bx += 9) {
          ctx.beginPath();
          ctx.arc(bx, wpY + 8, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // ── 6. Multi-Robot Kinematics & Motion ──
      const robots = currentCell?.robots && currentCell.robots.length > 0
        ? currentCell.robots
        : [{ id: 'ROBOT-01', name: 'Panasonic TM-1400', arcOn: curIsWelding }];

      const robotCount = robots.length;

      robots.forEach((robot, rIdx) => {
        // Base mount spacing along the upper rail
        const spacing = (canvas.width - 240) / (robotCount + 1);
        const baseX = 120 + spacing * (rIdx + 1);
        const baseY = 36;

        // Calculate Torch X position:
        let torchX: number;
        if (robotCount === 1) {
          torchX = wpX + beadLength;
        } else if (robotCount === 2) {
          if (rIdx === 0) {
            // Master robot welds lead section
            torchX = wpX + beadLength * 0.6;
          } else {
            // Slave robot welds trailing section
            torchX = wpX + beadLength;
          }
        } else {
          // Distributed torches
          const segment = wpW / robotCount;
          torchX = wpX + segment * rIdx + (segment * progress);
        }

        // Clamp torch within workpiece boundaries
        torchX = Math.max(wpX, Math.min(wpX + wpW, torchX));
        const torchY = wpY;

        // Dual-Link Articulated Arm (IK-style kinematics)
        const L1 = 80;
        const L2 = 85;
        const dx = torchX - baseX;
        const dy = (torchY - 20) - baseY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const clampedDist = Math.min(dist, L1 + L2 - 5);

        // Angle calculation
        const baseAngle = Math.atan2(dy, dx);
        const cosElbow = (L1 * L1 + clampedDist * clampedDist - L2 * L2) / (2 * L1 * clampedDist);
        const elbowAngle = Math.acos(Math.max(-1, Math.min(1, cosElbow)));

        // Elbow Joint position (bend direction depends on robot position)
        const bendSign = rIdx % 2 === 0 ? 1 : -1;
        const elbowX = baseX + L1 * Math.cos(baseAngle + bendSign * elbowAngle);
        const elbowY = baseY + L1 * Math.sin(baseAngle + bendSign * elbowAngle);

        // Draw Base Mount
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = 'rgba(0, 245, 255, 0.5)';
        ctx.lineWidth = 1.5;
        ctx.fillRect(baseX - 14, baseY - 16, 28, 16);
        ctx.strokeRect(baseX - 14, baseY - 16, 28, 16);

        // Base Status LED
        ctx.fillStyle = curIsWelding ? '#00e5ff' : curIsDone ? '#00e676' : '#64748b';
        ctx.beginPath();
        ctx.arc(baseX, baseY - 8, 3, 0, Math.PI * 2);
        ctx.fill();

        // Arm Segment 1 (Base -> Elbow)
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(baseX, baseY);
        ctx.lineTo(elbowX, elbowY);
        ctx.stroke();

        // Inner highlighted strut
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(baseX, baseY);
        ctx.lineTo(elbowX, elbowY);
        ctx.stroke();

        // Elbow Joint Servo
        ctx.fillStyle = '#0ea5e9';
        ctx.beginPath();
        ctx.arc(elbowX, elbowY, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Arm Segment 2 (Elbow -> Wrist)
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(elbowX, elbowY);
        ctx.lineTo(torchX, torchY - 20);
        ctx.stroke();

        // Wrist Joint
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(torchX, torchY - 20, 5, 0, Math.PI * 2);
        ctx.fill();

        // Gas-Cooled Welding Torch Head
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(torchX - 3.5, torchY - 20, 7, 20);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(torchX - 2.5, torchY - 4, 5, 4); // Copper nozzle

        // Robot Label
        ctx.fillStyle = '#94a3b8';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(robot.name.split(' ')[0] || `R${rIdx + 1}`, baseX, baseY - 20);

        // ── 7. Electric Plasma Arc & Particle Sparks ──
        if (curIsWelding && (robot.arcOn !== false)) {
          sparkTick++;

          // Intense White-Hot Arc Core
          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = '#00e5ff';
          ctx.shadowBlur = 24;
          ctx.beginPath();
          ctx.arc(torchX, torchY, 5 + Math.random() * 3, 0, Math.PI * 2);
          ctx.fill();

          // Outer Cyan Plasma Corona
          ctx.fillStyle = 'rgba(0, 229, 255, 0.45)';
          ctx.beginPath();
          ctx.arc(torchX, torchY, 16 + Math.random() * 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;

          // Golden Molten Sparks (14 particles per torch)
          ctx.fillStyle = '#fef08a';
          for (let p = 0; p < 14; p++) {
            const angle = Math.random() * Math.PI - Math.PI; // upward / sideways spray
            const dist = 6 + Math.random() * 32;
            const px = torchX + Math.cos(angle) * dist;
            const py = torchY + Math.sin(angle) * dist;
            ctx.beginPath();
            ctx.arc(px, py, 1.2 + Math.random(), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      });

      animId = requestAnimationFrame(render);
    };

    render();
    return () => cancelAnimationFrame(animId);
  }, [cell?.id, isWelding, progressPct, isDone]);

  return (
    <div className="bg-white rounded-xl border border-slate-200/90 shadow-sm p-4 relative overflow-hidden select-none">
      {/* Visualizer Top Bar with Cell Switcher Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 font-bold shrink-0">
            <Zap className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span>Cell Motion & Telemetry Visualizer</span>
              {cell && (
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  {cell.id} • {cell.name}
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 font-sans">
              Real-time multi-robot kinematics simulation & Arc telemetry
            </div>
          </div>
        </div>

        {/* Cell Selector Pills */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold mr-1">Switch:</span>
          {cells?.map(c => {
            const isThisCellSelected = c.id === cell?.id;
            const isThisCellRunning = c.status === 'Running' || c.robots.some(r => r.arcOn);
            const isThisCellDone = c.status === 'Done' || c.status === 'Completed' || (c.fixtures[0]?.progressPct === 100);

            return (
              <button
                key={c.id}
                onClick={() => onSelectCell?.(c.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                  isThisCellSelected
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 bg-slate-50 border border-slate-200/80 hover:bg-slate-100'
                }`}
                title={`Focus motion on ${c.name} (${c.id})`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${
                  isThisCellRunning
                    ? 'bg-emerald-400 animate-ping'
                    : isThisCellDone
                      ? 'bg-blue-400'
                      : 'bg-slate-400'
                }`} />
                {c.id}
                {isThisCellRunning && (
                  <span className="text-[9px] text-emerald-300 font-bold bg-emerald-950/40 px-1 rounded animate-pulse">
                    WELDING
                  </span>
                )}
                {isThisCellDone && (
                  <span className="text-[9px] text-blue-200 font-bold">
                    DONE
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Status Bar */}
      <div className="flex items-center justify-between text-xs text-slate-600 mb-2 px-1 flex-wrap gap-2">
        <div className="flex items-center gap-3 flex-wrap">
          <span>
            Workpiece: <strong className="text-slate-900 font-mono">{primaryFixture?.currentJobWorkSN || (isDone ? 'COMPLETED-OK' : 'STANDBY')}</strong>
          </span>
          <span className="text-slate-300">•</span>
          <span>
            Robots: <strong className="text-slate-900 font-semibold">{cell?.robots.length || 1} Controller{cell?.robots && cell.robots.length > 1 ? 's' : ''}</strong>
          </span>
          {/* Multiple fixtures selector: 1 workpiece per actual fixture */}
          {cell?.fixtures && cell.fixtures.length > 1 && (
            <>
              <span className="text-slate-300">•</span>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">Fixture:</span>
                {cell.fixtures.map((f, fIdx) => (
                  <button
                    key={f.id}
                    onClick={() => setSelectedFixtureId(f.id)}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono transition-all ${
                      (selectedFixtureId || primaryFixture?.id) === f.id
                        ? 'bg-blue-50 text-blue-700 border border-blue-200 font-bold'
                        : 'text-slate-600 hover:text-slate-900 bg-slate-50 border border-slate-200'
                    }`}
                  >
                    {f.name.split(' ')[0] || `F${fIdx + 1}`} ({f.progressPct}%)
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
            isWelding 
              ? 'bg-amber-50 text-amber-700 border-amber-200 animate-pulse' 
              : isDone 
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                : 'bg-slate-100 text-slate-600 border-slate-200'
          }`}>
            {isWelding ? '⚡ Arc On (Active Weld)' : isDone ? '✓ Welding Completed (Done)' : '• Arc Off (Standby)'}
          </span>
        </div>
      </div>

      {/* 2D Kinematics Motion Canvas */}
      <div className="relative bg-slate-950 rounded-xl border border-slate-800 flex justify-center items-center overflow-hidden shadow-inner">
        <canvas ref={canvasRef} width={760} height={280} className="w-full h-auto max-h-[300px]" />
      </div>

      {/* Real-Time Industrial Telemetry Gauges */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
        <div className="bg-slate-50 border border-slate-200/90 rounded-xl p-3 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs mb-1">
            <span className="flex items-center gap-1.5 font-medium"><Zap className="w-3.5 h-3.5 text-blue-600" /> Arc Current</span>
            <span className="font-mono text-[10px] text-slate-400">Amp</span>
          </div>
          <div className="text-xl font-bold font-mono text-slate-900 tracking-tight">
            {telemetry.current.toFixed(1)} <span className="text-xs font-normal text-blue-600 font-sans">A</span>
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200/90 rounded-xl p-3 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs mb-1">
            <span className="flex items-center gap-1.5 font-medium"><Gauge className="w-3.5 h-3.5 text-indigo-600" /> Arc Voltage</span>
            <span className="font-mono text-[10px] text-slate-400">Volt</span>
          </div>
          <div className="text-xl font-bold font-mono text-slate-900 tracking-tight">
            {telemetry.voltage.toFixed(1)} <span className="text-xs font-normal text-indigo-600 font-sans">V</span>
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200/90 rounded-xl p-3 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs mb-1">
            <span className="flex items-center gap-1.5 font-medium"><Flame className="w-3.5 h-3.5 text-amber-600" /> Wire Feed</span>
            <span className="font-mono text-[10px] text-slate-400">Speed</span>
          </div>
          <div className="text-xl font-bold font-mono text-slate-900 tracking-tight">
            {telemetry.wireFeed.toFixed(1)} <span className="text-xs font-normal text-amber-600 font-sans">m/min</span>
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200/90 rounded-xl p-3 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs mb-1">
            <span className="flex items-center gap-1.5 font-medium"><Wind className="w-3.5 h-3.5 text-emerald-600" /> Shielding Gas</span>
            <span className="font-mono text-[10px] text-slate-400">Flow</span>
          </div>
          <div className="text-xl font-bold font-mono text-slate-900 tracking-tight">
            {telemetry.gasFlow.toFixed(1)} <span className="text-xs font-normal text-emerald-600 font-sans">L/min</span>
          </div>
        </div>
      </div>
    </div>
  );
};
