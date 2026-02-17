/**
 * Job Discovery Orchestrator
 *
 * Manages the multi-tab job discovery process:
 * - Opens background tabs for LinkedIn and Indeed (up to 3 in parallel)
 * - Sends DISCOVER_*_JOBS messages to content scripts with retry
 * - Collects scraped job data from each tab
 * - Scores jobs against user's resume via AI
 * - Stores matching jobs in IndexedDB
 * - Broadcasts progress updates to Dashboard/SidePanel
 */

import { profileStore } from '@/store/profileStore';
import { jobStore } from '@/store/jobStore';
import { rateLimiter } from './rateLimiter';
import { scoreJobMatch } from './claudeApi';
import { generateApplicationsBatch } from './aiGenerator';
import { notifyDiscoveryComplete } from './notificationService';
import { activityLogger } from './activityLogger';
import type { DiscoveredJob, JobSource, JobFilters, UserProfile } from '@/types';

const MAX_PARALLEL_TABS = 3;
const TAB_LOAD_TIMEOUT_MS = 30000;
const CONTENT_SCRIPT_TIMEOUT_MS = 60000; // 60s — discovery is fast scraping, no human delays
const MESSAGE_RETRY_DELAY_MS = 2000;
const MESSAGE_MAX_RETRIES = 5;
const CONTENT_SCRIPT_MAX_JOBS = 25; // Content scripts handle up to 25 per page
const PAGES_PER_SEARCH = 3; // Scrape up to 3 pages per search query

interface DiscoveryState {
  isRunning: boolean;
  tabIds: number[];
  totalFound: number;
  totalMatched: number;
  targetCount: number;
}

interface SearchItem {
  platform: JobSource;
  query: string;
  filters: JobFilters;
  page: number; // 0-indexed page number
}

let discoveryState: DiscoveryState = {
  isRunning: false,
  tabIds: [],
  totalFound: 0,
  totalMatched: 0,
  targetCount: 10,
};

// ===== Public API =====

/**
 * Start the job discovery process.
 * Opens up to 3 background tabs in parallel, sends discovery messages,
 * collects results, scores via AI, and stores matches.
 */
export async function startDiscovery(): Promise<void> {
  console.log('[AutoApply:Discovery] startDiscovery() called');

  if (discoveryState.isRunning) {
    console.log('[AutoApply:Discovery] Discovery already running, skipping');
    return;
  }

  const profile = await profileStore.get();
  console.log(`[AutoApply:Discovery] Profile loaded. Resume: ${!!profile.resumeStructured}, Titles: ${profile.preferredTitles.length}`);

  if (!profile.resumeStructured) {
    console.error('[AutoApply:Discovery] No resume uploaded');
    throw new Error('Please upload and parse your resume before starting discovery.');
  }

  if (profile.preferredTitles.length === 0) {
    console.error('[AutoApply:Discovery] No preferred titles set');
    throw new Error('Please add at least one preferred job title in Job Preferences.');
  }

  discoveryState = {
    isRunning: true,
    tabIds: [],
    totalFound: 0,
    totalMatched: 0,
    targetCount: profile.maxApplications,
  };

  // Load rate limiter settings
  rateLimiter.setLimits('linkedin',
    profile.behaviorSettings.linkedinDailyViewLimit,
    profile.behaviorSettings.linkedinDailyApplyLimit
  );
  rateLimiter.setLimits('indeed',
    profile.behaviorSettings.indeedDailyViewLimit,
    profile.behaviorSettings.indeedDailyApplyLimit
  );

  // Check if limits are already reached
  const linkedinLimitReached = await rateLimiter.isLimitReached('linkedin');
  const indeedLimitReached = await rateLimiter.isLimitReached('indeed');
  console.log(`[AutoApply:Discovery] Rate limits — LinkedIn: ${linkedinLimitReached ? 'REACHED' : 'OK'}, Indeed: ${indeedLimitReached ? 'REACHED' : 'OK'}`);

  if (linkedinLimitReached && indeedLimitReached) {
    discoveryState.isRunning = false;
    console.error('[AutoApply:Discovery] Both platform limits reached');
    throw new Error('Daily limits reached for both LinkedIn and Indeed. Try again tomorrow.');
  }

  console.log('[AutoApply:Discovery] Starting discovery...');
  console.log(`[AutoApply:Discovery] Searching for: ${profile.preferredTitles.join(', ')}`);
  console.log(`[AutoApply:Discovery] Target: ${profile.maxApplications} applications`);

  // Build search queue: alternate between LinkedIn and Indeed for each title,
  // with multiple pages per search (up to PAGES_PER_SEARCH pages)
  const searchQueue: SearchItem[] = [];
  const filters = profile.jobFilters;

  console.log(`[AutoApply:Discovery] Filters — workType: [${filters.workType.join(',')}], location: "${filters.location}", datePosted: ${filters.datePosted}, jobType: [${filters.jobType.join(',')}]`);
  console.log(`[AutoApply:Discovery] Pages per search: ${PAGES_PER_SEARCH}`);

  for (const title of profile.preferredTitles) {
    for (let page = 0; page < PAGES_PER_SEARCH; page++) {
      if (!linkedinLimitReached) {
        searchQueue.push({ platform: 'linkedin', query: title, filters, page });
      }
      if (!indeedLimitReached) {
        searchQueue.push({ platform: 'indeed', query: title, filters, page });
      }
    }
  }

  console.log(`[AutoApply:Discovery] Search queue: ${searchQueue.length} items`);

  // Log activity
  activityLogger.log(
    'discovery_started',
    `Searching for: ${profile.preferredTitles.join(', ')}`,
    { metadata: { titles: profile.preferredTitles, target: profile.maxApplications } }
  );
  activityLogger.setStatus({
    phase: 'discovering',
    isRunning: true,
    targetCount: profile.maxApplications,
    startedAt: Date.now(),
  });

  broadcastProgress();

  // Run the discovery loop (async — does not block the message response)
  discoveryLoop(searchQueue, profile).catch((err) => {
    console.error('[AutoApply:Discovery] Discovery loop failed:', err);
    activityLogger.log('error', `Discovery error: ${err.message}`);
  });
}

