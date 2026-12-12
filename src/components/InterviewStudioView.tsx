import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Info,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  Mic,
  MicOff,
  Send,
  Volume2,
} from 'lucide-react';
import { api } from '../api';
import type {
  DifficultyLevel,
  InterviewSession,
  JobRole,
  ResumeRecord,
} from '../types';
import { FaceCommunicationPanel } from './FaceCommunicationPanel';
import { ResultsReportView } from './ResultsReportView';

const JOB_ROLES: JobRole[] = [
  'Python Developer',
  'Java Developer',
  'Web Developer',
  'AI/ML Engineer',
  'Data Analyst',
  'Software Engineer',
];

const DIFFICULTIES: DifficultyLevel[] = ['Beginner', 'Intermediate', 'Advanced'];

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

interface InterviewStudioViewProps {
  defaultRole: JobRole;
  defaultQuestionCount?: number;
  faceCoachingEnabled?: boolean;
  preselectedResumeId: number | null;
  preselectedJdText?: string | null;
  activeInterviewId: number | null;
  onActiveInterviewChange: (id: number | null) => void;
  onGoUploadResume: () => void;
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export function InterviewStudioView({
  defaultRole,
  defaultQuestionCount = 5,
  faceCoachingEnabled = true,
  preselectedResumeId,
  preselectedJdText,
  activeInterviewId,
  onActiveInterviewChange,
  onGoUploadResume,
}: InterviewStudioViewProps) {
  // Setup state
  const [resumes, setResumes] = useState<ResumeRecord[]>([]);
  const [selectedRole, setSelectedRole] = useState<JobRole>(defaultRole);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('Intermediate');
  const [questionCount, setQuestionCount] = useState<number>(defaultQuestionCount);
  const [selectedResumeId, setSelectedResumeId] = useState<number | null>(preselectedResumeId);
  const [jdText, setJdText] = useState<string>(preselectedJdText || '');
  const [showJdInput, setShowJdInput] = useState<boolean>(Boolean(preselectedJdText));
  const [starting, setStarting] = useState(false);

  // Active session state
  const [session, setSession] = useState<InterviewSession | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answerDraft, setAnswerDraft] = useState('');
  const [inputMode, setInputMode] = useState<'text' | 'voice'>('text');
  const [submittingAnswer, setSubmittingAnswer] = useState(false);
  const [loadingNext, setLoadingNext] = useState(false);
  const [requestingFollowUp, setRequestingFollowUp] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [questionSeconds, setQuestionSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Voice & Face Communication refs
  const [isRecording, setIsRecording] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceMessage, setVoiceMessage] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const captureFaceSnapshotRef = useRef<(() => string | null) | null>(null);

  useEffect(() => {
    setQuestionCount(defaultQuestionCount);
  }, [defaultQuestionCount]);

  useEffect(() => {
    if (preselectedJdText) {
      setJdText(preselectedJdText);
      setShowJdInput(true);
    } else {
      setJdText('');
    }
  }, [preselectedJdText]);

