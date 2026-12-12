import type { NlpSimilarityMetrics } from '../../src/types.ts';

const STOP_WORDS = new Set([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and',
  'any', 'are', 'as', 'at', 'be', 'because', 'been', 'before', 'being', 'below',
  'between', 'both', 'but', 'by', 'can', 'could', 'did', 'do', 'does', 'doing',
  'down', 'during', 'each', 'few', 'for', 'from', 'further', 'had', 'has', 'have',
  'having', 'he', 'her', 'here', 'hers', 'herself', 'him', 'himself', 'his', 'how',
  'i', 'if', 'in', 'into', 'is', 'it', 'its', 'itself', 'just', 'me', 'more',
  'most', 'my', 'myself', 'no', 'nor', 'not', 'now', 'of', 'off', 'on', 'once',
  'only', 'or', 'other', 'our', 'ours', 'ourselves', 'out', 'over', 'own', 'same',
  'she', 'should', 'so', 'some', 'such', 'than', 'that', 'the', 'their', 'theirs',
  'them', 'themselves', 'then', 'there', 'these', 'they', 'this', 'those',
  'through', 'to', 'too', 'under', 'until', 'up', 'very', 'was', 'we', 'were',
  'what', 'when', 'where', 'which', 'while', 'who', 'whom', 'why', 'will', 'with',
  'would', 'you', 'your', 'yours', 'yourself', 'yourselves', 'using', 'use', 'used',
  'also', 'like', 'well', 'example', 'make', 'makes', 'help', 'helps',
]);

function normalizeToken(token: string): string {
  let t = token.toLowerCase().trim();
  if (t.length > 4 && t.endsWith('ing')) {
    t = t.slice(0, -3);
  } else if (t.length > 4 && t.endsWith('ed')) {
    t = t.slice(0, -2);
  } else if (t.length > 4 && t.endsWith('ies')) {
    t = t.slice(0, -3) + 'y';
  } else if (t.length > 3 && t.endsWith('s') && !t.endsWith('ss')) {
    t = t.slice(0, -1);
  }
  return t;
}

export function tokenize(text: string): string[] {
  const raw = text
    .toLowerCase()
    .replace(/[^a-z0-9+#._/\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const result: string[] = [];
  for (const word of raw) {
    const cleaned = word.replace(/^[._/-]+|[._/-]+$/g, '');
    if (cleaned.length < 2) continue;
    if (STOP_WORDS.has(cleaned)) continue;
    result.push(normalizeToken(cleaned));
  }
  return result;
}

function computeTf(tokens: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const token of tokens) {
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  const total = tokens.length || 1;
  const tf = new Map<string, number>();
  for (const [term, count] of counts.entries()) {
    tf.set(term, count / total);
  }
  return tf;
}

function computeCosineSimilarity(
  vecA: Map<string, number>,
  vecB: Map<string, number>
): number {
  let dot = 0;
  let magA = 0;
  let magB = 0;

  for (const [term, valA] of vecA.entries()) {
    magA += valA * valA;
    const valB = vecB.get(term);
    if (valB !== undefined) {
      dot += valA * valB;
    }
  }
  for (const valB of vecB.values()) {
    magB += valB * valB;
  }

  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

export function computeNlpSimilarity(params: {
  candidateAnswer: string;
  referenceAnswer: string;
  questionText: string;
  expectedConcepts: string[];
}): NlpSimilarityMetrics {
  const { candidateAnswer, referenceAnswer, questionText, expectedConcepts } = params;

  const candidateTokens = tokenize(candidateAnswer);
  const referenceTokens = tokenize(referenceAnswer);
  const questionTokens = tokenize(questionText);
  const conceptTokens = tokenize(expectedConcepts.join(' '));

  // Build corpus of reference + question + concept anchor + candidate for IDF weighting
  const documents = [
    candidateTokens,
    referenceTokens,
    questionTokens,
    conceptTokens,
  ];
  const vocabulary = new Set<string>();
  for (const doc of documents) {
    for (const term of doc) vocabulary.add(term);
  }

  const numDocs = documents.length;
  const idf = new Map<string, number>();
  for (const term of vocabulary) {
    let df = 0;
    for (const doc of documents) {
      if (doc.includes(term)) df += 1;
    }
    // Smooth IDF so shared terms retain informative weight
    idf.set(term, Math.log((numDocs + 1) / (df + 1)) + 1);
  }

  const candidateTf = computeTf(candidateTokens);
  const referenceCombined = [...referenceTokens, ...conceptTokens];
  const referenceTf = computeTf(referenceCombined);

  const candidateVec = new Map<string, number>();
  for (const [term, tf] of candidateTf.entries()) {
    candidateVec.set(term, tf * (idf.get(term) ?? 1));
  }

  const referenceVec = new Map<string, number>();
  for (const [term, tf] of referenceTf.entries()) {
    referenceVec.set(term, tf * (idf.get(term) ?? 1));
  }

  const cosine = computeCosineSimilarity(candidateVec, referenceVec);
  const tfidfCosineSimilarity = Math.round(Math.min(1, Math.max(0, cosine)) * 100);

  // Concept keyword coverage check
  const normalizedAnswerLower = candidateAnswer.toLowerCase();
  const candidateTokenSet = new Set(candidateTokens);
  const matchedKeywords: string[] = [];
  const missingKeywords: string[] = [];

  for (const concept of expectedConcepts) {
    const cleanConcept = concept.trim();
    if (!cleanConcept) continue;

    const conceptLower = cleanConcept.toLowerCase();
    const parts = tokenize(cleanConcept);

    const directSubstringMatch = normalizedAnswerLower.includes(conceptLower);
    const tokenMatchCount = parts.filter((p) => candidateTokenSet.has(p)).length;
    const partialTokenMatch =
      parts.length > 0 && tokenMatchCount >= Math.ceil(parts.length * 0.6);

    if (directSubstringMatch || partialTokenMatch) {
      matchedKeywords.push(cleanConcept);
    } else {
      missingKeywords.push(cleanConcept);
    }
  }

  const totalConcepts = matchedKeywords.length + missingKeywords.length;
  const keywordCoveragePercent =
    totalConcepts > 0 ? Math.round((matchedKeywords.length / totalConcepts) * 100) : 0;

  return {
    tfidfCosineSimilarity,
    keywordCoveragePercent,
    matchedKeywords,
    missingKeywords,
    methodologyNote:
      'TF-IDF Cosine Similarity measures lexical overlap against expected technical terminology. It supplements AI conceptual grading and is never treated alone as proof of factual correctness.',
  };
}
