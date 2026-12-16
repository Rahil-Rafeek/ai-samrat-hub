import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, ClipboardList, Send } from 'lucide-react';
import { CompanyLogo } from '../components/common/CompanyLogo';
import { apiRequest } from '../services/api';
import { IntakeField } from '../types';

interface PublicIntakeFormPageProps {
  token: string;
  onGoToPortal: () => void;
}

interface PublicFormPayload {
  title: string;
  description: string;
  fields: IntakeField[];
}

export const PublicIntakeFormPage: React.FC<PublicIntakeFormPageProps> = ({
  token,
  onGoToPortal,
}) => {
  const [form, setForm] = useState<PublicFormPayload | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError('Invalid or missing form link.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    apiRequest<PublicFormPayload>(`/public/intake/${encodeURIComponent(token)}`)
      .then((data) => {
        setForm(data);
        const initial: Record<string, string> = {};
        data.fields.forEach((field) => {
          initial[field.key] = '';
        });
        setAnswers(initial);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'This registration form is unavailable.');
      })
      .finally(() => setLoading(false));
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ success: boolean; message: string }>(
        `/public/intake/${encodeURIComponent(token)}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({ answers }),
        }
      );
      setSubmittedMessage(
        res.message || 'Your details were submitted for administrator review.'
      );
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Could not submit your details. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FBFBFA] flex flex-col justify-between p-6 text-slate-800">
      <header className="max-w-3xl mx-auto w-full flex items-center justify-between pb-6 border-b border-slate-200">
        <CompanyLogo size="md" />
        <button
          type="button"
          onClick={onGoToPortal}
          className="text-xs font-semibold text-slate-600 hover:text-slate-900 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 transition"
        >
          Assessment Portal
        </button>
      </header>

      <main className="max-w-2xl mx-auto w-full my-8">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {loading ? (
            <div className="p-12 text-center text-sm text-slate-500">
              Loading registration form...
            </div>
          ) : error || !form ? (
            <div className="p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mx-auto">
                <AlertCircle className="w-6 h-6" />
              </div>
              <h1 className="text-lg font-bold text-slate-900">Form Unavailable</h1>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                {error || 'This registration link is inactive or no longer accepting responses.'}
              </p>
            </div>
          ) : submittedMessage ? (
            <div className="p-10 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h1 className="text-xl font-bold text-slate-900">Submission Received</h1>
              <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                {submittedMessage}
              </p>
              <p className="text-xs text-slate-500">
                Once an administrator approves your entry, your account will be provisioned and an activation link will be sent to your email.
              </p>
            </div>
          ) : (
            <>
              <div className="px-6 py-5 bg-slate-50 border-b border-slate-200 flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center shrink-0">
                  <ClipboardList className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-lg font-bold text-slate-900">{form.title}</h1>
                  {form.description && (
                    <p className="text-xs text-slate-600 mt-1 whitespace-pre-line">
                      {form.description}
                    </p>
                  )}
                </div>
              </div>

              <form onSubmit={handleSubmit} className="p-6 space-y-4">
                {submitError && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                    <span>{submitError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4">
                  {form.fields.map((field) => {
                    const value = answers[field.key] ?? '';
                    const onChange = (next: string) =>
                      setAnswers((prev) => ({ ...prev, [field.key]: next }));

                    return (
                      <div key={field.key}>
                        <label
                          htmlFor={`intake-field-${field.key}`}
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          {field.label}
                          {field.required && <span className="text-rose-600 ml-0.5">*</span>}
                        </label>

                        {field.type === 'textarea' ? (
                          <textarea
                            id={`intake-field-${field.key}`}
                            rows={3}
                            required={field.required}
                            value={value}
                            onChange={(e) => onChange(e.target.value)}
                            className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                          />
                        ) : field.type === 'select' ? (
                          <select
                            id={`intake-field-${field.key}`}
                            required={field.required}
                            value={value}
                            onChange={(e) => onChange(e.target.value)}
                            className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                          >
                            <option value="">Select {field.label}...</option>
                            {(field.options || []).map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            id={`intake-field-${field.key}`}
                            type={field.type || 'text'}
                            required={field.required}
                            value={value}
                            onChange={(e) => onChange(e.target.value)}
                            className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 transition shadow-xs"
                  >
                    <Send className="w-4 h-4" />
                    <span>{submitting ? 'Submitting...' : 'Submit Details'}</span>
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </main>

      <footer className="max-w-3xl mx-auto w-full text-center text-[11px] text-slate-400 pt-4">
        AI SAMRAT Assessment Hub · Candidate Intake Portal
      </footer>
    </div>
  );
};
