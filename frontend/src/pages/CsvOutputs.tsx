import React, { useState } from 'react';
import { useShopFloor } from '../context/ShopFloorContext';
import { CsvFileMetadata } from '../types';
import { CsvModal } from '../components/CsvModal';
import { FileSpreadsheet, Eye, Search } from 'lucide-react';

export const CsvOutputs: React.FC = () => {
  const { csvFiles } = useShopFloor();
  const [inspectFile, setInspectFile] = useState<CsvFileMetadata | null>(null);
  const [filterType, setFilterType] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');

  const formatTimestamp = (val?: string): string => {
    if (!val) return '-';
    const d = new Date(val.replace(' ', 'T'));
    return Number.isNaN(d.getTime()) ? val : d.toLocaleTimeString();
  };

  const filtered = csvFiles.filter((f) => {
    const matchesType = filterType === 'ALL' || f.fileType === filterType;
    const matchesSearch =
      f.fileName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      f.controllerSN.toLowerCase().includes(searchTerm.toLowerCase()) ||
      f.cellId.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesType && matchesSearch;
  });

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
        <div className="flex items-center gap-2 mb-1">
          <div className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center">
            <FileSpreadsheet className="w-4 h-4 text-slate-800" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">Panasonic Controller CSV Outputs</h2>
        </div>
        <p className="text-xs text-slate-500 max-w-2xl">
          Directory root: <code className="text-slate-800 font-mono bg-slate-100 px-1 py-0.5 rounded">backend/data/csv-output/&lt;controllerSN&gt;/</code>.
          Preserves original Panasonic byte layouts, daily append logs (WELDEVLOG, OPREVLOG), and exact 8-line header Waveform files (100 ms sampling).
        </p>

        {/* Search and Filters */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-4 pt-4 border-t border-slate-100">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search by file name or controller..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:bg-white outline-none font-mono"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto">
            {['ALL', 'WELDEVLOG', 'OPREVLOG', 'WAVEFORM'].map((t) => (
              <button
                key={t}
                onClick={() => setFilterType(t)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  filterType === t
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* CSV Files Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr>
                <th>Generated File Name</th>
                <th>Log Format</th>
                <th>Controller SN</th>
                <th>Cell Context</th>
                <th>WorkSN / Bead</th>
                <th>File Size</th>
                <th>Timestamp</th>
                <th className="text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    No CSV output files recorded yet. Run a cell weld to generate Panasonic controller files.
                  </td>
                </tr>
              ) : (
                filtered.map((file) => (
                  <tr key={file.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                      <div className="flex items-center gap-2">
                        <FileSpreadsheet className="w-4 h-4 text-slate-400 shrink-0" />
                        {file.fileName}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`badge ${
                          file.fileType === 'WAVEFORM'
                            ? 'badge-ready'
                            : file.fileType === 'WELDEVLOG'
                            ? 'badge-completed'
                            : 'badge-draft'
                        }`}
                      >
                        {file.fileType}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-700 font-medium">{file.controllerSN}</td>
                    <td className="py-3.5 px-4 font-mono text-slate-900">{file.cellId}</td>
                    <td className="py-3.5 px-4 font-mono text-slate-500">
                      {file.workSN ? `${file.workSN} (Bead #${file.beadNumber || 1})` : 'Controller Event'}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-500">
                      {(file.sizeBytes / 1024).toFixed(1)} KB
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-500">
                      {formatTimestamp(file.createdAt)}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={() => setInspectFile(file)}
                        className="btn-secondary text-xs py-1 px-2.5 inline-flex items-center gap-1"
                      >
                        <Eye className="w-3 h-3 text-slate-500" /> View
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {inspectFile && <CsvModal file={inspectFile} onClose={() => setInspectFile(null)} />}
    </div>
  );
};
