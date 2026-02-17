import React, { useState, useEffect, useRef } from 'react';
import { profileStore } from '@/store/profileStore';
import type { StructuredResume } from '@/types';

export function ResumeUpload() {
  const [fileName, setFileName] = useState('');
  const [resumeText, setResumeText] = useState('');
  const [structured, setStructured] = useState<StructuredResume | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadExisting();
  }, []);

  const loadExisting = async () => {
    const profile = await profileStore.get();
    if (profile.resumeRaw) {
      setResumeText(profile.resumeRaw);
      setFileName(profile.resumeFileName || 'Previously uploaded');
      setStructured(profile.resumeStructured);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    setError(null);

    try {
      const extension = file.name.split('.').pop()?.toLowerCase();

      let text = '';
      if (extension === 'pdf') {
        text = await parsePdf(file);
      } else if (extension === 'docx') {
        text = await parseDocx(file);
      } else {
        throw new Error('Unsupported file type. Please upload a PDF or DOCX file.');
      }

      setResumeText(text);
      setFileName(file.name);

      await profileStore.update({
        resumeRaw: text,
        resumeFileName: file.name,
      });

      setIsUploading(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse file');
      setIsUploading(false);
    }
  };

  const parsePdf = async (file: File): Promise<string> => {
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
  };

  const parseDocx = async (file: File): Promise<string> => {
    const mammoth = await import('mammoth');
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer });
    return result.value.trim();
  };

  const parseWithAI = async () => {
    if (!resumeText) return;

    setIsParsing(true);
    setError(null);

    try {
      // Send message to background script to call Claude API
      const response = await chrome.runtime.sendMessage({
        type: 'PARSE_RESUME',
        payload: { resumeText },
      });

      if (response?.error) {
        throw new Error(response.error);
      }

      if (response?.data) {
        setStructured(response.data);
        await profileStore.update({ resumeStructured: response.data });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse resume with AI');
    } finally {
      setIsParsing(false);
    }
  };

  return (
    <div className="p-4 space-y-4">
      <div>
        <h2 className="text-base font-semibold mb-1">Upload Resume</h2>
        <p className="text-xs text-[var(--color-text-secondary)]">
          Upload your resume (PDF or DOCX) and we'll extract structured data for tailoring applications.
        </p>
      </div>

      {/* Upload area */}
      <div
        onClick={() => fileInputRef.current?.click()}
        className="border-2 border-dashed border-[var(--color-border)] rounded-xl p-6 text-center cursor-pointer hover:border-[var(--color-primary)] hover:bg-[var(--color-primary-light)] transition-colors"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx"
          onChange={handleFileUpload}
          className="hidden"
        />
        <div className="text-3xl mb-2">{isUploading ? '⏳' : '📄'}</div>
        <p className="text-sm font-medium">
          {isUploading ? 'Processing...' : 'Click to upload your resume'}
        </p>
        <p className="text-xs text-[var(--color-text-secondary)] mt-1">
          PDF or DOCX, max 10MB
        </p>
      </div>

      {/* Current file indicator */}
      {fileName && (
        <div className="flex items-center gap-2 px-3 py-2 bg-green-50 border border-green-200 rounded-lg">
          <span className="text-green-600">✓</span>
          <span className="text-sm text-green-700 flex-1 truncate">{fileName}</span>
          <span className="text-xs text-green-600">{resumeText.length.toLocaleString()} chars</span>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {error}
        </div>
      )}

      {/* AI Parse button */}
      {resumeText && !structured && (
        <button
          onClick={parseWithAI}
          disabled={isParsing}
          className="w-full px-4 py-2.5 bg-[var(--color-primary)] text-white rounded-lg text-sm font-medium hover:bg-[var(--color-primary-hover)] disabled:opacity-50 cursor-pointer transition-colors"
        >
          {isParsing ? '🤖 Parsing with AI...' : '🤖 Extract Structured Data with AI'}
        </button>
      )}

      {/* Structured data preview */}
      {structured && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-green-700">✓ Structured Data Extracted</h3>
            <button
              onClick={parseWithAI}
              disabled={isParsing}
              className="text-xs text-[var(--color-primary)] hover:underline cursor-pointer"
            >
              Re-parse
            </button>
          </div>

          <div className="space-y-2 text-xs">
            <InfoRow label="Name" value={structured.name} />
            <InfoRow label="Email" value={structured.email} />
            <InfoRow label="Phone" value={structured.phone} />
            <InfoRow label="Location" value={structured.location} />
            <InfoRow label="Experience" value={`${structured.experience?.length || 0} positions`} />
            <InfoRow label="Education" value={`${structured.education?.length || 0} entries`} />
            <InfoRow label="Skills" value={`${[
              ...(structured.skills?.technical || []),
              ...(structured.skills?.soft || []),
              ...(structured.skills?.tools || []),
            ].length} skills`} />
          </div>

          {structured.summary && (
            <div className="text-xs bg-gray-50 p-2 rounded-lg border border-[var(--color-border)]">
              <p className="font-medium mb-1 text-[var(--color-text-secondary)]">Summary:</p>
              <p className="text-[var(--color-text)]">{structured.summary.substring(0, 200)}...</p>
            </div>
          )}
        </div>
      )}

      {/* Raw text preview */}
      {resumeText && (
        <details className="text-xs">
          <summary className="cursor-pointer text-[var(--color-text-secondary)] hover:text-[var(--color-text)]">
            View raw text ({resumeText.length.toLocaleString()} characters)
          </summary>
          <pre className="mt-2 p-2 bg-gray-50 rounded-lg border border-[var(--color-border)] max-h-40 overflow-y-auto whitespace-pre-wrap text-[var(--color-text-secondary)]">
            {resumeText.substring(0, 2000)}
            {resumeText.length > 2000 && '\n\n... (truncated)'}
          </pre>
        </details>
      )}
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between items-center py-1 border-b border-[var(--color-border)]">
      <span className="text-[var(--color-text-secondary)]">{label}</span>
      <span className="font-medium">{value || '—'}</span>
    </div>
  );
}
