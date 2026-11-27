import React, { useState, useEffect } from 'react';
import { useShopFloor } from '../context/ShopFloorContext';
import { api } from '../services/api';
import { Cell, Fixture, Robot, WeldingProgram, OperationStep, EquipmentRegistryItem } from '../types';
import {
  Layers,
  Cpu,
  Box,
  GripVertical,
  Play,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Trash2,
  MoveUp,
  MoveDown,
  Sparkles,
  Save,
  Check,
  Zap,
  ShieldCheck,
  FileSpreadsheet,
  Settings,
  HelpCircle,
  RefreshCw,
  FolderOpen
} from 'lucide-react';
import { CreateCellModal } from '../components/CreateCellModal';

// Pre-packaged Welding Recipe Library
const PROGRAM_LIBRARY: WeldingProgram[] = [
  {
    id: 'PRG-STRUCTURAL-01',
    name: 'Heavy Structural Crossmember Joint',
    workpieceType: 'High-Tensile Steel Flange',
    subPrograms: [
      {
        id: 'SUB-STR-01',
        name: 'Root & Fill Pass',
        description: 'Multi-bead deep penetration structural sequence',
        beads: [
          {
            beadNumber: 1,
            targetCurrent: 215,
            targetVoltage: 24.8,
            travelSpeed: 44,
            wireFeedRate: 8.6,
            gasFlowRate: 15.0,
            durationSeconds: 2.5,
            lengthMm: 125,
            status: 'Pending'
          },
          {
            beadNumber: 2,
            targetCurrent: 225,
            targetVoltage: 25.2,
            travelSpeed: 46,
            wireFeedRate: 9.1,
            gasFlowRate: 15.0,
            durationSeconds: 2.5,
            lengthMm: 130,
            status: 'Pending'
          }
        ]
      }
    ]
  },
  {
    id: 'PRG-GUSSET-02',
    name: 'Outer Flange Gusset Weld',
    workpieceType: 'Gusset Reinforcement',
    subPrograms: [
      {
        id: 'SUB-GUS-01',
        name: 'Gusset Fillet Seam',
        description: 'Synchronized corner seam weld',
        beads: [
          {
            beadNumber: 1,
            targetCurrent: 200,
            targetVoltage: 24.0,
            travelSpeed: 48,
            wireFeedRate: 8.2,
            gasFlowRate: 14.5,
            durationSeconds: 2.0,
            lengthMm: 100,
            status: 'Pending'
          }
        ]
      }
    ]
  },
  {
    id: 'PRG-HIGH-SPEED-03',
    name: 'High-Speed Precision Seam Pass',
    workpieceType: 'Sheet Assembly Bracket',
    subPrograms: [
      {
        id: 'SUB-HSP-01',
        name: 'Continuous Lap Joint',
        description: 'Rapid pulse low-spatter arc pass',
        beads: [
          {
            beadNumber: 1,
            targetCurrent: 190,
            targetVoltage: 23.5,
            travelSpeed: 52,
            wireFeedRate: 7.9,
            gasFlowRate: 14.0,
            durationSeconds: 1.8,
            lengthMm: 95,
            status: 'Pending'
          }
        ]
      }
    ]
  }
];

