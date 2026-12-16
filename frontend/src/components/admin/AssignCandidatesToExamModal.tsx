import React, { useMemo, useState } from 'react';
import { Check, Search, Users, X } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { EmployeeDetailDto, Examination } from '../../types';

interface Props {
  exam: Examination;
  candidates: EmployeeDetailDto[];
  onClose: () => void;
  onAssigned: () => void;
}

const isGroupTwo = (candidate: EmployeeDetailDto) =>
  /vvit|bmsit/i.test(`${candidate.designation || ''} ${candidate.department || ''}`);

const hasExamAccess = (candidate: EmployeeDetailDto, examId: number) => {
  const assigned = (candidate.assignedExamIds || 'NONE').trim();
  return assigned.toUpperCase() === 'ALL' || assigned.split(',').some((id) => Number(id.trim()) === examId);
};

export const AssignCandidatesToExamModal: React.FC<Props> = ({ exam, candidates, onClose, onAssigned }) => {
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [query, setQuery] = useState('');
  const [replaceAssignments, setReplaceAssignments] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const groupOne = useMemo(() => candidates.filter((candidate) => !isGroupTwo(candidate)), [candidates]);
  const groupTwo = useMemo(() => candidates.filter(isGroupTwo), [candidates]);
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return candidates.filter((candidate) => !normalized ||
      `${candidate.fullName} ${candidate.email} ${candidate.employeeCode} ${candidate.department} ${candidate.designation}`.toLowerCase().includes(normalized));
  }, [candidates, query]);
  const alreadyAssigned = candidates.filter((candidate) => hasExamAccess(candidate, exam.id)).length;

  const choose = (ids: number[]) => setSelectedIds(Array.from(new Set(ids)));
  const toggle = (id: number) => setSelectedIds((current) => current.includes(id)
    ? current.filter((candidateId) => candidateId !== id)
    : [...current, id]);

  const submit = async () => {
    if (!selectedIds.length) {
      setError('Select a batch or at least one candidate.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await apiRequest(`/admin/examinations/${exam.id}/assign-candidates`, {
        method: 'POST',
        body: JSON.stringify({ employeeIds: selectedIds, replaceAssignments }),
      });
      onAssigned();
      onClose();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Assignment failed.';
      setError(message.includes('404')
        ? `The exam or assignment route was not found. Refresh the page; if this backend was already running, restart it to load the new route. (${message})`
        : message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="exam-candidate-title" className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <header className="flex items-start justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id="exam-candidate-title" className="text-base font-semibold text-slate-900">Assign candidates</h2>
            <p className="mt-1 text-sm text-slate-600">{exam.title} <span className="text-slate-400">· {exam.code}</span></p>
            <p className="mt-1 text-xs text-slate-500">{alreadyAssigned} of {candidates.length} candidates currently have access.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
        </header>

        <div className="space-y-4 overflow-y-auto p-5">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Choose a batch or select candidates</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button type="button" onClick={() => choose(candidates.map((candidate) => candidate.id))} className="rounded-lg border border-slate-200 px-3 py-2.5 text-left hover:border-blue-400 hover:bg-blue-50">
                <span className="block text-sm font-medium text-slate-800">All candidates</span><span className="text-xs text-slate-500">{candidates.length} total</span>
              </button>
              <button type="button" onClick={() => choose(groupOne.map((candidate) => candidate.id))} className="rounded-lg border border-slate-200 px-3 py-2.5 text-left hover:border-blue-400 hover:bg-blue-50">
                <span className="block text-sm font-medium text-slate-800">Group 1 · Shortlisted</span><span className="text-xs text-slate-500">{groupOne.length} candidates</span>
              </button>
              <button type="button" onClick={() => choose(groupTwo.map((candidate) => candidate.id))} className="rounded-lg border border-slate-200 px-3 py-2.5 text-left hover:border-blue-400 hover:bg-blue-50">
                <span className="block text-sm font-medium text-slate-800">Group 2 · VVIT &amp; BMSIT</span><span className="text-xs text-slate-500">{groupTwo.length} candidates</span>
              </button>
            </div>
          </div>

          <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3 text-sm text-slate-700">
            <input type="checkbox" checked={replaceAssignments} onChange={(event) => setReplaceAssignments(event.target.checked)} className="mt-0.5 rounded border-slate-300 text-blue-600" />
            <span><strong className="font-medium">Replace each selected candidate’s exam access</strong><span className="mt-0.5 block text-xs text-slate-500">Leave off to add this exam and preserve their other assigned exams. Candidates with access to all exams keep that access unless replacement is selected.</span></span>
          </label>

          <div>
            <div className="relative mb-2">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find an individual by name, email, or ID" className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-500" />
            </div>
            <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200">
              {filtered.length ? filtered.map((candidate) => (
                <label key={candidate.id} className="flex cursor-pointer items-center gap-3 border-b border-slate-100 px-3 py-2.5 last:border-0 hover:bg-slate-50">
                  <input type="checkbox" checked={selectedIds.includes(candidate.id)} onChange={() => toggle(candidate.id)} className="rounded border-slate-300 text-blue-600" />
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-slate-800">{candidate.fullName}</span><span className="block truncate text-xs text-slate-500">{candidate.email} · {candidate.employeeCode}</span></span>
                  <span className="shrink-0 text-[11px] text-slate-500">{hasExamAccess(candidate, exam.id) ? 'Already assigned' : 'Not assigned'}</span>
                </label>
              )) : <p className="px-3 py-6 text-center text-sm text-slate-500">No matching candidates.</p>}
            </div>
          </div>

          {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
        </div>

        <footer className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3">
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-600"><Users className="h-4 w-4" />{selectedIds.length} selected</span>
          <div className="flex gap-2"><button type="button" onClick={onClose} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">Cancel</button><button type="button" disabled={saving || !selectedIds.length} onClick={() => void submit()} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"><Check className="h-4 w-4" />{saving ? 'Saving…' : 'Save access'}</button></div>
        </footer>
      </section>
    </div>
  );
};
