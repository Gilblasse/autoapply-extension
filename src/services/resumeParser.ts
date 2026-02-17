/**
 * Resume Parser Service
 *
 * Handles PDF and DOCX file parsing to extract raw text,
 * then uses Claude API for structured data extraction.
 */

import { parseResume } from './claudeApi';
import type { StructuredResume } from '@/types';

/**
 * Parse a PDF file to extract text.
 */
export async function parsePdfFile(file: File): Promise<string> {
  const pdfjsLib = await import('pdfjs-dist');

  // Point to the bundled worker file via Chrome extension URL
  pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('pdf.worker.min.mjs');

  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

  let fullText = '';
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ');
    fullText += pageText + '\n\n';
  }

  return fullText.trim();
}

/**
 * Parse a DOCX file to extract text.
 */
export async function parseDocxFile(file: File): Promise<string> {
  const mammoth = await import('mammoth');
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  return result.value.trim();
}

/**
 * Parse a resume file (PDF or DOCX) and extract structured data.
 *
 * @param file - The resume file
 * @returns Structured resume data
 */
export async function parseResumeFile(file: File): Promise<{
  rawText: string;
  structured: StructuredResume;
}> {
  const extension = file.name.split('.').pop()?.toLowerCase();

  let rawText: string;

  if (extension === 'pdf') {
    rawText = await parsePdfFile(file);
  } else if (extension === 'docx') {
    rawText = await parseDocxFile(file);
  } else {
    throw new Error(`Unsupported file type: .${extension}. Please upload a PDF or DOCX file.`);
  }

  if (!rawText || rawText.trim().length < 50) {
    throw new Error('Could not extract enough text from the file. The file might be scanned/image-based.');
  }

  // Use Claude to extract structured data
  const structured = await parseResume(rawText);

  return { rawText, structured };
}
