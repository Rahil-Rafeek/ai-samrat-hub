import React, { useState, useEffect, useRef, useCallback } from 'react';
import { apiRequest } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { proctoringMedia } from '../../services/proctoring';
import { CompanyLogo } from '../common/CompanyLogo';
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
  ListChecks,
  History,
  Moon,
  Sun,
  Lock,
  Sparkles,
  ShieldAlert,
  Maximize2,
  AlertTriangle,
  LogOut,
  BookOpen,
  Award,
  Video,
  Wifi,
  ArrowLeft,
  ArrowRight,
  UserCheck,
  FileCheck,
  ShieldCheck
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

type Lang = 'PYTHON' | 'JAVA' | 'C' | 'CPP';

const EXAM_DURATION_SECONDS = 60 * 60; // 1 Hour (3600s)
const MAX_WARNINGS = 3;

interface CodeAssessmentViewProps {
  onBackToDashboard?: () => void;
}

export const CodeAssessmentView: React.FC<CodeAssessmentViewProps> = ({ onBackToDashboard }) => {
  const { user, logout } = useAuth();
  const isCandidate = user?.role === 'EMPLOYEE';

  const [problems, setProblems] = useState<CodingProblem[]>([]);
  const [currentProblem, setCurrentProblem] = useState<CodingProblem | null>(null);
  const [language, setLanguage] = useState<Lang>('PYTHON');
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

  // Exam timer & proctoring state
  const [examStarted, setExamStarted] = useState<boolean>(!isCandidate);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(EXAM_DURATION_SECONDS);
  const [warnings, setWarnings] = useState<number>(0);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [startingExam, setStartingExam] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(!!document.fullscreenElement);
  const [terminatingMsg, setTerminatingMsg] = useState<string | null>(null);
  const [pledgeChecked, setPledgeChecked] = useState<boolean>(false);
  const [webcamTested, setWebcamTested] = useState<boolean | null>(null);
  const [fullscreenTested, setFullscreenTested] = useState<boolean | null>(null);
  const [networkPing, setNetworkPing] = useState<number | null>(null);

  const [headPositionStatus, setHeadPositionStatus] = useState<string>('Center • Focused');

  const lineNumRef = useRef<HTMLDivElement>(null);
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const offscreenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const trackingStateRef = useRef<'FOCUSED' | 'LOOKING_AWAY' | 'ABSENT'>('FOCUSED');
  const absenceStreakRef = useRef<number>(0);
  const lookingAwayStreakRef = useRef<number>(0);
  const faceTrackerRef = useRef<number | null>(null);
  const prevLumaRef = useRef<Uint8Array | null>(null);
  const lastViolationAtRef = useRef<number>(0);
  const finalizedRef = useRef<boolean>(false);
  const remainingSecondsRef = useRef<number>(EXAM_DURATION_SECONDS);
  const warningsRef = useRef<number>(0);
  const draftsRef = useRef<Record<string, string>>({});
  const codingAttemptUuidRef = useRef<string | null>(null);

  useEffect(() => {
    remainingSecondsRef.current = remainingSeconds;
  }, [remainingSeconds]);

  useEffect(() => {
    warningsRef.current = warnings;
  }, [warnings]);

  useEffect(() => {
    draftsRef.current = drafts;
  }, [drafts]);

  const draftKey = (pid: string, lang: Lang) => `${pid}::${lang}`;

  const finalizeAndLogout = useCallback(
    async (reason: string) => {
      if (finalizedRef.current) return;
      finalizedRef.current = true;
      setTerminatingMsg(reason);

      if (isCandidate) {
        try {
          await apiRequest('/coding/finalize', {
            method: 'POST',
            body: JSON.stringify({
              attemptUuid: codingAttemptUuidRef.current,
              elapsedSeconds: Math.max(1, EXAM_DURATION_SECONDS - remainingSecondsRef.current),
              warningCount: warningsRef.current,
              terminationReason: reason,
              drafts: draftsRef.current,
            }),
          });
        } catch (err) {
          console.error('Failed to finalize coding submission:', err);
        }
      }

      try {
        proctoringMedia.stopAll();
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen().catch(() => { });
        }
      } catch {
        // ignore cleanup errors
      }

      setTimeout(() => {
        logout();
      }, 1500);
    },
    [isCandidate, logout]
  );

  // Ensure no screen share prompt ever runs & measure latency
  useEffect(() => {
    proctoringMedia.stopScreenShare();
    const t0 = performance.now();
    fetch('/api/auth/me')
      .then(() => setNetworkPing(Math.round(performance.now() - t0)))
      .catch(() => setNetworkPing(25));
  }, []);

  // Load problems & submissions
  useEffect(() => {
    apiRequest<CodingProblem[]>('/coding/problems')
      .then((data) => {
        setProblems(data);
        if (data.length > 0) {
          const first = data[0];
          setCurrentProblem(first);
          setCode(first.starterCode['PYTHON'] || first.starterCode['JAVA'] || '');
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
      .catch(() => { });
  }, []);

  // Attach webcam stream to <video> whenever exam is active
  useEffect(() => {
    if (!examStarted) return;
    const stream = proctoringMedia.getWebcamStream();
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
      setCameraActive(true);
    }
  }, [examStarted]);

  // 1-Hour Countdown Timer (starts when examStarted is true)
  useEffect(() => {
    if (!examStarted || finalizedRef.current) return;
    const timer = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          if (isCandidate) {
            finalizeAndLogout('Time expired (60 minutes). Your coding assessment has been auto-submitted.');
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [examStarted, isCandidate, finalizeAndLogout]);

  // Register malpractice warning (max 3 -> auto-logout)
  const registerViolation = useCallback(
    (reason: string) => {
      if (!isCandidate || !examStarted || finalizedRef.current) return;
      const now = Date.now();
      if (now - lastViolationAtRef.current < 4500) return;
      lastViolationAtRef.current = now;

      setWarnings((prev) => {
        const next = prev + 1;
        setWarningMessage(`Warning ${next}/${MAX_WARNINGS}: ${reason}`);
        if (next >= MAX_WARNINGS) {
          finalizeAndLogout(
            `Maximum proctoring warnings (${MAX_WARNINGS}/${MAX_WARNINGS}) reached (${reason}). Assessment terminated and logged out.`
          );
        }
        return next;
      });
    },
    [isCandidate, examStarted, finalizeAndLogout]
  );

  // Real-time Face Tracking & Bounding Box Overlay (matches MCQ ExamRoom proctoring)
  useEffect(() => {
    if (!isCandidate || !examStarted) return;

    const detectorInterval = window.setInterval(() => {
      try {
        const video = videoRef.current;
        if (!video || video.readyState < 2 || video.videoWidth === 0) return;

        if (!offscreenCanvasRef.current) {
          offscreenCanvasRef.current = document.createElement('canvas');
          offscreenCanvasRef.current.width = 160;
          offscreenCanvasRef.current.height = 120;
        }
        const off = offscreenCanvasRef.current;
        const octx = off.getContext('2d', { willReadFrequently: true });
        if (!octx) return;

        octx.drawImage(video, 0, 0, 160, 120);
        const data = octx.getImageData(0, 0, 160, 120).data;

        let inBoxSkinCount = 0;
        let inBoxTotalPixels = 0;
        let outBoxSkinCount = 0;
        let leftOuterSkinCount = 0;
        let leftOuterTotal = 0;
        let rightOuterSkinCount = 0;
        let rightOuterTotal = 0;
        let sumX = 0;
        let sumY = 0;
        let phoneGlarePixels = 0;
        let lowerZonePixels = 0;
        let motionPixels = 0;

        const currLuma = new Uint8Array(160 * 120);
        const prevLuma = prevLumaRef.current;

        // Green box corresponds to x in [32..128], y in [17..103]
        // Green box corresponds to x in [34..126], y in [18..100]
        for (let y = 8; y < 114; y++) {
          for (let x = 8; x < 152; x++) {
            for (let x = 4; x < 156; x++) {
              const pIdx = y * 160 + x;
              const idx = pIdx * 4;
              const r = data[idx];
              const g = data[idx + 1];
              const b = data[idx + 2];
              const luma = (r * 3 + g * 6 + b) / 10;
              currLuma[pIdx] = luma;
              if (prevLuma && Math.abs(luma - prevLuma[pIdx]) > 28) {
                motionPixels++;
              }

              const isSkin =
                r > 45 && g > 30 && b > 15 &&
                r > g && r > b &&
                (r - g) >= 8 && (r - b) >= 8 &&
                Math.max(r, g, b) - Math.min(r, g, b) >= 12;
              const inGreenBox = x >= 34 && x <= 126 && y >= 18 && y <= 100;
              if (inGreenBox) {
                inBoxTotalPixels++;
                if (isSkin) {
                  inBoxSkinCount++;
                  sumX += x;
                  sumY += y;
                }
              } else if (isSkin) {
                outBoxSkinCount++;
              } else if (x < 30 && y >= 14 && y <= 104) {
                leftOuterTotal++;
                if (isSkin) leftOuterSkinCount++;
              } else if (x > 130 && y >= 14 && y <= 104) {
                rightOuterTotal++;
                if (isSkin) rightOuterSkinCount++;
              }

              // Detect bright phone screen glare in lower hand/desk region (y >= 68)
              if (y >= 68 && x >= 24 && x <= 136) {
                // Detect bright phone screen glare in lower hand/desk region (y >= 62)
                if (y >= 62 && x >= 22 && x <= 138) {
                  lowerZonePixels++;
                  if ((b > 205 && r > 180 && g > 180 && b - r >= 12) || (r > 240 && g > 240 && b > 240)) {
                    if ((b > 195 && r > 170 && g > 170 && b - r >= 10) || (r > 235 && g > 235 && b > 235)) {
                      phoneGlarePixels++;
                    }
                  }
                }
              }
              prevLumaRef.current = currLuma;

              const inBoxRatio = inBoxTotalPixels > 0 ? inBoxSkinCount / inBoxTotalPixels : 0;
              const leftOuterRatio = leftOuterTotal > 0 ? leftOuterSkinCount / leftOuterTotal : 0;
              const rightOuterRatio = rightOuterTotal > 0 ? rightOuterSkinCount / rightOuterTotal : 0;
              const phoneGlareRatio = lowerZonePixels > 0 ? phoneGlarePixels / lowerZonePixels : 0;
              const motionRatio = motionPixels / (144 * 106);
              const motionRatio = motionPixels / (152 * 106);

              if (inBoxRatio < 0.08 || outBoxSkinCount > inBoxSkinCount * 0.95) {
                // Optional Chrome FaceDetector check for multiple faces
                if (typeof (window as any).FaceDetector === 'function') {
                  try {
                    const fd = new (window as any).FaceDetector({ fastMode: true, maxDetectedFaces: 5 });
                    fd.detect(off)
                      .then((faces: any[]) => {
                        if (Array.isArray(faces) && faces.length > 1) {
                          trackingStateRef.current = 'LOOKING_AWAY';
                          setHeadPositionStatus('Multiple Persons Detected!');
                          registerViolation('Multiple persons detected in camera frame. Only the candidate is permitted.');
                        }
                      })
                      .catch(() => { });
                  } catch {
                    // ignore if FaceDetector unsupported
                  }
                }

                if (leftOuterRatio > 0.11 || rightOuterRatio > 0.11) {
                  lookingAwayStreakRef.current += 1;
                  if (lookingAwayStreakRef.current >= 2) {
                    trackingStateRef.current = 'LOOKING_AWAY';
                    setHeadPositionStatus('Other Person Detected!');
                    lookingAwayStreakRef.current = 0;
                    registerViolation('Another person detected in camera frame. Only the exam candidate may be present.');
                  }
                } else if (inBoxRatio < 0.08) {
                  absenceStreakRef.current += 1;
                  lookingAwayStreakRef.current = 0;
                  if (absenceStreakRef.current >= 2) {
                    trackingStateRef.current = 'ABSENT';
                    setHeadPositionStatus('Outside Green Box / Absent');
                    absenceStreakRef.current = 0;
                    registerViolation('Candidate moved out of the green box or left camera frame');
                  }
                } else if (phoneGlareRatio > 0.14) {
                } else if (phoneGlareRatio > 0.08) {
                  lookingAwayStreakRef.current += 1;
                  if (lookingAwayStreakRef.current >= 2) {
                    trackingStateRef.current = 'LOOKING_AWAY';
                    setHeadPositionStatus('Mobile / Device Glare Detected');
                    setHeadPositionStatus('Mobile / Gadget Detected');
                    lookingAwayStreakRef.current = 0;
                    registerViolation('Prohibited mobile device / bright screen detected in frame');
                    registerViolation('Prohibited mobile phone or electronic gadget detected in frame');
                  }
                } else if (motionRatio > 0.28) {
                  lookingAwayStreakRef.current += 1;
                  if (lookingAwayStreakRef.current >= 2) {
                    trackingStateRef.current = 'LOOKING_AWAY';
                    setHeadPositionStatus('Excessive Movement Detected');
                    lookingAwayStreakRef.current = 0;
                    registerViolation('Excessive movement detected: Please stay steady inside the green box');
                  }
                } else {
                  absenceStreakRef.current = 0;
                  const normX = (sumX / inBoxSkinCount) / 160;
                  const normY = (sumY / inBoxSkinCount) / 120;
                  if (normX < 0.34 || normX > 0.66 || normY < 0.25 || normY > 0.68) {
                    if (normX < 0.34 || normX > 0.66 || normY < 0.25 || normY > 0.65) {
                      lookingAwayStreakRef.current += 1;
                      if (lookingAwayStreakRef.current >= 2) {
                        trackingStateRef.current = 'LOOKING_AWAY';
                        setHeadPositionStatus('Moving Out of Box • Warning');
                        lookingAwayStreakRef.current = 0;
                        registerViolation('Head movement / looking down detected outside center green box');
                        registerViolation('Head movement / looking down at gadget detected outside center green box');
                      }
                    } else {
                      lookingAwayStreakRef.current = 0;
                      trackingStateRef.current = 'FOCUSED';
                      setHeadPositionStatus('Center • Focused');
                    }
                  }
                } catch {
                  // ignore transient frame read errors
                }
              }, 750);

    const drawFaceBox = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          const state = trackingStateRef.current;
          let strokeColor = '#10B981';
          let pillBg = 'rgba(16, 185, 129, 0.9)';
          let labelText = 'FACE VERIFIED: FOCUSED';

          if (state === 'LOOKING_AWAY') {
            strokeColor = '#F59E0B';
            pillBg = 'rgba(245, 158, 11, 0.95)';
            labelText = 'LOOKING AWAY DETECTED';
          } else if (state === 'ABSENT') {
            strokeColor = '#EF4444';
            pillBg = 'rgba(239, 68, 68, 0.95)';
            labelText = 'NO FACE DETECTED';
          }

          const boxX = w * 0.20;
          const boxY = h * 0.14;
          const boxW = w * 0.60;
          const boxH = h * 0.72;

          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = 2.5;
          ctx.setLineDash(state === 'FOCUSED' ? [6, 3] : [3, 2]);
          ctx.strokeRect(boxX, boxY, boxW, boxH);
          ctx.setLineDash([]);

          const cornerLen = 16;
          ctx.lineWidth = 3.5;
          // Top-Left
          ctx.beginPath();
          ctx.moveTo(boxX, boxY + cornerLen);
          ctx.lineTo(boxX, boxY);
          ctx.lineTo(boxX + cornerLen, boxY);
          ctx.stroke();
          // Top-Right
          ctx.beginPath();
          ctx.moveTo(boxX + boxW - cornerLen, boxY);
          ctx.lineTo(boxX + boxW, boxY);
          ctx.lineTo(boxX + boxW, boxY + cornerLen);
          ctx.stroke();
          // Bottom-Left
          ctx.beginPath();
          ctx.moveTo(boxX, boxY + boxH - cornerLen);
          ctx.lineTo(boxX, boxY + boxH);
          ctx.lineTo(boxX + cornerLen, boxY + boxH);
          ctx.stroke();
          // Bottom-Right
          ctx.beginPath();
          ctx.moveTo(boxX + boxW - cornerLen, boxY + boxH);
          ctx.lineTo(boxX + boxW, boxY + boxH);
          ctx.lineTo(boxX + boxW, boxY + boxH - cornerLen);
          ctx.stroke();

          ctx.fillStyle = pillBg;
          ctx.fillRect(boxX, Math.max(2, boxY - 22), 155, 19);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 9px monospace';
          ctx.fillText(labelText, boxX + 6, Math.max(15, boxY - 8));
        }
      }
      faceTrackerRef.current = requestAnimationFrame(drawFaceBox);
    };

    drawFaceBox();

    // Periodic Live Camera Snapshot Upload for Admin Live Proctoring Wall
    // Low-latency Live Camera Snapshot Upload (2 FPS, reusable canvas, in-flight guard)
    const snapCanvas = document.createElement('canvas');
    snapCanvas.width = 240;
    snapCanvas.height = 180;
    const sctx = snapCanvas.getContext('2d');
    let snapInFlight = false;

    const snapshotInterval = window.setInterval(() => {
      if (snapInFlight) return;
      try {
        const video = videoRef.current;
        if (!video || video.readyState < 2 || video.videoWidth === 0 || !codingAttemptUuidRef.current) return;
        const snapCanvas = document.createElement('canvas');
        snapCanvas.width = 320;
        snapCanvas.height = 240;
        const sctx = snapCanvas.getContext('2d');
        if (!sctx) return;
        sctx.translate(320, 0);
        sctx.scale(-1, 1);
        sctx.drawImage(video, 0, 0, 320, 240);
        const imageBase64 = snapCanvas.toDataURL('image/jpeg', 0.45);
        if (!video || video.readyState < 2 || video.videoWidth === 0 || !codingAttemptUuidRef.current || !sctx) return;
        snapInFlight = true;
        sctx.save();
        sctx.setTransform(-1, 0, 0, 1, 240, 0);
        sctx.drawImage(video, 0, 0, 240, 180);
        sctx.restore();
        const imageBase64 = snapCanvas.toDataURL('image/jpeg', 0.40);
        apiRequest('/proctoring/snapshot', {
          method: 'POST',
          body: JSON.stringify({
            attemptUuid: codingAttemptUuidRef.current,
            employeeCode: user?.employeeCode || user?.username,
            employeeName: user?.fullName || user?.username,
            examTitle: 'Programming & Coding Assessment',
            imageBase64,
            headPosition:
              trackingStateRef.current === 'ABSENT'
                ? 'Outside Green Box / Absent'
                : trackingStateRef.current === 'LOOKING_AWAY'
                  ? 'Moving Out of Box • Warning'
                    ? 'Warning • Movement / Person / Gadget'
                    : 'Center • Focused',
            trackingState: trackingStateRef.current,
            warnings: warningsRef.current,
          }),
        }).catch(() => { });
      })
      .catch(() => { })
      .finally(() => {
        snapInFlight = false;
      });
  } catch {
    // ignore snapshot errors
    snapInFlight = false;
  }
}, 2500);
    }, 500);

// Poll Admin Exam Start/End state every 8s so ending exam stops active candidates
const examStatusInterval = window.setInterval(() => {
  apiRequest<{ active: boolean }>('/coding/status')
    .then((res) => {
      if (res && res.active === false) {
        finalizeAndLogout('Coding assessment has been ended by the Administrator.');
      }
    })
    .catch(() => { });
}, 8000);

return () => {
  clearInterval(detectorInterval);
  clearInterval(snapshotInterval);
  clearInterval(examStatusInterval);
  if (faceTrackerRef.current) cancelAnimationFrame(faceTrackerRef.current);
};
  }, [isCandidate, examStarted, registerViolation, user]);
  }, [isCandidate, examStarted, registerViolation, finalizeAndLogout, user]);

