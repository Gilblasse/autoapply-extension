/**
 * Action Scheduler
 *
 * Central orchestrator that wraps ALL content script interactions.
 * Ensures consistent human-like behavior by:
 * - Queueing actions with proper delays
 * - Tracking session statistics
 * - Enforcing break schedules
 * - Checking rate limits before each action
 * - Applying fatigue-based slowdown
 */

import {
  humanSleep,
  humanDelay,
  shouldOccur,
  fatigueMultiplier,
  getTimingProfile,
  type TimingProfile,
} from './humanBehavior';
import { simulateClick, simulateHover } from './mouseSimulator';
import { smoothScroll, scrollToElement, readingScroll } from './scrollSimulator';
import { typeText, selectOption } from './typingSimulator';
import { rateLimiter } from './rateLimiter';
import type { ScheduledAction, SessionStats, BehaviorSettings, JobSource } from '@/types';

export class ActionScheduler {
  private timing: TimingProfile;
  private session: SessionStats;
  private mousePosition = { x: 0, y: 0 };
  private isPaused = false;
  private isSessionActive = false;
  private platform: JobSource;
  private onDetectionWarning?: () => void;

  constructor(
    settings: BehaviorSettings,
    platform: JobSource,
    onDetectionWarning?: () => void
  ) {
    this.timing = getTimingProfile(settings.speedPreset);
    this.platform = platform;
    this.onDetectionWarning = onDetectionWarning;
    this.session = {
      startTime: Date.now(),
      actionCount: 0,
      jobsViewed: 0,
      applicationsStarted: 0,
      lastActionTime: Date.now(),
      breaksTaken: 0,
      platform,
    };
  }

  /**
   * Start a new session.
   */
  startSession(): void {
    this.isSessionActive = true;
    this.session = {
      startTime: Date.now(),
      actionCount: 0,
      jobsViewed: 0,
      applicationsStarted: 0,
      lastActionTime: Date.now(),
      breaksTaken: 0,
      platform: this.platform,
    };
  }

  /**
   * Pause the scheduler (no actions will be executed).
   */
  pause(): void {
    this.isPaused = true;
  }

  /**
   * Resume the scheduler.
   */
  resume(): void {
    this.isPaused = false;
  }

  /**
   * Stop the session entirely.
   */
  stop(): void {
    this.isSessionActive = false;
    this.isPaused = true;
  }

  /**
   * Get current session statistics.
   */
  getSessionStats(): SessionStats {
    return { ...this.session };
  }

  /**
   * Execute a single action with human-like timing.
   * This is the main entry point — all DOM interactions should go through here.
   */
  async execute(action: ScheduledAction): Promise<void> {
    // Wait if paused
    while (this.isPaused) {
      await humanSleep(1000, 2000);
      if (!this.isSessionActive) return;
    }

    // Check session time limit
    const sessionMinutes = (Date.now() - this.session.startTime) / 60000;
    if (sessionMinutes > this.timing.actionsPerBreak * 4) {
      // Mandatory session break
      console.log('[AutoApply] Session time limit reached. Taking a long break...');
      await this.takeLongBreak();
    }

    // Check rate limits
    const canProceed = await rateLimiter.checkAndIncrement(this.platform, action.type);
    if (!canProceed) {
      console.log('[AutoApply] Rate limit reached. Pausing...');
      this.pause();
      this.onDetectionWarning?.();
      return;
    }

    // Check if we need a break
    if (this.shouldTakeBreak()) {
      await this.takeShortBreak();
    }

    // Apply fatigue-based delay
    const fatigue = fatigueMultiplier(this.session.actionCount);

    // Pre-action delay (natural pause between actions)
    const preDelay = humanDelay(
      this.timing.actionDelay.min * fatigue,
      this.timing.actionDelay.max * fatigue
    );
    await humanSleep(preDelay * 0.8, preDelay * 1.2);

    // Execute the action
    try {
      await this.executeAction(action);
    } catch (error) {
      console.error('[AutoApply] Action failed:', error);
      // Check if it's a detection-related error
      if (this.isDetectionError(error)) {
        this.onDetectionWarning?.();
        this.pause();
        return;
      }
      throw error;
    }

    // Update session stats
    this.session.actionCount++;
    this.session.lastActionTime = Date.now();

    // Random chance for a spontaneous pause (5%)
    if (shouldOccur(0.05)) {
      const spontaneousPause = humanDelay(2000, 8000);
      await humanSleep(spontaneousPause * 0.8, spontaneousPause * 1.2);
    }
  }

