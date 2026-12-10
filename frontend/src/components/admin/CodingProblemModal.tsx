import React, { useState } from 'react';
import { apiRequest } from '../../services/api';
import { EmployeeDetailDto } from '../../types';
import { Code, X, Plus, Trash2, CheckCircle2, Users, Search, FileUp, Sparkles } from 'lucide-react';

interface CodingProblemModalProps {
  employees: EmployeeDetailDto[];
  onClose: () => void;
  onCreated: (message: string) => void;
}

interface TestCaseDraft {
  name: string;
  input: string;
  expectedOutput: string;
  isHidden: boolean;
}

const DEFAULT_STARTERS = {
  JAVA: `import java.util.*;

public class Solution {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        // Read input from stdin and print expected output
    }
}`,
  PYTHON: `import sys

def solve():
    data = sys.stdin.read().strip()
    # Process data and print expected output

if __name__ == '__main__':
    solve()
`,
  JAVASCRIPT: `const fs = require('fs');
const input = fs.readFileSync(0, 'utf8').trim();
// Process input and console.log expected output
`,
  C: `#include <stdio.h>

int main() {
    // Read input from stdin and print expected output
    return 0;
}
`,
  CPP: `#include <iostream>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    // Read input from stdin and print expected output
    return 0;
}
`,
};

