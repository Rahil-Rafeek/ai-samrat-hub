import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ActiveExam, QuestionDisplay, SubmitExamResponse } from '../types';
import { apiRequest } from '../services/api';
import { proctoringMedia } from '../services/proctoring';
import {
  Clock,
  Flag,
  HelpCircle,
  ChevronLeft,
  ChevronRight,
  Send,
  RotateCcw,
  AlertTriangle,
  ShieldCheck,
  Camera,
  Maximize2,
  AlertOctagon
} from 'lucide-react';

interface ExamRoomProps {
  initialExamData: ActiveExam;
  onSubmitSuccess: (result: SubmitExamResponse) => void;
  onExit: () => void;
}

export const ExamRoom: React.FC<ExamRoomProps> = ({
  initialExamData,
  onSubmitSuccess,
  onExit,
}) => {
  const [exam] = useState<ActiveExam>(initialExamData);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [questions, setQuestions] = useState<QuestionDisplay[]>(initialExamData.questions);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(initialExamData.remainingSeconds);
  const [showSummaryModal, setShowSummaryModal] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Violations & 5-Warning Policy state
  const [warningModalOpen, setWarningModalOpen] = useState<boolean>(false);
  const [warningMessage, setWarningMessage] = useState<string>('');
  const [violationCount, setViolationCount] = useState<number>(initialExamData.currentTabSwitches || 0);
  const [isTerminated, setIsTerminated] = useState<boolean>(false);
  const [terminationCountdown, setTerminationCountdown] = useState<number>(3);
  const [proctorActionIsWarning, setProctorActionIsWarning] = useState<boolean>(true);
  const lastProctorActionIdRef = useRef<number>(0);

  // Live Webcam, AI Face Bounding Box & Proctoring States
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [headPositionStatus, setHeadPositionStatus] = useState<string>('Camera preview waiting');
  const [isExamFullscreen, setIsExamFullscreen] = useState<boolean>(!!document.fullscreenElement);

  // References for non-state tracking in high-frequency loops
  const lastViolationTimeRef = useRef<number>(0);
  const wasFullscreenRef = useRef<boolean>(!!document.fullscreenElement);
  const localStreamRef = useRef<MediaStream | null>(null);
  const detectorIntervalRef = useRef<number | null>(null);
  const terminationCountdownTimerRef = useRef<NodeJS.Timeout | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const heartbeatRef = useRef<NodeJS.Timeout | null>(null);
  const faceTrackerRef = useRef<number | null>(null);
  const pseudoSaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [pseudoSyncStatus, setPseudoSyncStatus] = useState<'idle' | 'saving' | 'saved'>('idle');

  const currentQ = questions[currentIndex];

  // Comprehensive Protocol Shutdown: Stops Camera, Screen Sharing, Fullscreen, and Listeners
  const terminateAllSecurityProtocols = useCallback(() => {
    console.log('[SECURITY PROTOCOLS] Terminating all active proctoring, camera, screen-sharing, and security listeners...');

    // 1. Release hardware webcam stream
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch { }
      });
      localStreamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    // 2. Stop all proctoring media (screen sharing and webcam)
    proctoringMedia.stopAll();

    // 3. Clear computer vision detection loop
    if (detectorIntervalRef.current) {
      clearInterval(detectorIntervalRef.current);
      detectorIntervalRef.current = null;
    }

    // 4. Cancel canvas animation frame
    if (faceTrackerRef.current) {
      cancelAnimationFrame(faceTrackerRef.current);
      faceTrackerRef.current = null;
    }

    // 5. Clear examination countdown timer
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    // 6. Clear heartbeat ping
    if (heartbeatRef.current) {
      clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
    }

    // 7. Clear termination countdown timer
    if (terminationCountdownTimerRef.current) {
      clearInterval(terminationCountdownTimerRef.current);
      terminationCountdownTimerRef.current = null;
    }

    // 8. Exit full-screen mode automatically
    try {
      if (typeof document !== 'undefined' && document.fullscreenElement) {
        document.exitFullscreen().catch(() => { });
      }
    } catch { }
  }, []);

  // Guarantee all security protocols stop upon component unmount
  useEffect(() => {
    return () => {
      terminateAllSecurityProtocols();
    };
  }, [terminateAllSecurityProtocols]);

  // Synthetic Web Audio Warning Beep
  const playWarningAudioBeep = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(550, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } catch {
      // Audio playback might be restricted by browser policy before first click
    }
  };

  // 1. Server-Authoritative Timer & Autosubmit
  useEffect(() => {
    timerRef.current = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current!);
          handleAutoSubmit('Time expired. Submitting examination automatically.');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  // 2. Heartbeat Ping every 15 seconds
  useEffect(() => {
    heartbeatRef.current = setInterval(async () => {
      try {
        const hb: any = await apiRequest(`/employee/examinations/${exam.attemptUuid}/heartbeat`, { method: 'POST' });
        if (hb.remainingSeconds !== undefined) {
          setRemainingSeconds(hb.remainingSeconds);
        }
        if (hb.status === 'SUBMITTED' || hb.status === 'TERMINATED_VIOLATION') {
          handleAutoSubmit('Examination session status changed by server.');
        }
      } catch (err) {
        console.error('Heartbeat ping failed:', err);
      }
    }, 15000);

    return () => {
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
    };
  }, [exam.attemptUuid]);

  // Centralized server-authoritative violation reporter with the five-warning policy
  const reportViolation = useCallback(
    async (
      type: 'TAB_SWITCH' | 'FULLSCREEN_EXIT',
      msg: string
    ) => {
      if (isTerminated) return;

      const now = Date.now();
      // A tab-hide and fullscreen-exit event can describe the same action.
      if (now - lastViolationTimeRef.current < 2500) return;
      lastViolationTimeRef.current = now;

      try {
        const res: any = await apiRequest(`/employee/examinations/${exam.attemptUuid}/violation`, {
          method: 'POST',
          body: JSON.stringify({
            attemptUuid: exam.attemptUuid,
            eventType: type,
            message: msg,
          }),
        });

        if (res.ignored) return;

        setWarningMessage(res.warningMessage || msg);
        setViolationCount(res.violationNumber);
        setWarningModalOpen(true);
        playWarningAudioBeep();

        if (res.isTerminated) {
          setIsTerminated(true);
          if (timerRef.current) clearInterval(timerRef.current);
          if (heartbeatRef.current) clearInterval(heartbeatRef.current);

          // 3-second auto-redirect countdown
          let count = 3;
          setTerminationCountdown(3);
          const cdTimer = setInterval(() => {
            count -= 1;
            setTerminationCountdown(count);
            if (count <= 0) {
              clearInterval(cdTimer);
              handleAutoSubmit(res.warningMessage || 'Examination terminated after the fifth warning.');
            }
          }, 1000);
          terminationCountdownTimerRef.current = cdTimer;
        }
      } catch (e) {
        console.error('Failed to report integrity violation:', e);
        setWarningMessage('Could not confirm whether the server recorded this integrity event. Stay in the exam and reconnect before continuing.');
        setWarningModalOpen(true);
      }
    },
    [exam.attemptUuid, isTerminated]
  );

  useEffect(() => {
    let active = true;
    const pollActions = async () => {
      try {
        const actions = await apiRequest<Array<{ id: number; message: string; warning: boolean; warningNumber: number; terminated?: boolean }>>(
          `/employee/examinations/${exam.attemptUuid}/proctor-actions?afterId=${lastProctorActionIdRef.current}`
        );
        if (!active || !actions.length) return;
        for (const action of actions) {
          lastProctorActionIdRef.current = Math.max(lastProctorActionIdRef.current, action.id);
          setWarningMessage(action.message);
          setProctorActionIsWarning(action.warning);
          if (action.warning) setViolationCount(action.warningNumber);
          setWarningModalOpen(true);
          if (action.terminated) {
            setIsTerminated(true);
            if (timerRef.current) clearInterval(timerRef.current);
            if (heartbeatRef.current) clearInterval(heartbeatRef.current);
            window.setTimeout(() => void handleAutoSubmit(action.message), 3000);
          }
        }
      } catch (error) {
        console.error('Could not retrieve proctor messages:', error);
      }
    };
    void pollActions();
    const timer = window.setInterval(() => void pollActions(), 3000);
    return () => { active = false; window.clearInterval(timer); };
  }, [exam.attemptUuid]);

  // Count explicit tab-hidden and fullscreen-exit browser events. Window blur alone is noisy.
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        reportViolation('TAB_SWITCH', 'Candidate switched browser tab or minimized window.');
      }
    };

    const handleFullscreenChange = () => {
      const isFs = !!document.fullscreenElement;
      setIsExamFullscreen(isFs);
      if (isFs) {
        wasFullscreenRef.current = true;
      } else if (wasFullscreenRef.current) {
        wasFullscreenRef.current = false;
        reportViolation('FULLSCREEN_EXIT', 'Candidate exited full-screen examination workspace.');
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('fullscreenchange', handleFullscreenChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, [reportViolation]);

  // Fullscreen toggle handler
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => { });
    } else {
      document.exitFullscreen().catch(() => { });
    }
  };

  // Camera preview for live proctor review
  useEffect(() => {
    let detectorInterval: number | null = null;

    const startCamera = async () => {
      // Ensure no browser screen-sharing bar (Stop sharing / Hide) is active during the exam
      proctoringMedia.stopScreenShare();
      try {
        let stream = proctoringMedia.getWebcamStream();
        if (!stream || stream.getVideoTracks().every((t) => t.readyState === 'ended')) {
          stream = await proctoringMedia.requestWebcam();
        }
        localStreamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => { });
        }
      } catch (err) {
        console.warn('Physical camera unavailable; using calibrated simulation mode:', err);
      }
    };

    startCamera();

    // Camera frames are provided to the proctor for review. Pixel heuristics are not used as evidence.
    detectorInterval = window.setInterval(() => {
      const video = videoRef.current;
      setHeadPositionStatus(video && video.readyState >= 2 && !video.paused ? 'Camera preview active' : 'Camera reconnecting');
    }, 1000);
    detectorIntervalRef.current = detectorInterval;

    // Draw a static preview frame; it does not represent face or gaze detection.
    const drawFaceBox = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      let strokeColor = '#10B981'; // Emerald Green
      let pillBg = 'rgba(16, 185, 129, 0.9)';
      let labelText = 'CAMERA PREVIEW ACTIVE';

      const boxX = w * 0.20;
      const boxY = h * 0.14;
      const boxW = w * 0.60;
      const boxH = h * 0.72;

      // Outer dashed frame
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 3]);
      ctx.strokeRect(boxX, boxY, boxW, boxH);
      ctx.setLineDash([]);

      // Corner target brackets
      const cornerLen = 16;
      ctx.strokeStyle = strokeColor;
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

      // Center crosshair
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(boxX + boxW / 2 - 8, boxY + boxH / 2);
      ctx.lineTo(boxX + boxW / 2 + 8, boxY + boxH / 2);
      ctx.moveTo(boxX + boxW / 2, boxY + boxH / 2 - 8);
      ctx.lineTo(boxX + boxW / 2, boxY + boxH / 2 + 8);
      ctx.stroke();

      // Status pill above box
      ctx.fillStyle = pillBg;
      ctx.fillRect(boxX, Math.max(2, boxY - 22), 150, 19);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(labelText, boxX + 6, Math.max(15, boxY - 8));

      faceTrackerRef.current = requestAnimationFrame(drawFaceBox);
    };

    drawFaceBox();

    // 5C. Low-latency Live Camera Snapshot Upload (2 FPS, reusable canvas, in-flight guard)
    const snapCanvas = document.createElement('canvas');
    snapCanvas.width = 240;
    snapCanvas.height = 180;
    const sctx = snapCanvas.getContext('2d');
    let snapInFlight = false;

    const snapshotInterval = window.setInterval(() => {
      if (snapInFlight) return;
      try {
        const video = videoRef.current;
        if (!video || video.readyState < 2 || video.videoWidth === 0 || !sctx) return;
        snapInFlight = true;
        sctx.save();
        sctx.setTransform(-1, 0, 0, 1, 240, 0);
        sctx.drawImage(video, 0, 0, 240, 180);
        sctx.restore();
        const imageBase64 = snapCanvas.toDataURL('image/jpeg', 0.40);
        apiRequest('/proctoring/snapshot', {
          method: 'POST',
          body: JSON.stringify({
            attemptUuid: exam.attemptUuid,
            employeeCode: exam.employeeCode,
            employeeName: exam.employeeName,
            examTitle: exam.subject,
            imageBase64,
            headPosition: 'Camera preview active',
            trackingState: 'CAMERA_PREVIEW',
            warnings: violationCount,
          }),
      })
      .catch(() => { })
      .finally(() => {
        snapInFlight = false;
      });
  } catch {
    snapInFlight = false;
  }
    }, 500);

