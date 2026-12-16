import React, { useState, useEffect } from 'react';
import {
  AdminStats,
  LiveParticipant,
  SubmissionDetail,
  EmployeeDetailDto,
  Examination
} from '../types';
import { apiRequest, downloadBlob } from '../services/api';
import { AddEmployeeModal } from '../components/admin/AddEmployeeModal';
import { PseudocodeTestModal } from '../components/admin/PseudocodeTestModal';
import { AssignExamsModal } from '../components/admin/AssignExamsModal';
import { ResetCredentialsModal } from '../components/admin/ResetCredentialsModal';
import { CodingProblemModal } from '../components/admin/CodingProblemModal';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer
} from 'recharts';
import {
  Video,
  BookOpen,
  Award,
  Download,
  Search,
  RefreshCw,
  Monitor,
  CheckCircle2,
  AlertTriangle,
  UserPlus,
  Lock,
  FileSpreadsheet,
  Eye,
  Copy,
  X,
  Code,
  Trash2,
  KeyRound,
  MoreHorizontal,
  ClipboardList
} from 'lucide-react';
import { DigitalCertificateView } from '../components/common/DigitalCertificateView';
import { useAuth } from '../context/AuthContext';
import { TeamAccessPage } from '../components/admin/TeamAccessPage';
import { BulkCandidateImportModal } from '../components/admin/BulkCandidateImportModal';
import { BulkIntakeModal } from '../components/admin/BulkIntakeModal';
import { AssignCandidatesToExamModal } from '../components/admin/AssignCandidatesToExamModal';

interface AdminDashboardProps {
  initialTab?: string;
}

