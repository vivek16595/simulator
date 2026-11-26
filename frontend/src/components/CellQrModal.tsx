import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom';
import QRCode from 'qrcode';
import { Cell } from '../types';
import {
  X,
  QrCode,
  Download,
  Copy,
  Check,
  Cpu,
  Layers,
  Sparkles,
  ExternalLink,
  ShieldCheck,
  Activity,
  FileText
} from 'lucide-react';

interface CellQrModalProps {
  cell: Cell | null;
  isOpen: boolean;
  onClose: () => void;
}

export const CellQrModal: React.FC<CellQrModalProps> = ({ cell, isOpen, onClose }) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'qr' | 'summary' | 'json'>('qr');

  useEffect(() => {
    if (!cell || !isOpen) return;

    const cellPayload = {
      app: 'Panasonic Robotic Welding Simulator',
      type: 'CELL_DIAGNOSTIC_TAG',
      cellId: cell.id,
      cellName: cell.name,
      targetPartName: cell.targetPartName || 'General Automotive Component',
      status: cell.status,
      description: cell.description,
      robotCount: cell.robots?.length || 0,
      robots: cell.robots?.map((r) => ({
        id: r.id,
        name: r.name,
        serialNumber: r.controllerSerialNumber,
        model: r.model
      })),
      fixtureCount: cell.fixtures?.length || 0,
      fixtures: cell.fixtures?.map((f) => ({
        id: f.id,
        name: f.name,
        totalBeads: f.totalBeads
      })),
      programs: cell.programs?.map((p) => ({
        id: p.id,
        name: p.name,
        workpieceType: p.workpieceType
      })),
      operationStepsCount: cell.operationSequence?.length || 0,
      generatedAt: new Date().toISOString()
    };

    const qrRawText = JSON.stringify(cellPayload);

    QRCode.toDataURL(qrRawText, {
      width: 320,
      margin: 2,
      color: {
        dark: '#0f172a',
        light: '#ffffff'
      },
      errorCorrectionLevel: 'M'
    })
      .then((url) => setQrDataUrl(url))
      .catch((err) => console.error('QR Code generation failed:', err));
  }, [cell, isOpen]);

  if (!isOpen || !cell) return null;

  const downloadQrCode = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `QR-${cell.id}-${cell.name.replace(/\s+/g, '_')}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const copyDetailsToClipboard = () => {
    const summaryText = `[Panasonic Welding Cell Diagnostic Passport]