return () => {
  if (localStreamRef.current) {
    localStreamRef.current.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch { }
    });
    localStreamRef.current = null;
  }
  proctoringMedia.stopAll();
  if (detectorInterval) clearInterval(detectorInterval);
  if (snapshotInterval) clearInterval(snapshotInterval);
  if (faceTrackerRef.current) cancelAnimationFrame(faceTrackerRef.current);
};
  }, [reportViolation, isTerminated]);

// 6. Autosave Answer (supports both MCQ and PSEUDOCODE)
const isQuestionAnswered = (q: QuestionDisplay) =>
  q.questionType === 'PSEUDOCODE'
    ? !!(q.textResponse && q.textResponse.trim().length > 0)
    : q.selectedOption !== null;

const saveAnswer = async (
  qIndex: number,
  optionLetter: string | null,
  markForReview?: boolean,
  textResp?: string | null
) => {
  if (isTerminated) return;
  const targetQ = questions[qIndex];
  const newSelected = optionLetter;
  const newMarked = markForReview !== undefined ? markForReview : targetQ.isMarkedForReview;
  const newText = textResp !== undefined ? textResp : (targetQ.textResponse ?? null);

  // Optimistic UI update
  setQuestions((prev) =>
    prev.map((q, idx) =>
      idx === qIndex
        ? {
          ...q,
          selectedOption: newSelected,
          textResponse: newText,
          isMarkedForReview: newMarked,
          isVisited: true,
        }
        : q
    )
  );

  try {
    setPseudoSyncStatus('saving');
    await apiRequest(`/employee/examinations/${exam.attemptUuid}/autosave`, {
      method: 'POST',
      body: JSON.stringify({
        displayOrder: targetQ.displayOrder,
        selectedOption: newSelected,
        textResponse: newText,
        isMarkedForReview: newMarked,
        isVisited: true,
      }),
    });
    setPseudoSyncStatus('saved');
  } catch (err) {
    console.error('Autosave failed:', err);
    setPseudoSyncStatus('idle');
  }
};