// Strict Anti-Malpractice Listeners (Tab switch, Blur, Fullscreen Exit, PrintScreen, DevTools, Copy/Paste)
useEffect(() => {
  if (!isCandidate || !examStarted) return;

  const handleVisibility = () => {
    if (document.hidden) {
      registerViolation('Tab switching / window minimized detected');
    }
  };

  const handleBlur = () => {
    registerViolation('Focus left the assessment window');
  };

  const handleFullscreenChange = () => {
    const fs = !!document.fullscreenElement;
    setIsFullscreen(fs);
    if (!fs) {
      registerViolation('Exited mandatory fullscreen mode');
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    const key = e.key.toLowerCase();
    const ctrlOrMeta = e.ctrlKey || e.metaKey;

    // Block PrintScreen & Screenshot shortcuts
    if (e.key === 'PrintScreen' || (e.metaKey && e.shiftKey && ['s', '3', '4', '5'].includes(key))) {
      e.preventDefault();
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText('').catch(() => { });
      }
      registerViolation('Screenshot attempt blocked');
      return;
    }

    // Block DevTools / View Source / Save / Print
    if (
      e.key === 'F12' ||
      (ctrlOrMeta && e.shiftKey && ['i', 'j', 'c'].includes(key)) ||
      (ctrlOrMeta && ['u', 's', 'p'].includes(key))
    ) {
      e.preventDefault();
      registerViolation('Restricted developer/browser shortcut blocked');
      return;
    }

    // Block Copy / Cut / Paste
    if (ctrlOrMeta && ['c', 'v', 'x'].includes(key)) {
      e.preventDefault();
      setWarningMessage('Copy, Cut, and Paste are disabled during the coding assessment.');
    }
  };

  const handleBlockClipboard = (e: ClipboardEvent) => {
    e.preventDefault();
    setWarningMessage('Clipboard operations (Copy/Cut/Paste) are disabled.');
  };

  const handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  document.addEventListener('visibilitychange', handleVisibility);
  window.addEventListener('blur', handleBlur);
  document.addEventListener('fullscreenchange', handleFullscreenChange);
  window.addEventListener('keydown', handleKeyDown, true);
  document.addEventListener('copy', handleBlockClipboard, true);
  document.addEventListener('cut', handleBlockClipboard, true);
  document.addEventListener('paste', handleBlockClipboard, true);
  document.addEventListener('contextmenu', handleContextMenu, true);

  return () => {
    document.removeEventListener('visibilitychange', handleVisibility);
    window.removeEventListener('blur', handleBlur);
    document.removeEventListener('fullscreenchange', handleFullscreenChange);
    window.removeEventListener('keydown', handleKeyDown, true);
    document.removeEventListener('copy', handleBlockClipboard, true);
    document.removeEventListener('cut', handleBlockClipboard, true);
    document.removeEventListener('paste', handleBlockClipboard, true);
    document.removeEventListener('contextmenu', handleContextMenu, true);
  };
}, [isCandidate, examStarted, registerViolation]);

