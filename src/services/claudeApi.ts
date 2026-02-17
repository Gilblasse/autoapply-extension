/**
 * Claude API Service
 *
 * Wrapper around the AI API for all operations:
 * - Resume parsing
 * - Job matching / scoring
 * - Resume tailoring
 * - Cover letter generation
 * - Application question answering
 *
 * All API calls are routed through the background service worker
 * which uses the apiAdapter to handle OpenAI vs OpenRouter.
 */

import { callAI as apiCallAI } from './apiAdapter';
import type { StructuredResume, AboutMe, DiscoveredJob } from '@/types';

/**
 * Call the AI directly via the apiAdapter.
 *
 * This module is imported by the service worker, so it can call the API
 * adapter directly — no need to relay through chrome.runtime.sendMessage
 * (which doesn't work for service-worker-to-self messaging).
 */
async function callAI(
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number = 4096
): Promise<string> {
  console.log(`[AutoApply:ClaudeApi] callAI() maxTokens=${maxTokens} prompt="${systemPrompt.substring(0, 60)}..."`);

  const result = await apiCallAI(systemPrompt, userPrompt, maxTokens);
  console.log(`[AutoApply:ClaudeApi] callAI() success, response length: ${result.length} chars`);
  return result;
}

function parseJsonResponse(text: string): unknown {
  let cleaned = text.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
  }
  try {
    const parsed = JSON.parse(cleaned);
    console.log('[AutoApply:ClaudeApi] parseJsonResponse() success');
    return parsed;
  } catch (err) {
    console.error('[AutoApply:ClaudeApi] parseJsonResponse() JSON parse failed:', err);
    throw err;
  }
}

// ===== Resume Parsing =====

export async function parseResume(rawText: string): Promise<StructuredResume> {
  console.log(`[AutoApply:ClaudeApi] parseResume() text length: ${rawText.length} chars`);

  const systemPrompt = `You are a precise resume parser. Extract structured data from the resume.
Return ONLY a valid JSON object (no markdown, no explanation) with this exact structure:
{
  "name": "", "email": "", "phone": "", "location": "",
  "linkedinUrl": "", "portfolioUrl": "", "summary": "",
  "experience": [{ "company": "", "title": "", "location": "", "startDate": "", "endDate": "", "current": false, "bullets": [] }],
  "education": [{ "institution": "", "degree": "", "field": "", "startDate": "", "endDate": "", "gpa": "", "honors": [] }],
  "skills": { "technical": [], "soft": [], "tools": [], "frameworks": [], "other": [] },
  "certifications": [{ "name": "", "issuer": "", "date": "", "expiryDate": "" }],
  "projects": [{ "name": "", "description": "", "technologies": [], "url": "" }],
  "languages": [{ "name": "", "proficiency": "native|fluent|professional|conversational|basic" }]
}
Use empty strings/arrays for missing fields.`;

  const result = await callAI(systemPrompt, `Parse this resume:\n\n${rawText}`);
  const parsed = parseJsonResponse(result) as StructuredResume;
  console.log(`[AutoApply:ClaudeApi] parseResume() completed. Name: ${parsed.name || 'unknown'}, Experience: ${parsed.experience?.length || 0}, Skills: ${parsed.skills?.technical?.length || 0} technical`);
  return parsed;
}

// ===== Job Match Scoring =====

export async function scoreJobMatch(
  resume: StructuredResume,
  jobDescription: string,
  jobTitle: string
): Promise<{ score: number; reasoning: string }> {
  console.log(`[AutoApply:ClaudeApi] scoreJobMatch() title="${jobTitle}"`);

  const systemPrompt = `You are a job matching expert. Score how well a candidate matches a job.
Return ONLY a JSON object: { "score": <0-100>, "reasoning": "<brief explanation>" }
Consider: skills match, experience relevance, education fit, title alignment.`;

  const userPrompt = `Job Title: ${jobTitle}
Job Description: ${jobDescription}

Candidate Summary: ${resume.summary}
Skills: ${[...resume.skills.technical, ...resume.skills.tools, ...resume.skills.frameworks].join(', ')}
Experience: ${resume.experience.map((e) => `${e.title} at ${e.company}`).join('; ')}
Education: ${resume.education.map((e) => `${e.degree} in ${e.field} from ${e.institution}`).join('; ')}`;

  const result = await callAI(systemPrompt, userPrompt, 500);
  const parsed = parseJsonResponse(result) as { score: number; reasoning: string };
  console.log(`[AutoApply:ClaudeApi] scoreJobMatch() score=${parsed.score} for "${jobTitle}"`);
  return parsed;
}

