import type {
  AdminInterviewSummary,
  AdminOverview,
  AdminSettings,
  AdminUserSummary,
  AnswerEvaluation,
  CoachMessage,
  DashboardStats,
  DifficultyLevel,
  FaceCommunicationAnalysis,
  InterviewSession,
  JobDescriptionMatchResult,
  JobRole,
  PublicAppSettings,
  ResumeAnalysisData,
  ResumeRecord,
  User,
} from './types';

const TOKEN_STORAGE_KEY = 'intervue_auth_token';

function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function setStoredToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options?.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, {
    credentials: 'include',
    ...options,
    headers,
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      const trimmed = text.trimStart().toLowerCase();
      if (trimmed.startsWith('<!doctype') || trimmed.startsWith('<html')) {
        throw new Error(
          `Received an HTML page instead of API data (${res.status}). Please refresh the page and try again.`
        );
      }
      throw new Error(`Unexpected server response (${res.status}). Please try again.`);
    }
  }

  if (!res.ok) {
    if (res.status === 401 && url === '/api/auth/me') {
      setStoredToken(null);
    }
    throw new Error(
      typeof data.error === 'string' && data.error
        ? data.error
        : `Request failed with status ${res.status}.`
    );
  }

  return data as T;
}

export const api = {
  // Auth
  me: () => request<{ user: User }>('/api/auth/me'),
  register: async (payload: {
    name: string;
    email: string;
    password: string;
    targetRole: JobRole;
  }) => {
    const res = await request<{ user: User; token?: string }>('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.token) setStoredToken(res.token);
    return res;
  },
  login: async (payload: { email: string; password: string }) => {
    const res = await request<{ user: User; token?: string }>('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.token) setStoredToken(res.token);
    return res;
  },
  logout: async () => {
    setStoredToken(null);
    return request<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    });
  },
  updateProfile: (payload: {
    name: string;
    targetRole: JobRole;
    bio: string;
    currentPassword?: string;
    newPassword?: string;
  }) =>
    request<{ user: User }>('/api/auth/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  // Resumes
  listResumes: () => request<{ resumes: ResumeRecord[] }>('/api/resumes'),
  uploadResume: (file: File) => {
    const formData = new FormData();
    formData.append('resume', file);
    return request<{ resume: ResumeRecord; analysisError: string | null }>(
      '/api/resumes/upload',
      {
        method: 'POST',
        body: formData,
      }
    );
  },
  loadSampleResume: (sampleKey: 'python_ml' | 'web_dev') =>
    request<{ resume: ResumeRecord; analysisError: string | null }>(
      '/api/resumes/load-sample',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sampleKey }),
      }
    ),
  analyzeResume: (resumeId: number) =>
    request<{ analysis: ResumeAnalysisData; analyzedAt: string }>(
      `/api/resumes/${resumeId}/analyze`,
      { method: 'POST' }
    ),
  deleteResume: (resumeId: number) =>
    request<{ ok: boolean }>(`/api/resumes/${resumeId}`, {
      method: 'DELETE',
    }),
  listJdMatches: (resumeId: number) =>
    request<{ matches: JobDescriptionMatchResult[] }>(
      `/api/resumes/${resumeId}/jd-matches`
    ),
  matchJobDescription: (
    resumeId: number,
    payload: { targetTitle: string; jdText: string }
  ) =>
    request<{ match: JobDescriptionMatchResult }>(`/api/resumes/${resumeId}/jd-match`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  // Interviews
  startInterview: (payload: {
    jobRole: JobRole;
    difficulty: DifficultyLevel;
    resumeId: number | null;
    targetQuestionCount: number;
    jdText?: string | null;
  }) =>
    request<{ interview: InterviewSession }>('/api/interviews/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  listInterviews: () =>
    request<{
      interviews: Array<InterviewSession & { answeredCount: number }>;
    }>('/api/interviews'),
  getInterview: (id: number) =>
    request<{ interview: InterviewSession }>(`/api/interviews/${id}`),
  nextQuestion: (interviewId: number) =>
    request<{ interview: InterviewSession }>(
      `/api/interviews/${interviewId}/next-question`,
      { method: 'POST' }
    ),
  requestFollowUp: (interviewId: number, questionId: number) =>
    request<{ interview: InterviewSession }>(
      `/api/interviews/${interviewId}/follow-up`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId }),
      }
    ),
  checkFacePresence: (
    interviewId: number,
    payload: { questionId?: number; faceSnapshotBase64: string }
  ) =>
    request<{ faceCommunication: FaceCommunicationAnalysis }>(
      `/api/interviews/${interviewId}/face-check`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    ),
  checkStandaloneFacePresence: (payload: {
    jobRole?: JobRole;
    questionText?: string;
    answerExcerpt?: string;
    faceSnapshotBase64: string;
  }) =>
    request<{ faceCommunication: FaceCommunicationAnalysis }>(
      '/api/face-communication/check',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    ),
  submitAnswer: (
    interviewId: number,
    payload: {
      questionId: number;
      answerText: string;
      inputMode: 'text' | 'voice';
      durationSeconds: number;
      faceSnapshotBase64?: string | null;
    }
  ) =>
    request<{ evaluation: AnswerEvaluation; interview: InterviewSession }>(
      `/api/interviews/${interviewId}/answer`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    ),
  completeInterview: (interviewId: number, totalDurationSeconds: number) =>
    request<{ interview: InterviewSession }>(
      `/api/interviews/${interviewId}/complete`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ totalDurationSeconds }),
      }
    ),

  // Dashboard
  getDashboardStats: () => request<{ stats: DashboardStats }>('/api/dashboard/stats'),

  // AI Coach Chat
  getCoachMessages: () => request<{ messages: CoachMessage[] }>('/api/coach/messages'),
  sendCoachMessage: (message: string) =>
    request<{ userMessage: CoachMessage; assistantMessage: CoachMessage }>(
      '/api/coach/chat',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
      }
    ),
  clearCoachMessages: () =>
    request<{ ok: boolean }>('/api/coach/messages', {
      method: 'DELETE',
    }),

  // Public Settings & Admin Claim
  getPublicSettings: () =>
    request<{ settings: PublicAppSettings }>('/api/settings/public'),
  claimAdmin: (passcode: string) =>
    request<{ user: User }>('/api/admin/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode }),
    }),

  // Admin Console
  getAdminOverview: () => request<{ overview: AdminOverview }>('/api/admin/overview'),
  listAdminUsers: () => request<{ users: AdminUserSummary[] }>('/api/admin/users'),
  updateAdminUser: (
    userId: number,
    payload: { role?: 'candidate' | 'admin'; isActive?: boolean }
  ) =>
    request<{ user: User }>(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  deleteAdminUser: (userId: number) =>
    request<{ ok: boolean }>(`/api/admin/users/${userId}`, {
      method: 'DELETE',
    }),
  listAdminInterviews: () =>
    request<{ interviews: AdminInterviewSummary[] }>('/api/admin/interviews'),
  deleteAdminInterview: (interviewId: number) =>
    request<{ ok: boolean }>(`/api/admin/interviews/${interviewId}`, {
      method: 'DELETE',
    }),
  getAdminSettings: () => request<{ settings: AdminSettings }>('/api/admin/settings'),
  updateAdminSettings: (payload: Partial<AdminSettings>) =>
    request<{ settings: AdminSettings }>('/api/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
};
