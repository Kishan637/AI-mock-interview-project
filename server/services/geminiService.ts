import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AnswerEvaluation,
  DifficultyLevel,
  FaceCommunicationAnalysis,
  InterviewSummaryReport,
  JobRole,
  QuestionCategory,
  ResumeAnalysisData,
} from '../../src/types.ts';
import { computeNlpSimilarity } from './nlpEvaluator.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in the Settings > Secrets panel.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isRateOrQuotaError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('resource_exhausted') ||
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  );
}

function extractUpstreamErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; status?: string } };
    if (parsed?.error?.message) {
      return `${parsed.error.status ? `${parsed.error.status}: ` : ''}${parsed.error.message}`;
    }
  } catch {
    // Plain text error message
  }
  return raw;
}

function mapGeminiError(error: unknown): Error {
  const message = extractUpstreamErrorMessage(error);
  const raw = error instanceof Error ? error.message : String(error);
  const lower = `${message} ${raw}`.toLowerCase();
  console.error('[Gemini API Error]', message.slice(0, 600));

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return new Error(
      'Gemini API authentication failed. Please verify your GEMINI_API_KEY in Settings > Secrets.'
    );
  }
  if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand') || lower.includes('overloaded')) {
    return new Error(
      'Gemini AI is temporarily busy due to high demand. Please wait a few seconds and try again.'
    );
  }
  if (isRateOrQuotaError(lower)) {
    return new Error(
      'Gemini API rate limit or quota reached on the configured key. Wait a moment and retry, or select a billing-enabled GEMINI_API_KEY in Settings > Secrets.'
    );
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return new Error(
      'Requested Gemini model could not be found. Please check model availability.'
    );
  }
  if (lower.includes('fetch') || lower.includes('network') || lower.includes('econnreset')) {
    return new Error(
      'Network issue while contacting Gemini AI. Please retry in a few seconds.'
    );
  }
  return new Error(message || 'Unexpected error communicating with Gemini AI.');
}

function extractRetryDelayMs(message: string, attempt: number): number {
  const match = message.match(/retry in\s+(\d+(?:\.\d+)?)s/i);
  if (match) {
    const parsedMs = Math.ceil(Number(match[1]) * 1000);
    if (Number.isFinite(parsedMs) && parsedMs > 0) {
      return Math.min(parsedMs, 2500);
    }
  }
  return Math.min(900 * (attempt + 1), 2200);
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const lower = msg.toLowerCase();
      const isQuotaZero = lower.includes('limit: 0') || lower.includes('exceeded your current quota');
      const isTransient =
        !isQuotaZero &&
        (isRateOrQuotaError(lower) ||
          lower.includes('503') ||
          lower.includes('unavailable') ||
          lower.includes('500') ||
          lower.includes('timeout') ||
          lower.includes('network'));
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, extractRetryDelayMs(msg, attempt)));
    }
  }
  throw lastError;
}

async function generateContentWithFallback(
  ai: GoogleGenAI,
  params: {
    contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'];
    systemInstruction: string;
    responseSchema: Record<string, unknown>;
  }
) {
  try {
    return await withRetry(
      () =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: params.contents,
          config: {
            systemInstruction: params.systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: params.responseSchema,
          },
        }),
      1
    );
  } catch (primaryErr) {
    const primaryMsg = extractUpstreamErrorMessage(primaryErr);
    const lower = `${primaryMsg} ${primaryErr instanceof Error ? primaryErr.message : ''}`.toLowerCase();
    const shouldFallback =
      isRateOrQuotaError(lower) ||
      lower.includes('not_found') ||
      lower.includes('404') ||
      lower.includes('503') ||
      lower.includes('unavailable');

    if (!shouldFallback) {
      throw mapGeminiError(primaryErr);
    }

    console.warn('[Gemini Fallback] Primary model unavailable, trying gemini-3.1-flash-lite:', primaryMsg.slice(0, 240));
    try {
      return await withRetry(
        () =>
          ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: params.contents,
            config: {
              systemInstruction: params.systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: params.responseSchema,
            },
          }),
        2
      );
    } catch (fallbackErr) {
      throw mapGeminiError(fallbackErr);
    }
  }
}

