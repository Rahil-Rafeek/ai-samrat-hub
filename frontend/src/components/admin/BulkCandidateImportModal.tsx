import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { apiRequest, downloadBlob } from '../../services/api';

interface ImportRow {
  rowNumber: number;
  fullName: string;
  email: string;
  department: string;
  designation: string;
  phone: string;
  error: string;
}

interface ImportPreview {
  totalRows: number;
  validRows: number;
  errorRows: number;
  canImport: boolean;
  rows: ImportRow[];
}

interface Props {
  onClose: () => void;
  onImportComplete: () => void;
}

export const BulkCandidateImportModal: React.FC<Props> = ({ onClose, onImportComplete }) => {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submitFile = async (mode: 'preview' | 'import') => {
    if (!file) {
      setError('Select a CSV or XLSX file first.');
      return;
    }
    setLoading(true);
    setError(null);
    const body = new FormData();
    body.append('file', file);
    try {
      if (mode === 'preview') {
        setPreview(await apiRequest<ImportPreview>('/admin/employees/import-preview', { method: 'POST', body }));
      } else {
        const result = await apiRequest<{ importedCount: number; message: string }>('/admin/employees/import', { method: 'POST', body });
        window.alert(result.message || `Created ${result.importedCount} candidate accounts and sent activation invitations.`);
        onImportComplete();
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The request could not be completed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="candidate-import-title" className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <header className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-3"><FileSpreadsheet className="h-5 w-5 text-blue-700" /><div><h2 id="candidate-import-title" className="text-base font-semibold text-slate-900">Import candidates</h2><p className="mt-0.5 text-sm text-slate-600">Validate a roster before creating accounts and sending activation invitations.</p></div></div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-2 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
        </header>

        <div className="space-y-4 overflow-y-auto p-5">
          <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 flex-1">
              <label htmlFor="candidate-import-file" className="mb-1.5 block text-sm font-medium text-slate-800">Candidate roster (.csv or .xlsx)</label>
              <input id="candidate-import-file" type="file" accept=".csv,.xlsx" onChange={(event) => { setFile(event.target.files?.[0] || null); setPreview(null); setError(null); }} className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-white file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700 file:ring-1 file:ring-slate-300 hover:file:bg-slate-100" />
              <p className="mt-1.5 text-xs text-slate-500">The importer detects common name and email headers (or infers those columns from the data). Other recognized details such as department, branch, group, course, and phone are optional. Maximum 1,000 records and 5 MB.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void downloadBlob('/admin/employees/import-template', 'assessment-candidate-import-template.xlsx')} className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"><Download className="h-4 w-4" /> Template</button>
              <button type="button" onClick={() => void submitFile('preview')} disabled={loading || !file} className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"><Upload className="h-4 w-4" />{loading ? 'Checking…' : 'Validate file'}</button>
            </div>
          </div>

          {error && <div role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">{error}</div>}

          {preview && <>
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-lg border border-slate-200 p-3"><p className="text-xs text-slate-500">Candidate rows</p><p className="mt-1 text-xl font-semibold text-slate-900">{preview.totalRows}</p></div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3"><p className="text-xs text-emerald-800">Ready</p><p className="mt-1 text-xl font-semibold text-emerald-900">{preview.validRows}</p></div>
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-3"><p className="text-xs text-rose-800">Needs correction</p><p className="mt-1 text-xl font-semibold text-rose-900">{preview.errorRows}</p></div>
            </div>

            {preview.canImport && <div className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /><span>All rows passed validation. Importing creates pending accounts and sends activation invitations.</span></div>}
            {preview.rows.length > 0 && preview.rows.every((row) => !row.email?.trim()) && <div role="alert" className="flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>The file has candidate names, but its email cells are empty. Email addresses cannot be inferred from names. Use the roster file with populated “Email ID (Login)” values, or fill the Email column before importing.</span></div>}
            {!preview.canImport && <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>Correct the listed errors in the file and validate it again. Nothing has been imported.</span></div>}

            <div className="max-h-[42vh] overflow-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[1050px] text-left text-sm">
                <thead className="sticky top-0 bg-slate-50 text-xs font-semibold uppercase text-slate-600"><tr><th className="px-3 py-2.5">Row</th><th className="px-3 py-2.5">Candidate</th><th className="px-3 py-2.5">Email</th><th className="px-3 py-2.5">Department / Branch</th><th className="px-3 py-2.5">Designation / Group</th><th className="px-3 py-2.5">Phone</th><th className="px-3 py-2.5">Validation</th></tr></thead>
                <tbody className="divide-y divide-slate-100">{preview.rows.map((row) => <tr key={row.rowNumber} className={row.error ? 'bg-rose-50/60' : ''}><td className="px-3 py-2.5 text-slate-500">{row.rowNumber}</td><td className="px-3 py-2.5 font-medium text-slate-900">{row.fullName || '—'}</td><td className="px-3 py-2.5 text-slate-700">{row.email || '—'}</td><td className="px-3 py-2.5 text-slate-700">{row.department || '—'}</td><td className="px-3 py-2.5 text-slate-700">{row.designation || '—'}</td><td className="px-3 py-2.5 text-slate-700">{row.phone || '—'}</td><td className={`px-3 py-2.5 ${row.error ? 'text-rose-800' : 'text-emerald-800'}`}>{row.error || 'Ready'}</td></tr>)}</tbody>
              </table>
            </div>
          </>}
        </div>

        <footer className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4">
          <button type="button" onClick={onClose} className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700">Close</button>
          {preview?.canImport && <button type="button" onClick={() => void submitFile('import')} disabled={loading} className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">{loading ? 'Importing…' : `Import ${preview.validRows} candidates`}</button>}
        </footer>
      </section>
    </div>
  );
};