/**
 * Stop the discovery process.
 */
export async function stopDiscovery(): Promise<void> {
  console.log(`[AutoApply:Discovery] stopDiscovery() called. Closing ${discoveryState.tabIds.length} tabs`);
  discoveryState.isRunning = false;

  // Close all discovery tabs
  for (const tabId of discoveryState.tabIds) {
    try {
      console.log(`[AutoApply:Discovery] Closing tab ${tabId}`);
      await chrome.tabs.remove(tabId);
    } catch {
      console.warn(`[AutoApply:Discovery] Tab ${tabId} was already closed`);
    }
  }

  discoveryState.tabIds = [];

  console.log(`[AutoApply:Discovery] Final stats — Found: ${discoveryState.totalFound}, Matched: ${discoveryState.totalMatched}`);
  notifyDiscoveryComplete(discoveryState.totalFound, discoveryState.totalMatched);

  activityLogger.log(
    'discovery_stopped',
    `Discovery complete: ${discoveryState.totalFound} found, ${discoveryState.totalMatched} matched`
  );
  activityLogger.setStatus({
    phase: 'idle',
    isRunning: false,
    totalFound: discoveryState.totalFound,
    totalMatched: discoveryState.totalMatched,
  });

  console.log('[AutoApply:Discovery] Discovery stopped.');
}

/**
 * Get current discovery state.
 */
export function getDiscoveryState(): DiscoveryState {
  console.log(`[AutoApply:Discovery] getDiscoveryState() isRunning=${discoveryState.isRunning}`);
  return { ...discoveryState };
}

// ===== Discovery Loop (Parallel Worker Pool) =====

/**
 * Main async loop that processes the search queue using up to MAX_PARALLEL_TABS
 * concurrent workers. Each worker picks the next item from the queue, opens a tab,
 * scrapes, and returns results. Results are processed (scored, stored) as they come in.
 */