const handlePseudocodeChange = (value: string) => {
  if (isTerminated) return;
  const qIdx = currentIndex;
  setQuestions((prev) =>
    prev.map((q, idx) =>
      idx === qIdx ? { ...q, textResponse: value, isVisited: true } : q
    )
  );
  setPseudoSyncStatus('saving');
  if (pseudoSaveTimerRef.current) {
    clearTimeout(pseudoSaveTimerRef.current);
  }
  pseudoSaveTimerRef.current = setTimeout(() => {
    saveAnswer(qIdx, null, undefined, value);
  }, 600);
};

const flushPseudocodeIfPending = async () => {
  if (pseudoSaveTimerRef.current) {
    clearTimeout(pseudoSaveTimerRef.current);
    pseudoSaveTimerRef.current = null;
  }
  if (currentQ?.questionType === 'PSEUDOCODE') {
    await saveAnswer(currentIndex, null, currentQ.isMarkedForReview, currentQ.textResponse ?? '');
  }
};

const handleSelectOption = (letter: string) => {
  if (isTerminated) return;
  saveAnswer(currentIndex, letter);
};

const handleClearResponse = () => {
  if (isTerminated) return;
  if (currentQ.questionType === 'PSEUDOCODE') {
    saveAnswer(currentIndex, null, undefined, '');
  } else {
    saveAnswer(currentIndex, null);
  }
};