  useEffect(() => {
    api
      .listResumes()
      .then((res) => {
        setResumes(res.resumes);
        if (preselectedResumeId) {
          setSelectedResumeId(preselectedResumeId);
        } else if (res.resumes.length > 0 && selectedResumeId === null) {
          setSelectedResumeId(res.resumes[0].id);
        }
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectedResumeId]);

  useEffect(() => {
    if (!activeInterviewId) {
      setSession(null);
      return;
    }
    setError(null);
    api
      .getInterview(activeInterviewId)
      .then((res) => {
        setSession(res.interview);
        const firstUnanswered = res.interview.questions.findIndex((q) => !q.answer);
        const targetIdx =
          firstUnanswered !== -1
            ? firstUnanswered
            : Math.max(0, res.interview.questions.length - 1);
        setCurrentIndex(targetIdx);
        setAnswerDraft(res.interview.questions[targetIdx]?.answer?.answerText || '');
        setSessionSeconds(res.interview.durationSeconds || 0);
        setQuestionSeconds(0);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load interview session.');
      });
  }, [activeInterviewId]);

  // Interview timer
  useEffect(() => {
    if (!session || session.status === 'completed') return;
    const timer = window.setInterval(() => {
      setSessionSeconds((s) => s + 1);
      setQuestionSeconds((q) => q + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [session?.id, session?.status]);

  // Cleanup speech recognition & TTS on unmount
  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const currentQuestion = session?.questions[currentIndex] || null;

  function syncDraftForIndex(nextSession: InterviewSession, idx: number) {
    setCurrentIndex(idx);
    const q = nextSession.questions[idx];
    setAnswerDraft(q?.answer?.answerText || '');
    setInputMode(q?.answer?.inputMode || 'text');
    setQuestionSeconds(0);
    setShowHint(false);
    setInterimTranscript('');
    stopVoiceRecording();
  }

  async function handleStartSession() {
    setError(null);
    setStarting(true);
    try {
      const res = await api.startInterview({
        jobRole: selectedRole,
        difficulty,
        resumeId: selectedResumeId,
        targetQuestionCount: questionCount,
        jdText: jdText.trim() ? jdText.trim() : null,
      });
      setSession(res.interview);
      onActiveInterviewChange(res.interview.id);
      setCurrentIndex(0);
      setAnswerDraft('');
      setShowHint(false);
      setSessionSeconds(0);
      setQuestionSeconds(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start mock interview.');
    } finally {
      setStarting(false);
    }
  }

  function startVoiceRecording() {
    setVoiceMessage(null);
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceMessage(
        'Voice dictation is not supported in this browser. Please type your response in the editor below.'
      );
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
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalChunk += transcript + ' ';
          } else {
            interimChunk += transcript;
          }
        }
        if (finalChunk) {
          setAnswerDraft((prev) => (prev ? `${prev.trimEnd()} ${finalChunk}` : finalChunk));
          setInputMode('voice');
        }
        setInterimTranscript(interimChunk);
      };

      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed') {
          setVoiceMessage(
            'Microphone access was denied. Enable microphone permissions or type your answer.'
          );
        } else {
          setVoiceMessage(`Voice input notice: ${ev.error}. You can edit or type anytime.`);
        }
        setIsRecording(false);
      };

      rec.onend = () => {
        setIsRecording(false);
        setInterimTranscript('');
      };

      recognitionRef.current = rec;
      rec.start();
      setIsRecording(true);
      setInputMode('voice');
    } catch {
      setVoiceMessage('Could not start microphone capture. Please type your answer.');
      setIsRecording(false);
    }
  }

  function stopVoiceRecording() {
    if (recognitionRef.current && isRecording) {
      recognitionRef.current.stop();
    }
    setIsRecording(false);
    setInterimTranscript('');
  }

  function speakQuestion(text: string) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 0.98;
    window.speechSynthesis.speak(utter);
  }

