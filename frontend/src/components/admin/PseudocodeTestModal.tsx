import React, { useState } from 'react';
import { apiRequest } from '../../services/api';
import { Code, Plus, Trash2, Upload, X, CheckCircle2, AlertCircle } from 'lucide-react';

interface PseudocodeQuestionDraft {
  questionText: string;
  topic: string;
  difficulty: 'EASY' | 'INTERMEDIATE' | 'HARD';
  marks: number;
  starterTemplate: string;
  referenceSolution: string;
}

interface PseudocodeTestModalProps {
  onClose: () => void;
  onCreated: () => void;
}

const emptyQuestion = (): PseudocodeQuestionDraft => ({
  questionText: '',
  topic: 'Pseudocode Logic',
  difficulty: 'INTERMEDIATE',
  marks: 10,
  starterTemplate: '',
  referenceSolution: '',
});

export const PseudocodeTestModal: React.FC<PseudocodeTestModalProps> = ({ onClose, onCreated }) => {
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [passingPercentage, setPassingPercentage] = useState(60);
  const [proctoringMode, setProctoringMode] = useState<'CALIBRATED' | 'OFF'>('CALIBRATED');
  const [instructions, setInstructions] = useState(
    'Write clear, structured pseudocode for each problem statement. Use indentation, clear variable names, and explain edge cases. Your responses will be evaluated by the Admin.'
  );
  const [questions, setQuestions] = useState<PseudocodeQuestionDraft[]>([emptyQuestion()]);
  const [questionPaperFile, setQuestionPaperFile] = useState<File | null>(null);
  const [answerKeyFile, setAnswerKeyFile] = useState<File | null>(null);
  const [parsingFile, setParsingFile] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAddQuestion = () => {
    setQuestions((prev) => [...prev, emptyQuestion()]);
  };

  const handleRemoveQuestion = (index: number) => {
    if (questions.length <= 1) return;
    setQuestions((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleQuestionChange = (index: number, field: keyof PseudocodeQuestionDraft, value: any) => {
    setQuestions((prev) =>
      prev.map((q, idx) => (idx === index ? { ...q, [field]: value } : q))
    );
  };

  const handleImportFiles = async (qFile: File | null, aFile: File | null) => {
    if (!qFile) return;
    setError(null);
    setParsingFile(true);
    try {
      const formData = new FormData();
      formData.append('file', qFile);
      if (aFile) {
        formData.append('answerKeyFile', aFile);
      }
      const parsed = await apiRequest<PseudocodeQuestionDraft[]>('/admin/examinations/pseudocode/parse-file', {
        method: 'POST',
        body: formData,
      });
      if (parsed && parsed.length > 0) {
        setQuestions(
          parsed.map((item) => ({
            questionText: item.questionText || '',
            topic: item.topic || 'Pseudocode Logic',
            difficulty: (item.difficulty as any) || 'INTERMEDIATE',
            marks: item.marks || 10,
            starterTemplate: item.starterTemplate || '',
            referenceSolution: item.referenceSolution || '',
          }))
        );
      } else {
        setError('No questions could be extracted from the uploaded file.');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to parse pseudocode question file.');
    } finally {
      setParsingFile(false);
    }
  };

  const totalMarks = questions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('Please enter a Pseudocode Test Title.');
      return;
    }

    const validQuestions = questions.filter((q) => q.questionText.trim().length > 0);
    if (validQuestions.length === 0) {
      setError('Please enter at least one pseudocode question.');
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest('/admin/examinations/pseudocode', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          subject: subject.trim() || title.trim(),
          durationMinutes: Number(durationMinutes) || 45,
          passingPercentage: Number(passingPercentage) || 60,
          proctoringMode,
          instructions: instructions.trim(),
          questions: validQuestions,
        }),
      });
      onCreated();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to publish pseudocode test.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center">
              <Code className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Create &amp; Upload Pseudocode Test
              </h2>
              <p className="text-xs text-slate-500">
                Upload or author pseudocode questions for employees; submissions are projected to Admin for evaluation.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-200/60 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Exam Metadata */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Pseudocode Test Title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Algorithms & Pseudocode Evaluation"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:border-indigo-600"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Subject / Track</label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Optional (defaults to title)"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:border-indigo-600"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Proctoring</label>
              <select
                value={proctoringMode}
                onChange={(e) => setProctoringMode(e.target.value as 'CALIBRATED' | 'OFF')}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:border-indigo-600"
              >
                <option value="CALIBRATED">Proctored (3 Warnings)</option>
                <option value="OFF">Standard (No Webcam)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Duration (Minutes)</label>
              <input
                type="number"
                min={5}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:border-indigo-600"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Passing Percentage (%)</label>
              <input
                type="number"
                min={1}
                max={100}
                value={passingPercentage}
                onChange={(e) => setPassingPercentage(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:border-indigo-600"
              />
            </div>
            <div className="flex items-end">
              <div className="w-full p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 flex items-center justify-between font-semibold">
                <span>Total: {questions.length} Qs</span>
                <span>{totalMarks} Marks</span>
              </div>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Candidate Instructions</label>
            <textarea
              rows={2}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:border-indigo-600"
            />
          </div>

          {/* Optional File Upload to Import Pseudocode Question Paper & Separate Answer Key */}
          <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-300 space-y-3">
            <div>
              <div className="font-bold text-slate-800 flex items-center space-x-1.5">
                <Upload className="w-4 h-4 text-indigo-600" />
                <span>Optional: Upload Pseudocode Question Paper &amp; Answer Key (.pdf, .txt, .md)</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Upload your Question Paper file and separate Answer Key file (numbered Q1, Q2, ...). Both will be paired automatically below.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  1. Question Paper File (.pdf / .txt)
                </label>
                <input
                  type="file"
                  accept=".pdf,.txt,.md"
                  disabled={parsingFile}
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setQuestionPaperFile(f);
                    if (f) handleImportFiles(f, answerKeyFile);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-xl text-[11px] bg-white border border-slate-300 text-slate-700 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[11px] file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  2. Reference Answer Key File (.pdf / .txt)
                </label>
                <input
                  type="file"
                  accept=".pdf,.txt,.md"
                  disabled={parsingFile}
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setAnswerKeyFile(f);
                    if (questionPaperFile) handleImportFiles(questionPaperFile, f);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-xl text-[11px] bg-white border border-slate-300 text-slate-700 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[11px] file:font-semibold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100"
                />
              </div>
            </div>
            {parsingFile && (
              <div className="text-[11px] font-semibold text-indigo-700">
                Parsing Question Paper &amp; matching Answer Key...
              </div>
            )}
          </div>

          {/* Questions Builder */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Pseudocode Questions ({questions.length})
              </h3>
              <button
                type="button"
                onClick={handleAddQuestion}
                className="flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 font-bold transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Question</span>
              </button>
            </div>

            {questions.map((q, idx) => (
              <div
                key={idx}
                className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-0.5 rounded-md bg-indigo-600 text-white font-bold font-mono">
                    Question #{idx + 1}
                  </span>
                  {questions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveQuestion(idx)}
                      className="text-rose-600 hover:text-rose-800 flex items-center space-x-1 font-semibold"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Problem Statement / Pseudocode Question *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={q.questionText}
                    onChange={(e) => handleQuestionChange(idx, 'questionText', e.target.value)}
                    placeholder="e.g. Write pseudocode to find the second largest unique element in an array in O(n) time without sorting."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-indigo-600"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Topic</label>
                    <input
                      type="text"
                      value={q.topic}
                      onChange={(e) => handleQuestionChange(idx, 'topic', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-indigo-600"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Difficulty</label>
                    <select
                      value={q.difficulty}
                      onChange={(e) => handleQuestionChange(idx, 'difficulty', e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-indigo-600"
                    >
                      <option value="EASY">EASY</option>
                      <option value="INTERMEDIATE">INTERMEDIATE</option>
                      <option value="HARD">HARD</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Max Marks</label>
                    <input
                      type="number"
                      min={1}
                      step={0.5}
                      value={q.marks}
                      onChange={(e) => handleQuestionChange(idx, 'marks', Number(e.target.value))}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-indigo-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Starter Pseudocode / Format Hint (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={q.starterTemplate}
                      onChange={(e) => handleQuestionChange(idx, 'starterTemplate', e.target.value)}
                      placeholder="FUNCTION findSecondLargest(arr)&#10;  // Write steps here..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono text-[11px] text-slate-800 focus:outline-none focus:border-indigo-600"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Reference Pseudocode / Grading Rubric (Admin Only)
                    </label>
                    <textarea
                      rows={2}
                      value={q.referenceSolution}
                      onChange={(e) => handleQuestionChange(idx, 'referenceSolution', e.target.value)}
                      placeholder="Expected algorithm steps, time/space complexity, edge cases..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono text-[11px] text-slate-800 focus:outline-none focus:border-indigo-600"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Footer */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-end space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl font-semibold text-slate-600 hover:bg-slate-100 border border-slate-300 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-xl font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 transition shadow-xs flex items-center space-x-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{submitting ? 'Publishing...' : 'Publish Pseudocode Test to Exam Dashboard'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
