import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  ExternalLink,
  Link2,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../../services/api';
import { IntakeField, IntakeFieldType, IntakeFormConfig, IntakeSubmission } from '../../types';

interface BulkIntakeModalProps {
  onClose: () => void;
  onApproved: () => void;
}

const DEFAULT_FIELDS: IntakeField[] = [
  { key: 'fullName', label: 'Full Name', type: 'text', required: true },
  { key: 'email', label: 'Email Address', type: 'email', required: true },
  { key: 'department', label: 'Department', type: 'text', required: false },
  { key: 'designation', label: 'Designation / Batch', type: 'text', required: false },
  { key: 'phone', label: 'Phone Number', type: 'tel', required: false },
];

const FIELD_TYPE_OPTIONS: Array<{ value: IntakeFieldType; label: string }> = [
  { value: 'text', label: 'Short Text' },
  { value: 'email', label: 'Email' },
  { value: 'tel', label: 'Phone' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'textarea', label: 'Long Text' },
  { value: 'select', label: 'Dropdown' },
];

function slugifyKey(label: string, index: number): string {
  const cleaned = label
    .trim()
    .replace(/[^A-Za-z0-9]+(.)/g, (_, chr: string) => chr.toUpperCase())
    .replace(/[^A-Za-z0-9_]/g, '');
  const base = cleaned && /^[A-Za-z]/.test(cleaned) ? cleaned : `field_${cleaned || index + 1}`;
  return base.slice(0, 38);
}

function formatReceivedAt(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return iso;
  }
}