async function discoveryLoop(searchQueue: SearchItem[], profile: UserProfile): Promise<void> {
  const totalItems = searchQueue.length;
  const parallelCount = Math.min(MAX_PARALLEL_TABS, totalItems);
  console.log(`[AutoApply:Discovery] discoveryLoop() starting with ${totalItems} search items, ${parallelCount} parallel workers`);

  let nextIndex = 0; // Next item to pick from the queue

  /**
   * A single worker: picks items from the shared queue until it's empty.
   */
  async function worker(workerId: number): Promise<void> {
    while (nextIndex < totalItems) {
      // Check stop conditions
      if (!discoveryState.isRunning) {
        console.log(`[AutoApply:Discovery] Worker ${workerId}: discovery stopped, exiting`);
        return;
      }
      if (discoveryState.totalMatched >= discoveryState.targetCount) {
        console.log(`[AutoApply:Discovery] Worker ${workerId}: target reached (${discoveryState.totalMatched}/${discoveryState.targetCount}), exiting`);
        return;
      }

      // Grab the next item (atomic-ish since JS is single-threaded)
      const itemIndex = nextIndex;
      nextIndex++;
      const searchItem = searchQueue[itemIndex];

      console.log(`[AutoApply:Discovery] Worker ${workerId}: processing item ${itemIndex + 1}/${totalItems}: ${searchItem.platform} "${searchItem.query}" page=${searchItem.page + 1}`);

      try {
        const jobs = await processSearchItem(searchItem);

        if (jobs.length > 0) {
          console.log(`[AutoApply:Discovery] Worker ${workerId}: got ${jobs.length} raw jobs from ${searchItem.platform}`);

          // Process discovered jobs: dedup, score, store
          await processDiscoveredJobs(jobs, profile);

          activityLogger.log(
            'jobs_found',
            `Found ${jobs.length} jobs on ${searchItem.platform === 'linkedin' ? 'LinkedIn' : 'Indeed'} for "${searchItem.query}"`,
            { platform: searchItem.platform, metadata: { count: jobs.length, query: searchItem.query } }
          );
        } else {
          console.log(`[AutoApply:Discovery] Worker ${workerId}: no jobs from ${searchItem.platform} for "${searchItem.query}"`);
          activityLogger.log(
            'jobs_found',
            `No jobs found on ${searchItem.platform === 'linkedin' ? 'LinkedIn' : 'Indeed'} for "${searchItem.query}"`,
            { platform: searchItem.platform, metadata: { count: 0, query: searchItem.query } }
          );
        }
      } catch (err) {
        console.error(`[AutoApply:Discovery] Worker ${workerId}: error for ${searchItem.platform} "${searchItem.query}":`, err);
        activityLogger.log(
          'error',
          `Error searching ${searchItem.platform === 'linkedin' ? 'LinkedIn' : 'Indeed'}: ${err instanceof Error ? err.message : 'Unknown error'}`,
          { platform: searchItem.platform }
        );
      }

      broadcastProgress();
    }

    console.log(`[AutoApply:Discovery] Worker ${workerId}: queue empty, done`);
  }

  // Launch workers in parallel
  const workers: Promise<void>[] = [];
  for (let w = 0; w < parallelCount; w++) {
    workers.push(worker(w + 1));
  }

  // Wait for all workers to complete
  await Promise.all(workers);

  console.log('[AutoApply:Discovery] All workers finished');

  // Discovery complete — auto-stop and generate applications
  if (discoveryState.isRunning) {
    console.log('[AutoApply:Discovery] discoveryLoop() — all search items processed, auto-stopping');
    discoveryState.isRunning = false;

    // Close any remaining tabs
    for (const tabId of discoveryState.tabIds) {
      try {
        await chrome.tabs.remove(tabId);
      } catch {
        // Tab may already be closed
      }
    }
    discoveryState.tabIds = [];

    notifyDiscoveryComplete(discoveryState.totalFound, discoveryState.totalMatched);

    activityLogger.log(
      'discovery_stopped',
      `Discovery complete: ${discoveryState.totalFound} found, ${discoveryState.totalMatched} matched your criteria`,
      { metadata: { totalFound: discoveryState.totalFound, totalMatched: discoveryState.totalMatched } }
    );

    broadcastProgress();

    // ===== Phase 2: Auto-generate applications for matched jobs =====
    if (discoveryState.totalMatched > 0) {
      await generateApplicationsForMatchedJobs(profile);
    } else {
      activityLogger.setStatus({
        phase: 'idle',
        isRunning: false,
        totalFound: discoveryState.totalFound,
        totalMatched: discoveryState.totalMatched,
      });
    }
  }
}

// ===== Tab Management =====

/**
 * Process a single search item:
 * 1. Open a tab with the search URL
 * 2. Wait for the tab to finish loading
 * 3. Send the discovery message (with retries for content script readiness)
 * 4. Collect and return the results
 * 5. Close the tab
 */
