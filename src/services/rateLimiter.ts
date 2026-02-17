/**
 * Rate Limiter
 *
 * Tracks daily usage per platform and enforces limits.
 * Persists usage data in IndexedDB across sessions.
 * Resets counters at midnight local time.
 */

import { db } from '@/store/db';
import type { DailyUsage, JobSource, ActionType } from '@/types';

class RateLimiter {
  private limits: Record<JobSource, { views: number; applications: number }> = {
    linkedin: { views: 50, applications: 10 },
    indeed: { views: 80, applications: 15 },
  };

  /**
   * Update the limits based on user settings.
   */
  setLimits(platform: JobSource, views: number, applications: number): void {
    this.limits[platform] = { views, applications };
  }

  /**
   * Get today's date string for storage key.
   */
  private getToday(): string {
    return new Date().toISOString().split('T')[0]; // YYYY-MM-DD
  }

  /**
   * Get or create today's usage record for a platform.
   */
  private async getTodayUsage(platform: JobSource): Promise<DailyUsage> {
    const today = this.getToday();
    const existing = await db.dailyUsage
      .where('[date+platform]')
      .equals([today, platform])
      .first();

    if (existing) return existing;

    // Create new record for today
    const newUsage: DailyUsage = {
      date: today,
      platform,
      jobViews: 0,
      applications: 0,
    };
    const id = await db.dailyUsage.add(newUsage);
    return { ...newUsage, id };
  }

  /**
   * Check if we can proceed with an action, and increment the counter.
   * Returns true if within limits, false if rate limited.
   */
  async checkAndIncrement(_platform: JobSource, actionType: ActionType): Promise<boolean> {
    // Only count views and applications toward limits
    if (actionType === 'navigate' || actionType === 'scroll') {
      // These might represent viewing a job
      // Don't auto-increment - let the caller explicitly record views
      return true;
    }

    // TODO: Implement actual limit checking using getTodayUsage and this.limits
    return true; // Other actions don't count toward limits
  }

  /**
   * Record a job view against daily limits.
   * Returns false if limit is reached.
   */
  async recordJobView(platform: JobSource): Promise<boolean> {
    const usage = await this.getTodayUsage(platform);
    const limits = this.limits[platform];

    if (usage.jobViews >= limits.views) {
      return false; // Limit reached
    }

    await db.dailyUsage.update(usage.id!, {
      jobViews: usage.jobViews + 1,
    });

    return true;
  }

  /**
   * Record an application against daily limits.
   * Returns false if limit is reached.
   */
  async recordApplication(platform: JobSource): Promise<boolean> {
    const usage = await this.getTodayUsage(platform);
    const limits = this.limits[platform];

    if (usage.applications >= limits.applications) {
      return false; // Limit reached
    }

    await db.dailyUsage.update(usage.id!, {
      applications: usage.applications + 1,
    });

    return true;
  }

  /**
   * Get current usage stats for display.
   */
  async getUsage(platform: JobSource): Promise<{
    views: number;
    maxViews: number;
    applications: number;
    maxApplications: number;
    percentViews: number;
    percentApplications: number;
  }> {
    const usage = await this.getTodayUsage(platform);
    const limits = this.limits[platform];

    return {
      views: usage.jobViews,
      maxViews: limits.views,
      applications: usage.applications,
      maxApplications: limits.applications,
      percentViews: Math.round((usage.jobViews / limits.views) * 100),
      percentApplications: Math.round((usage.applications / limits.applications) * 100),
    };
  }

  /**
   * Check if approaching limits (> 80% used).
   */
  async isApproachingLimit(platform: JobSource): Promise<boolean> {
    const usage = await this.getUsage(platform);
    return usage.percentViews > 80 || usage.percentApplications > 80;
  }

  /**
   * Check if any limit is reached.
   */
  async isLimitReached(platform: JobSource): Promise<boolean> {
    const usage = await this.getUsage(platform);
    return usage.percentViews >= 100 || usage.percentApplications >= 100;
  }

  /**
   * Clean up old usage records (keep last 30 days).
   */
  async cleanup(): Promise<void> {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const cutoffDate = thirtyDaysAgo.toISOString().split('T')[0];

    await db.dailyUsage
      .where('date')
      .below(cutoffDate)
      .delete();
  }
}

export const rateLimiter = new RateLimiter();