const removedAdminTabs: string[] = ['analytics', 'intelligence', 'systemHealth', 'backups'];

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ initialTab = 'overview' }) => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<string>(
    removedAdminTabs.includes(initialTab) ? 'overview' : initialTab
  );
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [participants, setParticipants] = useState<LiveParticipant[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionDetail[]>([]);
  const [questions, setQuestions] = useState<any[]>([]);
  const [students, setEmployees] = useState<EmployeeDetailDto[]>([]);
  const [examinations, setExaminations] = useState<Examination[]>([]);
  const [examSubjectFilter, setExamSubjectFilter] = useState<string>('All');
  const [assigningExam, setAssigningExam] = useState<Examination | null>(null);
  const [examAssignmentTargetId, setExamAssignmentTargetId] = useState<string>('');

  // Question Paper PDF Upload & 4-Set Generator state
  const [pdfSubject, setPdfSubject] = useState<string>('');
  const [pdfDuration, setPdfDuration] = useState<number>(60);
  const [pdfMarks, setPdfMarks] = useState<number>(2);
  const [pdfPassing, setPdfPassing] = useState<number>(60);
  const [pdfBatch, setPdfBatch] = useState<'NONE' | 'ALL' | 'GROUP_1' | 'GROUP_2' | 'GROUP_1,GROUP_2'>('NONE');
  const [questionPdfFile, setQuestionPdfFile] = useState<File | null>(null);
  const [answerKeyFile, setAnswerKeyFile] = useState<File | null>(null);
  const [answerKeyText, setAnswerKeyText] = useState<string>('');
  const [uploadingPdf, setUploadingPdf] = useState<boolean>(false);
  const [pdfUploadResult, setPdfUploadResult] = useState<string | null>(null);
  const [pdfUploadError, setPdfUploadError] = useState<string | null>(null);
  const [rosterNotice, setRosterNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [sendingInviteId, setSendingInviteId] = useState<number | null>(null);
  const [sentInviteIds, setSentInviteIds] = useState<Record<number, boolean>>({});

  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Modals for Onboarding, Pseudocode & Exam Assignment
  const [showBulkCandidateImport, setShowBulkCandidateImport] = useState<boolean>(false);
  const [showBulkIntakeModal, setShowBulkIntakeModal] = useState<boolean>(false);
  const [pendingIntakeCount, setPendingIntakeCount] = useState<number>(0);
  const [showAddEmployeeModal, setShowAddEmployeeModal] = useState<boolean>(false);
  const [showPseudocodeModal, setShowPseudocodeModal] = useState<boolean>(false);
  const [showCodingModal, setShowCodingModal] = useState<boolean>(false);
  const [customCodingProblems, setCustomCodingProblems] = useState<any[]>([]);
  const [codingSetFilter, setCodingSetFilter] = useState<string>('ALL');
  const [assigningEmployee, setAssigningEmployee] = useState<EmployeeDetailDto | null>(null);
  const [assigningEmployees, setAssigningEmployees] = useState<EmployeeDetailDto[] | null>(null);
  const [resettingEmployee, setResettingEmployee] = useState<EmployeeDetailDto | null>(null);
  const [showBulkPasswordModal, setShowBulkPasswordModal] = useState<boolean>(false);
  const [bulkPwdMode, setBulkPwdMode] = useState<'RANDOM' | 'CUSTOM'>('RANDOM');
  const [bulkCustomPassword, setBulkCustomPassword] = useState<string>('');
  const [bulkUnlockLogin, setBulkUnlockLogin] = useState<boolean>(true);
  const [bulkIncludeTestEmployees, setBulkIncludeTestEmployees] = useState<boolean>(false);
  const [assigningBulkPasswords, setAssigningBulkPasswords] = useState<boolean>(false);
  const [hasGeneratedBulkPasswords, setHasGeneratedBulkPasswords] = useState<boolean>(false);

  // Submissions review & pseudocode evaluation modal
  const [selectedSubmission, setSelectedSubmission] = useState<SubmissionDetail | null>(null);
  const [submissionFilter, setSubmissionFilter] = useState<'ALL' | 'PENDING_REVIEW' | 'APPROVED'>('ALL');
  const [submissionSearch, setSubmissionSearch] = useState<string>('');
  const [submissionResultFilter, setSubmissionResultFilter] = useState<'ALL' | 'PASSED' | 'FAILED'>('ALL');
  const [submissionTypeFilter, setSubmissionTypeFilter] = useState<'ALL' | 'MCQ' | 'PSEUDOCODE'>('ALL');
  const [submissionSubjectFilter, setSubmissionSubjectFilter] = useState<string>('ALL');
  const [submissionDeptFilter, setSubmissionDeptFilter] = useState<string>('ALL');
  const [submissionSetFilter, setSubmissionSetFilter] = useState<string>('ALL');
  const [submissionSortBy, setSubmissionSortBy] = useState<
    'NEWEST' | 'SCORE_DESC' | 'SCORE_ASC' | 'INTEGRITY_ASC' | 'NAME_ASC'
  >('NEWEST');
  const [showCriteriaBar, setShowCriteriaBar] = useState<boolean>(false);
  const [criteriaMetric, setCriteriaMetric] = useState<'PERCENTAGE' | 'SCORE'>('PERCENTAGE');
  const [criteriaOp, setCriteriaOp] = useState<'>=' | '>' | '<=' | '<'>('>=');
  const [criteriaValue, setCriteriaValue] = useState<string>('');
  const [deletingSubmissionId, setDeletingSubmissionId] = useState<number | null>(null);
  const [selectedSubmissionIds, setSelectedSubmissionIds] = useState<number[]>([]);
  const [bulkDeletingSubmissions, setBulkDeletingSubmissions] = useState<boolean>(false);
  const [pseudoMarks, setPseudoMarks] = useState<Record<number, number>>({});
  const [pseudoEvalRemarks, setPseudoEvalRemarks] = useState<string>('');
  const [evaluatingPseudo, setEvaluatingPseudo] = useState<boolean>(false);
  const [correctionScore, setCorrectionScore] = useState<number>(0);
  const [correctionReason, setCorrectionReason] = useState<string>('');
  const [correctionRemarks, setCorrectionRemarks] = useState<string>('');
  const [correcting, setCorrecting] = useState<boolean>(false);

  // Excel and Certificate actions state
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [downloadingAll, setDownloadingAll] = useState<boolean>(false);
  const [exportingSection, setExportingSection] = useState<string | null>(null);
  const [allCertificates, setAllCertificates] = useState<any[]>([]);
  const [issuingCertId, setIssuingCertId] = useState<number | null>(null);
  const [certIssuedCodes, setCertIssuedCodes] = useState<Record<number, string>>({});
  const [reviewModalTab, setReviewModalTab] = useState<'paper' | 'correction'>('paper');

  // Certificate Management & Revocation state
  const [revokingCert, setRevokingCert] = useState<any | null>(null);
  const [revocationReasonText, setRevocationReasonText] = useState<string>('');
  const [submittingRevocation, setSubmittingRevocation] = useState<boolean>(false);
  const [previewAdminCert, setPreviewAdminCert] = useState<any | null>(null);
  const [certSearch, setCertSearch] = useState<string>('');
  const [certStatusFilter, setCertStatusFilter] = useState<'ALL' | 'VALID' | 'REVOKED'>('ALL');

  // Question & Student Filters
  const [selectedSubject, setSelectedSubject] = useState<string>('All');
  const [questionSearch, setQuestionSearch] = useState<string>('');
  const [employeeSearch, setEmployeeSearch] = useState<string>('');
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<number[]>([]);
  const [openEmployeeMenuId, setOpenEmployeeMenuId] = useState<number | null>(null);

  // Selected participant for feed inspection
  const [inspectedParticipant, setInspectedParticipant] = useState<LiveParticipant | null>(null);
  const [liveSnapshot, setLiveSnapshot] = useState<any>(null);
  const [inspectedAttempt, setInspectedAttempt] = useState<any>(null);

  // Audit Logs & Start/End Exam Controls
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditSearch, setAuditSearch] = useState<string>('');
  const [auditViewMode, setAuditViewMode] = useState<'10MIN' | 'RAW'>('10MIN');
  const [togglingExamId, setTogglingExamId] = useState<number | null>(null);
  const [examBatchChoice, setExamBatchChoice] = useState<{
    exam: Examination;
    selectedStartKeys: string[];
    selectedEndKeys: string[];
  } | null>(null);

  // Sync initialTab when prop changes
  useEffect(() => {
    if (initialTab) {
      setActiveTab(removedAdminTabs.includes(initialTab) ? 'overview' : initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    if (removedAdminTabs.includes(activeTab)) {
      setActiveTab('overview');
    }
  }, [activeTab]);

  useEffect(() => {
    if (user?.role !== 'EVALUATOR') return;
    const requiredPermission: Record<string, string> = {
      overview: 'DASHBOARD_VIEW',
      students: 'CANDIDATES_MANAGE',
      examinations: 'EXAMS_MANAGE',
      proctoring: 'PROCTORING_VIEW',
      submissions: 'SUBMISSIONS_REVIEW',
      coding: 'CODING_ASSESSMENT',
      questions: 'QUESTION_BANK_MANAGE',
      certificates: 'CERTIFICATES_MANAGE',
      auditLogs: 'AUDIT_LOGS_VIEW',
    };
    const required = requiredPermission[activeTab];
    if (required && !user.permissions?.includes(required as any)) {
      const fallbackTab = ([
        ['DASHBOARD_VIEW', 'overview'],
        ['REPORTS_EXPORT', 'overview'],
        ['CANDIDATES_MANAGE', 'students'],
        ['EXAMS_MANAGE', 'examinations'],
        ['PROCTORING_VIEW', 'proctoring'],
        ['SUBMISSIONS_REVIEW', 'submissions'],
        ['CODING_ASSESSMENT', 'coding'],
        ['QUESTION_BANK_MANAGE', 'questions'],
        ['CERTIFICATES_MANAGE', 'certificates'],
        ['AUDIT_LOGS_VIEW', 'auditLogs'],
      ] as const).find(([permission]) => user.permissions?.includes(permission))?.[1] || 'submissions';
      setActiveTab(fallbackTab);
    }
  }, [activeTab, user]);

  const fetchAllData = async () => {
    try {
      setRefreshing(true);
      setLoadError(null);
      const isSuperAdmin = user?.role === 'SUPER_ADMIN';
      const permissions = user?.permissions || [];
      const [statsRes, partRes, subRes, empRes, examRes] = await Promise.all([
        (isSuperAdmin || permissions.includes('DASHBOARD_VIEW')
          ? apiRequest<AdminStats>('/admin/dashboard/stats').catch(() => null)
          : Promise.resolve(null)),
        (isSuperAdmin || permissions.includes('PROCTORING_VIEW')
          ? apiRequest<LiveParticipant[]>('/admin/proctoring/participants').catch(() => [])
          : Promise.resolve([])),
        (isSuperAdmin || permissions.includes('SUBMISSIONS_REVIEW')
          ? apiRequest<SubmissionDetail[]>('/evaluator/submissions').catch(() => [])
          : Promise.resolve([])),
        (isSuperAdmin || permissions.includes('CANDIDATES_MANAGE') || permissions.includes('EXAMS_MANAGE')
          ? apiRequest<EmployeeDetailDto[]>('/admin/employees/details').catch(() => [])
          : Promise.resolve([])),
        (isSuperAdmin || permissions.includes('EXAMS_MANAGE')
          ? apiRequest<Examination[]>('/admin/examinations').catch(() => [])
          : Promise.resolve([])),
      ]);
      if (statsRes) setStats(statsRes);
      setParticipants(partRes);
      setSubmissions(subRes);
      setEmployees(empRes);
      setExaminations(examRes);
    } catch (err) {
      console.error('Failed to fetch admin data:', err);
      setLoadError(err instanceof Error ? err.message : 'Dashboard data could not be loaded.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchAllData();
  }, []);

  const handleUploadQuestionPaperPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!questionPdfFile) {
      setPdfUploadError('Please select a Question Paper PDF file.');
      return;
    }
    if (!pdfSubject.trim()) {
      setPdfUploadError('Please enter an Exam / Subject title.');
      return;
    }

    setUploadingPdf(true);
    setPdfUploadError(null);
    setPdfUploadResult(null);

    try {
      const formData = new FormData();
      formData.append('questionPdf', questionPdfFile);
      if (answerKeyFile) formData.append('answerKeyFile', answerKeyFile);
      if (answerKeyText.trim()) formData.append('answerKeyText', answerKeyText.trim());
      formData.append('subject', pdfSubject.trim());
      formData.append('durationMinutes', String(pdfDuration));
      formData.append('marksPerQuestion', String(pdfMarks));
      formData.append('passingPercentage', String(pdfPassing));
      formData.append('batch', pdfBatch);

      const res = await apiRequest<any>('/admin/questions/upload-pdf', {
        method: 'POST',
        body: formData,
      });

      setPdfUploadResult(
        `Parsed ${res.questionsParsed} questions (${res.matchedAnswers} answers matched) and generated 4 sets (A, B, C, D). Exam "${res.subject}" was created and assigned to ${res.assignedBatch || 'no batch'}. Start it from Exam Management when ready.`
      );
      setQuestionPdfFile(null);
      setAnswerKeyFile(null);
      setAnswerKeyText('');
      apiRequest<any[]>('/admin/questions').then(setQuestions).catch(console.error);
      apiRequest<Examination[]>('/admin/examinations').then(setExaminations).catch(console.error);
      apiRequest<EmployeeDetailDto[]>('/admin/employees/details').then(setEmployees).catch(console.error);
    } catch (err: any) {
      setPdfUploadError(err.message || 'Failed to upload question paper PDF.');
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleDeleteExamination = async (examId: number, title: string) => {
    if (!window.confirm(`Remove "${title}" from assigned examinations?`)) return;
    try {
      await apiRequest(`/admin/examinations/${examId}`, { method: 'DELETE' });
      setExaminations((prev) => prev.filter((ex) => ex.id !== examId));
      apiRequest<any[]>('/admin/questions').then(setQuestions).catch(console.error);
    } catch (err: any) {
      alert(err.message || 'Failed to remove examination.');
    }
  };

  // Fetch contextual tab data on demand
  useEffect(() => {
    if (activeTab === 'questions') {
      if (questions.length === 0) {
        apiRequest<any[]>('/admin/questions').then(setQuestions).catch(console.error);
      }
      apiRequest<any[]>('/admin/coding-problems').then(setCustomCodingProblems).catch(() => { });
    } else if (activeTab === 'examinations') {
      apiRequest<Examination[]>('/admin/examinations').then(setExaminations).catch(console.error);
    } else if (activeTab === 'students') {
      apiRequest<EmployeeDetailDto[]>('/admin/employees/details').then(setEmployees).catch(console.error);
      apiRequest<any[]>('/admin/intake/submissions')
        .then((rows) => setPendingIntakeCount(Array.isArray(rows) ? rows.length : 0))
        .catch(() => {});
    } else if (activeTab === 'auditLogs') {
      apiRequest<any[]>('/admin/audit-logs').then(setAuditLogs).catch(console.error);
    } else if (activeTab === 'certificates') {
      apiRequest<any[]>('/certificates/all').then(setAllCertificates).catch(console.error);
    }
  }, [activeTab]);

  // Poll active participants in Live Proctoring tab every 3s
  useEffect(() => {
    if (activeTab !== 'proctoring') return;
    const poll = window.setInterval(() => {
      apiRequest<LiveParticipant[]>('/admin/proctoring/participants')
        .then(setParticipants)
        .catch(() => {});
    }, 3000);
    return () => clearInterval(poll);
  }, [activeTab]);

  // Poll live candidate camera snapshot every 500ms (with in-flight guard) when Admin clicks on a candidate
  useEffect(() => {
    if (!inspectedParticipant) {
      setLiveSnapshot(null);
      return;
    }
    let inFlight = false;
    const fetchSnap = () => {
      if (inFlight) return;
      inFlight = true;
      apiRequest<any>(`/admin/proctoring/snapshot/${inspectedParticipant.attemptUuid}`)
        .then(setLiveSnapshot)
        .catch(() => {})
        .finally(() => {
          inFlight = false;
        });
    };
    fetchSnap();
    const timer = window.setInterval(fetchSnap, 500);
    return () => clearInterval(timer);
  }, [inspectedParticipant]);

  useEffect(() => {
    if (!inspectedParticipant) {
      setInspectedAttempt(null);
      return;
    }
    let active = true;
    const refreshAttemptInspection = () => {
      apiRequest<any>(`/admin/proctoring/${inspectedParticipant.attemptUuid}/inspect`)
        .then((attempt) => { if (active) setInspectedAttempt(attempt); })
        .catch(() => {});
    };
    refreshAttemptInspection();
    const timer = window.setInterval(refreshAttemptInspection, 2000);
    return () => { active = false; window.clearInterval(timer); };
  }, [inspectedParticipant]);

const handleSetExamActive = async (
  exam: Examination,
  active: boolean,
  batchKeys: string[] = []
) => {
  setTogglingExamId(exam.id);
  try {
    await apiRequest(`/admin/examinations/${exam.id}/${active ? 'start' : 'end'}`, {
      method: 'POST',
      body: JSON.stringify({ batchKeys }),
    });
    const updated = await apiRequest<Examination[]>('/admin/examinations');
    setExaminations(updated);
    setExamBatchChoice(null);
  } catch (err: any) {
    alert(`Failed to update exam state: ${err.message}`);
  } finally {
    setTogglingExamId(null);
  }
};

const handleToggleExamActive = async (exam: Examination) => {
  const statuses = exam.batchStatuses || [];
  if (statuses.length === 0) {
    await handleSetExamActive(exam, !exam.isActive);
    return;
  }

  setExamBatchChoice({
    exam,
    selectedStartKeys: statuses.filter((status) => !status.active).map((status) => status.batchKey),
    selectedEndKeys: statuses.filter((status) => status.active).map((status) => status.batchKey),
  });
};

const refreshEmployees = () => {
  apiRequest<EmployeeDetailDto[]>('/admin/employees/details').then(setEmployees).catch(console.error);
  fetchAllData();
};

const handleResendActivation = async (empId: number) => {
  if (sentInviteIds[empId]) {
    setRosterNotice({
      type: 'error',
      text: 'An activation invitation has already been sent to this student.',
    });
    return;
  }
  setRosterNotice(null);
  setSendingInviteId(empId);
  try {
    const res: any = await apiRequest(`/admin/employees/${empId}/resend-activation`, { method: 'POST' });
    if (res.emailSent !== false) {
      setSentInviteIds((prev) => ({ ...prev, [empId]: true }));
    }
    setRosterNotice({
      type: res.emailSent === false ? 'error' : 'success',
      text: res.message || 'Activation invitation resent successfully.',
    });
    refreshEmployees();
  } catch (err: any) {
    setRosterNotice({
      type: 'error',
      text: `Error resending invitation: ${err.message}`,
    });
  } finally {
    setSendingInviteId(null);
  }
};

const handleToggleStatus = async (empId: number, currentStatus: string) => {
  const nextStatus = currentStatus === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
  try {
    await apiRequest(`/admin/employees/${empId}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status: nextStatus })
    });
    refreshEmployees();
  } catch (err: any) {
    alert(`Failed to update status: ${err.message}`);
  }
};

const handleDeleteEmployee = async (employee: EmployeeDetailDto) => {
  if (!window.confirm(`Permanently delete ${employee.fullName} and their assessment history? This cannot be undone.`)) return;
  try {
    await apiRequest(`/admin/employees/${employee.id}`, { method: 'DELETE' });
    setSelectedEmployeeIds((ids) => ids.filter((id) => id !== employee.id));
    setOpenEmployeeMenuId(null);
    refreshEmployees();
  } catch (err: any) {
    const detail = err.message === 'Error 404: Not Found'
      ? 'The running backend does not have the candidate delete route. Restart the backend from this project, then sign in again.'
      : err.message;
    alert(`Could not delete candidate: ${detail}`);
  }
};

const sendLiveProctorAction = async (participant: LiveParticipant, action: 'message' | 'warning' | 'end-session') => {
  if (action === 'end-session') {
    const reason = window.prompt(`End ${participant.employeeName}'s active exam? Their saved answers will be submitted. Enter a reason for the audit log:`);
    if (reason === null) return;
    try {
      await apiRequest(`/admin/proctoring/${participant.attemptUuid}/end-session`, {
        method: 'POST', body: JSON.stringify({ reason }),
      });
      setParticipants((current) => current.filter((item) => item.attemptUuid !== participant.attemptUuid));
    } catch (error) {
      alert(`Could not end candidate session: ${error instanceof Error ? error.message : 'Request failed'}`);
    }
    return;
  }
  const message = window.prompt(action === 'warning' ? `Send a formal warning to ${participant.employeeName}. State the observed behavior:` : `Send a message to ${participant.employeeName}:`);
  if (!message?.trim()) return;
  try {
    await apiRequest(`/admin/proctoring/${participant.attemptUuid}/${action}`, {
      method: 'POST', body: JSON.stringify({ message: message.trim() }),
    });
  } catch (error) {
    alert(`Could not ${action === 'warning' ? 'send warning' : 'send message'}: ${error instanceof Error ? error.message : 'Request failed'}`);
  }
};

const runBulkEmployeeAction = async (action: 'credentials' | 'unlock' | 'suspend' | 'activate' | 'delete') => {
  const selected = filteredEmployees.filter((employee) => selectedEmployeeIds.includes(employee.id));
  if (!selected.length) return;
  const description = action === 'credentials' ? 'reset credentials and download a password file for' : action === 'unlock' ? 'unlock login access for' : action === 'suspend' ? 'suspend' : action === 'activate' ? 'activate' : 'permanently delete, including assessment history for';
  if (!window.confirm(`Are you sure you want to ${description} ${selected.length} selected candidate(s)?`)) return;
  try {
    if (action === 'credentials') {
      const credentials: Array<{ name: string; email: string; username: string; password: string }> = [];
      const failures: string[] = [];
      for (const employee of selected) {
        try {
          const result = await apiRequest<{ email: string; username: string; newPassword: string }>(`/admin/employees/${employee.id}/reset-credentials`, {
            method: 'POST', body: JSON.stringify({ generatePassword: true, unlockLogin: true })
          });
          credentials.push({ name: employee.fullName, email: result.email, username: result.username, password: result.newPassword });
        } catch (error) {
          failures.push(`${employee.fullName}: ${error instanceof Error ? error.message : 'failed'}`);
        }
      }
      if (credentials.length) {
        const escapeCsv = (value: string) => `"${String(value ?? '').replace(/"/g, '""')}"`;
        const csv = [['Candidate Name', 'Email', 'Username', 'Temporary Password'], ...credentials.map((row) => [row.name, row.email, row.username, row.password])]
          .map((row) => row.map(escapeCsv).join(',')).join('\r\n');
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `candidate-credentials-${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        URL.revokeObjectURL(url);
      }
      if (failures.length) alert(`${credentials.length} credential(s) updated and downloaded. ${failures.length} failed:\n${failures.join('\n')}`);
      else alert(`${credentials.length} credential(s) updated. Store the downloaded password file securely and delete it after distribution.`);
      setSelectedEmployeeIds([]);
      refreshEmployees();
      return;
    }
    const failures: string[] = [];
    const succeeded: number[] = [];
    for (const employee of selected) {
      try {
        if (action === 'unlock') {
          await apiRequest(`/admin/employees/${employee.id}/reset-login`, { method: 'POST' });
        } else if (action === 'delete') {
          await apiRequest(`/admin/employees/${employee.id}`, { method: 'DELETE' });
        } else {
          await apiRequest(`/admin/employees/${employee.id}/status`, {
            method: 'PUT', body: JSON.stringify({ status: action === 'suspend' ? 'SUSPENDED' : 'ACTIVE' })
          });
        }
        succeeded.push(employee.id);
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'Request failed';
        failures.push(`${employee.fullName} (${employee.employeeCode}): ${reason}`);
      }
    }
    setSelectedEmployeeIds((ids) => ids.filter((id) => !succeeded.includes(id)));
    await refreshEmployees();
    if (failures.length) {
      const details = failures.join('\n');
      const staleServerHint = failures.some((failure) => failure.includes('404'))
        ? '\nA 404 means the API instance on localhost:8080 does not recognize that route or candidate ID. Restart the backend from this project, then refresh the roster.'
        : '';
      alert(`${succeeded.length} account(s) updated; ${failures.length} failed:\n${details}${staleServerHint}`);
    }
  } catch (err: any) {
    alert(`Some selected accounts could not be updated: ${err.message}. Refresh the roster to review current status.`);
    refreshEmployees();
  }
};

const handleOpenReview = async (subId: number) => {
  try {
    const detail = await apiRequest<SubmissionDetail>(`/evaluator/submissions/${subId}`);
    setSelectedSubmission(detail);
    setReviewModalTab('paper');
    setCorrectionScore(detail.finalScore);
    setCorrectionReason('');
    setCorrectionRemarks('');
    const initialPseudoMarks: Record<number, number> = {};
    (detail.reviews || []).forEach((r) => {
      initialPseudoMarks[r.displayOrder] = r.marksAwarded ?? 0;
    });
    setPseudoMarks(initialPseudoMarks);
    setPseudoEvalRemarks(detail.remarks || '');
  } catch (err: any) {
    alert(`Could not load submission: ${err.message}`);
  }
};

const handleEvaluatePseudocode = async () => {
  if (!selectedSubmission) return;
  try {
    setEvaluatingPseudo(true);
    const questionMarks = (selectedSubmission.reviews || [])
      .filter((r) => r.questionType === 'PSEUDOCODE')
      .map((r) => ({
        displayOrder: r.displayOrder,
        marksAwarded: Number(pseudoMarks[r.displayOrder] ?? 0),
      }));

    const updated = await apiRequest<SubmissionDetail>(
      `/evaluator/submissions/${selectedSubmission.submissionId}/evaluate-pseudocode`,
      {
        method: 'POST',
        body: JSON.stringify({
          questionMarks,
          remarks: pseudoEvalRemarks,
        }),
      }
    );
    setSelectedSubmission(updated);
    alert('Pseudocode test evaluated and official score published successfully!');
    fetchAllData();
  } catch (err: any) {
    alert(`Evaluation failed: ${err.message}`);
  } finally {
    setEvaluatingPseudo(false);
  }
};

const handleApplyCorrection = async () => {
  if (!selectedSubmission || !correctionReason.trim()) {
    alert('Please provide a mandatory justification/reason for the score correction.');
    return;
  }

  try {
    setCorrecting(true);
    const updated = await apiRequest<SubmissionDetail>(`/evaluator/submissions/${selectedSubmission.submissionId}/correct`, {
      method: 'POST',
      body: JSON.stringify({
        revisedScore: Number(correctionScore),
        reason: correctionReason,
        remarks: correctionRemarks,
      }),
    });

    setSelectedSubmission(updated);
    alert('Official score correction recorded and audit trail updated successfully!');
    fetchAllData();
  } catch (err: any) {
    alert(`Correction failed: ${err.message}`);
  } finally {
    setCorrecting(false);
  }
};

const handleDownloadSubmissionExcel = async (sub: { submissionId: number; employeeCode: string; subject: string }) => {
  try {
    setDownloadingId(sub.submissionId);
    await downloadBlob(
      `/evaluator/submissions/${sub.submissionId}/export-excel`,
      `AI_SAMRAT_Submission_${sub.employeeCode}_${sub.subject}.xlsx`
    );
  } catch (err: any) {
    alert(`Download failed: ${err.message}`);
  } finally {
    setDownloadingId(null);
  }
};

const handleDownloadAllSubmissionsExcel = async () => {
  try {
    setDownloadingAll(true);
    await downloadBlob(
      '/evaluator/submissions/export-all-excel',
      'AI_SAMRAT_Submissions_Master_Roster.xlsx'
    );
  } catch (err: any) {
    alert(`Master export failed: ${err.message}`);
  } finally {
    setDownloadingAll(false);
  }
};

const handleDeleteSubmission = async (sub: SubmissionDetail) => {
  if (
    !window.confirm(
      `Delete Submission #${sub.submissionId} for "${sub.employeeName}" (${sub.subject})?\n\nThis will permanently remove this submission record, attempt history, and any certificate generated for it.`
    )
  ) {
    return;
  }
  try {
    setDeletingSubmissionId(sub.submissionId);
    await apiRequest(`/evaluator/submissions/${sub.submissionId}`, { method: 'DELETE' });
    setSubmissions((prev) => prev.filter((item) => item.submissionId !== sub.submissionId));
    setSelectedSubmissionIds((prev) => prev.filter((id) => id !== sub.submissionId));
    if (selectedSubmission?.submissionId === sub.submissionId) {
      setSelectedSubmission(null);
    }
    apiRequest<any[]>('/certificates/all').then(setAllCertificates).catch(() => { });
    fetchAllData();
  } catch (err: any) {
    alert(`Failed to delete submission: ${err.message}`);
  } finally {
    setDeletingSubmissionId(null);
  }
};

const handleBulkDeleteSubmissions = async () => {
  if (selectedSubmissionIds.length === 0) return;
  if (
    !window.confirm(
      `Delete ${selectedSubmissionIds.length} selected submission(s)?\n\nThis will permanently remove the selected submission records, attempt histories, and any certificates generated for them.`
    )
  ) {
    return;
  }
  try {
    setBulkDeletingSubmissions(true);
    await apiRequest('/evaluator/submissions/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ ids: selectedSubmissionIds }),
    });
    const removedSet = new Set(selectedSubmissionIds);
    setSubmissions((prev) => prev.filter((item) => !removedSet.has(item.submissionId)));
    if (selectedSubmission && removedSet.has(selectedSubmission.submissionId)) {
      setSelectedSubmission(null);
    }
    setSelectedSubmissionIds([]);
    apiRequest<any[]>('/certificates/all').then(setAllCertificates).catch(() => { });
    fetchAllData();
  } catch (err: any) {
    alert(`Failed to delete selected submissions: ${err.message}`);
  } finally {
    setBulkDeletingSubmissions(false);
  }
};

const toggleSubmissionSelection = (submissionId: number) => {
  setSelectedSubmissionIds((prev) =>
    prev.includes(submissionId) ? prev.filter((id) => id !== submissionId) : [...prev, submissionId]
  );
};

const toggleSelectAllVisibleSubmissions = (visibleIds: number[]) => {
  if (visibleIds.length === 0) return;
  const allSelected = visibleIds.every((id) => selectedSubmissionIds.includes(id));
  if (allSelected) {
    setSelectedSubmissionIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
  } else {
    setSelectedSubmissionIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
  }
};

const handleDownloadExecutiveExcel = async () => {
  try {
    setExportingSection('overview');
    await downloadBlob('/admin/reports/excel', 'AI_SAMRAT_Executive_Report.xlsx');
  } catch (err: any) {
    alert(`Executive report export failed: ${err.message}`);
  } finally {
    setExportingSection(null);
  }
};

const handleDownloadEmployeesExcel = async () => {
  try {
    setExportingSection('students');
    await downloadBlob('/admin/employees/export-excel', 'AI_SAMRAT_Employee_Roster.xlsx');
  } catch (err: any) {
    alert(`Student roster export failed: ${err.message}`);
  } finally {
    setExportingSection(null);
  }
};

const handleExportBulkPasswordsExcel = async () => {
  try {
    setExportingSection('bulk-passwords');
    await downloadBlob('/admin/employees/export-new-passwords-excel', 'AI_SAMRAT_Student_New_Passwords.xlsx');
  } catch (err: any) {
    alert(`New passwords export failed: ${err.message}`);
  } finally {
    setExportingSection(null);
  }
};

const handleAssignBulkPasswords = async (e: React.FormEvent) => {
  e.preventDefault();
  if (bulkPwdMode === 'CUSTOM' && bulkCustomPassword.trim().length < 6) {
    alert('Custom password must be at least 6 characters.');
    return;
  }
  setAssigningBulkPasswords(true);
  try {
    const res: any = await apiRequest('/admin/employees/assign-new-passwords', {
      method: 'POST',
      body: JSON.stringify({
        mode: bulkPwdMode,
        customPassword: bulkPwdMode === 'CUSTOM' ? bulkCustomPassword.trim() : null,
        unlockLogin: bulkUnlockLogin,
        includeTestEmployees: bulkIncludeTestEmployees,
      }),
    });
    setHasGeneratedBulkPasswords(true);
    setShowBulkPasswordModal(false);
    setRosterNotice({
      type: 'success',
      text: `${res.message || `Assigned new passwords to ${res.updatedCount} student(s).`} Downloading Excel...`,
    });
    await refreshEmployees();
    await downloadBlob('/admin/employees/export-new-passwords-excel', 'AI_SAMRAT_Student_New_Passwords.xlsx');
  } catch (err: any) {
    alert(`Failed to assign new passwords: ${err.message}`);
  } finally {
    setAssigningBulkPasswords(false);
  }
};

const handleDownloadQuestionsExcel = async () => {
  try {
    setExportingSection('questions');
    const param = selectedSubject && selectedSubject !== 'All' ? `?subject=${encodeURIComponent(selectedSubject)}` : '';
    await downloadBlob(`/admin/questions/export-excel${param}`, 'AI_SAMRAT_Question_Bank_600.xlsx');
  } catch (err: any) {
    alert(`Question bank export failed: ${err.message}`);
  } finally {
    setExportingSection(null);
  }
};

const handleDownloadCertificatesExcel = async () => {
  try {
    setExportingSection('certificates');
    await downloadBlob('/admin/certificates/export-excel', 'AI_SAMRAT_Certificates_Registry.xlsx');
  } catch (err: any) {
    alert(`Certificates export failed: ${err.message}`);
  } finally {
    setExportingSection(null);
  }
};

const handleDownloadExaminationsExcel = async () => {
  try {
    setExportingSection('examinations');
    await downloadBlob('/admin/examinations/export-excel', 'AI_SAMRAT_Examinations_Catalog.xlsx');
  } catch (err: any) {
    alert(`Examinations export failed: ${err.message}`);
  } finally {
    setExportingSection(null);
  }
};

const handleRevokeCertificate = async () => {
  if (!revokingCert || !revocationReasonText.trim()) {
    alert('Please state a valid revocation reason.');
    return;
  }
  try {
    setSubmittingRevocation(true);
    await apiRequest(`/certificates/${encodeURIComponent(revokingCert.certificateCode)}/revoke`, {
      method: 'POST',
      body: JSON.stringify({ reason: revocationReasonText.trim() }),
    });
    alert(`Official Certificate ${revokingCert.certificateCode} has been revoked.`);
    setRevokingCert(null);
    setRevocationReasonText('');
    // Refresh certificates
    apiRequest<any[]>('/certificates/all').then(setAllCertificates).catch(console.error);
    fetchAllData();
  } catch (err: any) {
    alert(`Revocation action failed: ${err.message}`);
  } finally {
    setSubmittingRevocation(false);
  }
};

const handleIssueCertificate = async (subId: number) => {
  try {
    setIssuingCertId(subId);
    const res: any = await apiRequest(`/evaluator/submissions/${subId}/issue-certificate`, {
      method: 'POST',
    });
    if (res.success && res.certificateCode) {
      setCertIssuedCodes((prev) => ({ ...prev, [subId]: res.certificateCode }));
      alert(`Certificate successfully issued! Official Code: ${res.certificateCode}`);
      fetchAllData();
    }
  } catch (err: any) {
    alert(`Failed to issue certificate: ${err.message}`);
  } finally {
    setIssuingCertId(null);
  }
};

if (loading && !stats) {
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="flex flex-col items-center space-y-3">
        <RefreshCw className="w-8 h-8 text-blue-600 animate-spin" />
        <p className="text-sm text-slate-500 font-medium">Loading Command Center Telemetry...</p>
      </div>
    </div>
  );
}

// Filtered students
const filteredEmployees = students.filter(e => {
  const q = employeeSearch.toLowerCase();
  return (
    e.fullName?.toLowerCase().includes(q) ||
    e.email?.toLowerCase().includes(q) ||
    e.employeeCode?.toLowerCase().includes(q) ||
    e.department?.toLowerCase().includes(q) ||
    e.designation?.toLowerCase().includes(q)
  );
});

// Filtered questions
const filteredQuestions = questions.filter(q => {
  const matchSub = selectedSubject === 'All' || q.subject === selectedSubject;
  const matchSearch = !questionSearch || q.questionText.toLowerCase().includes(questionSearch.toLowerCase()) || q.topic.toLowerCase().includes(questionSearch.toLowerCase());
  return matchSub && matchSearch;
});

const activeExamCount = examinations.filter((exam: any) =>
  exam.active !== undefined ? exam.active : exam.isActive !== false
).length;
const selectedExamForControl = examinations.find(
  (exam) => String(exam.id) === examAssignmentTargetId
) || examinations[0] || null;
const selectedExamIsActive = selectedExamForControl
  ? selectedExamForControl.batchStatuses?.length
    ? selectedExamForControl.batchStatuses.some((status) => status.active)
    : selectedExamForControl.isActive
  : false;
const groupTwoCount = students.filter((employee) => /vvit|bmsit/i.test(`${employee.designation || ''} ${employee.department || ''}`)).length;
const groupOneCount = students.length - groupTwoCount;
const assignedCandidateCount = (examId: number) => students.filter((employee) => {
  const assigned = employee.assignedExamIds?.trim();
  return assigned?.toUpperCase() === 'ALL' || Boolean(assigned?.split(',').some((id) => Number(id.trim()) === examId));
}).length;
const overviewPage = activeTab === 'overview';
const pageDetails: Record<string, { title: string; description: string }> = {
  overview: { title: 'Command Center', description: 'A current view of candidates, exam activity, and submitted results.' },
  students: { title: 'Student Management', description: 'Manage candidate accounts, invitations, groups, and assessment access.' },
  examinations: { title: 'Exam Management', description: 'Manage the examination catalog and coding assessment availability.' },
  proctoring: { title: 'Live Proctoring', description: 'Review candidates in active assessment sessions.' },
  submissions: { title: 'Answer-Sheet Review', description: 'Review submitted assessments and evaluation status.' },
  coding: { title: 'Coding Assessment Lab', description: 'Manage coding assessment content and candidate submissions.' },
  questions: { title: 'Question Bank', description: 'Create, review, and assign assessment content.' },
  certificates: { title: 'Certificates Registry', description: 'Review issued credentials and verification records.' },
  auditLogs: { title: 'Audit Logs', description: 'Review recorded administrative and assessment events.' },
  teamAccess: { title: 'Team Access', description: 'Create assessment staff accounts and assign module permissions.' },
};
const currentPage = pageDetails[activeTab] || { title: 'Assessment Administration', description: 'Manage assessment operations.' };

return (
  <div className="p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Administration</p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900">{currentPage.title}</h1>
        <p className="mt-1 text-sm text-slate-600">{currentPage.description}</p>
      </div>
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          onClick={fetchAllData}
          disabled={refreshing}
          className="flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 transition disabled:opacity-60"
          aria-label="Refresh dashboard data"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Refreshing…' : 'Refresh data'}</span>
        </button>

        {overviewPage && (
          <button
            onClick={handleDownloadExecutiveExcel}
            disabled={exportingSection === 'overview'}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white transition"
          >
            <Download className="w-4 h-4" />
            <span>{exportingSection === 'overview' ? 'Exporting…' : 'Export report'}</span>
          </button>
        )}
      </div>
    </div>

    {loadError && (
      <div role="alert" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
        <span>{stats ? 'Refresh failed. The figures below may be out of date.' : loadError}</span>
        <button type="button" onClick={fetchAllData} className="font-semibold underline underline-offset-2">Try again</button>
      </div>
    )}

    {overviewPage && loading && !stats && (
      <div role="status" className="rounded-lg border border-slate-200 bg-white px-5 py-8 text-sm text-slate-600">Loading command center data…</div>
    )}

    {/* TAB 1: EXECUTIVE ANALYTICS */}
    {activeTab === 'overview' && stats && (
      <div className="space-y-8 animate-in fade-in duration-200">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-xs">
            <div className="text-xs font-medium text-slate-600">Candidate accounts</div>
            <div className="text-3xl font-extrabold text-slate-900 mt-1">{stats.totalEmployees}</div>
            <div className="text-[11px] text-slate-500 mt-2">Registered in this workspace</div>
          </div>

          <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-xs">
            <div className="text-xs font-medium text-slate-600">Live exam attempts</div>
            <div className="text-3xl font-semibold text-slate-900 mt-1">{stats.ongoingExamsCount}</div>
            <div className="text-[11px] text-slate-500 mt-2">Candidates currently in progress</div>
          </div>

          <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-xs">
            <div className="text-xs font-medium text-slate-600">Average final score</div>
            <div className="text-3xl font-semibold text-blue-700 mt-1">{stats.completedSubmissions > 0 ? Number(stats.averageScore).toFixed(1) : '—'}</div>
            <div className="text-[11px] text-slate-500 mt-2">{stats.completedSubmissions > 0 ? `Pass rate: ${stats.passPercentage}%` : 'No completed assessments yet'}</div>
          </div>

          <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-xs">
            <div className="text-xs font-medium text-slate-600">Valid certificates</div>
            <div className="text-3xl font-semibold text-slate-900 mt-1">{stats.certificatesIssued}</div>
            <div className="text-[11px] text-slate-500 mt-2">{stats.distinctionCount} distinction results</div>
          </div>
        </div>

        {/* Subject Performance Chart */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Average final marks by subject</h2>
          {stats.completedSubmissions === 0 || Object.keys(stats.subjectWiseAvgScores || {}).length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-5 py-8 text-center">
              <p className="text-sm font-medium text-slate-700">No assessment results to chart yet</p>
              <p className="mt-1 text-xs text-slate-500">Subject averages will appear after candidates submit assessments.</p>
            </div>
          ) : <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={Object.entries(stats.subjectWiseAvgScores || {}).map(([subject, score]) => ({
                  subject,
                  score,
                }))}
              >
                <XAxis dataKey="subject" tick={{ fill: '#64748B', fontSize: 11 }} />
                <YAxis tick={{ fill: '#64748B', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#FFFFFF', borderColor: '#E2E8F0', borderRadius: '8px', color: '#0F172A' }}
                />
                <Bar dataKey="score" fill="#1E40AF" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>}
        </div>
      </div>
    )}

    {activeTab === 'teamAccess' && user?.role === 'SUPER_ADMIN' && <TeamAccessPage />}

    {/* TAB 2: ROSTER & PROVISIONING */}
    {activeTab === 'students' && (
      <div className="space-y-6 animate-in fade-in duration-200">
        <div className="flex flex-col md:flex-row md:items-center justify-end gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowBulkCandidateImport(true)}
              className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Import CSV / XLSX</span>
            </button>
            <button
              type="button"
              onClick={() => setShowBulkIntakeModal(true)}
              className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-sm font-medium text-indigo-700 transition hover:bg-indigo-100"
            >
              <ClipboardList className="h-4 w-4" />
              <span>Bulk Import</span>
              {pendingIntakeCount > 0 && (
                <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {pendingIntakeCount}
                </span>
              )}
            </button>
            <button
              onClick={() => setShowBulkPasswordModal(true)}
              className="flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 transition shadow-xs"
            >
              <KeyRound className="w-4 h-4" />
              <span>Assign New Passwords</span>
            </button>

            {hasGeneratedBulkPasswords && (
              <button
                onClick={handleExportBulkPasswordsExcel}
                disabled={exportingSection === 'bulk-passwords'}
                className="flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 transition shadow-xs"
              >
                <Download className="w-4 h-4" />
                <span>{exportingSection === 'bulk-passwords' ? 'Exporting...' : 'Export New Passwords (.xlsx)'}</span>
              </button>
            )}

            <button
              onClick={handleDownloadEmployeesExcel}
              disabled={exportingSection === 'students'}
              className="flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 transition shadow-xs"
            >
              <Download className="w-4 h-4" />
              <span>{exportingSection === 'students' ? 'Exporting...' : 'Export Students (.xlsx)'}</span>
            </button>

            <button
              onClick={() => setShowAddEmployeeModal(true)}
              className="flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 transition shadow-xs"
            >
              <UserPlus className="w-4 h-4" />
              <span>Add candidate</span>
            </button>
          </div>
        </div>

        {/* Search bar */}
        {rosterNotice && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between ${rosterNotice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
          >
            <span>{rosterNotice.text}</span>
            <button
              type="button"
              onClick={() => setRosterNotice(null)}
              className="ml-3 text-slate-400 hover:text-slate-700 font-bold"
            >
              ×
            </button>
          </div>
        )}

        <div className="flex items-center space-x-3 bg-white p-3 rounded-xl border border-slate-200">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search by student name or email..."
            value={employeeSearch}
            onChange={(e) => setEmployeeSearch(e.target.value)}
            className="w-full text-xs bg-transparent focus:outline-none text-slate-800 placeholder-slate-400"
          />
        </div>

        {/* Student Table */}
        {selectedEmployeeIds.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm">
          <div>
            <span className="font-medium text-blue-900">{students.filter((employee) => selectedEmployeeIds.includes(employee.id)).length} candidate(s) selected</span>
            <p className="mt-1 text-[11px] text-blue-800">Select one candidate for individual access, or several candidates to assign the same exams as a group.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setAssigningEmployees(students.filter((employee) => selectedEmployeeIds.includes(employee.id)))} className="rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800">Assign exams to selected</button>
            <button type="button" onClick={() => void runBulkEmployeeAction('credentials')} className="rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-900">Reset credentials + download</button>
            <button type="button" onClick={() => void runBulkEmployeeAction('unlock')} className="rounded-md border border-blue-300 bg-white px-3 py-1.5 text-xs font-medium text-blue-800">Reset login access</button>
            <button type="button" onClick={() => void runBulkEmployeeAction('suspend')} className="rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-800">Suspend selected</button>
            <button type="button" onClick={() => void runBulkEmployeeAction('activate')} className="rounded-md border border-emerald-300 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800">Activate selected</button>
            {user?.role === 'SUPER_ADMIN' && <button type="button" onClick={() => void runBulkEmployeeAction('delete')} className="rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-800">Delete selected</button>}
            <button type="button" onClick={() => setSelectedEmployeeIds([])} className="rounded-md px-2 py-1.5 text-xs text-slate-600">Clear selection</button>
          </div>
        </div>}
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="p-4"><input aria-label="Select all visible candidates" type="checkbox" checked={filteredEmployees.length > 0 && filteredEmployees.every((employee) => selectedEmployeeIds.includes(employee.id))} onChange={(event) => setSelectedEmployeeIds((current) => event.target.checked ? Array.from(new Set([...current, ...filteredEmployees.map((employee) => employee.id)])) : current.filter((id) => !filteredEmployees.some((employee) => employee.id === id)))} className="h-4 w-4 rounded border-slate-300 text-blue-700" /></th>
                <th className="p-4">Candidate Name</th>
                <th className="p-4">Registered Email</th>
                <th className="p-4">Department / Designation</th>
                <th className="p-4">Account Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-500">
                    {employeeSearch
                      ? 'No candidates match these filters.'
                      : 'No candidate accounts are available.'}
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/80 transition">
                    <td className="p-4"><input aria-label={`Select ${e.fullName}`} type="checkbox" checked={selectedEmployeeIds.includes(e.id)} onChange={(event) => setSelectedEmployeeIds((current) => event.target.checked ? [...current, e.id] : current.filter((id) => id !== e.id))} className="h-4 w-4 rounded border-slate-300 text-blue-700" /></td>
                    <td className="p-4 font-semibold text-slate-900">{e.fullName}</td>
                    <td className="p-4 text-slate-600">{e.email}</td>
                    <td className="p-4">
                      <div className="font-medium text-slate-700">{e.department || '—'}</div>
                      <div className="mt-1 text-[11px] text-slate-500">{e.designation || 'No cohort / designation'}</div>
                    </td>
                    <td className="p-4">
                      {e.accountStatus === 'ACTIVE' ? (
                        <span className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center space-x-1 w-max">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>ACTIVE</span>
                        </span>
                      ) : e.accountStatus === 'PENDING_ACTIVATION' ? (
                        <span className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200 flex items-center space-x-1 w-max">
                          <Lock className="w-3 h-3" />
                          <span>PENDING ACTIVATION</span>
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200 w-max">
                          {e.accountStatus}
                        </span>
                      )}
                    </td>
                    <td className="p-4">
                      <div className="relative flex justify-end">
                      {e.accountStatus === 'PENDING_ACTIVATION' && (
                        <button
                          onClick={() => handleResendActivation(e.id)}
                          disabled={sendingInviteId === e.id || !!sentInviteIds[e.id]}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${sentInviteIds[e.id]
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 cursor-not-allowed'
                              : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border-blue-200 disabled:opacity-50'
                            }`}
                          title={sentInviteIds[e.id] ? 'Invitation already sent' : 'Send Activation Invitation'}
                        >
                          {sendingInviteId === e.id
                            ? 'Sending...'
                            : sentInviteIds[e.id]
                              ? 'Invite Sent ✓'
                              : 'Resend Invite'}
                        </button>
                      )}

                      <button type="button" aria-label={`More actions for ${e.fullName}`} aria-expanded={openEmployeeMenuId === e.id} onClick={() => setOpenEmployeeMenuId((id) => id === e.id ? null : e.id)} className="rounded-md border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-50"><MoreHorizontal className="h-4 w-4" /></button>
                      {openEmployeeMenuId === e.id && <div className="absolute right-0 top-10 z-20 w-48 rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg">
                        <button type="button" onClick={() => { setResettingEmployee(e); setOpenEmployeeMenuId(null); }} className="block w-full rounded px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50">Reset Credentials</button>
                        <button type="button" onClick={() => { setAssigningEmployee(e); setOpenEmployeeMenuId(null); }} className="block w-full rounded px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50">Assign / Reassign</button>
                        <button type="button" onClick={() => { void handleToggleStatus(e.id, e.accountStatus); setOpenEmployeeMenuId(null); }} className="block w-full rounded px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50">{e.accountStatus === 'ACTIVE' ? 'Suspend' : 'Activate'}</button>
                        {user?.role === 'SUPER_ADMIN' && <button type="button" onClick={() => void handleDeleteEmployee(e)} className="block w-full rounded px-3 py-2 text-left text-xs text-rose-700 hover:bg-rose-50">Delete candidate</button>}
                      </div>}
                      </div>
                    </td>
                  </tr>
                )))}
            </tbody>
          </table>
        </div>
      </div>
    )}

    {/* TAB: EXAMINATION MANAGEMENT (INTERFACE 13) */}
    {activeTab === 'examinations' && (
      <div className="space-y-6 animate-in fade-in duration-200">
        <div className="flex flex-col md:flex-row md:items-center justify-end gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => setShowPseudocodeModal(true)}
              className="flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 transition shadow-xs"
            >
              <Code className="w-4 h-4" />
              <span>Create Pseudocode Test</span>
            </button>
            {selectedExamForControl && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleExamActive(selectedExamForControl)}
                  disabled={togglingExamId === selectedExamForControl.id}
                  className={`flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-bold transition shadow-xs disabled:opacity-50 ${
                    selectedExamIsActive
                      ? 'bg-rose-600 text-white hover:bg-rose-700'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                  }`}
                >
                  <span>
                    {togglingExamId === selectedExamForControl.id
                      ? 'Updating...'
                      : selectedExamIsActive
                        ? 'End Exam'
                        : 'Start Exam'}
                  </span>
                </button>
                <span className={`text-[10px] font-bold ${selectedExamIsActive ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {selectedExamIsActive ? 'EXAM IS ONGOING' : 'EXAM IS STOPPED'}
                </span>
              </div>
            )}
            <button
              onClick={handleDownloadExaminationsExcel}
              disabled={exportingSection === 'examinations'}
              className="flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition shadow-xs"
            >
              <Download className="w-4 h-4" />
              <span>{exportingSection === 'examinations' ? 'Exporting...' : 'Export Exam Catalog (.xlsx)'}</span>
            </button>
            <span className="text-xs font-medium px-3 py-1.5 rounded-lg bg-slate-50 text-slate-700 border border-slate-200">
              {examinations.length} catalog {examinations.length === 1 ? 'exam' : 'exams'} · {activeExamCount} enabled
            </span>
          </div>
        </div>

        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Candidate access &amp; batches</h3>
              <p className="mt-1 text-xs text-slate-600">Assign an exam to a full batch or choose candidates individually. Existing exam access is preserved unless you choose to replace it.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Exam to assign"
                value={examAssignmentTargetId || (examinations[0] ? String(examinations[0].id) : '')}
                onChange={(event) => setExamAssignmentTargetId(event.target.value)}
                disabled={!examinations.length}
                className="min-w-56 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 disabled:bg-slate-100"
              >
                {examinations.length ? examinations.map((exam) => <option key={exam.id} value={exam.id}>{exam.title} · {exam.code}</option>) : <option value="">No catalog exams</option>}
              </select>
              <button
                type="button"
                onClick={() => setAssigningExam(examinations.find((exam) => String(exam.id) === (examAssignmentTargetId || String(examinations[0]?.id))) || examinations[0] || null)}
                disabled={!examinations.length || !students.length}
                className="rounded-lg bg-blue-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Assign candidates
              </button>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded-lg bg-slate-50 px-3 py-2"><span className="text-xs text-slate-500">Roster available here</span><strong className="mt-0.5 block text-lg font-semibold text-slate-900">{students.length}</strong></div>
            <div className="rounded-lg bg-slate-50 px-3 py-2"><span className="text-xs text-slate-500">Group 1 · Shortlisted</span><strong className="mt-0.5 block text-lg font-semibold text-slate-900">{groupOneCount}</strong></div>
            <div className="rounded-lg bg-slate-50 px-3 py-2"><span className="text-xs text-slate-500">Group 2 · VVIT &amp; BMSIT</span><strong className="mt-0.5 block text-lg font-semibold text-slate-900">{groupTwoCount}</strong></div>
          </div>
          {!examinations.length && <p className="mt-3 text-xs text-amber-800">Create an exam from Question Bank first. Candidate selection and batch assignment will be available here as soon as it appears in the catalog.</p>}
          {examinations.length > 0 && !students.length && <p className="mt-3 text-xs text-amber-800">No candidate roster was returned. Refresh data or check that this account has access to candidate records.</p>}
        </section>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-4 rounded-lg bg-white border border-slate-200">
            <span className="text-xs text-slate-500 font-medium block">Examination catalog</span>
            <span className="text-2xl font-semibold text-slate-900 mt-1 block">{examinations.length}</span>
          </div>
          <div className="p-4 rounded-lg bg-white border border-slate-200">
            <span className="text-xs text-slate-500 font-medium block">Enabled examinations</span>
            <span className="text-2xl font-semibold text-slate-900 mt-1 block">{activeExamCount}</span>
          </div>
          <div className="p-4 rounded-lg bg-white border border-slate-200">
            <span className="text-xs text-slate-500 font-medium block">Candidates in progress</span>
            <span className="text-2xl font-semibold text-slate-900 mt-1 block">{participants.length}</span>
          </div>
        </div>

        {/* Filter Bar */}
        {examinations.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 bg-white p-3 rounded-xl border border-slate-200">
            <span className="text-xs font-semibold text-slate-500 mr-1">Subject Filter:</span>
            {['All', ...Array.from(new Set(examinations.map((ex: any) => ex.subject)))].map((sub: any) => (
              <button
                key={sub}
                onClick={() => setExamSubjectFilter(sub)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${examSubjectFilter === sub
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
              >
                {sub}
              </button>
            ))}
          </div>
        )}

        {/* Examinations Table */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full min-w-[1220px] text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="p-4">Exam Code</th>
                <th className="p-4">Title & Subject</th>
                <th className="p-4 text-center">Set</th>
                <th className="p-4">Duration</th>
                <th className="p-4">Questions & Marks</th>
                <th className="p-4">Passing %</th>
                <th className="p-4">Proctoring Policy</th>
                <th className="p-4 text-center">Status</th>
                <th className="p-4">Candidate access</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {examinations.length === 0 ? (
                <tr>
                      <td colSpan={10} className="p-8 text-center text-slate-500">
                    No examinations are in the catalog yet. Create an assessment from the Question Bank when you are ready.
                  </td>
                </tr>
              ) : (
                examinations
                  .filter((ex: any) => examSubjectFilter === 'All' || ex.subject === examSubjectFilter)
                  .map((ex: any) => (
                    <tr key={ex.id || ex.code} className="hover:bg-slate-50/80 transition">
                      <td className="p-4 font-mono font-bold text-slate-800">{ex.code}</td>
                      <td className="p-4">
                        <div className="font-bold text-slate-900 flex items-center space-x-2">
                          <span>{ex.title}</span>
                          {ex.examType === 'PSEUDOCODE' && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-100 text-indigo-700 border border-indigo-200">
                              PSEUDOCODE
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">{ex.subject}</div>
                      </td>
                      <td className="p-4 text-center">
                        <span className="px-2 py-0.5 rounded-md font-bold text-blue-700 bg-blue-50 border border-blue-200">
                          Set {ex.setName}
                        </span>
                      </td>
                      <td className="p-4 font-semibold">{ex.durationMinutes} mins</td>
                      <td className="p-4">{ex.totalQuestions} Questions • {ex.totalMarks} Marks</td>
                      <td className="p-4 font-bold text-emerald-700">{ex.passingPercentage}%</td>
                      <td className="p-4">
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                          5 Warnings Limit
                        </span>
                      </td>
                      <td className="p-4 text-center">
                        {ex.batchStatuses?.length > 0 ? (
                          <div className="flex flex-col items-center gap-1">
                            {ex.batchStatuses.map((batch: any) => (
                              <span
                                key={batch.batchKey}
                                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                  batch.active
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                    : 'border-rose-200 bg-rose-50 text-rose-700'
                                }`}
                              >
                                <span className={`h-1.5 w-1.5 rounded-full ${batch.active ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                                <span>{batch.batchName}: {batch.active ? 'ONGOING' : 'STOPPED'}</span>
                              </span>
                            ))}
                          </div>
                        ) : ex.isActive ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            <span>EXAM IS ONGOING</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[10px] font-bold text-rose-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                            <span>EXAM IS STOPPED</span>
                          </span>
                        )}
                      </td>
                      <td className="p-4">
                        <div className="font-semibold text-slate-800">{assignedCandidateCount(ex.id)} / {students.length}</div>
                        <button type="button" onClick={() => setAssigningExam(ex)} disabled={!students.length} className="mt-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-50">Assign by batch / individual</button>
                      </td>
                      <td className="p-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => handleDeleteExamination(ex.id, ex.title)}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 transition"
                          >
                            Remove
                          </button>
                        </div>
                      </td>
                    </tr>
                  )))}
            </tbody>
          </table>
        </div>
      </div>
    )}

    {/* TAB 4: LIVE PROCTORING WALL */}
    {activeTab === 'proctoring' && (
      <div className="space-y-6 animate-in fade-in duration-200">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <p className="text-sm text-slate-600">{participants.length} active {participants.length === 1 ? 'candidate' : 'candidates'}</p>
        </div>

        {participants.length === 0 ? (
          <div className="p-10 text-center text-slate-500 bg-white border border-slate-200 rounded-xl space-y-2">
            <Video className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold">No candidates currently taking examinations.</p>
            <p className="text-xs text-slate-500">Active candidate sessions will appear here when an assessment is in progress.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {participants.map((p) => (
              <div key={p.attemptUuid} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">{p.employeeName}</h4>
                    <p className="text-xs text-slate-500">{p.employeeCode} • {p.department}</p>
                  </div>
                  <span className={`px-2 py-1 rounded-md text-xs font-medium border ${p.isConnected ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>
                    {p.isConnected ? 'Connected' : 'Connection lost'}
                  </span>
                </div>

                <div className="aspect-video rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-center px-4">
                  <div>
                    <Video className="w-6 h-6 text-slate-400 mx-auto mb-2" />
                    <p className="text-sm font-medium text-slate-700">{p.webcamActive ? 'Camera available' : 'Camera unavailable'}</p>
                    <p className="mt-1 text-xs text-slate-500">Open the preview to inspect the latest camera frame.</p>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
                  <div className="flex justify-between">
                    <span>Integrity score:</span>
                    <b className="text-emerald-700 font-bold">{p.integrityScore}%</b>
                  </div>
                  <div className="flex justify-between">
                    <span>Tab switches recorded:</span>
                    <b className="text-amber-700 font-semibold">{p.tabSwitchCount}</b>
                  </div>
                </div>

                <button
                  onClick={() => { setLiveSnapshot(null); setInspectedParticipant(p); }}
                  className="w-full py-2.5 rounded-lg text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 transition"
                >
                  Open camera preview
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void sendLiveProctorAction(p, 'message')} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Message candidate</button>
                  <button type="button" onClick={() => void sendLiveProctorAction(p, 'warning')} className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100">Issue warning</button>
                  <button type="button" onClick={() => void sendLiveProctorAction(p, 'end-session')} className="col-span-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100">End candidate exam</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    )}

    {/* TAB 5: SUBMISSIONS & ANSWER SHEET REVIEW */}
    {activeTab === 'submissions' && (
      <div className="space-y-6 animate-in fade-in duration-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-4">
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {selectedSubmissionIds.length > 0 && (
              <button
                type="button"
                onClick={handleBulkDeleteSubmissions}
                disabled={bulkDeletingSubmissions}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 shadow-xs transition flex items-center space-x-2 disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>
                  {bulkDeletingSubmissions
                    ? 'Deleting Selected...'
                    : `Delete Selected (${selectedSubmissionIds.length})`}
                </span>
              </button>
            )}
            <button
              onClick={handleDownloadAllSubmissionsExcel}
              disabled={downloadingAll || submissions.length === 0}
              className="px-4 py-2 rounded-xl text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 shadow-xs transition flex items-center space-x-2 shrink-0 disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <span>{downloadingAll ? 'Exporting Master Roster...' : 'Export Master Excel (.xlsx)'}</span>
            </button>
          </div>
        </div>

        {submissions.filter((s) => s.evaluationStatus === 'PENDING_REVIEW').length > 0 && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center space-x-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <b>{submissions.filter((s) => s.evaluationStatus === 'PENDING_REVIEW').length} Pseudocode Submission(s)</b> completed by employees are awaiting your evaluation. Click <b>Evaluate Test</b> to grade and publish results.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSubmissionFilter('PENDING_REVIEW')}
              className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-bold hover:bg-amber-700 transition shrink-0"
            >
              Show Pending Evaluations
            </button>
          </div>
        )}

        {/* Filter pills */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {[
            { id: 'ALL', label: `All Submissions (${submissions.length})` },
            { id: 'PENDING_REVIEW', label: `Pending Evaluation (${submissions.filter((s) => s.evaluationStatus === 'PENDING_REVIEW').length})` },
            { id: 'APPROVED', label: `Evaluated / Approved (${submissions.filter((s) => s.evaluationStatus !== 'PENDING_REVIEW').length})` },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setSubmissionFilter(f.id as any)}
              className={`px-3 py-1.5 rounded-xl font-semibold transition border ${submissionFilter === f.id
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
            >
              {f.label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => setShowCriteriaBar((prev) => !prev)}
            className={`px-3 py-1.5 rounded-xl font-bold transition border flex items-center space-x-1.5 ${criteriaValue.trim() !== ''
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                : showCriteriaBar
                  ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                  : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
              }`}
          >
            <span>
              {criteriaValue.trim() !== ''
                ? `Criteria: ${criteriaOp} ${criteriaValue}${criteriaMetric === 'PERCENTAGE' ? '%' : ' Marks'}`
                : 'Filter by Criteria (60%>, 75%>)'}
            </span>
          </button>
        </div>

        {showCriteriaBar && (
          <div className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-3.5 text-xs space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-indigo-950">
                Filter Submissions by Score / Percentage Criteria
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: '60% >', op: '>=' as const, val: '60', metric: 'PERCENTAGE' as const },
                  { label: '75% >', op: '>=' as const, val: '75', metric: 'PERCENTAGE' as const },
                  { label: '80% >', op: '>=' as const, val: '80', metric: 'PERCENTAGE' as const },
                  { label: '90% >', op: '>=' as const, val: '90', metric: 'PERCENTAGE' as const },
                  { label: '< 60%', op: '<' as const, val: '60', metric: 'PERCENTAGE' as const },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setCriteriaMetric(preset.metric);
                      setCriteriaOp(preset.op);
                      setCriteriaValue(preset.val);
                    }}
                    className={`px-2.5 py-1 rounded-lg font-bold border transition ${criteriaMetric === preset.metric &&
                        criteriaOp === preset.op &&
                        criteriaValue === preset.val
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                      }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={criteriaMetric}
                onChange={(e) => setCriteriaMetric(e.target.value as any)}
                aria-label="Criteria metric"
                className="px-3 py-1.5 rounded-xl border border-indigo-200 bg-white text-slate-800 font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="PERCENTAGE">Percentage (%)</option>
                <option value="SCORE">Final Score (Marks)</option>
              </select>

              <select
                value={criteriaOp}
                onChange={(e) => setCriteriaOp(e.target.value as any)}
                aria-label="Criteria operator"
                className="px-3 py-1.5 rounded-xl border border-indigo-200 bg-white text-slate-800 font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value=">=">&gt;= (At least)</option>
                <option value=">">&gt; (Greater than)</option>
                <option value="<=">&lt;= (At most)</option>
                <option value="<">&lt; (Less than)</option>
              </select>

              <input
                type="number"
                step="any"
                value={criteriaValue}
                onChange={(e) => setCriteriaValue(e.target.value)}
                placeholder={criteriaMetric === 'PERCENTAGE' ? 'Enter % e.g. 60, 75' : 'Enter marks e.g. 30'}
                className="w-44 px-3 py-1.5 rounded-xl border border-indigo-200 bg-white text-slate-900 font-semibold placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />

              {criteriaValue.trim() !== '' && (
                <button
                  type="button"
                  onClick={() => setCriteriaValue('')}
                  className="px-3 py-1.5 rounded-xl font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition"
                >
                  Clear Criteria
                </button>
              )}
            </div>
          </div>
        )}

        {/* Admin Choice Filters & Sorting */}
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-xs space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
            <div className="sm:col-span-2 xl:col-span-2 relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={submissionSearch}
                onChange={(e) => setSubmissionSearch(e.target.value)}
                placeholder="Search candidate, USN/ID, #submission, subject..."
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <select
              value={submissionResultFilter}
              onChange={(e) => setSubmissionResultFilter(e.target.value as any)}
              aria-label="Filter by result"
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">Result: All</option>
              <option value="PASSED">Passed Only</option>
              <option value="FAILED">Failed Only</option>
            </select>

            <select
              value={submissionTypeFilter}
              onChange={(e) => setSubmissionTypeFilter(e.target.value as any)}
              aria-label="Filter by exam type"
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">Type: All</option>
              <option value="MCQ">MCQ Only</option>
              <option value="PSEUDOCODE">Pseudocode Only</option>
            </select>

            <select
              value={submissionSubjectFilter}
              onChange={(e) => setSubmissionSubjectFilter(e.target.value)}
              aria-label="Filter by subject"
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">Subject: All</option>
              {Array.from(new Set(submissions.map((s) => s.subject).filter(Boolean))).map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>

            <select
              value={submissionDeptFilter}
              onChange={(e) => setSubmissionDeptFilter(e.target.value)}
              aria-label="Filter by branch or department"
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">Branch: All</option>
              {Array.from(new Set(submissions.map((s) => s.department).filter(Boolean))).map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>

            <div className="flex items-center space-x-2">
              <select
                value={submissionSetFilter}
                onChange={(e) => setSubmissionSetFilter(e.target.value)}
                aria-label="Filter by question set"
                className="w-1/2 px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="ALL">Set: All</option>
                {['A', 'B', 'C', 'D'].map((st) => (
                  <option key={st} value={st}>
                    Set {st}
                  </option>
                ))}
              </select>
              <select
                value={submissionSortBy}
                onChange={(e) => setSubmissionSortBy(e.target.value as any)}
                aria-label="Sort submissions"
                className="w-1/2 px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="NEWEST">Sort: Newest</option>
                <option value="SCORE_DESC">Score: High → Low</option>
                <option value="SCORE_ASC">Score: Low → High</option>
                <option value="INTEGRITY_ASC">Integrity: Low → High</option>
                <option value="NAME_ASC">Name: A → Z</option>
              </select>
            </div>
          </div>

          {(submissionFilter !== 'ALL' ||
            submissionSearch.trim() !== '' ||
            submissionResultFilter !== 'ALL' ||
            submissionTypeFilter !== 'ALL' ||
            submissionSubjectFilter !== 'ALL' ||
            submissionDeptFilter !== 'ALL' ||
            submissionSetFilter !== 'ALL' ||
            submissionSortBy !== 'NEWEST' ||
            criteriaValue.trim() !== '') && (
              <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[11px] text-slate-500">
                <span>Custom admin filters active</span>
                <button
                  type="button"
                  onClick={() => {
                    setSubmissionFilter('ALL');
                    setSubmissionSearch('');
                    setSubmissionResultFilter('ALL');
                    setSubmissionTypeFilter('ALL');
                    setSubmissionSubjectFilter('ALL');
                    setSubmissionDeptFilter('ALL');
                    setSubmissionSetFilter('ALL');
                    setSubmissionSortBy('NEWEST');
                    setCriteriaValue('');
                  }}
                  className="font-bold text-blue-600 hover:text-blue-800 hover:underline"
                >
                  Reset All Filters
                </button>
              </div>
            )}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto shadow-xs">
          {(() => {
            const q = submissionSearch.trim().toLowerCase();
            const filteredSubmissions = submissions
              .filter((sub) => {
                if (submissionFilter === 'PENDING_REVIEW' && sub.evaluationStatus !== 'PENDING_REVIEW') return false;
                if (submissionFilter === 'APPROVED' && sub.evaluationStatus === 'PENDING_REVIEW') return false;
                if (submissionResultFilter === 'PASSED' && (sub.evaluationStatus === 'PENDING_REVIEW' || !sub.isPassed)) {
                  return false;
                }
                if (submissionResultFilter === 'FAILED' && (sub.evaluationStatus === 'PENDING_REVIEW' || sub.isPassed)) {
                  return false;
                }
                const sType = (sub.examType || 'MCQ').toUpperCase();
                if (submissionTypeFilter !== 'ALL' && sType !== submissionTypeFilter) return false;
                if (submissionSubjectFilter !== 'ALL' && sub.subject !== submissionSubjectFilter) return false;
                if (submissionDeptFilter !== 'ALL' && sub.department !== submissionDeptFilter) return false;
                if (submissionSetFilter !== 'ALL' && (sub.setName || '').toUpperCase() !== submissionSetFilter) {
                  return false;
                }
                if (criteriaValue.trim() !== '') {
                  const threshold = Number(criteriaValue);
                  if (!Number.isNaN(threshold)) {
                    if (sub.evaluationStatus === 'PENDING_REVIEW') return false;
                    const metricVal = criteriaMetric === 'PERCENTAGE' ? (sub.percentage ?? 0) : (sub.finalScore ?? 0);
                    if (criteriaOp === '>=' && !(metricVal >= threshold)) return false;
                    if (criteriaOp === '>' && !(metricVal > threshold)) return false;
                    if (criteriaOp === '<=' && !(metricVal <= threshold)) return false;
                    if (criteriaOp === '<' && !(metricVal < threshold)) return false;
                  }
                }
                if (q) {
                  const matchName = (sub.employeeName || '').toLowerCase().includes(q);
                  const matchCode = (sub.employeeCode || '').toLowerCase().includes(q);
                  const matchDept = (sub.department || '').toLowerCase().includes(q);
                  const matchSubj = (sub.subject || '').toLowerCase().includes(q);
                  const matchId = `#${sub.submissionId}`.includes(q) || String(sub.submissionId) === q;
                  if (!matchName && !matchCode && !matchDept && !matchSubj && !matchId) return false;
                }
                return true;
              })
              .sort((a, b) => {
                if (submissionSortBy === 'SCORE_DESC') return (b.percentage ?? 0) - (a.percentage ?? 0);
                if (submissionSortBy === 'SCORE_ASC') return (a.percentage ?? 0) - (b.percentage ?? 0);
                if (submissionSortBy === 'INTEGRITY_ASC') return (a.integrityScore ?? 100) - (b.integrityScore ?? 100);
                if (submissionSortBy === 'NAME_ASC') return (a.employeeName || '').localeCompare(b.employeeName || '');
                return b.submissionId - a.submissionId;
              });
            const visibleIds = filteredSubmissions.map((s) => s.submissionId);
            const allVisibleSelected =
              visibleIds.length > 0 && visibleIds.every((id) => selectedSubmissionIds.includes(id));

            return (
              <table className="w-full min-w-[1080px] text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="p-4 w-10">
                      <input
                        type="checkbox"
                        aria-label="Select all visible submissions"
                        checked={allVisibleSelected}
                        onChange={() => toggleSelectAllVisibleSubmissions(visibleIds)}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                    </th>
                    <th className="p-4">Submission ID</th>
                    <th className="p-4">Candidate</th>
                    <th className="p-4">Subject &amp; Type</th>
                    <th className="p-4">Final Score</th>
                    <th className="p-4">Result / Status</th>
                    <th className="p-4">Integrity</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredSubmissions.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-slate-400">
                        No submissions found for this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredSubmissions.map((sub) => {
                      const isPending = sub.evaluationStatus === 'PENDING_REVIEW';
                      const isPseudo = sub.examType === 'PSEUDOCODE';
                      const isChecked = selectedSubmissionIds.includes(sub.submissionId);
                      return (
                        <tr key={sub.submissionId} className={`hover:bg-slate-50/80 transition ${isPending ? 'bg-amber-50/30' : ''}`}>
                          <td className="p-4">
                            <input
                              type="checkbox"
                              aria-label={`Select submission ${sub.submissionId}`}
                              checked={isChecked}
                              onChange={() => toggleSubmissionSelection(sub.submissionId)}
                              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                            />
                          </td>
                          <td className="p-4 font-mono font-bold text-blue-700">#{sub.submissionId}</td>
                          <td className="p-4">
                            <div className="font-semibold text-slate-900">{sub.employeeName}</div>
                            <div className="text-[11px] text-slate-500">{sub.employeeCode} • {sub.department}</div>
                          </td>
                          <td className="p-4">
                            <div className="flex items-center space-x-1.5">
                              <span className="font-medium text-slate-800">{sub.subject}</span>
                              {isPseudo && (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                                  PSEUDOCODE
                                </span>
                              )}
                              {sub.examType === 'CODING' && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                                  CODING
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-slate-500">Set {sub.setName}</span>
                          </td>
                          <td className="p-4 font-bold text-slate-900 text-sm">
                            {isPending ? (
                              <span className="text-xs font-semibold text-amber-700">Awaiting Grading ({sub.maxScore} Max)</span>
                            ) : (
                              <>
                                {sub.finalScore} / {sub.maxScore}
                                {sub.audits?.length > 0 && (
                                  <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] bg-amber-50 text-amber-700 font-bold border border-amber-200">
                                    Revised
                                  </span>
                                )}
                              </>
                            )}
                          </td>
                          <td className="p-4">
                            {isPending ? (
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                PENDING EVALUATION
                              </span>
                            ) : (
                              <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${sub.isPassed ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                                }`}>
                                {sub.isPassed ? 'PASSED' : 'FAILED'} ({sub.percentage.toFixed(1)}%)
                              </span>
                            )}
                          </td>
                          <td className="p-4">
                            <span className="font-bold text-emerald-700">{sub.integrityScore}%</span>
                          </td>
                          <td className="p-4 text-right">
                            <div className="flex items-center justify-end space-x-2">
                              <button
                                onClick={() => handleDownloadSubmissionExcel(sub)}
                                disabled={downloadingId === sub.submissionId}
                                title="Download Full Question Paper & Responses Excel"
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition flex items-center space-x-1.5"
                              >
                                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                                <span>{downloadingId === sub.submissionId ? 'Exporting...' : 'Excel (.xlsx)'}</span>
                              </button>
                              <button
                                onClick={() => handleOpenReview(sub.submissionId)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${isPending
                                    ? 'bg-indigo-600 text-white hover:bg-indigo-700 border-indigo-600 shadow-xs'
                                    : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border-blue-200'
                                  }`}
                              >
                                {isPending ? 'Evaluate Test' : 'Inspect & Verify'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSubmission(sub)}
                                disabled={deletingSubmissionId === sub.submissionId}
                                title="Delete Submission Permanently"
                                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 transition flex items-center space-x-1 disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{deletingSubmissionId === sub.submissionId ? 'Deleting...' : 'Delete'}</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }))}
                </tbody>
              </table>
            );
          })()}
        </div>
      </div>
    )}

    {/* TAB 6: QUESTION BANK */}
    {activeTab === 'questions' && (
      <div className="flex flex-col gap-6 animate-in fade-in duration-200">
        {/* Pseudocode Test Authoring / Upload Card */}
        <div className="order-2 bg-indigo-50/60 border border-indigo-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center space-x-2">
              <span className="px-2 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-bold uppercase tracking-wider">
                New Module
              </span>
              <h2 className="text-base font-bold text-slate-900">
                Pseudocode Test Upload &amp; Authoring
              </h2>
            </div>
            <p className="text-xs text-slate-600">
              Create or upload pseudocode questions to the Examination Dashboard. Assigned employees write pseudocode answers, and completed tests are projected to Answer-Sheet Review for Admin grading.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowPseudocodeModal(true)}
            className="px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition shadow-xs flex items-center space-x-1.5 shrink-0"
          >
            <Code className="w-4 h-4" />
            <span>Create / Upload Pseudocode Test</span>
          </button>
        </div>

        {/* Custom Coding Questions & Test Cases Card */}
        <div className="order-3 bg-emerald-50/60 border border-emerald-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center space-x-2">
                <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold uppercase tracking-wider">
                  Coding Portal
                </span>
                <h2 className="text-base font-bold text-slate-900">
                  Coding Questions, Test Cases &amp; Expected Output
                </h2>
              </div>
              <p className="text-xs text-slate-600">
                Add custom coding challenges with visible &amp; hidden stdin/stdout test cases and assign them directly to students in Coding Assessments.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCodingModal(true)}
              className="px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition shadow-xs flex items-center space-x-1.5 shrink-0"
            >
              <Code className="w-4 h-4" />
              <span>Create &amp; Assign Coding Question</span>
            </button>
          </div>

          {customCodingProblems.length > 0 && (() => {
            const getProblemSetName = (title: string) => {
              const m = title?.match(/\(\s*Set\s+([A-Za-z0-9]+)\s*\)/i);
              return m ? `Set ${m[1].toUpperCase()}` : 'Custom';
            };
            const availableSets = Array.from(new Set(customCodingProblems.map((cp) => getProblemSetName(cp.title)))).sort();
            const visibleProblems = codingSetFilter === 'ALL'
              ? customCodingProblems
              : customCodingProblems.filter((cp) => getProblemSetName(cp.title) === codingSetFilter);
            const handleAssignProblem = async (problemId: number, assignedEmployeeIds: string) => {
              try {
                await apiRequest(`/admin/coding-problems/${problemId}/assign`, {
                  method: 'PUT',
                  body: JSON.stringify({ assignedEmployeeIds }),
                });
                setCustomCodingProblems((prev) =>
                  prev.map((item) => (item.id === problemId ? { ...item, assignedEmployeeIds } : item))
                );
              } catch (err: any) {
                alert(`Failed to update assignment: ${err.message}`);
              }
            };
            const handleBulkAssignVisible = async (assignedEmployeeIds: string) => {
              await Promise.all(visibleProblems.map((cp) => handleAssignProblem(cp.id, assignedEmployeeIds)));
            };
            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3 rounded-xl border border-emerald-200">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCodingSetFilter('ALL')}
                      className={`px-3 py-1 rounded-lg text-[11px] font-bold border transition ${codingSetFilter === 'ALL' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'}`}
                    >
                      All Sets ({customCodingProblems.length})
                    </button>
                    {availableSets.map((setName) => {
                      const count = customCodingProblems.filter((cp) => getProblemSetName(cp.title) === setName).length;
                      return (
                        <button
                          key={setName}
                          type="button"
                          onClick={() => setCodingSetFilter(setName)}
                          className={`px-3 py-1 rounded-lg text-[11px] font-bold border transition ${codingSetFilter === setName ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'}`}
                        >
                          {setName} ({count})
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-500 mr-1">Assign {codingSetFilter === 'ALL' ? 'All' : codingSetFilter} to:</span>
                    <button
                      type="button"
                      onClick={() => handleBulkAssignVisible('ALL')}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200"
                    >
                      All Students
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBulkAssignVisible('GROUP_1')}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200"
                    >
                      Full Group 1
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBulkAssignVisible('GROUP_2')}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200"
                    >
                      Full Group 2
                    </button>
                  </div>
                </div>
                <div className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                  Student Paper Rule: Each student receives 1 shuffled Set of <strong>5 questions (2 Beginner · 2 Intermediate · 1 Hard)</strong> from their assigned sets.
                </div>
                <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-emerald-50/70 text-slate-500 uppercase tracking-wider border-b border-emerald-100">
                      <tr>
                        <th className="p-3">Set</th>
                        <th className="p-3">Coding Question</th>
                        <th className="p-3">Difficulty</th>
                        <th className="p-3">Test Cases</th>
                        <th className="p-3">Assigned Group / Target</th>
                        <th className="p-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {visibleProblems.map((cp) => {
                        const setName = getProblemSetName(cp.title);
                        return (
                          <tr key={cp.id} className="hover:bg-slate-50">
                            <td className="p-3">
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                                {setName}
                              </span>
                            </td>
                            <td className="p-3 font-bold text-slate-900">
                              {cp.title}
                              <div className="text-[11px] font-normal text-slate-500">{cp.category}</div>
                            </td>
                            <td className="p-3">
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                                {cp.difficulty}
                              </span>
                            </td>
                            <td className="p-3 font-mono font-semibold text-emerald-700">
                              {cp.testCasesCount} case(s)
                            </td>
                            <td className="p-3 text-[11px] text-slate-600">
                              <select
                                value={['ALL', 'GROUP_1', 'GROUP_2', 'GROUP_1,GROUP_2'].includes(cp.assignedEmployeeIds) ? cp.assignedEmployeeIds : 'CUSTOM'}
                                onChange={(e) => {
                                  if (e.target.value !== 'CUSTOM') {
                                    handleAssignProblem(cp.id, e.target.value);
                                  }
                                }}
                                className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                              >
                                <option value="ALL">All Students (Group 1 &amp; 2)</option>
                                <option value="GROUP_1">Group 1: Full Shortlisted</option>
                                <option value="GROUP_2">Group 2: Full VVIT &amp; BMSIT</option>
                                <option value="GROUP_1,GROUP_2">Both Group 1 &amp; Group 2</option>
                                {!['ALL', 'GROUP_1', 'GROUP_2', 'GROUP_1,GROUP_2'].includes(cp.assignedEmployeeIds) && (
                                  <option value="CUSTOM">{String(cp.assignedEmployeeIds).split(',').length} Selected Student(s)</option>
                                )}
                              </select>
                            </td>
                            <td className="p-3 text-right">
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!window.confirm(`Delete coding question "${cp.title}"?`)) return;
                                  await apiRequest(`/admin/coding-problems/${cp.id}`, { method: 'DELETE' });
                                  setCustomCodingProblems((prev) => prev.filter((item) => item.id !== cp.id));
                                }}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 transition"
                              >
                                Delete
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Upload Question Paper PDF & Answer Key -> Generate 4 Random Sets */}
        <div className="order-first bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Upload Question Paper PDF &amp; Answer Key
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Upload your own MCQ question paper PDF and answer key. Questions are automatically parsed and randomly arranged into 4 sets (Set A, B, C, D) for students.
              </p>
            </div>
            <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 self-start md:self-auto">
              4-Set Auto Randomizer (A / B / C / D)
            </span>
          </div>

          {pdfUploadError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {pdfUploadError}
            </div>
          )}

          {pdfUploadResult && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
              {pdfUploadResult}
            </div>
          )}

          <form onSubmit={handleUploadQuestionPaperPdf} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Exam / Subject Name *
                </label>
                <input
                  type="text"
                  required
                  value={pdfSubject}
                  onChange={(e) => setPdfSubject(e.target.value)}
                  placeholder="e.g. Java Assessment, Aptitude Test"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-white border border-slate-300 text-slate-800 focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Duration (Minutes)
                </label>
                <input
                  type="number"
                  min={5}
                  value={pdfDuration}
                  onChange={(e) => setPdfDuration(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-white border border-slate-300 text-slate-800 focus:outline-none focus:border-blue-600"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Marks / Q
                  </label>
                  <input
                    type="number"
                    min={1}
                    step={0.5}
                    value={pdfMarks}
                    onChange={(e) => setPdfMarks(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-white border border-slate-300 text-slate-800 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pass %
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={pdfPassing}
                    onChange={(e) => setPdfPassing(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-white border border-slate-300 text-slate-800 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Candidate Batch / Group
              </label>
              <select
                value={pdfBatch}
                onChange={(e) => setPdfBatch(e.target.value as typeof pdfBatch)}
                className="w-full px-3 py-2 rounded-xl text-xs bg-white border border-slate-300 text-slate-800 focus:outline-none focus:border-blue-600"
              >
                <option value="NONE">Assign later from Exam Management</option>
                <option value="ALL">All candidates</option>
                <option value="GROUP_1">Group 1 · Shortlisted</option>
                <option value="GROUP_2">Group 2 · VVIT &amp; BMSIT</option>
                <option value="GROUP_1,GROUP_2">Both groups</option>
              </select>
              <p className="mt-1 text-[11px] text-slate-500">
                The generated exam will be connected to the selected batch. It remains ended until an admin starts it.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Question Paper PDF *
                </label>
                <input
                  type="file"
                  accept=".pdf"
                  required
                  onChange={(e) => setQuestionPdfFile(e.target.files?.[0] || null)}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 border border-slate-300 text-slate-700 file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Answer Key File (PDF / TXT / CSV — optional if pasted below)
                </label>
                <input
                  type="file"
                  accept=".pdf,.txt,.csv"
                  onChange={(e) => setAnswerKeyFile(e.target.files?.[0] || null)}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 border border-slate-300 text-slate-700 file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Or Paste Answer Key (e.g., 1. A, 2. C, 3. B, 4. D)
              </label>
              <textarea
                rows={2}
                value={answerKeyText}
                onChange={(e) => setAnswerKeyText(e.target.value)}
                placeholder="1. A, 2. B, 3. C, 4. D ..."
                className="w-full px-3 py-2 rounded-xl text-xs bg-white border border-slate-300 text-slate-800 focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={uploadingPdf}
                className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 transition shadow-xs"
              >
                {uploadingPdf ? 'Parsing PDF & Generating 4 Sets...' : 'Upload PDF & Generate 4 Random Sets (A, B, C, D)'}
              </button>
            </div>
          </form>
        </div>

        <div className="order-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Question Bank ({questions.length} Questions)</h2>
            <p className="text-xs text-slate-500">
              Questions arranged across Sets A, B, C &amp; D from uploaded question papers.
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <div className="relative">
              <input
                type="text"
                placeholder="Search questions or topic..."
                value={questionSearch}
                onChange={(e) => setQuestionSearch(e.target.value)}
                className="px-3 py-2 rounded-xl text-xs bg-white border border-slate-300 text-slate-800 focus:outline-none focus:border-blue-600 font-medium"
              />
            </div>
            <select
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="px-3 py-2 rounded-xl text-xs bg-white border border-slate-300 text-slate-800 focus:outline-none focus:border-blue-600 font-semibold"
            >
              <option value="All">All Subjects</option>
              {Array.from(new Set(questions.map((q) => q.subject))).map((sub: string) => (
                <option key={sub} value={sub}>{sub}</option>
              ))}
            </select>

            <button
              onClick={handleDownloadQuestionsExcel}
              disabled={exportingSection === 'questions'}
              className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition shadow-xs shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>{exportingSection === 'questions' ? 'Exporting...' : 'Export Question Bank (.xlsx)'}</span>
            </button>
          </div>
        </div>

        <div className="order-5 grid grid-cols-1 gap-4">
          {filteredQuestions.slice(0, 30).map((q) => (
            <div key={q.id} className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center space-x-2">
                  <span className="font-mono font-bold text-blue-700">{q.questionCode}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                    {q.subject}
                  </span>
                  {q.questionType === 'PSEUDOCODE' ? (
                    <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 font-bold">
                      PSEUDOCODE
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold">
                      Set {q.setName || q.setAssociation || 'A'}
                    </span>
                  )}
                </div>
                <span className="font-bold text-slate-500">{q.difficulty} • {q.marks ?? 2} Marks</span>
              </div>

              <p className="text-sm font-semibold text-slate-900 whitespace-pre-wrap">{q.questionText}</p>

              {q.questionType === 'PSEUDOCODE' ? (
                <div className="space-y-2 text-[11px]">
                  {q.optionA && (
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 font-mono text-slate-700 whitespace-pre-wrap">
                      <strong className="block font-sans text-slate-500 mb-1">Starter Template:</strong>
                      {q.optionA}
                    </div>
                  )}
                  <div className="text-slate-600 bg-indigo-50/60 p-2.5 rounded-lg border border-indigo-200">
                    <b className="text-indigo-800">Reference Solution / Rubric:</b> {q.explanation || 'Evaluated manually by Admin'}
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className={`p-2.5 rounded-lg border ${q.correctOption === 'A' ? 'bg-emerald-50 border-emerald-300 font-bold text-emerald-900' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                      <b>A.</b> {q.optionA}
                    </div>
                    <div className={`p-2.5 rounded-lg border ${q.correctOption === 'B' ? 'bg-emerald-50 border-emerald-300 font-bold text-emerald-900' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                      <b>B.</b> {q.optionB}
                    </div>
                    <div className={`p-2.5 rounded-lg border ${q.correctOption === 'C' ? 'bg-emerald-50 border-emerald-300 font-bold text-emerald-900' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                      <b>C.</b> {q.optionC}
                    </div>
                    <div className={`p-2.5 rounded-lg border ${q.correctOption === 'D' ? 'bg-emerald-50 border-emerald-300 font-bold text-emerald-900' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                      <b>D.</b> {q.optionD}
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                    <b className="text-emerald-700">Correct Option: {q.correctOption}</b> — {q.explanation}
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    )}

    {/* TAB 7: CERTIFICATES REGISTRY */}
    {activeTab === 'certificates' && (
      <div className="space-y-6 animate-in fade-in duration-200">
        <div className="flex flex-col md:flex-row md:items-center justify-end gap-4">
          <div className="flex items-center space-x-3">
            <button
              onClick={handleDownloadCertificatesExcel}
              disabled={exportingSection === 'certificates'}
              className="flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50 transition shadow-xs"
            >
              <Download className="w-4 h-4" />
              <span>{exportingSection === 'certificates' ? 'Exporting...' : 'Export Certificates (.xlsx)'}</span>
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center space-x-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
              <Award className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">{stats?.certificatesIssued ?? allCertificates.filter((cert: any) => cert.status === 'VALID').length} Valid Certificates</h3>
              <p className="text-xs text-slate-500 max-w-xl">
                Every certificate contains an embedded QR code, cryptographic hash, and permanent registry record verifiable through the public registry.
              </p>
            </div>
          </div>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col md:flex-row items-center justify-between gap-3">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search by certificate code, candidate name, student ID, subject..."
              value={certSearch}
              onChange={(e) => setCertSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white transition"
            />
          </div>
          <div className="flex items-center space-x-2 shrink-0">
            <span className="text-xs text-slate-500 font-semibold">Status:</span>
            <select
              value={certStatusFilter}
              onChange={(e) => setCertStatusFilter(e.target.value as any)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:border-blue-500 focus:bg-white transition"
            >
              <option value="ALL">All Statuses ({allCertificates.length})</option>
              <option value="VALID">Valid / Active Only</option>
              <option value="REVOKED">Revoked Only</option>
            </select>
          </div>
        </div>

        {/* Certificates Table */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Official Credential Records
            </span>
            <span className="text-xs text-slate-500 font-mono">
              {allCertificates.filter((c: any) => {
                const q = certSearch.toLowerCase().trim();
                const matchesSearch = !q ||
                  (c.certificateCode && c.certificateCode.toLowerCase().includes(q)) ||
                  (c.employeeName && c.employeeName.toLowerCase().includes(q)) ||
                  (c.employeeCode && c.employeeCode.toLowerCase().includes(q)) ||
                  (c.subject && c.subject.toLowerCase().includes(q));
                const matchesStatus = certStatusFilter === 'ALL' || c.status === certStatusFilter;
                return matchesSearch && matchesStatus;
              }).length} Records Filtered ({allCertificates.length} Total)
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-4 py-3">Certificate Code</th>
                  <th className="px-4 py-3">Candidate</th>
                  <th className="px-4 py-3">Subject Track</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Grade</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Issued Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allCertificates.filter((c: any) => {
                  const q = certSearch.toLowerCase().trim();
                  const matchesSearch = !q ||
                    (c.certificateCode && c.certificateCode.toLowerCase().includes(q)) ||
                    (c.employeeName && c.employeeName.toLowerCase().includes(q)) ||
                    (c.employeeCode && c.employeeCode.toLowerCase().includes(q)) ||
                    (c.subject && c.subject.toLowerCase().includes(q));
                  const matchesStatus = certStatusFilter === 'ALL' || c.status === certStatusFilter;
                  return matchesSearch && matchesStatus;
                }).length > 0 ? (
                  allCertificates.filter((c: any) => {
                    const q = certSearch.toLowerCase().trim();
                    const matchesSearch = !q ||
                      (c.certificateCode && c.certificateCode.toLowerCase().includes(q)) ||
                      (c.employeeName && c.employeeName.toLowerCase().includes(q)) ||
                      (c.employeeCode && c.employeeCode.toLowerCase().includes(q)) ||
                      (c.subject && c.subject.toLowerCase().includes(q));
                    const matchesStatus = certStatusFilter === 'ALL' || c.status === certStatusFilter;
                    return matchesSearch && matchesStatus;
                  }).map((cert: any, idx: number) => {
                    const isRevoked = cert.status === 'REVOKED';
                    return (
                      <tr key={idx} className={`hover:bg-slate-50/60 transition ${isRevoked ? 'bg-rose-50/30' : ''}`}>
                        <td className="px-4 py-3.5 font-mono font-bold text-blue-700">
                          {cert.certificateCode}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-semibold text-slate-900">{cert.employeeName}</div>
                          <div className="text-[11px] text-slate-400 font-mono">{cert.employeeCode} • {cert.department || 'Technical Engineering'}</div>
                        </td>
                        <td className="px-4 py-3.5 text-slate-700 font-medium">
                          {cert.subject}
                        </td>
                        <td className="px-4 py-3.5">
                          {isRevoked ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-rose-50 text-rose-800 border border-rose-200">
                              REVOKED
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-50 text-emerald-800 border border-emerald-200">
                              VALID
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${cert.grade === 'DISTINCTION'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            }`}>
                            {cert.gradeDisplayName || cert.grade || 'CERTIFIED'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 font-bold text-slate-900">
                          {cert.score} / {cert.maxScore || 100} ({cert.percentage}%)
                        </td>
                        <td className="px-4 py-3.5 text-slate-500 font-mono">
                          {cert.issueDate ? String(cert.issueDate) : '-'}
                        </td>
                        <td className="px-4 py-3.5 text-right space-x-1.5 whitespace-nowrap">
                          <button
                            onClick={() => setPreviewAdminCert(cert)}
                            className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition"
                            title="Preview Official Certificate"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Preview</span>
                          </button>
                          <a
                            href={`/api/certificates/download/${cert.certificateCode}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition"
                            title="Download Landscape PDF"
                          >
                            <Download className="w-3 h-3" />
                            <span>PDF</span>
                          </a>
                          {!isRevoked ? (
                            <button
                              onClick={() => {
                                setRevokingCert(cert);
                                setRevocationReasonText('');
                              }}
                              className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition"
                              title="Revoke Certificate"
                            >
                              <AlertTriangle className="w-3 h-3" />
                              <span>Revoke</span>
                            </button>
                          ) : (
                            <span
                              className="inline-block text-[10px] text-rose-600 font-medium italic max-w-[120px] truncate align-middle"
                              title={`Revocation reason: ${cert.revocationReason || 'No reason specified'}`}
                            >
                              {cert.revocationReason || 'Revoked'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={8} className="text-center py-8 text-slate-400">
                      No certificates matching current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    )}

    {/* TAB: AUDIT LOGS */}
    {activeTab === 'auditLogs' && (
      <div className="space-y-5 animate-in fade-in duration-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-xs">
              <button
                type="button"
                onClick={() => setAuditViewMode('10MIN')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition ${auditViewMode === '10MIN' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                10-Min Intervals
              </button>
              <button
                type="button"
                onClick={() => setAuditViewMode('RAW')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition ${auditViewMode === 'RAW' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                Raw Events
              </button>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Search action, actor, or details..."
                className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-800 w-60 focus:outline-none focus:border-blue-500"
              />
            </div>
            <button
              type="button"
              onClick={() => apiRequest<any[]>('/admin/audit-logs').then(setAuditLogs).catch(console.error)}
              className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 transition"
            >
              Refresh
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto shadow-xs">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="p-3.5">{auditViewMode === '10MIN' ? '10-Minute Interval' : 'Timestamp'}</th>
                <th className="p-3.5">Actor</th>
                <th className="p-3.5">{auditViewMode === '10MIN' ? 'Actions Summary' : 'Action'}</th>
                <th className="p-3.5">{auditViewMode === '10MIN' ? 'Events' : 'Entity / Status'}</th>
                <th className="p-3.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {(() => {
                const q = auditSearch.trim().toLowerCase();
                const filtered = auditLogs.filter((log) => {
                  if (!q) return true;
                  return (
                    log.action?.toLowerCase().includes(q) ||
                    log.performedBy?.toLowerCase().includes(q) ||
                    log.entityName?.toLowerCase().includes(q) ||
                    log.details?.toLowerCase().includes(q)
                  );
                });
                if (filtered.length === 0) {
                  return (
                    <tr>
                      <td colSpan={5} className="p-10 text-center text-slate-400">
                        No audit log events found.
                      </td>
                    </tr>
                  );
                }
                if (auditViewMode === '10MIN') {
                  const buckets = new Map<number, any[]>();
                  filtered.forEach((log) => {
                    const ms = log.timestamp ? new Date(log.timestamp).getTime() : 0;
                    const bucketStart = Math.floor(ms / 600000) * 600000;
                    if (!buckets.has(bucketStart)) buckets.set(bucketStart, []);
                    buckets.get(bucketStart)!.push(log);
                  });
                  const sortedBuckets = Array.from(buckets.entries()).sort((a, b) => b[0] - a[0]);
                  return sortedBuckets.map(([bucketStart, items]) => {
                    const startStr = new Date(bucketStart).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                    const endStr = new Date(bucketStart + 600000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                    const dateStr = new Date(bucketStart).toLocaleDateString();
                    const actors = Array.from(new Set(items.map((x) => x.performedBy).filter(Boolean))).join(', ');
                    const actionCounts: Record<string, number> = {};
                    items.forEach((x) => {
                      actionCounts[x.action] = (actionCounts[x.action] || 0) + 1;
                    });
                    return (
                      <tr key={bucketStart} className="hover:bg-slate-50/70 transition">
                        <td className="p-3.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          <div className="font-bold text-slate-800">{startStr} – {endStr}</div>
                          <div className="text-[10px] text-slate-400">{dateStr}</div>
                        </td>
                        <td className="p-3.5 font-semibold text-slate-900">{actors || '-'}</td>
                        <td className="p-3.5">
                          <div className="flex flex-wrap gap-1">
                            {Object.entries(actionCounts).map(([act, cnt]) => (
                              <span
                                key={act}
                                className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 font-mono text-[10px] font-bold"
                              >
                                {act} ({cnt})
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="p-3.5 font-mono font-bold text-slate-700">{items.length}</td>
                        <td className="p-3.5 text-slate-600">{items[0]?.details || '-'}</td>
                      </tr>
                    );
                  });
                }
                return filtered.slice(0, 200).map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 transition">
                    <td className="p-3.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {log.timestamp ? new Date(log.timestamp).toLocaleString() : '-'}
                    </td>
                    <td className="p-3.5 font-semibold text-slate-900">{log.performedBy}</td>
                    <td className="p-3.5">
                      <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 font-mono text-[10px] font-bold">
                        {log.action}
                      </span>
                    </td>
                    <td className="p-3.5 font-mono text-[11px] text-slate-600">{log.entityName || '-'}</td>
                    <td className="p-3.5 text-slate-700">{log.details}</td>
                  </tr>
                ));
              })()}
            </tbody>
          </table>
        </div>
      </div>
    )}

    {examBatchChoice && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4">
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="exam-batch-title"
          className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
        >
          <h3 id="exam-batch-title" className="text-lg font-bold text-slate-900">
            Choose batches to start or end
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            {examBatchChoice.exam.title} · select the batches to update.
          </p>
          {(examBatchChoice.exam.batchStatuses?.filter((batch) => !batch.active).length ?? 0) > 0 && (
            <div className="mt-5">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Stopped batches</h4>
              <div className="mt-2 grid gap-2">
                {examBatchChoice.exam.batchStatuses?.filter((batch) => !batch.active).map((batch) => (
                  <label key={batch.batchKey} className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-800 hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={examBatchChoice.selectedStartKeys.includes(batch.batchKey)}
                      onChange={(event) => setExamBatchChoice((current) => current ? {
                        ...current,
                        selectedStartKeys: event.target.checked
                          ? [...current.selectedStartKeys, batch.batchKey]
                          : current.selectedStartKeys.filter((key) => key !== batch.batchKey),
                      } : current)}
                      className="rounded border-slate-300 text-emerald-600"
                    />
                    <span className="flex-1 font-semibold">{batch.batchName}</span>
                    <span className="text-[10px] font-bold text-rose-700">STOPPED</span>
                  </label>
                ))}
              </div>
              <button
                type="button"
                disabled={togglingExamId === examBatchChoice.exam.id || examBatchChoice.selectedStartKeys.length === 0}
                onClick={() => void handleSetExamActive(examBatchChoice.exam, true, examBatchChoice.selectedStartKeys)}
                className="mt-3 w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Start selected batches
              </button>
            </div>
          )}

          {(examBatchChoice.exam.batchStatuses?.filter((batch) => batch.active).length ?? 0) > 0 && (
            <div className="mt-5">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Ongoing batches</h4>
              <div className="mt-2 grid gap-2">
                {examBatchChoice.exam.batchStatuses?.filter((batch) => batch.active).map((batch) => (
                  <label key={batch.batchKey} className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-800 hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={examBatchChoice.selectedEndKeys.includes(batch.batchKey)}
                      onChange={(event) => setExamBatchChoice((current) => current ? {
                        ...current,
                        selectedEndKeys: event.target.checked
                          ? [...current.selectedEndKeys, batch.batchKey]
                          : current.selectedEndKeys.filter((key) => key !== batch.batchKey),
                      } : current)}
                      className="rounded border-slate-300 text-rose-600"
                    />
                    <span className="flex-1 font-semibold">{batch.batchName}</span>
                    <span className="text-[10px] font-bold text-emerald-700">ONGOING</span>
                  </label>
                ))}
              </div>
              <button
                type="button"
                disabled={togglingExamId === examBatchChoice.exam.id || examBatchChoice.selectedEndKeys.length === 0}
                onClick={() => void handleSetExamActive(examBatchChoice.exam, false, examBatchChoice.selectedEndKeys)}
                className="mt-3 w-full rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                End selected batches
              </button>
            </div>
          )}
          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={() => setExamBatchChoice(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </section>
      </div>
    )}

    {/* INSPECT DUAL FEED MODAL */}
    {inspectedParticipant && (
      <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-5xl max-h-[92vh] overflow-y-auto p-6 space-y-4 shadow-xl">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <h3 className="text-base font-bold text-slate-900">
              Live Proctor Stream: {inspectedParticipant.employeeName}
            </h3>
            <button onClick={() => setInspectedParticipant(null)} className="text-slate-400 hover:text-slate-800 font-bold">✕</button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="bg-slate-900 aspect-video rounded-xl flex items-center justify-center text-xs text-slate-400 border border-slate-800 relative overflow-hidden">
              {liveSnapshot?.available && liveSnapshot?.imageBase64 ? (
                <img
                  src={liveSnapshot.imageBase64}
                  alt={`Live camera feed for ${inspectedParticipant.employeeName}`}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="text-center">
                  <Video className="w-6 h-6 text-emerald-400 mx-auto mb-1 animate-pulse" />
                  <span>Waiting for live camera frame...</span>
                </div>
              )}
              <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/70 text-slate-100 text-[10px] font-mono flex items-center space-x-1">
                <span>{liveSnapshot?.imageBase64 ? (liveSnapshot?.headPosition || 'Camera frame received') : 'Camera frame unavailable'}</span>
              </div>
            </div>

            <div className="bg-slate-900 aspect-video rounded-xl flex flex-col items-center justify-center text-xs text-slate-300 border border-slate-800 relative p-4 space-y-2">
              <Monitor className="w-6 h-6 text-blue-400" />
              <div className="font-bold text-white">{liveSnapshot?.examTitle || 'Active Assessment Session'}</div>
              <div className="text-[11px] text-slate-400 font-mono">
                Tracking: {liveSnapshot?.trackingState || 'Not available'}
              </div>
              {liveSnapshot?.updatedAt && (
                <div className="text-[10px] text-slate-500 font-mono">
                  Last Frame: {new Date(liveSnapshot.updatedAt).toLocaleTimeString()}
                </div>
              )}
              <div className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-400 text-[10px] font-mono">
                TELEMETRY &amp; STATUS
              </div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 flex justify-between">
            <span>
              Integrity Score:{' '}
              <b className="text-emerald-700">
                {liveSnapshot?.integrityScore ?? inspectedParticipant.integrityScore}%
              </b>
            </span>
            <span>
              Warnings:{' '}
              <b className="text-amber-700">
                {liveSnapshot?.warnings ?? inspectedParticipant.tabSwitchCount}/5 Warnings
              </b>
            </span>
            <span>Policy Limit: <b className="text-blue-700">5 warnings</b></span>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">Candidate responses · live</h4>
                <p className="mt-0.5 text-xs text-slate-500">Autosaved answers and coding drafts. Correct answers are hidden during an active attempt.</p>
              </div>
              <span className="text-xs font-medium text-slate-600">{inspectedAttempt?.answeredCount ?? 0} / {inspectedAttempt?.totalQuestions ?? inspectedParticipant.totalQuestions} answered</span>
            </div>
            <div className="max-h-80 space-y-3 overflow-y-auto p-4">
              {!inspectedAttempt ? <p className="text-sm text-slate-500">Loading saved responses…</p> : (inspectedAttempt.questions || []).map((item: any) => (
                <article key={item.order} className="rounded-lg border border-slate-200 p-3">
                  <div className="text-xs font-semibold text-slate-800">Question {item.order} · {item.type || 'Question'}</div>
                  <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600">{item.question}</p>
                  {item.answered ? (
                    <div className="mt-2 rounded-md bg-blue-50 px-3 py-2 text-xs text-blue-950">
                      <b>{item.type === 'CODING' ? 'Saved response' : `Selected ${item.selectedOption || 'response'}`}</b>
                      {item.selectedOptionText && <p className="mt-1">{item.selectedOptionText}</p>}
                      {item.textResponse && <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px]">{item.textResponse}</pre>}
                    </div>
                  ) : <p className="mt-2 text-xs text-slate-400">No response saved yet.</p>}
                </article>
              ))}
              {inspectedAttempt && inspectedAttempt.questions?.length === 0 && <p className="text-sm text-slate-500">No response records have been saved for this attempt yet.</p>}
            </div>
          </section>
        </div>
      </div>
    )}

    {/* Evaluator Submission Review & Mark Correction Modal */}
    {selectedSubmission && (
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-4xl p-6 md:p-8 space-y-6 shadow-2xl max-h-[92vh] overflow-y-auto">
          {/* Modal Top Header with Primary Actions */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 uppercase tracking-wider">
                  Submission #{selectedSubmission.submissionId}
                </span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${selectedSubmission.isPassed ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
                  }`}>
                  {selectedSubmission.isPassed ? 'PASSED' : 'FAILED'} ({selectedSubmission.percentage}%)
                </span>
              </div>
              <h3 className="text-xl font-bold text-slate-900 mt-1">
                Examination Dossier: {selectedSubmission.employeeName}
              </h3>
              <p className="text-xs text-slate-500 font-mono">
                {selectedSubmission.employeeCode} • {selectedSubmission.department} • {selectedSubmission.subject} (Set {selectedSubmission.setName})
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Download Full Excel Button */}
              <button
                type="button"
                onClick={() => handleDownloadSubmissionExcel(selectedSubmission)}
                disabled={downloadingId === selectedSubmission.submissionId}
                className="px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-xs transition flex items-center space-x-1.5"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>{downloadingId === selectedSubmission.submissionId ? 'Exporting...' : 'Download Full Audit (.xlsx)'}</span>
              </button>

              {/* Issue Certificate Button */}
              <button
                type="button"
                onClick={() => handleIssueCertificate(selectedSubmission.submissionId)}
                disabled={issuingCertId === selectedSubmission.submissionId || !selectedSubmission.isPassed}
                className="px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 shadow-xs transition flex items-center space-x-1.5"
              >
                <Award className="w-4 h-4 text-amber-300" />
                <span>
                  {issuingCertId === selectedSubmission.submissionId
                    ? 'Generating Certificate...'
                    : (certIssuedCodes[selectedSubmission.submissionId]
                      ? `Issued: ${certIssuedCodes[selectedSubmission.submissionId]}`
                      : 'Issue Official Certificate')}
                </span>
              </button>

              {/* Delete Submission Button */}
              <button
                type="button"
                onClick={() => handleDeleteSubmission(selectedSubmission)}
                disabled={deletingSubmissionId === selectedSubmission.submissionId}
                className="px-3.5 py-2 rounded-xl text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 shadow-xs transition flex items-center space-x-1.5 disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{deletingSubmissionId === selectedSubmission.submissionId ? 'Deleting...' : 'Delete Submission'}</span>
              </button>

              <button
                onClick={() => setSelectedSubmission(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
              >
                ✕
              </button>
            </div>
          </div>

          {/* Issued Certificate Badge Banner */}
          {certIssuedCodes[selectedSubmission.submissionId] && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Official Certificate Issued and Registered in Global Registry: <b>{certIssuedCodes[selectedSubmission.submissionId]}</b></span>
              </div>
              <a
                href={`/api/certificates/download/${certIssuedCodes[selectedSubmission.submissionId]}`}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-700 transition"
              >
                Download Official PDF
              </a>
            </div>
          )}

          {/* Performance & Timeline Telemetry Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Original Score</span>
              <strong className="text-slate-900 text-sm">{selectedSubmission.originalScore} / {selectedSubmission.maxScore}</strong>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Final Score</span>
              <strong className="text-blue-700 text-sm font-bold">{selectedSubmission.finalScore} / {selectedSubmission.maxScore}</strong>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Percentage</span>
              <strong className="text-slate-900 text-sm">{selectedSubmission.percentage}%</strong>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Integrity Rating</span>
              <strong className="text-emerald-700 text-sm font-bold">{selectedSubmission.integrityScore}%</strong>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 col-span-2">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Submission Time & Date</span>
              <span className="text-slate-800 text-xs font-medium block truncate">
                {selectedSubmission.submittedAt ? new Date(selectedSubmission.submittedAt).toLocaleString() : 'Submitted'}
              </span>
            </div>
          </div>

          {/* Modal Internal Navigation Switcher */}
          <div className="flex border-b border-slate-200 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setReviewModalTab('paper')}
              className={`pb-3 px-4 transition border-b-2 flex items-center space-x-1.5 ${reviewModalTab === 'paper'
                  ? 'border-blue-600 text-blue-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>
                {selectedSubmission.examType === 'PSEUDOCODE'
                  ? `Pseudocode Responses & Grading (${selectedSubmission.reviews?.length || 0} Questions)`
                  : selectedSubmission.examType === 'CODING'
                    ? `Coding Solutions & Candidate Answers (${selectedSubmission.reviews?.length || 0} Problems)`
                    : `Question Paper & Candidate Choices (${selectedSubmission.reviews?.length || 50} MCQs)`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setReviewModalTab('correction')}
              className={`pb-3 px-4 transition border-b-2 flex items-center space-x-1.5 ${reviewModalTab === 'correction'
                  ? 'border-blue-600 text-blue-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
            >
              <Award className="w-3.5 h-3.5" />
              <span>Score Correction & Audit Trail ({selectedSubmission.audits?.length || 0})</span>
            </button>
          </div>

          {/* TAB 1: QUESTION PAPER & CANDIDATE CHOICES / PSEUDOCODE EVALUATION */}
          {reviewModalTab === 'paper' && (
            <div className="space-y-4">
              <div className="space-y-4 max-h-[50vh] overflow-y-auto pr-1">
                {selectedSubmission.reviews && selectedSubmission.reviews.length > 0 ? (
                  selectedSubmission.reviews.map((rev) => {
                    const isPseudoQ = rev.questionType === 'PSEUDOCODE';
                    const isCodingQ = rev.questionType === 'CODING';
                    if (isPseudoQ || isCodingQ) {
                      const hasText = !!(rev.textResponse && rev.textResponse.trim());
                      const awarded = pseudoMarks[rev.displayOrder] ?? rev.marksAwarded ?? 0;
                      return (
                        <div
                          key={rev.displayOrder}
                          className={`p-4 rounded-2xl border text-xs space-y-3 ${isCodingQ
                              ? 'border-emerald-200 bg-emerald-50/25'
                              : 'border-indigo-200 bg-indigo-50/25'
                            }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center space-x-2">
                              <span
                                className={`font-bold text-white px-2 py-0.5 rounded-md font-mono ${isCodingQ ? 'bg-emerald-600' : 'bg-indigo-600'
                                  }`}
                              >
                                Q{rev.displayOrder}
                              </span>
                              <span className="font-mono text-slate-500">{rev.questionCode}</span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${isCodingQ
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-indigo-100 text-indigo-700'
                                  }`}
                              >
                                {isCodingQ ? 'CODING' : 'PSEUDOCODE'}
                              </span>
                              <span className="text-slate-600 font-medium">{rev.topic}</span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold uppercase">
                                {rev.difficulty}
                              </span>
                            </div>

                            {isCodingQ ? (
                              <span
                                className={`px-2.5 py-1 rounded-lg font-bold text-[11px] border ${rev.isCorrect
                                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                    : 'bg-slate-100 text-slate-700 border-slate-200'
                                  }`}
                              >
                                Auto-Judged: {rev.marksAwarded} / {rev.maxMarks} Marks
                              </span>
                            ) : (
                              <div className="flex items-center space-x-2">
                                <label className="text-[11px] font-bold text-slate-700">
                                  Marks (0 - {rev.maxMarks}):
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  max={rev.maxMarks}
                                  step={0.5}
                                  value={awarded}
                                  onChange={(e) =>
                                    setPseudoMarks((prev) => ({
                                      ...prev,
                                      [rev.displayOrder]: Math.max(0, Math.min(rev.maxMarks, Number(e.target.value))),
                                    }))
                                  }
                                  className="w-20 px-2.5 py-1 rounded-lg border border-indigo-300 bg-white font-bold text-indigo-800 focus:outline-none focus:border-indigo-600"
                                />
                              </div>
                            )}
                          </div>

                          <p className="text-slate-900 font-semibold text-xs leading-relaxed whitespace-pre-wrap">
                            {rev.questionText}
                          </p>

                          <div className="space-y-1">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                              {isCodingQ ? "Student's Submitted Code & Test Results" : "Employee's Submitted Pseudocode"}
                            </span>
                            {hasText ? (
                              <pre className="p-3 rounded-xl bg-slate-900 text-slate-100 font-mono text-[11px] leading-relaxed overflow-x-auto whitespace-pre-wrap border border-slate-700">
                                {rev.textResponse}
                              </pre>
                            ) : (
                              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 italic">
                                {isCodingQ
                                  ? 'Candidate left this coding problem unanswered.'
                                  : 'Candidate left this pseudocode question unanswered.'}
                              </div>
                            )}
                          </div>

                          {rev.explanation && (
                            <div className="bg-white/90 rounded-xl p-2.5 border border-slate-200 text-[11px] text-slate-700">
                              <strong className="text-indigo-800 block text-[10px] uppercase font-bold mb-0.5">
                                Reference Pseudocode / Grading Rubric:
                              </strong>
                              <pre className="font-mono whitespace-pre-wrap text-[11px]">{rev.explanation}</pre>
                            </div>
                          )}
                        </div>
                      );
                    }

                    return (
                      <div
                        key={rev.displayOrder}
                        className={`p-4 rounded-2xl border text-xs space-y-3 ${rev.isCorrect
                            ? 'bg-emerald-50/30 border-emerald-200'
                            : (rev.selectedOption ? 'bg-rose-50/30 border-rose-200' : 'bg-amber-50/30 border-amber-200')
                          }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2">
                            <span className="font-bold text-slate-900 bg-white border border-slate-200 px-2 py-0.5 rounded-md font-mono">
                              Q{rev.displayOrder}
                            </span>
                            <span className="font-mono text-slate-500">{rev.questionCode}</span>
                            <span className="text-slate-400">•</span>
                            <span className="text-slate-600 font-medium">{rev.topic}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold uppercase">
                              {rev.difficulty}
                            </span>
                          </div>
                          <div>
                            {rev.selectedOption == null ? (
                              <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                SKIPPED (0 marks)
                              </span>
                            ) : rev.isCorrect ? (
                              <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                CORRECT (+{rev.marksAwarded} marks)
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-300">
                                INCORRECT (0 marks)
                              </span>
                            )}
                          </div>
                        </div>

                        <p className="text-slate-900 font-semibold text-xs leading-relaxed">
                          {rev.questionText}
                        </p>

                        {/* Options Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          {Object.entries(rev.options || {}).map(([key, optText]) => {
                            const isCandidatePick = rev.selectedOption === key;
                            const isCorrectKey = rev.correctOption === key;
                            let cardClass = 'bg-white border-slate-200 text-slate-700';

                            if (isCandidatePick && isCorrectKey) {
                              cardClass = 'bg-emerald-100/70 border-emerald-400 text-emerald-950 font-semibold ring-1 ring-emerald-400';
                            } else if (isCandidatePick && !isCorrectKey) {
                              cardClass = 'bg-rose-100/70 border-rose-400 text-rose-950 font-semibold ring-1 ring-rose-400';
                            } else if (isCorrectKey) {
                              cardClass = 'bg-emerald-50 border-emerald-300 text-emerald-900 font-medium';
                            }

                            return (
                              <div
                                key={key}
                                className={`p-2.5 rounded-xl border flex items-start space-x-2 transition ${cardClass}`}
                              >
                                <span className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 bg-white border border-slate-300">
                                  {key}
                                </span>
                                <div className="flex-1">
                                  <span>{optText}</span>
                                  {isCandidatePick && (
                                    <span className="block text-[10px] font-bold mt-0.5 uppercase tracking-wider text-blue-700">
                                      Candidate&apos;s Selection
                                    </span>
                                  )}
                                  {isCorrectKey && !isCandidatePick && (
                                    <span className="block text-[10px] font-bold mt-0.5 uppercase tracking-wider text-emerald-700">
                                      Official Answer Key
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Explanation */}
                        {rev.explanation && (
                          <div className="bg-white/80 rounded-xl p-2.5 border border-slate-200 text-[11px] text-slate-600">
                            <strong className="text-slate-800 block text-[10px] uppercase font-bold mb-0.5">Explanation &amp; Rationale:</strong>
                            <span>{rev.explanation}</span>
                          </div>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <div className="p-8 text-center text-slate-500 bg-slate-50 rounded-2xl border border-slate-200">
                    Question paper details ready for export. Click <b>&quot;Download Full Audit (.xlsx)&quot;</b> to inspect in Excel.
                  </div>
                )}
              </div>

              {(selectedSubmission.examType === 'PSEUDOCODE' ||
                selectedSubmission.reviews?.some((r) => r.questionType === 'PSEUDOCODE')) && (
                  <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-indigo-950 flex items-center space-x-2">
                        <Code className="w-4 h-4 text-indigo-600" />
                        <span>Finalize Admin Pseudocode Evaluation</span>
                      </div>
                      <div className="font-mono font-bold text-indigo-800">
                        Calculated Total:{' '}
                        {(selectedSubmission.reviews || [])
                          .reduce(
                            (sum, r) =>
                              sum +
                              (r.questionType === 'PSEUDOCODE'
                                ? Number(pseudoMarks[r.displayOrder] ?? r.marksAwarded ?? 0)
                                : Number(r.marksAwarded ?? 0)),
                            0
                          )
                          .toFixed(1)}{' '}
                        / {selectedSubmission.maxScore}
                      </div>
                    </div>
                    <input
                      type="text"
                      value={pseudoEvalRemarks}
                      onChange={(e) => setPseudoEvalRemarks(e.target.value)}
                      placeholder="Evaluator feedback / remarks for employee (optional)..."
                      className="w-full px-3 py-2 rounded-xl border border-indigo-200 bg-white text-slate-800 focus:outline-none focus:border-indigo-600"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleEvaluatePseudocode}
                        disabled={evaluatingPseudo}
                        className="px-5 py-2.5 rounded-xl font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 transition shadow-xs"
                      >
                        {evaluatingPseudo ? 'Publishing Grade...' : 'Save Evaluation & Publish Official Grade'}
                      </button>
                    </div>
                  </div>
                )}
            </div>
          )}

          {/* TAB 2: SCORE CORRECTION & AUDIT HISTORY */}
          {reviewModalTab === 'correction' && (
            <div className="space-y-6">
              {/* Official Mark Correction Form */}
              <div className="p-5 rounded-2xl bg-amber-50/50 border border-amber-200 space-y-4">
                <h4 className="text-xs font-bold text-amber-900 uppercase tracking-wider flex items-center space-x-1.5">
                  <Award className="w-4 h-4 text-amber-700" />
                  <span>Authorized Evaluator Score Adjustment (Permanent Audit Trail)</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block text-slate-700 font-semibold mb-1">
                      Revised Score (0 - {selectedSubmission.maxScore})
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={selectedSubmission.maxScore}
                      step={0.5}
                      value={correctionScore}
                      onChange={(e) => setCorrectionScore(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-800 text-xs focus:outline-none focus:border-amber-600 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-700 font-semibold mb-1">
                      Mandatory Reason / Audit Justification
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Credit awarded for question review after candidate appeal"
                      value={correctionReason}
                      onChange={(e) => setCorrectionReason(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-800 text-xs focus:outline-none focus:border-amber-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-700 font-semibold mb-1 text-xs">
                    Additional Evaluator Remarks (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="Additional evaluation notes preserved in history"
                    value={correctionRemarks}
                    onChange={(e) => setCorrectionRemarks(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-800 text-xs focus:outline-none focus:border-amber-600"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleApplyCorrection}
                  disabled={correcting || !correctionReason.trim()}
                  className="w-full py-2.5 rounded-xl text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 transition shadow-xs"
                >
                  {correcting ? 'Saving Score Correction & Audit Entry...' : 'Save & Sign Official Score Correction'}
                </button>
              </div>

              {/* Audit History Timeline */}
              {selectedSubmission.audits && selectedSubmission.audits.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Correction Audit Trail ({selectedSubmission.audits.length})
                  </h4>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-white text-xs">
                    {selectedSubmission.audits.map((a) => (
                      <div key={a.id} className="p-3 space-y-1">
                        <div className="flex items-center justify-between text-slate-500 text-[11px]">
                          <span>Reviewer: <b className="text-slate-800">{a.reviewerFullName}</b></span>
                          <span>{new Date(a.timestamp).toLocaleString()}</span>
                        </div>
                        <div className="text-slate-800">
                          Score adjusted: <span className="text-slate-400 line-through mr-1">{a.previousScore}</span> &rarr; <b className="text-blue-700">{a.revisedScore}</b>
                        </div>
                        <div className="text-slate-500 italic text-[11px]">
                          Reason: {a.reason}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    )}

    {/* Admin Certificate Preview Modal */}
    {previewAdminCert && (
      <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
        <div className="bg-white rounded-3xl max-w-4xl w-full border border-slate-200 shadow-2xl p-6 space-y-5 animate-in fade-in zoom-in-95 duration-150 my-8">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center space-x-2">
                <Award className="w-5 h-5 text-amber-500" />
                <span>Digital Certificate Preview — {previewAdminCert.certificateCode}</span>
              </h3>
              <p className="text-xs text-slate-500">
                Official verifiable corporate credential issued to {previewAdminCert.employeeName} ({previewAdminCert.employeeCode})
              </p>
            </div>
            <button
              onClick={() => setPreviewAdminCert(null)}
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="overflow-x-auto p-4 bg-slate-100/60 rounded-2xl border border-slate-200 flex justify-center">
            <div className="w-full max-w-3xl">
              <DigitalCertificateView {...previewAdminCert} />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
            <button
              onClick={() => {
                const url = `${window.location.origin}/verify?code=${encodeURIComponent(previewAdminCert.certificateCode)}`;
                navigator.clipboard.writeText(url);
                alert('Verification URL copied to clipboard: ' + url);
              }}
              className="w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition shadow-xs flex items-center justify-center space-x-1.5"
            >
              <Copy className="w-3.5 h-3.5 text-slate-500" />
              <span>Copy Verification URL</span>
            </button>

            <div className="flex items-center space-x-3 w-full sm:w-auto justify-end">
              <a
                href={`/api/certificates/download/${previewAdminCert.certificateCode}`}
                target="_blank"
                rel="noreferrer"
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-xs transition flex items-center space-x-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download High-Res PDF</span>
              </a>
              <button
                onClick={() => setPreviewAdminCert(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    )}

    {/* Admin Certificate Revoke Modal */}
    {revokingCert && (
      <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl max-w-lg w-full border border-rose-200 shadow-2xl p-6 space-y-5 animate-in fade-in zoom-in-95 duration-150">
          <div className="flex items-center space-x-3 text-rose-600">
            <div className="w-10 h-10 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Revoke Official Certificate</h3>
              <p className="text-xs text-slate-500">Permanent registry audit action</p>
            </div>
          </div>

          <div className="p-3.5 bg-rose-50/70 border border-rose-200 rounded-xl text-xs text-rose-900 space-y-1.5">
            <p className="font-semibold">
              You are about to revoke Certificate <span className="font-mono">{revokingCert.certificateCode}</span> issued to <span className="font-bold">{revokingCert.employeeName}</span> ({revokingCert.employeeCode}).
            </p>
            <p className="text-[11px] text-rose-700">
              This credential will be stamped with a permanent RED REVOCATION notice. The public verification page, embedded QR code, and downloadable PDF will immediately reflect its invalid status.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              Reason for Revocation (Mandatory Audit Trail)
            </label>
            <textarea
              rows={3}
              placeholder="State specific audit finding (e.g. Post-proctoring review revealed unauthorized collaboration; credential invalidated per committee)."
              value={revocationReasonText}
              onChange={(e) => setRevocationReasonText(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-rose-500"
            />
          </div>

          <div className="flex items-center justify-end space-x-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setRevokingCert(null);
                setRevocationReasonText('');
              }}
              disabled={submittingRevocation}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleRevokeCertificate}
              disabled={submittingRevocation || !revocationReasonText.trim()}
              className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 transition shadow-xs flex items-center space-x-1.5"
            >
              <span>{submittingRevocation ? 'Revoking...' : 'Confirm Revocation'}</span>
            </button>
          </div>
        </div>
      </div>
    )}

    {showBulkCandidateImport && (
      <BulkCandidateImportModal
        onClose={() => setShowBulkCandidateImport(false)}
        onImportComplete={() => {
          setShowBulkCandidateImport(false);
          refreshEmployees();
          fetchAllData();
        }}
      />
    )}

    {showBulkIntakeModal && (
      <BulkIntakeModal
        onClose={() => {
          setShowBulkIntakeModal(false);
          apiRequest<any[]>('/admin/intake/submissions')
            .then((rows) => setPendingIntakeCount(Array.isArray(rows) ? rows.length : 0))
            .catch(() => {});
        }}
        onApproved={() => {
          refreshEmployees();
          fetchAllData();
          apiRequest<any[]>('/admin/intake/submissions')
            .then((rows) => setPendingIntakeCount(Array.isArray(rows) ? rows.length : 0))
            .catch(() => {});
        }}
      />
    )}

    {/* Add New Student Modal */}
    {showAddEmployeeModal && (
      <AddEmployeeModal
        onClose={() => setShowAddEmployeeModal(false)}
        onAdded={() => {
          setShowAddEmployeeModal(false);
          refreshEmployees();
        }}
      />
    )}

    {/* Create / Upload Pseudocode Test Modal */}
    {showPseudocodeModal && (
      <PseudocodeTestModal
        onClose={() => setShowPseudocodeModal(false)}
        onCreated={() => {
          apiRequest<Examination[]>('/admin/examinations').then(setExaminations).catch(console.error);
          apiRequest<any[]>('/admin/questions').then(setQuestions).catch(console.error);
          fetchAllData();
        }}
      />
    )}

    {/* Visual Assign Exams Modal */}
    {(assigningEmployee || assigningEmployees?.length) && (
      <AssignExamsModal
        employee={assigningEmployee || assigningEmployees![0]}
        employees={assigningEmployees || undefined}
        onClose={() => { setAssigningEmployee(null); setAssigningEmployees(null); }}
        onAssigned={() => {
          refreshEmployees();
          setSelectedEmployeeIds([]);
          setRosterNotice({
            type: 'success',
            text: assigningEmployees
              ? `Exam access updated for ${assigningEmployees.length} selected candidate(s).`
              : `Exam access updated for ${assigningEmployee?.fullName}.`,
          });
        }}
      />
    )}

    {assigningExam && (
      <AssignCandidatesToExamModal
        exam={assigningExam}
        candidates={students}
        onClose={() => setAssigningExam(null)}
        onAssigned={() => { void fetchAllData(); }}
      />
    )}

    {/* Reset Login Credentials Modal */}
    {resettingEmployee && (
      <ResetCredentialsModal
        employee={resettingEmployee}
        onClose={() => setResettingEmployee(null)}
        onResetSuccess={(message) => {
          refreshEmployees();
          setRosterNotice({
            type: 'success',
            text: message,
          });
        }}
      />
    )}

    {/* Custom Coding Problem & Test Cases Modal */}
    {showCodingModal && (
      <CodingProblemModal
        employees={students}
        onClose={() => setShowCodingModal(false)}
        onCreated={(message) => {
          apiRequest<any[]>('/admin/coding-problems').then(setCustomCodingProblems).catch(() => { });
          setRosterNotice({
            type: 'success',
            text: message,
          });
        }}
      />
    )}

    {/* Bulk Assign New Passwords & Export Excel Modal */}
    {showBulkPasswordModal && (
      <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
        <form
          onSubmit={handleAssignBulkPasswords}
          className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden"
        >
          <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <KeyRound className="w-5 h-5 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">Assign New Passwords to All Students</h3>
            </div>
            <button
              type="button"
              onClick={() => setShowBulkPasswordModal(false)}
              className="text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-6 space-y-4 text-xs">
            <p className="text-slate-600 leading-relaxed">
              Generate and assign new passwords for all students, then automatically export their <strong>Name, Email &amp; New Password</strong> as an Excel sheet (<code>.xlsx</code>).
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setBulkPwdMode('RANDOM')}
                className={`p-3 rounded-xl border text-left font-bold transition ${
                  bulkPwdMode === 'RANDOM'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Unique Random
                <div className={`text-[10px] font-normal mt-0.5 ${bulkPwdMode === 'RANDOM' ? 'text-indigo-100' : 'text-slate-400'}`}>
                  Samrat@XXXXXX per student
                </div>
              </button>
              <button
                type="button"
                onClick={() => setBulkPwdMode('CUSTOM')}
                className={`p-3 rounded-xl border text-left font-bold transition ${
                  bulkPwdMode === 'CUSTOM'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Same Custom Password
                <div className={`text-[10px] font-normal mt-0.5 ${bulkPwdMode === 'CUSTOM' ? 'text-indigo-100' : 'text-slate-400'}`}>
                  Set one password for all
                </div>
              </button>
            </div>

            {bulkPwdMode === 'CUSTOM' && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">New Password for All Students</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={bulkCustomPassword}
                  onChange={(e) => setBulkCustomPassword(e.target.value)}
                  placeholder="Enter at least 6 characters (e.g. Samrat@2026)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-800"
                />
              </div>
            )}

            <label className="flex items-center space-x-2 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={bulkUnlockLogin}
                onChange={(e) => setBulkUnlockLogin(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Unlock 1-time login &amp; mark all Active / Eligible</span>
            </label>

            <label className="flex items-center space-x-2 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={bulkIncludeTestEmployees}
                onChange={(e) => setBulkIncludeTestEmployees(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Also update Test Employees (TEST-EMP-01 to 05)</span>
            </label>
          </div>

          <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end space-x-2">
            <button
              type="button"
              onClick={() => setShowBulkPasswordModal(false)}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={assigningBulkPasswords}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 transition flex items-center space-x-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{assigningBulkPasswords ? 'Assigning & Exporting...' : 'Assign Passwords & Export (.xlsx)'}</span>
            </button>
          </div>
        </form>
      </div>
    )}
  </div>
);
};