async function processSearchItem(searchItem: SearchItem): Promise<DiscoveredJob[]> {
  const { platform, query, filters, page } = searchItem;
  console.log(`[AutoApply:Discovery] processSearchItem() ${platform} "${query}" page=${page + 1}`);

  // Open the tab
  const tabId = await openDiscoveryTab(platform, query, filters, page);
  console.log(`[AutoApply:Discovery] Tab ${tabId} opened for ${platform} "${query}" page=${page + 1}`);

  try {
    // Wait for the tab to finish loading
    await waitForTabLoad(tabId);
    console.log(`[AutoApply:Discovery] Tab ${tabId} finished loading`);

    // Send discovery message with retries (content script may not be ready immediately)
    const jobs = await sendDiscoveryMessageWithRetry(tabId, platform, query, CONTENT_SCRIPT_MAX_JOBS);
    console.log(`[AutoApply:Discovery] Tab ${tabId} returned ${jobs.length} jobs`);

    // Record job views for rate limiting
    for (let j = 0; j < jobs.length; j++) {
      await rateLimiter.recordJobView(platform);
    }

    return jobs;
  } catch (err) {
    console.error(`[AutoApply:Discovery] processSearchItem() failed for tab ${tabId}:`, err);
    throw err;
  } finally {
    // Always close the tab when done
    try {
      await chrome.tabs.remove(tabId);
      console.log(`[AutoApply:Discovery] Tab ${tabId} closed`);
    } catch {
      console.warn(`[AutoApply:Discovery] Tab ${tabId} was already closed`);
    }
    // Remove from tracked tabs
    discoveryState.tabIds = discoveryState.tabIds.filter((id) => id !== tabId);
    broadcastProgress();
  }
}

/**
 * Open a background tab for discovery.
 * Applies job filters (work type, location, date posted, experience level) as URL parameters.
 */
async function openDiscoveryTab(platform: JobSource, query: string, filters: JobFilters, page: number = 0): Promise<number> {
  const url = platform === 'linkedin'
    ? buildLinkedInUrl(query, filters, page)
    : buildIndeedUrl(query, filters, page);

  console.log(`[AutoApply:Discovery] openDiscoveryTab() ${platform} url=${url}`);

  const tab = await chrome.tabs.create({
    url,
    active: false, // Background tab
  });

  if (tab.id) {
    discoveryState.tabIds.push(tab.id);
    console.log(`[AutoApply:Discovery] Tab created with id=${tab.id}, total active tabs: ${discoveryState.tabIds.length}`);
    broadcastProgress();
  } else {
    console.warn('[AutoApply:Discovery] Tab created but no id returned');
    throw new Error('Failed to create discovery tab');
  }

  return tab.id;
}

/**
 * Wait for a tab to finish loading (status === 'complete').
 */
function waitForTabLoad(tabId: number): Promise<void> {
  console.log(`[AutoApply:Discovery] waitForTabLoad() waiting for tab ${tabId}...`);

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      console.warn(`[AutoApply:Discovery] Tab ${tabId} load timed out after ${TAB_LOAD_TIMEOUT_MS / 1000}s`);
      // Resolve anyway — the page may have enough content loaded
      resolve();
    }, TAB_LOAD_TIMEOUT_MS);

    const listener = (updatedTabId: number, changeInfo: { status?: string }) => {
      if (updatedTabId === tabId && changeInfo.status === 'complete') {
        clearTimeout(timeout);
        chrome.tabs.onUpdated.removeListener(listener);
        console.log(`[AutoApply:Discovery] Tab ${tabId} load complete`);
        resolve();
      }
    };

    // Check if tab is already loaded
    chrome.tabs.get(tabId, (tab) => {
      if (chrome.runtime.lastError) {
        clearTimeout(timeout);
        reject(new Error(`Tab ${tabId} not found: ${chrome.runtime.lastError.message}`));
        return;
      }
      if (tab.status === 'complete') {
        clearTimeout(timeout);
        console.log(`[AutoApply:Discovery] Tab ${tabId} was already loaded`);
        resolve();
      } else {
        chrome.tabs.onUpdated.addListener(listener);
      }
    });
  });
}

/**
 * Send a discovery message with retries.
 *
 * Content scripts load at document_idle, but there's a race condition —
 * the tab may report status=complete before the content script has registered
 * its message listener. We retry up to MESSAGE_MAX_RETRIES times with a delay.
 */
