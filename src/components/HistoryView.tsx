import { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Search } from 'lucide-react';
import { api } from '../api';
import type { InterviewSession, JobRole } from '../types';
import { ResultsReportView } from './ResultsReportView';

interface HistoryItem extends InterviewSession {
  answeredCount: number;
}

interface HistoryViewProps {
  onResumeInterview: (interviewId: number) => void;
  onStartNewInterview: () => void;
}

export function HistoryView({
  onResumeInterview,
  onStartNewInterview,
}: HistoryViewProps) {
  const [interviews, setInterviews] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedReport, setSelectedReport] = useState<InterviewSession | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  useEffect(() => {
    setLoading(true);
    api
      .listInterviews()
      .then((res) => setInterviews(res.interviews))
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Unable to load interview history.')
      )
      .finally(() => setLoading(false));
  }, []);

  async function openReport(interviewId: number) {
    setLoadingReport(true);
    setError(null);
    try {
      const res = await api.getInterview(interviewId);
      setSelectedReport(res.interview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load interview report.');
    } finally {
      setLoadingReport(false);
    }
  }

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return interviews.filter((item) => {
      if (roleFilter !== 'ALL' && item.jobRole !== roleFilter) return false;
      if (
        q &&
        !item.jobRole.toLowerCase().includes(q) &&
        !item.difficulty.toLowerCase().includes(q) &&
        !item.createdAt.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [interviews, roleFilter, searchQuery]);

  const completedChartData = useMemo(() => {
    return [...interviews]
      .filter((i) => i.status === 'completed' && i.overallScore !== null)
      .reverse()
      .map((item, idx) => ({
        session: `#${idx + 1}`,
        date: (item.completedAt || item.createdAt).slice(0, 10),
        role: item.jobRole,
        overallScore: item.overallScore || 0,
        technicalScore: item.technicalScore || 0,
        communicationScore: item.communicationScore || 0,
      }));
  }, [interviews]);

  const uniqueRoles = useMemo(() => {
    const set = new Set<JobRole>();
    interviews.forEach((i) => set.add(i.jobRole));
    return Array.from(set);
  }, [interviews]);

  if (selectedReport) {
    return (
      <ResultsReportView
        interview={selectedReport}
        onBack={() => setSelectedReport(null)}
        backLabel="Back to History"
        onStartAnother={onStartNewInterview}
      />
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-800"
        >
          {error}
        </div>
      )}

      {completedChartData.length >= 2 && (
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Score Comparison Over Time
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Compare overall, technical, and communication trajectories across sessions
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={completedChartData} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="session" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#64748b' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="overallScore"
                  name="Overall"
                  stroke="#1d4ed8"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="technicalScore"
                  name="Technical"
                  stroke="#0f766e"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="communicationScore"
                  name="Communication"
                  stroke="#d97706"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by role, difficulty, or date..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setRoleFilter('ALL')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                roleFilter === 'ALL'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Roles
            </button>
            {uniqueRoles.map((role) => (
              <button
                key={role}
                type="button"
                onClick={() => setRoleFilter(role)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  roleFilter === role
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {role}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading interview history...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <h3 className="font-display text-base font-semibold text-slate-900 mb-1">
              {interviews.length === 0
                ? 'No interviews recorded yet'
                : 'No interviews match your filter'}
            </h3>
            <p className="text-sm text-slate-600 mb-5">
              {interviews.length === 0
                ? 'Start your first AI mock interview to begin tracking scores and detailed feedback.'
                : 'Adjust your search query or role filter above.'}
            </p>
            {interviews.length === 0 && (
              <button
                type="button"
                onClick={onStartNewInterview}
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
              >
                Start First Interview
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-5">Date</th>
                  <th className="py-3 px-5">Job Role</th>
                  <th className="py-3 px-5">Difficulty</th>
                  <th className="py-3 px-5 text-right">Answered</th>
                  <th className="py-3 px-5 text-right">Overall</th>
                  <th className="py-3 px-5 text-right">Technical</th>
                  <th className="py-3 px-5">Status</th>
                  <th className="py-3 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-5 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {(item.completedAt || item.createdAt).slice(0, 10)}
                    </td>
                    <td className="py-3.5 px-5 font-semibold text-slate-900 whitespace-nowrap">
                      {item.jobRole}
                    </td>
                    <td className="py-3.5 px-5 text-slate-600 whitespace-nowrap">
                      {item.difficulty}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono tabular-nums text-slate-700">
                      {item.answeredCount}/{item.targetQuestionCount}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono font-semibold tabular-nums text-slate-950">
                      {item.overallScore !== null ? `${item.overallScore}%` : '—'}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono tabular-nums text-slate-700">
                      {item.technicalScore !== null ? `${item.technicalScore}%` : '—'}
                    </td>
                    <td className="py-3.5 px-5 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          item.status === 'completed' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {item.status === 'completed' ? 'Completed' : 'In Progress'}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      {item.status === 'completed' ? (
                        <button
                          type="button"
                          disabled={loadingReport}
                          onClick={() => openReport(item.id)}
                          className="text-xs font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
                        >
                          View Report
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onResumeInterview(item.id)}
                          className="text-xs font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
                        >
                          Resume Session
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