function parseJsonSafely<T>(rawText: string | undefined, fallbackLabel: string): T {
  const trimmed = (rawText ?? '').trim();
  if (!trimmed) {
    throw new Error(`Gemini AI returned an empty response for ${fallbackLabel}.`);
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1)) as T;
    }
    throw new Error(`Failed to parse structured JSON from Gemini AI for ${fallbackLabel}.`);
  }
}

export async function analyzeResumeWithGemini(
  resumeText: string
): Promise<ResumeAnalysisData> {
  const ai = getGeminiClient();

  const response = await generateContentWithFallback(ai, {
    contents: `Analyze the following candidate resume text carefully and return structured career diagnostics.\n\nRESUME TEXT:\n${resumeText.slice(0, 18000)}`,
    systemInstruction:
      'You are an experienced senior technical recruiter and engineering hiring manager. Extract accurate structured information from the candidate resume without inventing credentials not present. Compute an honest, realistic AI-estimated preparation score (0-100) based on clarity, measurable impact, technical depth, projects, and structure. Provide role compatibility scores (0-100) for all 6 target roles: Python Developer, Java Developer, Web Developer, AI/ML Engineer, Data Analyst, Software Engineer.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        candidateName: { type: Type.STRING },
        summary: { type: Type.STRING },
        education: { type: Type.ARRAY, items: { type: Type.STRING } },
        technicalSkills: {
          type: Type.OBJECT,
          properties: {
            languages: { type: Type.ARRAY, items: { type: Type.STRING } },
            frameworks: { type: Type.ARRAY, items: { type: Type.STRING } },
            tools: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['languages', 'frameworks', 'tools'],
        },
        softSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
        projects: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              technologies: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['title', 'description', 'technologies'],
          },
        },
        internships: { type: Type.ARRAY, items: { type: Type.STRING } },
        workExperience: { type: Type.ARRAY, items: { type: Type.STRING } },
        certifications: { type: Type.ARRAY, items: { type: Type.STRING } },
        estimatedScore: { type: Type.INTEGER },
        strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
        missingSections: { type: Type.ARRAY, items: { type: Type.STRING } },
        skillRecommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
        projectSuggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
        roleCompatibility: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              role: { type: Type.STRING },
              matchScore: { type: Type.INTEGER },
              rationale: { type: Type.STRING },
            },
            required: ['role', 'matchScore', 'rationale'],
          },
        },
      },
      required: [
        'candidateName',
        'summary',
        'education',
        'technicalSkills',
        'softSkills',
        'projects',
        'internships',
        'workExperience',
        'certifications',
        'estimatedScore',
        'strengths',
        'missingSections',
        'skillRecommendations',
        'projectSuggestions',
        'roleCompatibility',
      ],
    },
  });

  const parsed = parseJsonSafely<Omit<ResumeAnalysisData, 'scoreDisclaimer'>>(
    response.text,
    'resume analysis'
  );

  return {
    ...parsed,
    estimatedScore: Math.max(0, Math.min(100, Math.round(parsed.estimatedScore || 0))),
    roleCompatibility: (parsed.roleCompatibility || []).map((r) => ({
      ...r,
      matchScore: Math.max(0, Math.min(100, Math.round(r.matchScore || 0))),
    })),
    scoreDisclaimer:
      'This score is an AI-generated preparation estimate based on resume structure, clarity, and quantified technical impact—not an official ATS or hiring decision.',
  };
}

export interface GeneratedQuestionPayload {
  category: QuestionCategory;
  questionText: string;
  expectedConcepts: string[];
  referenceAnswer: string;
}

