import { useEffect, useState, type FormEvent } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Loader2, Search, Shield, Trash2, UserCheck, UserX } from 'lucide-react';
import { api } from '../api';
import type {
  AdminInterviewSummary,
  AdminOverview,
  AdminSettings,
  AdminUserSummary,
} from '../types';

interface AdminConsoleViewProps {
  currentUserId: number;
  onSettingsUpdated: () => void;
}

export function AdminConsoleView({
  currentUserId,
  onSettingsUpdated,
}: AdminConsoleViewProps) {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [interviews, setInterviews] = useState<AdminInterviewSummary[]>([]);
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [busyUserId, setBusyUserId] = useState<number | null>(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<number | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [ovRes, usersRes, intRes, setRes] = await Promise.all([
        api.getAdminOverview(),
        api.listAdminUsers(),
        api.listAdminInterviews(),
        api.getAdminSettings(),
      ]);
      setOverview(ovRes.overview);
      setUsers(usersRes.users);
      setInterviews(intRes.interviews);
      setSettings(setRes.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleToggleRole(u: AdminUserSummary) {
    setError(null);
    setNotice(null);
    setBusyUserId(u.id);
    try {
      const nextRole = u.role === 'admin' ? 'candidate' : 'admin';
      await api.updateAdminUser(u.id, { role: nextRole });
      setNotice(`Updated ${u.name}'s role to ${nextRole}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update user role.');
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleToggleActive(u: AdminUserSummary) {
    setError(null);
    setNotice(null);
    setBusyUserId(u.id);
    try {
      const nextActive = !u.isActive;
      await api.updateAdminUser(u.id, { isActive: nextActive });
      setNotice(`${u.name} has been ${nextActive ? 'reactivated' : 'deactivated'}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update account status.');
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleDeleteUser(userId: number) {
    setError(null);
    setNotice(null);
    setBusyUserId(userId);
    try {
      await api.deleteAdminUser(userId);
      setConfirmDeleteUserId(null);
      setNotice('User account and associated data removed.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete user.');
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleDeleteInterview(interviewId: number) {
    setError(null);
    setNotice(null);
    try {
      await api.deleteAdminInterview(interviewId);
      setInterviews((prev) => prev.filter((i) => i.id !== interviewId));
      setNotice('Interview record removed.');
      const ovRes = await api.getAdminOverview();
      setOverview(ovRes.overview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete interview.');
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setError(null);
    setNotice(null);
    setSavingSettings(true);
    try {
      const res = await api.updateAdminSettings(settings);
      setSettings(res.settings);
      onSettingsUpdated();
      setNotice('Platform settings updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSavingSettings(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
        <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  const filteredUsers = users.filter((u) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.targetRole.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-8">
      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-800"
        >
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}

      {/* Platform KPI Strip */}
      {overview && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 border border-slate-200 bg-white rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Registered Accounts</p>
            <p className="mt-1.5 font-mono text-2xl font-bold text-slate-950 tabular-nums">
              {overview.totalUsers}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {overview.activeUsers} active · {overview.adminCount} admin
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Uploaded Resumes</p>
            <p className="mt-1.5 font-mono text-2xl font-bold text-slate-950 tabular-nums">
              {overview.totalResumes}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">PDF & DOCX parsed</p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Mock Interviews</p>
            <p className="mt-1.5 font-mono text-2xl font-bold text-slate-950 tabular-nums">
              {overview.totalInterviews}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {overview.completedInterviews} completed
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Platform Avg Score</p>
            <p className="mt-1.5 font-mono text-2xl font-bold text-blue-700 tabular-nums">
              {overview.completedInterviews > 0 ? `${overview.averagePlatformScore}%` : '—'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">Across completed sessions</p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Avg Face Presence</p>
            <p className="mt-1.5 font-mono text-2xl font-bold text-teal-700 tabular-nums">
              {overview.averagePresenceScore !== null ? `${overview.averagePresenceScore}%` : '—'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">Camera coaching avg</p>
          </div>
        </div>
      )}

      {/* Role Distribution Chart + Platform Governance Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <div className="mb-5">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Interview Volume & Avg Score by Role
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Aggregate distribution across all candidate sessions
            </p>
          </div>

          {overview && overview.roleDistribution.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={overview.roleDistribution}
                  margin={{ top: 8, right: 12, left: -16, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="jobRole" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="sessions" name="Sessions" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="averageScore" name="Avg Score (%)" fill="#0f766e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500 bg-slate-50 rounded-lg border border-slate-200">
              No candidate interviews recorded yet.
            </div>
          )}
        </section>

        {settings && (
          <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
            <div className="mb-5">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Platform Controls & Policies
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Manage registration access, face communication coaching, and announcements
              </p>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-4">
              <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.allowCandidateRegistration}
                  onChange={(e) =>
                    setSettings({ ...settings, allowCandidateRegistration: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <div>
                  <span className="text-sm font-semibold text-slate-900 block">
                    Allow New Candidate Registration
                  </span>
                  <span className="text-xs text-slate-500">
                    When unchecked, only existing accounts can sign in.
                  </span>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.faceCoachingEnabled}
                  onChange={(e) =>
                    setSettings({ ...settings, faceCoachingEnabled: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <div>
                  <span className="text-sm font-semibold text-slate-900 block">
                    Enable Face Communication Camera Coaching
                  </span>
                  <span className="text-xs text-slate-500">
                    Allows candidates to enable live camera framing & Gemini visual presence checks.
                  </span>
                </div>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="admin-default-q"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Default Interview Questions
                  </label>
                  <select
                    id="admin-default-q"
                    value={settings.defaultQuestionCount}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        defaultQuestionCount: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  >
                    <option value={3}>3 Questions</option>
                    <option value={5}>5 Questions</option>
                    <option value={7}>7 Questions</option>
                    <option value={10}>10 Questions</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="admin-announcement"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Workspace Announcement (Optional)
                  </label>
                  <input
                    id="admin-announcement"
                    type="text"
                    maxLength={280}
                    value={settings.systemAnnouncement}
                    onChange={(e) =>
                      setSettings({ ...settings, systemAnnouncement: e.target.value })
                    }
                    placeholder="e.g. Campus mock drive opens Friday at 9 AM"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="pt-1 flex justify-end">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {savingSettings && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save Platform Settings
                </button>
              </div>
            </form>
          </section>
        )}
      </div>

      {/* Candidate & Admin User Directory */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              User Accounts & Role Access ({users.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Promote administrators, suspend access, or audit candidate progress
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, email, or role..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Candidate</th>
                <th className="py-3 px-4">Target Role</th>
                <th className="py-3 px-4">Access</th>
                <th className="py-3 px-4 text-right">Resumes</th>
                <th className="py-3 px-4 text-right">Interviews</th>
                <th className="py-3 px-4 text-right">Avg Score</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredUsers.map((u) => {
                const isSelf = u.id === currentUserId;
                const busy = busyUserId === u.id;
                return (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-slate-900">
                        {u.name} {isSelf ? '(You)' : ''}
                      </p>
                      <p className="text-xs text-slate-500">{u.email}</p>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {u.targetRole}
                    </td>
                    <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          u.role === 'admin' ? 'text-blue-700' : 'text-slate-700'
                        }`}
                      >
                        {u.role === 'admin' ? 'Admin' : 'Candidate'}
                      </span>
                      <span className="text-slate-300 mx-1.5">·</span>
                      <span className={u.isActive ? 'text-emerald-700' : 'text-red-700'}>
                        {u.isActive ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums">
                      {u.resumeCount}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums">
                      {u.completedCount}/{u.interviewCount}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {u.averageScore !== null ? `${u.averageScore}%` : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {!isSelf ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleRole(u)}
                            title={u.role === 'admin' ? 'Demote to Candidate' : 'Promote to Admin'}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:border-slate-400 rounded-md cursor-pointer"
                          >
                            <Shield className="w-3 h-3" />
                            {u.role === 'admin' ? 'Demote' : 'Make Admin'}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleActive(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:border-slate-400 rounded-md cursor-pointer"
                          >
                            {u.isActive ? (
                              <>
                                <UserX className="w-3 h-3 text-amber-700" />
                                Disable
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3 h-3 text-emerald-700" />
                                Enable
                              </>
                            )}
                          </button>
                          {confirmDeleteUserId === u.id ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteUser(u.id)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer"
                            >
                              Confirm
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeleteUserId(u.id)}
                              aria-label={`Delete ${u.name}`}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Current session</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Platform Interview Activity Log */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Recent Platform Interview Sessions ({interviews.length})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Latest candidate sessions including technical, communication, and face presence scores
          </p>
        </div>

        {interviews.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No interview sessions have been started yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Candidate</th>
                  <th className="py-3 px-4">Role & Tier</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Overall</th>
                  <th className="py-3 px-4 text-right">Tech / Comm</th>
                  <th className="py-3 px-4 text-right">Presence</th>
                  <th className="py-3 px-4 text-right">Date</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {interviews.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{item.candidateName}</p>
                      <p className="text-xs text-slate-500">{item.candidateEmail}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {item.jobRole} · {item.difficulty}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <span
                        className={
                          item.status === 'completed'
                            ? 'font-semibold text-emerald-700'
                            : 'font-semibold text-amber-700'
                        }
                      >
                        {item.status === 'completed' ? 'Completed' : 'In Progress'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-bold text-slate-950 tabular-nums">
                      {item.overallScore !== null ? `${item.overallScore}%` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {item.technicalScore !== null
                        ? `${item.technicalScore}% / ${item.communicationScore ?? 0}%`
                        : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-teal-700 tabular-nums">
                      {item.presenceScore !== null ? `${item.presenceScore}%` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {item.createdAt.slice(0, 10)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteInterview(item.id)}
                        aria-label={`Remove interview ${item.id}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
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
