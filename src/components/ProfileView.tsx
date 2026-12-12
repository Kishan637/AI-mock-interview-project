import { useState, type FormEvent } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { api } from '../api';
import type { JobRole, PublicAppSettings, User } from '../types';

const JOB_ROLES: JobRole[] = [
  'Python Developer',
  'Java Developer',
  'Web Developer',
  'AI/ML Engineer',
  'Data Analyst',
  'Software Engineer',
];

interface ProfileViewProps {
  user: User;
  publicSettings?: PublicAppSettings | null;
  onUserUpdated: (user: User) => void;
  onAdminClaimed?: () => void;
}

export function ProfileView({
  user,
  publicSettings,
  onUserUpdated,
  onAdminClaimed,
}: ProfileViewProps) {
  const [name, setName] = useState(user.name);
  const [targetRole, setTargetRole] = useState<JobRole>(
    (JOB_ROLES.includes(user.targetRole as JobRole)
      ? user.targetRole
      : 'Software Engineer') as JobRole
  );
  const [bio, setBio] = useState(user.bio || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Admin setup / claim state
  const [adminPasscode, setAdminPasscode] = useState('');
  const [claimingAdmin, setClaimingAdmin] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminNotice, setAdminNotice] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSavedNotice(null);
    setSaving(true);

    try {
      const res = await api.updateProfile({
        name,
        targetRole,
        bio,
        currentPassword: newPassword ? currentPassword : undefined,
        newPassword: newPassword || undefined,
      });
      onUserUpdated(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setSavedNotice('Profile settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handleClaimAdmin(e: FormEvent) {
    e.preventDefault();
    setAdminError(null);
    setAdminNotice(null);
    setClaimingAdmin(true);
    try {
      const res = await api.claimAdmin(adminPasscode);
      onUserUpdated(res.user);
      setAdminPasscode('');
      setAdminNotice('Administrator access unlocked. The Admin Console tab is now available.');
      onAdminClaimed?.();
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Unable to claim admin access.');
    } finally {
      setClaimingAdmin(false);
    }
  }

  const showAdminSetup =
    user.role !== 'admin' &&
    Boolean(publicSettings?.adminSetupAvailable || publicSettings?.passcodeConfigured);

  return (
    <div className="max-w-2xl space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
        <div className="pb-5 border-b border-slate-200 mb-6 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-950">
              Account & Candidate Profile
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Signed in as {user.email} · Member since {user.createdAt.slice(0, 10)}
            </p>
          </div>
          <span className="text-xs font-semibold text-blue-700">
            Role: {user.role === 'admin' ? 'Administrator' : 'Candidate'}
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-800"
          >
            {error}
          </div>
        )}

        {savedNotice && (
          <div className="mb-5 p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-800">
            {savedNotice}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="profile-name"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Full Name
            </label>
            <input
              id="profile-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="profile-role"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Default Target Role
            </label>
            <select
              id="profile-role"
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value as JobRole)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              {JOB_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="profile-bio"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Career Focus / Notes
            </label>
            <textarea
              id="profile-bio"
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="e.g., Final-year CS student preparing for backend Python and ML engineering internships."
              className="w-full p-3.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-4">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Change Password (Optional)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="profile-cur-pw"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Current Password
                </label>
                <input
                  id="profile-cur-pw"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <div>
                <label
                  htmlFor="profile-new-pw"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  New Password
                </label>
                <input
                  id="profile-new-pw"
                  type="password"
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Save Changes
            </button>
          </div>
        </form>
      </section>

      {showAdminSetup && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-display text-base font-bold text-slate-950">
                {publicSettings?.passcodeConfigured
                  ? 'Unlock Administrator Access'
                  : 'First-Run Administrator Setup'}
              </h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                {publicSettings?.passcodeConfigured
                  ? 'Enter the server ADMIN_PASSCODE configured in Settings > Secrets to promote this account to Administrator.'
                  : 'No administrator has been configured for this workspace yet. Set a one-time setup passcode (8+ characters) to claim Administrator access and lock initial setup.'}
              </p>
            </div>
          </div>

          {adminError && (
            <div
              role="alert"
              className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-800"
            >
              {adminError}
            </div>
          )}

          {adminNotice && (
            <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-800">
              {adminNotice}
            </div>
          )}

          <form onSubmit={handleClaimAdmin} className="flex flex-col sm:flex-row gap-3">
            <input
              type="password"
              required
              minLength={publicSettings?.passcodeConfigured ? 1 : 8}
              value={adminPasscode}
              onChange={(e) => setAdminPasscode(e.target.value)}
              placeholder={
                publicSettings?.passcodeConfigured
                  ? 'Enter ADMIN_PASSCODE'
                  : 'Create initial admin passcode (min 8 chars)'
              }
              className="flex-1 px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
            <button
              type="submit"
              disabled={claimingAdmin}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {claimingAdmin && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {publicSettings?.passcodeConfigured ? 'Unlock Admin' : 'Claim Admin Access'}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
