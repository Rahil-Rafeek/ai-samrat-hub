import React, { useState, useEffect, useRef } from 'react';
import { apiRequest } from '../../services/api';
import {
  Code,
  Play,
  Send,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Clock,
  Terminal,
  FileCode,
  Check,
  ListChecks,
  History,
  Moon,
  Sun,
  Lock,
  Sparkles,
  Copy
} from 'lucide-react';

interface TestCaseResult {
  name: string;
  input: string;
  expectedOutput: string;
  actualOutput: string;
  passed: boolean;
  executionTimeMs: number;
}

interface CodeExecutionResponse {
  status: string;
  stdout: string;
  stderr: string;
  totalExecutionTimeMs: number;
  totalTestCases: number;
  passedTestCases: number;
  results: TestCaseResult[];
  message: string;
}

interface CodingProblem {
  id: string;
  title: string;
  difficulty: string;
  category: string;
  description: string;
  inputFormat: string;
  outputFormat: string;
  constraints?: string[];
  starterCode: Record<string, string>;
  testCases: Array<{
    name: string;
    input: string;
    expectedOutput: string;
    isHidden: boolean;
  }>;
}

interface CodingSubmissionRecord {
  id: string;
  problemId: string;
  problemTitle: string;
  language: string;
  verdict: string;
  passedTestCases: number;
  totalTestCases: number;
  executionTimeMs: number;
  code: string;
  submittedAt: string;
}

type Lang = 'JAVA' | 'PYTHON' | 'JAVASCRIPT';