  async function handleSubmitAnswer() {
    if (!session || !currentQuestion) return;
    stopVoiceRecording();
    setError(null);
    setSubmittingAnswer(true);

    try {
      const faceSnapshotBase64 = faceCoachingEnabled
        ? captureFaceSnapshotRef.current?.() ?? null
        : null;
      const res = await api.submitAnswer(session.id, {
        questionId: currentQuestion.id,
        answerText: answerDraft,
        inputMode,
        durationSeconds: questionSeconds,
        faceSnapshotBase64,
      });
      setSession(res.interview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Answer evaluation failed.');
    } finally {
      setSubmittingAnswer(false);
    }
  }

  async function handleNextQuestion() {
    if (!session) return;
    setError(null);

    if (currentIndex + 1 < session.questions.length) {
      syncDraftForIndex(session, currentIndex + 1);
      return;
    }

    setLoadingNext(true);
    try {
      const res = await api.nextQuestion(session.id);
      setSession(res.interview);
      syncDraftForIndex(res.interview, res.interview.questions.length - 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate next question.');
    } finally {
      setLoadingNext(false);
    }
  }

  async function handleRequestFollowUp() {
    if (!session || !currentQuestion) return;
    setError(null);
    setRequestingFollowUp(true);
    try {
      const res = await api.requestFollowUp(session.id, currentQuestion.id);
      setSession(res.interview);
      syncDraftForIndex(res.interview, res.interview.questions.length - 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate follow-up probe.');
    } finally {
      setRequestingFollowUp(false);
    }
  }

  async function handleCompleteInterview() {
    if (!session) return;
    stopVoiceRecording();
    setError(null);
    setCompleting(true);

    try {
      const res = await api.completeInterview(session.id, sessionSeconds);
      setSession(res.interview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate final report.');
    } finally {
      setCompleting(false);
    }
  }

  // Completed interview -> show full Results Report
  if (session && session.status === 'completed') {
    return (
      <ResultsReportView
        interview={session}
        onStartAnother={() => {
          setSession(null);
          onActiveInterviewChange(null);
        }}
      />
    );
  }

  // No active interview -> show Interview Setup Screen
  if (!session) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-950">
              Configure Mock Interview
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Questions are generated one at a time by Gemini AI using your selected role,
              difficulty tier, and uploaded resume context.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-800"
            >
              {error}
            </div>
          )}

          <div className="space-y-5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                Select Target Job Role
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {JOB_ROLES.map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => setSelectedRole(role)}
                    className={`px-3.5 py-2.5 text-sm font-medium rounded-lg border text-left transition-colors cursor-pointer ${
                      selectedRole === role
                        ? 'border-blue-700 bg-blue-50 text-blue-900 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {role}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Difficulty Level
                </label>
                <div className="flex p-1 bg-slate-100 rounded-lg">
                  {DIFFICULTIES.map((level) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setDifficulty(level)}
                      className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        difficulty === level
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {level}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="question-count"
                  className="block text-xs font-semibold text-slate-700 mb-2"
                >
                  Target Question Count
                </label>
                <select
                  id="question-count"
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  <option value={3}>3 Questions (Quick Practice)</option>
                  <option value={5}>5 Questions (Standard Session)</option>
                  <option value={7}>7 Questions (Deep Assessment)</option>
                  <option value={10}>10 Questions (Full Panel)</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label
                  htmlFor="resume-context-select"
                  className="text-xs font-semibold text-slate-700"
                >
                  Resume Context (Optional)
                </label>
                <button
                  type="button"
                  onClick={onGoUploadResume}
                  className="text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                >
                  Upload or Manage Resumes
                </button>
              </div>

              <select
                id="resume-context-select"
                value={selectedResumeId ?? ''}
                onChange={(e) =>
                  setSelectedResumeId(e.target.value ? Number(e.target.value) : null)
                }
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="">No resume (Role-based questions only)</option>
                {resumes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.fileName}
                    {r.analysis ? ` — Score ${r.analysis.estimatedScore}/100` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label
                  htmlFor="interview-jd-text"
                  className="text-xs font-semibold text-slate-700"
                >
                  Target Job Description (Optional)
                </label>
                <button
                  type="button"
                  onClick={() => setShowJdInput((v) => !v)}
                  className="text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                >
                  {showJdInput ? 'Hide Job Description' : 'Tailor to a Job Description'}
                </button>
              </div>

              {showJdInput && (
                <div className="space-y-1.5">
                  <textarea
                    id="interview-jd-text"
                    rows={4}
                    value={jdText}
                    onChange={(e) => setJdText(e.target.value)}
                    placeholder="Paste a target job posting here so generated questions probe its exact stack and responsibilities..."
                    className="w-full p-3 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 leading-relaxed"
                  />
                  {jdText.trim() && (
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>Questions will emphasize requirements from this job description.</span>
                      <button
                        type="button"
                        onClick={() => setJdText('')}
                        className="font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        Clear JD
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="pt-2 flex items-center justify-between gap-4 border-t border-slate-200">
            <p className="text-xs text-slate-500">
              Supports both keyboard typing and live voice dictation.
            </p>
            <button
              type="button"
              disabled={starting}
              onClick={handleStartSession}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {starting && <Loader2 className="w-4 h-4 animate-spin" />}
              {starting ? 'Generating First Question...' : 'Begin Mock Interview'}
            </button>
          </div>
        </section>
      </div>
    );
  }

  const answeredCount = session.questions.filter((q) => q.answer).length;
  const evaluation = currentQuestion?.answer?.evaluation || null;
  const canFinish = answeredCount >= 1;
  const isAtTargetEnd =
    currentIndex + 1 >= session.targetQuestionCount &&
    currentIndex + 1 === session.questions.length;

  return (
    <div className="space-y-6">
      {/* Session Control Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {session.jobRole} · {session.difficulty} · {answeredCount} of{' '}
            {session.targetQuestionCount} answered
            {session.jdText ? ' · Tailored to Job Description' : ''}
          </p>
          <p className="font-display text-base font-semibold text-slate-950 mt-0.5 tabular-nums">
            Question {currentIndex + 1} of {Math.max(session.targetQuestionCount, session.questions.length)}
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-xs font-mono text-slate-700 tabular-nums">
            <Clock className="w-4 h-4 text-slate-400" />
            <span>Session {formatTimer(sessionSeconds)}</span>
            <span className="text-slate-300">/</span>
            <span>Question {formatTimer(questionSeconds)}</span>
          </div>

          <button
            type="button"
            disabled={!canFinish || completing}
            onClick={handleCompleteInterview}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {completing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            {completing ? 'Compiling Report...' : 'Finish Interview'}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-800"
        >
          {error}
        </div>
      )}

      {currentQuestion && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          {/* Question Display */}
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2 max-w-3xl">
              <p className="text-xs font-semibold text-blue-700">
                {currentQuestion.category} Question
              </p>
              <h2 className="font-display text-lg sm:text-xl font-semibold text-slate-950 leading-snug">
                {currentQuestion.questionText}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {currentQuestion.expectedConcepts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowHint((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                    showHint
                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                      : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'
                  }`}
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  {showHint ? 'Hide Hint' : 'Concept Hint'}
                </button>
              )}