const handleToggleMarkForReview = () => {
  if (isTerminated) return;
  saveAnswer(currentIndex, currentQ.selectedOption, !currentQ.isMarkedForReview, currentQ.textResponse);
};

const handleSaveAndNext = async () => {
  if (isTerminated) return;
  if (currentQ.questionType === 'PSEUDOCODE') {
    await flushPseudocodeIfPending();
  } else if (!currentQ.isVisited) {
    saveAnswer(currentIndex, currentQ.selectedOption);
  }
  if (currentIndex < questions.length - 1) {
    setCurrentIndex((prev) => prev + 1);
  }
};

const handlePrevious = async () => {
  if (isTerminated) return;
  if (currentQ.questionType === 'PSEUDOCODE') {
    await flushPseudocodeIfPending();
  }
  if (currentIndex > 0) {
    setCurrentIndex((prev) => prev - 1);
  }
};

const handleNavigateTo = async (index: number) => {
  if (isTerminated) return;
  if (currentQ.questionType === 'PSEUDOCODE') {
    await flushPseudocodeIfPending();
  } else if (!currentQ.isVisited) {
    saveAnswer(currentIndex, currentQ.selectedOption);
  }
  setCurrentIndex(index);
};

const handleAutoSubmit = async (reason: string) => {
  console.warn('Auto submitting examination attempt due to:', reason);
  setSubmitting(true);
  terminateAllSecurityProtocols();
  try {
    const res: any = await apiRequest(`/employee/examinations/${exam.attemptUuid}/submit`, {
      method: 'POST',
    });
    onSubmitSuccess(res);
  } catch {
    terminateAllSecurityProtocols();
    onExit();
  }
};

