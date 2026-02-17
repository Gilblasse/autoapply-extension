/**
 * Indeed Job Discovery Content Script
 *
 * Injected into Indeed pages to:
 * - Scrape job listings from search results
 * - Extract job details (title, company, location, description, URL, salary)
 * - Click into each job card to load the description panel
 *
 * Discovery is fast scraping — no human-like delays needed.
 * Human behavior simulation is only used during the apply flow.
 *
 * Communication: Service worker sends DISCOVER_INDEED_JOBS message,
 * this script scrapes and returns DiscoveredJob[] via sendResponse.
 */

import type { DiscoveredJob } from '@/types';

console.log('[AutoApply:IndeedDiscovery] Content script loaded on', window.location.href);

/** Simple fixed-interval sleep for DOM rendering waits. */
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Listen for messages from the background service worker
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === 'DISCOVER_INDEED_JOBS') {
    console.log('[AutoApply:IndeedDiscovery] Received DISCOVER_INDEED_JOBS message', message.payload);
    discoverJobs(message.payload as { maxJobs: number; query: string })
      .then((result) => {
        console.log(`[AutoApply:IndeedDiscovery] Discovery complete: ${result.jobs.length} jobs, status=${result.status}`);
        sendResponse(result);
      })
      .catch((err) => {
        console.error('[AutoApply:IndeedDiscovery] Discovery failed:', err);
        sendResponse({ jobs: [], status: 'error', error: err.message });
      });
    return true; // Keep message channel open for async response
  }
});

// ===== Selector Constants (with fallbacks for Indeed DOM changes) =====

const SELECTORS = {
  // Job results container
  resultsContainer: [
    '#mosaic-jobResults',
    '.jobsearch-ResultsList',
    '#resultsCol',
    '.job_seen_beacon',
    '#mosaic-provider-jobcards',
    '[id*="mosaic"]',
    '.jobsearch-LeftPane',
  ],
  // Individual job cards
  jobCard: [
    '.job_seen_beacon',
    '.resultContent',
    '.jobsearch-ResultsList > li',
    '[data-jk]',
    '.result',
    '.tapItem',
    'li:has(a[href*="/viewjob"])',
    'li:has(a[href*="/rc/clk"])',
    '.slider_container .slider_item',
    'td.resultContent',
  ],
  // Job title link
  jobTitle: [
    '.jobTitle > a',
    'h2.jobTitle a',
    'a.jcs-JobTitle',
    '[data-jk] a',
    '.jobTitle span[title]',
    'a[href*="/viewjob"]',
    'a[href*="/rc/clk"]',
    'h2 a',
    '.jobTitle',
  ],
  // Company name
  company: [
    '.companyName',
    '[data-testid="company-name"]',
    '.company_location .companyName',
    'span.companyName',
    '[data-testid="company-name"] a',
  ],
  // Location
  location: [
    '.companyLocation',
    '[data-testid="text-location"]',
    '.company_location .companyLocation',
    '.resultContent .companyLocation',
  ],
  // Posted date
  postedDate: [
    '.date',
    '.metadata .date',
    'span.date',
    '[data-testid="myJobsStateDate"]',
    '.new',
  ],
  // Salary
  salary: [
    '.salary-snippet-container',
    '.metadata .salary-snippet',
    '.salaryOnly',
    '[data-testid="attribute_snippet_testid"]',
    '.estimated-salary',
    '.salary-snippet',
  ],
  // Job description (right panel or inline)
  description: [
    '#jobDescriptionText',
    '.jobsearch-JobComponent-description',
    '.jobsearch-jobDescriptionText',
    '#jobsearch-ViewjobPaneWrapper',
    '.jobDescription',
    '#vjs-content',
    '#vjs-desc',
  ],
  // CAPTCHA / verification detection
  captcha: [
    '#captchaContainer',
    '.captcha-container',
    '[class*="captcha"]',
    '#challenge-running',
    '#challenge-form',
  ],
};

/**
 * Try multiple selectors and return the first match.
 */
function queryFirst(parent: Element | Document, selectors: string[]): Element | null {
  for (const selector of selectors) {
    try {
      const el = parent.querySelector(selector);
      if (el) return el;
    } catch {
      // Invalid selector (e.g. :has() not supported), skip
    }
  }
  return null;
}

/**
 * Try multiple selectors and return all matches from the first selector that returns results.
 */
function queryAllFirst(parent: Element | Document, selectors: string[]): Element[] {
  for (const selector of selectors) {
    try {
      const els = parent.querySelectorAll(selector);
      if (els.length > 0) return Array.from(els);
    } catch {
      // Invalid selector, skip
    }
  }
  return [];
}

