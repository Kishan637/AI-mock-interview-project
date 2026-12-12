import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, FileText, Mic } from 'lucide-react';
import { api } from '../api';
import type { DashboardStats } from '../types';

interface DashboardViewProps {
  onGoResume: () => void;
  onGoInterview: () => void;
  onGoHistory: () => void;
}

export function DashboardView({
  onGoResume,
  onGoInterview,
  onGoHistory,
}: DashboardViewProps) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getDashboardStats()
      .then((res) => {
        if (active) setStats(res.stats);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load stats.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="p-6 space-y-2 animate-pulse">
              <div className="h-3 w-24 bg-slate-200 rounded" />
              <div className="h-7 w-16 bg-slate-200 rounded" />
              <div className="h-3 w-32 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
        <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div className="p-6 bg-white border border-red-200 rounded-xl text-sm text-red-700">
        {error || 'Dashboard metrics unavailable.'}
      </div>
    );
  }

  const hasSessions = stats.completedInterviews > 0;
  const rubricData = [
    { dimension: 'Technical', score: stats.rubricAverages.technicalCorrectness },
    { dimension: 'Relevance', score: stats.rubricAverages.relevanceScore },
    { dimension: 'Completeness', score: stats.rubricAverages.completenessScore },
    { dimension: 'Clarity', score: stats.rubricAverages.explanationQuality },
    { dimension: 'Keywords', score: stats.rubricAverages.keywordCoverage },
  ];

  return (
    <div className="space-y-8">
      {/* KPI Metric Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-6">
          <p className="text-xs font-medium text-slate-500">Average Interview Score</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-slate-950 tabular-nums">
            {hasSessions ? `${stats.averageInterviewScore}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {stats.completedInterviews} completed{' '}
            {stats.completedInterviews === 1 ? 'session' : 'sessions'}
          </p>
        </div>

        <div className="p-6">
          <p className="text-xs font-medium text-slate-500">Latest Resume Estimate</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-slate-950 tabular-nums">
            {stats.latestResumeScore !== null ? `${stats.latestResumeScore}/100` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 truncate">
            {stats.latestResumeFileName || 'No resume uploaded yet'}
          </p>
        </div>

        <div className="p-6">
          <p className="text-xs font-medium text-slate-500">Questions Answered</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-slate-950 tabular-nums">
            {stats.totalQuestionsAnswered}
          </p>
          <p className="mt-1 text-xs text-slate-500">Evaluated via AI + TF-IDF</p>
        </div>

        <div className="p-6">
          <p className="text-xs font-medium text-slate-500">Tech / Communication</p>
          <p className="mt-2 font-mono text-3xl font-semibold text-slate-950 tabular-nums">
            {hasSessions
              ? `${stats.averageTechnicalScore}% / ${stats.averageCommunicationScore}%`
              : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">Technical accuracy vs clarity</p>
        </div>
      </div>

      {/* Empty State or Charts */}
      {!hasSessions ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <h2 className="font-display text-xl font-bold text-slate-900 mb-2">
            Your performance analytics will appear here
          </h2>
          <p className="text-sm text-slate-600 max-w-lg mx-auto mb-6 leading-relaxed">
            Upload your resume for AI diagnostics or launch your first mock interview session.
            Completed interviews populate your score progression, category breakdown, and tailored
            learning recommendations.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onGoResume}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:border-slate-400 rounded-lg transition-colors cursor-pointer"
            >
              <FileText className="w-4 h-4 text-blue-700" />
              Upload or Load Sample Resume
            </button>
            <button
              type="button"
              onClick={onGoInterview}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
            >
              <Mic className="w-4 h-4" />
              Start First Mock Interview
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Score Trend */}
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center justify-between gap-4 mb-6">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    Interview Score Progression
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Overall vs technical performance across completed sessions
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onGoHistory}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                >
                  Full History
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={stats.scoreTrend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748b' }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#64748b' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="overallScore"
                      name="Overall Score"
                      stroke="#1d4ed8"
                      fill="#dbeafe"
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="technicalScore"
                      name="Technical Score"
                      stroke="#0f766e"
                      fill="#ccfbf1"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Category Breakdown */}
            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
              <div className="mb-6">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Average Score by Category
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Performance across question types answered so far
                </p>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={stats.categoryBreakdown}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 16, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis
                      type="category"
                      dataKey="category"
                      width={96}
                      tick={{ fontSize: 11, fill: '#334155' }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="averageScore" name="Avg Score (%)" fill="#1d4ed8" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Competency Rubric Radar + Numeric Profile */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
              <div className="mb-4">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Competency Rubric Profile
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Aggregate balance across technical accuracy, relevance, completeness, clarity,
                  and keyword coverage
                </p>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart cx="50%" cy="50%" outerRadius="74%" data={rubricData}>
                    <PolarGrid stroke="#e2e8f0" />
                    <PolarAngleAxis
                      dataKey="dimension"
                      tick={{ fontSize: 12, fill: '#334155', fontWeight: 500 }}
                    />
                    <PolarRadiusAxis
                      angle={90}
                      domain={[0, 100]}
                      tick={{ fontSize: 10, fill: '#64748b' }}
                    />
                    <Radar
                      name="Avg Rubric Score (%)"
                      dataKey="score"
                      stroke="#1d4ed8"
                      fill="#1d4ed8"
                      fillOpacity={0.18}
                      strokeWidth={2}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Rubric Dimension Breakdown
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Mean percentage across all {stats.totalQuestionsAnswered} evaluated responses
                </p>
              </div>

              <div className="mt-5 divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {[
                  {
                    label: 'Technical Correctness',
                    desc: 'Accuracy of core concepts and edge-case reasoning',
                    value: stats.rubricAverages.technicalCorrectness,
                  },
                  {
                    label: 'Answer Relevance',
                    desc: 'Direct alignment with the question prompt',
                    value: stats.rubricAverages.relevanceScore,
                  },
                  {
                    label: 'Completeness',
                    desc: 'Depth of coverage across expected sub-topics',
                    value: stats.rubricAverages.completenessScore,
                  },
                  {
                    label: 'Explanation Clarity',
                    desc: 'Structure, conciseness, and communication flow',
                    value: stats.rubricAverages.explanationQuality,
                  },
                  {
                    label: 'Keyword Coverage',
                    desc: 'Expected terminology alignment via NLP matching',
                    value: stats.rubricAverages.keywordCoverage,
                  },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="px-4 py-3 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{row.label}</p>
                      <p className="text-xs text-slate-500 truncate">{row.desc}</p>
                    </div>
                    <p className="font-mono text-base font-bold text-blue-700 tabular-nums shrink-0">
                      {row.value}%
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Latest Synthesis */}
          <div className="grid grid-cols-1 md:grid-cols-3 bg-white border border-slate-200 rounded-xl divide-y md:divide-y-0 md:divide-x divide-slate-200">
            <div className="p-6">
              <h3 className="font-display text-sm font-semibold text-slate-900 mb-3">
                Recent Strengths
              </h3>
              {stats.recentStrengths.length > 0 ? (
                <ul className="space-y-2 text-sm text-slate-600">
                  {stats.recentStrengths.slice(0, 4).map((item, idx) => (
                    <li key={idx} className="leading-relaxed">
                      • {item}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">Complete an interview to populate strengths.</p>
              )}
            </div>

            <div className="p-6">
              <h3 className="font-display text-sm font-semibold text-slate-900 mb-3">
                Areas to Strengthen
              </h3>
              {stats.recentWeaknesses.length > 0 ? (
                <ul className="space-y-2 text-sm text-slate-600">
                  {stats.recentWeaknesses.slice(0, 4).map((item, idx) => (
                    <li key={idx} className="leading-relaxed">
                      • {item}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">Complete an interview to identify gaps.</p>
              )}
            </div>

            <div className="p-6">
              <h3 className="font-display text-sm font-semibold text-slate-900 mb-3">
                Recommended Study Topics
              </h3>
              {stats.topRecommendations.length > 0 ? (
                <ul className="space-y-2 text-sm text-slate-600">
                  {stats.topRecommendations.slice(0, 4).map((item, idx) => (
                    <li key={idx} className="leading-relaxed">
                      • {item}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">Recommendations appear after feedback.</p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