export async function generateInterviewQuestion(params: {
  jobRole: JobRole;
  difficulty: DifficultyLevel;
  questionIndex: number;
  targetCategory: QuestionCategory;
  resumeText?: string | null;
  resumeAnalysis?: ResumeAnalysisData | null;
  jdText?: string | null;
  previousQuestions: string[];
}): Promise<GeneratedQuestionPayload> {
  const ai = getGeminiClient();
  const {
    jobRole,
    difficulty,
    questionIndex,
    targetCategory,
    resumeText,
    resumeAnalysis,
    jdText,
    previousQuestions,
  } = params;

  const resumeContext = resumeAnalysis
    ? JSON.stringify({
        candidateName: resumeAnalysis.candidateName,
        technicalSkills: resumeAnalysis.technicalSkills,
        projects: resumeAnalysis.projects,
        internships: resumeAnalysis.internships,
        workExperience: resumeAnalysis.workExperience,
      })
    : resumeText
    ? resumeText.slice(0, 4000)
    : 'No resume uploaded; focus on core role competencies.';

  const jdSection = jdText && jdText.trim()
    ? `\nTARGET JOB DESCRIPTION EXCERPT:\n${jdText.trim().slice(0, 3500)}\n`
    : '';

  const previousList =
    previousQuestions.length > 0
      ? previousQuestions.map((q, idx) => `${idx + 1}. ${q}`).join('\n')
      : 'None yet.';

  const response = await generateContentWithFallback(ai, {
    contents: `Generate interview question #${questionIndex + 1} for a candidate interviewing for "${jobRole}" at "${difficulty}" difficulty.
Target Category: "${targetCategory}"

CANDIDATE RESUME CONTEXT:
${resumeContext}
${jdSection}
PREVIOUSLY ASKED QUESTIONS (DO NOT REPEAT OR CLOSELY PARAPHRASE THESE):
${previousList}`,
    systemInstruction:
      'You are conducting a realistic, personalized technical and behavioral job interview. Generate exactly ONE crisp, focused interview question matching the target category, job role, difficulty level, candidate background, and any provided job description. Also provide 4-7 concise expectedConcepts (technical keywords/concepts a strong answer covers) and a high-quality referenceAnswer (3-5 sentences) for internal grading comparison.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        category: { type: Type.STRING },
        questionText: { type: Type.STRING },
        expectedConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
        referenceAnswer: { type: Type.STRING },
      },
      required: ['category', 'questionText', 'expectedConcepts', 'referenceAnswer'],
    },
  });

  const parsed = parseJsonSafely<GeneratedQuestionPayload>(
    response.text,
    'interview question generation'
  );

  return {
    category: targetCategory,
    questionText: parsed.questionText.trim(),
    expectedConcepts: (parsed.expectedConcepts || []).slice(0, 8),
    referenceAnswer: parsed.referenceAnswer.trim(),
  };
}

export async function generateFollowUpQuestion(params: {
  jobRole: JobRole;
  difficulty: DifficultyLevel;
  previousQuestion: string;
  candidateAnswer: string;
  missingConcepts: string[];
  existingQuestions: string[];
}): Promise<GeneratedQuestionPayload> {
  const ai = getGeminiClient();
  const {
    jobRole,
    difficulty,
    previousQuestion,
    candidateAnswer,
    missingConcepts,
    existingQuestions,
  } = params;

  const response = await generateContentWithFallback(ai, {
    contents: `You are interviewing a "${jobRole}" candidate (${difficulty} difficulty).

Original Question: ${previousQuestion}
Candidate's Answer: ${candidateAnswer}
Concepts Not Yet Covered: ${missingConcepts.join(', ') || 'None specified'}

Already Asked Questions (do not repeat):
${existingQuestions.map((q, i) => `${i + 1}. ${q}`).join('\n')}`,
    systemInstruction:
      'Ask ONE sharp, realistic interviewer follow-up probe that builds directly on what the candidate just answered—either testing a trade-off, edge case, failure mode, or an uncovered concept from their response. Return expectedConcepts and a concise referenceAnswer.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        category: { type: Type.STRING },
        questionText: { type: Type.STRING },
        expectedConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
        referenceAnswer: { type: Type.STRING },
      },
      required: ['category', 'questionText', 'expectedConcepts', 'referenceAnswer'],
    },
  });

  const parsed = parseJsonSafely<GeneratedQuestionPayload>(
    response.text,
    'follow-up question generation'
  );

  return {
    category: 'Scenario-based',
    questionText: parsed.questionText.trim(),
    expectedConcepts: (parsed.expectedConcepts || []).slice(0, 8),
    referenceAnswer: parsed.referenceAnswer.trim(),
  };
}