// Cleanup webcam on unmount
useEffect(() => {
  return () => {
    if (isCandidate) {
      proctoringMedia.stopAll();
    }
  };
}, [isCandidate]);

const handleTestWebcam = async () => {
  try {
    setCameraError(null);
    const stream = await proctoringMedia.requestWebcam();
    setWebcamTested(true);
    setCameraActive(true);
    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = stream;
    }
  } catch (err: any) {
    setWebcamTested(false);
    setCameraError(err?.message || 'Webcam permission denied. Please allow camera access in browser settings.');
  }
};

const handleToggleFullscreen = async () => {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
      setFullscreenTested(true);
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen();
      setFullscreenTested(false);
      setIsFullscreen(false);
    }
  } catch {
    setFullscreenTested(false);
  }
};

const handleStartProctoredExam = async () => {
  if (!pledgeChecked) {
    setCameraError('Please confirm and check the Candidate Integrity Pledge before beginning.');
    return;
  }
  setStartingExam(true);
  setCameraError(null);
  try {
    proctoringMedia.stopScreenShare();
    if (!proctoringMedia.getWebcamStream()) {
      await proctoringMedia.requestWebcam();
    }
    setCameraActive(true);
    setWebcamTested(true);

    const startRes: any = await apiRequest('/coding/start', { method: 'POST' });
    if (startRes?.attemptUuid) {
      codingAttemptUuidRef.current = startRes.attemptUuid;
    }

    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      await document.documentElement.requestFullscreen().catch(() => { });
    }
    setIsFullscreen(!!document.fullscreenElement);
    setExamStarted(true);
  } catch (err: any) {
    setCameraError(
      err?.message || 'Camera permission is required to start the proctored coding assessment.'
    );
  } finally {
    setStartingExam(false);
  }
};