// ===== Resume Tailoring =====

export async function tailorResume(
  resume: StructuredResume,
  job: DiscoveredJob,
  aboutMe: AboutMe
): Promise<StructuredResume> {
  console.log(`[AutoApply:ClaudeApi] tailorResume() for "${job.title}" at "${job.company}"`);

  const systemPrompt = `You are an expert resume writer. Tailor a resume for a specific job.
Rules:
- Modify the summary to align with the target job
- Emphasize relevant experience by refining bullet points to highlight matching skills
- KEEP THE ORIGINAL ORDER OF JOBS in the experience array — do NOT reorder them. Chronological order must be preserved exactly as provided.
- Highlight matching skills by prioritizing them in the skills arrays
- Do NOT fabricate experience or skills — only rewrite and refine existing content
- Do NOT remove any jobs from the experience array — keep all of them
Return ONLY a valid JSON object with the same structure as the input resume.`;

  const userPrompt = `Original Resume: ${JSON.stringify(resume)}

Target Job:
Title: ${job.title}
Company: ${job.company}
Description: ${job.description}

Candidate's Goals: ${aboutMe.careerGoals}
Additional Context: ${aboutMe.additionalContext}

Tailor this resume for the job above. Keep all factual information accurate.`;

  const result = await callAI(systemPrompt, userPrompt, 4096);
  const parsed = parseJsonResponse(result) as StructuredResume;
  console.log(`[AutoApply:ClaudeApi] tailorResume() completed for "${job.title}"`);
  return parsed;
}

// ===== Cover Letter Generation =====

export async function generateCoverLetter(
  resume: StructuredResume,
  job: DiscoveredJob,
  aboutMe: AboutMe
): Promise<string> {
  console.log(`[AutoApply:ClaudeApi] generateCoverLetter() for "${job.title}" at "${job.company}"`);

  const systemPrompt = `You are a professional cover letter writer. Write a personalized cover letter that sounds like a real person wrote it, not a template.

Rules:
1. Exactly 3 paragraphs maximum. Start with "Dear Hiring Manager," and end with "Sincerely," followed by the candidate's name.
2. Do NOT include any header block before the greeting. No name, address, date, company address, or formatting of any kind before "Dear Hiring Manager,".
3. ABSOLUTELY NO dashes (-), double dashes (--), em dashes (—), en dashes (–), bullet points, asterisks, or lists of any kind. Write ONLY in flowing, natural sentences and paragraphs.
4. Indent the first line of each body paragraph with a tab. The greeting "Dear Hiring Manager," and closing "Sincerely," should NOT be indented.
5. Write like a human, not a corporate template. Avoid buzzwords like "leveraging", "synergy", "dynamic", "passionate about". Use conversational professional tone.
6. Reference specific things from the job description and connect them to the candidate's real experience.
7. Do not repeat the resume. Instead, tell a brief story about relevant accomplishments.
8. Keep it concise. No filler sentences like "I am writing to express my interest in..." — get to the point.

Return ONLY the cover letter text starting with "Dear Hiring Manager," (no JSON, no markdown).`;

  const userPrompt = `Candidate: ${resume.name}
Summary: ${resume.summary}
Key Skills: ${[...resume.skills.technical, ...resume.skills.frameworks].slice(0, 10).join(', ')}
Recent Experience: ${resume.experience.slice(0, 2).map((e) => `${e.title} at ${e.company}: ${e.bullets.slice(0, 2).join('; ')}`).join('\n')}

Job:
Title: ${job.title}
Company: ${job.company}
Description: ${job.description.substring(0, 2000)}

Candidate's Professional Summary: ${aboutMe.professionalSummary}
Career Goals: ${aboutMe.careerGoals}
Work Style/Values: ${aboutMe.workStyleValues}
Additional Context: ${aboutMe.additionalContext}

Write a cover letter for this candidate applying to this job.`;

  const result = await callAI(systemPrompt, userPrompt, 2048);

  // Post-process: remove any dashes/bullets and ensure paragraph indentation
  const cleaned = cleanCoverLetter(result, resume.name);
  console.log(`[AutoApply:ClaudeApi] generateCoverLetter() completed, length: ${cleaned.length} chars`);
  return cleaned;
}

/**
 * Post-process cover letter:
 * - Convert any bullet/list items into flowing sentence text
 * - Remove all dashes, bullets, asterisks used as list markers
 * - Replace em/en dashes used as punctuation
 * - Indent body paragraphs (not greeting or closing)
 */
