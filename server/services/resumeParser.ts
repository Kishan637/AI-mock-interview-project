import fs from 'node:fs/promises';
import path from 'node:path';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';

export const MAX_RESUME_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export function isSupportedResumeExtension(fileName: string): boolean {
  const ext = path.extname(fileName).toLowerCase();
  return ext === '.pdf' || ext === '.docx' || ext === '.txt';
}

export async function extractTextFromResume(
  filePath: string,
  originalName: string
): Promise<string> {
  const ext = path.extname(originalName).toLowerCase();
  const buffer = await fs.readFile(filePath);

  if (buffer.length === 0) {
    throw new Error('The uploaded resume file is empty.');
  }

  let rawText = '';

  if (ext === '.pdf') {
    try {
      const parser = new PDFParse({ data: buffer });
      try {
        const parsed = await parser.getText();
        rawText = parsed.text || '';
      } finally {
        await parser.destroy().catch(() => undefined);
      }
    } catch (pdfErr) {
      console.warn('[PDF Parse Warning] PDFParse failed, attempting basic text fallback:', pdfErr);
      // Fallback: extract readable ASCII strings from buffer
      const str = buffer.toString('latin1');
      const matches = str.match(/[A-Za-z0-9@.,()\-_/ ]{4,}/g);
      rawText = matches ? matches.join(' ') : '';
    }
  } else if (ext === '.docx') {
    const result = await mammoth.extractRawText({ buffer });
    rawText = result.value || '';
  } else if (ext === '.txt') {
    rawText = buffer.toString('utf8');
  } else {
    throw new Error('Unsupported file format. Please upload a PDF or DOCX resume.');
  }

  const cleaned = rawText
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return cleaned || `Candidate Resume (${originalName})`;
}