async function sendDiscoveryMessageWithRetry(
  tabId: number,
  platform: JobSource,
  query: string,
  maxJobs: number
): Promise<DiscoveredJob[]> {
  const messageType = platform === 'linkedin' ? 'DISCOVER_LINKEDIN_JOBS' : 'DISCOVER_INDEED_JOBS';

  for (let attempt = 1; attempt <= MESSAGE_MAX_RETRIES; attempt++) {
    console.log(`[AutoApply:Discovery] sendDiscoveryMessage() attempt ${attempt}/${MESSAGE_MAX_RETRIES} tab=${tabId} type=${messageType}`);

    // Wait before each attempt to give content script time to register
    // First attempt: 2s, second: 4s, third: 6s, etc.
    await sleep(MESSAGE_RETRY_DELAY_MS * attempt);

    const result = await sendDiscoveryMessage(tabId, messageType, query, maxJobs);

    if (result.success) {
      return result.jobs;
    }

    // If the error is "message port closed" or "could not establish connection",
    // the content script isn't ready yet — retry
    if (result.retryable && attempt < MESSAGE_MAX_RETRIES) {
      console.log(`[AutoApply:Discovery] Tab ${tabId}: content script not ready, will retry...`);
      continue;
    }

    // Non-retryable error or out of retries
    console.warn(`[AutoApply:Discovery] Tab ${tabId}: giving up after ${attempt} attempts. Error: ${result.error}`);
    return [];
  }

  return [];
}

/**
 * Send a single discovery message to a content script.
 * Returns structured result indicating success/failure and whether to retry.
 */
function sendDiscoveryMessage(
  tabId: number,
  messageType: string,
  query: string,
  maxJobs: number
): Promise<{ success: boolean; jobs: DiscoveredJob[]; retryable: boolean; error?: string }> {
  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      console.warn(`[AutoApply:Discovery] sendDiscoveryMessage() timed out after ${CONTENT_SCRIPT_TIMEOUT_MS / 1000}s for tab ${tabId}`);
      resolve({ success: false, jobs: [], retryable: false, error: 'timeout' });
    }, CONTENT_SCRIPT_TIMEOUT_MS);

    try {
      chrome.tabs.sendMessage(
        tabId,
        {
          type: messageType,
          payload: { maxJobs, query },
        },
        (response) => {
          clearTimeout(timeout);

          if (chrome.runtime.lastError) {
            const errMsg = chrome.runtime.lastError.message || '';
            console.warn(`[AutoApply:Discovery] sendMessage error for tab ${tabId}: ${errMsg}`);

            // These errors mean the content script hasn't registered its listener yet
            const isNotReady =
              errMsg.includes('message port closed') ||
              errMsg.includes('Could not establish connection') ||
              errMsg.includes('Receiving end does not exist');

            resolve({ success: false, jobs: [], retryable: isNotReady, error: errMsg });
            return;
          }

          if (!response) {
            console.warn(`[AutoApply:Discovery] No response from content script in tab ${tabId}`);
            resolve({ success: false, jobs: [], retryable: true, error: 'no response' });
            return;
          }

          if (response.error) {
            console.error(`[AutoApply:Discovery] Content script error in tab ${tabId}: ${response.error}`);

            // Some content script errors are retryable — the page may need more time
            const isRetryableError =
              response.error.includes('Could not find job listings') ||
              response.error.includes('not have loaded correctly') ||
              response.error.includes('No job cards found');

            resolve({ success: false, jobs: [], retryable: isRetryableError, error: response.error });
            return;
          }

          const jobs: DiscoveredJob[] = response.jobs || [];
          console.log(`[AutoApply:Discovery] Got ${jobs.length} jobs from content script (status: ${response.status})`);
          resolve({ success: true, jobs, retryable: false });
        }
      );
    } catch (err) {
      clearTimeout(timeout);
      console.error(`[AutoApply:Discovery] sendMessage threw for tab ${tabId}:`, err);
      resolve({ success: false, jobs: [], retryable: false, error: String(err) });
    }
  });
}

// ===== Job Processing =====

/**
 * Process discovered jobs: deduplicate, score via AI, store matches.
 */