export const CodingProblemModal: React.FC<CodingProblemModalProps> = ({
  employees,
  onClose,
  onCreated,
}) => {
  const [title, setTitle] = useState('');
  const [difficulty, setDifficulty] = useState<'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED'>('BEGINNER');
  const [category, setCategory] = useState('Algorithms & Logic');
  const [description, setDescription] = useState('');
  const [inputFormat, setInputFormat] = useState('Standard Input (stdin)');
  const [outputFormat, setOutputFormat] = useState('Standard Output (stdout)');
  const [constraintsText, setConstraintsText] = useState('1 <= N <= 10^5\nTime Limit: 5 seconds');

  const [starterTab, setStarterTab] = useState<'JAVA' | 'PYTHON' | 'C' | 'CPP' | 'JAVASCRIPT'>('JAVA');
  const [starterCode, setStarterCode] = useState<Record<string, string>>(DEFAULT_STARTERS);

  const [testCases, setTestCases] = useState<TestCaseDraft[]>([
    { name: 'Sample Case 1', input: '', expectedOutput: '', isHidden: false },
    { name: 'Hidden Case 1', input: '', expectedOutput: '', isHidden: true },
  ]);

  const [assignMode, setAssignMode] = useState<'ALL' | 'GROUP_1' | 'GROUP_2' | 'SELECTED'>('ALL');
  const [selectedEmpIds, setSelectedEmpIds] = useState<number[]>([]);
  const [empSearch, setEmpSearch] = useState('');

  const group1Employees = employees.filter((e) => e.designation !== 'VVIT & BMSIT');
  const group2Employees = employees.filter((e) => e.designation === 'VVIT & BMSIT');
  const resolveAssignedValue = () => {
    if (assignMode === 'ALL') return 'ALL';
    if (assignMode === 'GROUP_1') return 'GROUP_1';
    if (assignMode === 'GROUP_2') return 'GROUP_2';
    return selectedEmpIds.join(',');
  };

  const [submitting, setSubmitting] = useState(false);
  const [parsingPdf, setParsingPdf] = useState(false);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [parsedList, setParsedList] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadProblemIntoForm = (item: any) => {
    setTitle(item.title || '');
    setDifficulty(item.difficulty || 'BEGINNER');
    setCategory(item.category || 'Coding Assessment');
    setDescription(item.description || '');
    setInputFormat(item.inputFormat || 'Standard Input (stdin)');
    setOutputFormat(item.outputFormat || 'Standard Output (stdout)');
    setConstraintsText(Array.isArray(item.constraints) ? item.constraints.join('\n') : '');
    if (Array.isArray(item.testCases) && item.testCases.length > 0) {
      setTestCases(
        item.testCases.map((tc: any, idx: number) => ({
          name: tc.name || `Test Case ${idx + 1}`,
          input: tc.input || '',
          expectedOutput: tc.expectedOutput || '',
          isHidden: !!tc.isHidden,
        }))
      );
    }
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setPdfFile(file);
    setParsingPdf(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res: any = await apiRequest('/admin/coding-problems/parse-pdf', {
        method: 'POST',
        body: formData,
      });
      const list = Array.isArray(res.problems) ? res.problems : [];
      setParsedList(list);
      if (list.length > 0) {
        loadProblemIntoForm(list[0]);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to parse coding PDF.');
      setParsedList([]);
    } finally {
      setParsingPdf(false);
    }
  };

  const handleImportAllFromPdf = async () => {
    if (!pdfFile) return;
    if (assignMode === 'SELECTED' && selectedEmpIds.length === 0) {
      setError('Select at least one student/employee or switch to "Assign to All Students".');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('file', pdfFile);
      formData.append('assignedEmployeeIds', resolveAssignedValue());
      const res: any = await apiRequest('/admin/coding-problems/import-pdf', {
        method: 'POST',
        body: formData,
      });
      onCreated(res.message || `Imported ${res.importedCount} coding question(s) from PDF!`);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to import coding questions from PDF.');
    } finally {
      setSubmitting(false);
    }
  };

  const addTestCase = () => {
    setTestCases((prev) => [
      ...prev,
      { name: `Test Case ${prev.length + 1}`, input: '', expectedOutput: '', isHidden: false },
    ]);
  };

  const removeTestCase = (idx: number) => {
    if (testCases.length <= 1) return;
    setTestCases((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateTestCase = (idx: number, field: keyof TestCaseDraft, value: any) => {
    setTestCases((prev) => prev.map((tc, i) => (i === idx ? { ...tc, [field]: value } : tc)));
  };

  const toggleEmployee = (id: number) => {
    setSelectedEmpIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const filteredEmployees = employees.filter((e) => {
    const q = empSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      e.fullName?.toLowerCase().includes(q) ||
      e.email?.toLowerCase().includes(q) ||
      e.employeeCode?.toLowerCase().includes(q)
    );
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim() || !description.trim()) {
      setError('Problem Title and Description are required.');
      return;
    }

    const validCases = testCases.filter((tc) => tc.expectedOutput.trim() !== '');
    if (validCases.length === 0) {
      setError('Add at least one test case with an Expected Output.');
      return;
    }

    if (assignMode === 'SELECTED' && selectedEmpIds.length === 0) {
      setError('Select at least one student/employee or switch to "Assign to All Students".');
      return;
    }

    setSubmitting(true);
    try {
      const assignedEmployeeIds = resolveAssignedValue();
      const constraints = constraintsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);

      const res: any = await apiRequest('/admin/coding-problems', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          difficulty,
          category: category.trim(),
          description: description.trim(),
          inputFormat: inputFormat.trim(),
          outputFormat: outputFormat.trim(),
          constraints,
          starterCode,
          testCases: validCases,
          assignedEmployeeIds,
        }),
      });
      onCreated(res.message || `Coding question "${title}" created!`);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to create coding question.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center">
              <Code className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Create &amp; Assign Coding Question with Test Cases
              </h2>
              <p className="text-[11px] text-slate-500">
                Author coding problems using stdin/stdout test cases and expected outputs for Java, Python &amp; JS.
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

        <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto flex-1 text-xs">
          {/* PDF Upload for Coding Question, Test Cases & Expected Output */}
          <div className="p-4 rounded-2xl bg-indigo-50/60 border border-indigo-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <FileUp className="w-4 h-4 text-indigo-600" />
                <div>
                  <div className="font-bold text-slate-900">
                    Upload Coding Question PDF (with Test Cases &amp; Expected Output)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Supports single-question or multi-question (e.g. 6-set) PDF / TXT files.
                  </div>
                </div>
              </div>
              <label className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer transition flex items-center space-x-1.5">
                <FileUp className="w-3.5 h-3.5" />
                <span>{parsingPdf ? 'Parsing PDF...' : 'Choose PDF File'}</span>
                <input
                  type="file"
                  accept=".pdf,.txt,.md"
                  onChange={handlePdfUpload}
                  className="hidden"
                />
              </label>
            </div>

            {parsedList.length > 0 && (
              <div className="p-3 rounded-xl bg-white border border-indigo-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-indigo-800 flex items-center space-x-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      Parsed {parsedList.length} coding question(s) from {pdfFile?.name}
                    </span>
                  </span>
                  {parsedList.length > 1 && (
                    <button
                      type="button"
                      onClick={handleImportAllFromPdf}
                      disabled={submitting}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition disabled:opacity-50"
                    >
                      {submitting ? 'Importing All...' : `Import & Assign All ${parsedList.length} Questions`}
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {parsedList.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => loadProblemIntoForm(item)}
                      className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-semibold text-[11px]"
                    >
                      Q{idx + 1}: {item.title} ({item.difficulty} • {item.testCases?.length || 0} cases)
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Basic Problem Metadata */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-1 space-y-1">
              <label className="font-semibold text-slate-700">Problem Title *</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Sum of Array Elements"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Difficulty</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="BEGINNER">BEGINNER</option>
                <option value="INTERMEDIATE">INTERMEDIATE</option>
                <option value="ADVANCED">ADVANCED</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Category / Topic</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Arrays & Loops"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-semibold text-slate-700">Problem Statement / Description *</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the problem statement clearly..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Input Format</label>
              <input
                type="text"
                value={inputFormat}
                onChange={(e) => setInputFormat(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-slate-900"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Output Format</label>
              <input
                type="text"
                value={outputFormat}
                onChange={(e) => setOutputFormat(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-slate-900"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Constraints (one per line)</label>
              <textarea
                rows={2}
                value={constraintsText}
                onChange={(e) => setConstraintsText(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-slate-900 font-mono"
              />
            </div>
          </div>

          {/* Test Cases & Expected Outputs */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900 text-xs">
                  Test Cases &amp; Expected Outputs *
                </h3>
                <p className="text-[11px] text-slate-500">
                  Input is passed to standard input (stdin); candidate stdout is matched against Expected Output.
                </p>
              </div>
              <button
                type="button"
                onClick={addTestCase}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-700 transition flex items-center space-x-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Test Case</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {testCases.map((tc, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl bg-white border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-start"
                >
                  <div className="md:col-span-3 space-y-1">
                    <label className="text-[10px] font-bold text-slate-400 uppercase">Name</label>
                    <input
                      type="text"
                      value={tc.name}
                      onChange={(e) => updateTestCase(idx, 'name', e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-900 font-semibold"
                    />
                  </div>
                  <div className="md:col-span-4 space-y-1">
                    <label className="text-[10px] font-bold text-slate-400 uppercase">Input (stdin)</label>
                    <textarea
                      rows={2}
                      value={tc.input}
                      onChange={(e) => updateTestCase(idx, 'input', e.target.value)}
                      placeholder="e.g. 5&#10;1 2 3 4 5"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-900 font-mono"
                    />
                  </div>
                  <div className="md:col-span-3 space-y-1">
                    <label className="text-[10px] font-bold text-slate-400 uppercase">Expected Output *</label>
                    <textarea
                      rows={2}
                      value={tc.expectedOutput}
                      onChange={(e) => updateTestCase(idx, 'expectedOutput', e.target.value)}
                      placeholder="e.g. 15"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-900 font-mono"
                    />
                  </div>
                  <div className="md:col-span-2 flex items-center justify-between pt-5">
                    <label className="flex items-center space-x-1.5 cursor-pointer text-[11px] font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={tc.isHidden}
                        onChange={(e) => updateTestCase(idx, 'isHidden', e.target.checked)}
                        className="rounded border-slate-300 text-amber-600"
                      />
                      <span>Hidden</span>
                    </label>
                    {testCases.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeTestCase(idx)}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                        title="Remove test case"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Assign To Students */}
          <div className="p-4 rounded-2xl bg-blue-50/50 border border-blue-200 space-y-3">
            <div className="flex items-center space-x-2 font-bold text-slate-900">
              <Users className="w-4 h-4 text-blue-600" />
              <span>Assign Coding Question To Candidates</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAssignMode('ALL')}
                className={`p-2.5 rounded-xl border text-left font-semibold transition ${
                  assignMode === 'ALL'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                All Students &amp; Employees ({employees.length})
              </button>
              <button
                type="button"
                onClick={() => setAssignMode('GROUP_1')}
                className={`p-2.5 rounded-xl border text-left font-semibold transition ${
                  assignMode === 'GROUP_1'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                Group 1: Full Shortlisted ({group1Employees.length})
              </button>
              <button
                type="button"
                onClick={() => setAssignMode('GROUP_2')}
                className={`p-2.5 rounded-xl border text-left font-semibold transition ${
                  assignMode === 'GROUP_2'
                    ? 'bg-purple-600 text-white border-purple-600'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                Group 2: Full VVIT &amp; BMSIT ({group2Employees.length})
              </button>
              <button
                type="button"
                onClick={() => setAssignMode('SELECTED')}
                className={`p-2.5 rounded-xl border text-left font-semibold transition ${
                  assignMode === 'SELECTED'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                Selected Students Only ({selectedEmpIds.length} chosen)
              </button>
            </div>

            {assignMode === 'SELECTED' && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedEmpIds(Array.from(new Set([...selectedEmpIds, ...group1Employees.map((e) => e.id)])))}
                    className="px-2.5 py-1 rounded-lg bg-blue-100 text-blue-800 hover:bg-blue-200 font-semibold text-[11px]"
                  >
                    + Select Full Group 1 ({group1Employees.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedEmpIds(Array.from(new Set([...selectedEmpIds, ...group2Employees.map((e) => e.id)])))}
                    className="px-2.5 py-1 rounded-lg bg-purple-100 text-purple-800 hover:bg-purple-200 font-semibold text-[11px]"
                  >
                    + Select Full Group 2 ({group2Employees.length})
                  </button>
                  {selectedEmpIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedEmpIds([])}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 font-semibold text-[11px]"
                    >
                      Clear Selection
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={empSearch}
                    onChange={(e) => setEmpSearch(e.target.value)}
                    placeholder="Search student by name, email, or USN..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-blue-200 bg-white text-slate-800"
                  />
                </div>
                <div className="max-h-36 overflow-y-auto bg-white border border-blue-200 rounded-xl divide-y divide-slate-100">
                  {filteredEmployees.map((emp) => (
                    <label
                      key={emp.id}
                      className="flex items-center justify-between px-3 py-2 hover:bg-slate-50 cursor-pointer"
                    >
                      <div className="flex items-center space-x-2">
                        <input
                          type="checkbox"
                          checked={selectedEmpIds.includes(emp.id)}
                          onChange={() => toggleEmployee(emp.id)}
                          className="rounded border-slate-300 text-blue-600"
                        />
                        <span className="font-semibold text-slate-800">{emp.fullName}</span>
                        <span className="text-slate-400 font-mono text-[11px]">{emp.employeeCode}</span>
                      </div>
                      <span className="text-[11px] text-slate-500">{emp.email}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Starter Code Editor */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold text-slate-700">Starter Code Templates (Optional)</label>
              <div className="flex space-x-1 bg-slate-100 p-0.5 rounded-lg">
                {(['JAVA', 'PYTHON', 'C', 'CPP', 'JAVASCRIPT'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setStarterTab(lang)}
                    className={`px-2.5 py-1 rounded-md font-mono font-bold transition ${
                      starterTab === lang ? 'bg-blue-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    {lang === 'CPP' ? 'C++' : lang}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              rows={4}
              value={starterCode[starterTab] || ''}
              onChange={(e) =>
                setStarterCode((prev) => ({ ...prev, [starterTab]: e.target.value }))
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-900 text-slate-100 font-mono"
            />
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">
              {error}
            </div>
          )}

          <div className="pt-2 flex items-center justify-end space-x-2 border-t border-slate-200">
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
              className="px-5 py-2 rounded-xl font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 transition flex items-center space-x-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{submitting ? 'Saving & Assigning...' : 'Save & Assign Coding Question'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
