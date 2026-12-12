import crypto from 'node:crypto';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import express from 'express';
import multer from 'multer';
import {
  clearSessionCookie,
  getUserById,
  hashPassword,
  requireAdmin,
  requireAuth,
  setSessionCookie,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { db, getAppSetting, setAppSetting, UPLOADS_RESUME_DIR } from './server/db.ts';
import {
  analyzeJobDescriptionMatchWithGemini,
  analyzeResumeWithGemini,
  evaluateAnswerWithGemini,
  evaluateFaceCommunicationWithGemini,
  generateCoachChatReply,
  generateFollowUpQuestion,
  generateInterviewQuestion,
  generateInterviewSummary,
} from './server/services/geminiService.ts';
import {
  extractTextFromResume,
  isSupportedResumeExtension,
  MAX_RESUME_SIZE_BYTES,
} from './server/services/resumeParser.ts';
import type {
  AdminInterviewSummary,
  AdminOverview,
  AdminSettings,
  AdminUserSummary,
  AnswerEvaluation,
  CoachMessage,
  DashboardStats,
  DifficultyLevel,
  InterviewQuestionItem,
  InterviewSession,
  InterviewSummaryReport,
  JobRole,
  PublicAppSettings,
  QuestionCategory,
  ResumeAnalysisData,
} from './src/types.ts';

dotenv.config();

const PORT = 3000;
const isProduction = process.env.NODE_ENV === 'production';

const VALID_ROLES: JobRole[] = [
  'Python Developer',
  'Java Developer',
  'Web Developer',
  'AI/ML Engineer',
  'Data Analyst',
  'Software Engineer',
];

const VALID_DIFFICULTIES: DifficultyLevel[] = ['Beginner', 'Intermediate', 'Advanced'];

const CATEGORY_SEQUENCE: QuestionCategory[] = [
  'Resume-based',
  'Technical',
  'Project-based',
  'Scenario-based',
  'HR',
];

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, UPLOADS_RESUME_DIR);
    },
    filename: (_req, file, cb) => {
      const safeBase = path
        .basename(file.originalname, path.extname(file.originalname))
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 48);
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${Date.now()}_${safeBase}${ext}`);
    },
  }),
  limits: {
    fileSize: MAX_RESUME_SIZE_BYTES,
  },
  fileFilter: (_req, file, cb) => {
    if (!isSupportedResumeExtension(file.originalname)) {
      cb(new Error('Only PDF and DOCX resume files are supported.'));
      return;
    }
    cb(null, true);
  },
});

function buildInterviewSession(interviewId: number, userId: number): InterviewSession | null {
  const row = db
    .prepare(
      `SELECT id, user_id, resume_id, job_role, difficulty, target_question_count, jd_text,
              status, overall_score, technical_score, communication_score,
              duration_seconds, summary_json, created_at, completed_at
       FROM interviews
       WHERE id = ? AND user_id = ?`
    )
    .get(interviewId, userId) as
    | {
        id: number;
        user_id: number;
        resume_id: number | null;
        job_role: JobRole;
        difficulty: DifficultyLevel;
        target_question_count: number;
        jd_text: string;
        status: 'in_progress' | 'completed';
        overall_score: number | null;
        technical_score: number | null;
        communication_score: number | null;
        duration_seconds: number;
        summary_json: string | null;
        created_at: string;
        completed_at: string | null;
      }
    | undefined;

  if (!row) return null;

  const qRows = db
    .prepare(
      `SELECT q.id, q.interview_id, q.question_index, q.category, q.difficulty,
              q.question_text, q.expected_concepts_json, q.created_at,
              a.id AS answer_id, a.answer_text, a.input_mode, a.duration_seconds AS answer_duration,
              a.evaluation_json, a.submitted_at
       FROM interview_questions q
       LEFT JOIN interview_answers a ON a.question_id = q.id
       WHERE q.interview_id = ?
       ORDER BY q.question_index ASC`
    )
    .all(interviewId) as Array<{
    id: number;
    interview_id: number;
    question_index: number;
    category: QuestionCategory;
    difficulty: DifficultyLevel;
    question_text: string;
    expected_concepts_json: string;
    created_at: string;
    answer_id: number | null;
    answer_text: string | null;
    input_mode: 'text' | 'voice' | null;
    answer_duration: number | null;
    evaluation_json: string | null;
    submitted_at: string | null;
  }>;

  const questions: InterviewQuestionItem[] = qRows.map((q) => ({
    id: q.id,
    interviewId: q.interview_id,
    questionIndex: q.question_index,
    category: q.category,
    difficulty: q.difficulty,
    questionText: q.question_text,
    expectedConcepts: JSON.parse(q.expected_concepts_json) as string[],
    createdAt: q.created_at,
    answer:
      q.answer_id && q.answer_text !== null && q.evaluation_json
        ? {
            id: q.answer_id,
            answerText: q.answer_text,
            inputMode: q.input_mode || 'text',
            durationSeconds: q.answer_duration || 0,
            evaluation: JSON.parse(q.evaluation_json) as AnswerEvaluation,
            submittedAt: q.submitted_at || q.created_at,
          }
        : null,
  }));

  return {
    id: row.id,
    userId: row.user_id,
    resumeId: row.resume_id,
    jobRole: row.job_role,
    difficulty: row.difficulty,
    targetQuestionCount: row.target_question_count,
    jdText: row.jd_text || null,
    status: row.status,
    overallScore: row.overall_score,
    technicalScore: row.technical_score,
    communicationScore: row.communication_score,
    durationSeconds: row.duration_seconds,
    summaryReport: row.summary_json
      ? (JSON.parse(row.summary_json) as InterviewSummaryReport)
      : null,
    createdAt: row.created_at,
    completedAt: row.completed_at,
    questions,
  };
}

function getLatestResumeContext(userId: number, resumeId?: number | null) {
  const row = (resumeId
    ? db
        .prepare(
          `SELECT r.id, r.extracted_text, ra.analysis_json
           FROM resumes r
           LEFT JOIN resume_analyses ra ON ra.resume_id = r.id
           WHERE r.id = ? AND r.user_id = ?`
        )
        .get(resumeId, userId)
    : db
        .prepare(
          `SELECT r.id, r.extracted_text, ra.analysis_json
           FROM resumes r
           LEFT JOIN resume_analyses ra ON ra.resume_id = r.id
           WHERE r.user_id = ?
           ORDER BY r.created_at DESC, r.id DESC
           LIMIT 1`
        )
        .get(userId)) as
    | { id: number; extracted_text: string; analysis_json: string | null }
    | undefined;

  if (!row) {
    return { resumeId: null, resumeText: null, resumeAnalysis: null };
  }

  return {
    resumeId: row.id,
    resumeText: row.extracted_text,
    resumeAnalysis: row.analysis_json
      ? (JSON.parse(row.analysis_json) as ResumeAnalysisData)
      : null,
  };
}

function parseFaceSnapshotDataUrl(dataUrl?: string | null): {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  imageBase64: string;
} | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const trimmed = dataUrl.trim();
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(trimmed);
  if (!match) return null;
  const mimeType = match[1] as 'image/jpeg' | 'image/png' | 'image/webp';
  const imageBase64 = match[2];
  // Cap raw base64 size (~1.5 MB binary max)
  if (imageBase64.length > 2_000_000) {
    throw new Error('Camera snapshot exceeds size limit.');
  }
  return { mimeType, imageBase64 };
}

function getAdminSettingsState(): AdminSettings {
  const allowReg = getAppSetting('allowCandidateRegistration', 'true') !== 'false';
  const defaultQ = Number(getAppSetting('defaultQuestionCount', '5'));
  const faceEnabled = getAppSetting('faceCoachingEnabled', 'true') !== 'false';
  const announcement = getAppSetting('systemAnnouncement', '');
  return {
    allowCandidateRegistration: allowReg,
    defaultQuestionCount: [3, 5, 7, 10].includes(defaultQ) ? defaultQ : 5,
    faceCoachingEnabled: faceEnabled,
    systemAnnouncement: announcement,
  };
}

function getPublicSettingsState(): PublicAppSettings {
  const settings = getAdminSettingsState();
  const adminRow = db
    .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'")
    .get() as { cnt: number };
  const passcodeConfigured = Boolean(process.env.ADMIN_PASSCODE?.trim());
  const claimHashSet = Boolean(getAppSetting('admin_claim_hash', ''));
  return {
    ...settings,
    adminSetupAvailable: !passcodeConfigured && adminRow.cnt === 0 && !claimHashSet,
    passcodeConfigured,
  };
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', geminiConfigured: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.get('/api/settings/public', (_req, res) => {
    res.json({ settings: getPublicSettingsState() });
  });

  // --- AUTHENTICATION ROUTES ---
  app.post('/api/auth/register', async (req, res) => {
    try {
      const { name, email, password, targetRole } = req.body as {
        name?: string;
        email?: string;
        password?: string;
        targetRole?: string;
      };

      const trimmedName = (name || '').trim();
      const normalizedEmail = (email || '').trim().toLowerCase();
      const rawPassword = password || '';

      if (trimmedName.length < 2) {
        res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (rawPassword.length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters long.' });
        return;
      }

      const settings = getAdminSettingsState();
      const totalUsersRow = db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
      if (!settings.allowCandidateRegistration && totalUsersRow.cnt > 0) {
        res.status(403).json({
          error: 'New candidate registration is currently paused by the administrator.',
        });
        return;
      }

      const existing = db
        .prepare('SELECT id FROM users WHERE email = ?')
        .get(normalizedEmail) as { id: number } | undefined;
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const passwordHash = await hashPassword(rawPassword);
      const role = VALID_ROLES.includes(targetRole as JobRole)
        ? (targetRole as JobRole)
        : 'Software Engineer';

      const result = db
        .prepare(
          'INSERT INTO users (name, email, password_hash, target_role) VALUES (?, ?, ?, ?)'
        )
        .run(trimmedName, normalizedEmail, passwordHash, role);

      const userId = Number(result.lastInsertRowid);
      const token = setSessionCookie(req, res, userId, normalizedEmail);
      const user = getUserById(userId);
      res.status(201).json({ user, token });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to register account.',
      });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const { email, password } = req.body as { email?: string; password?: string };
      const normalizedEmail = (email || '').trim().toLowerCase();
      const rawPassword = password || '';

      if (!normalizedEmail || !rawPassword) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const row = db
        .prepare('SELECT id, email, password_hash, is_active FROM users WHERE email = ?')
        .get(normalizedEmail) as
        | { id: number; email: string; password_hash: string; is_active: number }
        | undefined;

      if (!row || !(await verifyPassword(rawPassword, row.password_hash))) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      if (row.is_active === 0) {
        res.status(403).json({
          error: 'This account has been deactivated by an administrator.',
        });
        return;
      }

      const token = setSessionCookie(req, res, row.id, row.email);
      const user = getUserById(row.id);
      res.json({ user, token });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to sign in.',
      });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  app.put('/api/auth/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.user!.id;
      const { name, targetRole, bio, currentPassword, newPassword } = req.body as {
        name?: string;
        targetRole?: string;
        bio?: string;
        currentPassword?: string;
        newPassword?: string;
      };

      const trimmedName = (name || '').trim();
      if (trimmedName.length < 2) {
        res.status(400).json({ error: 'Name must be at least 2 characters.' });
        return;
      }

      const role = VALID_ROLES.includes(targetRole as JobRole)
        ? (targetRole as JobRole)
        : req.user!.targetRole;

      db.prepare('UPDATE users SET name = ?, target_role = ?, bio = ? WHERE id = ?').run(
        trimmedName,
        role,
        (bio || '').trim().slice(0, 500),
        userId
      );

      if (newPassword) {
        if (newPassword.length < 6) {
          res.status(400).json({ error: 'New password must be at least 6 characters.' });
          return;
        }
        const userRow = db
          .prepare('SELECT password_hash FROM users WHERE id = ?')
          .get(userId) as { password_hash: string };

        if (!currentPassword || !(await verifyPassword(currentPassword, userRow.password_hash))) {
          res.status(400).json({ error: 'Current password is incorrect.' });
          return;
        }
        const newHash = await hashPassword(newPassword);
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, userId);
      }

      res.json({ user: getUserById(userId) });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to update profile.',
      });
    }
  });

  // --- RESUME UPLOAD & ANALYSIS ROUTES ---
  app.get('/api/resumes', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT r.id, r.user_id, r.file_name, r.file_type, r.file_size, r.extracted_text, r.created_at,
                ra.analysis_json, ra.analyzed_at
         FROM resumes r
         LEFT JOIN resume_analyses ra ON ra.resume_id = r.id
         WHERE r.user_id = ?
         ORDER BY r.created_at DESC, r.id DESC`
      )
      .all(req.user!.id) as Array<{
      id: number;
      user_id: number;
      file_name: string;
      file_type: string;
      file_size: number;
      extracted_text: string;
      created_at: string;
      analysis_json: string | null;
      analyzed_at: string | null;
    }>;

    res.json({
      resumes: rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        fileName: r.file_name,
        fileType: r.file_type,
        fileSize: r.file_size,
        extractedText: r.extracted_text,
        createdAt: r.created_at,
        analysis: r.analysis_json
          ? (JSON.parse(r.analysis_json) as ResumeAnalysisData)
          : null,
        analyzedAt: r.analyzed_at,
      })),
    });
  });

  app.post('/api/resumes/upload', requireAuth, (req: AuthenticatedRequest, res) => {
    upload.single('resume')(req, res, async (uploadErr) => {
      if (uploadErr) {
        res.status(400).json({
          error:
            uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE'
              ? 'Resume file exceeds the 5 MB size limit.'
              : uploadErr.message || 'Resume upload failed.',
        });
        return;
      }

      if (!req.file) {
        res.status(400).json({ error: 'Please select a PDF or DOCX file to upload.' });
        return;
      }

      try {
        const extractedText = await extractTextFromResume(
          req.file.path,
          req.file.originalname
        );
        const ext = path.extname(req.file.originalname).toLowerCase().replace('.', '');

        const insertRes = db
          .prepare(
            `INSERT INTO resumes (user_id, file_name, stored_path, file_type, file_size, extracted_text)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(
            req.user!.id,
            req.file.originalname,
            req.file.path,
            ext.toUpperCase(),
            req.file.size,
            extractedText
          );

        const resumeId = Number(insertRes.lastInsertRowid);
        let analysis: ResumeAnalysisData | null = null;
        let analysisError: string | null = null;

        try {
          analysis = await analyzeResumeWithGemini(extractedText);
          db.prepare(
            `INSERT INTO resume_analyses (resume_id, user_id, candidate_name, estimated_score, analysis_json)
             VALUES (?, ?, ?, ?, ?)`
          ).run(
            resumeId,
            req.user!.id,
            analysis.candidateName || '',
            analysis.estimatedScore,
            JSON.stringify(analysis)
          );
        } catch (aiErr) {
          analysisError =
            aiErr instanceof Error ? aiErr.message : 'AI resume analysis could not complete.';
        }

        const created = db
          .prepare(
            `SELECT r.id, r.user_id, r.file_name, r.file_type, r.file_size, r.extracted_text, r.created_at,
                    ra.analyzed_at
             FROM resumes r
             LEFT JOIN resume_analyses ra ON ra.resume_id = r.id
             WHERE r.id = ?`
          )
          .get(resumeId) as {
          id: number;
          user_id: number;
          file_name: string;
          file_type: string;
          file_size: number;
          extracted_text: string;
          created_at: string;
          analyzed_at: string | null;
        };

        res.status(201).json({
          resume: {
            id: created.id,
            userId: created.user_id,
            fileName: created.file_name,
            fileType: created.file_type,
            fileSize: created.file_size,
            extractedText: created.extracted_text,
            createdAt: created.created_at,
            analysis,
            analyzedAt: created.analyzed_at,
          },
          analysisError,
        });
      } catch (err) {
        // Remove broken file if parsing failed
        await fsPromises.unlink(req.file.path).catch(() => undefined);
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Failed to parse resume file.',
        });
      }
    });
  });

  app.post('/api/resumes/load-sample', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { sampleKey } = req.body as { sampleKey?: 'python_ml' | 'web_dev' };
      const fileName =
        sampleKey === 'web_dev'
          ? 'sample_web_dev_resume.txt'
          : 'sample_python_ml_resume.txt';

      const samplePath = path.resolve(process.cwd(), 'samples', fileName);
      const extractedText = await extractTextFromResume(samplePath, fileName);
      const stat = await fsPromises.stat(samplePath);

      const destPath = path.join(UPLOADS_RESUME_DIR, `${Date.now()}_${fileName}`);
      await fsPromises.copyFile(samplePath, destPath);

      const insertRes = db
        .prepare(
          `INSERT INTO resumes (user_id, file_name, stored_path, file_type, file_size, extracted_text)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(req.user!.id, fileName, destPath, 'SAMPLE', stat.size, extractedText);

      const resumeId = Number(insertRes.lastInsertRowid);
      let analysis: ResumeAnalysisData | null = null;
      let analysisError: string | null = null;

      try {
        analysis = await analyzeResumeWithGemini(extractedText);
        db.prepare(
          `INSERT INTO resume_analyses (resume_id, user_id, candidate_name, estimated_score, analysis_json)
           VALUES (?, ?, ?, ?, ?)`
        ).run(
          resumeId,
          req.user!.id,
          analysis.candidateName || '',
          analysis.estimatedScore,
          JSON.stringify(analysis)
        );
      } catch (aiErr) {
        analysisError =
          aiErr instanceof Error ? aiErr.message : 'AI resume analysis failed.';
      }

      const created = db
        .prepare(
          `SELECT r.id, r.user_id, r.file_name, r.file_type, r.file_size, r.extracted_text, r.created_at,
                  ra.analyzed_at
           FROM resumes r
           LEFT JOIN resume_analyses ra ON ra.resume_id = r.id
           WHERE r.id = ?`
        )
        .get(resumeId) as {
        id: number;
        user_id: number;
        file_name: string;
        file_type: string;
        file_size: number;
        extracted_text: string;
        created_at: string;
        analyzed_at: string | null;
      };

      res.status(201).json({
        resume: {
          id: created.id,
          userId: created.user_id,
          fileName: created.file_name,
          fileType: created.file_type,
          fileSize: created.file_size,
          extractedText: created.extracted_text,
          createdAt: created.created_at,
          analysis,
          analyzedAt: created.analyzed_at,
        },
        analysisError,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load sample resume.',
      });
    }
  });

  app.post('/api/resumes/:id/analyze', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const resumeId = Number(req.params.id);
      const resume = db
        .prepare('SELECT id, extracted_text FROM resumes WHERE id = ? AND user_id = ?')
        .get(resumeId, req.user!.id) as { id: number; extracted_text: string } | undefined;

      if (!resume) {
        res.status(404).json({ error: 'Resume not found.' });
        return;
      }

      const analysis = await analyzeResumeWithGemini(resume.extracted_text);
      db.prepare(
        `INSERT INTO resume_analyses (resume_id, user_id, candidate_name, estimated_score, analysis_json, analyzed_at)
         VALUES (?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(resume_id) DO UPDATE SET
           candidate_name = excluded.candidate_name,
           estimated_score = excluded.estimated_score,
           analysis_json = excluded.analysis_json,
           analyzed_at = datetime('now')`
      ).run(
        resumeId,
        req.user!.id,
        analysis.candidateName || '',
        analysis.estimatedScore,
        JSON.stringify(analysis)
      );

      res.json({ analysis, analyzedAt: new Date().toISOString() });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to analyze resume with Gemini AI.',
      });
    }
  });

  app.delete('/api/resumes/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const resumeId = Number(req.params.id);
      const row = db
        .prepare('SELECT id, stored_path FROM resumes WHERE id = ? AND user_id = ?')
        .get(resumeId, req.user!.id) as { id: number; stored_path: string } | undefined;

      if (!row) {
        res.status(404).json({ error: 'Resume not found.' });
        return;
      }

      db.prepare('DELETE FROM resumes WHERE id = ? AND user_id = ?').run(resumeId, req.user!.id);
      if (row.stored_path && fs.existsSync(row.stored_path)) {
        await fsPromises.unlink(row.stored_path).catch(() => undefined);
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to delete resume.',
      });
    }
  });

  app.get('/api/resumes/:id/jd-matches', requireAuth, (req: AuthenticatedRequest, res) => {
    const resumeId = Number(req.params.id);
    const rows = db
      .prepare(
        `SELECT id, resume_id, target_title, jd_text, match_score, tfidf_score, match_json, created_at
         FROM jd_analyses
         WHERE resume_id = ? AND user_id = ?
         ORDER BY created_at DESC, id DESC
         LIMIT 10`
      )
      .all(resumeId, req.user!.id) as Array<{
      id: number;
      resume_id: number;
      target_title: string;
      jd_text: string;
      match_score: number;
      tfidf_score: number;
      match_json: string;
      created_at: string;
    }>;

    res.json({
      matches: rows.map((r) => ({
        id: r.id,
        resumeId: r.resume_id,
        targetTitle: r.target_title,
        jdText: r.jd_text,
        createdAt: r.created_at,
        ...(JSON.parse(r.match_json) as Record<string, unknown>),
      })),
    });
  });

  app.post('/api/resumes/:id/jd-match', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const resumeId = Number(req.params.id);
      const { targetTitle, jdText } = req.body as {
        targetTitle?: string;
        jdText?: string;
      };

      const cleanedJd = (jdText || '').trim();
      if (cleanedJd.length < 40) {
        res.status(400).json({
          error: 'Please paste a complete job description (at least 40 characters).',
        });
        return;
      }

      const resume = db
        .prepare('SELECT id, extracted_text FROM resumes WHERE id = ? AND user_id = ?')
        .get(resumeId, req.user!.id) as { id: number; extracted_text: string } | undefined;

      if (!resume) {
        res.status(404).json({ error: 'Resume not found.' });
        return;
      }

      const title = (targetTitle || '').trim() || 'Target Engineering Role';
      const result = await analyzeJobDescriptionMatchWithGemini({
        resumeText: resume.extracted_text,
        targetTitle: title,
        jdText: cleanedJd,
      });

      const insert = db
        .prepare(
          `INSERT INTO jd_analyses (resume_id, user_id, target_title, jd_text, match_score, tfidf_score, match_json)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          resumeId,
          req.user!.id,
          title,
          cleanedJd,
          result.overallFitScore,
          result.tfidfLexicalScore,
          JSON.stringify(result)
        );

      res.status(201).json({
        match: {
          id: Number(insert.lastInsertRowid),
          resumeId,
          targetTitle: title,
          jdText: cleanedJd,
          createdAt: new Date().toISOString(),
          ...result,
        },
      });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error ? err.message : 'Unable to analyze job description match.',
      });
    }
  });

  // --- MOCK INTERVIEW ROUTES ---
  app.post('/api/interviews/start', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { jobRole, difficulty, resumeId, targetQuestionCount, jdText } = req.body as {
        jobRole?: JobRole;
        difficulty?: DifficultyLevel;
        resumeId?: number | null;
        targetQuestionCount?: number;
        jdText?: string | null;
      };

      const role: JobRole = VALID_ROLES.includes(jobRole as JobRole)
        ? (jobRole as JobRole)
        : 'Software Engineer';
      const diff: DifficultyLevel = VALID_DIFFICULTIES.includes(difficulty as DifficultyLevel)
        ? (difficulty as DifficultyLevel)
        : 'Intermediate';
      const qCount = Math.max(3, Math.min(10, Number(targetQuestionCount) || 5));
      const cleanedJd = (jdText || '').trim().slice(0, 6000);

      const resumeCtx = getLatestResumeContext(req.user!.id, resumeId);
      const firstCategory: QuestionCategory = resumeCtx.resumeText
        ? 'Resume-based'
        : 'Technical';

      // Generate first question via Gemini before creating interview row
      const firstQ = await generateInterviewQuestion({
        jobRole: role,
        difficulty: diff,
        questionIndex: 0,
        targetCategory: firstCategory,
        resumeText: resumeCtx.resumeText,
        resumeAnalysis: resumeCtx.resumeAnalysis,
        jdText: cleanedJd || null,
        previousQuestions: [],
      });

      const interviewInsert = db
        .prepare(
          `INSERT INTO interviews (user_id, resume_id, job_role, difficulty, target_question_count, jd_text)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(req.user!.id, resumeCtx.resumeId, role, diff, qCount, cleanedJd);

      const interviewId = Number(interviewInsert.lastInsertRowid);

      db.prepare(
        `INSERT INTO interview_questions (interview_id, question_index, category, difficulty, question_text, expected_concepts_json, reference_answer)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        interviewId,
        0,
        firstQ.category,
        diff,
        firstQ.questionText,
        JSON.stringify(firstQ.expectedConcepts),
        firstQ.referenceAnswer
      );

      const session = buildInterviewSession(interviewId, req.user!.id);
      res.status(201).json({ interview: session });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error ? err.message : 'Unable to start AI mock interview session.',
      });
    }
  });

  app.get('/api/interviews', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT i.id, i.user_id, i.resume_id, i.job_role, i.difficulty, i.target_question_count,
                i.status, i.overall_score, i.technical_score, i.communication_score,
                i.duration_seconds, i.summary_json, i.created_at, i.completed_at,
                (SELECT COUNT(*) FROM interview_answers a WHERE a.interview_id = i.id) AS answered_count
         FROM interviews i
         WHERE i.user_id = ?
         ORDER BY i.created_at DESC, i.id DESC`
      )
      .all(req.user!.id) as Array<{
      id: number;
      user_id: number;
      resume_id: number | null;
      job_role: JobRole;
      difficulty: DifficultyLevel;
      target_question_count: number;
      status: 'in_progress' | 'completed';
      overall_score: number | null;
      technical_score: number | null;
      communication_score: number | null;
      duration_seconds: number;
      summary_json: string | null;
      created_at: string;
      completed_at: string | null;
      answered_count: number;
    }>;

    res.json({
      interviews: rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        resumeId: r.resume_id,
        jobRole: r.job_role,
        difficulty: r.difficulty,
        targetQuestionCount: r.target_question_count,
        status: r.status,
        overallScore: r.overall_score,
        technicalScore: r.technical_score,
        communicationScore: r.communication_score,
        durationSeconds: r.duration_seconds,
        answeredCount: r.answered_count,
        summaryReport: r.summary_json
          ? (JSON.parse(r.summary_json) as InterviewSummaryReport)
          : null,
        createdAt: r.created_at,
        completedAt: r.completed_at,
      })),
    });
  });

  app.get('/api/interviews/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const session = buildInterviewSession(Number(req.params.id), req.user!.id);
    if (!session) {
      res.status(404).json({ error: 'Interview session not found.' });
      return;
    }
    res.json({ interview: session });
  });

  app.post(
    '/api/interviews/:id/next-question',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const interviewId = Number(req.params.id);
        const session = buildInterviewSession(interviewId, req.user!.id);
        if (!session) {
          res.status(404).json({ error: 'Interview session not found.' });
          return;
        }
        if (session.status === 'completed') {
          res.status(400).json({ error: 'This interview session is already completed.' });
          return;
        }

        const nextIndex = session.questions.length;
        const resumeCtx = getLatestResumeContext(req.user!.id, session.resumeId);

        let category = CATEGORY_SEQUENCE[nextIndex % CATEGORY_SEQUENCE.length];
        if (!resumeCtx.resumeText && (category === 'Resume-based' || category === 'Project-based')) {
          category = nextIndex % 2 === 0 ? 'Technical' : 'Scenario-based';
        }

        const nextQ = await generateInterviewQuestion({
          jobRole: session.jobRole,
          difficulty: session.difficulty,
          questionIndex: nextIndex,
          targetCategory: category,
          resumeText: resumeCtx.resumeText,
          resumeAnalysis: resumeCtx.resumeAnalysis,
          jdText: session.jdText || null,
          previousQuestions: session.questions.map((q) => q.questionText),
        });

        db.prepare(
          `INSERT INTO interview_questions (interview_id, question_index, category, difficulty, question_text, expected_concepts_json, reference_answer)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          interviewId,
          nextIndex,
          nextQ.category,
          session.difficulty,
          nextQ.questionText,
          JSON.stringify(nextQ.expectedConcepts),
          nextQ.referenceAnswer
        );

        const updated = buildInterviewSession(interviewId, req.user!.id);
        res.json({ interview: updated });
      } catch (err) {
        res.status(502).json({
          error:
            err instanceof Error ? err.message : 'Unable to generate the next interview question.',
        });
      }
    }
  );

  app.post(
    '/api/interviews/:id/follow-up',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const interviewId = Number(req.params.id);
        const { questionId } = req.body as { questionId?: number };
        const session = buildInterviewSession(interviewId, req.user!.id);

        if (!session) {
          res.status(404).json({ error: 'Interview session not found.' });
          return;
        }
        if (session.status === 'completed') {
          res.status(400).json({ error: 'This interview session is already completed.' });
          return;
        }

        const anchorQuestion = session.questions.find((q) => q.id === Number(questionId));
        if (!anchorQuestion || !anchorQuestion.answer) {
          res.status(400).json({
            error: 'Submit an answer to the current question before requesting a follow-up probe.',
          });
          return;
        }

        const followUp = await generateFollowUpQuestion({
          jobRole: session.jobRole,
          difficulty: session.difficulty,
          previousQuestion: anchorQuestion.questionText,
          candidateAnswer: anchorQuestion.answer.answerText,
          missingConcepts: anchorQuestion.answer.evaluation.missingConcepts,
          existingQuestions: session.questions.map((q) => q.questionText),
        });

        const nextIndex = session.questions.length;
        db.prepare(
          `INSERT INTO interview_questions (interview_id, question_index, category, difficulty, question_text, expected_concepts_json, reference_answer)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          interviewId,
          nextIndex,
          followUp.category,
          session.difficulty,
          followUp.questionText,
          JSON.stringify(followUp.expectedConcepts),
          followUp.referenceAnswer
        );

        // Increase target question count if appending beyond original count
        if (nextIndex + 1 > session.targetQuestionCount) {
          db.prepare('UPDATE interviews SET target_question_count = ? WHERE id = ?').run(
            nextIndex + 1,
            interviewId
          );
        }

        const updated = buildInterviewSession(interviewId, req.user!.id);
        res.json({ interview: updated });
      } catch (err) {
        res.status(502).json({
          error:
            err instanceof Error ? err.message : 'Unable to generate follow-up interview probe.',
        });
      }
    }
  );

  app.post(
    '/api/face-communication/check',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const { jobRole, questionText, answerExcerpt, faceSnapshotBase64 } = req.body as {
          jobRole?: JobRole;
          questionText?: string;
          answerExcerpt?: string;
          faceSnapshotBase64?: string;
        };

        const settings = getAdminSettingsState();
        if (!settings.faceCoachingEnabled) {
          res.status(403).json({
            error: 'Face communication coaching is currently disabled by the administrator.',
          });
          return;
        }

        const parsedImg = parseFaceSnapshotDataUrl(faceSnapshotBase64);
        if (!parsedImg) {
          res.status(400).json({
            error: 'A valid camera snapshot (JPEG/PNG/WebP) is required.',
          });
          return;
        }

        const safeRole: JobRole =
          jobRole && VALID_ROLES.includes(jobRole) ? jobRole : 'Software Engineer';

        const faceCommunication = await evaluateFaceCommunicationWithGemini({
          imageBase64: parsedImg.imageBase64,
          mimeType: parsedImg.mimeType,
          jobRole: safeRole,
          questionText: typeof questionText === 'string' ? questionText.slice(0, 300) : undefined,
          answerExcerpt: typeof answerExcerpt === 'string' ? answerExcerpt.slice(0, 400) : undefined,
        });

        res.json({ faceCommunication });
      } catch (err) {
        res.status(502).json({
          error:
            err instanceof Error
              ? err.message
              : 'Unable to analyze camera presence with Gemini AI.',
        });
      }
    }
  );

  app.post(
    '/api/interviews/:id/face-check',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const interviewId = Number(req.params.id);
        const { questionId, faceSnapshotBase64 } = req.body as {
          questionId?: number;
          faceSnapshotBase64?: string;
        };

        const settings = getAdminSettingsState();
        if (!settings.faceCoachingEnabled) {
          res.status(403).json({
            error: 'Face communication coaching is currently disabled by the administrator.',
          });
          return;
        }

        const parsedImg = parseFaceSnapshotDataUrl(faceSnapshotBase64);
        if (!parsedImg) {
          res.status(400).json({
            error: 'A valid camera snapshot (JPEG/PNG/WebP) is required.',
          });
          return;
        }

        const interview = db
          .prepare('SELECT id, job_role FROM interviews WHERE id = ? AND user_id = ?')
          .get(interviewId, req.user!.id) as { id: number; job_role: JobRole } | undefined;

        if (!interview) {
          res.status(404).json({ error: 'Interview session not found.' });
          return;
        }

        let questionText: string | undefined;
        if (questionId) {
          const qRow = db
            .prepare('SELECT question_text FROM interview_questions WHERE id = ? AND interview_id = ?')
            .get(Number(questionId), interviewId) as { question_text: string } | undefined;
          questionText = qRow?.question_text;
        }

        const faceCommunication = await evaluateFaceCommunicationWithGemini({
          imageBase64: parsedImg.imageBase64,
          mimeType: parsedImg.mimeType,
          jobRole: interview.job_role,
          questionText,
        });

        res.json({ faceCommunication });
      } catch (err) {
        res.status(502).json({
          error:
            err instanceof Error
              ? err.message
              : 'Unable to analyze camera presence with Gemini AI.',
        });
      }
    }
  );

  app.post('/api/interviews/:id/answer', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const interviewId = Number(req.params.id);
      const { questionId, answerText, inputMode, durationSeconds, faceSnapshotBase64 } =
        req.body as {
          questionId?: number;
          answerText?: string;
          inputMode?: 'text' | 'voice';
          durationSeconds?: number;
          faceSnapshotBase64?: string | null;
        };

      const cleanedAnswer = (answerText || '').trim();
      if (cleanedAnswer.length < 10) {
        res.status(400).json({
          error: 'Please provide a more complete answer (at least 10 characters) before submitting.',
        });
        return;
      }

      const interview = db
        .prepare('SELECT id, job_role, difficulty, status FROM interviews WHERE id = ? AND user_id = ?')
        .get(interviewId, req.user!.id) as
        | { id: number; job_role: JobRole; difficulty: DifficultyLevel; status: string }
        | undefined;

      if (!interview) {
        res.status(404).json({ error: 'Interview session not found.' });
        return;
      }
      if (interview.status === 'completed') {
        res.status(400).json({ error: 'This interview is already completed.' });
        return;
      }

      const qRow = db
        .prepare(
          `SELECT id, category, question_text, expected_concepts_json, reference_answer
           FROM interview_questions
           WHERE id = ? AND interview_id = ?`
        )
        .get(Number(questionId), interviewId) as
        | {
            id: number;
            category: QuestionCategory;
            question_text: string;
            expected_concepts_json: string;
            reference_answer: string;
          }
        | undefined;

      if (!qRow) {
        res.status(404).json({ error: 'Interview question not found.' });
        return;
      }

      const settings = getAdminSettingsState();
      const parsedSnapshot = settings.faceCoachingEnabled
        ? parseFaceSnapshotDataUrl(faceSnapshotBase64)
        : null;

      const [evaluation, faceCommunication] = await Promise.all([
        evaluateAnswerWithGemini({
          jobRole: interview.job_role,
          difficulty: interview.difficulty,
          category: qRow.category,
          questionText: qRow.question_text,
          expectedConcepts: JSON.parse(qRow.expected_concepts_json) as string[],
          referenceAnswer: qRow.reference_answer,
          candidateAnswer: cleanedAnswer,
        }),
        parsedSnapshot
          ? evaluateFaceCommunicationWithGemini({
              imageBase64: parsedSnapshot.imageBase64,
              mimeType: parsedSnapshot.mimeType,
              jobRole: interview.job_role,
              questionText: qRow.question_text,
              answerExcerpt: cleanedAnswer,
            }).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (faceCommunication) {
        evaluation.faceCommunication = faceCommunication;
      }

      const mode = inputMode === 'voice' ? 'voice' : 'text';
      const dur = Math.max(0, Math.round(Number(durationSeconds) || 0));

      db.prepare(
        `INSERT INTO interview_answers (question_id, interview_id, user_id, answer_text, input_mode, duration_seconds, question_score, evaluation_json, submitted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(question_id) DO UPDATE SET
           answer_text = excluded.answer_text,
           input_mode = excluded.input_mode,
           duration_seconds = excluded.duration_seconds,
           question_score = excluded.question_score,
           evaluation_json = excluded.evaluation_json,
           submitted_at = datetime('now')`
      ).run(
        qRow.id,
        interviewId,
        req.user!.id,
        cleanedAnswer,
        mode,
        dur,
        evaluation.questionScore,
        JSON.stringify(evaluation)
      );

      const updated = buildInterviewSession(interviewId, req.user!.id);
      res.json({ evaluation, interview: updated });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to evaluate answer with Gemini AI.',
      });
    }
  });

  app.post('/api/interviews/:id/complete', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const interviewId = Number(req.params.id);
      const { totalDurationSeconds } = req.body as { totalDurationSeconds?: number };

      const session = buildInterviewSession(interviewId, req.user!.id);
      if (!session) {
        res.status(404).json({ error: 'Interview session not found.' });
        return;
      }

      const answered = session.questions.filter((q) => q.answer);
      if (answered.length === 0) {
        res.status(400).json({
          error: 'Please submit at least one answer before completing the interview.',
        });
        return;
      }

      const summary = await generateInterviewSummary({
        jobRole: session.jobRole,
        difficulty: session.difficulty,
        qaRecords: answered.map((q) => ({
          category: q.category,
          questionText: q.questionText,
          answerText: q.answer!.answerText,
          questionScore: q.answer!.evaluation.questionScore,
          technicalCorrectness: q.answer!.evaluation.technicalCorrectness,
          explanationQuality: q.answer!.evaluation.explanationQuality,
          aiFeedback: q.answer!.evaluation.aiFeedback,
        })),
      });

      const duration = Math.max(
        session.durationSeconds,
        Math.round(Number(totalDurationSeconds) || 0)
      );

      db.prepare(
        `UPDATE interviews
         SET status = 'completed',
             overall_score = ?,
             technical_score = ?,
             communication_score = ?,
             duration_seconds = ?,
             summary_json = ?,
             completed_at = datetime('now')
         WHERE id = ? AND user_id = ?`
      ).run(
        summary.overallScore,
        summary.technicalPerformance,
        summary.communicationScore,
        duration,
        JSON.stringify(summary),
        interviewId,
        req.user!.id
      );

      const completed = buildInterviewSession(interviewId, req.user!.id);
      res.json({ interview: completed });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error ? err.message : 'Unable to generate final interview summary.',
      });
    }
  });

  // --- PERFORMANCE DASHBOARD STATS ---
  app.get('/api/dashboard/stats', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;

    const allInterviews = db
      .prepare(
        `SELECT id, job_role, status, overall_score, technical_score, communication_score,
                summary_json, created_at, completed_at
         FROM interviews
         WHERE user_id = ?
         ORDER BY created_at ASC, id ASC`
      )
      .all(userId) as Array<{
      id: number;
      job_role: string;
      status: string;
      overall_score: number | null;
      technical_score: number | null;
      communication_score: number | null;
      summary_json: string | null;
      created_at: string;
      completed_at: string | null;
    }>;

    const completed = allInterviews.filter((i) => i.status === 'completed' && i.overall_score !== null);

    const answeredRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM interview_answers WHERE user_id = ?')
      .get(userId) as { cnt: number };

    const latestResume = db
      .prepare(
        `SELECT r.file_name, ra.estimated_score
         FROM resumes r
         LEFT JOIN resume_analyses ra ON ra.resume_id = r.id
         WHERE r.user_id = ?
         ORDER BY r.created_at DESC, r.id DESC
         LIMIT 1`
      )
      .get(userId) as { file_name: string; estimated_score: number | null } | undefined;

    const categoryRows = db
      .prepare(
        `SELECT q.category, AVG(a.question_score) AS avg_score, COUNT(*) AS cnt
         FROM interview_answers a
         JOIN interview_questions q ON q.id = a.question_id
         WHERE a.user_id = ?
         GROUP BY q.category`
      )
      .all(userId) as Array<{ category: string; avg_score: number; cnt: number }>;

    const answerEvalRows = db
      .prepare('SELECT evaluation_json FROM interview_answers WHERE user_id = ?')
      .all(userId) as Array<{ evaluation_json: string }>;

    const parsedEvals = answerEvalRows
      .map((r) => {
        try {
          return JSON.parse(r.evaluation_json) as AnswerEvaluation;
        } catch {
          return null;
        }
      })
      .filter((e): e is AnswerEvaluation => e !== null);

    const avg = (arr: number[]) =>
      arr.length > 0 ? Math.round(arr.reduce((s, n) => s + n, 0) / arr.length) : 0;

    const latestCompleted = completed[completed.length - 1];
    const latestSummary = latestCompleted?.summary_json
      ? (JSON.parse(latestCompleted.summary_json) as InterviewSummaryReport)
      : null;

    const stats: DashboardStats = {
      totalInterviews: allInterviews.length,
      completedInterviews: completed.length,
      totalQuestionsAnswered: answeredRow.cnt,
      averageInterviewScore: avg(completed.map((c) => c.overall_score || 0)),
      averageTechnicalScore: avg(completed.map((c) => c.technical_score || 0)),
      averageCommunicationScore: avg(completed.map((c) => c.communication_score || 0)),
      latestResumeScore: latestResume?.estimated_score ?? null,
      latestResumeFileName: latestResume?.file_name ?? null,
      scoreTrend: completed.map((c, idx) => ({
        id: c.id,
        date: (c.completed_at || c.created_at).slice(0, 10),
        label: `Session ${idx + 1}`,
        jobRole: c.job_role,
        overallScore: c.overall_score || 0,
        technicalScore: c.technical_score || 0,
        communicationScore: c.communication_score || 0,
      })),
      categoryBreakdown: categoryRows.map((c) => ({
        category: c.category,
        averageScore: Math.round(c.avg_score || 0),
        count: c.cnt,
      })),
      rubricAverages: {
        technicalCorrectness: avg(parsedEvals.map((e) => e.technicalCorrectness)),
        relevanceScore: avg(parsedEvals.map((e) => e.relevanceScore)),
        completenessScore: avg(parsedEvals.map((e) => e.completenessScore)),
        explanationQuality: avg(parsedEvals.map((e) => e.explanationQuality)),
        keywordCoverage: avg(
          parsedEvals.map((e) => e.nlpMetrics?.keywordCoveragePercent || 0)
        ),
      },
      recentStrengths: latestSummary?.strengths || [],
      recentWeaknesses: latestSummary?.weaknesses || [],
      topRecommendations: latestSummary?.recommendedLearningTopics || [],
    };

    res.json({ stats });
  });

  // --- AI COACH CHATBOT ROUTES ---
  app.get('/api/coach/messages', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT id, user_id, role, content, created_at
         FROM coach_messages
         WHERE user_id = ?
         ORDER BY id ASC
         LIMIT 100`
      )
      .all(req.user!.id) as Array<{
      id: number;
      user_id: number;
      role: 'user' | 'assistant';
      content: string;
      created_at: string;
    }>;

    const messages: CoachMessage[] = rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      role: r.role,
      content: r.content,
      createdAt: r.created_at,
    }));

    res.json({ messages });
  });

  app.post('/api/coach/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { message } = req.body as { message?: string };
      const cleaned = (message || '').trim().slice(0, 2000);
      if (!cleaned) {
        res.status(400).json({ error: 'Please enter a message for the AI Coach.' });
        return;
      }

      const userId = req.user!.id;
      const resumeCtx = getLatestResumeContext(userId);
      const resumeSummary = resumeCtx.resumeAnalysis
        ? `Candidate: ${resumeCtx.resumeAnalysis.candidateName || req.user!.name}, Est. Score: ${resumeCtx.resumeAnalysis.estimatedScore}/100, Skills: ${[
            ...resumeCtx.resumeAnalysis.technicalSkills.languages,
            ...resumeCtx.resumeAnalysis.technicalSkills.frameworks,
          ]
            .slice(0, 12)
            .join(', ')}. Strengths: ${resumeCtx.resumeAnalysis.strengths.slice(0, 3).join('; ')}`
        : resumeCtx.resumeText
        ? `Resume uploaded (${resumeCtx.resumeText.slice(0, 1200)}...)`
        : null;

      const recentInterviews = db
        .prepare(
          `SELECT job_role, difficulty, overall_score, technical_score, communication_score
           FROM interviews
           WHERE user_id = ? AND status = 'completed'
           ORDER BY id DESC
           LIMIT 3`
        )
        .all(userId) as Array<{
        job_role: string;
        difficulty: string;
        overall_score: number | null;
        technical_score: number | null;
        communication_score: number | null;
      }>;

      const recentPerformanceSummary =
        recentInterviews.length > 0
          ? recentInterviews
              .map(
                (i) =>
                  `${i.job_role} (${i.difficulty}): Overall ${i.overall_score ?? 0}%, Tech ${i.technical_score ?? 0}%, Comm ${i.communication_score ?? 0}%`
              )
              .join(' | ')
          : null;

      const priorRows = db
        .prepare(
          `SELECT role, content
           FROM coach_messages
           WHERE user_id = ?
           ORDER BY id DESC
           LIMIT 12`
        )
        .all(userId) as Array<{ role: 'user' | 'assistant'; content: string }>;

      const replyText = await generateCoachChatReply({
        candidateName: req.user!.name,
        targetRole: req.user!.targetRole,
        resumeSummary,
        recentPerformanceSummary,
        history: priorRows.reverse(),
        userMessage: cleaned,
      });

      db.exec('BEGIN IMMEDIATE');
      let userMsgId: number;
      let assistantMsgId: number;
      try {
        const uRes = db
          .prepare(`INSERT INTO coach_messages (user_id, role, content) VALUES (?, 'user', ?)`)
          .run(userId, cleaned);
        userMsgId = Number(uRes.lastInsertRowid);

        const aRes = db
          .prepare(`INSERT INTO coach_messages (user_id, role, content) VALUES (?, 'assistant', ?)`)
          .run(userId, replyText);
        assistantMsgId = Number(aRes.lastInsertRowid);
        db.exec('COMMIT');
      } catch (txErr) {
        db.exec('ROLLBACK');
        throw txErr;
      }

      const fetchMsg = db.prepare(
        'SELECT id, user_id, role, content, created_at FROM coach_messages WHERE id = ?'
      );
      const uRow = fetchMsg.get(userMsgId) as {
        id: number;
        user_id: number;
        role: 'user' | 'assistant';
        content: string;
        created_at: string;
      };
      const aRow = fetchMsg.get(assistantMsgId) as {
        id: number;
        user_id: number;
        role: 'user' | 'assistant';
        content: string;
        created_at: string;
      };

      res.status(201).json({
        userMessage: {
          id: uRow.id,
          userId: uRow.user_id,
          role: uRow.role,
          content: uRow.content,
          createdAt: uRow.created_at,
        } satisfies CoachMessage,
        assistantMessage: {
          id: aRow.id,
          userId: aRow.user_id,
          role: aRow.role,
          content: aRow.content,
          createdAt: aRow.created_at,
        } satisfies CoachMessage,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to reach AI Coach right now.',
      });
    }
  });

  app.delete('/api/coach/messages', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare('DELETE FROM coach_messages WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  // --- ADMIN CLAIM & RBAC CONSOLE ROUTES ---
  app.post('/api/admin/claim', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { passcode } = req.body as { passcode?: string };
      const submitted = (passcode || '').trim();
      const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();

      if (envPasscode) {
        const a = crypto.createHash('sha256').update(submitted).digest();
        const b = crypto.createHash('sha256').update(envPasscode).digest();
        if (!submitted || !crypto.timingSafeEqual(a, b)) {
          res.status(403).json({ error: 'Invalid admin passcode.' });
          return;
        }
        db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(req.user!.id);
        res.json({ user: getUserById(req.user!.id) });
        return;
      }

      const adminRow = db
        .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'")
        .get() as { cnt: number };
      const existingClaimHash = getAppSetting('admin_claim_hash', '');

      if (adminRow.cnt > 0 || existingClaimHash) {
        res.status(403).json({
          error:
            'An administrator has already claimed this workspace. Ask an existing admin to promote your account.',
        });
        return;
      }

      if (submitted.length < 8) {
        res.status(400).json({
          error: 'Choose an initial admin setup passcode of at least 8 characters.',
        });
        return;
      }

      const claimHash = await hashPassword(submitted);
      db.exec('BEGIN IMMEDIATE');
      try {
        const doubleCheckAdmin = db
          .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'")
          .get() as { cnt: number };
        if (doubleCheckAdmin.cnt > 0) {
          db.exec('ROLLBACK');
          res.status(403).json({ error: 'Administrator role has already been claimed.' });
          return;
        }
        setAppSetting('admin_claim_hash', claimHash);
        db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(req.user!.id);
        db.exec('COMMIT');
      } catch (innerErr) {
        db.exec('ROLLBACK');
        throw innerErr;
      }

      res.json({ user: getUserById(req.user!.id) });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to process admin setup.',
      });
    }
  });

  app.get('/api/admin/overview', requireAuth, requireAdmin, (_req, res) => {
    const userCounts = db
      .prepare(
        `SELECT COUNT(*) AS total_users,
                SUM(CASE WHEN is_active != 0 THEN 1 ELSE 0 END) AS active_users,
                SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END) AS admin_count
         FROM users`
      )
      .get() as { total_users: number; active_users: number; admin_count: number };

    const resumeCountRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM resumes')
      .get() as { cnt: number };

    const interviewCounts = db
      .prepare(
        `SELECT COUNT(*) AS total_interviews,
                SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_interviews,
                AVG(CASE WHEN status = 'completed' AND overall_score IS NOT NULL THEN overall_score END) AS avg_score
         FROM interviews`
      )
      .get() as {
      total_interviews: number;
      completed_interviews: number;
      avg_score: number | null;
    };

    const evalRows = db
      .prepare('SELECT evaluation_json FROM interview_answers')
      .all() as Array<{ evaluation_json: string }>;

    const presenceScores: number[] = [];
    for (const row of evalRows) {
      try {
        const parsed = JSON.parse(row.evaluation_json) as AnswerEvaluation;
        if (parsed.faceCommunication?.overallPresenceScore !== undefined) {
          presenceScores.push(parsed.faceCommunication.overallPresenceScore);
        }
      } catch {
        // ignore malformed json
      }
    }

    const roleRows = db
      .prepare(
        `SELECT job_role,
                COUNT(*) AS sessions,
                AVG(CASE WHEN status = 'completed' AND overall_score IS NOT NULL THEN overall_score END) AS avg_score
         FROM interviews
         GROUP BY job_role
         ORDER BY sessions DESC`
      )
      .all() as Array<{ job_role: string; sessions: number; avg_score: number | null }>;

    const overview: AdminOverview = {
      totalUsers: userCounts.total_users || 0,
      activeUsers: userCounts.active_users || 0,
      adminCount: userCounts.admin_count || 0,
      totalResumes: resumeCountRow.cnt || 0,
      totalInterviews: interviewCounts.total_interviews || 0,
      completedInterviews: interviewCounts.completed_interviews || 0,
      averagePlatformScore: Math.round(interviewCounts.avg_score || 0),
      averagePresenceScore:
        presenceScores.length > 0
          ? Math.round(presenceScores.reduce((s, n) => s + n, 0) / presenceScores.length)
          : null,
      roleDistribution: roleRows.map((r) => ({
        jobRole: r.job_role,
        sessions: r.sessions,
        averageScore: Math.round(r.avg_score || 0),
      })),
    };

    res.json({ overview });
  });

  app.get('/api/admin/users', requireAuth, requireAdmin, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.role, u.is_active, u.target_role, u.created_at,
                (SELECT COUNT(*) FROM resumes r WHERE r.user_id = u.id) AS resume_count,
                (SELECT COUNT(*) FROM interviews i WHERE i.user_id = u.id) AS interview_count,
                (SELECT COUNT(*) FROM interviews i WHERE i.user_id = u.id AND i.status = 'completed') AS completed_count,
                (SELECT AVG(i.overall_score) FROM interviews i WHERE i.user_id = u.id AND i.status = 'completed' AND i.overall_score IS NOT NULL) AS avg_score
         FROM users u
         ORDER BY u.created_at DESC, u.id DESC`
      )
      .all() as Array<{
      id: number;
      name: string;
      email: string;
      role: string;
      is_active: number;
      target_role: string;
      created_at: string;
      resume_count: number;
      interview_count: number;
      completed_count: number;
      avg_score: number | null;
    }>;

    const users: AdminUserSummary[] = rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      role: r.role === 'admin' ? 'admin' : 'candidate',
      isActive: r.is_active !== 0,
      targetRole: r.target_role,
      createdAt: r.created_at,
      resumeCount: r.resume_count,
      interviewCount: r.interview_count,
      completedCount: r.completed_count,
      averageScore: r.avg_score !== null ? Math.round(r.avg_score) : null,
    }));

    res.json({ users });
  });

  app.patch('/api/admin/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }

    const { role, isActive } = req.body as { role?: string; isActive?: boolean };
    const existing = getUserById(targetId);
    if (!existing) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (targetId === req.user!.id) {
      if (role && role !== 'admin') {
        res.status(400).json({ error: 'You cannot remove your own administrator role.' });
        return;
      }
      if (isActive === false) {
        res.status(400).json({ error: 'You cannot deactivate your own account.' });
        return;
      }
    }

    const nextRole = role === 'admin' || role === 'candidate' ? role : existing.role;
    const nextActive = typeof isActive === 'boolean' ? (isActive ? 1 : 0) : existing.isActive ? 1 : 0;

    db.prepare('UPDATE users SET role = ?, is_active = ? WHERE id = ?').run(
      nextRole,
      nextActive,
      targetId
    );

    res.json({ user: getUserById(targetId) });
  });

  app.delete(
    '/api/admin/users/:id',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res) => {
      const targetId = Number(req.params.id);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        res.status(400).json({ error: 'Invalid user ID.' });
        return;
      }
      if (targetId === req.user!.id) {
        res.status(400).json({ error: 'You cannot delete your own active admin account.' });
        return;
      }

      const existing = getUserById(targetId);
      if (!existing) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }

      const resumeFiles = db
        .prepare('SELECT stored_path FROM resumes WHERE user_id = ?')
        .all(targetId) as Array<{ stored_path: string }>;

      db.prepare('DELETE FROM users WHERE id = ?').run(targetId);

      for (const file of resumeFiles) {
        const resolved = path.resolve(file.stored_path);
        if (resolved.startsWith(UPLOADS_RESUME_DIR + path.sep)) {
          await fsPromises.unlink(resolved).catch(() => undefined);
        }
      }

      res.json({ ok: true });
    }
  );

  app.get('/api/admin/interviews', requireAuth, requireAdmin, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT i.id, i.user_id, u.name AS candidate_name, u.email AS candidate_email,
                i.job_role, i.difficulty, i.status, i.overall_score, i.technical_score,
                i.communication_score, i.target_question_count, i.created_at, i.completed_at,
                (SELECT COUNT(*) FROM interview_answers a WHERE a.interview_id = i.id) AS answered_count
         FROM interviews i
         JOIN users u ON u.id = i.user_id
         ORDER BY i.created_at DESC, i.id DESC
         LIMIT 50`
      )
      .all() as Array<{
      id: number;
      user_id: number;
      candidate_name: string;
      candidate_email: string;
      job_role: JobRole;
      difficulty: DifficultyLevel;
      status: 'in_progress' | 'completed';
      overall_score: number | null;
      technical_score: number | null;
      communication_score: number | null;
      target_question_count: number;
      created_at: string;
      completed_at: string | null;
      answered_count: number;
    }>;

    const answerPresenceStmt = db.prepare(
      'SELECT evaluation_json FROM interview_answers WHERE interview_id = ?'
    );

    const interviews: AdminInterviewSummary[] = rows.map((r) => {
      const evalRows = answerPresenceStmt.all(r.id) as Array<{ evaluation_json: string }>;
      const pScores: number[] = [];
      for (const er of evalRows) {
        try {
          const parsed = JSON.parse(er.evaluation_json) as AnswerEvaluation;
          if (parsed.faceCommunication?.overallPresenceScore !== undefined) {
            pScores.push(parsed.faceCommunication.overallPresenceScore);
          }
        } catch {
          // ignore
        }
      }

      return {
        id: r.id,
        userId: r.user_id,
        candidateName: r.candidate_name,
        candidateEmail: r.candidate_email,
        jobRole: r.job_role,
        difficulty: r.difficulty,
        status: r.status,
        overallScore: r.overall_score,
        technicalScore: r.technical_score,
        communicationScore: r.communication_score,
        presenceScore:
          pScores.length > 0
            ? Math.round(pScores.reduce((s, n) => s + n, 0) / pScores.length)
            : null,
        answeredCount: r.answered_count,
        targetQuestionCount: r.target_question_count,
        createdAt: r.created_at,
        completedAt: r.completed_at,
      };
    });

    res.json({ interviews });
  });

  app.delete('/api/admin/interviews/:id', requireAuth, requireAdmin, (req, res) => {
    const interviewId = Number(req.params.id);
    if (!Number.isInteger(interviewId) || interviewId <= 0) {
      res.status(400).json({ error: 'Invalid interview ID.' });
      return;
    }
    const result = db.prepare('DELETE FROM interviews WHERE id = ?').run(interviewId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Interview not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/settings', requireAuth, requireAdmin, (_req, res) => {
    res.json({ settings: getAdminSettingsState() });
  });

  app.put('/api/admin/settings', requireAuth, requireAdmin, (req, res) => {
    const {
      allowCandidateRegistration,
      defaultQuestionCount,
      faceCoachingEnabled,
      systemAnnouncement,
    } = req.body as Partial<AdminSettings>;

    if (typeof allowCandidateRegistration === 'boolean') {
      setAppSetting('allowCandidateRegistration', String(allowCandidateRegistration));
    }
    if (typeof defaultQuestionCount === 'number' && [3, 5, 7, 10].includes(defaultQuestionCount)) {
      setAppSetting('defaultQuestionCount', String(defaultQuestionCount));
    }
    if (typeof faceCoachingEnabled === 'boolean') {
      setAppSetting('faceCoachingEnabled', String(faceCoachingEnabled));
    }
    if (typeof systemAnnouncement === 'string') {
      setAppSetting('systemAnnouncement', systemAnnouncement.trim().slice(0, 280));
    }

    res.json({ settings: getAdminSettingsState() });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // --- VITE / STATIC FRONTEND SERVING ---
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`IntervuePrep server running at http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
