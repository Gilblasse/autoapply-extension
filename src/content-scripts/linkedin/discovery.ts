/**
 * LinkedIn Job Discovery Content Script
 *
 * Injected into LinkedIn pages to:
 * - Scrape job listings from search results
 * - Extract job details (title, company, location, description, URL)
 * - Click into each job card to load the description panel
 *
 * Discovery is fast scraping — no human-like delays needed.
 * Human behavior simulation is only used during the apply flow.
 *
 * Communication: Service worker sends DISCOVER_LINKEDIN_JOBS message,
 * this script scrapes and returns DiscoveredJob[] via sendResponse.
 */

import type { DiscoveredJob } from '@/types';

console.log('[AutoApply:LinkedInDiscovery] Content script loaded on', window.location.href);

/** Simple fixed-interval sleep for DOM rendering waits. */
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Listen for messages from the background service worker
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === 'DISCOVER_LINKEDIN_JOBS') {
    console.log('[AutoApply:LinkedInDiscovery] Received DISCOVER_LINKEDIN_JOBS message', message.payload);
    discoverJobs(message.payload as { maxJobs: number; query: string })
      .then((result) => {
        console.log(`[AutoApply:LinkedInDiscovery] Discovery complete: ${result.jobs.length} jobs, status=${result.status}`);
        sendResponse(result);
      })
      .catch((err) => {
        console.error('[AutoApply:LinkedInDiscovery] Discovery failed:', err);
        sendResponse({ jobs: [], status: 'error', error: err.message });
      });
    return true; // Keep message channel open for async response
  }
});

// ===== Selector Constants =====
// LinkedIn changes their DOM frequently. We use multiple fallback selectors
// and also generic strategies (data attributes, ARIA roles, structural queries).

