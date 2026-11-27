import React, { useEffect, useState } from 'react';
import { CsvFileMetadata } from '../types';
import { X, Download, FileSpreadsheet, Check, Copy } from 'lucide-react';
import { api } from '../services/api';

interface CsvModalProps {
  file: CsvFileMetadata | null;
  onClose: () => void;
}

export const CsvModal: React.FC<CsvModalProps> = ({ file, onClose }) => {
  const [content, setContent] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    if (!file) return;
    setLoading(true);
    setErrorMsg(null);
    setContent('');
    api.getCsvFileContent(file.path)
      .then((res) => setContent(res?.content ?? ''))
      .catch((err: any) => {
        setContent('');
        setErrorMsg(err?.message || 'Error loading file');
      })
      .finally(() => setLoading(false));
  }, [file]);

  if (!file) return null;

  const handleDownload = () => {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', file.fileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const lines = content.split(/\r?\n/).slice(0, 50);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-4xl border border-slate-200 p-6 relative max-h-[85vh] flex flex-col shadow-2xl rounded-2xl">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-800 border border-slate-200 flex items-center justify-center">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 font-mono tracking-tight">{file.fileName}</h3>
            <p className="text-xs text-slate-500">
              Controller: <span className="font-mono text-slate-800 font-semibold">{file.controllerSN}</span> • Format: <span className="font-semibold text-slate-800">{file.fileType}</span> • Size: {(file.sizeBytes / 1024).toFixed(1)} KB
            </p>
          </div>
        </div>

        {/* Content Viewer */}
        <div className="flex-1 bg-slate-900 text-slate-200 rounded-xl p-4 font-mono text-xs overflow-auto border border-slate-800">
          {loading ? (
            <div className="p-8 text-center text-slate-400">Loading CSV file content...</div>
          ) : errorMsg ? (
            <div className="p-4 text-rose-500 text-xs">{errorMsg}</div>
          ) : (
            <pre className="whitespace-pre overflow-x-auto leading-relaxed">
              {lines.join('\n')}
              {lines.length >= 50 && '\n\n... (preview truncated to first 50 lines)'}
            </pre>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between mt-4 pt-3 border-t border-slate-100">
          <span className="text-xs text-slate-500 truncate max-w-sm">
            Path: <span className="font-mono text-[11px] text-slate-700">{file.path}</span>
          </span>

          <div className="flex items-center gap-2">
            <button
              onClick={handleCopy}
              disabled={loading || !!errorMsg || !content}
              className="btn-secondary text-xs py-1.5 px-3 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              onClick={handleDownload}
              disabled={loading || !!errorMsg || !content}
              className="btn-primary text-xs py-1.5 px-3.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download className="w-3.5 h-3.5" /> Download CSV
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