const handleReenterFullscreen = async () => {
  if (document.documentElement.requestFullscreen) {
    await document.documentElement.requestFullscreen().catch(() => { });
    setIsFullscreen(!!document.fullscreenElement);
  }
};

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
  if (currentProblem) {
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

const difficultyBadgeClass = (diff: string) => {
  if (diff === 'BEGINNER') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (diff === 'ADVANCED') return 'bg-rose-50 text-rose-700 border-rose-200';
  return 'bg-amber-50 text-amber-700 border-amber-200';
};

const solutionFileName = () => {
  if (language === 'PYTHON') return 'solution.py';
  if (language === 'JAVA') return 'Solution.java';
  if (language === 'C') return 'solution.c';
  return 'solution.cpp';
};

// Pre-Exam Gate for Candidates (EMPLOYEE) — matches MCQ Examination Pre-Flight UI
if (isCandidate && !examStarted) {
  return (
    <div className="fixed inset-0 z-50 bg-[#F8FAFC] text-slate-900 flex flex-col overflow-y-auto">
      {/* Top Bar */}
      <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between sticky top-0 z-10 shrink-0">
        <div className="flex items-center space-x-4">
          <CompanyLogo size="sm" showSubtitle={false} />
          <div className="border-l border-slate-200 pl-4">
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
              Examination Pre-Flight
            </span>
            <h1 className="text-sm font-bold text-slate-900 mt-0.5">
              Programming &amp; Coding Assessment
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            proctoringMedia.stopAll();
            if (onBackToDashboard) onBackToDashboard();
          }}
          className="text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center space-x-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Return to Dashboard</span>
        </button>
      </header>

      <div className="flex-1 max-w-5xl w-full mx-auto p-6 md:p-8 space-y-6">
        {/* Quick Specs Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1">
            <div className="flex items-center space-x-1.5 text-xs text-slate-500 font-medium">
              <Clock className="w-3.5 h-3.5 text-blue-600" />
              <span>Duration</span>
            </div>
            <div className="text-lg font-extrabold text-slate-900">60 Minutes</div>
            <div className="text-[10px] text-slate-400">Server-Authoritative Clock</div>
          </div>

          <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1">
            <div className="flex items-center space-x-1.5 text-xs text-slate-500 font-medium">
              <BookOpen className="w-3.5 h-3.5 text-blue-600" />
              <span>Questions</span>
            </div>
            <div className="text-lg font-extrabold text-slate-900">{problems.length} Problems</div>
            <div className="text-[10px] text-slate-400">Python, Java, C, C++</div>
          </div>

          <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1">
            <div className="flex items-center space-x-1.5 text-xs text-slate-500 font-medium">
              <Award className="w-3.5 h-3.5 text-emerald-600" />
              <span>Evaluation</span>
            </div>
            <div className="text-lg font-extrabold text-emerald-700">Auto-Judged</div>
            <div className="text-[10px] text-slate-400">Sample &amp; Hidden Test Cases</div>
          </div>

          <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-1">
            <div className="flex items-center space-x-1.5 text-xs text-slate-500 font-medium">
              <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
              <span>Proctoring Rule</span>
            </div>
            <div className="text-lg font-extrabold text-rose-600">3-Warning Limit</div>
            <div className="text-[10px] text-slate-400">3rd Violation Terminates Exam</div>
          </div>
        </div>

        {/* Code of Conduct & Rules */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-2xs">
          <h2 className="text-sm font-bold text-slate-900 flex items-center space-x-2 uppercase tracking-wider">
            <FileCheck className="w-4 h-4 text-blue-600" />
            <span>Examination Code of Conduct &amp; Surveillance Rules</span>
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-600 leading-relaxed">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
              <div className="font-bold text-slate-800 flex items-center space-x-1.5">
                <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-[10px]">
                  1
                </span>
                <span>Mandatory Fullscreen &amp; Single Display</span>
              </div>
              <p>
                You must remain in fullscreen mode throughout the coding test. Tab switching, window minimization,
                or leaving the exam window will generate an immediate integrity warning.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
              <div className="font-bold text-slate-800 flex items-center space-x-1.5">
                <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-[10px]">
                  2
                </span>
                <span>Real-Time Camera Proctoring</span>
              </div>
              <p>
                Your webcam remains active during the entire 1-hour coding round. Ensure your face stays visible in
                the live candidate camera preview.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
              <div className="font-bold text-slate-800 flex items-center space-x-1.5">
                <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-[10px]">
                  3
                </span>
                <span>Automatic 3-Warning Termination</span>
              </div>
              <p>
                Warnings 1 and 2 notify you immediately. On the 3rd malpractice violation, the session terminates
                automatically and logs you out of the assessment portal.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
              <div className="font-bold text-slate-800 flex items-center space-x-1.5">
                <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-[10px]">
                  4
                </span>
                <span>Copy, Paste &amp; Screenshots Disabled</span>
              </div>
              <p>
                Copy, cut, paste, right-click, DevTools shortcuts, and PrintScreen are disabled. All submissions are
                evaluated in the live sandbox and recorded automatically.
              </p>
            </div>
          </div>
        </div>

        {/* Hardware & Environmental Diagnostics */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center space-x-2 uppercase tracking-wider">
              <UserCheck className="w-4 h-4 text-emerald-600" />
              <span>Hardware &amp; Environmental Readiness</span>
            </h2>
            <span className="text-[11px] text-slate-400">All checks must be verified</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Webcam Check */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 flex items-center space-x-1.5">
                  <Video className="w-4 h-4 text-blue-600" />
                  <span>Webcam Feed</span>
                </span>
                {webcamTested === true && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                {webcamTested === false && <AlertTriangle className="w-4 h-4 text-rose-600" />}
              </div>
              {webcamTested && (
                <video
                  ref={previewVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-full h-24 rounded-lg object-cover bg-slate-900 border border-slate-200"
                />
              )}
              <button
                type="button"
                onClick={handleTestWebcam}
                className={`w-full py-2 px-3 rounded-lg text-xs font-semibold border transition ${webcamTested
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
              >
                {webcamTested ? 'Webcam Ready' : 'Check Camera'}
              </button>
            </div>

            {/* Fullscreen Check */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 flex items-center space-x-1.5">
                  <Maximize2 className="w-4 h-4 text-blue-600" />
                  <span>Fullscreen</span>
                </span>
                {fullscreenTested && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
              </div>
              <button
                type="button"
                onClick={handleToggleFullscreen}
                className={`w-full py-2 px-3 rounded-lg text-xs font-semibold border transition ${fullscreenTested
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
              >
                {fullscreenTested ? 'Fullscreen Active' : 'Toggle Fullscreen'}
              </button>
            </div>

            {/* Network Check */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 flex items-center space-x-1.5">
                  <Wifi className="w-4 h-4 text-emerald-600" />
                  <span>Latency</span>
                </span>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-center py-1.5 px-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-mono font-bold">
                {networkPing !== null ? `${networkPing} ms (Optimal)` : 'Testing...'}
              </div>
            </div>
          </div>
        </div>

        {/* Integrity Pledge & Action */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5 shadow-2xs">
          <label className="flex items-start space-x-3 cursor-pointer">
            <input
              type="checkbox"
              checked={pledgeChecked}
              onChange={(e) => setPledgeChecked(e.target.checked)}
              className="mt-1 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              I, <strong>{user?.fullName}</strong> ({user?.employeeCode}), solemnly declare that I will take this
              technical coding assessment independently and with complete academic integrity. I agree to continuous
              camera monitoring and the AI SAMRAT 3-warning proctoring policy.
            </span>
          </label>

          {cameraError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{cameraError}</span>
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => {
                proctoringMedia.stopAll();
                if (onBackToDashboard) onBackToDashboard();
              }}
              className="px-5 py-2.5 rounded-xl text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition"
            >
              Cancel &amp; Exit
            </button>

            <button
              type="button"
              disabled={startingExam || !pledgeChecked}
              onClick={handleStartProctoredExam}
              className="px-7 py-3 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 disabled:cursor-not-allowed shadow-sm flex items-center space-x-2 transition"
            >
              <span>
                {startingExam
                  ? 'Starting Proctored Coding IDE...'
                  : `Begin Coding Assessment (${problems.length} Questions)`}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

return (
  <div
    className={`flex flex-col ${isCandidate ? 'fixed inset-0 z-50 rounded-none' : 'h-[calc(100vh-5rem)] rounded-2xl border border-slate-200'
      } bg-white text-slate-800 overflow-hidden shadow-sm ${isCandidate ? 'select-none' : ''}`}
    onContextMenu={isCandidate ? (e) => e.preventDefault() : undefined}
  >
    {/* Termination Overlay */}
    {terminatingMsg && (
      <div className="fixed inset-0 z-[100] bg-slate-950/90 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl p-6 text-center space-y-3 shadow-2xl">
          <AlertTriangle className="w-10 h-10 text-rose-600 mx-auto" />
          <h3 className="text-lg font-extrabold text-slate-900">Assessment Ended</h3>
          <p className="text-xs text-slate-600">{terminatingMsg}</p>
          <p className="text-[11px] text-slate-400 font-mono">Logging out safely...</p>
        </div>
      </div>
    )}

    {/* Top IDE Bar */}
    <div className="h-14 bg-slate-900 text-white px-4 flex items-center justify-between gap-2 shrink-0">
      <div className="flex items-center space-x-2.5 min-w-0">
        <div className="w-8 h-8 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/40 flex items-center justify-center shrink-0">
          <Code className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-bold flex items-center space-x-2">
            <span className="truncate">AI SAMRAT Coding Arena</span>
            <span className="hidden xl:inline-flex text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 font-mono">
              Solved {solvedCount}/{problems.length}
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center space-x-2 shrink-0">
        {/* Proctoring Warnings Badge (matches MCQ Live Proctored Pill) */}
        {isCandidate && (
          <div
            className={`flex items-center space-x-1.5 px-3 py-1 rounded-full border text-xs font-bold ${warnings === 0
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-rose-500/20 border-rose-500/50 text-rose-300'
              }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${warnings === 0 ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400 animate-ping'
                }`}
            />
            <span>
              LIVE PROCTORED ({warnings}/{MAX_WARNINGS} WARNINGS)
            </span>
          </div>
        )}

        {/* Re-enter Fullscreen button if exited */}
        {isCandidate && !isFullscreen && (
          <button
            type="button"
            onClick={handleReenterFullscreen}
            className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center space-x-1"
          >
            <Maximize2 className="w-3 h-3" />
            <span>Fullscreen</span>
          </button>
        )}

        {/* 1-Hour Countdown Timer */}
        <div
          className={`flex items-center space-x-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono font-bold ${remainingSeconds <= 300
              ? 'bg-rose-500/20 border-rose-500/50 text-rose-300 animate-pulse'
              : 'bg-slate-800 border-slate-700 text-slate-200'
            }`}
        >
          <Clock className="w-3.5 h-3.5 text-blue-400" />
          <span>{formatTime(remainingSeconds)}</span>
        </div>

        {/* Problem Switcher */}
        <select
          value={currentProblem?.id || ''}
          onChange={(e) => {
            const p = problems.find((item) => item.id === e.target.value);
            if (p) handleSelectProblem(p);
          }}
          aria-label="Select coding problem"
          className="bg-slate-800 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-blue-500 font-medium max-w-[190px]"
        >
          {problems.map((p, idx) => (
            <option key={p.id} value={p.id}>
              {solvedIds[p.id] ? '✓ ' : ''}
              {idx + 1}. {p.title} ({p.difficulty})
            </option>
          ))}
        </select>

        {/* Language Switcher (Python, Java, C, C++) */}
        <div className="flex bg-slate-800 border border-slate-700 rounded-xl p-0.5 text-xs">
          {(['PYTHON', 'JAVA', 'C', 'CPP'] as const).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => handleSelectLanguage(lang)}
              className={`px-2.5 py-1 rounded-lg font-mono font-semibold transition ${language === lang ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-400 hover:text-white'
                }`}
            >
              {lang === 'CPP' ? 'C++' : lang}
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
          className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-900 bg-slate-100 hover:bg-white disabled:opacity-50 transition"
        >
          <Play className={`w-3.5 h-3.5 text-emerald-600 ${running ? 'animate-spin' : ''}`} />
          <span>{running ? 'Running...' : 'Run'}</span>
        </button>

        {/* Submit Current Problem */}
        <button
          type="button"
          onClick={() => execute('SUBMIT')}
          disabled={running || submitting}
          className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 transition shadow-sm"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{submitting ? 'Judging...' : 'Submit'}</span>
        </button>

        {/* Finish Assessment & Auto-Logout (for Candidates) */}
        {isCandidate && (
          <button
            type="button"
            onClick={() => finalizeAndLogout('Coding assessment completed and submitted successfully.')}
            className="flex items-center space-x-1 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Finish</span>
          </button>
        )}
      </div>
    </div>

    {/* Warning Banner */}
    {warningMessage && (
      <div className="bg-rose-600 text-white px-4 py-1.5 text-xs font-semibold flex items-center justify-between shrink-0">
        <div className="flex items-center space-x-2">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{warningMessage}</span>
        </div>
        <button
          type="button"
          onClick={() => setWarningMessage(null)}
          className="text-white/80 hover:text-white text-[11px] font-bold"
        >
          Dismiss
        </button>
      </div>
    )}

    {/* Main Split Workspace */}
    <div className="flex-1 flex overflow-hidden min-h-0">
      {/* Left Pane: Problem Description / All Problems / Submissions */}
      <div
        className={`${isCandidate ? 'w-[34%]' : 'w-[42%]'
          } border-r border-slate-200 flex flex-col bg-[#FAFAF9] min-h-0 overflow-hidden shrink-0`}
      >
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
                className={`flex items-center space-x-1.5 h-full border-b-2 transition ${active ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex-1 p-6 overflow-y-auto space-y-5 select-none [scrollbar-width:thin] [scrollbar-color:#CBD5E1_transparent]">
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
                    className={`w-full text-left p-4 rounded-xl border transition flex items-center justify-between ${active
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
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${difficultyBadgeClass(
                        p.difficulty
                      )}`}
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
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${sub.verdict === 'ACCEPTED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                            }`}
                        >
                          {sub.verdict}
                        </span>
                        <span className="font-mono font-semibold text-slate-700">
                          {sub.language === 'CPP' ? 'C++' : sub.language}
                        </span>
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
                    className={`px-2.5 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase border ${difficultyBadgeClass(
                      currentProblem.difficulty
                    )}`}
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
      <div className={`flex-1 flex flex-col h-full overflow-hidden min-w-0 ${darkIde ? 'bg-[#0F172A]' : 'bg-white'}`}>
        {/* Editor Header (Copy button removed for proctoring integrity) */}
        <div
          className={`h-10 px-4 flex items-center justify-between text-xs border-b shrink-0 ${darkIde
              ? 'bg-[#1E293B] border-slate-700 text-slate-300'
              : 'bg-slate-50 border-slate-200 text-slate-600'
            }`}
        >
          <div className="flex items-center space-x-2">
            <FileCode className="w-3.5 h-3.5 text-blue-400" />
            <span className="font-mono font-semibold">{solutionFileName()}</span>
            <span className="text-[10px] opacity-60 hidden sm:inline">• Tab = 4 spaces • Ctrl+Enter = Run</span>
          </div>
          {isCandidate && (
            <span className="inline-flex items-center space-x-1 text-[10px] font-mono text-amber-400">
              <Lock className="w-3 h-3" />
              <span>Copy/Paste Disabled</span>
            </span>
          )}
        </div>

        {/* Code Editor */}
        <div className="flex-1 flex overflow-hidden font-mono text-xs min-h-0">
          <div
            ref={lineNumRef}
            className={`w-12 select-none text-right pr-3 py-4 leading-6 border-r overflow-hidden ${darkIde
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
            onCopy={isCandidate ? (e) => e.preventDefault() : undefined}
            onCut={isCandidate ? (e) => e.preventDefault() : undefined}
            onPaste={isCandidate ? (e) => e.preventDefault() : undefined}
            onScroll={(e) => {
              if (lineNumRef.current) {
                lineNumRef.current.scrollTop = e.currentTarget.scrollTop;
              }
            }}
            spellCheck={false}
            className={`flex-1 p-4 resize-none focus:outline-none font-mono leading-6 whitespace-pre overflow-y-auto ${darkIde
                ? 'bg-[#0F172A] text-slate-100 selection:bg-blue-500/30'
                : 'bg-white text-slate-900 selection:bg-blue-100'
              }`}
            style={{ tabSize: 4 }}
          />
        </div>

        {/* Bottom Console / Testcases Drawer */}
        <div
          className={`h-64 border-t flex flex-col shrink-0 ${darkIde ? 'bg-[#0B1120] border-slate-700 text-slate-200' : 'bg-white border-slate-200 text-slate-800'
            }`}
        >
          <div
            className={`h-10 px-4 border-b flex items-center justify-between shrink-0 ${darkIde ? 'bg-[#1E293B] border-slate-700' : 'bg-slate-50 border-slate-200'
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
                  className={`flex items-center space-x-1.5 border-b-2 transition h-full ${bottomTab === t.id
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
                      className={`text-[10px] px-1.5 py-0.2 rounded font-mono font-bold ${result.status === 'PASSED'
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
                      className={`px-3 py-1 rounded-lg font-semibold border transition ${selectedSampleIdx === idx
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
                    className={`p-3 rounded-xl border space-y-2 ${darkIde ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'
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
                  <span>Enter custom test input matching Input Format, then click Run:</span>
                  <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                </div>
                <textarea
                  value={customInput}
                  onChange={(e) => setCustomInput(e.target.value)}
                  placeholder={currentProblem?.inputFormat || 'Enter custom input...'}
                  className={`flex-1 p-3 rounded-xl border resize-none focus:outline-none focus:border-blue-500 ${darkIde
                      ? 'bg-slate-900 border-slate-700 text-slate-100'
                      : 'bg-slate-50 border-slate-200 text-slate-900'
                    }`}
                />
              </div>
            ) : bottomTab === 'results' ? (
              result ? (
                <div className="space-y-3">
                  <div
                    className={`p-3 rounded-xl border flex items-center justify-between ${result.status === 'PASSED'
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
                        className={`p-3 rounded-xl border space-y-1 ${tc.passed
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
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${tc.passed ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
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
                  Click <b>Run</b> for sample tests or <b>Submit</b> to evaluate all visible &amp; hidden test cases.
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

      {/* Proctoring Sidebar for Candidates (matches MCQ Live Candidate Feed + Palette) */}
      {isCandidate && (
        <aside className="w-72 border-l border-slate-200 bg-white p-4 flex flex-col justify-between overflow-y-auto shrink-0 space-y-4">
          <div className="space-y-4">
            {/* LIVE WEBCAM WITH GREEN FACE BOUNDING BOX */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center space-x-1">
                  <Video className="w-3.5 h-3.5 text-blue-600" />
                  <span>Live Candidate Feed</span>
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center space-x-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping mr-1" />
                  <span>{cameraActive ? 'TRACKING' : 'INIT'}</span>
                </span>
              </div>

              <div className="relative w-full aspect-4/3 rounded-xl overflow-hidden bg-slate-900 border-2 border-slate-200 shadow-inner flex items-center justify-center">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover transform -scale-x-100"
                />
                <canvas
                  ref={canvasRef}
                  width={320}
                  height={240}
                  className="absolute inset-0 w-full h-full pointer-events-none"
                />
                <div className="absolute bottom-1.5 left-2 px-2 py-0.5 rounded bg-black/60 backdrop-blur-xs text-[10px] font-mono text-white flex items-center space-x-1">
                  <ShieldCheck className="w-3 h-3 text-emerald-400" />
                  <span>{user?.employeeCode || user?.username}</span>
                </div>
              </div>

              <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-center justify-between">
                <span>
                  Head Position:{' '}
                  <b
                    className={
                      trackingStateRef.current === 'ABSENT'
                        ? 'text-rose-600'
                        : trackingStateRef.current === 'LOOKING_AWAY'
                          ? 'text-amber-600'
                          : 'text-emerald-700'
                    }
                  >
                    {headPositionStatus}
                  </b>
                </span>
                <span className="text-[10px] text-slate-400 font-mono">15 FPS</span>
              </div>
            </div>

            {/* PROBLEM PALETTE (like MCQ Question Palette) */}
            <div className="pt-3 border-t border-slate-200 space-y-2.5">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Problem Palette ({problems.length})
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[10px] text-slate-500">
                <div className="flex items-center space-x-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                  <span>Solved ({solvedCount})</span>
                </div>
                <div className="flex items-center space-x-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                  <span>Pending ({problems.length - solvedCount})</span>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-2 pt-1">
                {problems.map((p, idx) => {
                  const isCurrent = p.id === currentProblem?.id;
                  const isSolved = !!solvedIds[p.id];
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleSelectProblem(p)}
                      title={`${idx + 1}. ${p.title} (${p.difficulty})`}
                      className={`h-9 rounded-lg font-mono text-xs font-bold transition flex items-center justify-center border ${isCurrent
                          ? 'ring-2 ring-blue-500 border-blue-600 bg-blue-50 text-blue-700'
                          : isSolved
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => finalizeAndLogout('Coding assessment completed and submitted successfully.')}
            className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm flex items-center justify-center space-x-1.5 transition"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Submit Coding Exam</span>
          </button>
        </aside>
      )}
    </div>
  </div>
);
};
