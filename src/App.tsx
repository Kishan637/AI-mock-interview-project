import { useEffect, useState } from 'react';
import { api } from './api';
import { AdminConsoleView } from './components/AdminConsoleView';
import { AuthView } from './components/AuthView';
import { CoachChatView } from './components/CoachChatView';
import { DashboardView } from './components/DashboardView';
import { FaceCommunicationStudioView } from './components/FaceCommunicationStudioView';
import { HistoryView } from './components/HistoryView';
import { InterviewStudioView } from './components/InterviewStudioView';
import { LandingPage } from './components/LandingPage';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ProfileView } from './components/ProfileView';
import { ResumeStudioView } from './components/ResumeStudioView';
import { WorkspaceLayout, type WorkspaceTab } from './components/WorkspaceLayout';
import type { JobRole, PublicAppSettings, User } from './types';

type AppRoute = 'landing' | 'login' | 'register' | 'workspace';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [route, setRoute] = useState<AppRoute>('landing');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');
  const [preselectedResumeId, setPreselectedResumeId] = useState<number | null>(null);
  const [preselectedJdText, setPreselectedJdText] = useState<string | null>(null);
  const [activeInterviewId, setActiveInterviewId] = useState<number | null>(null);
  const [publicSettings, setPublicSettings] = useState<PublicAppSettings | null>(null);

  function refreshPublicSettings() {
    api
      .getPublicSettings()
      .then((res) => setPublicSettings(res.settings))
      .catch(() => undefined);
  }

  useEffect(() => {
    refreshPublicSettings();
    api
      .me()
      .then((res) => {
        setUser(res.user);
        setRoute('workspace');
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => {
        setCheckingAuth(false);
      });
  }, []);

  async function handleLogout() {
    await api.logout().catch(() => undefined);
    setUser(null);
    setActiveInterviewId(null);
    setPreselectedResumeId(null);
    setPreselectedJdText(null);
    setRoute('landing');
  }

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-sm font-medium text-slate-500">Loading IntervuePrep...</p>
      </div>
    );
  }

  if (route === 'login' || route === 'register') {
    return (
      <>
        <AuthView
          initialMode={route}
          onBackHome={() => setRoute('landing')}
          onSuccess={(loggedInUser) => {
            setUser(loggedInUser);
            setActiveTab('dashboard');
            setRoute('workspace');
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (route === 'landing' || !user) {
    return (
      <>
        <LandingPage
          isAuthenticated={Boolean(user)}
          onNavigateAuth={(mode) => setRoute(mode)}
          onEnterWorkspace={() => setRoute('workspace')}
        />
        <OfflineIndicator />
      </>
    );
  }

  const defaultRole: JobRole = (user.targetRole as JobRole) || 'Software Engineer';

  return (
    <>
      <WorkspaceLayout
        user={user}
        publicSettings={publicSettings}
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab)}
        onStartNewInterview={() => {
          setActiveInterviewId(null);
          setPreselectedJdText(null);
          setActiveTab('interview');
        }}
        onLogout={handleLogout}
      >
        {activeTab === 'dashboard' && (
          <DashboardView
            onGoResume={() => setActiveTab('resume')}
            onGoInterview={() => {
              setActiveInterviewId(null);
              setPreselectedJdText(null);
              setActiveTab('interview');
            }}
            onGoHistory={() => setActiveTab('history')}
          />
        )}

        {activeTab === 'resume' && (
          <ResumeStudioView
            onStartInterviewWithResume={(resumeId, jdText) => {
              setPreselectedResumeId(resumeId);
              setPreselectedJdText(jdText ?? null);
              setActiveInterviewId(null);
              setActiveTab('interview');
            }}
          />
        )}

        {activeTab === 'interview' && (
          <InterviewStudioView
            defaultRole={defaultRole}
            defaultQuestionCount={publicSettings?.defaultQuestionCount ?? 5}
            faceCoachingEnabled={publicSettings?.faceCoachingEnabled ?? true}
            preselectedResumeId={preselectedResumeId}
            preselectedJdText={preselectedJdText}
            activeInterviewId={activeInterviewId}
            onActiveInterviewChange={(id) => setActiveInterviewId(id)}
            onGoUploadResume={() => setActiveTab('resume')}
          />
        )}

        {activeTab === 'face_coach' && (
          <FaceCommunicationStudioView
            defaultRole={defaultRole}
            faceCoachingEnabled={publicSettings?.faceCoachingEnabled ?? true}
            onStartMockInterview={() => {
              setActiveInterviewId(null);
              setPreselectedJdText(null);
              setActiveTab('interview');
            }}
          />
        )}

        {activeTab === 'coach' && (
          <CoachChatView
            user={user}
            onGoResume={() => setActiveTab('resume')}
            onGoInterview={() => {
              setActiveInterviewId(null);
              setPreselectedJdText(null);
              setActiveTab('interview');
            }}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            onResumeInterview={(interviewId) => {
              setActiveInterviewId(interviewId);
              setPreselectedJdText(null);
              setActiveTab('interview');
            }}
            onStartNewInterview={() => {
              setActiveInterviewId(null);
              setPreselectedJdText(null);
              setActiveTab('interview');
            }}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            user={user}
            publicSettings={publicSettings}
            onUserUpdated={(updated) => setUser(updated)}
            onAdminClaimed={() => {
              refreshPublicSettings();
              setActiveTab('admin');
            }}
          />
        )}

        {activeTab === 'admin' && user.role === 'admin' && (
          <AdminConsoleView
            currentUserId={user.id}
            onSettingsUpdated={refreshPublicSettings}
          />
        )}
      </WorkspaceLayout>
      <OfflineIndicator />
    </>
  );
}
