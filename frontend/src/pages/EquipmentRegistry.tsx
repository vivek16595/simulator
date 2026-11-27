import React, { useState } from 'react';
import { useShopFloor } from '../context/ShopFloorContext';
import { Cpu, Box, Plus, Lock, X } from 'lucide-react';
import { api } from '../services/api';

export const EquipmentRegistry: React.FC = () => {
  const { equipment, refreshAll } = useShopFloor();
  const [filterType, setFilterType] = useState<'ALL' | 'robot' | 'fixture'>('ALL');
  const [showAddModal, setShowAddModal] = useState(false);

  const getNextDefaultId = (type: 'robot' | 'fixture') => {
    const prefix = type === 'robot' ? 'R' : 'F';
    let n = 1;
    while (equipment.some((e) => e.id.toUpperCase() === `${prefix}${n}`)) n++;
    return `${prefix}${n}`;
  };

  const getDefaultNameForId = (type: 'robot' | 'fixture', id: string) => {
    const prefix = type === 'robot' ? 'R' : 'F';
    const label = type === 'robot' ? 'Robot' : 'Fixture';
    const m = id.trim().match(new RegExp(`^${prefix}(\\d+)$`, 'i'));
    return m ? `${label} ${parseInt(m[1], 10)}` : `${label} ${id.trim() || 1}`;
  };

  // Form State
  const [newType, setNewType] = useState<'robot' | 'fixture'>('robot');
  const [newId, setNewId] = useState('');
  const [newName, setNewName] = useState('');
  const [nameEdited, setNameEdited] = useState(false);
  const [newModel, setNewModel] = useState('Panasonic TL-1800');
  const [newSerial, setNewSerial] = useState('');
  const [serialEdited, setSerialEdited] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const openAddModal = () => {
    const defaultId = getNextDefaultId('robot');
    setNewType('robot');
    setNewId(defaultId);
    setNewName(getDefaultNameForId('robot', defaultId));
    setNameEdited(false);
    setNewModel('Panasonic TL-1800');
    setNewSerial(defaultId);
    setSerialEdited(false);
    setErrorMsg(null);
    setShowAddModal(true);
  };

  const filtered = equipment.filter((e) => filterType === 'ALL' || e.type === filterType);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      setErrorMsg(null);
      const trimmedId = newId.trim();
      const finalSerial = newType === 'robot' ? (newSerial.trim() || trimmedId) : undefined;
      await api.registerEquipment({
        id: trimmedId,
        type: newType,
        name: newName.trim() || getDefaultNameForId(newType, trimmedId),
        model: newModel,
        controllerSerialNumber: finalSerial,
        currentCellId: null,
        availability: 'Available'
      });
      setShowAddModal(false);
      refreshAll();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center">
              <Cpu className="w-4 h-4 text-slate-800" />
            </div>
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">Equipment Registry</h2>
          </div>
          <p className="text-xs text-slate-500 max-w-xl">
            Central registry of physical articulated robots, welding controllers, and tooling fixtures. Hardware reservation locks prevent conflicting simultaneous cell execution.
          </p>
        </div>

        <button
          onClick={openAddModal}
          className="btn-primary text-xs py-2 px-4 shadow-sm whitespace-nowrap self-start sm:self-center"
        >
          <Plus className="w-3.5 h-3.5" /> Register Equipment
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => setFilterType('ALL')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
            filterType === 'ALL'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          All Equipment ({equipment.length})
        </button>
        <button
          onClick={() => setFilterType('robot')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
            filterType === 'robot'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          Robots ({equipment.filter((e) => e.type === 'robot').length})
        </button>
        <button
          onClick={() => setFilterType('fixture')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
            filterType === 'fixture'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          Fixtures ({equipment.filter((e) => e.type === 'fixture').length})
        </button>
      </div>

      {/* Equipment Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr>
                <th>Equipment ID</th>
                <th>Type</th>
                <th>Name & Model</th>
                <th>Controller Serial Number</th>
                <th>Current Cell Assignment</th>
                <th>Availability</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                  <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                    {item.id}
                  </td>
                  <td className="py-3.5 px-4">
                    <span className="flex items-center gap-1.5 font-medium text-slate-700">
                      {item.type === 'robot' ? (
                        <Cpu className="w-3.5 h-3.5 text-blue-600" />
                      ) : (
                        <Box className="w-3.5 h-3.5 text-amber-600" />
                      )}
                      <span className="capitalize">{item.type}</span>
                    </span>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="font-semibold text-slate-900">{item.name}</div>
                    <div className="text-[11px] text-slate-500 font-mono">{item.model || 'Standard'}</div>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-slate-700">
                    {item.controllerSerialNumber || 'N/A (Tooling Table)'}
                  </td>
                  <td className="py-3.5 px-4 font-mono">
                    {item.currentCellId ? (
                      <span className="text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 font-medium">
                        {item.currentCellId}
                      </span>
                    ) : (
                      <span className="text-slate-400">Unassigned (Pool)</span>
                    )}
                  </td>
                  <td className="py-3.5 px-4">
                    <span
                      className={`badge ${
                        item.availability === 'Available'
                          ? 'badge-ready'
                          : item.availability === 'InUse'
                          ? 'badge-running'
                          : 'badge-faulted'
                      }`}
                    >
                      {item.availability === 'InUse' && <Lock className="w-3 h-3" />}
                      {item.availability}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Equipment Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md border border-slate-200 p-6 relative shadow-2xl rounded-2xl">
            <button
              onClick={() => setShowAddModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-base font-bold text-slate-900 mb-1">Register Hardware Item</h3>
            <p className="text-xs text-slate-500 mb-4">
              Add a new physical robot or fixture to the shop-floor equipment pool.
            </p>

            {errorMsg && (
              <div className="p-2.5 mb-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleRegister} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 font-medium mb-1">Equipment Type</label>
                <select
                  value={newType}
                  onChange={(e) => {
                    const nextType = e.target.value as 'robot' | 'fixture';
                    setNewType(nextType);
                    const nextId = getNextDefaultId(nextType);
                    setNewId(nextId);
                    if (!nameEdited) setNewName(getDefaultNameForId(nextType, nextId));
                    if (!serialEdited) setNewSerial(nextId);
                  }}
                  className="w-full bg-white border border-slate-200 rounded-lg p-2 text-slate-900 outline-none"
                >
                  <option value="robot">Robotic Articulated Arm</option>
                  <option value="fixture">Tooling Fixture / Positioner</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-medium mb-1">
                  {newType === 'robot' ? 'Robot ID *' : 'Fixture ID *'}
                </label>
                <input
                  type="text"
                  value={newId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewId(val);
                    if (!nameEdited) setNewName(getDefaultNameForId(newType, val));
                    if (!serialEdited) setNewSerial(val);
                  }}
                  placeholder={newType === 'robot' ? 'e.g. R5' : 'e.g. F5'}
                  className="w-full bg-white border border-slate-200 rounded-lg p-2 text-slate-900 font-mono outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-medium mb-1">Name</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    setNameEdited(true);
                  }}
                  placeholder={newType === 'robot' ? 'e.g. Robot 5' : 'e.g. Fixture 5'}
                  className="w-full bg-white border border-slate-200 rounded-lg p-2 text-slate-900 outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-medium mb-1">Model Specification</label>
                <input
                  type="text"
                  value={newModel}
                  onChange={(e) => setNewModel(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-lg p-2 text-slate-900 outline-none"
                />
              </div>

              {newType === 'robot' && (
                <div>
                  <label className="block text-slate-700 font-medium mb-1">Controller Serial Number *</label>
                  <input
                    type="text"
                    value={newSerial}
                    onChange={(e) => {
                      setNewSerial(e.target.value);
                      setSerialEdited(true);
                    }}
                    className="w-full bg-white border border-slate-200 rounded-lg p-2 text-slate-900 font-mono outline-none"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="btn-secondary text-xs"
                >
                  Cancel
                </button>
                <button type="submit" disabled={loading} className="btn-primary text-xs">
                  {loading ? 'Registering...' : 'Register Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