/**
 * Wait for an element matching any of the selectors to appear.
 * Polls every 200ms.
 */
async function waitForElement(selectors: string[], timeoutMs: number = 20000): Promise<Element | null> {
  const startTime = Date.now();
  while (Date.now() - startTime < timeoutMs) {
    const el = queryFirst(document, selectors);
    if (el) return el;
    await sleep(200);
  }
  return null;
}

/**
 * Extract text content from an element, trimmed.
 */
function getText(el: Element | null): string {
  return el?.textContent?.trim() || '';
}

/**
 * Extract the job URL from a card.
 */
function getJobUrl(card: Element): string {
  const titleLink = queryFirst(card, SELECTORS.jobTitle) as HTMLAnchorElement | null;
  if (titleLink?.href) {
    try {
      const url = new URL(titleLink.href, window.location.origin);
      return url.toString();
    } catch {
      return titleLink.href;
    }
  }

  const jk = card.getAttribute('data-jk') || card.closest('[data-jk]')?.getAttribute('data-jk');
  if (jk) {
    return `https://www.indeed.com/viewjob?jk=${jk}`;
  }

  const anyLink = card.querySelector('a[href*="/viewjob"], a[href*="/rc/clk"]') as HTMLAnchorElement | null;
  if (anyLink?.href) {
    return anyLink.href;
  }

  return '';
}

/**
 * Debug: log what selectors match on the current page.
 */
function debugSelectors(): void {
  console.log('[AutoApply:IndeedDiscovery] === SELECTOR DEBUG ===');

  for (const [name, selectorList] of Object.entries(SELECTORS)) {
    for (const selector of selectorList) {
      try {
        const count = document.querySelectorAll(selector).length;
        if (count > 0) {
          console.log(`[AutoApply:IndeedDiscovery]   ✓ ${name}: "${selector}" → ${count} matches`);
        }
      } catch {
        // skip
      }
    }
  }

  const viewjobLinks = document.querySelectorAll('a[href*="/viewjob"]');
  console.log(`[AutoApply:IndeedDiscovery]   Generic viewjob links: ${viewjobLinks.length}`);

  const dataJkElements = document.querySelectorAll('[data-jk]');
  console.log(`[AutoApply:IndeedDiscovery]   [data-jk] elements: ${dataJkElements.length}`);

  console.log(`[AutoApply:IndeedDiscovery]   body classes: ${document.body?.className?.substring(0, 200)}`);
  console.log('[AutoApply:IndeedDiscovery] === END DEBUG ===');
}

// ===== Main Discovery Function =====

