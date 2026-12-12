import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Briefcase,
  CheckCircle2,
  FileText,
  Info,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../api';
import type { JobDescriptionMatchResult, ResumeRecord } from '../types';

interface ResumeStudioViewProps {
  onStartInterviewWithResume: (resumeId: number, jdText?: string | null) => void;
}

const SAMPLE_JOB_DESCRIPTION = `Senior Software Engineer — Platform & AI Systems
We are seeking an engineer to design scalable backend APIs, distributed data pipelines, and LLM-powered developer workflows.
Responsibilities:
- Architect reliable REST/GraphQL services in Python or TypeScript/Node.js backed by PostgreSQL or SQLite.
- Optimize latency, observability, automated testing, and CI/CD deployments in cloud environments.
- Collaborate across product and ML teams to integrate structured AI evaluation and retrieval pipelines.
Requirements:
- 3+ years building production backend or full-stack web systems.
- Strong command of SQL indexing, caching, system design trade-offs, and security best practices.`;

export function ResumeStudioView({ onStartInterviewWithResume }: ResumeStudioViewProps) {
  const [resumes, setResumes] = useState<ResumeRecord[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [studioTab, setStudioTab] = useState<'diagnostics' | 'jd_match'>('diagnostics');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [analyzingId, setAnalyzingId] = useState<number | null>(null);
  const [showRawText, setShowRawText] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Job Description Match state
  const [jdMatches, setJdMatches] = useState<JobDescriptionMatchResult[]>([]);
  const [activeMatchId, setActiveMatchId] = useState<number | null>(null);
  const [loadingMatches, setLoadingMatches] = useState(false);
  const [matchingJd, setMatchingJd] = useState(false);
  const [targetTitle, setTargetTitle] = useState('');
  const [jdText, setJdText] = useState('');

  async function loadResumes() {
    setLoading(true);
    try {
      const res = await api.listResumes();
      setResumes(res.resumes);
      if (res.resumes.length > 0 && !selectedId) {
        setSelectedId(res.resumes[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load resumes.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadResumes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedResume = resumes.find((r) => r.id === selectedId) || resumes[0] || null;
  const activeMatch = jdMatches.find((m) => m.id === activeMatchId) || jdMatches[0] || null;

  useEffect(() => {
    if (!selectedResume) {
      setJdMatches([]);
      setActiveMatchId(null);
      return;
    }
    let active = true;
    setLoadingMatches(true);
    api
      .listJdMatches(selectedResume.id)
      .then((res) => {
        if (!active) return;
        setJdMatches(res.matches);
        setActiveMatchId(res.matches[0]?.id ?? null);
      })
      .catch(() => {
        if (active) setJdMatches([]);
      })
      .finally(() => {
        if (active) setLoadingMatches(false);
      });
    return () => {
      active = false;
    };
  }, [selectedResume?.id]);

  async function handleAnalyzeJdMatch() {
    if (!selectedResume) return;
    setError(null);
    setNotice(null);
    setMatchingJd(true);
    try {
      const res = await api.matchJobDescription(selectedResume.id, {
        targetTitle: targetTitle.trim() || 'Target Role',
        jdText: jdText.trim(),
      });
      setJdMatches((prev) => [res.match, ...prev]);
      setActiveMatchId(res.match.id);
      setNotice(`Job description match completed for "${res.match.targetTitle}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze job description match.');
    } finally {
      setMatchingJd(false);
    }
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setNotice(null);
    setUploading(true);

    try {
      const res = await api.uploadResume(file);
      setResumes((prev) => [res.resume, ...prev]);
      setSelectedId(res.resume.id);
      if (res.analysisError) {
        setError(`Resume uploaded and parsed, but AI analysis failed: ${res.analysisError}`);
      } else {
        setNotice(`Uploaded and analyzed "${res.resume.fileName}".`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload resume.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleLoadSample(sampleKey: 'python_ml' | 'web_dev') {
    setError(null);
    setNotice(null);
    setUploading(true);
    try {
      const res = await api.loadSampleResume(sampleKey);
      setResumes((prev) => [res.resume, ...prev]);
      setSelectedId(res.resume.id);
      if (res.analysisError) {
        setError(`Sample resume loaded, but AI analysis failed: ${res.analysisError}`);
      } else {
        setNotice(`Loaded and analyzed sample resume "${res.resume.fileName}".`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sample resume.');
    } finally {
      setUploading(false);
    }
  }

  async function handleReanalyze(resumeId: number) {
    setError(null);
    setNotice(null);
    setAnalyzingId(resumeId);
    try {
      const res = await api.analyzeResume(resumeId);
      setResumes((prev) =>
        prev.map((r) =>
          r.id === resumeId
            ? { ...r, analysis: res.analysis, analyzedAt: res.analyzedAt }
            : r
        )
      );
      setNotice('AI resume analysis refreshed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI analysis failed.');
    } finally {
      setAnalyzingId(null);
    }
  }

  async function handleDelete(resumeId: number) {
    setError(null);
    setNotice(null);
    try {
      await api.deleteResume(resumeId);
      const remaining = resumes.filter((r) => r.id !== resumeId);
      setResumes(remaining);
      if (selectedId === resumeId) {
        setSelectedId(remaining[0]?.id ?? null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete resume.');
    }
  }

  function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  return (
    <div className="space-y-6">
      {/* Upload & Sample Action Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Upload or Replace Resume
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Supports PDF and DOCX files up to 5 MB. Text is extracted locally and analyzed via
              Gemini AI to power personalized interview questions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={handleFileChange}
              className="hidden"
              id="resume-file-input"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {uploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              {uploading ? 'Processing Resume...' : 'Upload PDF / DOCX'}
            </button>

            <button
              type="button"
              disabled={uploading}
              onClick={() => handleLoadSample('python_ml')}
              className="px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Load Sample ML Resume
            </button>

            <button
              type="button"
              disabled={uploading}
              onClick={() => handleLoadSample('web_dev')}
              className="px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Load Sample Web Resume
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-800"
          >
            {error}
          </div>
        )}
        {notice && (
          <div className="mt-4 p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-800">
            {notice}
          </div>
        )}
      </section>

      {loading ? (
        <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : resumes.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <FileText className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h3 className="font-display text-base font-semibold text-slate-900 mb-1">
            No resumes uploaded yet
          </h3>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Upload your PDF or DOCX resume above, or load one of our sample resumes to inspect the
            skill extraction, compatibility scoring, and project improvement suggestions.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Uploaded Resumes List */}
          <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Uploaded Resumes ({resumes.length})
              </h3>
            </div>
            <div className="divide-y divide-slate-200">
              {resumes.map((r) => {
                const isSelected = selectedResume?.id === r.id;
                return (
                  <div
                    key={r.id}
                    className={`p-4 transition-colors ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedId(r.id)}
                        className="text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {r.fileName}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {r.fileType} · {formatBytes(r.fileSize)} ·{' '}
                          {r.createdAt.slice(0, 10)}
                        </p>
                        <p className="text-xs font-medium text-blue-700 mt-1 tabular-nums">
                          {r.analysis
                            ? `Estimated Score: ${r.analysis.estimatedScore}/100`
                            : 'Pending AI analysis'}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(r.id)}
                        aria-label={`Delete ${r.fileName}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Analysis Report & JD Match Panel */}
          {selectedResume && (
            <div className="lg:col-span-8 space-y-6">
              <section className="bg-white border border-slate-200 rounded-xl p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      {selectedResume.fileType} · {formatBytes(selectedResume.fileSize)}
                    </p>
                    <h3 className="font-display text-lg font-bold text-slate-950 mt-0.5">
                      {selectedResume.analysis?.candidateName || selectedResume.fileName}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={analyzingId === selectedResume.id}
                      onClick={() => handleReanalyze(selectedResume.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:border-slate-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          analyzingId === selectedResume.id ? 'animate-spin' : ''
                        }`}
                      />
                      {selectedResume.analysis ? 'Re-run AI Analysis' : 'Run AI Analysis'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onStartInterviewWithResume(selectedResume.id)}
                      className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Interview Using This Resume
                    </button>
                  </div>
                </div>

                {/* Sub-navigation Tabs */}
                <div className="flex items-center gap-6 border-b border-slate-200 pt-1">
                  <button
                    type="button"
                    onClick={() => setStudioTab('diagnostics')}
                    className={`py-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                      studioTab === 'diagnostics'
                        ? 'border-blue-700 text-blue-700'
                        : 'border-transparent text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    Resume Diagnostics
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudioTab('jd_match')}
                    className={`inline-flex items-center gap-1.5 py-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                      studioTab === 'jd_match'
                        ? 'border-blue-700 text-blue-700'
                        : 'border-transparent text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <Briefcase className="w-3.5 h-3.5" />
                    Job Description Match ({jdMatches.length})
                  </button>
                </div>

                {studioTab === 'jd_match' ? (
                  <div className="pt-5 space-y-6">
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-semibold text-slate-900">
                            Compare Against Target Job Description
                          </h4>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Combines TF-IDF lexical alignment with Gemini semantic fit, gap
                            detection, and tailored bullet rewrites.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setTargetTitle('Senior Software Engineer — Platform & AI Systems');
                            setJdText(SAMPLE_JOB_DESCRIPTION);
                          }}
                          className="text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap cursor-pointer"
                        >
                          Insert Sample JD
                        </button>
                      </div>

                      <div>
                        <label
                          htmlFor="jd-target-title"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          Target Role / Posting Title
                        </label>
                        <input
                          id="jd-target-title"
                          type="text"
                          value={targetTitle}
                          onChange={(e) => setTargetTitle(e.target.value)}
                          placeholder="e.g. Backend Engineer — Payments Platform"
                          className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="jd-posting-text"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          Job Description Text
                        </label>
                        <textarea
                          id="jd-posting-text"
                          rows={5}
                          value={jdText}
                          onChange={(e) => setJdText(e.target.value)}
                          placeholder="Paste the full job responsibilities and requirements (minimum 40 characters)..."
                          className="w-full p-3.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 leading-relaxed"
                        />
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={matchingJd || jdText.trim().length < 40}
                          onClick={handleAnalyzeJdMatch}
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {matchingJd && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          {matchingJd ? 'Analyzing JD Match...' : 'Analyze Job Match'}
                        </button>
                      </div>
                    </div>

                    {loadingMatches ? (
                      <div className="h-32 bg-slate-50 border border-slate-200 rounded-lg animate-pulse" />
                    ) : activeMatch ? (
                      <div className="pt-5 border-t border-slate-200 space-y-5">
                        {jdMatches.length > 1 && (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-medium text-slate-500">
                              Saved analyses:
                            </span>
                            {jdMatches.map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => setActiveMatchId(m.id)}
                                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                                  activeMatch.id === m.id
                                    ? 'bg-blue-50 border-blue-700 text-blue-800'
                                    : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                                }`}
                              >
                                {m.targetTitle} ({m.overallFitScore}%)
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <div>
                            <p className="text-xs font-medium text-slate-500">
                              Matched Posting · {activeMatch.createdAt.slice(0, 10)}
                            </p>
                            <h4 className="font-display text-base font-bold text-slate-950 mt-0.5">
                              {activeMatch.targetTitle}
                            </h4>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              onStartInterviewWithResume(selectedResume.id, activeMatch.jdText)
                            }
                            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Practice Interview for This JD
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 border border-slate-200 rounded-lg bg-slate-50 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                          <div className="p-4">
                            <p className="text-xs font-medium text-slate-500">
                              Gemini Semantic Fit Score
                            </p>
                            <p className="font-mono text-3xl font-bold text-blue-700 mt-1 tabular-nums">
                              {activeMatch.overallFitScore}%
                            </p>
                          </div>
                          <div className="p-4">
                            <p className="text-xs font-medium text-slate-500">
                              TF-IDF Lexical Alignment
                            </p>
                            <p className="font-mono text-3xl font-bold text-slate-950 mt-1 tabular-nums">
                              {activeMatch.tfidfLexicalScore}%
                            </p>
                          </div>
                        </div>

                        <div>
                          <h5 className="text-xs font-semibold text-slate-900 mb-1.5">
                            Fit Assessment
                          </h5>
                          <p className="text-sm text-slate-700 leading-relaxed">
                            {activeMatch.summaryAssessment}
                          </p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-200">
                          <div>
                            <h5 className="text-xs font-semibold text-emerald-800 mb-2">
                              Matched Skills & Keywords
                            </h5>
                            <ul className="space-y-1.5 text-sm text-slate-700">
                              {activeMatch.matchedSkills.length > 0 ? (
                                activeMatch.matchedSkills.map((skill, idx) => (
                                  <li key={idx} className="flex items-start gap-2">
                                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                                    <span>{skill}</span>
                                  </li>
                                ))
                              ) : (
                                <li className="text-slate-500">No direct keyword overlap detected.</li>
                              )}
                            </ul>
                          </div>

                          <div>
                            <h5 className="text-xs font-semibold text-amber-800 mb-2">
                              Missing or Unproven Requirements
                            </h5>
                            <ul className="space-y-1.5 text-sm text-slate-700">
                              {activeMatch.missingSkills.length > 0 ? (
                                activeMatch.missingSkills.map((skill, idx) => (
                                  <li key={idx}>• {skill}</li>
                                ))
                              ) : (
                                <li className="text-slate-500">No major skill gaps detected.</li>
                              )}
                            </ul>
                          </div>
                        </div>

                        {activeMatch.tailoredBulletSuggestions.length > 0 && (
                          <div className="pt-4 border-t border-slate-200">
                            <h5 className="text-xs font-semibold text-slate-900 mb-3">
                              Tailored Resume Bullet Rewrites
                            </h5>
                            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                              {activeMatch.tailoredBulletSuggestions.map((item, idx) => (
                                <div key={idx} className="p-4">
                                  <p className="text-xs font-semibold text-slate-500 mb-1">
                                    Focus: {item.originalFocus}
                                  </p>
                                  <p className="text-sm text-slate-800 leading-relaxed">
                                    {item.improvedBullet}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {activeMatch.preparationFocus.length > 0 && (
                          <div className="pt-4 border-t border-slate-200">
                            <h5 className="text-xs font-semibold text-slate-900 mb-2">
                              Recommended Interview Preparation Focus
                            </h5>
                            <ul className="space-y-1.5 text-sm text-slate-700">
                              {activeMatch.preparationFocus.map((topic, idx) => (
                                <li key={idx}>• {topic}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="p-6 text-center bg-slate-50 border border-slate-200 rounded-lg">
                        <p className="text-sm text-slate-600">
                          Paste a job description above to measure resume fit and unlock
                          JD-tailored interview practice.
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <>

                {!selectedResume.analysis ? (
                  <div className="py-8 text-center">
                    <p className="text-sm text-slate-600 mb-4">
                      Text was extracted successfully, but AI analysis has not completed for this
                      resume yet.
                    </p>
                    <button
                      type="button"
                      disabled={analyzingId === selectedResume.id}
                      onClick={() => handleReanalyze(selectedResume.id)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                    >
                      {analyzingId === selectedResume.id && (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      )}
                      Analyze Resume with Gemini AI
                    </button>
                  </div>
                ) : (
                  <div className="pt-5 space-y-6">
                    {/* Score + Disclaimer */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center p-5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="sm:col-span-4">
                        <p className="text-xs font-medium text-slate-500">
                          AI Resume Readiness Estimate
                        </p>
                        <p className="font-mono text-4xl font-bold text-slate-950 mt-1 tabular-nums">
                          {selectedResume.analysis.estimatedScore}
                          <span className="text-lg font-normal text-slate-400">/100</span>
                        </p>
                      </div>
                      <div className="sm:col-span-8 flex items-start gap-2.5 text-xs text-slate-600 leading-relaxed">
                        <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                        <p>{selectedResume.analysis.scoreDisclaimer}</p>
                      </div>
                    </div>

                    <div>
                      <h4 className="text-xs font-semibold text-slate-500 mb-1.5">
                        Profile Summary
                      </h4>
                      <p className="text-sm text-slate-700 leading-relaxed">
                        {selectedResume.analysis.summary}
                      </p>
                    </div>

                    {/* Extracted Skills Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
                      <div>
                        <h4 className="text-xs font-semibold text-slate-900 mb-2">
                          Programming Languages
                        </h4>
                        <p className="text-sm text-slate-700">
                          {selectedResume.analysis.technicalSkills.languages.length > 0
                            ? selectedResume.analysis.technicalSkills.languages.join(' · ')
                            : 'None identified'}
                        </p>
                      </div>
                      <div>
                        <h4 className="text-xs font-semibold text-slate-900 mb-2">
                          Frameworks & Libraries
                        </h4>
                        <p className="text-sm text-slate-700">
                          {selectedResume.analysis.technicalSkills.frameworks.length > 0
                            ? selectedResume.analysis.technicalSkills.frameworks.join(' · ')
                            : 'None identified'}
                        </p>
                      </div>
                      <div>
                        <h4 className="text-xs font-semibold text-slate-900 mb-2">
                          Tools & Platforms
                        </h4>
                        <p className="text-sm text-slate-700">
                          {selectedResume.analysis.technicalSkills.tools.length > 0
                            ? selectedResume.analysis.technicalSkills.tools.join(' · ')
                            : 'None identified'}
                        </p>
                      </div>
                      <div>
                        <h4 className="text-xs font-semibold text-slate-900 mb-2">
                          Soft Skills
                        </h4>
                        <p className="text-sm text-slate-700">
                          {selectedResume.analysis.softSkills.length > 0
                            ? selectedResume.analysis.softSkills.join(' · ')
                            : 'None explicitly listed'}
                        </p>
                      </div>
                    </div>

                    {/* Education, Experience, Certifications */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-200">
                      <div>
                        <h4 className="text-xs font-semibold text-slate-900 mb-2">
                          Education
                        </h4>
                        <ul className="space-y-1.5 text-sm text-slate-700">
                          {selectedResume.analysis.education.length > 0 ? (
                            selectedResume.analysis.education.map((item, i) => (
                              <li key={i}>• {item}</li>
                            ))
                          ) : (
                            <li className="text-slate-500">Not listed</li>
                          )}
                        </ul>
                      </div>
                      <div>
                        <h4 className="text-xs font-semibold text-slate-900 mb-2">
                          Certifications
                        </h4>
                        <ul className="space-y-1.5 text-sm text-slate-700">
                          {selectedResume.analysis.certifications.length > 0 ? (
                            selectedResume.analysis.certifications.map((item, i) => (
                              <li key={i}>• {item}</li>
                            ))
                          ) : (
                            <li className="text-slate-500">No certifications detected</li>
                          )}
                        </ul>
                      </div>
                      <div>
                        <h4 className="text-xs font-semibold text-slate-900 mb-2">
                          Internships
                        </h4>
                        <ul className="space-y-1.5 text-sm text-slate-700">
                          {selectedResume.analysis.internships.length > 0 ? (
                            selectedResume.analysis.internships.map((item, i) => (
                              <li key={i}>• {item}</li>
                            ))
                          ) : (
                            <li className="text-slate-500">No internships detected</li>
                          )}
                        </ul>
                      </div>
                      <div>
                        <h4 className="text-xs font-semibold text-slate-900 mb-2">
                          Work Experience
                        </h4>
                        <ul className="space-y-1.5 text-sm text-slate-700">
                          {selectedResume.analysis.workExperience.length > 0 ? (
                            selectedResume.analysis.workExperience.map((item, i) => (
                              <li key={i}>• {item}</li>
                            ))
                          ) : (
                            <li className="text-slate-500">No full-time experience detected</li>
                          )}
                        </ul>
                      </div>
                    </div>

                    {/* Projects */}
                    <div className="pt-4 border-t border-slate-200">
                      <h4 className="text-xs font-semibold text-slate-900 mb-3">
                        Extracted Projects
                      </h4>
                      {selectedResume.analysis.projects.length > 0 ? (
                        <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                          {selectedResume.analysis.projects.map((proj, idx) => (
                            <div key={idx} className="p-4">
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <p className="text-sm font-semibold text-slate-900">
                                  {proj.title}
                                </p>
                                <p className="text-xs text-slate-500">
                                  {proj.technologies.join(', ')}
                                </p>
                              </div>
                              <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                                {proj.description}
                              </p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-sm text-slate-500">No dedicated project section found.</p>
                      )}
                    </div>

                    {/* Diagnostics & Recommendations */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-200">
                      <div>
                        <h4 className="text-xs font-semibold text-emerald-800 mb-2">
                          Identified Strengths
                        </h4>
                        <ul className="space-y-1.5 text-sm text-slate-700">
                          {selectedResume.analysis.strengths.map((s, i) => (
                            <li key={i}>• {s}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <h4 className="text-xs font-semibold text-amber-800 mb-2">
                          Missing or Weak Sections
                        </h4>
                        <ul className="space-y-1.5 text-sm text-slate-700">
                          {selectedResume.analysis.missingSections.length > 0 ? (
                            selectedResume.analysis.missingSections.map((m, i) => (
                              <li key={i}>• {m}</li>
                            ))
                          ) : (
                            <li>• Core resume sections are present.</li>
                          )}
                        </ul>
                      </div>
                      <div>
                        <h4 className="text-xs font-semibold text-slate-900 mb-2">
                          Skill Recommendations
                        </h4>
                        <ul className="space-y-1.5 text-sm text-slate-700">
                          {selectedResume.analysis.skillRecommendations.map((rec, i) => (
                            <li key={i}>• {rec}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <h4 className="text-xs font-semibold text-slate-900 mb-2">
                          Project Description Improvements
                        </h4>
                        <ul className="space-y-1.5 text-sm text-slate-700">
                          {selectedResume.analysis.projectSuggestions.map((sug, i) => (
                            <li key={i}>• {sug}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {/* Job-Role Compatibility */}
                    <div className="pt-4 border-t border-slate-200">
                      <h4 className="text-xs font-semibold text-slate-900 mb-3">
                        Job-Role Compatibility Analysis
                      </h4>
                      <div className="border border-slate-200 rounded-lg overflow-hidden">
                        <table className="w-full text-left border-collapse text-sm">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                              <th className="py-2.5 px-4">Target Role</th>
                              <th className="py-2.5 px-4 text-right">Fit</th>
                              <th className="py-2.5 px-4">Assessment</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {selectedResume.analysis.roleCompatibility.map((rc) => (
                              <tr key={rc.role}>
                                <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                                  {rc.role}
                                </td>
                                <td className="py-3 px-4 text-right font-mono font-semibold text-blue-700 tabular-nums whitespace-nowrap">
                                  {rc.matchScore}%
                                </td>
                                <td className="py-3 px-4 text-slate-600">{rc.rationale}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {/* Raw Text Toggle */}
                <div className="mt-6 pt-4 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setShowRawText((v) => !v)}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-950 cursor-pointer"
                  >
                    {showRawText ? 'Hide Extracted Raw Text' : 'Inspect Extracted Raw Text'}
                  </button>
                  {showRawText && (
                    <pre className="mt-3 p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono text-slate-700 whitespace-pre-wrap max-h-72 overflow-y-auto">
                      {selectedResume.extractedText}
                    </pre>
                  )}
                </div>
                  </>
                )}
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
