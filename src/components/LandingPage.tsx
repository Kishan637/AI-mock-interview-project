import { ArrowRight, FileText, Mic, BarChart3, CheckCircle2 } from 'lucide-react';
import { useState } from 'react';
import { PWAInstallButton } from './PWAInstallButton';

interface LandingPageProps {
  onNavigateAuth: (mode: 'login' | 'register') => void;
  isAuthenticated: boolean;
  onEnterWorkspace: () => void;
}

const ROLE_TRACKS = [
  {
    role: 'Python Developer',
    focus: 'Async I/O, OOP design, data structures, Flask/FastAPI APIs, testing.',
    levels: 'Beginner · Intermediate · Advanced',
  },
  {
    role: 'Java Developer',
    focus: 'JVM internals, concurrency, Spring Boot architecture, collections, SQL.',
    levels: 'Beginner · Intermediate · Advanced',
  },
  {
    role: 'Web Developer',
    focus: 'React state, TypeScript, accessibility, REST design, browser performance.',
    levels: 'Beginner · Intermediate · Advanced',
  },
  {
    role: 'AI/ML Engineer',
    focus: 'NLP pipelines, embeddings, model evaluation, overfitting, MLOps.',
    levels: 'Beginner · Intermediate · Advanced',
  },
  {
    role: 'Data Analyst',
    focus: 'SQL joins & window functions, hypothesis testing, KPI design, Pandas.',
    levels: 'Beginner · Intermediate · Advanced',
  },
  {
    role: 'Software Engineer',
    focus: 'Algorithms, system design trade-offs, debugging, behavioral STAR stories.',
    levels: 'Beginner · Intermediate · Advanced',
  },
];