const SELECTORS = {
  // Job list container — the scrollable list of job cards on the left side
  listContainer: [
    '.scaffold-layout__list-container',
    '.scaffold-layout__list',
    '.jobs-search-results-list',
    '.jobs-search-results__list',
    '[data-results-list]',
    '.scaffold-layout__list ul',
    '.jobs-search__results-list',
    'ul.scaffold-layout__list-container',
  ],
  // Individual job cards
  jobCard: [
    '.job-card-container',
    '.jobs-search-results__list-item',
    '.job-card-list',
    'li.ember-view.occludable-update',
    '.scaffold-layout__list-container > li',
    '.scaffold-layout__list ul > li',
    '[data-occludable-job-id]',
    'li[data-occludable-entity-urn]',
    'li:has(a[href*="/jobs/view/"])',
  ],
  // Job title link inside a card
  // Prefer <strong> or specific title elements to avoid grabbing badge text
  jobTitle: [
    '.job-card-list__title',
    '.job-card-container__link strong',
    'a.job-card-container__link',
    'a.job-card-list__title--link',
    '.artdeco-entity-lockup__title a',
    // Try <strong> inside the job link — usually just the title text
    'a[href*="/jobs/view/"] strong',
    'a[href*="/jobs/view/"] span[aria-hidden="true"]',
    'a[href*="/jobs/view/"]',
  ],
  // Company name
  company: [
    '.job-card-container__primary-description',
    '.artdeco-entity-lockup__subtitle',
    '.job-card-container__company-name',
    '.artdeco-entity-lockup__subtitle span',
    '[data-testid="company-name"]',
  ],
  // Location
  location: [
    '.job-card-container__metadata-item',
    '.artdeco-entity-lockup__caption',
    '.job-card-container__metadata-wrapper li',
    '.artdeco-entity-lockup__caption span',
  ],
  // Posted date
  postedDate: [
    '.job-card-container__footer-item',
    '.job-card-container__listed-time',
    'time',
    '.job-card-list__footer-wrapper time',
  ],
  // Job description panel (right side)
  description: [
    '.jobs-description-content__text',
    '.jobs-description__content',
    '.jobs-box__html-content',
    '#job-details',
    '.jobs-unified-description__content',
    '.jobs-search__job-details--wrapper [class*="description"]',
    '.job-details-module [class*="description"]',
  ],
  // Salary info
  salary: [
    '.job-details-jobs-unified-top-card__job-insight--highlight',
    '.salary-main-rail__data-body',
    '.compensation__salary',
    '[class*="salary"]',
  ],
  // Login / auth wall detection
  authWall: [
    '.join-form',
    '.login-form',
    '[data-tracking-control-name="guest_homepage-basic_sign-in-modal"]',
    '.authwall-join-form',
    'form[action*="login"]',
    'form[action*="signup"]',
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
 * Clean a job title that may have duplicated text.
 * LinkedIn often renders "Frontend DeveloperFrontend Developer" due to
 * aria-hidden and screen-reader spans both being captured by textContent.
 */
function cleanTitle(raw: string): string {
  // Collapse whitespace
  let title = raw.replace(/\s+/g, ' ').trim();

  // Remove "with verification" badge text
  title = title.replace(/\s*with verification\s*/gi, '').trim();

  // Check for exact duplication (e.g., "Frontend DeveloperFrontend Developer")
  const half = Math.floor(title.length / 2);
  if (title.length > 6 && title.substring(0, half) === title.substring(half)) {
    title = title.substring(0, half);
  }

  return title.trim();
}

/**
 * Extract the URL from a job card's title link.
 */
function getJobUrl(card: Element): string {
  const link = card.querySelector('a[href*="/jobs/view/"]') as HTMLAnchorElement | null;
  if (link?.href) {
    try {
      const url = new URL(link.href, window.location.origin);
      url.search = '';
      return url.toString();
    } catch {
      return link.href;
    }
  }

  const titleLink = queryFirst(card, SELECTORS.jobTitle) as HTMLAnchorElement | null;
  if (titleLink?.href) {
    try {
      const url = new URL(titleLink.href, window.location.origin);
      url.search = '';
      return url.toString();
    } catch {
      return titleLink.href;
    }
  }

  const anyLink = card.querySelector('a[href*="/jobs/"]') as HTMLAnchorElement | null;
  if (anyLink?.href) {
    try {
      const url = new URL(anyLink.href, window.location.origin);
      url.search = '';
      return url.toString();
    } catch {
      return anyLink.href;
    }
  }

  return '';
}

/**
 * Debug: log what selectors match on the current page.
 */
function debugSelectors(): void {
  console.log('[AutoApply:LinkedInDiscovery] === SELECTOR DEBUG ===');

  for (const [name, selectorList] of Object.entries(SELECTORS)) {
    for (const selector of selectorList) {
      try {
        const count = document.querySelectorAll(selector).length;
        if (count > 0) {
          console.log(`[AutoApply:LinkedInDiscovery]   ✓ ${name}: "${selector}" → ${count} matches`);
        }
      } catch {
        // skip invalid selectors
      }
    }
  }

  const jobLinks = document.querySelectorAll('a[href*="/jobs/view/"]');
  console.log(`[AutoApply:LinkedInDiscovery]   Generic job links (a[href*="/jobs/view/"]): ${jobLinks.length}`);

  const scaffold = document.querySelector('.scaffold-layout');
  console.log(`[AutoApply:LinkedInDiscovery]   .scaffold-layout: ${scaffold ? 'FOUND' : 'NOT FOUND'}`);

  const listItems = document.querySelectorAll('.scaffold-layout li');
  console.log(`[AutoApply:LinkedInDiscovery]   .scaffold-layout li: ${listItems.length}`);

  console.log(`[AutoApply:LinkedInDiscovery]   body classes: ${document.body?.className?.substring(0, 200)}`);
  console.log('[AutoApply:LinkedInDiscovery] === END DEBUG ===');
}

// ===== Main Discovery Function =====

async function discoverJobs(payload: { maxJobs: number; query: string }): Promise<{
  jobs: DiscoveredJob[];
  status: 'complete' | 'partial' | 'error';
  error?: string;
}> {
  const maxJobs = Math.min(payload.maxJobs || 25, 25);
  const query = payload.query;
  console.log(`[AutoApply:LinkedInDiscovery] discoverJobs() query="${query}" maxJobs=${maxJobs}`);

  // Check for auth wall (not logged in)
  const authWall = queryFirst(document, SELECTORS.authWall);
  if (authWall) {
    console.warn('[AutoApply:LinkedInDiscovery] Auth wall detected — user not logged in');
    return {
      jobs: [],
      status: 'error',
      error: 'LinkedIn requires login. Please sign in to LinkedIn and try again.',
    };
  }

  // Run selector debug to help diagnose issues
  debugSelectors();

  // Wait for job list to load
  console.log('[AutoApply:LinkedInDiscovery] Waiting for job list container...');
  let listContainer = await waitForElement(SELECTORS.listContainer, 15000);

  // Fallback: wait for any job link
  if (!listContainer) {
    console.log('[AutoApply:LinkedInDiscovery] No list container found, trying job links fallback...');
    listContainer = await waitForElement(['a[href*="/jobs/view/"]'], 10000);
    if (listContainer) {
      listContainer = listContainer.closest('ul') || listContainer.closest('ol') || listContainer.parentElement || listContainer;
      console.log(`[AutoApply:LinkedInDiscovery] Found job links fallback container: ${listContainer.tagName}.${listContainer.className?.substring(0, 50)}`);
    }
  }

  if (!listContainer) {
    console.warn('[AutoApply:LinkedInDiscovery] No job list container found after 25s');
    debugSelectors();
    return {
      jobs: [],
      status: 'error',
      error: 'Could not find job listings on this page. The page may not have loaded correctly.',
    };
  }

  console.log(`[AutoApply:LinkedInDiscovery] Job list container found: ${listContainer.tagName}.${listContainer.className?.substring(0, 80)}`);

  // Brief wait for cards to render
  await sleep(500);

  // Get all job cards
  let jobCards = queryAllFirst(document, SELECTORS.jobCard);

  // Fallback: find <li> elements that contain job links
  if (jobCards.length === 0) {
    console.log('[AutoApply:LinkedInDiscovery] No job cards from class selectors, trying generic li with job links...');
    const allLis = document.querySelectorAll('li');
    const jobLis: Element[] = [];
    allLis.forEach((li) => {
      if (li.querySelector('a[href*="/jobs/view/"]')) {
        jobLis.push(li);
      }
    });
    jobCards = jobLis;
    console.log(`[AutoApply:LinkedInDiscovery] Generic fallback found ${jobCards.length} li elements with job links`);
  }

  console.log(`[AutoApply:LinkedInDiscovery] Found ${jobCards.length} job cards total`);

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
      // Scroll card into view so LinkedIn loads it (cards can be occluded/lazy-loaded)
      card.scrollIntoView({ behavior: 'instant', block: 'center' });

      // Extract basic info from the card
      const titleEl = queryFirst(card, SELECTORS.jobTitle);
      const title = cleanTitle(getText(titleEl) || titleEl?.getAttribute('title') || '');
      const company = getText(queryFirst(card, SELECTORS.company));
      const location = getText(queryFirst(card, SELECTORS.location));
      const postedDate = getText(queryFirst(card, SELECTORS.postedDate));
      const url = getJobUrl(card);

      if (!title || !url) {
        console.log(`[AutoApply:LinkedInDiscovery] Skipping card ${i + 1}: missing title="${title}" url="${url}"`);
        continue;
      }

      // Click the card to load the job description in the right panel
      let description = '';
      let salary = '';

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

        // Extract salary if visible
        const salaryEl = queryFirst(document, SELECTORS.salary);
        if (salaryEl) {
          salary = getText(salaryEl);
        }
      } catch (clickErr) {
        console.warn(`[AutoApply:LinkedInDiscovery] Failed to click/read job card ${i + 1}:`, clickErr);
      }

      console.log(`[AutoApply:LinkedInDiscovery] Card ${i + 1} description length: ${description.length} chars`);

      const job: DiscoveredJob = {
        title,
        company,
        location,
        description,
        url,
        source: 'linkedin',
        matchScore: 0,
        postedDate,
        salary,
        discoveredAt: Date.now(),
        status: 'discovered',
      };

      discoveredJobs.push(job);
      console.log(`[AutoApply:LinkedInDiscovery] [${discoveredJobs.length}/${cardsToProcess}] "${title}" at "${company}"`);
    } catch (cardErr) {
      console.error(`[AutoApply:LinkedInDiscovery] Error processing card ${i + 1}:`, cardErr);
    }
  }

  const status = discoveredJobs.length > 0 ? 'complete' : 'partial';
  console.log(`[AutoApply:LinkedInDiscovery] Discovery finished: ${discoveredJobs.length} jobs extracted, status=${status}`);

  return {
    jobs: discoveredJobs,
    status,
  };
}