async function processDiscoveredJobs(jobs: DiscoveredJob[], profile: UserProfile): Promise<void> {
  console.log(`[AutoApply:Discovery] processDiscoveredJobs() processing ${jobs.length} jobs`);

  const resume = profile.resumeStructured;
  if (!resume) {
    console.error('[AutoApply:Discovery] No structured resume for scoring');
    return;
  }

  let newJobsCount = 0;
  let matchedCount = 0;

  for (const job of jobs) {
    // Check if discovery was stopped mid-processing
    if (!discoveryState.isRunning) {
      console.log('[AutoApply:Discovery] Discovery stopped during job processing, exiting');
      break;
    }

    try {
      // Dedup: skip if we already have this URL
      const exists = await jobStore.exists(job.url);
      if (exists) {
        console.log(`[AutoApply:Discovery] Skipping duplicate: "${job.title}" at "${job.company}" (${job.url})`);
        continue;
      }

      // Post-scrape filter: verify job matches user's filters
      if (!jobMatchesFilters(job, profile.jobFilters)) {
        continue;
      }

      newJobsCount++;
      discoveryState.totalFound++;

      // Score this job against the resume using AI
      let score = 0;
      let reasoning = '';

      try {
        console.log(`[AutoApply:Discovery] Scoring: "${job.title}" at "${job.company}" (desc: ${job.description?.length || 0} chars)...`);

        activityLogger.setStatus({
          phase: 'matching',
          totalFound: discoveryState.totalFound,
        });

        // Use description if available, otherwise score on title + company alone
        const descriptionForScoring = (job.description && job.description.length > 50)
          ? job.description
          : `Job title: ${job.title}. Company: ${job.company}. Location: ${job.location}. ${job.description || 'No detailed description available — score based on title and company fit.'}`;

        const result = await scoreJobMatch(
          resume,
          descriptionForScoring,
          job.title
        );
        score = result.score;
        reasoning = result.reasoning;

        console.log(`[AutoApply:Discovery] Score: ${score}/100 for "${job.title}" — ${reasoning}`);
      } catch (scoreErr) {
        console.error(`[AutoApply:Discovery] Failed to score "${job.title}":`, scoreErr);
        // On scoring failure, give a baseline score so the job isn't silently dropped
        score = 50;
        reasoning = 'AI scoring failed — assigned baseline score for manual review';
        console.log(`[AutoApply:Discovery] Assigned baseline score ${score} for "${job.title}" due to scoring error`);
      }

      // Store the job with its score
      const jobToStore: Omit<DiscoveredJob, 'id'> = {
        ...job,
        matchScore: score,
        status: score >= profile.matchThreshold ? 'discovered' : 'skipped',
      };

      await jobStore.add(jobToStore);
      console.log(`[AutoApply:Discovery] Stored: "${job.title}" at "${job.company}" score=${score} status=${jobToStore.status}`);

      // Count matches above threshold
      if (score >= profile.matchThreshold) {
        matchedCount++;
        discoveryState.totalMatched++;

        activityLogger.log(
          'job_matched',
          `Matched: ${job.title} at ${job.company} (${score}% match)`,
          {
            platform: job.source,
            metadata: { title: job.title, company: job.company, score, reasoning },
          }
        );
      }

      broadcastProgress();
    } catch (jobErr) {
      console.error(`[AutoApply:Discovery] Error processing job "${job.title}":`, jobErr);
    }
  }

  console.log(`[AutoApply:Discovery] processDiscoveredJobs() complete: ${newJobsCount} new, ${matchedCount} matched`);

  // Update status back to discovering
  if (discoveryState.isRunning) {
    activityLogger.setStatus({
      phase: 'discovering',
      totalFound: discoveryState.totalFound,
      totalMatched: discoveryState.totalMatched,
    });
  }
}

// ===== Progress Broadcasting =====

/**
 * Broadcast discovery progress to the side panel and dashboard.
 */
function broadcastProgress(): void {
  console.log(`[AutoApply:Discovery] broadcastProgress() found=${discoveryState.totalFound} matched=${discoveryState.totalMatched} tabs=${discoveryState.tabIds.length}`);
  const payload = {
    isRunning: discoveryState.isRunning,
    totalFound: discoveryState.totalFound,
    totalMatched: discoveryState.totalMatched,
    targetCount: discoveryState.targetCount,
    activeTabs: discoveryState.tabIds.length,
  };

  chrome.runtime.sendMessage({
    type: 'DISCOVERY_PROGRESS',
    payload,
  }).catch(() => {
    // Side panel may not be open — that's fine
  });

  activityLogger.setStatus({
    phase: discoveryState.isRunning ? 'discovering' : 'idle',
    isRunning: discoveryState.isRunning,
    totalFound: discoveryState.totalFound,
    totalMatched: discoveryState.totalMatched,
    targetCount: discoveryState.targetCount,
    activeTabs: discoveryState.tabIds.length,
  });
}

// ===== Application Generation =====

/**
 * Generate tailored resumes and cover letters for all matched jobs.
 * Called automatically after discovery finishes. Each job gets an AI-tailored
 * resume and cover letter, stored as a GeneratedApplication in pending_review status.
 */