              <button
                type="button"
                onClick={() => speakQuestion(currentQuestion.questionText)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" />
                Read Aloud
              </button>
            </div>
          </div>

          {showHint && currentQuestion.expectedConcepts.length > 0 && (
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
              <span className="font-semibold text-slate-900">Key Concepts to Consider: </span>
              {currentQuestion.expectedConcepts.slice(0, 2).join(' · ')}
            </div>
          )}

          {/* Face Communication Camera Coach */}
          <FaceCommunicationPanel
            enabled={faceCoachingEnabled}
            answerWordCount={answerDraft.trim() ? answerDraft.trim().split(/\s+/).length : 0}
            questionSeconds={questionSeconds}
            onSnapshotReadyChange={(fn) => {
              captureFaceSnapshotRef.current = fn;
            }}
            onRequestLiveCheck={async (snapshotBase64) => {
              const res = await api.checkFacePresence(session.id, {
                questionId: currentQuestion.id,
                faceSnapshotBase64: snapshotBase64,
              });
              return res.faceCommunication;
            }}
          />

          {/* Answer Editor + Voice Input */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label
                htmlFor="candidate-answer-box"
                className="text-xs font-semibold text-slate-700"
              >
                Your Answer ({inputMode === 'voice' ? 'Voice transcript · Editable' : 'Text input'})
              </label>

              <div className="flex items-center gap-2">
                {!isRecording ? (
                  <button
                    type="button"
                    onClick={startVoiceRecording}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:border-blue-600 hover:text-blue-700 rounded-lg transition-colors cursor-pointer"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    Record Voice Answer
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopVoiceRecording}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-300 rounded-lg transition-colors cursor-pointer"
                  >
                    <MicOff className="w-3.5 h-3.5" />
                    Stop Recording
                  </button>
                )}
              </div>
            </div>

            {isRecording && (
              <p className="text-xs font-medium text-red-700">
                Listening via microphone — speak clearly. Your words stream into the box below so
                you can edit before submitting.
              </p>
            )}

            {voiceMessage && <p className="text-xs text-amber-800">{voiceMessage}</p>}

            <textarea
              id="candidate-answer-box"
              rows={6}
              value={answerDraft + (interimTranscript ? ` ${interimTranscript}` : '')}
              onChange={(e) => {
                setAnswerDraft(e.target.value);
                if (!isRecording) setInputMode('text');
              }}
              placeholder="Type your response here, or click 'Record Voice Answer' to dictate via microphone and edit before submitting..."
              className="w-full p-4 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 leading-relaxed"
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentIndex === 0}
                  onClick={() => syncDraftForIndex(session, currentIndex - 1)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:border-slate-400 disabled:opacity-40 rounded-lg transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Previous Question
                </button>

                <button
                  type="button"
                  disabled={loadingNext || (isAtTargetEnd && Boolean(evaluation))}
                  onClick={handleNextQuestion}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:border-slate-400 disabled:opacity-40 rounded-lg transition-colors cursor-pointer"
                >
                  {loadingNext ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ArrowRight className="w-3.5 h-3.5" />
                  )}
                  {currentIndex + 1 < session.questions.length
                    ? 'Next Question'
                    : isAtTargetEnd
                    ? 'Target Questions Reached'
                    : 'Generate Next Question'}
                </button>
              </div>