export function LandingPage({
  onNavigateAuth,
  isAuthenticated,
  onEnterWorkspace,
}: LandingPageProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [resumeImgFailed, setResumeImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <img
              src="/src/assets/images/intervueprep_logo_mark_1795446039038.jpg"
              alt="IntervuePrep logo"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover border border-slate-200"
            />
            <span>IntervuePrep</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#workflow"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Workflow
            </a>
            <a
              href="#capabilities"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#roles"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Role Tracks
            </a>
            {!isAuthenticated && (
              <button
                type="button"
                onClick={() => onNavigateAuth('login')}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign In
              </button>
            )}
          </nav>

          <div className="shrink-0 flex items-center gap-3">
            <PWAInstallButton />
            {isAuthenticated ? (
              <button
                type="button"
                onClick={onEnterWorkspace}
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Workspace
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigateAuth('register')}
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Start Free Practice
              </button>
            )}
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-6 pt-12 pb-10 lg:pt-16 lg:pb-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium text-blue-700 tracking-wide mb-3">
                AI Mock Interview & Resume Diagnostics
              </p>
              <h1
                className="font-display font-bold tracking-tight text-slate-950 leading-[1.12] mb-5"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.35rem)', textWrap: 'balance' }}
              >
                Practice technical interviews grounded in your actual resume.
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-xl mb-8">
                Upload your PDF or DOCX resume to extract skills and project context, run
                role-specific text or voice interviews, and receive structured grading that
                combines Gemini conceptual review with TF-IDF cosine similarity analysis.
              </p>
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() =>
                    isAuthenticated ? onEnterWorkspace() : onNavigateAuth('register')
                  }
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isAuthenticated ? 'Go to Dashboard' : 'Create Candidate Account'}
                  <ArrowRight className="w-4 h-4" />
                </button>
                {!isAuthenticated && (
                  <button
                    type="button"
                    onClick={() => onNavigateAuth('login')}
                    className="px-5 py-3 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:border-slate-400 hover:text-slate-950 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Sign In
                  </button>
                )}
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[280px] rounded-xl overflow-hidden border border-slate-200 bg-slate-200">
                {!heroImgFailed ? (
                  <img
                    src="/src/assets/images/hero_interview_studio_1795100849965.jpg"
                    alt="Software engineer preparing for a technical interview at a clean desk"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-slate-100 text-slate-600">
                    <Mic className="w-10 h-10 mb-3 text-blue-700" />
                    <p className="text-sm font-medium">Technical Interview Preparation Studio</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Full-width 4-column summary bar below hero split */}
          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500 mb-1">Resume Formats</p>
              <p className="font-display text-lg font-semibold text-slate-900">PDF & DOCX</p>
              <p className="text-xs text-slate-600 mt-1">
                Automatic text extraction and section diagnostics
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500 mb-1">Role Coverage</p>
              <p className="font-display text-lg font-semibold text-slate-900">6 Tracks · 3 Levels</p>
              <p className="text-xs text-slate-600 mt-1">
                Beginner, Intermediate, and Advanced calibration
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500 mb-1">Answer Modes</p>
              <p className="font-display text-lg font-semibold text-slate-900">Text & Voice</p>
              <p className="text-xs text-slate-600 mt-1">
                Editable speech-to-text transcripts before grading
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500 mb-1">Evaluation Engine</p>
              <p className="font-display text-lg font-semibold text-slate-900">AI + TF-IDF NLP</p>
              <p className="text-xs text-slate-600 mt-1">
                Conceptual rubric paired with cosine similarity
              </p>
            </div>
          </div>
        </section>

        {/* Workflow & Capabilities */}
        <section id="workflow" className="border-t border-slate-200 bg-white py-16">
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl mb-12">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 mb-3">
                Four structured steps from resume upload to measurable interview readiness
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Every stage persists to your personal SQLite workspace so you can revisit feedback,
                compare scores over time, and target weak concepts deliberately.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
              <div className="lg:col-span-5">
                <div className="h-full min-h-[260px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                  {!resumeImgFailed ? (
                    <img
                      src="/src/assets/images/feature_resume_review_1795100849364.jpg"
                      alt="Printed engineering resume beside a laptop for structured review"
                      referrerPolicy="no-referrer"
                      onError={() => setResumeImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-8 text-slate-600">
                      <FileText className="w-10 h-10 mb-3 text-blue-700" />
                      <p className="text-sm font-medium">Structured Resume Diagnostics</p>
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="p-6 rounded-xl border border-slate-200 bg-slate-50/70">
                  <h3 className="font-display text-base font-semibold text-slate-900 mb-2">
                    01. Resume Parsing & Scoring
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Extract technical skills, soft skills, projects, and internships from PDF or
                    DOCX files, along with missing section alerts and project bullet improvements.
                  </p>
                </div>

                <div className="p-6 rounded-xl border border-slate-200 bg-slate-50/70">
                  <h3 className="font-display text-base font-semibold text-slate-900 mb-2">
                    02. Non-Repeating Question Generation
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Generate one question at a time across technical, project, resume, scenario, and
                    HR categories calibrated to your background and target difficulty.
                  </p>
                </div>

                <div className="p-6 rounded-xl border border-slate-200 bg-slate-50/70">
                  <h3 className="font-display text-base font-semibold text-slate-900 mb-2">
                    03. Voice & Text Interview Room
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Answer via keyboard or microphone speech-to-text, review and refine transcripts
                    before submitting, and track time with live session timers.
                  </p>
                </div>

                <div className="p-6 rounded-xl border border-slate-200 bg-slate-50/70">
                  <h3 className="font-display text-base font-semibold text-slate-900 mb-2">
                    04. Hybrid AI & NLP Grading
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Combine Gemini conceptual evaluation with TF-IDF cosine similarity and keyword
                    coverage—highlighting missing concepts and sample improved answers.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Mechanism-to-Outcome */}
        <section id="capabilities" className="border-t border-slate-200 bg-slate-50 py-16">
          <div className="max-w-7xl mx-auto px-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="p-6 bg-white rounded-xl border border-slate-200">
                <FileText className="w-5 h-5 text-blue-700 mb-4" />
                <h3 className="font-display text-base font-semibold text-slate-900 mb-2">
                  Transparent AI Score Estimates
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Every resume score includes clear rubric strengths, missing sections, and role
                  compatibility ratings—explicitly framed as preparation guidance rather than an
                  official hiring filter.
                </p>
              </div>
              <div className="p-6 bg-white rounded-xl border border-slate-200">
                <Mic className="w-5 h-5 text-blue-700 mb-4" />
                <h3 className="font-display text-base font-semibold text-slate-900 mb-2">
                  Editable Voice Dictation
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Speak naturally using Web Speech recognition, inspect the live transcription, fix
                  technical acronyms if needed, and submit when ready.
                </p>
              </div>
              <div className="p-6 bg-white rounded-xl border border-slate-200">
                <BarChart3 className="w-5 h-5 text-blue-700 mb-4" />
                <h3 className="font-display text-base font-semibold text-slate-900 mb-2">
                  Longitudinal Progress Charts
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Track technical accuracy, communication clarity, and category performance across
                  every completed session in your interview history.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Role Tracks Table */}
        <section id="roles" className="border-t border-slate-200 bg-white py-16">
          <div className="max-w-7xl mx-auto px-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-slate-950 mb-2">
                  Supported Role Tracks
                </h2>
                <p className="text-sm text-slate-600">
                  Built-in sample resumes are included in the workspace so you can test any track
                  immediately.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  isAuthenticated ? onEnterWorkspace() : onNavigateAuth('register')
                }
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                {isAuthenticated ? 'Select Track in Workspace' : 'Try With Sample Resume'}
              </button>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3.5 px-5">Target Role</th>
                      <th className="py-3.5 px-5">Core Assessment Areas</th>
                      <th className="py-3.5 px-5">Difficulty Calibration</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {ROLE_TRACKS.map((track) => (
                      <tr key={track.role} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-5 font-semibold text-slate-900 whitespace-nowrap">
                          {track.role}
                        </td>
                        <td className="py-3.5 px-5 text-slate-600">{track.focus}</td>
                        <td className="py-3.5 px-5 text-slate-500 text-xs whitespace-nowrap">
                          {track.levels}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-slate-50 py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <span className="font-display font-semibold text-slate-700">IntervuePrep</span>
          <span>AI-Powered Mock Interview & Resume Analysis Workspace</span>
        </div>
      </footer>
    </div>
  );
}