const handleFinalSubmit = async () => {
  setSubmitting(true);
  try {
    await flushPseudocodeIfPending();
    terminateAllSecurityProtocols();
    const res: any = await apiRequest(`/employee/examinations/${exam.attemptUuid}/submit`, {
      method: 'POST',
    });
    onSubmitSuccess(res);
  } catch (err: any) {
    alert(`Submission error: ${err.message}`);
    setSubmitting(false);
  }
};

const answeredCount = questions.filter((q) => isQuestionAnswered(q)).length;
const markedCount = questions.filter((q) => q.isMarkedForReview).length;
const unansweredCount = questions.length - answeredCount;

const formatTime = (secs: number) => {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

// Palette Class Helper
const getPaletteClass = (q: QuestionDisplay, idx: number) => {
  const isCurrent = idx === currentIndex;
  const ring = isCurrent ? 'ring-2 ring-blue-600 ring-offset-2' : '';
  const answered = isQuestionAnswered(q);

  if (answered && q.isMarkedForReview) {
    return `bg-emerald-600 text-white border-2 border-purple-500 font-bold ${ring}`;
  }
  if (q.isMarkedForReview) {
    return `bg-purple-600 text-white font-bold ${ring}`;
  }
  if (answered) {
    return `bg-emerald-600 text-white font-bold ${ring}`;
  }
  if (q.isVisited) {
    return `bg-rose-500 text-white font-bold ${ring}`;
  }
  return `bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200 ${ring}`;
};

return (
  <div className="min-h-screen bg-[#F8FAFC] flex flex-col select-none text-slate-900">
    {/* Top Bar with Live Proctoring, Timer, Progress */}
    <header className="h-16 border-b border-slate-200 bg-white px-6 flex items-center justify-between sticky top-0 z-40 shadow-xs">
      <div className="flex items-center space-x-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-sm font-bold text-slate-900 tracking-tight">
              {exam.subject} Technical Examination
            </h1>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-bold uppercase">
              Set {exam.setName}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Candidate: <b className="text-slate-800">{exam.employeeName}</b> ({exam.employeeCode})
          </p>
        </div>

        <div className="hidden md:flex items-center space-x-2 pl-4 border-l border-slate-200">
          <span
            className={`flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${violationCount >= 4
                ? 'bg-rose-50 text-rose-700 border-rose-200 animate-pulse'
                : violationCount >= 2
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${violationCount >= 2
                  ? 'bg-rose-500 animate-ping'
                  : violationCount >= 1
                    ? 'bg-amber-500'
                    : 'bg-emerald-500 animate-pulse'
                }`}
            />
            <span>
              LIVE PROCTORED ({violationCount}/5 WARNINGS)
            </span>
          </span>
        </div>
      </div>

      {/* Server Authoritative Timer, Fullscreen & Submit */}
      <div className="flex items-center space-x-3">
        <button
          type="button"
          onClick={toggleFullscreen}
          className="hidden sm:flex items-center space-x-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition"
        >
          <Maximize2 className="w-3.5 h-3.5 text-slate-500" />
          <span>{isExamFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
        </button>

        <div
          className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-xl border font-mono text-sm font-bold transition ${remainingSeconds < 300
              ? 'bg-rose-50 border-rose-300 text-rose-700 animate-pulse'
              : 'bg-blue-50 border-blue-200 text-blue-700'
            }`}
        >
          <Clock className="w-4 h-4" />
          <span>{formatTime(remainingSeconds)}</span>
        </div>

        <button
          onClick={() => setShowSummaryModal(true)}
          disabled={isTerminated}
          className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed shadow-xs flex items-center space-x-1.5 transition"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Review & Submit</span>
        </button>
      </div>
    </header>

    {/* Persistent Termination Warning Banner */}
    {isTerminated && (
      <div className="bg-rose-600 text-white px-6 py-2.5 flex items-center justify-between text-xs font-bold sticky top-16 z-30 shadow-md">
        <div className="flex items-center space-x-2">
          <AlertOctagon className="w-4 h-4 animate-bounce" />
          <span>EXAMINATION TERMINATED: Exceeded 5 warnings. Sealed answers auto-submitting in {terminationCountdown}s...</span>
        </div>
        <button
          onClick={() => handleAutoSubmit(warningMessage)}
          className="px-3 py-1 bg-white text-rose-700 rounded-lg hover:bg-rose-50 transition text-xs font-bold shadow-xs"
        >
          Go to Results
        </button>
      </div>
    )}

    {/* Main Examination Workspace */}
    <div className="flex-1 flex overflow-hidden">
      {/* Left: Active Question Canvas */}
      <main className="flex-1 overflow-y-auto p-8 flex flex-col justify-between max-w-5xl mx-auto w-full">
        <div className="space-y-6">
          {/* Question Header & Meta */}
          <div className="flex items-center justify-between pb-4 border-b border-slate-200">
            <div className="flex items-center space-x-3">
              <span className="px-3 py-1 rounded-lg bg-blue-600 text-white font-bold text-xs">
                Question {currentQ.displayOrder} of {questions.length}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold border border-slate-200">
                Topic: {currentQ.topic}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold border border-slate-200">
                Level: {currentQ.difficulty}
              </span>
            </div>
            <div className="text-xs font-semibold text-slate-500">
              Marking: <span className="text-emerald-600 font-bold">+2.0</span> / 0.0
            </div>
          </div>

          {/* Question Text Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs">
            <h2 className="text-base md:text-lg font-semibold text-slate-900 leading-relaxed whitespace-pre-wrap">
              {currentQ.questionText}
            </h2>
          </div>

          {/* Pseudocode Editor OR Shuffled Options (A, B, C, D) */}
          {currentQ.questionType === 'PSEUDOCODE' ? (
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <span className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-lg">
                    Pseudocode Response Editor
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {pseudoSyncStatus === 'saving'
                      ? 'Saving draft...'
                      : pseudoSyncStatus === 'saved'
                        ? 'Draft saved ✓'
                        : 'Auto-saved on edit'}
                  </span>
                </div>
                {currentQ.options?.starter && (
                  <button
                    type="button"
                    disabled={isTerminated}
                    onClick={() => handlePseudocodeChange(currentQ.options.starter)}
                    className="text-xs font-semibold px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition"
                  >
                    Load Starter Template
                  </button>
                )}
              </div>

              <textarea
                rows={14}
                disabled={isTerminated}
                value={currentQ.textResponse ?? ''}
                onChange={(e) => handlePseudocodeChange(e.target.value)}
                onBlur={() => flushPseudocodeIfPending()}
                onKeyDown={(e) => {
                  if (e.key === 'Tab') {
                    e.preventDefault();
                    const el = e.currentTarget;
                    const start = el.selectionStart;
                    const end = el.selectionEnd;
                    const val = el.value;
                    const next = val.substring(0, start) + '  ' + val.substring(end);
                    handlePseudocodeChange(next);
                    requestAnimationFrame(() => {
                      el.selectionStart = el.selectionEnd = start + 2;
                    });
                  }
                }}
                placeholder={`Write your pseudocode here...\n\nExample:\nALGORITHM SolveProblem(input)\n  INITIALIZE result = 0\n  FOR each item IN input DO\n    ...\n  END FOR\n  RETURN result\nEND ALGORITHM`}
                className="w-full p-4 rounded-2xl bg-slate-950 text-slate-100 font-mono text-xs md:text-sm leading-relaxed border border-slate-700 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 select-text resize-y"
              />

              <div className="flex items-center justify-between text-[11px] text-slate-500 px-1">
                <span>Tip: Press <kbd className="px-1.5 py-0.5 bg-slate-100 border border-slate-300 rounded text-[10px]">Tab</kbd> to indent. Your pseudocode will be reviewed by Admin after submission.</span>
                <span className="font-mono">
                  {(currentQ.textResponse || '').split('\n').length} lines • {(currentQ.textResponse || '').length} chars
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-3 pt-1">
              {(['A', 'B', 'C', 'D'] as const).map((letter) => {
                const optText = currentQ.options[letter];
                const selected = currentQ.selectedOption === letter;

                return (
                  <button
                    key={letter}
                    disabled={isTerminated}
                    onClick={() => handleSelectOption(letter)}
                    className={`w-full p-4 rounded-xl text-left border transition flex items-center space-x-4 ${isTerminated
                        ? 'opacity-60 cursor-not-allowed bg-slate-50 border-slate-200'
                        : selected
                          ? 'bg-blue-50/70 border-blue-500 ring-1 ring-blue-500 shadow-xs'
                          : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm shrink-0 transition ${selected
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 text-slate-700 border border-slate-300'
                        }`}
                    >
                      {letter}
                    </div>
                    <span className={`text-sm leading-relaxed ${selected ? 'text-blue-900 font-semibold' : 'text-slate-800'}`}>
                      {optText}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom Action Controls */}
        <div className="pt-8 border-t border-slate-200 mt-8 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <button
              onClick={handlePrevious}
              disabled={currentIndex === 0 || isTerminated}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold flex items-center space-x-1.5 transition"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>

            <button
              onClick={handleToggleMarkForReview}
              disabled={isTerminated}
              className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center space-x-1.5 transition border disabled:opacity-40 disabled:cursor-not-allowed ${currentQ.isMarkedForReview
                  ? 'bg-purple-600 text-white border-purple-600'
                  : 'bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100'
                }`}
            >
              <Flag className="w-4 h-4" />
              <span>{currentQ.isMarkedForReview ? 'Marked for Review' : 'Mark for Review'}</span>
            </button>

            {isQuestionAnswered(currentQ) && !isTerminated && (
              <button
                onClick={handleClearResponse}
                className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition flex items-center space-x-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear Response</span>
              </button>
            )}
          </div>

          <div className="flex items-center space-x-3">
            {currentIndex < questions.length - 1 ? (
              <button
                onClick={handleSaveAndNext}
                disabled={isTerminated}
                className="px-6 py-2 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed shadow-xs flex items-center space-x-1.5 transition"
              >
                <span>Save & Next</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                onClick={() => setShowSummaryModal(true)}
                disabled={isTerminated}
                className="px-6 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed shadow-xs flex items-center space-x-1.5 transition"
              >
                <span>Review & Submit</span>
                <Send className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </main>

      {/* Right Sidebar: Candidate Camera Preview + Question Palette */}
      <aside className="w-80 border-l border-slate-200 bg-white p-5 flex flex-col justify-between overflow-y-auto shrink-0 shadow-xs space-y-5">
        <div className="space-y-4">
          {/* LIVE WEBCAM WITH BOUNDING BOX */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center space-x-1">
                <Camera className="w-3.5 h-3.5 text-blue-600" />
                <span>Live Candidate Feed</span>
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center space-x-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping mr-1" />
                <span>TRACKING</span>
              </span>
            </div>

            {/* Video container with canvas bounding box overlay */}
            <div className="relative w-full aspect-4/3 rounded-xl overflow-hidden bg-slate-900 border-2 border-slate-200 shadow-inner flex items-center justify-center">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover transform -scale-x-100"
              />

              {/* Canvas overlay for Dynamic Bounding Box */}
              <canvas
                ref={canvasRef}
                width={320}
                height={240}
                className="absolute inset-0 w-full h-full pointer-events-none"
              />

              {/* Candidate name watermark */}
              <div className="absolute bottom-1.5 left-2 px-2 py-0.5 rounded bg-black/60 backdrop-blur-xs text-[10px] font-mono text-white flex items-center space-x-1">
                <ShieldCheck className="w-3 h-3 text-emerald-400" />
                <span>{exam.employeeCode}</span>
              </div>
            </div>

            <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-center justify-between">
              <span>
                Camera Status:{' '}
                <b className="text-emerald-700">
                  {headPositionStatus}
                </b>
              </span>
              <span className="text-[10px] text-slate-400 font-mono">15 FPS</span>
            </div>
          </div>

          {/* Question Palette Section */}
          <div>
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
              Question Palette ({questions.length})
            </h3>

            {/* Status Legend */}
            <div className="grid grid-cols-2 gap-1.5 text-[11px] p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 mb-2.5">
              <div className="flex items-center space-x-1.5">
                <div className="w-2.5 h-2.5 rounded bg-emerald-600 shrink-0" />
                <span>Answered ({answeredCount})</span>
              </div>
              <div className="flex items-center space-x-1.5">
                <div className="w-2.5 h-2.5 rounded bg-rose-500 shrink-0" />
                <span>Unanswered ({unansweredCount})</span>
              </div>
              <div className="flex items-center space-x-1.5">
                <div className="w-2.5 h-2.5 rounded bg-purple-600 shrink-0" />
                <span>Review ({markedCount})</span>
              </div>
              <div className="flex items-center space-x-1.5">
                <div className="w-2.5 h-2.5 rounded bg-slate-200 border border-slate-300 shrink-0" />
                <span>Not Visited</span>
              </div>
            </div>

            {/* 50 Question Grid */}
            <div className="grid grid-cols-5 gap-1.5 max-h-52 overflow-y-auto p-1">
              {questions.map((q, idx) => (
                <button
                  key={q.displayOrder}
                  disabled={isTerminated}
                  onClick={() => handleNavigateTo(idx)}
                  className={`h-8 rounded-lg text-xs font-bold flex items-center justify-center transition disabled:opacity-40 disabled:cursor-not-allowed ${getPaletteClass(
                    q,
                    idx
                  )}`}
                >
                  {q.displayOrder}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="pt-2">
          <button
            onClick={() => setShowSummaryModal(true)}
            disabled={isTerminated}
            className="w-full py-2.5 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed shadow-xs transition flex items-center justify-center space-x-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Submit Examination</span>
          </button>
        </div>
      </aside>
    </div>

    {/* FINAL SUBMISSION SUMMARY MODAL */}
    {showSummaryModal && (
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-xl overflow-hidden p-6 space-y-6">
          <div className="text-center">
            <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-3">
              <HelpCircle className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">Confirm Final Examination Submission</h3>
            <p className="text-xs text-slate-500 mt-1">
              Please verify your answers before submission. Once confirmed, results and answers are permanently sealed.
            </p>
          </div>

          {/* Statistics Table */}
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
              <div className="text-xs text-slate-500">Total Questions</div>
              <div className="text-xl font-bold text-slate-900 mt-1">{questions.length}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
              <div className="text-xs text-slate-500">Remaining Time</div>
              <div className="text-xl font-bold text-blue-600 mt-1">{formatTime(remainingSeconds)}</div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-center">
              <div className="text-xs text-emerald-700 font-semibold">Answered</div>
              <div className="text-xl font-bold text-emerald-700 mt-1">{answeredCount}</div>
            </div>
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-center">
              <div className="text-xs text-rose-700 font-semibold">Unanswered</div>
              <div className="text-xl font-bold text-rose-700 mt-1">{unansweredCount}</div>
            </div>
          </div>

          {markedCount > 0 && (
            <div className="p-3 rounded-xl bg-purple-50 border border-purple-200 text-purple-700 text-xs text-center font-medium">
              You still have <span className="font-bold">{markedCount}</span> questions marked for review.
            </div>
          )}

          <div className="flex items-center space-x-3 pt-2">
            <button
              type="button"
              onClick={() => setShowSummaryModal(false)}
              className="flex-1 py-2.5 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition"
            >
              Return to Exam
            </button>
            <button
              type="button"
              onClick={handleFinalSubmit}
              disabled={submitting}
              className="flex-1 py-2.5 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-xs transition flex items-center justify-center space-x-1.5"
            >
              {submitting ? (
                <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <span>Confirm & Submit</span>
                  <Send className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    )}

    {/* PROCTORING INTEGRITY WARNING MODAL - 5 WARNINGS POLICY */}
    {warningModalOpen && (
      <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
        <div className="bg-white border-2 border-rose-500 rounded-2xl w-full max-w-md shadow-2xl p-6 text-center space-y-4 animate-in fade-in zoom-in duration-200">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-7 h-7" />
          </div>

          <h3 className="text-lg font-bold text-slate-900">
            {isTerminated ? 'EXAMINATION TERMINATED' : proctorActionIsWarning ? 'PROCTORING INTEGRITY WARNING' : 'MESSAGE FROM EXAM PROCTOR'}
          </h3>

          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs leading-relaxed font-semibold">
            {warningMessage}
          </div>

          <p className="text-xs text-slate-500">
            {isTerminated
              ? 'Your exam has been ended by the proctor. Your saved answers have been submitted.'
              : proctorActionIsWarning
                ? `Security Warning ${violationCount} of 5. A sixth warning will terminate this attempt.`
                : 'Please read and follow the proctor’s instruction, then return to your examination.'}
          </p>

          {isTerminated ? (
            <button
              onClick={() => handleAutoSubmit(warningMessage)}
              className="w-full py-2.5 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 shadow-xs transition flex items-center justify-center space-x-2"
            >
              <span>Exit to Results Summary ({terminationCountdown}s)</span>
            </button>
          ) : (
            <button
              onClick={() => setWarningModalOpen(false)}
              className="w-full py-2.5 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-xs transition"
            >
              I Understand, Return to Exam
            </button>
          )}
        </div>
      </div>
    )}
  </div>
);
};
