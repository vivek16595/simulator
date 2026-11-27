import React, { useState } from 'react';
import { useShopFloor } from '../context/ShopFloorContext';
import { Barcode, CheckCircle2, FileSpreadsheet } from 'lucide-react';
import { api } from '../services/api';
import { CsvFileMetadata } from '../types';
import { CsvModal } from '../components/CsvModal';

export const PartTraceability: React.FC = () => {
  const { cells, activeCell } = useShopFloor();
  const [barcodeInput, setBarcodeInput] = useState('BC-CHASSIS-2026-9042');
  const [selectedCellId, setSelectedCellId] = useState(activeCell?.id || 'CELL-01');
  const [scanResult, setScanResult] = useState<any | null>(null);
  const [traceData, setTraceData] = useState<any | null>(null);
  const [noWorkpieceYet, setNoWorkpieceYet] = useState(false);
  const [loading, setLoading] = useState(false);
  const [inspectFile, setInspectFile] = useState<CsvFileMetadata | null>(null);

  const handleScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcodeInput.trim()) return;

    try {
      setLoading(true);
      setTraceData(null);
      setNoWorkpieceYet(false);
      const res = await api.scanBarcode(selectedCellId, barcodeInput.trim());
      setScanResult(res);

      const cell = cells.find((c) => c.id === selectedCellId);
      const currentWorkSN = cell?.fixtures.find((f) => f.currentJobWorkSN)?.currentJobWorkSN;
      if (!currentWorkSN) {
        setNoWorkpieceYet(true);
      } else {
        const trace = await api.getTraceability(currentWorkSN);
        setTraceData(trace);
      }
    } catch (err: any) {
      alert(`Barcode Scan error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Overview Banner & Scanner */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
        <div className="flex items-center gap-2 mb-1">
          <div className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center">
            <Barcode className="w-4 h-4 text-slate-800" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">Part Traceability & Barcode Terminal</h2>
        </div>
        <p className="text-xs text-slate-500 max-w-xl">
          Simulate industrial barcode scans published over WAMP to the <code className="text-slate-800 font-mono bg-slate-100 px-1 py-0.5 rounded">/barcode</code> topic. Correlates workpieces with cell production runs and bead waveform telemetry.
        </p>

        {/* Scan Input Form */}
        <form onSubmit={handleScan} className="flex flex-col sm:flex-row items-center gap-3 mt-4 pt-4 border-t border-slate-100">
          <div className="w-full sm:w-56">
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Target Active Cell</label>
            <select
              value={selectedCellId}
              onChange={(e) => setSelectedCellId(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs text-slate-900 outline-none font-mono"
            >
              {cells.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id} ({c.name})
                </option>
              ))}
            </select>
          </div>

          <div className="flex-1 w-full">
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Workpiece Barcode Value</label>
            <div className="relative">
              <Barcode className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                placeholder="Scan or type barcode (e.g. BC-CHASSIS-2026-9042)"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900 font-mono placeholder-slate-400 focus:bg-white outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary text-xs py-2 px-4 self-end w-full sm:w-auto h-[35px] shadow-sm"
          >
            {loading ? 'Publishing...' : 'Publish Scan via WAMP'}
          </button>
        </form>
      </div>

      {/* Scan Results & Traceability Data */}
      {scanResult && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              <div>
                <h4 className="text-sm font-bold text-slate-900 tracking-tight">WAMP Publication Confirmed</h4>
                <div className="text-xs text-slate-500 font-mono">
                  Topic: <span className="text-slate-800 font-semibold">/barcode</span> • Scan ID: {scanResult.id}
                </div>
              </div>
            </div>
            <div className="text-right">
              <span className="badge badge-ready font-mono text-[10px]">
                {scanResult.publishedSuccessfully ? 'DELIVERED (WAMP)' : 'LOCAL_FALLBACK'}
              </span>
              {!scanResult.publishedSuccessfully && scanResult.reason && (
                <div className="text-[11px] text-slate-500 mt-1">
                  {scanResult.reason}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs bg-slate-50 p-3.5 rounded-lg border border-slate-100">
            <div>
              <span className="text-slate-400 text-[10px] uppercase font-bold block">Scanned Barcode</span>
              <span className="font-mono font-bold text-slate-900 text-sm mt-0.5 block">{scanResult.barcode}</span>
            </div>
            <div>
              <span className="text-slate-400 text-[10px] uppercase font-bold block">Associated Cell</span>
              <span className="font-mono text-slate-800 font-medium text-sm mt-0.5 block">{scanResult.cellId}</span>
            </div>
            <div>
              <span className="text-slate-400 text-[10px] uppercase font-bold block">Publication Timestamp</span>
              <span className="font-mono text-slate-700 text-xs mt-0.5 block">{new Date(scanResult.scannedAt.replace(' ', 'T')).toLocaleTimeString()}</span>
            </div>
          </div>

          <div className="pt-2">
            <h5 className="text-xs font-semibold uppercase text-slate-600 mb-2.5 flex items-center gap-1.5">
              <FileSpreadsheet className="w-4 h-4 text-slate-700" /> Associated Panasonic CSV Artifacts
            </h5>
            {noWorkpieceYet ? (
              <div className="p-6 text-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-slate-400 text-xs">
                No workpiece has run on this cell yet
              </div>
            ) : traceData?.associatedCsvFiles && traceData.associatedCsvFiles.length > 0 ? (
              <div className="space-y-2">
                {traceData.associatedCsvFiles.map((f: CsvFileMetadata) => (
                  <div
                    key={f.id}
                    onClick={() => setInspectFile(f)}
                    className="p-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 flex items-center justify-between cursor-pointer text-xs transition-colors shadow-sm"
                  >
                    <div className="flex items-center gap-2">
                      <FileSpreadsheet className="w-4 h-4 text-slate-500" />
                      <span className="font-mono text-slate-900 font-semibold">{f.fileName}</span>
                      <span className="badge badge-completed text-[9px]">{f.fileType}</span>
                    </div>
                    <span className="text-[11px] text-blue-600 font-medium hover:underline">Inspect File &rarr;</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-6 text-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-slate-400 text-xs">
                No CSV files found for this workpiece serial
              </div>
            )}
          </div>
        </div>
      )}

      {inspectFile && <CsvModal file={inspectFile} onClose={() => setInspectFile(null)} />}
    </div>
  );
};
