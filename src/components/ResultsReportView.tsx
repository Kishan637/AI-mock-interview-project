import { ArrowLeft, CheckCircle2, Download, Info, Printer } from 'lucide-react';
import type { InterviewSession } from '../types';

interface ResultsReportViewProps {
  interview: InterviewSession;
  onBack?: () => void;
  backLabel?: string;
  onStartAnother?: () => void;
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}m ${s.toString().padStart(2, '0')}s`;
}

function buildMarkdownReport(interview: InterviewSession): string {
  const summary = interview.summaryReport;
  const completedDate = (interview.completedAt || interview.createdAt).slice(0, 10);
  const lines: string[] = [
    `# IntervuePrep Performance Report — ${interview.jobRole}`,
    '',
    `- **Difficulty:** ${interview.difficulty}`,
    `- **Completed:** ${completedDate}`,
    `- **Duration:** ${formatDuration(interview.durationSeconds)}`,
    `- **Overall Score:** ${summary?.overallScore ?? interview.overallScore ?? 0}%`,
    `- **Technical Performance:** ${summary?.technicalPerformance ?? interview.technicalScore ?? 0}%`,
    `- **Communication Clarity:** ${summary?.communicationScore ?? interview.communicationScore ?? 0}%`,
    '',
  ];

  if (summary) {
    lines.push('## Executive Evaluation', '', summary.executiveSummary, '');
    if (summary.strengths.length > 0) {
      lines.push('### Demonstrated Strengths', ...summary.strengths.map((s) => `- ${s}`), '');
    }
    if (summary.weaknesses.length > 0) {
      lines.push('### Key Weaknesses & Gaps', ...summary.weaknesses.map((w) => `- ${w}`), '');
    }
    if (summary.technicalImprovements.length > 0) {
      lines.push(
        '### Technical Knowledge Improvements',
        ...summary.technicalImprovements.map((t) => `- ${t}`),
        ''
      );
    }
    if (summary.communicationSuggestions.length > 0) {
      lines.push(
        '### Communication Suggestions',
        ...summary.communicationSuggestions.map((c) => `- ${c}`),
        ''
      );
    }
    if (summary.recommendedLearningTopics.length > 0) {
      lines.push(
        '### Recommended Learning Topics',
        ...summary.recommendedLearningTopics.map((topic) => `- ${topic}`),
        ''
      );
    }
    if (summary.sampleBetterAnswers.length > 0) {
      lines.push('### Sample Stronger Answers', '');
      for (const sample of summary.sampleBetterAnswers) {
        lines.push(`**Q:** ${sample.question}`, '', sample.improvedSampleAnswer, '');
      }
    }
  }

  lines.push('## Question-by-Question Evaluation', '');
  for (const q of interview.questions) {
    lines.push(`### Question ${q.questionIndex + 1} (${q.category})`, '', q.questionText, '');
    if (q.answer) {
      const ev = q.answer.evaluation;
      lines.push(
        ...[
          `**Candidate Answer (${q.answer.inputMode}):**`,
          '',
          q.answer.answerText,
          '',
          `- **Question Score:** ${ev.questionScore}%`,
          `- **Rubric:** Technical ${ev.technicalCorrectness}% · Relevance ${ev.relevanceScore}% · Completeness ${ev.completenessScore}% · Clarity ${ev.explanationQuality}%`,
          `- **TF-IDF Cosine Similarity:** ${ev.nlpMetrics.tfidfCosineSimilarity}% · **Keyword Coverage:** ${ev.nlpMetrics.keywordCoveragePercent}%`,
          `- **AI Feedback:** ${ev.aiFeedback}`,
          `- **Reference Explanation:** ${ev.correctAnswerExplanation}`,
          ev.faceCommunication
            ? `- **Face Communication Presence:** ${ev.faceCommunication.overallPresenceScore}% (Eye Contact ${ev.faceCommunication.eyeContactScore}% · Posture/Framing ${ev.faceCommunication.postureAndFramingScore}% · Composure ${ev.faceCommunication.facialComposureScore}%) — ${ev.faceCommunication.communicationCoaching}`
            : null,
          ev.missingConcepts.length > 0
            ? `- **Missing Concepts:** ${ev.missingConcepts.join(', ')}`
            : '- **Missing Concepts:** None',
          '',
        ].filter((line): line is string => line !== null)
      );
    } else {
      lines.push('_No answer submitted for this question._', '');
    }
  }

  return lines.join('\n');
}

