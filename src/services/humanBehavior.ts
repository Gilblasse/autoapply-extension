/**
 * Human Behavior Core Utilities
 *
 * Provides timing, randomization, and distribution functions that make
 * automated actions appear natural and human-like.
 */

/**
 * Generate a random number from a Gaussian (normal) distribution.
 * Uses the Box-Muller transform.
 *
 * @param mean - Center of the distribution
 * @param stdDev - Standard deviation (spread)
 * @returns A random number following the Gaussian distribution
 */
export function gaussianRandom(mean: number, stdDev: number): number {
  let u1 = 0;
  let u2 = 0;
  // Avoid log(0)
  while (u1 === 0) u1 = Math.random();
  while (u2 === 0) u2 = Math.random();

  const normal = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  return mean + stdDev * normal;
}

/**
 * Generate a random delay within a range using Gaussian distribution.
 * The delay clusters around the center of the range.
 *
 * @param min - Minimum delay in ms
 * @param max - Maximum delay in ms
 * @returns Delay in ms, clamped to [min, max]
 */
export function humanDelay(min: number, max: number): number {
  const mean = (min + max) / 2;
  const stdDev = (max - min) / 4; // ~95% within range
  const delay = gaussianRandom(mean, stdDev);
  return Math.round(Math.max(min, Math.min(max, delay)));
}

/**
 * Sleep for a specified duration.
 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Sleep for a human-like random duration within a range.
 */
export async function humanSleep(min: number, max: number): Promise<void> {
  const delay = humanDelay(min, max);
  await sleep(delay);
}

/**
 * Generate a random offset from center for click positions.
 * Humans don't click the exact center of elements.
 */
export function clickOffset(elementWidth: number, elementHeight: number): { x: number; y: number } {
  // Standard deviation is ~1/6 of the element dimension
  const xOffset = gaussianRandom(0, elementWidth / 6);
  const yOffset = gaussianRandom(0, elementHeight / 6);

  // Clamp to within the element boundaries (with padding)
  const padding = 4;
  return {
    x: Math.round(Math.max(-elementWidth / 2 + padding, Math.min(elementWidth / 2 - padding, xOffset))),
    y: Math.round(Math.max(-elementHeight / 2 + padding, Math.min(elementHeight / 2 - padding, yOffset))),
  };
}

/**
 * Determine if a random event should occur based on probability.
 * @param probability - 0 to 1 chance of returning true
 */
export function shouldOccur(probability: number): boolean {
  return Math.random() < probability;
}

/**
 * Get typing speed for a single character in ms.
 * Varies between fast bursts and slower deliberate typing.
 */
export function typingDelay(baseSpeed: number = 120): number {
  // Simulate natural typing rhythm:
  // - Sometimes fast bursts (70-100ms)
  // - Normal speed (100-200ms)
  // - Occasional pauses (200-500ms)

  if (shouldOccur(0.1)) {
    // 10% chance of a longer pause (thinking)
    return humanDelay(300, 800);
  }

  if (shouldOccur(0.2)) {
    // 20% chance of fast burst
    return humanDelay(60, 90);
  }

  // Normal typing speed
  return humanDelay(baseSpeed - 30, baseSpeed + 60);
}

/**
 * Get the delay multiplier based on session fatigue.
 * As the session progresses, actions should slow down (humans get tired).
 *
 * @param actionCount - Number of actions taken so far in the session
 * @returns Multiplier >= 1.0 (increases over time)
 */
export function fatigueMultiplier(actionCount: number): number {
  // Starts at 1.0, gradually increases
  // After 50 actions: ~1.15x slower
  // After 100 actions: ~1.3x slower
  // After 200 actions: ~1.5x slower
  return 1.0 + Math.log10(1 + actionCount / 50) * 0.3;
}

/**
 * Timing presets based on user's speed preference.
 */
export interface TimingProfile {
  actionDelay: { min: number; max: number };
  thinkingPause: { min: number; max: number };
  pageLoadWait: { min: number; max: number };
  shortBreak: { min: number; max: number };
  longBreak: { min: number; max: number };
  typingBaseSpeed: number;
  scrollPause: { min: number; max: number };
  actionsPerBreak: number;
}

export function getTimingProfile(preset: 'cautious' | 'normal' | 'aggressive'): TimingProfile {
  switch (preset) {
    case 'cautious':
      return {
        actionDelay: { min: 1500, max: 4000 },
        thinkingPause: { min: 3000, max: 10000 },
        pageLoadWait: { min: 2000, max: 5000 },
        shortBreak: { min: 20000, max: 60000 },
        longBreak: { min: 120000, max: 300000 },
        typingBaseSpeed: 150,
        scrollPause: { min: 2000, max: 8000 },
        actionsPerBreak: 8,
      };
    case 'normal':
      return {
        actionDelay: { min: 800, max: 3000 },
        thinkingPause: { min: 2000, max: 8000 },
        pageLoadWait: { min: 1000, max: 3000 },
        shortBreak: { min: 15000, max: 45000 },
        longBreak: { min: 60000, max: 180000 },
        typingBaseSpeed: 120,
        scrollPause: { min: 1500, max: 6000 },
        actionsPerBreak: 15,
      };
    case 'aggressive':
      return {
        actionDelay: { min: 400, max: 1500 },
        thinkingPause: { min: 1000, max: 4000 },
        pageLoadWait: { min: 500, max: 2000 },
        shortBreak: { min: 8000, max: 25000 },
        longBreak: { min: 30000, max: 90000 },
        typingBaseSpeed: 90,
        scrollPause: { min: 800, max: 3000 },
        actionsPerBreak: 25,
      };
  }
}