async function discoverJobs(payload: { maxJobs: number; query: string }): Promise<{
  jobs: DiscoveredJob[];
  status: 'complete' | 'partial' | 'error';
  error?: string;
}> {
  const maxJobs = Math.min(payload.maxJobs || 25, 25);
  const query = payload.query;
  console.log(`[AutoApply:IndeedDiscovery] discoverJobs() query="${query}" maxJobs=${maxJobs}`);

  // Check for CAPTCHA
  const captcha = queryFirst(document, SELECTORS.captcha);
  if (captcha) {
    console.warn('[AutoApply:IndeedDiscovery] CAPTCHA detected');
    return {
      jobs: [],
      status: 'error',
      error: 'Indeed is showing a CAPTCHA. Please solve it manually and try again.',
    };
  }

  // Run selector debug
  debugSelectors();

  // Wait for results container to load
  console.log('[AutoApply:IndeedDiscovery] Waiting for results container...');
  let resultsContainer = await waitForElement(SELECTORS.resultsContainer, 15000);

  // Fallback: try any element with job links
  if (!resultsContainer) {
    console.log('[AutoApply:IndeedDiscovery] No results container, trying job links fallback...');
    resultsContainer = await waitForElement(['a[href*="/viewjob"]', '[data-jk]'], 10000);
    if (resultsContainer) {
      resultsContainer = resultsContainer.closest('ul') || resultsContainer.closest('ol') || resultsContainer.parentElement || resultsContainer;
      console.log(`[AutoApply:IndeedDiscovery] Fallback container: ${resultsContainer.tagName}.${resultsContainer.className?.substring(0, 50)}`);
    }
  }

  if (!resultsContainer) {
    console.warn('[AutoApply:IndeedDiscovery] No results container found after 25s');
    debugSelectors();
    return {
      jobs: [],
      status: 'error',
      error: 'Could not find job listings on this page. The page may not have loaded correctly.',
    };
  }

  console.log(`[AutoApply:IndeedDiscovery] Results container found: ${resultsContainer.tagName}.${resultsContainer.className?.substring(0, 80)}`);

  // Brief wait for cards to render
  await sleep(500);

  // Get all job cards
  let jobCards = queryAllFirst(document, SELECTORS.jobCard);

  // Fallback: find elements with job data
  if (jobCards.length === 0) {
    console.log('[AutoApply:IndeedDiscovery] No cards from selectors, trying generic fallback...');
    const allElements = document.querySelectorAll('[data-jk]');
    if (allElements.length > 0) {
      jobCards = Array.from(allElements);
    } else {
      const allLis = document.querySelectorAll('li');
      const jobLis: Element[] = [];
      allLis.forEach((li) => {
        if (li.querySelector('a[href*="/viewjob"]') || li.querySelector('a[href*="/rc/clk"]')) {
          jobLis.push(li);
        }
      });
      jobCards = jobLis;
    }
    console.log(`[AutoApply:IndeedDiscovery] Fallback found ${jobCards.length} cards`);
  }

  console.log(`[AutoApply:IndeedDiscovery] Found ${jobCards.length} job cards`);

  if (jobCards.length === 0) {
    debugSelectors();
    return {
      jobs: [],
      status: 'complete',
      error: 'No job cards found on the search results page.',
    };
  }

  const discoveredJobs: DiscoveredJob[] = [];
  const cardsToProcess = Math.min(jobCards.length, maxJobs);

  for (let i = 0; i < cardsToProcess; i++) {
    const card = jobCards[i];

    try {
      // Scroll card into view
      card.scrollIntoView({ behavior: 'instant', block: 'center' });

      // Extract basic info from the card
      const titleEl = queryFirst(card, SELECTORS.jobTitle);
      const title = getText(titleEl) || titleEl?.getAttribute('title') || '';
      const company = getText(queryFirst(card, SELECTORS.company));
      const location = getText(queryFirst(card, SELECTORS.location));
      const postedDate = getText(queryFirst(card, SELECTORS.postedDate));
      const salary = getText(queryFirst(card, SELECTORS.salary));
      const url = getJobUrl(card);

      if (!title || !url) {
        console.log(`[AutoApply:IndeedDiscovery] Skipping card ${i + 1}: missing title="${title}" url="${url}"`);
        continue;
      }

      // Click the card to load description in right panel
      let description = '';

      try {
        const clickTarget = (queryFirst(card, SELECTORS.jobTitle) || card.querySelector('a') || card) as HTMLElement;
        clickTarget.click();

        // Wait for description panel to appear (up to 5s)
        const descEl = await waitForElement(SELECTORS.description, 5000);
        if (descEl) {
          description = descEl.textContent?.trim() || '';
          if (description.length > 5000) {
            description = description.substring(0, 5000) + '...';
          }
        }

        // If first attempt didn't get description, wait a bit more and retry
        if (!description || description.length < 50) {
          await sleep(2000);
          const retryEl = queryFirst(document, SELECTORS.description);
          if (retryEl) {
            const retryText = retryEl.textContent?.trim() || '';
            if (retryText.length > description.length) {
              description = retryText.length > 5000 ? retryText.substring(0, 5000) + '...' : retryText;
            }
          }
        }
      } catch (clickErr) {
        console.warn(`[AutoApply:IndeedDiscovery] Failed to click/read job card ${i + 1}:`, clickErr);
      }

      console.log(`[AutoApply:IndeedDiscovery] Card ${i + 1} description length: ${description.length} chars`);

      const job: DiscoveredJob = {
        title,
        company,
        location,
        description,
        url,
        source: 'indeed',
        matchScore: 0,
        postedDate,
        salary,
        discoveredAt: Date.now(),
        status: 'discovered',
      };

      discoveredJobs.push(job);
      console.log(`[AutoApply:IndeedDiscovery] [${discoveredJobs.length}/${cardsToProcess}] "${title}" at "${company}"`);
    } catch (cardErr) {
      console.error(`[AutoApply:IndeedDiscovery] Error processing card ${i + 1}:`, cardErr);
    }
  }

  const status = discoveredJobs.length > 0 ? 'complete' : 'partial';
  console.log(`[AutoApply:IndeedDiscovery] Discovery finished: ${discoveredJobs.length} jobs extracted, status=${status}`);

  return {
    jobs: discoveredJobs,
    status,
  };
}