export async function analyzeJobDescriptionMatchWithGemini(params: {
  resumeText: string;
  targetTitle: string;
  jdText: string;
}) {
  const ai = getGeminiClient();
  const { resumeText, targetTitle, jdText } = params;

  const nlpCheck = computeNlpSimilarity({
    candidateAnswer: resumeText.slice(0, 12000),
    referenceAnswer: jdText.slice(0, 8000),
    questionText: targetTitle,
    expectedConcepts: [],
  });

  const response = await generateContentWithFallback(ai, {
    contents: `Compare the candidate's resume against the target Job Description.

Target Role Title: ${targetTitle || 'Target Role'}

JOB DESCRIPTION:
${jdText.slice(0, 10000)}

CANDIDATE RESUME:
${resumeText.slice(0, 14000)}

Auxiliary TF-IDF Cosine Lexical Alignment: ${nlpCheck.tfidfCosineSimilarity}%`,
    systemInstruction:
      'You are an experienced technical recruiter and hiring manager. Compare the candidate resume faithfully against the job description without fabricating skills the candidate lacks. Return an honest overallFitScore (0-100), matchedSkills, missingSkills, up to 4 tailoredBulletSuggestions (rephrasing existing experience to highlight relevant impact without inventing credentials), preparationFocus topics for interviews, and a concise summaryAssessment.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        overallFitScore: { type: Type.INTEGER },
        matchedSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
        missingSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
        tailoredBulletSuggestions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              originalFocus: { type: Type.STRING },
              improvedBullet: { type: Type.STRING },
            },
            required: ['originalFocus', 'improvedBullet'],
          },
        },
        preparationFocus: { type: Type.ARRAY, items: { type: Type.STRING } },
        summaryAssessment: { type: Type.STRING },
      },
      required: [
        'overallFitScore',
        'matchedSkills',
        'missingSkills',
        'tailoredBulletSuggestions',
        'preparationFocus',
        'summaryAssessment',
      ],
    },
  });

  const parsed = parseJsonSafely<{
    overallFitScore: number;
    matchedSkills: string[];
    missingSkills: string[];
    tailoredBulletSuggestions: Array<{ originalFocus: string; improvedBullet: string }>;
    preparationFocus: string[];
    summaryAssessment: string;
  }>(response.text, 'job description match');

  return {
    overallFitScore: Math.max(0, Math.min(100, Math.round(parsed.overallFitScore || 0))),
    tfidfLexicalScore: nlpCheck.tfidfCosineSimilarity,
    matchedSkills: parsed.matchedSkills || [],
    missingSkills: parsed.missingSkills || [],
    tailoredBulletSuggestions: parsed.tailoredBulletSuggestions || [],
    preparationFocus: parsed.preparationFocus || [],
    summaryAssessment: parsed.summaryAssessment || '',
  };
}

