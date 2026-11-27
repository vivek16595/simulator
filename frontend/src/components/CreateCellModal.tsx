import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Cell, EquipmentRegistryItem, Robot, Fixture, WeldingProgram } from '../types';
import {
  X,
  Plus,
  Cpu,
  Box,
  CheckCircle2,
  ShieldAlert,
  Sparkles,
  Layers,
  Trash2,
  ChevronDown,
  Search,
  Check,
  Lock
} from 'lucide-react';
import { api } from '../services/api';

interface NewRobotEntry {
  id: string;
  name: string;
  serialNumber: string;
  model: string;
  serialEdited?: boolean;
  nameEdited?: boolean;
}

interface NewFixtureEntry {
  id: string;
  name: string;
  beadCount: number;
  nameEdited?: boolean;
}

interface CreateCellModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
  availableEquipment: EquipmentRegistryItem[];
  existingCells?: Cell[];
}

export const CreateCellModal: React.FC<CreateCellModalProps> = ({
  isOpen,
  onClose,
  onCreated,
  availableEquipment,
  existingCells = []
}) => {
  // Compute next sequential cell number based on existing cells
  const nextCellNumber = useMemo(() => {
    const nums = existingCells
      .map((c) => {
        const m = c.id.match(/^CELL-(\d+)$/i);
        return m ? parseInt(m[1], 10) : 0;
      })
      .filter((n) => n > 0);
    const maxNum = nums.length > 0 ? Math.max(...nums) : 0;
    return maxNum + 1;
  }, [existingCells]);

  const nextCellId = `CELL-${String(nextCellNumber).padStart(2, '0')}`;
  const nextCellName = `Welding Cell ${String(nextCellNumber).padStart(2, '0')}`;

  // Mode: Option B (Reuse Existing) is default for easy intuitive workflow
  const [mode, setMode] = useState<'OPTION_B' | 'OPTION_A'>('OPTION_B');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Common Form Fields
  const [cellId, setCellId] = useState('');
  const [cellName, setCellName] = useState('');
  const [targetPartName, setTargetPartName] = useState('');
  const [description, setDescription] = useState('');

  // Option B: Dropdown states & selections
  const [selectedRobotIds, setSelectedRobotIds] = useState<string[]>([]);
  const [selectedFixtureIds, setSelectedFixtureIds] = useState<string[]>([]);
  const [isRobotDropdownOpen, setIsRobotDropdownOpen] = useState(false);
  const [isFixtureDropdownOpen, setIsFixtureDropdownOpen] = useState(false);
  const [robotSearch, setRobotSearch] = useState('');
  const [fixtureSearch, setFixtureSearch] = useState('');

  // Dropdown click-outside refs
  const robotDropdownRef = useRef<HTMLDivElement>(null);
  const fixtureDropdownRef = useRef<HTMLDivElement>(null);

  const getNextFreeEquipment = (type: 'robot' | 'fixture', extraUsedIds: string[] = []) => {
    const prefix = type === 'robot' ? 'R' : 'F';
    const label = type === 'robot' ? 'Robot' : 'Fixture';
    const used = new Set([
      ...availableEquipment.map((e) => e.id.toUpperCase()),
      ...extraUsedIds.map((id) => id.toUpperCase())
    ]);
    let n = 1;
    while (used.has(`${prefix}${n}`)) n++;
    const id = `${prefix}${n}`;
    return { id, name: `${label} ${n}` };
  };

  // Option A (New Equipment) State
  const [newRobots, setNewRobots] = useState<NewRobotEntry[]>(() => {
    const first = getNextFreeEquipment('robot');
    return [
      {
        id: first.id,
        name: first.name,
        serialNumber: first.id,
        model: 'Panasonic TM-1400'
      }
    ];
  });
  const [newFixtures, setNewFixtures] = useState<NewFixtureEntry[]>(() => {
    const first = getNextFreeEquipment('fixture');
    return [{ id: first.id, name: first.name, beadCount: 2 }];
  });

  // Initialize fields on open
  useEffect(() => {
    if (isOpen) {
      if (!cellId) setCellId(nextCellId);
      if (!cellName) setCellName(nextCellName);
      if (!targetPartName) setTargetPartName('Chassis Sub-Frame Seam');
      const firstRobot = getNextFreeEquipment('robot');
      setNewRobots([
        {
          id: firstRobot.id,
          name: firstRobot.name,
          serialNumber: firstRobot.id,
          model: 'Panasonic TM-1400'
        }
      ]);
      const firstFixture = getNextFreeEquipment('fixture');
      setNewFixtures([{ id: firstFixture.id, name: firstFixture.name, beadCount: 2 }]);
    }
  }, [isOpen, nextCellId, nextCellName]);

  // Handle outside clicks to close dropdowns
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (robotDropdownRef.current && !robotDropdownRef.current.contains(event.target as Node)) {
        setIsRobotDropdownOpen(false);
      }
      if (fixtureDropdownRef.current && !fixtureDropdownRef.current.contains(event.target as Node)) {
        setIsFixtureDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (!isOpen) return null;

  // Equipment lists from registry
  const availableRobots = availableEquipment.filter((e) => e.type === 'robot');
  const availableFixtures = availableEquipment.filter((e) => e.type === 'fixture');

  const filteredRobots = availableRobots.filter(
    (r) =>
      r.name.toLowerCase().includes(robotSearch.toLowerCase()) ||
      (r.controllerSerialNumber || '').toLowerCase().includes(robotSearch.toLowerCase()) ||
      (r.model || '').toLowerCase().includes(robotSearch.toLowerCase())
  );

  const filteredFixtures = availableFixtures.filter(
    (f) =>
      f.name.toLowerCase().includes(fixtureSearch.toLowerCase()) ||
      f.id.toLowerCase().includes(fixtureSearch.toLowerCase())
  );

  // Helpers for Option A
  const addNewRobot = () => {
    setNewRobots((prev) => {
      const next = getNextFreeEquipment('robot', prev.map((r) => r.id));
      return [
        ...prev,
        {
          id: next.id,
          name: next.name,
          serialNumber: next.id,
          model: 'Panasonic TM-1400'
        }
      ];
    });
  };

  const removeNewRobot = (index: number) => {
    if (newRobots.length <= 1) return;
    setNewRobots((prev) => prev.filter((_, i) => i !== index));
  };

  const updateNewRobot = (index: number, field: keyof NewRobotEntry, value: string) => {
    setNewRobots((prev) =>
      prev.map((r, i) => {
        if (i !== index) return r;
        if (field === 'id') {
          const m = value.trim().match(/^R(\d+)$/i);
          return {
            ...r,
            id: value,
            serialNumber: r.serialEdited ? r.serialNumber : value,
            name: r.nameEdited ? r.name : m ? `Robot ${parseInt(m[1], 10)}` : r.name
          };
        }
        if (field === 'serialNumber') {
          return { ...r, serialNumber: value, serialEdited: true };
        }
        if (field === 'name') {
          return { ...r, name: value, nameEdited: true };
        }
        return { ...r, [field]: value };
      })
    );
  };

  const addNewFixture = () => {
    setNewFixtures((prev) => {
      const next = getNextFreeEquipment('fixture', prev.map((f) => f.id));
      return [...prev, { id: next.id, name: next.name, beadCount: 2 }];
    });
  };

  const removeNewFixture = (index: number) => {
    if (newFixtures.length <= 1) return;
    setNewFixtures((prev) => prev.filter((_, i) => i !== index));
  };

  const updateNewFixture = (index: number, field: keyof NewFixtureEntry, value: string | number) => {
    setNewFixtures((prev) =>
      prev.map((f, i) => {
        if (i !== index) return f;
        if (field === 'id' && typeof value === 'string') {
          const m = value.trim().match(/^F(\d+)$/i);
          return {
            ...f,
            id: value,
            name: f.nameEdited ? f.name : m ? `Fixture ${parseInt(m[1], 10)}` : f.name
          };
        }
        if (field === 'name' && typeof value === 'string') {
          return { ...f, name: value, nameEdited: true };
        }
        return { ...f, [field]: value };
      })
    );
  };

  const resetState = () => {
    setMode('OPTION_B');
    setCellId('');
    setCellName('');
    setTargetPartName('');
    setDescription('');
    setSelectedRobotIds([]);
    setSelectedFixtureIds([]);
    setIsRobotDropdownOpen(false);
    setIsFixtureDropdownOpen(false);
    setRobotSearch('');
    setFixtureSearch('');
    setErrorMsg(null);
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  // Submit Handler for Option B (Existing Equipment)
  const handleSaveOptionB = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);

      if (!cellId.trim() || !cellName.trim()) {
        throw new Error('Cell ID and Name are required.');
      }
      if (selectedRobotIds.length === 0) {
        throw new Error('Please select at least one robot from the dropdown.');
      }
      if (selectedFixtureIds.length === 0) {
        throw new Error('Please select at least one fixture from the dropdown.');
      }

      const trimmedCellId = cellId.trim().toUpperCase();

      const robots: Robot[] = selectedRobotIds.map((rId) => {
        const item = availableEquipment.find((e) => e.id === rId);
        return {
          id: rId,
          name: item?.name || rId,
          controllerSerialNumber: item?.controllerSerialNumber || rId,
          model: item?.model || 'Panasonic Standard',
          cellId: trimmedCellId,
          status: 'Ready',
          arcOn: false
        };
      });

      const fixtures: Fixture[] = selectedFixtureIds.map((fId) => {
        const item = availableEquipment.find((e) => e.id === fId);
        return {
          id: fId,
          name: item?.name || fId,
          cellId: trimmedCellId,
          status: 'Ready',
          assignedRobotIds: selectedRobotIds,
          currentBeadIndex: 0,
          totalBeads: 2,
          progressPct: 0
        };
      });

      const program: WeldingProgram = {
        id: `PRG-REUSE-${trimmedCellId}`,
        name: `${cellName} Reusable Recipe`,
        workpieceType: 'Assembly Module',
        subPrograms: [
          {
            id: 'SUB-REUSE-01',
            name: 'Weld Pass A',
            description: 'Standard procedure pass',
            beads: [
              {
                beadNumber: 1,
                targetCurrent: 205,
                targetVoltage: 24.5,
                travelSpeed: 45,
                wireFeedRate: 8.5,
                gasFlowRate: 15.0,
                durationSeconds: 2.0,
                lengthMm: 100,
                status: 'Pending'
              },
              {
                beadNumber: 2,
                targetCurrent: 215,
                targetVoltage: 25.0,
                travelSpeed: 46,
                wireFeedRate: 8.8,
                gasFlowRate: 15.0,
                durationSeconds: 2.0,
                lengthMm: 110,
                status: 'Pending'
              }
            ]
          }
        ]
      };

      const newCell: Cell = {
        id: trimmedCellId,
        name: cellName.trim(),
        description: description.trim() || 'Configured with existing equipment',
        status: 'Ready',
        robots,
        fixtures,
        programs: [program],
        assignments: [
          {
            fixtureId: fixtures[0].id,
            robotIds: selectedRobotIds,
            programId: program.id
          }
        ],
        targetPartName: targetPartName.trim() || 'General Assembly Art Piece',
        createdAt: new Date().toISOString()
      };

      await api.createCell(newCell);
      onCreated();
      handleClose();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Submit Handler for Option A (New Equipment)
  const handleSaveOptionA = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);

      if (!cellId.trim() || !cellName.trim()) {
        throw new Error('Cell ID and Name are required.');
      }
      if (newRobots.length === 0) {
        throw new Error('Please add at least one robot.');
      }
      if (newFixtures.length === 0) {
        throw new Error('Please add at least one fixture.');
      }

      const trimmedCellId = cellId.trim().toUpperCase();

      const robots: Robot[] = newRobots.map((r, i) => {
        const robotId = r.id.trim();
        if (!robotId) {
          throw new Error(`Robot #${i + 1} is missing an ID.`);
        }
        const serial = r.serialNumber.trim() || robotId;
        return {
          id: robotId,
          name: r.name.trim() || `Robot ${i + 1}`,
          controllerSerialNumber: serial,
          model: r.model || 'Panasonic TM-1400',
          cellId: trimmedCellId,
          status: 'Ready' as const,
          arcOn: false
        };
      });

      const allRobotIds = robots.map((r) => r.id);

      const fixtures: Fixture[] = newFixtures.map((f, i) => {
        const fixtureId = f.id.trim();
        if (!fixtureId) {
          throw new Error(`Fixture #${i + 1} is missing an ID.`);
        }
        return {
          id: fixtureId,
          name: f.name.trim() || `Fixture ${i + 1}`,
          cellId: trimmedCellId,
          status: 'Ready' as const,
          assignedRobotIds: allRobotIds,
          currentBeadIndex: 0,
          totalBeads: f.beadCount,
          progressPct: 0
        };
      });

      const maxBeads = Math.max(...newFixtures.map((f) => f.beadCount));
      const beads = Array.from({ length: maxBeads }, (_, i) => ({
        beadNumber: i + 1,
        targetCurrent: 200 + i * 10,
        targetVoltage: 24.0 + i * 0.5,
        travelSpeed: 45,
        wireFeedRate: 8.5,
        gasFlowRate: 15.0,
        durationSeconds: 2.5,
        lengthMm: 120,
        status: 'Pending' as const
      }));

      const newProgram: WeldingProgram = {
        id: `PRG-${trimmedCellId}`,
        name: `${cellName} Standard Procedure`,
        workpieceType: 'Structural Component',
        subPrograms: [
          {
            id: 'SUB-01',
            name: 'Linear Seam Joint',
            description: 'Automated continuous weld sequence',
            beads
          }
        ]
      };

      const assignments = fixtures.map((f) => ({
        fixtureId: f.id,
        robotIds: allRobotIds,
        programId: newProgram.id
      }));

      const newCell: Cell = {
        id: trimmedCellId,
        name: cellName.trim(),
        description: description.trim() || 'Custom automated welding cell',
        status: 'Ready',
        robots,
        fixtures,
        programs: [newProgram],
        assignments,
        targetPartName: targetPartName.trim() || 'General Automotive Component',
        createdAt: new Date().toISOString()
      };

      for (const robot of robots) {
        await api.registerEquipment({
          id: robot.id,
          type: 'robot',
          name: robot.name,
          model: robot.model,
          controllerSerialNumber: robot.controllerSerialNumber,
          currentCellId: trimmedCellId,
          availability: 'Available'
        });
      }

      for (const fixture of fixtures) {
        await api.registerEquipment({
          id: fixture.id,
          type: 'fixture',
          name: fixture.name,
          model: 'Custom Tooling Fixture',
          currentCellId: trimmedCellId,
          availability: 'Available'
        });
      }

      await api.createCell(newCell);
      onCreated();
      handleClose();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Selected Equipment Objects
  const selectedRobots = selectedRobotIds
    .map((id) => availableEquipment.find((e) => e.id === id))
    .filter(Boolean) as EquipmentRegistryItem[];

  const selectedFixtures = selectedFixtureIds
    .map((id) => availableEquipment.find((e) => e.id === id))
    .filter(Boolean) as EquipmentRegistryItem[];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white w-full max-w-xl border border-slate-200 p-5 sm:p-6 relative max-h-[92vh] overflow-y-auto shadow-2xl rounded-2xl">
        {/* Close Button */}
        <button
          onClick={handleClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
          title="Close"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-2.5 mb-1">
          <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center">
            <Layers className="w-4 h-4 text-slate-800" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 tracking-tight">Create Welding Cell</h3>
            <p className="text-xs text-slate-500">
              Configure a multi-robot cell with automated welding routines and Panasonic logging.
            </p>
          </div>
        </div>

        {/* Error Alert */}
        {errorMsg && (
          <div className="p-3 my-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center justify-between gap-2 shadow-sm">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
            <button
              onClick={() => setErrorMsg(null)}
              className="text-rose-500 hover:text-rose-800 p-1 rounded hover:bg-rose-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Option Selector Toggle Tabs (Simple, Clean, Minimalist) */}
        <div className="flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200 my-4">
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setMode('OPTION_B');
            }}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
              mode === 'OPTION_B'
                ? 'bg-white text-slate-900 border border-slate-200 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Cpu className="w-3.5 h-3.5 text-blue-600" />
            <span>Reuse Existing Equipment</span>
            <span className="text-[9px] font-mono font-bold uppercase bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded border border-slate-200">
              Option B
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setMode('OPTION_A');
            }}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
              mode === 'OPTION_A'
                ? 'bg-white text-slate-900 border border-slate-200 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-slate-800" />
            <span>Create New Equipment</span>
            <span className="text-[9px] font-mono font-bold uppercase bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded border border-slate-200">
              Option A
            </span>
          </button>
        </div>

        {/* ── SECTION 1: CELL BASIC INFORMATION ── */}
        <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3 mb-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Cell ID <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={cellId}
                onChange={(e) => setCellId(e.target.value)}
                placeholder="e.g. CELL-03"
                className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-900 font-mono uppercase focus:border-blue-600 outline-none transition-all"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Cell Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={cellName}
                onChange={(e) => setCellName(e.target.value)}
                placeholder="e.g. Chassis Welding Cell 03"
                className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-900 focus:border-blue-600 outline-none transition-all"
              />
            </div>
          </div>

          {/* Target Part Name */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-slate-700">
                Target Part / Workpiece <span className="text-rose-500">*</span>
              </label>
              <span className="text-[10px] text-slate-400 font-mono">Printed on QR Passport</span>
            </div>
            <input
              type="text"
              value={targetPartName}
              onChange={(e) => setTargetPartName(e.target.value)}
              placeholder="e.g. Chassis Sub-Frame Seam"
              className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 outline-none transition-all"
            />
            {/* Clean Presets */}
            <div className="flex items-center gap-1.5 flex-wrap mt-2">
              <span className="text-[10px] text-slate-400">Presets:</span>
              {[
                'Chassis Sub-Frame Seam',
                'Suspension Arm Bracket',
                'Battery Enclosure Tray',
                'Exhaust Pipe Joint'
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTargetPartName(preset)}
                  className={`text-[10px] px-2 py-0.5 rounded-md border transition-all ${
                    targetPartName === preset
                      ? 'bg-slate-900 text-white border-slate-900 font-medium'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description (Optional)</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Automated MIG welding cell for structural sub-assemblies"
              className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs text-slate-700 focus:border-blue-600 outline-none transition-all"
            />
          </div>
        </div>

        {/* ── SECTION 2: EQUIPMENT SELECTION ── */}

        {/* OPTION B: CLEAN DROPDOWN WORKFLOW FOR EXISTING EQUIPMENT */}
        {mode === 'OPTION_B' && (
          <div className="space-y-4">
            {/* 1. Robots Dropdown */}
            <div className="relative" ref={robotDropdownRef}>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-blue-600" />
                  Select Robots from Registry <span className="text-rose-500">*</span>
                </label>
                <span className="text-[11px] text-blue-600 font-mono font-medium">
                  {selectedRobotIds.length} Selected
                </span>
              </div>

              {/* Dropdown Button */}
              <button
                type="button"
                onClick={() => {
                  setIsRobotDropdownOpen((prev) => !prev);
                  setIsFixtureDropdownOpen(false);
                }}
                className={`w-full bg-white border rounded-xl px-3.5 py-2.5 flex items-center justify-between text-left transition-all ${
                  isRobotDropdownOpen
                    ? 'border-blue-600 ring-2 ring-blue-500/15'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
                    <Cpu className="w-3.5 h-3.5 text-blue-600" />
                  </div>
                  <div className="truncate">
                    <div className="text-xs font-semibold text-slate-900">
                      {selectedRobotIds.length === 0
                        ? 'Click to choose robots...'
                        : `${selectedRobotIds.length} Robot${selectedRobotIds.length > 1 ? 's' : ''} Selected`}
                    </div>
                    <div className="text-[10px] text-slate-500 truncate">
                      {selectedRobots.length > 0
                        ? selectedRobots.map((r) => r.name).join(', ')
                        : 'Select Panasonic TM/TL series robots'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 ml-2">
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                      isRobotDropdownOpen ? 'rotate-180 text-blue-600' : ''
                    }`}
                  />
                </div>
              </button>

              {/* Dropdown Menu Popover */}
              {isRobotDropdownOpen && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-white border border-slate-200 rounded-xl shadow-xl p-2.5">
                  {/* Search inside dropdown */}
                  <div className="relative mb-2">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      placeholder="Search robot name or serial..."
                      value={robotSearch}
                      onChange={(e) => setRobotSearch(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:border-blue-600 outline-none"
                    />
                  </div>

                  {/* List of Robots */}
                  <div className="max-h-52 overflow-y-auto space-y-1 pr-1">
                    {filteredRobots.length === 0 ? (
                      <div className="p-3 text-center text-xs text-slate-400">
                        No robots matching search
                      </div>
                    ) : (
                      filteredRobots.map((robot) => {
                        const isSelected = selectedRobotIds.includes(robot.id);
                        const isBusy =
                          robot.availability === 'InUse' || robot.availability === 'Faulted';

                        return (
                          <div
                            key={robot.id}
                            onClick={() => {
                              if (isBusy) return;
                              setSelectedRobotIds((prev) =>
                                isSelected ? prev.filter((id) => id !== robot.id) : [...prev, robot.id]
                              );
                            }}
                            className={`flex items-center justify-between p-2 rounded-lg text-xs cursor-pointer transition-all ${
                              isSelected
                                ? 'bg-blue-50 border border-blue-200 text-blue-900'
                                : isBusy
                                ? 'opacity-40 cursor-not-allowed bg-slate-50 border border-transparent'
                                : 'hover:bg-slate-50 border border-transparent text-slate-700'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className={`w-4 h-4 rounded flex items-center justify-center border transition-all ${
                                  isSelected
                                    ? 'bg-blue-600 border-blue-600 text-white'
                                    : 'border-slate-300 bg-white'
                                }`}
                              >
                                {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                              </div>
                              <div className="truncate">
                                <div className="font-semibold text-slate-900 truncate">{robot.name}</div>
                                <div className="text-[10px] text-slate-500 font-mono">
                                  {robot.controllerSerialNumber || robot.id} • {robot.model || 'TM-1400'}
                                </div>
                              </div>
                            </div>

                            <div className="shrink-0 ml-2">
                              {isBusy ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                                  <Lock className="w-2.5 h-2.5" />
                                  {robot.availability === 'InUse' ? 'In Use' : 'Faulted'}
                                </span>
                              ) : (
                                <span className="text-[10px] font-mono font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                                  Available
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Dropdown Footer Action */}
                  <div className="flex items-center justify-between pt-2 mt-2 border-t border-slate-100 text-[11px] text-slate-500">
                    <span>{selectedRobotIds.length} robots selected</span>
                    <button
                      type="button"
                      onClick={() => setIsRobotDropdownOpen(false)}
                      className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}

              {/* Selected Robot Chips */}
              {selectedRobots.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {selectedRobots.map((robot) => (
                    <span
                      key={robot.id}
                      className="inline-flex items-center gap-1.5 text-xs bg-slate-100 border border-slate-200 text-slate-800 px-2.5 py-1 rounded-lg"
                    >
                      <Cpu className="w-3 h-3 text-blue-600" />
                      <span className="font-medium">{robot.name}</span>
                      <span className="text-[10px] text-slate-500 font-mono">
                        ({robot.controllerSerialNumber || robot.id})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedRobotIds((prev) => prev.filter((id) => id !== robot.id))
                        }
                        className="text-slate-400 hover:text-slate-700 ml-0.5"
                        title="Remove"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* 2. Fixtures Dropdown */}
            <div className="relative" ref={fixtureDropdownRef}>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Box className="w-3.5 h-3.5 text-amber-600" />
                  Select Fixtures from Registry <span className="text-rose-500">*</span>
                </label>
                <span className="text-[11px] text-amber-700 font-mono font-medium">
                  {selectedFixtureIds.length} Selected
                </span>
              </div>

              {/* Dropdown Button */}
              <button
                type="button"
                onClick={() => {
                  setIsFixtureDropdownOpen((prev) => !prev);
                  setIsRobotDropdownOpen(false);
                }}
                className={`w-full bg-white border rounded-xl px-3.5 py-2.5 flex items-center justify-between text-left transition-all ${
                  isFixtureDropdownOpen
                    ? 'border-amber-600 ring-2 ring-amber-500/15'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                    <Box className="w-3.5 h-3.5 text-amber-600" />
                  </div>
                  <div className="truncate">
                    <div className="text-xs font-semibold text-slate-900">
                      {selectedFixtureIds.length === 0
                        ? 'Click to choose fixtures...'
                        : `${selectedFixtureIds.length} Fixture${selectedFixtureIds.length > 1 ? 's' : ''} Selected`}
                    </div>
                    <div className="text-[10px] text-slate-500 truncate">
                      {selectedFixtures.length > 0
                        ? selectedFixtures.map((f) => f.name).join(', ')
                        : 'Select rotating clamp stations, rotary tables, or tooling'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 ml-2">
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                      isFixtureDropdownOpen ? 'rotate-180 text-amber-600' : ''
                    }`}
                  />
                </div>
              </button>

              {/* Dropdown Menu Popover */}
              {isFixtureDropdownOpen && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-white border border-slate-200 rounded-xl shadow-xl p-2.5">
                  {/* Search inside dropdown */}
                  <div className="relative mb-2">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      placeholder="Search fixture name or ID..."
                      value={fixtureSearch}
                      onChange={(e) => setFixtureSearch(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:border-amber-600 outline-none"
                    />
                  </div>

                  {/* List of Fixtures */}
                  <div className="max-h-52 overflow-y-auto space-y-1 pr-1">
                    {filteredFixtures.length === 0 ? (
                      <div className="p-3 text-center text-xs text-slate-400">
                        No fixtures matching search
                      </div>
                    ) : (
                      filteredFixtures.map((fix) => {
                        const isSelected = selectedFixtureIds.includes(fix.id);
                        const isBusy =
                          fix.availability === 'InUse' || fix.availability === 'Faulted';

                        return (
                          <div
                            key={fix.id}
                            onClick={() => {
                              if (isBusy) return;
                              setSelectedFixtureIds((prev) =>
                                isSelected ? prev.filter((id) => id !== fix.id) : [...prev, fix.id]
                              );
                            }}
                            className={`flex items-center justify-between p-2 rounded-lg text-xs cursor-pointer transition-all ${
                              isSelected
                                ? 'bg-amber-50 border border-amber-200 text-amber-900'
                                : isBusy
                                ? 'opacity-40 cursor-not-allowed bg-slate-50 border border-transparent'
                                : 'hover:bg-slate-50 border border-transparent text-slate-700'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className={`w-4 h-4 rounded flex items-center justify-center border transition-all ${
                                  isSelected
                                    ? 'bg-amber-600 border-amber-600 text-white'
                                    : 'border-slate-300 bg-white'
                                }`}
                              >
                                {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                              </div>
                              <div className="truncate">
                                <div className="font-semibold text-slate-900 truncate">{fix.name}</div>
                                <div className="text-[10px] text-slate-500 font-mono">{fix.id}</div>
                              </div>
                            </div>

                            <div className="shrink-0 ml-2">
                              {isBusy ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                                  <Lock className="w-2.5 h-2.5" />
                                  {fix.availability === 'InUse' ? 'In Use' : 'Faulted'}
                                </span>
                              ) : (
                                <span className="text-[10px] font-mono font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                                  Available
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Dropdown Footer Action */}
                  <div className="flex items-center justify-between pt-2 mt-2 border-t border-slate-100 text-[11px] text-slate-500">
                    <span>{selectedFixtureIds.length} fixtures selected</span>
                    <button
                      type="button"
                      onClick={() => setIsFixtureDropdownOpen(false)}
                      className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}

              {/* Selected Fixture Chips */}
              {selectedFixtures.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {selectedFixtures.map((fix) => (
                    <span
                      key={fix.id}
                      className="inline-flex items-center gap-1.5 text-xs bg-slate-100 border border-slate-200 text-slate-800 px-2.5 py-1 rounded-lg"
                    >
                      <Box className="w-3 h-3 text-amber-600" />
                      <span className="font-medium">{fix.name}</span>
                      <span className="text-[10px] text-slate-500 font-mono">({fix.id})</span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedFixtureIds((prev) => prev.filter((id) => id !== fix.id))
                        }
                        className="text-slate-400 hover:text-slate-700 ml-0.5"
                        title="Remove"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* OPTION A: CLEAN STREAMLINED FORM FOR CREATING NEW EQUIPMENT */}
        {mode === 'OPTION_A' && (
          <div className="space-y-4">
            {/* New Robots */}
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase text-slate-700 flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-blue-600" /> Robots ({newRobots.length})
                </span>
                <button
                  type="button"
                  onClick={addNewRobot}
                  className="flex items-center gap-1 text-[11px] font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1 transition-all"
                >
                  <Plus className="w-3 h-3" /> Add Robot
                </button>
              </div>

              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {newRobots.map((robot, index) => (
                  <div
                    key={index}
                    className="grid grid-cols-[90px_1fr_1fr_auto] gap-2 items-center bg-white p-2.5 rounded-lg border border-slate-200"
                  >
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Robot ID *</label>
                      <input
                        type="text"
                        value={robot.id}
                        onChange={(e) => updateNewRobot(index, 'id', e.target.value)}
                        placeholder="e.g. R5"
                        className="w-full bg-slate-50 border border-slate-200 rounded px-2 py-1 text-xs text-slate-900 font-mono focus:bg-white focus:border-blue-600 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Robot Name</label>
                      <input
                        type="text"
                        value={robot.name}
                        onChange={(e) => updateNewRobot(index, 'name', e.target.value)}
                        placeholder="e.g. Robot 5"
                        className="w-full bg-slate-50 border border-slate-200 rounded px-2 py-1 text-xs text-slate-900 focus:bg-white focus:border-blue-600 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Serial Number</label>
                      <input
                        type="text"
                        value={robot.serialNumber}
                        onChange={(e) => updateNewRobot(index, 'serialNumber', e.target.value)}
                        placeholder="Defaults to ID"
                        className="w-full bg-slate-50 border border-slate-200 rounded px-2 py-1 text-xs text-slate-900 font-mono focus:bg-white focus:border-blue-600 outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeNewRobot(index)}
                      disabled={newRobots.length <= 1}
                      className={`p-1.5 rounded-lg border transition-all self-end mb-0.5 ${
                        newRobots.length <= 1
                          ? 'border-slate-200 text-slate-300 cursor-not-allowed'
                          : 'border-rose-200 text-rose-600 hover:bg-rose-50'
                      }`}
                      title="Remove robot"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* New Fixtures */}
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase text-slate-700 flex items-center gap-1.5">
                  <Box className="w-3.5 h-3.5 text-amber-600" /> Fixtures ({newFixtures.length})
                </span>
                <button
                  type="button"
                  onClick={addNewFixture}
                  className="flex items-center gap-1 text-[11px] font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1 transition-all"
                >
                  <Plus className="w-3 h-3" /> Add Fixture
                </button>
              </div>

              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {newFixtures.map((fixture, index) => (
                  <div
                    key={index}
                    className="grid grid-cols-[90px_1fr_80px_auto] gap-2 items-center bg-white p-2.5 rounded-lg border border-slate-200"
                  >
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Fixture ID *</label>
                      <input
                        type="text"
                        value={fixture.id}
                        onChange={(e) => updateNewFixture(index, 'id', e.target.value)}
                        placeholder="e.g. F5"
                        className="w-full bg-slate-50 border border-slate-200 rounded px-2 py-1 text-xs text-slate-900 font-mono focus:bg-white focus:border-amber-600 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Fixture Name</label>
                      <input
                        type="text"
                        value={fixture.name}
                        onChange={(e) => updateNewFixture(index, 'name', e.target.value)}
                        placeholder="e.g. Fixture 5"
                        className="w-full bg-slate-50 border border-slate-200 rounded px-2 py-1 text-xs text-slate-900 focus:bg-white focus:border-amber-600 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Beads</label>
                      <input
                        type="number"
                        min="1"
                        max="10"
                        value={fixture.beadCount}
                        onChange={(e) => updateNewFixture(index, 'beadCount', Number(e.target.value))}
                        className="w-full bg-slate-50 border border-slate-200 rounded px-2 py-1 text-xs text-slate-900 font-mono text-center focus:bg-white focus:border-amber-600 outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeNewFixture(index)}
                      disabled={newFixtures.length <= 1}
                      className={`p-1.5 rounded-lg border transition-all self-end mb-0.5 ${
                        newFixtures.length <= 1
                          ? 'border-slate-200 text-slate-300 cursor-not-allowed'
                          : 'border-rose-200 text-rose-600 hover:bg-rose-50'
                      }`}
                      title="Remove fixture"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ── FOOTER BAR ── */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 mt-4 border-t border-slate-100">
          <div className="text-[11px] text-slate-500 font-mono flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
            <span className="text-slate-900 font-bold">{cellId || 'CELL-??'}</span>
            <span>•</span>
            <span>
              {mode === 'OPTION_B'
                ? `${selectedRobotIds.length} robots, ${selectedFixtureIds.length} fixtures`
                : `${newRobots.length} robots, ${newFixtures.length} fixtures`}
            </span>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
            <button type="button" onClick={handleClose} className="btn-secondary text-xs py-2 px-4">
              Cancel
            </button>
            <button
              type="button"
              onClick={mode === 'OPTION_B' ? handleSaveOptionB : handleSaveOptionA}
              disabled={loading}
              className="btn-primary text-xs py-2 px-5 shadow-sm"
            >
              {loading ? (
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                  Creating Cell...
                </span>
              ) : mode === 'OPTION_B' ? (
                'Save & Link Cell'
              ) : (
                'Create & Activate Cell'
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
