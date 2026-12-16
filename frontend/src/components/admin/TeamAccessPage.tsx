import React, { useEffect, useState } from 'react';
import { Check, Pencil, Plus, Shield, UserCheck, UserX, X } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { FeaturePermission } from '../../types';

interface ManagedUser {
  userId: number;
  username: string;
  fullName: string;
  email: string;
  role: 'EVALUATOR';
  enabled: boolean;
  permissions: FeaturePermission[];
  createdAt: string;
}

const permissionOptions: Array<{ key: FeaturePermission; label: string; description: string }> = [
  { key: 'DASHBOARD_VIEW', label: 'Command Center', description: 'View assessment and candidate summaries.' },
  { key: 'CANDIDATES_MANAGE', label: 'Student Management', description: 'Manage candidate accounts, invitations, and assignments.' },
  { key: 'EXAMS_MANAGE', label: 'Exam Management', description: 'Create, start, end, and manage examinations.' },
  { key: 'PROCTORING_VIEW', label: 'Live Proctoring', description: 'View active sessions and candidate camera snapshots.' },
  { key: 'SUBMISSIONS_REVIEW', label: 'Answer-Sheet Review', description: 'View and evaluate submissions and their results.' },
  { key: 'CODING_ASSESSMENT', label: 'Coding Assessment', description: 'Access coding assessment content and tools.' },
  { key: 'QUESTION_BANK_MANAGE', label: 'Question Bank', description: 'Create, edit, upload, and assign questions.' },
  { key: 'CERTIFICATES_MANAGE', label: 'Certificates', description: 'View and manage certificate records.' },
  { key: 'AUDIT_LOGS_VIEW', label: 'Audit Logs', description: 'View recorded administrative events.' },
  { key: 'REPORTS_EXPORT', label: 'Report Export', description: 'Export administrative reports.' },
  { key: 'CREDENTIAL_VERIFY', label: 'Credential Verification', description: 'Open the credential verification tool.' },
];

const emptyForm = {
  username: '',
  fullName: '',
  email: '',
  password: '',
};

