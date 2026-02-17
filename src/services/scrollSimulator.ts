/**
 * Scroll Simulator
 *
 * Provides natural-looking scrolling behavior with variable speed,
 * momentum, occasional re-reading, and reading pauses.
 */

import { humanDelay, humanSleep, gaussianRandom, shouldOccur } from './humanBehavior';

/**
 * Easing function for momentum-style scrolling.
 * Fast at start, decelerates toward the end.
 */
function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Scroll smoothly by a given amount with momentum easing.
 *
 * @param amount - Total pixels to scroll (positive = down, negative = up)
 * @param duration - Total scroll animation time in ms
 */
export async function smoothScroll(amount: number, duration: number = 800): Promise<void> {
  const startY = window.scrollY;
  const startTime = performance.now();

  return new Promise((resolve) => {
    function step(currentTime: number) {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const easedProgress = easeOutCubic(progress);

      // Add slight jitter to scroll position (human hand isn't perfectly smooth)
      const jitter = progress < 1 ? gaussianRandom(0, 1) : 0;

      window.scrollTo(0, startY + amount * easedProgress + jitter);

      if (progress < 1) {
        requestAnimationFrame(step);
      } else {
        resolve();
      }
    }

    requestAnimationFrame(step);
  });
}

/**
 * Scroll down naturally through content, simulating reading behavior.
 * Scrolls in variable increments with pauses between scrolls.
 *
 * @param totalDistance - Total distance to scroll in pixels
 * @param readingPauseRange - Min/max ms to pause between scrolls (simulates reading)
 */
export async function readingScroll(
  totalDistance: number,
  readingPauseRange: { min: number; max: number } = { min: 1500, max: 6000 }
): Promise<void> {
  let scrolled = 0;
  const viewportHeight = window.innerHeight;

  while (scrolled < totalDistance) {
    // Variable scroll amount: sometimes a little, sometimes a lot
    const scrollAmount = humanDelay(
      Math.min(viewportHeight * 0.3, 150),
      Math.min(viewportHeight * 0.8, 500)
    );

    const actualScroll = Math.min(scrollAmount, totalDistance - scrolled);

    // Variable scroll speed
    const scrollDuration = humanDelay(400, 1200);
    await smoothScroll(actualScroll, scrollDuration);

    scrolled += actualScroll;

    // Pause to "read" the content
    await humanSleep(readingPauseRange.min, readingPauseRange.max);

    // 8% chance to scroll up slightly (re-reading something)
    if (shouldOccur(0.08) && scrolled > 100) {
      const scrollBackAmount = humanDelay(30, 120);
      await smoothScroll(-scrollBackAmount, humanDelay(300, 600));
      await humanSleep(1000, 3000); // Pause while re-reading
      await smoothScroll(scrollBackAmount, humanDelay(300, 600));
      await humanSleep(500, 1500);
    }

    // 5% chance to pause longer (distracted or thinking)
    if (shouldOccur(0.05)) {
      await humanSleep(3000, 8000);
    }
  }
}

/**
 * Scroll a specific element into view naturally.
 *
 * @param element - Element to scroll to
 * @param offset - Extra offset from the top in pixels
 */
export async function scrollToElement(element: Element, offset: number = 100): Promise<void> {
  const rect = element.getBoundingClientRect();
  const currentY = window.scrollY;
  const targetY = currentY + rect.top - offset;
  const distance = targetY - currentY;

  if (Math.abs(distance) < 50) {
    // Already close enough, just a tiny adjust
    await smoothScroll(distance, humanDelay(200, 400));
    return;
  }

  // Scroll in a natural way
  const duration = humanDelay(500, 1200);
  await smoothScroll(distance, duration);

  // Pause to visually locate the element
  await humanSleep(300, 800);
}

/**
 * Scroll through a job listing page, pausing on each job card.
 * Simulates a user scanning through search results.
 *
 * @param jobCards - Array of job card elements on the page
 * @param viewCallback - Called for each job card that comes into view
 * @param maxCards - Maximum cards to scroll through
 */
export async function scrollThroughListings(
  jobCards: Element[],
  viewCallback?: (card: Element, index: number) => void,
  maxCards: number = 15
): Promise<void> {
  const cardsToView = Math.min(jobCards.length, maxCards);

  for (let i = 0; i < cardsToView; i++) {
    const card = jobCards[i];

    // Scroll the card into view
    await scrollToElement(card, 120);

    // Time spent "looking" at the card varies
    const isInteresting = shouldOccur(0.4); // 40% of cards catch our eye
    if (isInteresting) {
      // Longer look at interesting cards
      await humanSleep(2000, 5000);
    } else {
      // Quick glance at uninteresting ones
      await humanSleep(800, 2000);
    }

    // Notify callback
    if (viewCallback) {
      viewCallback(card, i);
    }

    // Occasional short pause between cards
    if (shouldOccur(0.15)) {
      await humanSleep(1000, 3000);
    }
  }
}

/**
 * Scroll through a full job description before applying.
 * Simulates actually reading the job posting.
 */
export async function readJobDescription(descriptionElement: Element): Promise<void> {
  const rect = descriptionElement.getBoundingClientRect();
  const contentHeight = rect.height;

  if (contentHeight < window.innerHeight) {
    // Short description - just read it
    await scrollToElement(descriptionElement, 80);
    const readTime = Math.max(5000, contentHeight * 15); // ~15ms per pixel
    await humanSleep(readTime * 0.7, readTime * 1.3);
    return;
  }

  // Long description - scroll through it
  await scrollToElement(descriptionElement, 80);
  await readingScroll(contentHeight, { min: 2000, max: 5000 });
}
