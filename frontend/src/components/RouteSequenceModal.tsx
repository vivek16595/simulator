import React, { useState, useEffect } from 'react';
import { Cell, ProductionRoute, RouteStep } from '../types';
import {
  X,
  Plus,
  MoveUp,
  MoveDown,
  Trash2,
  CheckCircle2,
  Route,
  Layers,
  ArrowRight,
  Save,
  AlertTriangle
} from 'lucide-react';
import { api } from '../services/api';

interface RouteSequenceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  cells: Cell[];
  routes: ProductionRoute[];
}

export const RouteSequenceModal: React.FC<RouteSequenceModalProps> = ({
  isOpen,
  onClose,
  onSaved,
  cells,
  routes
}) => {
  const [selectedRouteId, setSelectedRouteId] = useState<string>('');
  const [routeName, setRouteName] = useState<string>('');
  const [routeDescription, setRouteDescription] = useState<string>('');
  const [targetPartId, setTargetPartId] = useState<string>('');
  const [steps, setSteps] = useState<Array<{ cellId: string; requiredOperation: string }>>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Initialize from active route
  useEffect(() => {
    if (routes.length > 0) {
      const active = routes.find(r => r.id === selectedRouteId) || routes[0];
      setSelectedRouteId(active.id);
      setRouteName(active.name);
      setRouteDescription(active.description || '');
      setTargetPartId(active.partId || '');
      setSteps(
        active.steps.map(s => ({
          cellId: s.cellId,
          requiredOperation: s.requiredOperation || 'Automated Welding Procedure'
        }))
      );
    } else if (cells.length > 0) {
      setSelectedRouteId('');
      setRouteName('Standard Manufacturing Cell Workflow');
      setSteps(
        cells.map((c, i) => ({
          cellId: c.id,
          requiredOperation: `Stage ${i + 1}: ${c.targetPartName || c.name} Welding`
        }))
      );
    }
  }, [routes, cells, isOpen]);

  if (!isOpen) return null;

  const handleAddCell = (cellId: string) => {
    const cell = cells.find(c => c.id === cellId);
    if (!cell) return;
    setSteps(prev => [
      ...prev,
      {
        cellId: cell.id,
        requiredOperation: `Stage ${prev.length + 1}: ${cell.targetPartName || cell.name} Procedure`
      }
    ]);
  };

  const handleRemoveStep = (index: number) => {
    setSteps(prev => prev.filter((_, i) => i !== index));
  };

  const handleMove = (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === steps.length - 1) return;
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    const newSteps = [...steps];
    const temp = newSteps[index];
    newSteps[index] = newSteps[targetIdx];
    newSteps[targetIdx] = temp;
    setSteps(newSteps);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!routeName.trim()) {
      setErrorMsg('Route Name is required.');
      return;
    }

    if (steps.length === 0) {
      setErrorMsg('Route must contain at least one manufacturing cell step.');
      return;
    }

    try {
      setLoading(true);
      const formattedSteps: RouteStep[] = steps.map((s, idx) => ({
        stepNumber: idx + 1,
        cellId: s.cellId,
        requiredOperation: s.requiredOperation
      }));

      if (selectedRouteId) {
        await api.updateRoute(selectedRouteId, {
          name: routeName.trim(),
          description: routeDescription.trim(),
          partId: targetPartId.trim(),
          steps: formattedSteps
        });
        setSuccessMsg('Production route sequence updated successfully.');
      } else {
        await api.createRoute({
          name: routeName.trim(),
          description: routeDescription.trim(),
          partId: targetPartId.trim(),
          steps: formattedSteps
        });
        setSuccessMsg('New production route created successfully.');
      }
      onSaved();
      setTimeout(() => {
        onClose();
      }, 900);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-xs shadow-sm">
              <Route className="w-4 h-4 text-cyan-400" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Define Production Cell Sequence</h3>
              <p className="text-xs text-slate-500">Configure which cell receives a part after each operation is completed</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 font-medium">
              {errorMsg}
            </div>
          )}
          {successMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 font-medium">
              {successMsg}
            </div>
          )}

          {/* Route Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Route Name</label>
              <input
                type="text"
                value={routeName}
                onChange={e => setRouteName(e.target.value)}
                placeholder="e.g. Automotive Sub-Frame Route"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Target Part / Model Code</label>
              <input
                type="text"
                value={targetPartId}
                onChange={e => setTargetPartId(e.target.value)}
                placeholder="e.g. BC-CHASSIS-2026-9042"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {/* Sequential Cell List */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Manufacturing Cell Sequence ({steps.length} Steps)
              </label>
              <span className="text-[11px] text-slate-500">Auto-routes sequentially from Step 1 to Final</span>
            </div>

            <div className="space-y-2 border border-slate-200 rounded-xl p-3 bg-slate-50/50">
              {steps.map((step, idx) => {
                const cell = cells.find(c => c.id === step.cellId);
                return (
                  <div
                    key={step.cellId + idx}
                    className="flex items-center gap-3 bg-white border border-slate-200 rounded-lg p-2.5 shadow-sm"
                  >
                    <span className="w-6 h-6 rounded-full bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center font-mono font-bold text-xs shrink-0">
                      {idx + 1}
                    </span>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {cell ? cell.name : step.cellId}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400 bg-slate-100 px-1 rounded">
                          {step.cellId}
                        </span>
                      </div>
                      <input
                        type="text"
                        value={step.requiredOperation}
                        onChange={e => {
                          const val = e.target.value;
                          setSteps(prev => prev.map((s, i) => i === idx ? { ...s, requiredOperation: val } : s));
                        }}
                        placeholder="Required operation..."
                        className="w-full text-[11px] text-slate-600 bg-transparent border-b border-dashed border-slate-300 focus:border-blue-500 focus:outline-none mt-1 py-0.5"
                      />
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMove(idx, 'up')}
                        disabled={idx === 0}
                        className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 rounded"
                        title="Move Step Earlier"
                      >
                        <MoveUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMove(idx, 'down')}
                        disabled={idx === steps.length - 1}
                        className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 rounded"
                        title="Move Step Later"
                      >
                        <MoveDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveStep(idx)}
                        className="p-1 text-rose-400 hover:text-rose-700 rounded ml-1"
                        title="Remove Step"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}

              {steps.length === 0 && (
                <div className="text-center py-6 text-xs text-slate-400">
                  No steps defined yet. Add cells from below.
                </div>
              )}
            </div>
          </div>

          {/* Available Cells to Add */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">Add Connected Cell to Sequence</label>
            <div className="flex flex-wrap gap-2">
              {cells.map(cell => (
                <button
                  key={cell.id}
                  type="button"
                  onClick={() => handleAddCell(cell.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 transition-colors"
                >
                  <Plus className="w-3 h-3 text-blue-600" />
                  <span>{cell.name}</span>
                  <span className="font-mono text-[10px] text-slate-400">({cell.id})</span>
                </button>
              ))}
            </div>
          </div>

          {/* Modal Footer */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-ghost text-xs py-2 px-3"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="btn-primary text-xs py-2 px-4 flex items-center gap-1.5 shadow-sm"
            >
              <Save className="w-3.5 h-3.5" /> Save Sequence & Apply
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