export async function evaluateAnswerWithGemini(params: {
  jobRole: JobRole;
  difficulty: DifficultyLevel;
  category: QuestionCategory;
  questionText: string;
  expectedConcepts: string[];
  referenceAnswer: string;
  candidateAnswer: string;
}): Promise<AnswerEvaluation> {
  const ai = getGeminiClient();
  const {
    jobRole,
    difficulty,
    category,
    questionText,
    expectedConcepts,
    referenceAnswer,
    candidateAnswer,
  } = params;

  const nlpMetrics = computeNlpSimilarity({
    candidateAnswer,
    referenceAnswer,
    questionText,
    expectedConcepts,
  });

  const response = await generateContentWithFallback(ai, {
    contents: `Evaluate the candidate's interview answer.

Job Role: ${jobRole}
Difficulty: ${difficulty}
Question Category: ${category}
Question: ${questionText}
Expected Concepts: ${expectedConcepts.join(', ')}
Reference Answer: ${referenceAnswer}

Candidate Answer:
${candidateAnswer}

Auxiliary NLP Metrics (lexical overlap signal only, NOT proof of factual correctness):
- TF-IDF Cosine Similarity: ${nlpMetrics.tfidfCosineSimilarity}%
- Keyword Coverage: ${nlpMetrics.keywordCoveragePercent}%`,
    systemInstruction:
      'You are an objective, constructive technical interviewer. Grade the candidate answer strictly on conceptual accuracy, relevance, completeness, and clarity—never reward keyword stuffing or high lexical similarity if the reasoning is wrong. Return scores from 0 to 100 for technicalCorrectness, relevanceScore, completenessScore, and explanationQuality, plus actionable feedback, missing concepts, a clear correct answer explanation, and concrete improvement suggestions.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        technicalCorrectness: { type: Type.INTEGER },
        relevanceScore: { type: Type.INTEGER },
        completenessScore: { type: Type.INTEGER },
        explanationQuality: { type: Type.INTEGER },
        aiFeedback: { type: Type.STRING },
        missingConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
        correctAnswerExplanation: { type: Type.STRING },
        improvementSuggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: [
        'technicalCorrectness',
        'relevanceScore',
        'completenessScore',
        'explanationQuality',
        'aiFeedback',
        'missingConcepts',
        'correctAnswerExplanation',
        'improvementSuggestions',
      ],
    },
  });

  const parsed = parseJsonSafely<{
    technicalCorrectness: number;
    relevanceScore: number;
    completenessScore: number;
    explanationQuality: number;
    aiFeedback: string;
    missingConcepts: string[];
    correctAnswerExplanation: string;
    improvementSuggestions: string[];
  }>(response.text, 'answer evaluation');

  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n || 0)));
  const technicalCorrectness = clamp(parsed.technicalCorrectness);
  const relevanceScore = clamp(parsed.relevanceScore);
  const completenessScore = clamp(parsed.completenessScore);
  const explanationQuality = clamp(parsed.explanationQuality);

  // Weighted conceptual score (90%) + capped NLP terminology alignment bonus/signal (10%)
  // Guardrail: if AI technical correctness is very low (<35), do not let TF-IDF inflate the score
  const aiComposite =
    technicalCorrectness * 0.4 +
    relevanceScore * 0.25 +
    completenessScore * 0.2 +
    explanationQuality * 0.15;

  const nlpAlignment =
    technicalCorrectness < 35
      ? Math.min(nlpMetrics.keywordCoveragePercent, technicalCorrectness)
      : nlpMetrics.tfidfCosineSimilarity * 0.5 + nlpMetrics.keywordCoveragePercent * 0.5;

  const questionScore = clamp(aiComposite * 0.9 + nlpAlignment * 0.1);

  return {
    questionScore,
    technicalCorrectness,
    relevanceScore,
    completenessScore,
    explanationQuality,
    aiFeedback: parsed.aiFeedback,
    missingConcepts: parsed.missingConcepts || [],
    correctAnswerExplanation: parsed.correctAnswerExplanation,
    improvementSuggestions: parsed.improvementSuggestions || [],
    nlpMetrics,
  };
}

