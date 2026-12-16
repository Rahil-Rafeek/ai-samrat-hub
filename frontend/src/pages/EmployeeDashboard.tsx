import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { Examination, Certificate } from '../types';
import { apiRequest } from '../services/api';
import {
  BookOpen,
  Award,
  Clock,
  ArrowRight,
  ShieldCheck,
  Download,
  AlertCircle,
  CheckCircle2,
  Code
} from 'lucide-react';

interface EmployeeDashboardProps {
  onStartExam: (exam: Examination) => void;
  onStartCodingExam?: () => void;
  onViewCertificates: () => void;
  onViewSkillMatrix?: () => void;
}

interface AttemptSummary {
  attemptUuid?: string;
  id?: number;
  status?: string;
  createdAt?: string;
  submittedAt?: string;
  percentage?: number | null;
  passed?: boolean | null;
  examination?: { title?: string; subject?: string };
}

export const EmployeeDashboard: React.FC<EmployeeDashboardProps> = ({
  onStartExam,
  onStartCodingExam,
  onViewCertificates,
  onViewSkillMatrix,
}) => {
  const { user } = useAuth();
  const [examinations, setExaminations] = useState<Examination[]>([]);
  const [codingProblemsCount, setCodingProblemsCount] = useState<number>(0);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [attemptHistory, setAttemptHistory] = useState<AttemptSummary[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const [exams, certs, history, codingProblems] = await Promise.all([
          apiRequest<Examination[]>('/employee/examinations'),
          apiRequest<Certificate[]>('/certificates/my').catch(() => []),
          apiRequest<any[]>('/employee/examinations/history').catch(() => []),
          apiRequest<any[]>('/coding/problems').catch(() => []),
        ]);
        setExaminations(exams);
        setCertificates(certs);
        setCodingProblemsCount(Array.isArray(codingProblems) ? codingProblems.length : 0);
        setAttemptHistory(Array.isArray(history) ? history : []);
      } catch (err: any) {
        setError(err.message || 'Failed to load examinations');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  return (
    <div className="p-8 space-y-8 max-w-7xl mx-auto">
      <div className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div>
          <p className="text-xs font-medium text-slate-500">Candidate portal {user?.employeeCode ? `· ${user.employeeCode}` : ''}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Welcome, {user?.fullName}</h1>
          <p className="mt-1 text-sm text-slate-600">{[user?.department, user?.designation].filter(Boolean).join(' · ')}</p>
        </div>

        {/* Quick Actions & Stats */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="min-w-[130px] rounded-lg border border-slate-200 bg-slate-50 p-3">
            <BookOpen className="w-5 h-5 text-blue-600 shrink-0" />
            <div>
              <div className="mt-2 text-xs text-slate-600">Available assessments</div>
              <div className="text-xl font-semibold text-slate-900">
                {examinations.length + (codingProblemsCount > 0 ? 1 : 0)}
              </div>
            </div>
          </div>

          <div className="min-w-[130px] rounded-lg border border-slate-200 bg-slate-50 p-3">
            <Clock className="w-5 h-5 text-amber-700 shrink-0" />
            <div className="mt-2 text-xs text-slate-600">In progress</div>
            <div className="text-xl font-semibold text-slate-900">{attemptHistory.filter((attempt) => attempt.status === 'IN_PROGRESS').length}</div>
          </div>

          <div className="min-w-[130px] rounded-lg border border-slate-200 bg-slate-50 p-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
            <div className="mt-2 text-xs text-slate-600">Completed</div>
            <div className="text-xl font-semibold text-slate-900">{attemptHistory.filter((attempt) => attempt.status && attempt.status !== 'IN_PROGRESS').length}</div>
          </div>

          <div className="min-w-[130px] rounded-lg border border-slate-200 bg-slate-50 p-3">
            <Award className="w-5 h-5 text-amber-600 shrink-0" />
            <div>
              <div className="mt-2 text-xs text-slate-600">Certificates</div>
              <div className="text-xl font-semibold text-slate-900">{certificates.length}</div>
            </div>
          </div>
        </div>
      </div>

      {onViewSkillMatrix && <button type="button" onClick={onViewSkillMatrix} className="text-sm font-medium text-blue-700 hover:text-blue-900">View skill passport <ArrowRight className="ml-1 inline h-4 w-4" /></button>}

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-center space-x-2">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Available Technical Examinations */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Assigned Technical Assessments</h2>
            <p className="text-xs text-slate-500">
              Complete your assigned MCQ &amp; Pseudocode tests. Passing MCQs issue instant certificates; Pseudocode tests are graded by Admin.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="p-12 text-center text-slate-400 bg-white border border-slate-200 rounded-2xl">
            Loading assigned examination modules...
          </div>
        ) : examinations.length === 0 && codingProblemsCount === 0 ? (
          <div className="p-12 text-center text-slate-500 bg-white border border-slate-200 rounded-2xl space-y-2">
            <CheckCircle2 className="w-8 h-8 mx-auto text-slate-300" />
            <p className="text-sm font-semibold text-slate-800">
              No active assessments are assigned at this moment.
            </p>
            <p className="text-xs text-slate-400">
              Your administrator will let you know when an assessment is available.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {codingProblemsCount > 0 && onStartCodingExam && (
              <div className="bg-white border border-slate-200 hover:border-emerald-400 rounded-2xl p-6 flex flex-col justify-between shadow-xs hover:shadow-md transition-all group">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 uppercase tracking-wide flex items-center space-x-1">
                      <Code className="w-3 h-3" />
                      <span>Coding Assessment</span>
                    </span>
                    <span className="text-xs font-semibold text-slate-500 flex items-center space-x-1">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      <span>60 mins</span>
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-slate-900 group-hover:text-emerald-700 transition">
                    Programming &amp; Coding Round
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                    Python, Java, C, and C++ live sandboxed coding challenge with automated test cases.
                  </p>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span>Questions: <b className="text-slate-900">{codingProblemsCount}</b></span>
                    <span>Policy: <b className="text-rose-600 font-bold">5-Warning Limit</b></span>
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between">
                  <div className="text-[11px] text-emerald-700 font-medium flex items-center space-x-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Proctoring enabled</span>
                  </div>
                  <button
                    onClick={onStartCodingExam}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-white shadow-xs flex items-center space-x-1.5 transition bg-emerald-600 hover:bg-emerald-700"
                  >
                    <span>Start Coding Exam</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
            {examinations.map((exam) => (
              <div
                key={exam.id}
                className="bg-white border border-slate-200 hover:border-blue-400 rounded-2xl p-6 flex flex-col justify-between shadow-xs hover:shadow-md transition-all group"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    {exam.examType === 'PSEUDOCODE' ? (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 uppercase tracking-wide">
                        Pseudocode Test
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 uppercase tracking-wide">
                        Set {exam.setName}
                      </span>
                    )}
                    <span className="text-xs font-semibold text-slate-500 flex items-center space-x-1">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      <span>{exam.durationMinutes} mins</span>
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-slate-900 group-hover:text-blue-700 transition">
                    {exam.subject}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                    {exam.title}
                  </p>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span>Questions: <b className="text-slate-900">{exam.totalQuestions}</b></span>
                    <span>Total Marks: <b className="text-blue-700 font-bold">{exam.totalMarks}</b></span>
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between">
                  <div className="text-[11px] text-emerald-700 font-medium flex items-center space-x-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{exam.proctoringMode === 'OFF' ? 'Proctoring off' : 'Proctoring enabled'}</span>
                  </div>
                  <button
                    onClick={() => onStartExam(exam)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold text-white shadow-xs flex items-center space-x-1.5 transition ${
                      exam.examType === 'PSEUDOCODE'
                        ? 'bg-indigo-600 hover:bg-indigo-700'
                        : 'bg-blue-600 hover:bg-blue-700'
                    }`}
                  >
                    <span>{exam.examType === 'PSEUDOCODE' ? 'Start Pseudocode Test' : 'Start Exam'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {attemptHistory.length > 0 && (
        <section className="space-y-3 border-t border-slate-200 pt-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Recent attempts</h2>
            <p className="mt-1 text-sm text-slate-600">Your latest assessment activity and available scores.</p>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[650px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-600"><tr><th className="px-4 py-3">Assessment</th><th className="px-4 py-3">Started</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Score</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {attemptHistory.slice(0, 5).map((attempt, index) => {
                  const status = attempt.status || 'Unknown';
                  const date = attempt.createdAt || attempt.submittedAt;
                  return <tr key={attempt.attemptUuid || attempt.id || index}>
                    <td className="px-4 py-3"><div className="font-medium text-slate-900">{attempt.examination?.title || 'Assessment attempt'}</div><div className="mt-0.5 text-xs text-slate-500">{attempt.examination?.subject || 'Assessment'}</div></td>
                    <td className="px-4 py-3 text-slate-600">{date ? new Date(date).toLocaleString() : '—'}</td>
                    <td className="px-4 py-3"><span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">{status.replace(/_/g, ' ').toLowerCase()}</span></td>
                    <td className="px-4 py-3 text-right font-medium text-slate-800">{attempt.percentage == null ? '—' : `${attempt.percentage}%`}</td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Earned Certificates Mini-Preview */}
      {certificates.length > 0 && (
        <div className="space-y-4 pt-4 border-t border-slate-200">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Your Verified Credentials</h2>
              <p className="text-xs text-slate-500">Official AI SAMRAT digitally verified completion certificates</p>
            </div>
            <button
              onClick={onViewCertificates}
              className="text-xs font-semibold text-blue-700 hover:text-blue-800 flex items-center space-x-1 transition"
            >
              <span>View All Credentials</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {certificates.slice(0, 3).map((cert) => (
              <div key={cert.id} className="p-4 rounded-xl bg-white border border-slate-200 flex items-center justify-between shadow-xs">
                <div>
                  <div className="text-xs font-bold text-amber-700">{cert.grade}</div>
                  <div className="text-sm font-bold text-slate-900 mt-0.5">{cert.subject}</div>
                  <div className="text-[11px] font-mono text-slate-500 mt-1">{cert.certificateCode}</div>
                </div>
                <a
                  href={`/api/certificates/download/${cert.certificateCode}`}
                  target="_blank"
                  rel="noreferrer"
                  className="p-2.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white border border-blue-200 transition"
                  title="Download PDF Certificate"
                >
                  <Download className="w-4 h-4" />
                </a>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