export const BulkIntakeModal: React.FC<BulkIntakeModalProps> = ({ onClose, onApproved }) => {
  const [subTab, setSubTab] = useState<'submissions' | 'form'>('submissions');
  const [hasForm, setHasForm] = useState(false);
  const [form, setForm] = useState<IntakeFormConfig>({
    title: 'Candidate Registration Form',
    description: 'Please enter your details below to register for upcoming assessments.',
    fields: DEFAULT_FIELDS,
    active: true,
  });
  const [submissions, setSubmissions] = useState<IntakeSubmission[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const [loading, setLoading] = useState(true);
  const [savingForm, setSavingForm] = useState(false);
  const [processingAction, setProcessingAction] = useState<'approve' | 'reject' | 'regen' | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const shareUrl = useMemo(() => {
    if (!form.publicToken || typeof window === 'undefined') return '';
    return `${window.location.origin}/intake/${form.publicToken}`;
  }, [form.publicToken]);

  const loadData = async (initial = false) => {
    setLoading(true);
    try {
      const [formRes, subRes] = await Promise.all([
        apiRequest<{ hasForm: boolean; form: Partial<IntakeFormConfig> }>('/admin/intake/form'),
        apiRequest<IntakeSubmission[]>('/admin/intake/submissions'),
      ]);
      setHasForm(formRes.hasForm);
      if (formRes.hasForm && formRes.form) {
        setForm({
          id: formRes.form.id,
          publicToken: formRes.form.publicToken,
          title: formRes.form.title || 'Candidate Registration Form',
          description: formRes.form.description || '',
          fields:
            Array.isArray(formRes.form.fields) && formRes.form.fields.length >= 2
              ? formRes.form.fields
              : DEFAULT_FIELDS,
          active: Boolean(formRes.form.active),
        });
      } else if (initial) {
        setSubTab('form');
      }
      setSubmissions(subRes);
      setSelectedIds((prev) => prev.filter((id) => subRes.some((s) => s.id === id)));
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load bulk import data.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData(true);
  }, []);

  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return submissions;
    return submissions.filter((s) => {
      const answerValues = Object.values(s.answers || {})
        .map((v) => String(v ?? '').toLowerCase())
        .join(' ');
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        String(s.id).includes(q) ||
        answerValues.includes(q)
      );
    });
  }, [submissions, searchQuery]);

  const cleanVisibleSubmissions = useMemo(
    () => filteredSubmissions.filter((s) => !s.issue),
    [filteredSubmissions]
  );

  const dynamicColumns = useMemo(() => {
    const cols: Array<{ key: string; label: string }> = [];
    const seen = new Set<string>(['fullName', 'email']);
    form.fields.forEach((f) => {
      if (!seen.has(f.key)) {
        seen.add(f.key);
        cols.push({ key: f.key, label: f.label });
      }
    });
    submissions.forEach((s) => {
      Object.keys(s.answers || {}).forEach((k) => {
        if (!seen.has(k)) {
          seen.add(k);
          cols.push({ key: k, label: k });
        }
      });
    });
    return cols;
  }, [form.fields, submissions]);

  const allVisibleSelected =
    filteredSubmissions.length > 0 &&
    filteredSubmissions.every((s) => selectedIds.includes(s.id));

  const toggleSelectAllVisible = (checked: boolean) => {
    if (checked) {
      setSelectedIds((prev) =>
        Array.from(new Set([...prev, ...filteredSubmissions.map((s) => s.id)]))
      );
    } else {
      const visibleIds = new Set(filteredSubmissions.map((s) => s.id));
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.has(id)));
    }
  };

  const selectAllWithoutIssues = () => {
    setSelectedIds(cleanVisibleSubmissions.map((s) => s.id));
  };

  const handleCopyUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      setNotice({ type: 'error', text: 'Could not copy link automatically. Copy it from the box.' });
    }
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setSavingForm(true);
    try {
      const normalizedFields = form.fields.map((field, index) => ({
        key:
          field.key === 'fullName' || field.key === 'email'
            ? field.key
            : field.key.trim() || slugifyKey(field.label, index),
        label: field.label.trim(),
        type: field.key === 'email' ? 'email' : field.type,
        required: field.key === 'fullName' || field.key === 'email' ? true : field.required,
        ...(field.type === 'select' ? { options: field.options || [] } : {}),
      }));

      const res = await apiRequest<{ hasForm: boolean; form: IntakeFormConfig }>(
        '/admin/intake/form',
        {
          method: 'PUT',
          body: JSON.stringify({
            title: form.title,
            description: form.description,
            active: form.active,
            fields: normalizedFields,
          }),
        }
      );
      setHasForm(true);
      setForm(res.form);
      setNotice({
        type: 'success',
        text: 'Form saved! Share the generated URL with candidates to collect responses.',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save form.',
      });
    } finally {
      setSavingForm(false);
    }
  };

  const handleRegenerateToken = async () => {
    if (!window.confirm('Generate a new share URL? The previous link will stop working immediately.')) {
      return;
    }
    setNotice(null);
    setProcessingAction('regen');
    try {
      const res = await apiRequest<{ hasForm: boolean; form: IntakeFormConfig }>(
        '/admin/intake/form/regenerate-token',
        { method: 'POST' }
      );
      setForm(res.form);
      setNotice({ type: 'success', text: 'New shareable form URL generated.' });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not regenerate form URL.',
      });
    } finally {
      setProcessingAction(null);
    }
  };

  const handleApproveSelected = async () => {
    if (selectedIds.length === 0) return;
    setNotice(null);
    setProcessingAction('approve');
    try {
      const res = await apiRequest<{ approvedCount: number; message: string }>(
        '/admin/intake/submissions/approve',
        {
          method: 'POST',
          body: JSON.stringify({ ids: selectedIds }),
        }
      );
      setSelectedIds([]);
      setNotice({
        type: 'success',
        text: res.message || `Approved ${res.approvedCount} candidate(s) and stored them in the database.`,
      });
      await loadData(false);
      onApproved();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to approve selected candidates.',
      });
    } finally {
      setProcessingAction(null);
    }
  };

  const handleRejectSelected = async () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`Reject and remove ${selectedIds.length} selected submission(s) from the pending queue?`)) {
      return;
    }
    setNotice(null);
    setProcessingAction('reject');
    try {
      const res = await apiRequest<{ rejectedCount: number; message: string }>(
        '/admin/intake/submissions/reject',
        {
          method: 'POST',
          body: JSON.stringify({ ids: selectedIds }),
        }
      );
      setSelectedIds([]);
      setNotice({
        type: 'success',
        text: res.message || `Rejected ${res.rejectedCount} submission(s).`,
      });
      await loadData(false);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to reject selected submissions.',
      });
    } finally {
      setProcessingAction(null);
    }
  };

  const updateField = (index: number, patch: Partial<IntakeField>) => {
    setForm((prev) => ({
      ...prev,
      fields: prev.fields.map((f, i) => (i === index ? { ...f, ...patch } : f)),
    }));
  };

  const addField = () => {
    if (form.fields.length >= 25) return;
    const nextIdx = form.fields.length + 1;
    let candidateKey = `customField${nextIdx}`;
    const existingKeys = new Set(form.fields.map((f) => f.key));
    let counter = nextIdx;
    while (existingKeys.has(candidateKey)) {
      counter++;
      candidateKey = `customField${counter}`;
    }
    setForm((prev) => ({
      ...prev,
      fields: [
        ...prev.fields,
        { key: candidateKey, label: `Custom Field ${nextIdx}`, type: 'text', required: false },
      ],
    }));
  };

  const moveField = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= form.fields.length) return;
    setForm((prev) => {
      const next = [...prev.fields];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return { ...prev, fields: next };
    });
  };

  const removeField = (index: number) => {
    const target = form.fields[index];
    if (target.key === 'fullName' || target.key === 'email') return;
    setForm((prev) => ({
      ...prev,
      fields: prev.fields.filter((_, i) => i !== index),
    }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-import-modal-title"
        className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700">
              <ClipboardList className="h-5 w-5" />
            </div>
            <div>
              <h2 id="bulk-import-modal-title" className="text-base font-bold text-slate-900">
                Bulk Import — Shared Intake Form &amp; Approvals
              </h2>
              <p className="text-xs text-slate-600">
                Create and manage a shareable registration form. Submissions are saved to the database only after your approval.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setSubTab('submissions')}
                className={`rounded-lg px-3 py-1.5 transition ${
                  subTab === 'submissions'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Pending Approvals ({submissions.length})
              </button>
              <button
                type="button"
                onClick={() => setSubTab('form')}
                className={`rounded-lg px-3 py-1.5 transition ${
                  subTab === 'form'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Manage Form &amp; Share URL
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-200/70 hover:text-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Shareable Link Banner */}
        {hasForm && shareUrl && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-indigo-50/50 px-6 py-2.5 text-xs">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Link2 className="h-4 w-4 shrink-0 text-indigo-600" />
              <span className="font-semibold text-slate-700 shrink-0">Shareable Form URL:</span>
              <input
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.target.select()}
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] text-slate-700"
              />
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                  form.active
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-amber-200 bg-amber-50 text-amber-700'
                }`}
              >
                {form.active ? 'ACTIVE' : 'PAUSED'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
              >
                {copiedUrl ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedUrl ? 'Copied' : 'Copy URL'}</span>
              </button>
              <a
                href={shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Open Form</span>
              </a>
            </div>
          </div>
        )}

        {/* Notice Banner */}
        {notice && (
          <div className="px-6 pt-4">
            <div
              role="alert"
              className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-medium ${
                notice.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              <div className="flex items-center gap-2">
                {notice.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                )}
                <span>{notice.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="ml-3 text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="py-16 text-center text-sm text-slate-500">
              Loading bulk import workspace...
            </div>
          ) : subTab === 'submissions' ? (
            <div className="space-y-4">
              {!hasForm && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                  <span>
                    You have not created a shareable form yet. Configure your form fields first to generate a shareable URL.
                  </span>
                  <button
                    type="button"
                    onClick={() => setSubTab('form')}
                    className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
                  >
                    Create Form
                  </button>
                </div>
              )}

              {/* Action Toolbar (matching reference screenshot) */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={(e) => toggleSelectAllVisible(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>{selectedIds.length} selected</span>
                  </label>

                  <button
                    type="button"
                    onClick={selectAllWithoutIssues}
                    disabled={cleanVisibleSubmissions.length === 0}
                    className="text-xs font-semibold text-slate-700 hover:text-indigo-700 disabled:opacity-40"
                  >
                    Select all without issues ({cleanVisibleSubmissions.length})
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleApproveSelected()}
                    disabled={selectedIds.length === 0 || processingAction !== null}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>
                      {processingAction === 'approve'
                        ? 'Approving...'
                        : 'Approve selected'}
                    </span>
                  </button>

                  {selectedIds.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleRejectSelected()}
                        disabled={processingAction !== null}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{processingAction === 'reject' ? 'Rejecting...' : 'Reject selected'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedIds([])}
                        className="text-xs font-medium text-slate-500 hover:text-slate-800"
                      >
                        Clear
                      </button>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void loadData(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Refresh</span>
                </button>
              </div>

              {/* Search Input */}
              <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                <Search className="h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, e-mail or reference..."
                  className="w-full bg-transparent text-xs text-slate-800 placeholder-slate-400 focus:outline-none"
                />
              </div>

              {/* Submissions Table */}
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full min-w-[780px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="w-10 p-3.5">
                        <input
                          aria-label="Select all visible submissions"
                          type="checkbox"
                          checked={allVisibleSelected}
                          onChange={(e) => toggleSelectAllVisible(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                      </th>
                      <th className="p-3.5">Name</th>
                      {dynamicColumns.map((col) => (
                        <th key={col.key} className="p-3.5">
                          {col.label}
                        </th>
                      ))}
                      <th className="p-3.5">Received</th>
                      <th className="p-3.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {filteredSubmissions.length === 0 ? (
                      <tr>
                        <td
                          colSpan={dynamicColumns.length + 4}
                          className="p-10 text-center text-slate-500"
                        >
                          {searchQuery
                            ? 'No pending submissions match your search.'
                            : 'No pending submissions yet. Share your form URL to collect candidate details.'}
                        </td>
                      </tr>
                    ) : (
                      filteredSubmissions.map((item) => {
                        const checked = selectedIds.includes(item.id);
                        return (
                          <tr
                            key={item.id}
                            className={`transition ${
                              checked ? 'bg-indigo-50/40' : 'hover:bg-slate-50/80'
                            }`}
                          >
                            <td className="p-3.5 align-top">
                              <input
                                aria-label={`Select ${item.fullName}`}
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedIds((prev) =>
                                    e.target.checked
                                      ? [...prev, item.id]
                                      : prev.filter((id) => id !== item.id)
                                  )
                                }
                                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                              />
                            </td>
                            <td className="p-3.5 align-top">
                              <div className="font-semibold text-slate-900">{item.fullName}</div>
                              <div className="mt-0.5 text-[11px] text-slate-500">{item.email}</div>
                            </td>
                            {dynamicColumns.map((col) => {
                              const val = item.answers?.[col.key];
                              return (
                                <td key={col.key} className="p-3.5 align-top text-slate-700">
                                  {val && String(val).trim() ? String(val) : '—'}
                                </td>
                              );
                            })}
                            <td className="p-3.5 align-top whitespace-nowrap">
                              <div className="text-slate-700">
                                {formatReceivedAt(item.submittedAt)}
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-400">
                                {item.formTitle || 'Built-in form'}
                              </div>
                            </td>
                            <td className="p-3.5 align-top">
                              <div className="flex flex-col items-start gap-1">
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                                  <span>pending</span>
                                </span>
                                {item.issue && (
                                  <span className="inline-flex items-center rounded-md border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-semibold text-purple-700">
                                    {item.issue}
                                  </span>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* Form Builder & Share URL Manager */
            <form onSubmit={handleSaveForm} className="space-y-5">
              <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Form Title *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={form.title}
                    onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder="e.g. Campus Assessment Registration 2026"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                <div className="flex items-end justify-between gap-3">
                  <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.active}
                      onChange={(e) => setForm((prev) => ({ ...prev, active: e.target.checked }))}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                    />
                    <span>Accepting public responses</span>
                  </label>

                  {hasForm && (
                    <button
                      type="button"
                      onClick={() => void handleRegenerateToken()}
                      disabled={processingAction === 'regen'}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      {processingAction === 'regen' ? 'Regenerating...' : 'Regenerate Share URL'}
                    </button>
                  )}
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Form Instructions / Description
                  </label>
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={form.description}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, description: e.target.value }))
                    }
                    placeholder="Optional instructions shown to candidates at the top of the form..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Form Fields ({form.fields.length}/25)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Full Name and Email are required for account provisioning. Add, reorder, or customize any additional fields below.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addField}
                    disabled={form.fields.length >= 25}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Field</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {form.fields.map((field, index) => {
                    const isCore = field.key === 'fullName' || field.key === 'email';
                    return (
                      <div
                        key={`${field.key}-${index}`}
                        className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs"
                      >
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end">
                          <div className="md:col-span-4">
                            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                              Field Label *
                            </label>
                            <input
                              type="text"
                              required
                              maxLength={100}
                              value={field.label}
                              onChange={(e) => updateField(index, { label: e.target.value })}
                              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                            />
                          </div>

                          <div className="md:col-span-3">
                            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                              Field Key {isCore && '(Locked)'}
                            </label>
                            <input
                              type="text"
                              required
                              disabled={isCore}
                              value={field.key}
                              onChange={(e) => updateField(index, { key: e.target.value })}
                              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-700 disabled:bg-slate-100 disabled:text-slate-500"
                            />
                          </div>

                          <div className="md:col-span-2">
                            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                              Input Type
                            </label>
                            <select
                              disabled={field.key === 'email'}
                              value={field.type}
                              onChange={(e) =>
                                updateField(index, {
                                  type: e.target.value as IntakeFieldType,
                                  options:
                                    e.target.value === 'select'
                                      ? field.options?.length
                                        ? field.options
                                        : ['Option 1', 'Option 2']
                                      : undefined,
                                })
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 disabled:bg-slate-100"
                            >
                              {FIELD_TYPE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="flex items-center justify-between gap-2 md:col-span-3">
                            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                              <input
                                type="checkbox"
                                disabled={isCore}
                                checked={isCore ? true : field.required}
                                onChange={(e) =>
                                  updateField(index, { required: e.target.checked })
                                }
                                className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                              />
                              <span>Required</span>
                            </label>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => moveField(index, -1)}
                                disabled={index === 0}
                                title="Move up"
                                className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveField(index, 1)}
                                disabled={index === form.fields.length - 1}
                                title="Move down"
                                className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeField(index)}
                                disabled={isCore}
                                title={isCore ? 'Core field cannot be removed' : 'Remove field'}
                                className="rounded-md border border-slate-200 p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-30"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>

                        {field.type === 'select' && (
                          <div className="mt-2.5">
                            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                              Dropdown Options (comma-separated)
                            </label>
                            <input
                              type="text"
                              value={(field.options || []).join(', ')}
                              onChange={(e) =>
                                updateField(index, {
                                  options: e.target.value
                                    .split(',')
                                    .map((s) => s.trim())
                                    .filter(Boolean),
                                })
                              }
                              placeholder="e.g. CSE, AI & ML, ECE, Mechanical"
                              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-800 focus:border-indigo-600 focus:outline-none"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="submit"
                  disabled={savingForm}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  <span>{savingForm ? 'Saving Form...' : 'Save Form & Generate URL'}</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        <footer className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3 text-xs text-slate-500">
          <span>
            Unapproved submissions stay isolated in the review queue until approved.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
          >
            Close
          </button>
        </footer>
      </section>
    </div>
  );
};