Cell ID: ${cell.id}
Cell Name: ${cell.name}
Target Part / Art Name: ${cell.targetPartName || 'General Component'}
Status: ${cell.status}
Description: ${cell.description}
Robots: ${cell.robots?.map((r) => `${r.name} (${r.controllerSerialNumber})`).join(', ') || 'None'}
Fixtures: ${cell.fixtures?.map((f) => `${f.name} [${f.totalBeads} beads]`).join(', ') || 'None'}
Programs: ${cell.programs?.map((p) => `${p.name} (${p.id})`).join(', ') || 'None'}
Timestamp: ${new Date().toLocaleString()}`;

    navigator.clipboard.writeText(summaryText).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-800 shrink-0">
              <QrCode size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-slate-900 truncate">
                  {cell.name}
                </h3>
                <span className="text-xs font-mono font-bold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                  {cell.id}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Cell Digital Passport & Diagnostic Tag
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            title="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-1 px-5 pt-3 pb-0 bg-slate-50 border-b border-slate-200 overflow-x-auto">
          {[
            { id: 'qr', label: 'QR Scan View', icon: QrCode },
            { id: 'summary', label: 'Cell Passport Details', icon: FileText },
            { id: 'json', label: 'Raw Encoded JSON', icon: ExternalLink }
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-all whitespace-nowrap ${
                  isActive
                    ? 'border-blue-600 text-blue-600 font-semibold bg-white rounded-t-lg border-t border-x border-slate-200'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Target Part Card */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-xl">⚙️</span>
              <div className="min-w-0">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold block">
                  Target Workpiece
                </span>
                <span className="text-sm font-bold text-slate-900 block truncate">
                  {cell.targetPartName || 'General Automotive Component / Standard Joint'}
                </span>
              </div>
            </div>
            <span className="text-[11px] font-mono text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded-full">
              Production Target
            </span>
          </div>

          {/* TAB 1: QR CODE VIEW */}
          {activeTab === 'qr' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-center">
              {/* QR Container */}
              <div className="flex flex-col items-center justify-center p-5 bg-slate-50 border border-slate-200 rounded-xl">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR Code for ${cell.name}`}
                    className="w-48 h-48 rounded-lg border border-slate-200 p-2 bg-white shadow-sm"
                  />
                ) : (
                  <div className="w-48 h-48 flex items-center justify-center text-slate-400 text-xs">
                    Generating QR code...
                  </div>
                )}
                <span className="text-xs text-slate-500 font-mono mt-3 flex items-center gap-1.5 font-medium">
                  <ShieldCheck size={14} className="text-emerald-600" />
                  Scan to view cell passport
                </span>
              </div>

              {/* Quick Specs */}
              <div className="space-y-2.5">
                <div className="bg-slate-50 border border-slate-200 p-3 rounded-lg">
                  <span className="text-[10px] font-mono uppercase text-slate-400 font-bold block">
                    Cell Status
                  </span>
                  <div className="flex items-center gap-2 mt-1">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        cell.status === 'Running'
                          ? 'bg-blue-600'
                          : cell.status === 'Ready' || cell.status === 'Done'
                          ? 'bg-emerald-500'
                          : cell.status === 'Faulted'
                          ? 'bg-rose-500'
                          : 'bg-slate-400'
                      }`}
                    />
                    <span className="text-xs font-bold text-slate-900">{cell.status}</span>
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 p-3 rounded-lg">
                  <span className="text-[10px] font-mono uppercase text-slate-400 font-bold block">
                    Assigned Hardware
                  </span>
                  <div className="text-xs text-slate-700 mt-1 space-y-0.5">
                    <div><strong>Robots:</strong> {cell.robots?.map((r) => r.name).join(', ') || 'None'}</div>
                    <div><strong>Fixtures:</strong> {cell.fixtures?.map((f) => f.name).join(', ') || 'None'}</div>
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 p-3 rounded-lg">
                  <span className="text-[10px] font-mono uppercase text-slate-400 font-bold block">
                    Active Recipes
                  </span>
                  <div className="text-xs text-slate-700 mt-1">
                    {cell.programs?.map((p) => p.name).join(', ') || 'Default Welding Program'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: DETAILED PASSPORT SUMMARY */}
          {activeTab === 'summary' && (
            <div className="space-y-3">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                <h4 className="text-xs font-bold uppercase text-slate-700 mb-2">Cell Specifications</h4>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-400 block text-[10px]">Identifier:</span>
                    <span className="font-mono font-bold text-slate-900">{cell.id}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Name:</span>
                    <span className="font-semibold text-slate-900">{cell.name}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Description:</span>
                    <span className="text-slate-700">{cell.description}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Target Part:</span>
                    <span className="text-slate-900 font-medium">{cell.targetPartName || '—'}</span>
                  </div>
                </div>
              </div>

              {/* Robots List */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                <h4 className="text-xs font-bold uppercase text-slate-700 mb-2">Configured Robots</h4>
                <div className="space-y-1.5">
                  {cell.robots?.map((r) => (
                    <div key={r.id} className="flex items-center justify-between bg-white border border-slate-200 p-2 rounded-lg text-xs">
                      <div>
                        <div className="font-semibold text-slate-900">{r.name}</div>
                        <div className="text-[10px] font-mono text-slate-500">{r.controllerSerialNumber} • {r.model}</div>
                      </div>
                      <span className="badge badge-ready">Ready</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: RAW JSON */}
          {activeTab === 'json' && (
            <div className="bg-slate-900 text-slate-200 p-4 rounded-xl font-mono text-xs overflow-x-auto max-h-60">
              <pre>{JSON.stringify(cell, null, 2)}</pre>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <div className="text-xs text-slate-500">
            {copied && <span className="text-emerald-600 font-medium">Copied to clipboard!</span>}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={copyDetailsToClipboard}
              className="btn-secondary text-xs py-1.5 px-3"
            >
              <Copy size={13} /> Copy Specs
            </button>
            <button
              onClick={downloadQrCode}
              disabled={!qrDataUrl}
              className="btn-primary text-xs py-1.5 px-3.5"
            >
              <Download size={13} /> Download QR PNG
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return ReactDOM.createPortal(modalContent, document.body);
};