  /**
   * Execute the specific action type.
   */
  private async executeAction(action: ScheduledAction): Promise<void> {
    switch (action.type) {
      case 'click':
        if (action.target) {
          this.mousePosition = await simulateClick(action.target, this.mousePosition);
        }
        break;

      case 'hover':
        if (action.target) {
          this.mousePosition = await simulateHover(action.target, this.mousePosition);
        }
        break;

      case 'type':
        if (action.target && action.value !== undefined) {
          await typeText(action.target, action.value, {
            baseSpeed: this.timing.typingBaseSpeed,
          });
        }
        break;

      case 'select':
        if (action.target instanceof HTMLSelectElement && action.options?.selectValue) {
          await selectOption(action.target, action.options.selectValue);
        }
        break;

      case 'scroll':
        if (action.target) {
          await scrollToElement(action.target);
        } else if (action.options?.scrollAmount) {
          const direction = action.options.scrollDirection === 'up' ? -1 : 1;
          await smoothScroll(action.options.scrollAmount * direction);
        } else {
          await readingScroll(500);
        }
        break;

      case 'navigate':
        if (action.value) {
          // Pre-navigation pause (thinking about where to go)
          await humanSleep(
            this.timing.thinkingPause.min,
            this.timing.thinkingPause.max
          );
          window.location.href = action.value;
          // Wait for page load
          await humanSleep(
            this.timing.pageLoadWait.min,
            this.timing.pageLoadWait.max
          );
        }
        break;

      case 'wait':
        const waitTime = action.value ? parseInt(action.value) : 1000;
        await humanSleep(waitTime * 0.8, waitTime * 1.2);
        break;

      case 'upload':
        // File uploads are handled natively; just add timing
        await humanSleep(500, 1500);
        break;
    }
  }

  /**
   * Check if it's time for a break.
   */
  private shouldTakeBreak(): boolean {
    return this.session.actionCount > 0 &&
      this.session.actionCount % this.timing.actionsPerBreak === 0;
  }

  /**
   * Take a short break (simulates checking phone, thinking, etc.).
   */
  private async takeShortBreak(): Promise<void> {
    console.log(`[AutoApply] Taking short break after ${this.session.actionCount} actions...`);
    this.session.breaksTaken++;
    await humanSleep(this.timing.shortBreak.min, this.timing.shortBreak.max);
  }

  /**
   * Take a longer break (end of session or extended use).
   */
  private async takeLongBreak(): Promise<void> {
    console.log('[AutoApply] Taking long break...');
    this.session.breaksTaken++;
    await humanSleep(this.timing.longBreak.min, this.timing.longBreak.max);
  }

  /**
   * Check if an error indicates bot detection.
   */
  private isDetectionError(error: unknown): boolean {
    if (error instanceof Error) {
      const message = error.message.toLowerCase();
      return (
        message.includes('captcha') ||
        message.includes('rate limit') ||
        message.includes('too many requests') ||
        message.includes('unusual activity') ||
        message.includes('verify') ||
        message.includes('blocked')
      );
    }
    return false;
  }

  /**
   * Record a job view in session stats.
   */
  recordJobView(): void {
    this.session.jobsViewed++;
  }

  /**
   * Record an application start in session stats.
   */
  recordApplicationStart(): void {
    this.session.applicationsStarted++;
  }
}

/**
 * Create an ActionScheduler with settings loaded from Chrome storage.
 */
export async function createScheduler(
  platform: JobSource,
  onDetectionWarning?: () => void
): Promise<ActionScheduler> {
  // Load behavior settings from storage
  const settings = await new Promise<BehaviorSettings>((resolve) => {
    chrome.storage.local.get(null, (result: { [key: string]: unknown }) => {
      // Try to get settings from the profile in IndexedDB
      // Fallback to defaults if not found
      const stored = (result.behaviorSettings ?? {}) as Partial<BehaviorSettings>;
      resolve({
        speedPreset: 'normal',
        linkedinDailyViewLimit: 50,
        linkedinDailyApplyLimit: 10,
        indeedDailyViewLimit: 80,
        indeedDailyApplyLimit: 15,
        breakFrequency: 15,
        autoPauseOnDetection: true,
        sessionTimeLimit: 60,
        ...stored,
      });
    });
  });

  const scheduler = new ActionScheduler(settings, platform, onDetectionWarning);
  scheduler.startSession();
  return scheduler;
}
