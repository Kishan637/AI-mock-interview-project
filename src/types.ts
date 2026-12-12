export type JobRole =
  | 'Python Developer'
  | 'Java Developer'
  | 'Web Developer'
  | 'AI/ML Engineer'
  | 'Data Analyst'
  | 'Software Engineer';

export type DifficultyLevel = 'Beginner' | 'Intermediate' | 'Advanced';

export type QuestionCategory =
  | 'Technical'
  | 'HR'
  | 'Project-based'
  | 'Resume-based'
  | 'Scenario-based';

export type UserRole = 'candidate' | 'admin';

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  targetRole: string;
  bio: string;
  createdAt: string;
}

export interface ResumeAnalysisData {
  candidateName: string;
  summary: string;
  education: string[];
  technicalSkills: {
    languages: string[];
    frameworks: string[];
    tools: string[];
  };
  softSkills: string[];
  projects: Array<{
    title: string;
    description: string;
    technologies: string[];
  }>;
  internships: string[];
  workExperience: string[];
  certifications: string[];
  estimatedScore: number;
  scoreDisclaimer: string;
  strengths: string[];
  missingSections: string[];
  skillRecommendations: string[];
  projectSuggestions: string[];
  roleCompatibility: Array<{
    role: string;
    matchScore: number;
    rationale: string;
  }>;
}

export interface ResumeRecord {
  id: number;
  userId: number;
  fileName: string;
  fileType: string;
  fileSize: number;
  extractedText: string;
  createdAt: string;
  analysis: ResumeAnalysisData | null;
  analyzedAt: string | null;
}

export interface NlpSimilarityMetrics {
  tfidfCosineSimilarity: number;
  keywordCoveragePercent: number;
  matchedKeywords: string[];
  missingKeywords: string[];
  methodologyNote: string;
}

export interface FaceCommunicationAnalysis {
  eyeContactScore: number;
  postureAndFramingScore: number;
  facialComposureScore: number;
  overallPresenceScore: number;
  visualObservations: string[];
  communicationCoaching: string;
  snapshotAnalyzedAt: string;
}

export interface AnswerEvaluation {
  questionScore: number;
  technicalCorrectness: number;
  relevanceScore: number;
  completenessScore: number;
  explanationQuality: number;
  aiFeedback: string;
  missingConcepts: string[];
  correctAnswerExplanation: string;
  improvementSuggestions: string[];
  nlpMetrics: NlpSimilarityMetrics;
  faceCommunication?: FaceCommunicationAnalysis | null;
}

export interface InterviewQuestionItem {
  id: number;
  interviewId: number;
  questionIndex: number;
  category: QuestionCategory;
  difficulty: DifficultyLevel;
  questionText: string;
  expectedConcepts: string[];
  createdAt: string;
  answer?: {
    id: number;
    answerText: string;
    inputMode: 'text' | 'voice';
    durationSeconds: number;
    evaluation: AnswerEvaluation;
    submittedAt: string;
  } | null;
}

export interface InterviewSummaryReport {
  overallScore: number;
  technicalPerformance: number;
  communicationScore: number;
  strengths: string[];
  weaknesses: string[];
  technicalImprovements: string[];
  communicationSuggestions: string[];
  recommendedLearningTopics: string[];
  sampleBetterAnswers: Array<{
    question: string;
    improvedSampleAnswer: string;
  }>;
  executiveSummary: string;
}

export interface JobDescriptionMatchResult {
  id: number;
  resumeId: number;
  targetTitle: string;
  jdText: string;
  overallFitScore: number;
  tfidfLexicalScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  tailoredBulletSuggestions: Array<{
    originalFocus: string;
    improvedBullet: string;
  }>;
  preparationFocus: string[];
  summaryAssessment: string;
  createdAt: string;
}

export interface InterviewSession {
  id: number;
  userId: number;
  resumeId: number | null;
  jobRole: JobRole;
  difficulty: DifficultyLevel;
  targetQuestionCount: number;
  jdText?: string | null;
  status: 'in_progress' | 'completed';
  overallScore: number | null;
  technicalScore: number | null;
  communicationScore: number | null;
  durationSeconds: number;
  summaryReport: InterviewSummaryReport | null;
  createdAt: string;
  completedAt: string | null;
  questions: InterviewQuestionItem[];
}

export interface DashboardStats {
  totalInterviews: number;
  completedInterviews: number;
  totalQuestionsAnswered: number;
  averageInterviewScore: number;
  averageTechnicalScore: number;
  averageCommunicationScore: number;
  latestResumeScore: number | null;
  latestResumeFileName: string | null;
  scoreTrend: Array<{
    id: number;
    date: string;
    label: string;
    jobRole: string;
    overallScore: number;
    technicalScore: number;
    communicationScore: number;
  }>;
  categoryBreakdown: Array<{
    category: string;
    averageScore: number;
    count: number;
  }>;
  rubricAverages: {
    technicalCorrectness: number;
    relevanceScore: number;
    completenessScore: number;
    explanationQuality: number;
    keywordCoverage: number;
  };
  recentStrengths: string[];
  recentWeaknesses: string[];
  topRecommendations: string[];
}

export interface PublicAppSettings {
  allowCandidateRegistration: boolean;
  defaultQuestionCount: number;
  faceCoachingEnabled: boolean;
  systemAnnouncement: string;
  adminSetupAvailable: boolean;
  passcodeConfigured: boolean;
}

export interface AdminSettings {
  allowCandidateRegistration: boolean;
  defaultQuestionCount: number;
  faceCoachingEnabled: boolean;
  systemAnnouncement: string;
}

export interface AdminUserSummary {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  targetRole: string;
  createdAt: string;
  resumeCount: number;
  interviewCount: number;
  completedCount: number;
  averageScore: number | null;
}

export interface AdminInterviewSummary {
  id: number;
  userId: number;
  candidateName: string;
  candidateEmail: string;
  jobRole: JobRole;
  difficulty: DifficultyLevel;
  status: 'in_progress' | 'completed';
  overallScore: number | null;
  technicalScore: number | null;
  communicationScore: number | null;
  presenceScore: number | null;
  answeredCount: number;
  targetQuestionCount: number;
  createdAt: string;
  completedAt: string | null;
}

export interface AdminOverview {
  totalUsers: number;
  activeUsers: number;
  adminCount: number;
  totalResumes: number;
  totalInterviews: number;
  completedInterviews: number;
  averagePlatformScore: number;
  averagePresenceScore: number | null;
  roleDistribution: Array<{
    jobRole: string;
    sessions: number;
    averageScore: number;
  }>;
}

export interface CoachMessage {
  id: number;
  userId: number;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}