export const TeamAccessPage: React.FC = () => {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [permissions, setPermissions] = useState<FeaturePermission[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const loadUsers = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setUsers(await apiRequest<ManagedUser[]>('/admin/users'));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Team access could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadUsers(); }, []);

  const openCreate = () => {
    setEditingUser(null);
    setForm(emptyForm);
    setPermissions([]);
    setSaveError(null);
    setModalOpen(true);
  };

  const openEdit = (user: ManagedUser) => {
    setEditingUser(user);
    setForm(emptyForm);
    setPermissions(user.permissions);
    setSaveError(null);
    setModalOpen(true);
  };

  const togglePermission = (permission: FeaturePermission) => {
    setPermissions((current) => {
      if (permission === 'REPORTS_EXPORT') {
        return current.includes(permission)
          ? current.filter((item) => item !== permission)
          : Array.from(new Set([...current, 'DASHBOARD_VIEW', permission]));
      }
      if (permission === 'DASHBOARD_VIEW' && current.includes(permission)) {
        return current.filter((item) => item !== permission && item !== 'REPORTS_EXPORT');
      }
      return current.includes(permission)
        ? current.filter((item) => item !== permission)
        : [...current, permission];
    });
  };

  const saveUser = async (event: React.FormEvent) => {
    event.preventDefault();
    if (permissions.length === 0) {
      setSaveError('Select at least one feature for this account.');
      return;
    }
    if (!editingUser && !/^[A-Za-z0-9._-]{3,50}$/.test(form.username.trim())) {
      setSaveError('Username must be 3–50 characters and use only letters, numbers, dot, underscore, or hyphen.');
      return;
    }
    if (!editingUser && form.password.length < 12) {
      setSaveError('Initial password must be at least 12 characters.');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      if (editingUser) {
        await apiRequest(`/admin/users/${editingUser.userId}/permissions`, {
          method: 'PUT',
          body: JSON.stringify({ permissions }),
        });
      } else {
        await apiRequest('/admin/users', {
          method: 'POST',
          body: JSON.stringify({ ...form, username: form.username.trim(), fullName: form.fullName.trim(), email: form.email.trim(), permissions }),
        });
      }
      setModalOpen(false);
      await loadUsers();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'The account could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (user: ManagedUser) => {
    const nextEnabled = !user.enabled;
    if (!window.confirm(`${nextEnabled ? 'Enable' : 'Disable'} access for ${user.fullName}?`)) return;
    try {
      await apiRequest(`/admin/users/${user.userId}/status`, {
        method: 'PUT',
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      await loadUsers();
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Account status could not be changed.');
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Assessment staff</h2>
          <p className="mt-1 text-sm text-slate-600">Create staff accounts and grant access only to the modules they need.</p>
        </div>
        <button type="button" onClick={openCreate} className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800">
          <Plus className="h-4 w-4" /> Add staff account
        </button>
      </div>

      <div className="flex items-start gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        <Shield className="mt-0.5 h-4 w-4 shrink-0" />
        <p>Feature grants are enforced by the API as well as used to control navigation. Platform-wide organization boundaries are not configured in this release.</p>
      </div>

      {loadError && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{loadError}</div>}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[800px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
            <tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Username / Email</th><th className="px-4 py-3">Features</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">Loading staff accounts…</td></tr>
            ) : users.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">No additional staff accounts have been created.</td></tr>
            ) : users.map((user) => (
              <tr key={user.userId}>
                <td className="px-4 py-3.5"><div className="font-medium text-slate-900">{user.fullName}</div><div className="mt-0.5 text-xs text-slate-500">Assessment staff</div></td>
                <td className="px-4 py-3.5"><div className="text-slate-800">{user.username}</div><div className="mt-0.5 text-xs text-slate-500">{user.email}</div></td>
                <td className="px-4 py-3.5 text-slate-700">{user.permissions.length} modules</td>
                <td className="px-4 py-3.5"><span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium ${user.enabled ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}><span className={`h-1.5 w-1.5 rounded-full ${user.enabled ? 'bg-emerald-500' : 'bg-slate-400'}`} />{user.enabled ? 'Enabled' : 'Disabled'}</span></td>
                <td className="px-4 py-3.5"><div className="flex justify-end gap-2">
                  <button type="button" onClick={() => openEdit(user)} className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"><Pencil className="h-3.5 w-3.5" /> Edit access</button>
                  <button type="button" onClick={() => void toggleStatus(user)} className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">{user.enabled ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}{user.enabled ? 'Disable' : 'Enable'}</button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" role="presentation">
          <form onSubmit={saveUser} className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="staff-access-title">
            <div className="sticky top-0 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4">
              <div><h3 id="staff-access-title" className="text-base font-semibold text-slate-900">{editingUser ? `Edit access · ${editingUser.fullName}` : 'Create assessment staff account'}</h3><p className="mt-1 text-xs text-slate-500">Choose which modules this account can open and use.</p></div>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close" className="rounded-md p-2 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            {!editingUser && <div className="grid grid-cols-1 gap-3 border-b border-slate-100 px-5 py-4 sm:grid-cols-2">
              <label className="text-xs font-medium text-slate-700">Full name<input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
              <label className="text-xs font-medium text-slate-700">Username<input required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
              <label className="text-xs font-medium text-slate-700">Email<input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
              <label className="text-xs font-medium text-slate-700">Initial password<input required type="password" minLength={12} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" /><span className="mt-1 block font-normal text-slate-500">At least 12 characters; share it securely with the staff member.</span></label>
            </div>}
            <div className="px-5 py-4">
              <div className="mb-3 flex items-center justify-between"><h4 className="text-sm font-semibold text-slate-900">Module access</h4><span className="text-xs text-slate-500">{permissions.length} selected</span></div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {permissionOptions.map((option) => {
                  const selected = permissions.includes(option.key);
                  return <button key={option.key} type="button" aria-pressed={selected} onClick={() => togglePermission(option.key)} className={`flex items-start gap-3 rounded-lg border p-3 text-left transition ${selected ? 'border-blue-400 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                    <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${selected ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-300 bg-white text-transparent'}`}><Check className="h-3 w-3" /></span>
                    <span><span className="block text-sm font-medium text-slate-900">{option.label}</span><span className="mt-0.5 block text-xs leading-5 text-slate-600">{option.description}</span></span>
                  </button>;
                })}
              </div>
              {saveError && <p role="alert" className="mt-3 rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-800">{saveError}</p>}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700">Cancel</button>
              <button type="submit" disabled={saving} className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60">{saving ? 'Saving…' : editingUser ? 'Save access' : 'Create account'}</button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
