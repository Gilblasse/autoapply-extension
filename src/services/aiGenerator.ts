/**
 * AI Generator Service
 *
 * Orchestrates the generation of tailored resumes and cover letters
 * for each matched job. Coordinates with the Claude API service.
 */

import { tailorResume, generateCoverLetter, answerApplicationQuestion } from './claudeApi';
import { profileStore } from '@/store/profileStore';
import { applicationStore } from '@/store/applicationStore';
import { jobStore } from '@/store/jobStore';
import type { DiscoveredJob, GeneratedApplication } from '@/types';

/**
 * Generate a complete application package for a job.
 * Includes tailored resume, cover letter, and pre-answered questions.
 */
export async function generateApplication(jobId: number): Promise<GeneratedApplication> {
  const job = await jobStore.get(jobId);
  if (!job) throw new Error(`Job ${jobId} not found`);

  const profile = await profileStore.get();
  if (!profile.resumeStructured) {
    throw new Error('No parsed resume found. Please upload and parse your resume first.');
  }

  // Update job status to generating
  await jobStore.updateStatus(jobId, 'generating');

  try {
    // Generate tailored resume
    const tailoredResume = await tailorResume(
      profile.resumeStructured,
      job,
      profile.aboutMe
    );

    // Generate cover letter
    const coverLetter = await generateCoverLetter(
      profile.resumeStructured,
      job,
      profile.aboutMe
    );

    // Create the application record
    const application: Omit<GeneratedApplication, 'id'> = {
      jobId,
      tailoredResume,
      resumeHtml: '', // Will be generated when creating PDF
      coverLetter,
      filledFields: [],
      aiAnswers: [],
      status: 'pending_review',
      createdAt: Date.now(),
    };

    const appId = await applicationStore.add(application);
    await jobStore.updateStatus(jobId, 'ready');

    return { ...application, id: appId };
  } catch (error) {
    await jobStore.updateStatus(jobId, 'error',
      error instanceof Error ? error.message : 'Generation failed'
    );
    throw error;
  }
}

/**
 * Answer a form field question using AI.
 */
export async function answerFormQuestion(
  question: string
): Promise<string> {
  const profile = await profileStore.get();
  if (!profile.resumeStructured) {
    throw new Error('No parsed resume found.');
  }

  return answerApplicationQuestion(
    question,
    profile.resumeStructured,
    profile.aboutMe,
    profile.aboutMe.commonQA
  );
}

/**
 * Generate applications for multiple jobs in parallel (up to MAX_PARALLEL).
 * Uses a worker pool pattern — 3 concurrent AI generations at a time.
 */
const MAX_PARALLEL_GENERATION = 3;

export async function generateApplicationsBatch(
  jobIds: number[],
  onProgress?: (completed: number, total: number, currentJob: DiscoveredJob) => void
): Promise<{ successful: number; failed: number; errors: string[] }> {
  let successful = 0;
  let failed = 0;
  let completed = 0;
  const errors: string[] = [];
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (nextIndex < jobIds.length) {
      const idx = nextIndex;
      nextIndex++;
      const jobId = jobIds[idx];

      const job = await jobStore.get(jobId);
      if (onProgress && job) {
        onProgress(completed, jobIds.length, job);
      }

      try {
        await generateApplication(jobId);
        successful++;
        console.log(`[AutoApply:Generator] Completed ${jobId} (${completed + 1}/${jobIds.length})`);
      } catch (error) {
        failed++;
        const msg = error instanceof Error ? error.message : 'Unknown error';
        errors.push(`Job ${jobId}: ${msg}`);
        console.error(`[AutoApply:Generator] Failed job ${jobId}:`, error);
      }

      completed++;
    }
  }

  // Launch up to MAX_PARALLEL workers
  const workerCount = Math.min(MAX_PARALLEL_GENERATION, jobIds.length);
  console.log(`[AutoApply:Generator] Starting ${workerCount} parallel workers for ${jobIds.length} jobs`);
  const workers: Promise<void>[] = [];
  for (let w = 0; w < workerCount; w++) {
    workers.push(worker());
  }

  await Promise.all(workers);
  console.log(`[AutoApply:Generator] Batch complete: ${successful} succeeded, ${failed} failed`);

  return { successful, failed, errors };
}
