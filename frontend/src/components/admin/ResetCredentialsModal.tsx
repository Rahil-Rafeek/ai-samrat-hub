import React, { useState } from 'react';
import { apiRequest } from '../../services/api';
import { EmployeeDetailDto } from '../../types';
import { KeyRound, X, RefreshCw, CheckCircle2, Copy, Eye, EyeOff, Unlock } from 'lucide-react';

interface ResetCredentialsModalProps {
  employee: EmployeeDetailDto;
  onClose: () => void;
  onResetSuccess: (message: string) => void;
}

export const ResetCredentialsModal: React.FC<ResetCredentialsModalProps> = ({
  employee,
  onClose,
  onResetSuccess,
}) => {
  const [actionMode, setActionMode] = useState<'UNLOCK_ONLY' | 'RESET_PASSWORD'>('RESET_PASSWORD');
  const [newPassword, setNewPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    email: string;
    username: string;
    employeeCode: string;
    newPassword?: string;
    message: string;
  } | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const generatePassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    let suffix = '';
    for (let i = 0; i < 6; i++) {
      suffix += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setNewPassword(`Samrat@${suffix}`);
    setActionMode('RESET_PASSWORD');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (actionMode === 'RESET_PASSWORD' && newPassword.trim().length > 0 && newPassword.trim().length < 6) {
      setError('Password must be at least 6 characters (or click Auto-Generate).');
      return;
    }

    setSubmitting(true);
    try {
      const payload =
        actionMode === 'UNLOCK_ONLY'
          ? { unlockLogin: true, generatePassword: false }
          : {
              newPassword: newPassword.trim() || undefined,
              generatePassword: newPassword.trim().length === 0,
              unlockLogin: true,
            };

      const res: any = await apiRequest(`/admin/employees/${employee.id}/reset-credentials`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setResult(res);
      onResetSuccess(res.message || `Credentials reset for ${employee.email}`);
    } catch (err: any) {
      setError(err.message || 'Failed to reset credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = () => {
    if (!result) return;
    const text = result.newPassword
      ? `Portal: ${window.location.origin}/AISamratAssessment\nEmail: ${result.email}\nPassword: ${result.newPassword}`
      : `Portal: ${window.location.origin}/AISamratAssessment\nEmail: ${result.email} (1-time login unlocked)`;
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Reset Login Credentials</h2>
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

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Candidate Login ID
            </div>
            <div className="font-mono font-semibold text-slate-800">{employee.email}</div>
          </div>

          {!result ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setActionMode('RESET_PASSWORD')}
                  className={`p-3 rounded-xl border text-left transition ${
                    actionMode === 'RESET_PASSWORD'
                      ? 'bg-amber-50 border-amber-500 text-amber-950 font-bold'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <div>New Password + Unlock</div>
                  <div className="text-[10px] font-normal text-slate-500 mt-0.5">
                    Set/generate password &amp; unlock login
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setActionMode('UNLOCK_ONLY')}
                  className={`p-3 rounded-xl border text-left transition ${
                    actionMode === 'UNLOCK_ONLY'
                      ? 'bg-blue-50 border-blue-500 text-blue-950 font-bold'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <div>Unlock Login Only</div>
                  <div className="text-[10px] font-normal text-slate-500 mt-0.5">
                    Keep existing password, allow 1 login
                  </div>
                </button>
              </div>

              {actionMode === 'RESET_PASSWORD' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="font-semibold text-slate-700">
                      New Password (leave blank to auto-generate)
                    </label>
                    <button
                      type="button"
                      onClick={generatePassword}
                      className="text-[11px] font-bold text-blue-600 hover:text-blue-800 flex items-center space-x-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Auto-Generate</span>
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="e.g. Samrat@A9k2P1"
                      className="w-full px-3 py-2.5 pr-9 rounded-xl border border-slate-300 bg-white text-slate-900 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">
                  {error}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl font-semibold text-slate-600 hover:bg-slate-100 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl font-bold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 transition flex items-center space-x-1.5"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>
                    {submitting
                      ? 'Resetting...'
                      : actionMode === 'UNLOCK_ONLY'
                      ? 'Unlock 1-Time Login'
                      : 'Reset Password & Unlock'}
                  </span>
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2 text-emerald-950">
                <div className="flex items-center space-x-2 font-bold text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>{result.message}</span>
                </div>
                <div className="text-[11px] space-y-1 font-mono bg-white/80 p-3 rounded-lg border border-emerald-200">
                  <div>
                    <span className="text-slate-500">Email:</span> <b>{result.email}</b>
                  </div>
                  {result.newPassword && (
                    <div>
                      <span className="text-slate-500">New Password:</span>{' '}
                      <b className="text-blue-700">{result.newPassword}</b>
                    </div>
                  )}
                  <div>
                    <span className="text-slate-500">Login Status:</span>{' '}
                    <b className="text-emerald-700">Unlocked (1 Login Available)</b>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="px-3.5 py-2 rounded-xl font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition flex items-center space-x-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copied ? 'Copied!' : 'Copy Credentials'}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl font-bold text-white bg-slate-900 hover:bg-slate-800 transition"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