              <button
                type="button"
                disabled={submittingAnswer || answerDraft.trim().length < 10}
                onClick={handleSubmitAnswer}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
              >
                {submittingAnswer ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                {submittingAnswer
                  ? 'Evaluating Answer...'
                  : evaluation
                  ? 'Re-submit & Re-evaluate'
                  : 'Submit Answer'}
              </button>
            </div>
          </div>

          {/* Immediate AI + NLP Evaluation Panel */}
          {evaluation && (
            <div className="pt-6 border-t border-slate-200 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Answer Evaluation & NLP Analysis
                  </h3>
                  <p className="text-xs text-slate-500">
                    Combined Gemini conceptual grading and TF-IDF cosine similarity
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    disabled={requestingFollowUp}
                    onClick={handleRequestFollowUp}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {requestingFollowUp ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                    )}
                    {requestingFollowUp ? 'Generating Probe...' : 'Ask Follow-Up Probe'}
                  </button>
                  <p className="font-mono text-2xl font-bold text-blue-700 tabular-nums">
                    {evaluation.questionScore}%
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs font-mono tabular-nums">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="font-sans text-slate-500 block">Technical</span>
                  <span className="text-sm font-semibold text-slate-950">
                    {evaluation.technicalCorrectness}%
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="font-sans text-slate-500 block">Relevance</span>
                  <span className="text-sm font-semibold text-slate-950">
                    {evaluation.relevanceScore}%
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="font-sans text-slate-500 block">Completeness</span>
                  <span className="text-sm font-semibold text-slate-950">
                    {evaluation.completenessScore}%
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="font-sans text-slate-500 block">Clarity</span>
                  <span className="text-sm font-semibold text-slate-950">
                    {evaluation.explanationQuality}%
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="font-sans text-slate-500 block">TF-IDF Cosine</span>
                  <span className="text-sm font-semibold text-slate-950">
                    {evaluation.nlpMetrics.tfidfCosineSimilarity}%
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="font-sans text-slate-500 block">Keyword Cov.</span>
                  <span className="text-sm font-semibold text-slate-950">
                    {evaluation.nlpMetrics.keywordCoveragePercent}%
                  </span>
                </div>
              </div>

              {evaluation.faceCommunication && (
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="text-xs font-semibold text-slate-900">
                        Face-to-Face Communication & Camera Presence
                      </h4>
                      <p className="text-xs text-slate-500">
                        Visual framing, eye-line focus, and interview composure coaching
                      </p>
                    </div>
                    <p className="font-mono text-lg font-bold text-teal-700 tabular-nums">
                      {evaluation.faceCommunication.overallPresenceScore}%
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono tabular-nums">
                    <div className="p-2.5 rounded-md bg-white border border-slate-200">
                      <span className="font-sans text-slate-500 block">Eye Contact</span>
                      <span className="text-sm font-semibold text-slate-950">
                        {evaluation.faceCommunication.eyeContactScore}%
                      </span>
                    </div>
                    <div className="p-2.5 rounded-md bg-white border border-slate-200">
                      <span className="font-sans text-slate-500 block">Posture & Framing</span>
                      <span className="text-sm font-semibold text-slate-950">
                        {evaluation.faceCommunication.postureAndFramingScore}%
                      </span>
                    </div>
                    <div className="p-2.5 rounded-md bg-white border border-slate-200">
                      <span className="font-sans text-slate-500 block">Composure</span>
                      <span className="text-sm font-semibold text-slate-950">
                        {evaluation.faceCommunication.facialComposureScore}%
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed">
                    {evaluation.faceCommunication.communicationCoaching}
                  </p>

                  {evaluation.faceCommunication.visualObservations.length > 0 && (
                    <ul className="space-y-1 text-xs text-slate-600">
                      {evaluation.faceCommunication.visualObservations.map((obs, idx) => (
                        <li key={idx}>• {obs}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-sm">
                <div>
                  <h4 className="text-xs font-semibold text-slate-900 mb-1">
                    Personalized Feedback
                  </h4>
                  <p className="text-slate-700 leading-relaxed">{evaluation.aiFeedback}</p>
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-slate-900 mb-1">
                    Strong Reference Explanation
                  </h4>
                  <p className="text-slate-700 leading-relaxed">
                    {evaluation.correctAnswerExplanation}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-sm">
                <div>
                  <h4 className="text-xs font-semibold text-amber-800 mb-1.5">
                    Missing Concepts
                  </h4>
                  {evaluation.missingConcepts.length > 0 ? (
                    <ul className="space-y-1 text-slate-700">
                      {evaluation.missingConcepts.map((c, idx) => (
                        <li key={idx}>• {c}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-slate-600">Key expected concepts were covered.</p>
                  )}
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-slate-900 mb-1.5">
                    Suggestions for Improvement
                  </h4>
                  <ul className="space-y-1 text-slate-700">
                    {evaluation.improvementSuggestions.map((s, idx) => (
                      <li key={idx}>• {s}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <p className="flex items-start gap-2 text-xs text-slate-500">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{evaluation.nlpMetrics.methodologyNote}</span>
              </p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