export const ShopFloorCreator: React.FC = () => {
  const { cells, equipment, refreshAll, latestSimulationStep } = useShopFloor();

  // Selected Cell
  const [selectedCellId, setSelectedCellId] = useState<string>('');
  const [activeCell, setActiveCell] = useState<Cell | null>(null);

  // Local editable sequence for drag & drop
  const [sequence, setSequence] = useState<OperationStep[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Validation State
  const [validationResult, setValidationResult] = useState<{ valid: boolean; errors: string[] } | null>(null);

  // Drag-and-drop state
  const [draggedItem, setDraggedItem] = useState<{ type: 'fixture' | 'robot' | 'program'; data: any } | null>(null);
  const [activeDropZone, setActiveDropZone] = useState<'fixture' | 'robot' | 'program' | null>(null);
  const [draggedStepIdx, setDraggedStepIdx] = useState<number | null>(null);
  const [dragOverStepIdx, setDragOverStepIdx] = useState<number | null>(null);

  // Modal State
  const [isCreateCellOpen, setIsCreateCellOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<{ type: 'robot' | 'fixture'; data: any } | null>(null);

  // Set initial selected cell
  useEffect(() => {
    if (cells.length > 0) {
      if (!selectedCellId || !cells.some(c => c.id === selectedCellId)) {
        setSelectedCellId(cells[0].id);
      }
    }
  }, [cells, selectedCellId]);

  // Sync activeCell and local sequence when selectedCellId or cells change
  useEffect(() => {
    const found = cells.find(c => c.id === selectedCellId);
    if (found) {
      setActiveCell(found);
      // If cell has operationSequence, populate local state; else derive from assignments
      if (found.operationSequence && found.operationSequence.length > 0) {
        setSequence(found.operationSequence);
      } else if (found.assignments && found.assignments.length > 0) {
        const derived: OperationStep[] = found.assignments.map((a, idx) => {
          const prog = found.programs.find(p => p.id === a.programId);
          return {
            id: `STEP-${idx + 1}`,
            stepNumber: idx + 1,
            name: `Step ${idx + 1}: ${prog?.name || 'Welding Sequence'}`,
            fixtureId: a.fixtureId,
            robotIds: a.robotIds,
            programId: a.programId,
            description: `Automated weld operation`,
            status: 'Pending'
          };
        });
        setSequence(derived);
      } else {
        setSequence([]);
      }
    }
  }, [selectedCellId, cells]);

  // Track running status
  useEffect(() => {
    if (activeCell) {
      setIsRunning(activeCell.status === 'Running');
    }
  }, [activeCell]);

  // Palette Drag Start & End
  const handlePaletteDragStart = (e: React.DragEvent, type: 'fixture' | 'robot' | 'program', data: any) => {
    setDraggedItem({ type, data });
    const payload = JSON.stringify({ type, id: data.id, data });
    e.dataTransfer.setData('application/json', payload);
    e.dataTransfer.setData('text/plain', payload);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handlePaletteDragEnd = () => {
    setDraggedItem(null);
    setActiveDropZone(null);
  };

  // Specific Drop Zone Drag Handlers
  const handleZoneDragOver = (e: React.DragEvent, expectedType: 'fixture' | 'robot' | 'program') => {
    e.preventDefault();
    if (draggedItem && draggedItem.type !== expectedType) {
      e.dataTransfer.dropEffect = 'none';
      return;
    }
    e.dataTransfer.dropEffect = 'copy';
    if (activeDropZone !== expectedType) {
      setActiveDropZone(expectedType);
    }
  };

  const handleZoneDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setActiveDropZone(null);
    }
  };

  const handleDropIntoZone = async (e: React.DragEvent, expectedType: 'fixture' | 'robot' | 'program') => {
    e.preventDefault();
    setActiveDropZone(null);

    let dropData = draggedItem;
    if (!dropData) {
      try {
        const raw = e.dataTransfer.getData('application/json') || e.dataTransfer.getData('text/plain');
        if (raw) dropData = JSON.parse(raw);
      } catch {
        // ignore JSON parse error
      }
    }

    if (!dropData || !activeCell) return;
    const { type, data } = dropData;

    if (type !== expectedType) {
      setErrorMsg(`Invalid Drop: You dragged a ${type.toUpperCase()}, but this drop zone only accepts ${expectedType.toUpperCase()}S.`);
      return;
    }

    setErrorMsg(null);

    try {
      if (type === 'robot') {
        const robotExists = activeCell.robots.some(r => r.id === data.id);
        if (robotExists) {
          setErrorMsg(`Robot '${data.name}' (${data.id}) is already installed in this cell.`);
          return;
        }

        const newRobot: Robot = {
          id: data.id,
          name: data.name,
          controllerSerialNumber: data.controllerSerialNumber || data.id,
          model: data.model || 'Panasonic TM-1400',
          cellId: activeCell.id,
          status: 'Ready',
          arcOn: false
        };

        const updatedRobots = [...activeCell.robots, newRobot];

        // Immediate Optimistic React state update
        setActiveCell({ ...activeCell, robots: updatedRobots });

        await api.updateCell(activeCell.id, { robots: updatedRobots });
        await refreshAll();
      } else if (type === 'fixture') {
        const fixtureExists = activeCell.fixtures.some(f => f.id === data.id);
        if (fixtureExists) {
          setErrorMsg(`Fixture '${data.name}' (${data.id}) is already installed in this cell.`);
          return;
        }

        const newFixture: Fixture = {
          id: data.id,
          name: data.name,
          cellId: activeCell.id,
          status: 'Ready',
          assignedRobotIds: activeCell.robots.map(r => r.id),
          currentBeadIndex: 0,
          totalBeads: data.beadCount || 2,
          progressPct: 0
        };

        const updatedFixtures = [...activeCell.fixtures, newFixture];

        // Immediate Optimistic React state update
        setActiveCell({ ...activeCell, fixtures: updatedFixtures });

        await api.updateCell(activeCell.id, { fixtures: updatedFixtures });
        await refreshAll();
      } else if (type === 'program') {
        const progExists = activeCell.programs.some(p => p.id === data.id);
        if (progExists) {
          setErrorMsg(`Program '${data.name}' (${data.id}) is already loaded in this cell.`);
          return;
        }

        const updatedPrograms = [...activeCell.programs, data];

        // Immediate Optimistic React state update
        setActiveCell({ ...activeCell, programs: updatedPrograms });

        await api.updateCell(activeCell.id, { programs: updatedPrograms });
        await refreshAll();
      }
    } catch (err: any) {
      setErrorMsg(err.message || `Failed to add ${type} to cell`);
    } finally {
      setDraggedItem(null);
    }
  };

  const handleRemoveFixture = async (fixtureId: string) => {
    if (!activeCell) return;
    const updated = activeCell.fixtures.filter(f => f.id !== fixtureId);
    try {
      setErrorMsg(null);
      setActiveCell({ ...activeCell, fixtures: updated });
      await api.updateCell(activeCell.id, { fixtures: updated });
      await refreshAll();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to remove fixture');
    }
  };

  const handleRemoveRobot = async (robotId: string) => {
    if (!activeCell) return;
    const updated = activeCell.robots.filter(r => r.id !== robotId);
    try {
      setErrorMsg(null);
      setActiveCell({ ...activeCell, robots: updated });
      await api.updateCell(activeCell.id, { robots: updated });
      await refreshAll();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to remove robot');
    }
  };

  const handleRemoveProgram = async (programId: string) => {
    if (!activeCell) return;
    const updated = activeCell.programs.filter(p => p.id !== programId);
    try {
      setErrorMsg(null);
      setActiveCell({ ...activeCell, programs: updated });
      await api.updateCell(activeCell.id, { programs: updated });
      await refreshAll();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to remove program');
    }
  };

  // Add Step to Sequence
  const handleAddStep = () => {
    if (!activeCell) return;
    const defaultFixture = activeCell.fixtures[0];
    const defaultRobots = activeCell.robots.length > 0 ? [activeCell.robots[0].id] : [];
    const defaultProgram = activeCell.programs[0] || PROGRAM_LIBRARY[0];

    const newStepNum = sequence.length + 1;
    const newStep: OperationStep = {
      id: `STEP-${Date.now().toString().slice(-4)}`,
      stepNumber: newStepNum,
      name: `Step ${newStepNum}: ${defaultFixture?.name || 'Fixture'} Weld`,
      fixtureId: defaultFixture ? defaultFixture.id : '',
      robotIds: defaultRobots,
      programId: defaultProgram.id,
      description: `Weld pass with ${defaultRobots.length} robot(s)`,
      status: 'Pending'
    };

    setSequence(prev => [...prev, newStep]);
    setValidationResult(null);
  };

  // Remove Step from Sequence
  const handleRemoveStep = (index: number) => {
    const updated = sequence.filter((_, i) => i !== index).map((s, idx) => ({
      ...s,
      stepNumber: idx + 1
    }));
    setSequence(updated);
    setValidationResult(null);
  };

  // Reorder Step via Move Buttons
  const handleMoveStep = (index: number, direction: 'UP' | 'DOWN') => {
    const targetIdx = direction === 'UP' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= sequence.length) return;

    const updated = [...sequence];
    const temp = updated[index];
    updated[index] = updated[targetIdx];
    updated[targetIdx] = temp;

    // Renumber stepNumber sequentially 1..N
    const normalized = updated.map((s, idx) => ({ ...s, stepNumber: idx + 1 }));
    setSequence(normalized);
    setValidationResult(null);
  };

  // Drag and Drop Sequence Reordering
  const handleStepDragStart = (e: React.DragEvent, index: number) => {
    setDraggedStepIdx(index);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleStepDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    setDragOverStepIdx(index);
  };

  const handleStepDrop = (e: React.DragEvent, dropIdx: number) => {
    e.preventDefault();
    if (draggedStepIdx === null || draggedStepIdx === dropIdx) {
      setDraggedStepIdx(null);
      setDragOverStepIdx(null);
      return;
    }

    const reordered = [...sequence];
    const [moved] = reordered.splice(draggedStepIdx, 1);
    reordered.splice(dropIdx, 0, moved);

    const normalized = reordered.map((s, idx) => ({ ...s, stepNumber: idx + 1 }));
    setSequence(normalized);
    setDraggedStepIdx(null);
    setDragOverStepIdx(null);
    setValidationResult(null);
  };

  // Update a step's property
  const handleUpdateStepField = (index: number, field: keyof OperationStep, value: any) => {
    setSequence(prev => prev.map((s, idx) => {
      if (idx !== index) return s;
      return { ...s, [field]: value };
    }));
    setValidationResult(null);
  };

  // Validate the current sequence
  const handleValidateSequence = () => {
    if (!activeCell) return;
    const errors: string[] = [];

    if (sequence.length === 0) {
      errors.push('The operation sequence is empty. Add at least one operation step.');
    }

    sequence.forEach((step, idx) => {
      const stepNum = idx + 1;
      const fixture = activeCell.fixtures.find(f => f.id === step.fixtureId);
      if (!fixture) {
        errors.push(`Step ${stepNum}: Fixture '${step.fixtureId || '(None)'}' is missing or not installed in cell.`);
      }

      const program = activeCell.programs.find(p => p.id === step.programId);
      if (!program) {
        errors.push(`Step ${stepNum}: Welding Program '${step.programId || '(None)'}' is not loaded in cell.`);
      }

      if (!step.robotIds || step.robotIds.length === 0) {
        errors.push(`Step ${stepNum}: No robots assigned to this operation step.`);
      } else {
        step.robotIds.forEach(rId => {
          if (!activeCell.robots.some(r => r.id === rId)) {
            errors.push(`Step ${stepNum}: Assigned robot '${rId}' is not installed in cell.`);
          }
        });
      }
    });

    const result = { valid: errors.length === 0, errors };
    setValidationResult(result);
    return result;
  };

  // Save the sequence to backend
  const handleSaveSequence = async () => {
    if (!activeCell) return;
    try {
      setIsSaving(true);
      setErrorMsg(null);
      await api.updateCellSequence(activeCell.id, sequence);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
      await refreshAll();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save operation sequence');
    } finally {
      setIsSaving(false);
    }
  };

  // Run the configured sequence
  const handleRunSequence = async () => {
    if (!activeCell) return;

    // Validate first
    const val = handleValidateSequence();
    if (val && !val.valid) {
      setErrorMsg('Please resolve sequence validation errors before running.');
      return;
    }

    try {
      setIsRunning(true);
      setErrorMsg(null);

      // Save latest sequence first to ensure authoritative backend execution order
      await api.updateCellSequence(activeCell.id, sequence);

      // Initiate manual start
      await api.startManualWeld(activeCell.id);
      await refreshAll();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to run sequence');
      setIsRunning(false);
    }
  };

  // Stop cell
  const handleStopCell = async () => {
    if (!activeCell) return;
    try {
      await api.stopCell(activeCell.id);
      await refreshAll();
      setIsRunning(false);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  // Reset completed cell back to ready
  const handleResetToReady = async () => {
    if (!activeCell) return;
    try {
      await api.updateCell(activeCell.id, { status: 'Ready' });
      await refreshAll();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to reset cell');
    }
  };

  // Filter available equipment from registry that is not yet in the active cell
  const unassignedRobots = equipment.filter(
    e => e.type === 'robot' && (!activeCell || !activeCell.robots.some(r => r.id === e.id))
  );

  const unassignedFixtures = equipment.filter(
    e => e.type === 'fixture' && (!activeCell || !activeCell.fixtures.some(f => f.id === e.id))
  );


  return (
    <div className="sfc-root">

      {/* ══ TOP BAR ══ */}
      <div className="sfc-topbar">
        <div className="sfc-topbar-left">
          <Sparkles className="w-4 h-4 text-fuchsia-400" />
          <span className="sfc-topbar-title">Shop-Floor Creator</span>
          {activeCell && (
            <span className="sfc-cell-chip">
              {activeCell.id} &bull; {activeCell.name}
            </span>
          )}
          {activeCell && (
            <span className={`badge ${
              activeCell.status === 'Running' ? 'badge-running' :
              (activeCell.status === 'Done' || activeCell.status === 'Completed') ? 'badge-completed' :
              activeCell.status === 'Faulted' ? 'badge-faulted' : 'badge-ready'
            }`}>
              {activeCell.status}
            </span>
          )}
        </div>

        <div className="sfc-topbar-right">
          {/* Cell selector */}
          <div className="sfc-cell-selector">
            <FolderOpen className="w-3.5 h-3.5 text-cyan-400" />
            <select
              value={selectedCellId}
              onChange={(e) => setSelectedCellId(e.target.value)}
              className="sfc-select"
            >
              {cells.map(c => (
                <option key={c.id} value={c.id}>{c.id} · {c.name}</option>
              ))}
            </select>
          </div>

          <button onClick={() => setIsCreateCellOpen(true)} className="sfc-btn sfc-btn-ghost">
            <Plus className="w-3.5 h-3.5" /> New Cell
          </button>

          {activeCell && (
            <>
              <button onClick={handleValidateSequence} className="sfc-btn sfc-btn-ghost">
                <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" /> Validate
              </button>
              <button
                onClick={handleSaveSequence}
                disabled={isSaving}
                className="sfc-btn sfc-btn-success"
              >
                {saveSuccess ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                {isSaving ? 'Saving…' : saveSuccess ? 'Saved!' : 'Save'}
              </button>
              {(activeCell.status === 'Done' || activeCell.status === 'Completed') && !isRunning && (
                <button onClick={handleResetToReady} className="sfc-btn sfc-btn-ghost">
                  <RefreshCw className="w-3.5 h-3.5 text-cyan-400" /> Reset
                </button>
              )}
              {isRunning ? (
                <button onClick={handleStopCell} className="sfc-btn sfc-btn-danger">
                  Stop
                </button>
              ) : (
                <button
                  onClick={handleRunSequence}
                  disabled={sequence.length === 0}
                  className="sfc-btn sfc-btn-primary"
                >
                  <Play className="w-3.5 h-3.5 fill-current" /> Run Sequence
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* ══ ALERT BANNERS ══ */}
      {errorMsg && (
        <div className="sfc-alert sfc-alert-error">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button onClick={() => setErrorMsg(null)} className="text-rose-400 hover:text-white text-xs">Dismiss</button>
        </div>
      )}
      {validationResult && (
        <div className={`sfc-alert ${validationResult.valid ? 'sfc-alert-success' : 'sfc-alert-warn'}`}>
          <div className="flex items-center gap-2 font-semibold text-xs mb-1">
            {validationResult.valid
              ? <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              : <AlertTriangle className="w-4 h-4 text-amber-400" />}
            <span>
              {validationResult.valid
                ? 'Sequence Valid — Ready for simulation execution.'
                : `Validation Issues (${validationResult.errors.length}):`}
            </span>
          </div>
          {!validationResult.valid && (
            <ul className="list-disc list-inside text-[11px] text-slate-300 space-y-0.5 pl-2">
              {validationResult.errors.map((err, i) => <li key={i}>{err}</li>)}
            </ul>
          )}
        </div>
      )}

      {/* ══ SPLIT WORKSPACE ══ */}
      <div className="sfc-workspace">

        {/* ── LEFT SIDEBAR: Equipment Palette ── */}
        <aside className="sfc-sidebar">

          {/* Sidebar header */}
          <div className="sfc-sidebar-header">
            <div className="flex items-center gap-2">
              <Box className="w-3.5 h-3.5 text-cyan-400" />
              <span className="text-xs font-bold text-white uppercase tracking-wider">Equipment Palette</span>
            </div>
            <span className="sfc-drag-hint">DRAG → CELL</span>
          </div>

          {/* Sidebar instructions box */}
          <div className="sfc-sidebar-info">
            <p className="text-[11px] text-slate-400 leading-relaxed">
              You can drag these equipment items into the Cell Canvas on the right.
            </p>
          </div>

          {/* Sidebar body — scrollable */}
          <div className="sfc-sidebar-body">

            {/* ── Tooling Fixtures ── */}
            <div className="sfc-palette-section">
              <div className="sfc-palette-section-header sfc-palette-amber">
                <Box className="w-3 h-3 shrink-0" />
                <span className="flex-1">Tooling Fixtures</span>
                <span className="sfc-count">{unassignedFixtures.length}</span>
              </div>
              {unassignedFixtures.length === 0 ? (
                <div className="sfc-palette-empty">All assigned or none registered</div>
              ) : (
                unassignedFixtures.map(fixture => (
                  <div
                    key={fixture.id}
                    draggable
                    onDragStart={(e) => handlePaletteDragStart(e, 'fixture', fixture)}
                    onDragEnd={handlePaletteDragEnd}
                    className="sfc-palette-item sfc-palette-item-amber"
                  >
                    <div className="min-w-0 mr-1">
                      <div className="text-xs font-semibold text-slate-200 group-hover:text-amber-300 truncate">{fixture.name}</div>
                      <div className="text-[10px] font-mono text-slate-500 truncate">{fixture.id}</div>
                    </div>
                    <GripVertical className="w-3.5 h-3.5 text-slate-600 group-hover:text-amber-400 shrink-0" />
                  </div>
                ))
              )}
            </div>

            <div className="sfc-divider" />

            {/* ── Articulated Robots ── */}
            <div className="sfc-palette-section">
              <div className="sfc-palette-section-header sfc-palette-cyan">
                <Cpu className="w-3 h-3 shrink-0" />
                <span className="flex-1">Articulated Robots</span>
                <span className="sfc-count">{unassignedRobots.length}</span>
              </div>
              {unassignedRobots.length === 0 ? (
                <div className="sfc-palette-empty">All assigned or none registered</div>
              ) : (
                unassignedRobots.map(robot => (
                  <div
                    key={robot.id}
                    draggable
                    onDragStart={(e) => handlePaletteDragStart(e, 'robot', robot)}
                    onDragEnd={handlePaletteDragEnd}
                    className="sfc-palette-item sfc-palette-item-cyan"
                  >
                    <div className="min-w-0 mr-1">
                      <div className="text-xs font-semibold text-slate-200 group-hover:text-cyan-300 truncate">{robot.name}</div>
                      <div className="text-[10px] font-mono text-slate-500 truncate">{robot.id} · {robot.model} · {robot.controllerSerialNumber}</div>
                    </div>
                    <GripVertical className="w-3.5 h-3.5 text-slate-600 group-hover:text-cyan-400 shrink-0" />
                  </div>
                ))
              )}
            </div>

            <div className="sfc-divider" />

            {/* ── Welding Recipes ── */}
            <div className="sfc-palette-section">
              <div className="sfc-palette-section-header sfc-palette-fuchsia">
                <FileSpreadsheet className="w-3 h-3 shrink-0" />
                <span className="flex-1">Welding Recipes</span>
                <span className="sfc-count">{PROGRAM_LIBRARY.length}</span>
              </div>
              {PROGRAM_LIBRARY.map(prog => (
                <div
                  key={prog.id}
                  draggable
                  onDragStart={(e) => handlePaletteDragStart(e, 'program', prog)}
                  onDragEnd={handlePaletteDragEnd}
                  className="sfc-palette-item sfc-palette-item-fuchsia"
                >
                  <div className="min-w-0 mr-1">
                    <div className="text-xs font-semibold text-slate-200 group-hover:text-fuchsia-300 truncate">{prog.name}</div>
                    <div className="text-[10px] text-slate-500 truncate">
                      {prog.workpieceType} · {prog.subPrograms[0]?.beads.length || 0} beads
                    </div>
                  </div>
                  <GripVertical className="w-3.5 h-3.5 text-slate-600 group-hover:text-fuchsia-400 shrink-0" />
                </div>
              ))}
            </div>

          </div>{/* end sidebar body */}
        </aside>

        {/* ── RIGHT: Cell Canvas + Sequence ── */}
        <div className="sfc-main">

          {/* Canvas top bar */}
          <div className="sfc-canvas-topbar">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-cyan-400" />
              <span className="text-xs font-bold text-white uppercase tracking-wider">Cell Hardware Canvas</span>
            </div>
            {draggedItem ? (
              <span className="sfc-drop-hint animate-pulse">
                ↓ DROP {draggedItem.type.toUpperCase()} IN HIGHLIGHTED ZONE
              </span>
            ) : (
              <span className="sfc-zones-hint">3 DROP ZONES ACTIVE</span>
            )}
          </div>

          {/* Canvas body */}
          <div className="sfc-canvas-body">

            {!activeCell ? (
              <div className="sfc-no-cell">
                <Settings className="w-10 h-10 text-slate-600 mb-3" />
                <p className="text-sm font-semibold text-slate-400">No cell selected</p>
                <p className="text-xs text-slate-600 mt-1">Select or create a welding cell to begin configuring the workspace.</p>
                <button onClick={() => setIsCreateCellOpen(true)} className="sfc-btn sfc-btn-primary mt-4">
                  <Plus className="w-4 h-4" /> Create New Cell
                </button>
              </div>
            ) : (
              <>
                {/* ── Drop zones: Fixtures & Robots ── */}
                <div className="sfc-drop-grid">

                  {/* Drop Zone 1 — Fixtures */}
                  <div className="sfc-drop-zone-wrap">
                    <div className="sfc-drop-zone-label">
                      <span className="flex items-center gap-1.5 text-amber-300 font-semibold text-xs uppercase tracking-wider">
                        <Box className="w-3.5 h-3.5 text-amber-400" />
                        Installed Fixtures
                        <span className="sfc-dz-count sfc-dz-count-amber">{activeCell.fixtures.length}</span>
                      </span>
                      <span className="text-[10px] font-mono text-amber-800/80">fixtures only</span>
                    </div>
                    <div
                      onDragOver={(e) => handleZoneDragOver(e, 'fixture')}
                      onDragLeave={handleZoneDragLeave}
                      onDrop={(e) => handleDropIntoZone(e, 'fixture')}
                      className={`sfc-drop-zone ${
                        activeDropZone === 'fixture'
                          ? 'sfc-dz-active'
                          : draggedItem?.type === 'fixture'
                          ? 'sfc-dz-candidate-amber'
                          : 'sfc-dz-idle'
                      }`}
                    >
                      {activeCell.fixtures.length > 0 ? (
                        <div className="p-3 space-y-2">
                          {activeCell.fixtures.map(f => (
                            <div key={f.id} className="sfc-installed-item sfc-installed-amber">
                              <div className="min-w-0 pr-2">
                                <div className="text-xs font-bold text-white flex items-center gap-1 truncate">
                                  <span className="truncate">{f.name}</span>
                                  <span className="sfc-id-chip sfc-id-chip-amber shrink-0">{f.id}</span>
                                </div>
                                <div className="text-[10px] text-slate-500 mt-0.5">
                                  {f.status} · <span className="text-cyan-400 font-mono">{f.progressPct}%</span>
                                </div>
                              </div>
                              <button type="button" onClick={() => handleRemoveFixture(f.id)}
                                className="sfc-remove-btn" title={`Remove ${f.name}`}>
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                          <div className="text-center text-[10px] font-mono text-cyan-500/40 py-1">+ drop more fixtures</div>
                        </div>
                      ) : (
                        <div className="sfc-dz-empty">
                          <Box className="w-7 h-7 text-amber-400/25 mb-2" />
                          <span className="text-xs font-medium text-slate-500">Drop Fixtures Here</span>
                          <span className="text-[10px] text-slate-600 mt-0.5">from Tooling Fixtures palette</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Drop Zone 2 — Robots */}
                  <div className="sfc-drop-zone-wrap">
                    <div className="sfc-drop-zone-label">
                      <span className="flex items-center gap-1.5 text-cyan-300 font-semibold text-xs uppercase tracking-wider">
                        <Cpu className="w-3.5 h-3.5 text-cyan-400" />
                        Installed Robots
                        <span className="sfc-dz-count sfc-dz-count-cyan">{activeCell.robots.length}</span>
                      </span>
                      <span className="text-[10px] font-mono text-cyan-800/80">robots only</span>
                    </div>
                    <div
                      onDragOver={(e) => handleZoneDragOver(e, 'robot')}
                      onDragLeave={handleZoneDragLeave}
                      onDrop={(e) => handleDropIntoZone(e, 'robot')}
                      className={`sfc-drop-zone ${
                        activeDropZone === 'robot'
                          ? 'sfc-dz-active'
                          : draggedItem?.type === 'robot'
                          ? 'sfc-dz-candidate-cyan'
                          : 'sfc-dz-idle'
                      }`}
                    >
                      {activeCell.robots.length > 0 ? (
                        <div className="p-3 space-y-2">
                          {activeCell.robots.map(r => (
                            <div key={r.id} className="sfc-installed-item sfc-installed-cyan">
                              <div className="min-w-0 pr-2">
                                <div className="text-xs font-bold text-white flex items-center gap-1 truncate">
                                  <span className="truncate">{r.name}</span>
                                  <span className="sfc-id-chip sfc-id-chip-cyan shrink-0">{r.id}</span>
                                </div>
                                <div className="text-[10px] text-slate-500 font-mono mt-0.5 truncate">{r.model} · SN:{r.controllerSerialNumber}</div>
                                {r.arcOn && (
                                  <span className="text-[9px] font-mono text-cyan-300 bg-cyan-950 px-1.5 py-0.5 rounded border border-cyan-700 animate-pulse inline-block mt-1">ARC ON</span>
                                )}
                              </div>
                              <button type="button" onClick={() => handleRemoveRobot(r.id)}
                                className="sfc-remove-btn" title={`Remove ${r.name}`}>
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                          <div className="text-center text-[10px] font-mono text-cyan-500/40 py-1">+ drop more robots</div>
                        </div>
                      ) : (
                        <div className="sfc-dz-empty">
                          <Cpu className="w-7 h-7 text-cyan-400/25 mb-2" />
                          <span className="text-xs font-medium text-slate-500">Drop Robots Here</span>
                          <span className="text-[10px] text-slate-600 mt-0.5">from Articulated Robots palette</span>
                        </div>
                      )}
                    </div>
                  </div>

                </div>{/* end drop grid */}

                {/* Drop Zone 3 — Welding Programs (full width) */}
                <div className="sfc-drop-zone-wrap">
                  <div className="sfc-drop-zone-label">
                    <span className="flex items-center gap-1.5 text-fuchsia-300 font-semibold text-xs uppercase tracking-wider">
                      <FileSpreadsheet className="w-3.5 h-3.5 text-fuchsia-400" />
                      Loaded Programs
                      <span className="sfc-dz-count sfc-dz-count-fuchsia">{activeCell.programs.length}</span>
                    </span>
                    <span className="text-[10px] font-mono text-fuchsia-800/80">programs only</span>
                  </div>
                  <div
                    onDragOver={(e) => handleZoneDragOver(e, 'program')}
                    onDragLeave={handleZoneDragLeave}
                    onDrop={(e) => handleDropIntoZone(e, 'program')}
                    className={`sfc-drop-zone ${
                      activeDropZone === 'program'
                        ? 'sfc-dz-active'
                        : draggedItem?.type === 'program'
                        ? 'sfc-dz-candidate-fuchsia'
                        : 'sfc-dz-idle'
                    }`}
                    style={{ minHeight: '100px' }}
                  >
                    {activeCell.programs.length > 0 ? (
                      <div className="p-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {activeCell.programs.map(p => (
                            <div key={p.id} className="sfc-installed-item sfc-installed-fuchsia">
                              <div className="min-w-0 pr-2">
                                <div className="font-semibold text-xs text-slate-200 truncate">{p.name}</div>
                                <div className="text-[10px] text-slate-600 font-mono truncate">
                                  {p.id} · {p.subPrograms?.reduce((s, sp) => s + sp.beads.length, 0) || 0} beads
                                </div>
                              </div>
                              <button type="button" onClick={() => handleRemoveProgram(p.id)}
                                className="sfc-remove-btn" title={`Remove ${p.name}`}>
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                        <div className="text-center text-[10px] font-mono text-cyan-500/40 py-2">+ drop more welding programs</div>
                      </div>
                    ) : (
                      <div className="sfc-dz-empty">
                        <FileSpreadsheet className="w-6 h-6 text-fuchsia-400/25 mb-2" />
                        <span className="text-xs font-medium text-slate-500">Drop Welding Programs Here</span>
                        <span className="text-[10px] text-slate-600 mt-0.5">from Welding Recipes palette</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* ── Chronological Operation Sequence ── */}
                <div className="sfc-sequence-panel">
                  <div className="sfc-sequence-header">
                    <div>
                      <span className="text-xs font-bold text-white uppercase flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 text-amber-400" /> Chronological Operation Sequence
                      </span>
                      <span className="text-[10px] text-slate-400 block mt-0.5">
                        Controls execution order &amp; generates CSV files in exact sequence
                      </span>
                    </div>
                    <button
                      onClick={handleAddStep}
                      disabled={!activeCell || activeCell.fixtures.length === 0}
                      className="sfc-btn sfc-btn-primary text-xs"
                    >
                      <Plus className="w-3 h-3" /> Add Step
                    </button>
                  </div>

                  {sequence.length === 0 ? (
                    <div className="sfc-seq-empty">
                      <p className="text-xs text-slate-400">No operation sequence steps configured yet.</p>
                      <p className="text-[11px] text-slate-500 mt-1">Click "+ Add Step" above to define Step 1, Step 2…</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {sequence.map((step, index) => {
                        const isCurrentRunning =
                          activeCell?.status === 'Running' &&
                          latestSimulationStep?.currentStepNumber === step.stepNumber;
                        const isCompleted = step.status === 'Completed';

                        return (
                          <div
                            key={step.id || index}
                            draggable
                            onDragStart={(e) => handleStepDragStart(e, index)}
                            onDragOver={(e) => handleStepDragOver(e, index)}
                            onDrop={(e) => handleStepDrop(e, index)}
                            className={`sfc-step-card ${
                              isCurrentRunning ? 'sfc-step-running' :
                              isCompleted ? 'sfc-step-done' :
                              dragOverStepIdx === index ? 'sfc-step-drag-over' :
                              'sfc-step-idle'
                            }`}
                          >
                            {/* Step header */}
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-2">
                                <span className="cursor-grab active:cursor-grabbing text-slate-500 hover:text-white p-0.5 rounded" title="Drag to reorder">
                                  <GripVertical className="w-4 h-4" />
                                </span>
                                <span className={`text-xs font-mono font-bold px-2 py-0.5 rounded-md border ${
                                  isCurrentRunning ? 'bg-cyan-500 text-black border-cyan-400 animate-pulse' :
                                  isCompleted ? 'bg-emerald-950 text-emerald-300 border-emerald-800' :
                                  'bg-slate-900 text-cyan-300 border-sky-800'
                                }`}>
                                  Step {step.stepNumber}
                                </span>
                                <input
                                  type="text"
                                  value={step.name}
                                  onChange={(e) => handleUpdateStepField(index, 'name', e.target.value)}
                                  className="bg-transparent border-none text-xs font-semibold text-white focus:outline-none p-0 w-44"
                                  placeholder="Step Name"
                                />
                              </div>
                              <div className="flex items-center gap-1">
                                <button onClick={() => handleMoveStep(index, 'UP')} disabled={index === 0}
                                  className="p-1 text-slate-500 hover:text-white disabled:opacity-30 rounded hover:bg-slate-800" title="Move Up">
                                  <MoveUp className="w-3.5 h-3.5" />
                                </button>
                                <button onClick={() => handleMoveStep(index, 'DOWN')} disabled={index === sequence.length - 1}
                                  className="p-1 text-slate-500 hover:text-white disabled:opacity-30 rounded hover:bg-slate-800" title="Move Down">
                                  <MoveDown className="w-3.5 h-3.5" />
                                </button>
                                <button onClick={() => handleRemoveStep(index)}
                                  className="p-1 text-slate-500 hover:text-rose-400 rounded hover:bg-slate-800 ml-1" title="Delete step">
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Step selectors */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-sky-950 text-xs">
                              <div>
                                <label className="block text-[10px] text-slate-500 mb-1">Target Fixture</label>
                                <select value={step.fixtureId}
                                  onChange={(e) => handleUpdateStepField(index, 'fixtureId', e.target.value)}
                                  className="w-full bg-[#070c18] border border-sky-900 text-white rounded p-1.5 text-xs outline-none focus:border-cyan-400">
                                  {activeCell?.fixtures.map(f => (
                                    <option key={f.id} value={f.id}>{f.name} ({f.id})</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-[10px] text-slate-500 mb-1">Assigned Robot(s)</label>
                                <select value={step.robotIds[0] || ''}
                                  onChange={(e) => handleUpdateStepField(index, 'robotIds', [e.target.value])}
                                  className="w-full bg-[#070c18] border border-sky-900 text-white rounded p-1.5 text-xs outline-none focus:border-cyan-400">
                                  {activeCell?.robots.map(r => (
                                    <option key={r.id} value={r.id}>{r.name} ({r.id})</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-[10px] text-slate-500 mb-1">Welding Recipe</label>
                                <select value={step.programId}
                                  onChange={(e) => handleUpdateStepField(index, 'programId', e.target.value)}
                                  className="w-full bg-[#070c18] border border-sky-900 text-white rounded p-1.5 text-xs outline-none focus:border-cyan-400">
                                  {activeCell?.programs.map(p => (
                                    <option key={p.id} value={p.id}>{p.name}</option>
                                  ))}
                                </select>
                              </div>
                            </div>

                            {/* Live telemetry */}
                            {isCurrentRunning && latestSimulationStep && (
                              <div className="mt-2.5 pt-2 border-t border-cyan-800/60 flex items-center justify-between text-[11px] font-mono text-cyan-300">
                                <span className="flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
                                  Bead {latestSimulationStep.beadNumber} Welding Active
                                </span>
                                <span>
                                  {latestSimulationStep.telemetry?.current?.toFixed(1) || 210} A &bull; {latestSimulationStep.telemetry?.voltage?.toFixed(1) || 24.5} V
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

              </>
            )}

          </div>{/* end canvas body */}

        </div>{/* end sfc-main */}

      </div>{/* end sfc-workspace */}

      {/* Create Cell Modal */}
      <CreateCellModal
        isOpen={isCreateCellOpen}
        onClose={() => setIsCreateCellOpen(false)}
        onCreated={refreshAll}
        availableEquipment={equipment}
        existingCells={cells}
      />
    </div>
  );
};