async function generateApplicationsForMatchedJobs(_profile: UserProfile): Promise<void> {
  console.log('[AutoApply:Discovery] generateApplicationsForMatchedJobs() starting...');

  // Get all matched jobs (status = 'discovered' means they matched the threshold)
  const matchedJobs = await jobStore.getByStatus('discovered');
  if (matchedJobs.length === 0) {
    console.log('[AutoApply:Discovery] No matched jobs to generate applications for');
    activityLogger.setStatus({
      phase: 'idle',
      isRunning: false,
      totalFound: discoveryState.totalFound,
      totalMatched: discoveryState.totalMatched,
    });
    return;
  }

  const jobIds = matchedJobs
    .filter((j) => j.id !== undefined)
    .map((j) => j.id as number);

  console.log(`[AutoApply:Discovery] Generating applications for ${jobIds.length} matched jobs`);

  activityLogger.setStatus({
    phase: 'generating',
    isRunning: true,
    totalFound: discoveryState.totalFound,
    totalMatched: discoveryState.totalMatched,
  });
  activityLogger.log(
    'generation_started',
    `Generating tailored resumes & cover letters for ${jobIds.length} jobs...`
  );

  const result = await generateApplicationsBatch(jobIds, (completed, total, currentJob) => {
    console.log(`[AutoApply:Discovery] Generation progress: ${completed + 1}/${total} — "${currentJob.title}" at "${currentJob.company}"`);
    activityLogger.setStatus({
      phase: 'generating',
      isRunning: true,
      totalFound: discoveryState.totalFound,
      totalMatched: discoveryState.totalMatched,
    });
  });

  console.log(`[AutoApply:Discovery] Application generation complete: ${result.successful} succeeded, ${result.failed} failed`);

  if (result.successful > 0) {
    activityLogger.log(
      'generation_complete',
      `Generated ${result.successful} application${result.successful !== 1 ? 's' : ''} ready for review`
    );
  }
  if (result.failed > 0) {
    activityLogger.log(
      'error',
      `Failed to generate ${result.failed} application${result.failed !== 1 ? 's' : ''}: ${result.errors.slice(0, 3).join('; ')}`
    );
  }

  activityLogger.setStatus({
    phase: 'idle',
    isRunning: false,
    totalFound: discoveryState.totalFound,
    totalMatched: discoveryState.totalMatched,
  });

  broadcastProgress();
}

/**
 * Manually trigger application generation for matched jobs.
 * Used by the GENERATE_APPLICATIONS message handler.
 */
export async function triggerApplicationGeneration(): Promise<{ successful: number; failed: number }> {
  const profile = await profileStore.get();
  if (!profile.resumeStructured) {
    throw new Error('No resume uploaded. Please upload your resume first.');
  }

  const matchedJobs = await jobStore.getByStatus('discovered');
  if (matchedJobs.length === 0) {
    return { successful: 0, failed: 0 };
  }

  const jobIds = matchedJobs
    .filter((j) => j.id !== undefined)
    .map((j) => j.id as number);

  activityLogger.setStatus({
    phase: 'generating',
    isRunning: true,
  });

  const result = await generateApplicationsBatch(jobIds);

  activityLogger.setStatus({
    phase: 'idle',
    isRunning: false,
  });

  return { successful: result.successful, failed: result.failed };
}

// ===== URL Builders (apply job filters as search parameters) =====

/**
 * LinkedIn job search URL parameters:
 * - f_WT: Work type (1=On-site, 2=Remote, 3=Hybrid)
 * - f_E: Experience level (1=Internship, 2=Entry, 3=Associate, 4=Mid-Senior, 5=Director, 6=Executive)
 * - f_TPR: Date posted (r86400=24h, r604800=week, r2592000=month)
 * - location: Location string
 * - f_JT: Job type (F=Full-time, P=Part-time, C=Contract, T=Temporary, I=Internship)
 */
function buildLinkedInUrl(query: string, filters: JobFilters, page: number = 0): string {
  const params = new URLSearchParams();
  params.set('keywords', query);

  // Pagination: LinkedIn shows 25 results per page
  if (page > 0) {
    params.set('start', String(page * 25));
  }

  // Work type
  if (filters.workType.length > 0) {
    const wtMap: Record<string, string> = { 'remote': '2', 'hybrid': '3', 'on-site': '1' };
    const values = filters.workType.map((wt) => wtMap[wt]).filter(Boolean);
    if (values.length > 0) params.set('f_WT', values.join(','));
  }

  // Experience level
  if (filters.experienceLevel.length > 0) {
    const elMap: Record<string, string> = { 'entry': '2', 'mid': '4', 'senior': '4', 'executive': '6' };
    const values = [...new Set(filters.experienceLevel.map((el) => elMap[el]).filter(Boolean))];
    if (values.length > 0) params.set('f_E', values.join(','));
  }

  // Date posted
  if (filters.datePosted && filters.datePosted !== 'any') {
    const dpMap: Record<string, string> = { '24h': 'r86400', 'week': 'r604800', 'month': 'r2592000' };
    if (dpMap[filters.datePosted]) params.set('f_TPR', dpMap[filters.datePosted]);
  }

  // Location
  if (filters.location) {
    params.set('location', filters.location);
  }

  // Job type
  if (filters.jobType.length > 0) {
    const jtMap: Record<string, string> = { 'full-time': 'F', 'part-time': 'P', 'contract': 'C', 'temporary': 'T', 'internship': 'I' };
    const values = filters.jobType.map((jt) => jtMap[jt]).filter(Boolean);
    if (values.length > 0) params.set('f_JT', values.join(','));
  }

  return `https://www.linkedin.com/jobs/search/?${params.toString()}`;
}