export async function generateInterviewSummary(params: {
  jobRole: JobRole;
  difficulty: DifficultyLevel;
  qaRecords: Array<{
    category: string;
    questionText: string;
    answerText: string;
    questionScore: number;
    technicalCorrectness: number;
    explanationQuality: number;
    aiFeedback: string;
  }>;
}): Promise<InterviewSummaryReport> {
  const ai = getGeminiClient();
  const { jobRole, difficulty, qaRecords } = params;

  const avgOverall =
    qaRecords.length > 0
      ? Math.round(qaRecords.reduce((sum, r) => sum + r.questionScore, 0) / qaRecords.length)
      : 0;
  const avgTech =
    qaRecords.length > 0
      ? Math.round(
          qaRecords.reduce((sum, r) => sum + r.technicalCorrectness, 0) / qaRecords.length
        )
      : 0;
  const avgComm =
    qaRecords.length > 0
      ? Math.round(
          qaRecords.reduce((sum, r) => sum + r.explanationQuality, 0) / qaRecords.length
        )
      : 0;

  const response = await generateContentWithFallback(ai, {
    contents: `Generate a comprehensive final mock interview report for a "${jobRole}" (${difficulty}) session.

QUESTION & ANSWER LOG:
${JSON.stringify(qaRecords, null, 2)}`,
    systemInstruction:
      'You are a senior career coach and engineering hiring panelist. Synthesize the candidate performance across all answered questions into clear strengths, weaknesses, technical improvements, communication suggestions, recommended study topics, a concise executiveSummary, and up to 2 sampleBetterAnswers illustrating stronger responses for their weakest answers.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        executiveSummary: { type: Type.STRING },
        strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
        weaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
        technicalImprovements: { type: Type.ARRAY, items: { type: Type.STRING } },
        communicationSuggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
        recommendedLearningTopics: { type: Type.ARRAY, items: { type: Type.STRING } },
        sampleBetterAnswers: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              question: { type: Type.STRING },
              improvedSampleAnswer: { type: Type.STRING },
            },
            required: ['question', 'improvedSampleAnswer'],
          },
        },
      },
      required: [
        'executiveSummary',
        'strengths',
        'weaknesses',
        'technicalImprovements',
        'communicationSuggestions',
        'recommendedLearningTopics',
        'sampleBetterAnswers',
      ],
    },
  });

  const parsed = parseJsonSafely<
    Omit<InterviewSummaryReport, 'overallScore' | 'technicalPerformance' | 'communicationScore'>
  >(response.text, 'interview summary report');

  return {
    overallScore: avgOverall,
    technicalPerformance: avgTech,
    communicationScore: avgComm,
    executiveSummary: parsed.executiveSummary,
    strengths: parsed.strengths || [],
    weaknesses: parsed.weaknesses || [],
    technicalImprovements: parsed.technicalImprovements || [],
    communicationSuggestions: parsed.communicationSuggestions || [],
    recommendedLearningTopics: parsed.recommendedLearningTopics || [],
    sampleBetterAnswers: parsed.sampleBetterAnswers || [],
  };
}

export async function evaluateFaceCommunicationWithGemini(params: {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  jobRole: JobRole;
  questionText?: string;
  answerExcerpt?: string;
}): Promise<FaceCommunicationAnalysis> {
  const ai = getGeminiClient();
  const { imageBase64, mimeType, jobRole, questionText, answerExcerpt } = params;

  const imagePart = {
    inlineData: {
      mimeType,
      data: imageBase64,
    },
  };

  const textPart = {
    text: `Evaluate the candidate's video-call presentation and non-verbal communication framing during a live "${jobRole}" mock interview.
${questionText ? `Current Question: ${questionText}` : ''}
${answerExcerpt ? `Spoken/Written Answer Excerpt: ${answerExcerpt.slice(0, 400)}` : ''}

Assess ONLY constructive camera-presentation factors:
1. eyeContactScore (0-100): looking toward camera lens / screen center vs looking away.
2. postureAndFramingScore (0-100): centered headroom, upright posture, camera angle, lighting clarity.
3. facialComposureScore (0-100): attentive, engaged, composed interview demeanor.
Provide 2-4 concise visualObservations and a practical 2-sentence communicationCoaching tip. Never comment on protected personal attributes or identity.`,
  };

  const response = await generateContentWithFallback(ai, {
    contents: { parts: [imagePart, textPart] },
    systemInstruction:
      'You are an executive interview presentation coach. Analyze the webcam frame strictly for video-interview camera framing, lighting, eye-line focus, posture, and attentive composure. Keep feedback encouraging, objective, and practical. Return structured JSON.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        eyeContactScore: { type: Type.INTEGER },
        postureAndFramingScore: { type: Type.INTEGER },
        facialComposureScore: { type: Type.INTEGER },
        visualObservations: { type: Type.ARRAY, items: { type: Type.STRING } },
        communicationCoaching: { type: Type.STRING },
      },
      required: [
        'eyeContactScore',
        'postureAndFramingScore',
        'facialComposureScore',
        'visualObservations',
        'communicationCoaching',
      ],
    },
  });

  const parsed = parseJsonSafely<{
    eyeContactScore: number;
    postureAndFramingScore: number;
    facialComposureScore: number;
    visualObservations: string[];
    communicationCoaching: string;
  }>(response.text, 'face communication evaluation');

  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n || 0)));
  const eyeContactScore = clamp(parsed.eyeContactScore);
  const postureAndFramingScore = clamp(parsed.postureAndFramingScore);
  const facialComposureScore = clamp(parsed.facialComposureScore);
  const overallPresenceScore = clamp(
    eyeContactScore * 0.4 + postureAndFramingScore * 0.3 + facialComposureScore * 0.3
  );

  return {
    eyeContactScore,
    postureAndFramingScore,
    facialComposureScore,
    overallPresenceScore,
    visualObservations: (parsed.visualObservations || []).slice(0, 4),
    communicationCoaching:
      parsed.communicationCoaching ||
      'Keep your eyes aligned near the camera lens and ensure balanced front lighting.',
    snapshotAnalyzedAt: new Date().toISOString(),
  };
}