export const CodeAssessmentView: React.FC = () => {
  const [problems, setProblems] = useState<CodingProblem[]>([]);
  const [currentProblem, setCurrentProblem] = useState<CodingProblem | null>(null);
  const [language, setLanguage] = useState<Lang>('JAVA');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [code, setCode] = useState<string>('');
  const [running, setRunning] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [result, setResult] = useState<CodeExecutionResponse | null>(null);
  const [leftTab, setLeftTab] = useState<'description' | 'submissions' | 'problems'>('description');
  const [bottomTab, setBottomTab] = useState<'samples' | 'custom' | 'results' | 'console'>('samples');
  const [selectedSampleIdx, setSelectedSampleIdx] = useState<number>(0);
  const [customInput, setCustomInput] = useState<string>('');
  const [submissions, setSubmissions] = useState<CodingSubmissionRecord[]>([]);
  const [solvedIds, setSolvedIds] = useState<Record<string, boolean>>({});
  const [darkIde, setDarkIde] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const lineNumRef = useRef<HTMLDivElement>(null);

  const draftKey = (pid: string, lang: Lang) => `${pid}::${lang}`;

  useEffect(() => {
    const timer = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    apiRequest<CodingProblem[]>('/coding/problems')
      .then((data) => {
        setProblems(data);
        if (data.length > 0) {
          const first = data[0];
          setCurrentProblem(first);
          setCode(first.starterCode['JAVA'] || '');
        }
      })
      .catch((err) => console.error('Failed to load coding problems:', err));

    apiRequest<CodingSubmissionRecord[]>('/coding/submissions')
      .then((subs) => {
        setSubmissions(subs);
        const solved: Record<string, boolean> = {};
        subs.forEach((s) => {
          if (s.verdict === 'ACCEPTED') solved[s.problemId] = true;
        });
        setSolvedIds(solved);
      })
      .catch(() => {});
  }, []);

  const refreshSubmissions = async () => {
    try {
      const subs = await apiRequest<CodingSubmissionRecord[]>('/coding/submissions');
      setSubmissions(subs);
      const solved: Record<string, boolean> = {};
      subs.forEach((s) => {
        if (s.verdict === 'ACCEPTED') solved[s.problemId] = true;
      });
      setSolvedIds(solved);
    } catch {
      // ignore
    }
  };

  const handleCodeChange = (nextCode: string) => {
    setCode(nextCode);
    if (currentProblem) {
      setDrafts((prev) => ({ ...prev, [draftKey(currentProblem.id, language)]: nextCode }));
    }
  };

  const handleSelectProblem = (p: CodingProblem) => {
    setCurrentProblem(p);
    const saved = drafts[draftKey(p.id, language)];
    setCode(saved !== undefined ? saved : p.starterCode[language] || '');
    setResult(null);
    setSelectedSampleIdx(0);
    setBottomTab('samples');
    setLeftTab('description');
  };

  const handleSelectLanguage = (lang: Lang) => {
    setLanguage(lang);
    if (currentProblem) {
      const saved = drafts[draftKey(currentProblem.id, lang)];
      setCode(saved !== undefined ? saved : currentProblem.starterCode[lang] || '');
    }
  };

  const handleResetCode = () => {
    if (currentProblem && window.confirm('Reset code to starter template for this language?')) {
      const starter = currentProblem.starterCode[language] || '';
      setCode(starter);
      setDrafts((prev) => ({ ...prev, [draftKey(currentProblem.id, language)]: starter }));
      setResult(null);
    }
  };

  const execute = async (mode: 'RUN' | 'SUBMIT') => {
    if (!currentProblem) return;
    if (mode === 'RUN') setRunning(true);
    else setSubmitting(true);
    setResult(null);
    try {
      const res = await apiRequest<CodeExecutionResponse>('/coding/execute', {
        method: 'POST',
        body: JSON.stringify({
          language,
          code,
          problemId: currentProblem.id,
          customInput: mode === 'RUN' && bottomTab === 'custom' ? customInput : undefined,
          mode,
        }),
      });
      setResult(res);
      if (res.status === 'COMPILATION_ERROR' || res.status === 'RUNTIME_ERROR') {
        setBottomTab('console');
      } else {
        setBottomTab('results');
      }
      if (mode === 'SUBMIT') {
        await refreshSubmissions();
      }
    } catch (err: any) {
      alert(`Execution failed: ${err.message}`);
    } finally {
      setRunning(false);
      setSubmitting(false);
    }
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (!running && !submitting) execute('RUN');
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const updated = code.substring(0, start) + '    ' + code.substring(end);
      handleCodeChange(updated);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 4;
      });
    }
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const visibleSamples = (currentProblem?.testCases || []).filter((tc) => !tc.isHidden);
  const hiddenCount = (currentProblem?.testCases || []).filter((tc) => tc.isHidden).length;
  const problemSubmissions = submissions.filter((s) => s.problemId === currentProblem?.id);
  const solvedCount = problems.filter((p) => solvedIds[p.id]).length;
  const lineCount = code.split('\n').length;

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="flex flex-col h-[calc(100vh-5rem)] bg-white text-slate-800 rounded-2xl overflow-hidden border border-slate-200 shadow-sm">
      {/* Top IDE Bar */}
      <div className="h-14 bg-slate-900 text-white px-5 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center space-x-3 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/40 flex items-center justify-center shrink-0">
            <Code className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold flex items-center space-x-2">
              <span className="truncate">AI SAMRAT Coding Arena</span>
              <span className="hidden sm:inline-flex text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-mono">
                LIVE SANDBOX
              </span>
              <span className="hidden md:inline-flex text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 font-mono">
                Solved {solvedCount}/{problems.length}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center space-x-2.5 shrink-0">
          {/* Timer */}
          <div className="hidden sm:flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-xs font-mono text-slate-300">
            <Clock className="w-3.5 h-3.5 text-blue-400" />
            <span>{formatTime(elapsedSeconds)}</span>
          </div>

          {/* Problem Switcher */}
          <select
            value={currentProblem?.id || ''}
            onChange={(e) => {
              const p = problems.find((item) => item.id === e.target.value);
              if (p) handleSelectProblem(p);
            }}
            aria-label="Select coding problem"
            className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-blue-500 font-medium max-w-[220px]"
          >
            {problems.map((p, idx) => (
              <option key={p.id} value={p.id}>
                {solvedIds[p.id] ? '✓ ' : ''}
                {idx + 1}. {p.title} ({p.difficulty})
              </option>
            ))}
          </select>

          {/* Language Switcher */}
          <div className="flex bg-slate-800 border border-slate-700 rounded-xl p-0.5 text-xs">
            {(['JAVA', 'PYTHON', 'JAVASCRIPT'] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => handleSelectLanguage(lang)}
                className={`px-2.5 py-1 rounded-lg font-mono font-semibold transition ${
                  language === lang
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {lang === 'JAVASCRIPT' ? 'JS' : lang}
              </button>
            ))}
          </div>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={() => setDarkIde((d) => !d)}
            title={darkIde ? 'Switch to Light Editor' : 'Switch to Dark IDE'}
            className="p-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:text-white transition"
          >
            {darkIde ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>

          {/* Reset */}
          <button
            type="button"
            onClick={handleResetCode}
            title="Reset Starter Code"
            className="p-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:text-white transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {/* Run Sample Tests */}
          <button
            type="button"
            onClick={() => execute('RUN')}
            disabled={running || submitting}
            title="Run Sample Tests (Ctrl+Enter)"
            className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold text-slate-900 bg-slate-100 hover:bg-white disabled:opacity-50 transition"
          >
            <Play className={`w-3.5 h-3.5 text-emerald-600 ${running ? 'animate-spin' : ''}`} />
            <span>{running ? 'Running...' : 'Run Code'}</span>
          </button>

          {/* Submit All Tests */}
          <button
            type="button"
            onClick={() => execute('SUBMIT')}
            disabled={running || submitting}
            className="flex items-center space-x-1.5 px-4 py-1.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 transition shadow-sm"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{submitting ? 'Judging...' : 'Submit'}</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden min-h-0">
        {/* Left Pane: Problem Description / All Problems / Submissions */}
        <div className="lg:col-span-5 border-r border-slate-200 flex flex-col bg-[#FAFAF9] min-h-0 overflow-hidden">
          <div className="h-10 bg-white border-b border-slate-200 px-4 flex items-center space-x-4 text-xs font-semibold shrink-0">
            {[
              { id: 'description', label: 'Description', icon: FileCode },
              { id: 'problems', label: `Problems (${problems.length})`, icon: ListChecks },
              { id: 'submissions', label: `Submissions (${problemSubmissions.length})`, icon: History },
            ].map((t) => {
              const Icon = t.icon;
              const active = leftTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setLeftTab(t.id as any)}
                  className={`flex items-center space-x-1.5 h-full border-b-2 transition ${
                    active ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex-1 p-6 overflow-y-auto space-y-5 [scrollbar-width:thin] [scrollbar-color:#CBD5E1_transparent]">
            {leftTab === 'problems' ? (
              <div className="space-y-2.5">
                {problems.map((p, idx) => {
                  const active = p.id === currentProblem?.id;
                  const solved = !!solvedIds[p.id];
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleSelectProblem(p)}
                      className={`w-full text-left p-4 rounded-xl border transition flex items-center justify-between ${
                        active
                          ? 'bg-blue-50 border-blue-400 shadow-2xs'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div>
                        <div className="font-bold text-sm text-slate-900 flex items-center space-x-2">
                          <span>
                            {idx + 1}. {p.title}
                          </span>
                          {solved && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{p.category}</div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${
                          p.difficulty === 'BEGINNER'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {p.difficulty}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : leftTab === 'submissions' ? (
              problemSubmissions.length === 0 ? (
                <div className="text-center py-12 text-xs text-slate-400 space-y-2">
                  <History className="w-6 h-6 mx-auto text-slate-300" />
                  <p>No submissions yet for this problem. Click Submit to evaluate against hidden tests.</p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {problemSubmissions.map((sub) => (
                    <div
                      key={sub.id}
                      className="p-3.5 rounded-xl bg-white border border-slate-200 text-xs flex items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              sub.verdict === 'ACCEPTED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {sub.verdict}
                          </span>
                          <span className="font-mono font-semibold text-slate-700">{sub.language}</span>
                          <span className="text-slate-400">•</span>
                          <span className="font-mono text-slate-600">
                            {sub.passedTestCases}/{sub.totalTestCases} Passed
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          Runtime: {sub.executionTimeMs}ms • {new Date(sub.submittedAt).toLocaleTimeString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setLanguage(sub.language as Lang);
                          setCode(sub.code);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold transition shrink-0"
                      >
                        Load Code
                      </button>
                    </div>
                  ))}
                </div>
              )
            ) : currentProblem ? (
              <>
                <div>
                  <div className="flex items-center space-x-2">
                    <span
                      className={`px-2.5 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase border ${
                        currentProblem.difficulty === 'BEGINNER'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      {currentProblem.difficulty}
                    </span>
                    <span className="text-xs text-slate-500 font-medium">{currentProblem.category}</span>
                    {solvedIds[currentProblem.id] && (
                      <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>SOLVED</span>
                      </span>
                    )}
                  </div>
                  <h2 className="text-xl font-extrabold text-slate-900 mt-2">{currentProblem.title}</h2>
                </div>

                <div className="text-sm text-slate-700 leading-relaxed">{currentProblem.description}</div>

                {currentProblem.constraints && currentProblem.constraints.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200">
                    <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Constraints</h4>
                    <ul className="space-y-1 text-xs font-mono text-slate-700">
                      {currentProblem.constraints.map((c, idx) => (
                        <li key={idx} className="bg-white px-3 py-1.5 rounded-lg border border-slate-200">
                          • {c}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="space-y-3 pt-2 border-t border-slate-200">
                  <div>
                    <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Input Format</h4>
                    <p className="text-xs text-slate-800 mt-1 font-mono bg-white p-3 rounded-xl border border-slate-200">
                      {currentProblem.inputFormat}
                    </p>
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Output Format</h4>
                    <p className="text-xs text-slate-800 mt-1 font-mono bg-white p-3 rounded-xl border border-slate-200">
                      {currentProblem.outputFormat}
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-slate-200">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Sample Examples</h4>
                    {hiddenCount > 0 && (
                      <span className="inline-flex items-center space-x-1 text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                        <Lock className="w-3 h-3 text-amber-600" />
                        <span>+ {hiddenCount} Hidden Tests on Submit</span>
                      </span>
                    )}
                  </div>
                  {visibleSamples.map((tc, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-white border border-slate-200 text-xs font-mono space-y-1"
                    >
                      <div className="font-bold text-slate-800">{tc.name}</div>
                      <div className="text-slate-600">
                        <span className="text-slate-400">Input:</span> {tc.input}
                      </div>
                      <div className="text-slate-600">
                        <span className="text-slate-400">Expected:</span>{' '}
                        <span className="text-emerald-700 font-bold">{tc.expectedOutput}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="text-center text-slate-400 py-12">Loading problem specifications...</div>
            )}
          </div>
        </div>

        {/* Right Pane: Code Editor + Bottom Test/Console Drawer */}
        <div className={`lg:col-span-7 flex flex-col h-full overflow-hidden ${darkIde ? 'bg-[#0F172A]' : 'bg-white'}`}>
          {/* Editor Header */}
          <div
            className={`h-10 px-4 flex items-center justify-between text-xs border-b shrink-0 ${
              darkIde
                ? 'bg-[#1E293B] border-slate-700 text-slate-300'
                : 'bg-slate-50 border-slate-200 text-slate-600'
            }`}
          >
            <div className="flex items-center space-x-2">
              <FileCode className="w-3.5 h-3.5 text-blue-400" />
              <span className="font-mono font-semibold">
                Solution.{language === 'JAVA' ? 'java' : language === 'PYTHON' ? 'py' : 'js'}
              </span>
              <span className="text-[10px] opacity-60 hidden sm:inline">• Tab = 4 spaces • Ctrl+Enter = Run</span>
            </div>
            <button
              type="button"
              onClick={handleCopyCode}
              className={`px-2.5 py-1 rounded-lg border flex items-center space-x-1 transition ${
                darkIde
                  ? 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                  : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          {/* Code Editor */}
          <div className="flex-1 flex overflow-hidden font-mono text-xs min-h-0">
            <div
              ref={lineNumRef}
              className={`w-12 select-none text-right pr-3 py-4 leading-6 border-r overflow-hidden ${
                darkIde
                  ? 'bg-[#0B1120] border-slate-800 text-slate-500'
                  : 'bg-slate-50 border-slate-200 text-slate-400'
              }`}
            >
              {Array.from({ length: Math.max(lineCount, 24) }).map((_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>
            <textarea
              value={code}
              onChange={(e) => handleCodeChange(e.target.value)}
              onKeyDown={handleEditorKeyDown}
              onScroll={(e) => {
                if (lineNumRef.current) {
                  lineNumRef.current.scrollTop = e.currentTarget.scrollTop;
                }
              }}
              spellCheck={false}
              className={`flex-1 p-4 resize-none focus:outline-none font-mono leading-6 whitespace-pre overflow-y-auto ${
                darkIde
                  ? 'bg-[#0F172A] text-slate-100 selection:bg-blue-500/30'
                  : 'bg-white text-slate-900 selection:bg-blue-100'
              }`}
              style={{ tabSize: 4 }}
            />
          </div>

          {/* Bottom Console / Testcases Drawer */}
          <div
            className={`h-64 border-t flex flex-col shrink-0 ${
              darkIde ? 'bg-[#0B1120] border-slate-700 text-slate-200' : 'bg-white border-slate-200 text-slate-800'
            }`}
          >
            <div
              className={`h-10 px-4 border-b flex items-center justify-between shrink-0 ${
                darkIde ? 'bg-[#1E293B] border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex space-x-4 text-xs font-semibold h-full">
                {[
                  { id: 'samples', label: 'Sample Testcases' },
                  { id: 'custom', label: 'Custom Input' },
                  { id: 'results', label: 'Test Results' },
                  { id: 'console', label: 'Console' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setBottomTab(t.id as any)}
                    className={`flex items-center space-x-1.5 border-b-2 transition h-full ${
                      bottomTab === t.id
                        ? 'border-blue-500 text-blue-400'
                        : darkIde
                        ? 'border-transparent text-slate-400 hover:text-slate-200'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {t.id === 'console' && <Terminal className="w-3.5 h-3.5" />}
                    <span>{t.label}</span>
                    {t.id === 'results' && result && (
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded font-mono font-bold ${
                          result.status === 'PASSED'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'bg-rose-500/20 text-rose-400'
                        }`}
                      >
                        {result.passedTestCases}/{result.totalTestCases}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {result && (
                <div className="flex items-center space-x-2 text-[11px] font-mono text-slate-400">
                  <Clock className="w-3 h-3" />
                  <span>{result.totalExecutionTimeMs}ms</span>
                </div>
              )}
            </div>

            <div className="flex-1 p-4 overflow-y-auto text-xs font-mono [scrollbar-width:thin]">
              {bottomTab === 'samples' ? (
                <div className="space-y-3">
                  <div className="flex items-center space-x-2">
                    {visibleSamples.map((tc, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setSelectedSampleIdx(idx)}
                        className={`px-3 py-1 rounded-lg font-semibold border transition ${
                          selectedSampleIdx === idx
                            ? 'bg-blue-600 text-white border-blue-500'
                            : darkIde
                            ? 'bg-slate-800 text-slate-300 border-slate-700'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {tc.name}
                      </button>
                    ))}
                  </div>
                  {visibleSamples[selectedSampleIdx] && (
                    <div
                      className={`p-3 rounded-xl border space-y-2 ${
                        darkIde ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase">Input</span>
                        <span>{visibleSamples[selectedSampleIdx].input}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase">Expected Output</span>
                        <span className="text-emerald-400 font-bold">
                          {visibleSamples[selectedSampleIdx].expectedOutput}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              ) : bottomTab === 'custom' ? (
                <div className="space-y-2 h-full flex flex-col">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Enter custom test input matching Input Format, then click Run Code:</span>
                    <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                  </div>
                  <textarea
                    value={customInput}
                    onChange={(e) => setCustomInput(e.target.value)}
                    placeholder={currentProblem?.inputFormat || 'Enter custom input...'}
                    className={`flex-1 p-3 rounded-xl border resize-none focus:outline-none focus:border-blue-500 ${
                      darkIde
                        ? 'bg-slate-900 border-slate-700 text-slate-100'
                        : 'bg-slate-50 border-slate-200 text-slate-900'
                    }`}
                  />
                </div>
              ) : bottomTab === 'results' ? (
                result ? (
                  <div className="space-y-3">
                    <div
                      className={`p-3 rounded-xl border flex items-center justify-between ${
                        result.status === 'PASSED'
                          ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-400'
                          : 'bg-rose-500/10 border-rose-500/40 text-rose-400'
                      }`}
                    >
                      <div className="flex items-center space-x-2">
                        {result.status === 'PASSED' ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          <XCircle className="w-4 h-4" />
                        )}
                        <span className="font-bold">{result.message}</span>
                      </div>
                      <span className="text-[11px] font-semibold">
                        {result.passedTestCases}/{result.totalTestCases} Passed
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {result.results.map((tc, idx) => (
                        <div
                          key={idx}
                          className={`p-3 rounded-xl border space-y-1 ${
                            tc.passed
                              ? darkIde
                                ? 'bg-emerald-950/30 border-emerald-700/50'
                                : 'bg-emerald-50 border-emerald-200'
                              : darkIde
                              ? 'bg-rose-950/30 border-rose-700/50'
                              : 'bg-rose-50 border-rose-200'
                          }`}
                        >
                          <div className="flex items-center justify-between pb-1 border-b border-slate-700/40">
                            <span className="font-bold">{tc.name}</span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                tc.passed ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
                              }`}
                            >
                              {tc.passed ? 'PASSED' : 'FAILED'}
                            </span>
                          </div>
                          <div className="text-[11px]">
                            <span className="text-slate-400">Input:</span> {tc.input}
                          </div>
                          <div className="text-[11px]">
                            <span className="text-slate-400">Expected:</span>{' '}
                            <span className="text-emerald-400">{tc.expectedOutput}</span>
                          </div>
                          <div className="text-[11px]">
                            <span className="text-slate-400">Actual:</span>{' '}
                            <span className={tc.passed ? 'text-emerald-400' : 'text-rose-400'}>{tc.actualOutput}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="text-slate-400 py-8 text-center">
                    Click <b>Run Code</b> for sample tests or <b>Submit</b> to evaluate all visible &amp; hidden test cases.
                  </div>
                )
              ) : (
                <div className="whitespace-pre-wrap leading-relaxed">
                  {result?.stderr ||
                    result?.stdout ||
                    'Ready. Compiler errors, stdout prints, and execution details appear here.'}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
