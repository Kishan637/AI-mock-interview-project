import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Mic,
  MicOff,
  RotateCcw,
  Sparkles,
  Video,
} from 'lucide-react';
import { api } from '../api';
import type { FaceCommunicationAnalysis, JobRole } from '../types';
import { FaceCommunicationPanel } from './FaceCommunicationPanel';

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

interface FaceCommunicationStudioViewProps {
  defaultRole: JobRole;
  faceCoachingEnabled: boolean;
  onStartMockInterview: () => void;
}

const PRACTICE_PROMPTS = [
  'Tell me about yourself and the engineering projects you are most proud of.',
  'Walk me through a difficult bug or production bottleneck you diagnosed and resolved.',
  'Describe a time you had to explain a complex technical trade-off to a teammate or stakeholder.',
  'Why are you excited about this role, and how does your background align with it?',
];

const FILLER_REGEX = /\b(um+|uh+|like|you know|basically|actually|literally|sort of|kind of)\b/gi;

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export function FaceCommunicationStudioView({
  defaultRole,
  faceCoachingEnabled,
  onStartMockInterview,
}: FaceCommunicationStudioViewProps) {
  const [selectedPrompt, setSelectedPrompt] = useState(PRACTICE_PROMPTS[0]);
  const [customPrompt, setCustomPrompt] = useState('');
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [practiceSeconds, setPracticeSeconds] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState<string | null>(null);
  const [lastCheckResult, setLastCheckResult] = useState<FaceCommunicationAnalysis | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);

  const captureSnapshotRef = useRef<(() => string | null) | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const activePrompt = customPrompt.trim() || selectedPrompt;

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setPracticeSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const wordCount = useMemo(() => {
    const trimmed = transcript.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [transcript]);

  const fillerCount = useMemo(() => {
    if (!transcript.trim()) return 0;
    const matches = transcript.match(FILLER_REGEX);
    return matches ? matches.length : 0;
  }, [transcript]);

  const wpm =
    practiceSeconds >= 5 && wordCount > 0
      ? Math.round((wordCount / practiceSeconds) * 60)
      : null;

  function startVoiceDictation() {
    setVoiceMessage(null);
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceMessage(
        'Live voice dictation is unavailable in this browser. You can still use the camera coach and type or speak with the practice timer.'
      );
      setTimerRunning(true);
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';

      rec.onresult = (event) => {
        let finalChunk = '';
        let interimChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const chunk = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalChunk += chunk + ' ';
          } else {
            interimChunk += chunk;
          }
        }
        if (finalChunk) {
          setTranscript((prev) => (prev ? `${prev.trimEnd()} ${finalChunk}` : finalChunk));
        }
        setInterimTranscript(interimChunk);
      };

      rec.onerror = (event) => {
        setVoiceMessage(`Microphone error: ${event.error}.`);
        setIsRecording(false);
        setInterimTranscript('');
      };

      rec.onend = () => {
        setIsRecording(false);
        setInterimTranscript('');
      };

      recognitionRef.current = rec;
      rec.start();
      setIsRecording(true);
      setTimerRunning(true);
    } catch {
      setVoiceMessage('Could not access microphone. Please allow microphone permission.');
    }
  }

  function stopVoiceDictation() {
    recognitionRef.current?.stop();
    setIsRecording(false);
    setTimerRunning(false);
    setInterimTranscript('');
  }

  function handleResetPractice() {
    stopVoiceDictation();
    setTranscript('');
    setPracticeSeconds(0);
    setLastCheckResult(null);
    setCheckError(null);
    setVoiceMessage(null);
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="font-display text-lg font-bold text-slate-950">
              Face-to-Face Communication Studio
            </h2>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              Rehearse your camera presence before or between interviews. Check eye-line focus,
              posture, lighting, speaking pace (115–155 WPM target), and filler words in real time.
            </p>
          </div>

          <button
            type="button"
            onClick={onStartMockInterview}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Video className="w-3.5 h-3.5" />
            Launch Full Mock Interview
          </button>
        </div>

        {!faceCoachingEnabled ? (
          <div className="p-4 rounded-lg border border-amber-200 bg-amber-50 text-xs font-medium text-amber-900">
            AI Face Communication Coaching is currently disabled by your workspace administrator in
            the Admin Console. You can still rehearse speaking pace and timing below.
          </div>
        ) : (
          <FaceCommunicationPanel
            enabled={faceCoachingEnabled}
            answerWordCount={wordCount}
            questionSeconds={practiceSeconds}
            onSnapshotReadyChange={(fn) => {
              captureSnapshotRef.current = fn;
            }}
            onRequestLiveCheck={async (snapshotBase64) => {
              setCheckError(null);
              try {
                const res = await api.checkStandaloneFacePresence({
                  jobRole: defaultRole,
                  questionText: activePrompt,
                  answerExcerpt: transcript.trim() || undefined,
                  faceSnapshotBase64: snapshotBase64,
                });
                setLastCheckResult(res.faceCommunication);
                return res.faceCommunication;
              } catch (err) {
                const msg =
                  err instanceof Error ? err.message : 'Unable to analyze camera presence.';
                setCheckError(msg);
                throw err;
              }
            }}
          />
        )}

        {checkError && (
          <div
            role="alert"
            className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-800"
          >
            {checkError}
          </div>
        )}
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-950">
              Spoken Delivery &amp; Pacing Rehearsal
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Pick a behavioral prompt, look into your camera lens, and speak your response aloud.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-slate-700 tabular-nums">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              {formatTimer(practiceSeconds)}
            </span>
            <button
              type="button"
              onClick={handleResetPractice}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:border-slate-400 rounded-lg transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {PRACTICE_PROMPTS.map((prompt, idx) => {
            const selected = !customPrompt.trim() && selectedPrompt === prompt;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setCustomPrompt('');
                  setSelectedPrompt(prompt);
                }}
                className={`text-left p-3.5 rounded-lg border text-xs leading-relaxed transition-colors cursor-pointer ${
                  selected
                    ? 'border-blue-600 bg-blue-50/70 text-slate-900 font-medium'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                }`}
              >
                {prompt}
              </button>
            );
          })}
        </div>

        <div>
          <label
            htmlFor="face-custom-prompt"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            Or Practice Your Own Prompt (optional)
          </label>
          <input
            id="face-custom-prompt"
            type="text"
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            placeholder="e.g. Explain how I scaled a REST API from 100 to 5,000 req/s..."
            className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block">Words Spoken</span>
            <span className="font-mono font-bold text-slate-900 mt-0.5 block tabular-nums">
              {wordCount}
            </span>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block">Pace (Target 115–155)</span>
            <span className="font-mono font-bold text-slate-900 mt-0.5 block tabular-nums">
              {wpm !== null ? `${wpm} WPM` : '—'}
            </span>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block">Filler Words</span>
            <span
              className={`font-mono font-bold mt-0.5 block tabular-nums ${
                fillerCount > 3 ? 'text-amber-700' : 'text-slate-900'
              }`}
            >
              {fillerCount}
            </span>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block">AI Presence Score</span>
            <span className="font-mono font-bold text-blue-700 mt-0.5 block tabular-nums">
              {lastCheckResult ? `${lastCheckResult.overallPresenceScore}%` : '—'}
            </span>
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="face-practice-transcript"
              className="text-xs font-semibold text-slate-700"
            >
              Live Practice Transcript
            </label>

            <div className="flex items-center gap-2">
              {!isRecording ? (
                <button
                  type="button"
                  onClick={startVoiceDictation}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                >
                  <Mic className="w-3.5 h-3.5" />
                  Start Speaking Practice
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopVoiceDictation}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-300 rounded-lg transition-colors cursor-pointer"
                >
                  <MicOff className="w-3.5 h-3.5" />
                  Stop Speaking
                </button>
              )}
            </div>
          </div>

          {voiceMessage && <p className="text-xs text-amber-800">{voiceMessage}</p>}

          <textarea
            id="face-practice-transcript"
            rows={4}
            value={transcript + (interimTranscript ? ` ${interimTranscript}` : '')}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Click 'Start Speaking Practice' while looking at your camera, or paste/type a spoken response to check filler words and pacing..."
            className="w-full p-3.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 leading-relaxed"
          />
        </div>

        <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-600">
          <div className="flex items-start gap-2">
            <Camera className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
            <span>Keep the camera lens at eye level with ~15% headroom above your head.</span>
          </div>
          <div className="flex items-start gap-2">
            <Sparkles className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
            <span>Face a soft front light source; avoid strong windows or lamps directly behind you.</span>
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
            <span>Pause cleanly between STAR points instead of filling silence with “um” or “like”.</span>
          </div>
        </div>
      </section>
    </div>
  );
}
