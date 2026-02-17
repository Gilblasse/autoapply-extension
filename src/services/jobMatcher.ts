/**
 * Job Matcher Service
 *
 * Handles job filtering (exclusions) and match scoring via Claude API.
 */

import { scoreJobMatch } from './claudeApi';
import { profileStore } from '@/store/profileStore';
import type { DiscoveredJob } from '@/types';

/**
 * Check if a job should be excluded based on user preferences.
 */
export function shouldExcludeJob(
  job: Pick<DiscoveredJob, 'title' | 'company'>,
  excludedCompanies: string[],
  excludedTitles: string[]
): boolean {
  const titleLower = job.title.toLowerCase();
  const companyLower = job.company.toLowerCase();

  // Check excluded companies
  for (const excluded of excludedCompanies) {
    if (companyLower.includes(excluded.toLowerCase())) {
      return true;
    }
  }

  // Check excluded titles
  for (const excluded of excludedTitles) {
    if (titleLower.includes(excluded.toLowerCase())) {
      return true;
    }
  }

  return false;
}

/**
 * Score a job's match against the user's resume.
 * Returns the match score (0-100) and reasoning.
 */
export async function matchJob(
  job: Pick<DiscoveredJob, 'title' | 'description'>
): Promise<{ score: number; reasoning: string }> {
  const profile = await profileStore.get();

  if (!profile.resumeStructured) {
    throw new Error('No parsed resume found. Please upload and parse your resume first.');
  }

  return scoreJobMatch(
    profile.resumeStructured,
    job.description,
    job.title
  );
}

/**
 * Filter and score a batch of discovered jobs.
 * Returns only jobs above the match threshold.
 */
export async function filterAndScoreJobs(
  jobs: Omit<DiscoveredJob, 'id' | 'matchScore' | 'status' | 'discoveredAt'>[],
  onProgress?: (completed: number, total: number) => void
): Promise<(Omit<DiscoveredJob, 'id'> & { matchScore: number })[]> {
  const profile = await profileStore.get();
  const matchedJobs: (Omit<DiscoveredJob, 'id'> & { matchScore: number })[] = [];

  // First, filter out excluded companies and titles
  const filteredJobs = jobs.filter(
    (job) => !shouldExcludeJob(job, profile.excludedCompanies, profile.excludedTitles)
  );

  // Score remaining jobs
  for (let i = 0; i < filteredJobs.length; i++) {
    const job = filteredJobs[i];

    if (onProgress) {
      onProgress(i, filteredJobs.length);
    }

    try {
      const { score } = await matchJob(job);

      if (score >= profile.matchThreshold) {
        matchedJobs.push({
          ...job,
          matchScore: score,
          status: 'discovered',
          discoveredAt: Date.now(),
        });
      }

      console.log(
        `[AutoApply] Job "${job.title}" at ${job.company}: ${score}% match ${score >= profile.matchThreshold ? '✓' : '✗'}`
      );
    } catch (error) {
      console.error(`[AutoApply] Failed to score job "${job.title}":`, error);
    }
  }

  return matchedJobs;
}