export function ResultsReportView({
  interview,
  onBack,
  backLabel = 'Back',
  onStartAnother,
}: ResultsReportViewProps) {
  const summary = interview.summaryReport;
  const answeredQuestions = interview.questions.filter((q) => q.answer);

  function handleExportMarkdown() {
    const markdown = buildMarkdownReport(interview);
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `intervueprep-report-${interview.id}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function handlePrintReport() {
    window.print();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:border-slate-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer print:hidden"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {backLabel}
            </button>
          )}
          <div>
            <h2 className="font-display text-xl font-bold text-slate-950">
              {interview.jobRole} · Performance Report
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {interview.difficulty} · Completed{' '}
              {(interview.completedAt || interview.createdAt).slice(0, 10)} · Duration{' '}
              {formatDuration(interview.durationSeconds)}
              {interview.jdText ? ' · JD-Tailored' : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 print:hidden">
          <button
            type="button"
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:border-slate-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Markdown (.md)
          </button>

          <button
            type="button"
            onClick={handlePrintReport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:border-slate-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save PDF
          </button>

          {onStartAnother && (
            <button
              type="button"
              onClick={onStartAnother}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Start Another Interview
            </button>
          )}
        </div>
      </div>

      {/* Top Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Overall Interview Score</p>
          <p className="mt-1.5 font-mono text-3xl font-bold text-slate-950 tabular-nums">
            {summary?.overallScore ?? interview.overallScore ?? 0}%
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Technical Performance</p>
          <p className="mt-1.5 font-mono text-3xl font-bold text-blue-700 tabular-nums">
            {summary?.technicalPerformance ?? interview.technicalScore ?? 0}%
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Communication Clarity</p>
          <p className="mt-1.5 font-mono text-3xl font-bold text-teal-700 tabular-nums">
            {summary?.communicationScore ?? interview.communicationScore ?? 0}%
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Questions Evaluated</p>
          <p className="mt-1.5 font-mono text-3xl font-bold text-slate-950 tabular-nums">
            {answeredQuestions.length}
            <span className="text-base font-normal text-slate-400">
              /{interview.questions.length}
            </span>
          </p>
        </div>
      </div>

      {/* Executive Summary */}
      {summary && (
        <>
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 mb-2">
                Executive Evaluation
              </h3>
              <p className="text-sm text-slate-700 leading-relaxed">
                {summary.executiveSummary}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-5 border-t border-slate-200">
              <div>
                <h4 className="text-xs font-semibold text-emerald-800 mb-2">
                  Demonstrated Strengths
                </h4>
                <ul className="space-y-1.5 text-sm text-slate-700">
                  {summary.strengths.map((item, idx) => (
                    <li key={idx}>• {item}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-amber-800 mb-2">
                  Key Weaknesses & Gaps
                </h4>
                <ul className="space-y-1.5 text-sm text-slate-700">
                  {summary.weaknesses.map((item, idx) => (
                    <li key={idx}>• {item}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-slate-900 mb-2">
                  Technical Knowledge Improvements
                </h4>
                <ul className="space-y-1.5 text-sm text-slate-700">
                  {summary.technicalImprovements.map((item, idx) => (
                    <li key={idx}>• {item}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-slate-900 mb-2">
                  Communication Suggestions
                </h4>
                <ul className="space-y-1.5 text-sm text-slate-700">
                  {summary.communicationSuggestions.map((item, idx) => (
                    <li key={idx}>• {item}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="pt-5 border-t border-slate-200">
              <h4 className="text-xs font-semibold text-slate-900 mb-2">
                Recommended Learning Topics
              </h4>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-slate-700">
                {summary.recommendedLearningTopics.map((topic, idx) => (
                  <span key={idx} className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-700" />
                    {topic}
                  </span>
                ))}
              </div>
            </div>

            {summary.sampleBetterAnswers.length > 0 && (
              <div className="pt-5 border-t border-slate-200 space-y-3">
                <h4 className="text-xs font-semibold text-slate-900">
                  Sample Stronger Answers
                </h4>
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                  {summary.sampleBetterAnswers.map((sample, idx) => (
                    <div key={idx} className="p-4">
                      <p className="text-xs font-semibold text-slate-500 mb-1">
                        Question: {sample.question}
                      </p>
                      <p className="text-sm text-slate-800 leading-relaxed">
                        {sample.improvedSampleAnswer}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </>
      )}

      {/* Question-by-Question Review */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Question-by-Question Evaluation
          </h3>
        </div>

        <div className="divide-y divide-slate-200">
          {interview.questions.map((q) => {
            const ev = q.answer?.evaluation;
            return (
              <div key={q.id} className="p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1 max-w-3xl">
                    <p className="text-xs font-medium text-slate-500">
                      Question {q.questionIndex + 1} · {q.category} ·{' '}
                      {q.answer ? `Submitted via ${q.answer.inputMode}` : 'Unanswered'}
                    </p>
                    <h4 className="text-base font-semibold text-slate-950">{q.questionText}</h4>
                  </div>

                  {ev && (
                    <div className="text-right shrink-0">
                      <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums">
                        {ev.questionScore}%
                      </p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        TF-IDF {ev.nlpMetrics.tfidfCosineSimilarity}%
                      </p>
                    </div>
                  )}
                </div>

                {q.answer && ev ? (
                  <div className="space-y-4">
                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                      <p className="text-xs font-semibold text-slate-500 mb-1">Your Answer</p>
                      <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                        {q.answer.answerText}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs font-mono tabular-nums">
                      <div className="p-3 rounded-lg border border-slate-200">
                        <span className="text-slate-500 block font-sans">Technical</span>
                        <span className="text-sm font-semibold text-slate-900">
                          {ev.technicalCorrectness}%
                        </span>
                      </div>
                      <div className="p-3 rounded-lg border border-slate-200">
                        <span className="text-slate-500 block font-sans">Relevance</span>
                        <span className="text-sm font-semibold text-slate-900">
                          {ev.relevanceScore}%
                        </span>
                      </div>
                      <div className="p-3 rounded-lg border border-slate-200">
                        <span className="text-slate-500 block font-sans">Completeness</span>
                        <span className="text-sm font-semibold text-slate-900">
                          {ev.completenessScore}%
                        </span>
                      </div>
                      <div className="p-3 rounded-lg border border-slate-200">
                        <span className="text-slate-500 block font-sans">Clarity</span>
                        <span className="text-sm font-semibold text-slate-900">
                          {ev.explanationQuality}%
                        </span>
                      </div>
                      <div className="p-3 rounded-lg border border-slate-200">
                        <span className="text-slate-500 block font-sans">Keyword Cov.</span>
                        <span className="text-sm font-semibold text-slate-900">
                          {ev.nlpMetrics.keywordCoveragePercent}%
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                      <div>
                        <p className="text-xs font-semibold text-slate-900 mb-1">AI Feedback</p>
                        <p className="text-slate-700 leading-relaxed">{ev.aiFeedback}</p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-slate-900 mb-1">
                          Reference Explanation
                        </p>
                        <p className="text-slate-700 leading-relaxed">
                          {ev.correctAnswerExplanation}
                        </p>
                      </div>
                    </div>

                    {ev.faceCommunication && (
                      <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-900">
                            Face Communication & Camera Presence
                          </p>
                          <p className="font-mono text-xs font-bold text-teal-700 tabular-nums">
                            Presence {ev.faceCommunication.overallPresenceScore}% · Eye Contact{' '}
                            {ev.faceCommunication.eyeContactScore}% · Framing{' '}
                            {ev.faceCommunication.postureAndFramingScore}% · Composure{' '}
                            {ev.faceCommunication.facialComposureScore}%
                          </p>
                        </div>
                        <p className="text-xs text-slate-700 leading-relaxed">
                          {ev.faceCommunication.communicationCoaching}
                        </p>
                      </div>
                    )}

                    {ev.missingConcepts.length > 0 && (
                      <p className="text-xs text-amber-800">
                        <span className="font-semibold">Missing Concepts:</span>{' '}
                        {ev.missingConcepts.join(', ')}
                      </p>
                    )}

                    <p className="flex items-start gap-1.5 text-xs text-slate-500">
                      <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{ev.nlpMetrics.methodologyNote}</span>
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">No answer submitted for this question.</p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