export async function generateCoachChatReply(params: {
  candidateName: string;
  targetRole: string;
  resumeSummary?: string | null;
  recentPerformanceSummary?: string | null;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  userMessage: string;
}): Promise<string> {
  const ai = getGeminiClient();
  const {
    candidateName,
    targetRole,
    resumeSummary,
    recentPerformanceSummary,
    history,
    userMessage,
  } = params;

  const systemInstruction = `You are IntervuePrep AI Career & Interview Coach assisting ${candidateName || 'a candidate'} preparing for "${targetRole}" interviews.
Give practical, concise, honest coaching grounded in their uploaded background and interview performance—never invent credentials or experience they do not have.
Format responses cleanly with short paragraphs or numbered/bulleted steps when helpful (keep replies focused, under ~300 words unless asked for a detailed example).

CANDIDATE CONTEXT:
- Target Role: ${targetRole}
- Resume Context: ${resumeSummary || 'No resume uploaded yet.'}
- Recent Interview History: ${recentPerformanceSummary || 'No completed mock interviews yet.'}`;

  const mappedHistory = history.slice(-12).map((msg) => ({
    role: msg.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: msg.content }],
  }));

  const runChat = async (model: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite') => {
    const chat = ai.chats.create({
      model,
      history: mappedHistory,
      config:
        model === 'gemini-4-hydrogen'
          ? {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            }
          : {
              systemInstruction,
            },
    });
    const response = await chat.sendMessage({ message: userMessage });
    const reply = (response.text ?? '').trim();
    if (!reply) {
      throw new Error('Gemini AI returned an empty response for coach chat.');
    }
    return reply;
  };

  try {
    return await withRetry(() => runChat('gemini-4-hydrogen'), 1);
  } catch (primaryErr) {
    const primaryMsg = extractUpstreamErrorMessage(primaryErr);
    const lower = `${primaryMsg} ${primaryErr instanceof Error ? primaryErr.message : ''}`.toLowerCase();
    const shouldFallback =
      isRateOrQuotaError(lower) ||
      lower.includes('not_found') ||
      lower.includes('404') ||
      lower.includes('503') ||
      lower.includes('unavailable');

    if (!shouldFallback) {
      throw mapGeminiError(primaryErr);
    }

    console.warn('[Gemini Fallback] Coach chat falling back to gemini-3.1-flash-lite:', primaryMsg.slice(0, 240));
    try {
      return await withRetry(() => runChat('gemini-3.1-flash-lite'), 2);
    } catch (fallbackErr) {
      throw mapGeminiError(fallbackErr);
    }
  }
}