/**
 * Indeed job search URL parameters:
 * - remotejob: 032b3046-06a3-4876-8dfd-474eb5e7ed11 (remote filter)
 * - sc: 0kf:attr(DSQF7)... (experience attributes — complex, skip for now)
 * - fromage: Date posted (1=24h, 7=week, 14=2weeks, 30=month)
 * - jt: Job type (fulltime, parttime, contract, temporary, internship)
 * - l: Location
 */
function buildIndeedUrl(query: string, filters: JobFilters, page: number = 0): string {
  const params = new URLSearchParams();
  params.set('q', query);

  // Pagination: Indeed shows 10-15 results per page
  if (page > 0) {
    params.set('start', String(page * 10));
  }

  // Work type — Indeed uses &remotejob for remote filtering
  if (filters.workType.length > 0 && filters.workType.includes('remote')) {
    params.set('remotejob', '032b3046-06a3-4876-8dfd-474eb5e7ed11');
  }

  // Date posted
  if (filters.datePosted && filters.datePosted !== 'any') {
    const dpMap: Record<string, string> = { '24h': '1', 'week': '7', 'month': '30' };
    if (dpMap[filters.datePosted]) params.set('fromage', dpMap[filters.datePosted]);
  }

  // Location
  if (filters.location) {
    params.set('l', filters.location);
  }

  // Job type
  if (filters.jobType.length === 1) {
    const jtMap: Record<string, string> = { 'full-time': 'fulltime', 'part-time': 'parttime', 'contract': 'contract', 'temporary': 'temporary', 'internship': 'internship' };
    if (jtMap[filters.jobType[0]]) params.set('jt', jtMap[filters.jobType[0]]);
  }

  return `https://www.indeed.com/jobs?${params.toString()}`;
}

// ===== Post-Scrape Filter =====

/**
 * Check if a scraped job matches the user's filters.
 * This is a second-pass check after URL-level filtering, to catch
 * jobs that slipped through (e.g. LinkedIn sometimes shows non-remote jobs
 * even with f_WT=2).
 */
function jobMatchesFilters(job: DiscoveredJob, filters: JobFilters): boolean {
  // Work type filter — check location text for remote indicators
  if (filters.workType.length > 0) {
    const loc = job.location.toLowerCase();
    const isRemote = loc.includes('remote');
    const isHybrid = loc.includes('hybrid');
    const isOnSite = !isRemote && !isHybrid;

    const matchesWorkType = filters.workType.some((wt) => {
      if (wt === 'remote') return isRemote;
      if (wt === 'hybrid') return isHybrid;
      if (wt === 'on-site') return isOnSite;
      return true;
    });

    if (!matchesWorkType) {
      console.log(`[AutoApply:Discovery] Filtered out "${job.title}" — location "${job.location}" doesn't match work type [${filters.workType.join(',')}]`);
      return false;
    }
  }

  // Excluded technologies/skills — check title + description for excluded terms
  const excluded = filters.excludedTechnologies || [];
  if (excluded.length > 0 && (job.description || job.title)) {
    const textToSearch = `${job.title} ${job.description}`.toLowerCase();
    for (const tech of excluded) {
      const term = tech.toLowerCase().trim();
      if (!term) continue;

      // Use word boundary matching to avoid partial matches
      // e.g. "Java" shouldn't match "JavaScript"
      const regex = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (regex.test(textToSearch)) {
        console.log(`[AutoApply:Discovery] Filtered out "${job.title}" at "${job.company}" — description contains excluded tech: "${tech}"`);
        return false;
      }
    }
  }

  return true;
}

// ===== Utility =====

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
