import React, { useState, useEffect } from 'react';
import { apiRequest } from '../../services/api';
import { EmployeeDetailDto, Examination } from '../../types';
import { Layers, X, CheckCircle2, Code, BookOpen } from 'lucide-react';

interface AssignExamsModalProps {
  employee: EmployeeDetailDto;
  onClose: () => void;
  onAssigned: () => void;
}

export const AssignExamsModal: React.FC<AssignExamsModalProps> = ({ employee, onClose, onAssigned }) => {
  const [exams, setExams] = useState<Examination[]>([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'ALL' | 'SELECTED'>('ALL');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [resetAttempts, setResetAttempts] = useState<boolean>(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiRequest<Examination[]>('/admin/examinations')
      .then((list) => setExams(list))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const toggleExam = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const assignedExamIds =
        mode === 'ALL'
          ? 'ALL'
          : selectedIds.length > 0
          ? selectedIds.join(',')
          : 'NONE';

      await apiRequest(`/admin/employees/${employee.id}/assign-exams`, {
        method: 'POST',
        body: JSON.stringify({
          assignedExamIds,
          resetAttempts,
          unlockLogin: resetAttempts,
        }),
      });
      onAssigned();
      onClose();
    } catch (err: any) {
      alert(`Assignment failed: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Assign / Reassign Examinations</h2>
              <p className="text-[11px] text-slate-500">
                {employee.fullName} ({employee.employeeCode})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-200/60"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode('ALL')}
              className={`p-3 rounded-xl border text-left transition ${
                mode === 'ALL'
                  ? 'bg-blue-50 border-blue-500 text-blue-900 font-bold'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <div>All Active Exams</div>
              <div className="text-[10px] font-normal text-slate-500 mt-0.5">
                Employee sees every active MCQ &amp; Pseudocode test
              </div>
            </button>
            <button
              type="button"
              onClick={() => setMode('SELECTED')}
              className={`p-3 rounded-xl border text-left transition ${
                mode === 'SELECTED'
                  ? 'bg-blue-50 border-blue-500 text-blue-900 font-bold'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <div>Specific Exams Only</div>
              <div className="text-[10px] font-normal text-slate-500 mt-0.5">
                Assign only checked tests below
              </div>
            </button>
          </div>

          {mode === 'SELECTED' && (
            <div className="space-y-2">
              <div className="font-semibold text-slate-700">Select Examinations to Assign:</div>
              {loading ? (
                <div className="p-4 text-center text-slate-400">Loading active examinations...</div>
              ) : exams.length === 0 ? (
                <div className="p-4 text-center text-slate-400">No active examinations found.</div>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {exams.map((ex) => {
                    const checked = selectedIds.includes(ex.id);
                    const isPseudo = ex.examType === 'PSEUDOCODE';
                    return (
                      <label
                        key={ex.id}
                        className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition ${
                          checked
                            ? 'bg-indigo-50/70 border-indigo-400'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center space-x-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleExam(ex.id)}
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <div>
                            <div className="font-bold text-slate-900 flex items-center space-x-1.5">
                              <span>{ex.title}</span>
                              {isPseudo ? (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[10px] font-bold inline-flex items-center space-x-1">
                                  <Code className="w-2.5 h-2.5" />
                                  <span>PSEUDOCODE</span>
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-bold inline-flex items-center space-x-1">
                                  <BookOpen className="w-2.5 h-2.5" />
                                  <span>MCQ</span>
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {ex.subject} • {ex.totalQuestions} Qs • {ex.durationMinutes} mins
                            </div>
                          </div>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400">#{ex.id}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          <label className="flex items-start space-x-3 p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 cursor-pointer">
            <input
              type="checkbox"
              checked={resetAttempts}
              onChange={(e) => setResetAttempts(e.target.checked)}
              className="mt-0.5 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
            />
            <div>
              <div className="font-bold text-amber-950">
                Reassign Exam &amp; Allow Retake (Clear Missed / Previous Attempt &amp; Unlock Login)
              </div>
              <div className="text-[11px] text-amber-800 mt-0.5">
                Use this when a student missed an exam due to an error, timeout, or technical disconnection. Clears their prior attempt for the assigned exam(s) and unlocks 1-time login.
              </div>
            </div>
          </label>
        </div>

        <div className="p-4 border-t border-slate-200 flex items-center justify-end space-x-2 bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200/60 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 transition flex items-center space-x-1.5"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : resetAttempts ? 'Reassign & Unlock Exam' : 'Save Assignments'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