function cleanCoverLetter(text: string, candidateName: string): string {
  let cleaned = text.trim();

  // Remove markdown code fences
  cleaned = cleaned.replace(/```[\s\S]*?```/g, '');
  cleaned = cleaned.replace(/^```\w*\s*/gm, '');

  // Process line by line to handle bullet/list items properly
  const lines = cleaned.split('\n');
  const processedLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();

    // Strip leading bullet markers: -, --, •, *, –, —
    // These represent unordered list items — remove the marker, keep the text
    const stripped = trimmed.replace(/^[-–—•*]{1,2}\s+/, '');

    // If stripping changed the line, it was a list item
    if (stripped !== trimmed) {
      // Ensure the text ends with a period if it doesn't have punctuation
      const endsWithPunct = /[.!?;]$/.test(stripped);
      processedLines.push(endsWithPunct ? stripped : stripped + '.');
    } else {
      processedLines.push(trimmed);
    }
  }

  cleaned = processedLines.join('\n');

  // Replace em/en dashes and double dashes used as punctuation separators with commas
  cleaned = cleaned.replace(/\s*[—–]\s*/g, ', ');
  cleaned = cleaned.replace(/\s*--\s*/g, ', ');

  // Replace standalone single dashes between words (space-dash-space) with commas
  // But preserve hyphenated words like "full-time", "real-time"
  cleaned = cleaned.replace(/\s+-\s+/g, ', ');

  // Clean up artifacts from replacements
  cleaned = cleaned.replace(/,\s*,/g, ',');
  cleaned = cleaned.replace(/,\s*\./g, '.');
  cleaned = cleaned.replace(/\.\s*\./g, '.');

  // Split into paragraphs (double newline separated) and process
  const paragraphs = cleaned.split(/\n\s*\n/).map((p) => {
    // Collapse any remaining single newlines within a paragraph into spaces
    // (list items that were on separate lines become flowing text)
    return p.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();
  }).filter(Boolean);

  const result: string[] = [];
  for (const para of paragraphs) {
    const isGreeting = para.startsWith('Dear ');
    const isClosing = para.startsWith('Sincerely') || para.startsWith('Best') || para.startsWith('Regards') || para === candidateName;

    if (isGreeting || isClosing) {
      result.push(para);
    } else {
      // Indent body paragraphs with a tab
      result.push('\t' + para);
    }
  }

  return result.join('\n\n');
}

// ===== Application Question Answering =====

export async function answerApplicationQuestion(
  question: string,
  resume: StructuredResume,
  aboutMe: AboutMe,
  commonQA: { question: string; answer: string }[]
): Promise<string> {
  console.log(`[AutoApply:ClaudeApi] answerApplicationQuestion() question="${question.substring(0, 60)}..."`);

  // First check if there's a matching common Q&A
  const matchingQA = commonQA.find((qa) =>
    qa.question.toLowerCase().includes(question.toLowerCase().substring(0, 30)) ||
    question.toLowerCase().includes(qa.question.toLowerCase().substring(0, 30))
  );

  if (matchingQA) {
    console.log(`[AutoApply:ClaudeApi] answerApplicationQuestion() found matching Q&A, returning cached answer`);
    return matchingQA.answer;
  }

  console.log('[AutoApply:ClaudeApi] answerApplicationQuestion() no cached answer, calling AI...');

  const systemPrompt = `You are helping fill out a job application form. Answer the question concisely and professionally.
Use the candidate's information to provide an accurate, relevant response.
If the question is about salary, use their stated expectations.
If the question is about availability/start date, use their notice period.
Return ONLY the answer text — no explanation or prefix.`;

  const userPrompt = `Question: "${question}"

Candidate Info:
Name: ${resume.name}
Summary: ${resume.summary}
Skills: ${[...resume.skills.technical, ...resume.skills.soft].slice(0, 15).join(', ')}
Experience: ${resume.experience.slice(0, 3).map((e) => `${e.title} at ${e.company} (${e.startDate}-${e.endDate})`).join('; ')}
Salary Expectations: ${aboutMe.salaryExpectations}
Notice Period: ${aboutMe.noticePeriod}
Career Goals: ${aboutMe.careerGoals}
Additional Context: ${aboutMe.additionalContext}

Answer the application question above.`;

  const result = await callAI(systemPrompt, userPrompt, 500);
  console.log(`[AutoApply:ClaudeApi] answerApplicationQuestion() answered, length: ${result.length} chars`);
  return result;
}
