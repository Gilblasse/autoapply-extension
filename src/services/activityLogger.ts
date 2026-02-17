/**
 * Activity Logger
 *
 * Persists discovery status and activity events in chrome.storage.session.
 * Broadcasts updates via chrome.runtime.sendMessage for instant UI updates.
 *
 * Session storage survives popup close/reopen but clears on browser restart,
 * which is the right lifecycle for ephemeral activity data.
 */

import type { ActivityEvent, ActivityEventType, DiscoveryStatus, JobSource } from '@/types';

// ===== Storage Keys =====

const STATUS_KEY = 'autoapply_discovery_status';
const LOG_KEY = 'autoapply_activity_log';
const MAX_LOG_ENTRIES = 50;

// ===== Default Status =====

const DEFAULT_STATUS: DiscoveryStatus = {
  phase: 'idle',
  isRunning: false,
  totalFound: 0,
  totalMatched: 0,
  targetCount: 10,
  activeTabs: 0,
  startedAt: null,
};

// ===== Activity Logger =====

export const activityLogger = {
  /**
   * Log an activity event.
   * Writes to session storage and broadcasts to any open popup/sidepanel.
   */
  async log(
    type: ActivityEventType,
    message: string,
    opts?: { platform?: JobSource; metadata?: Record<string, unknown> }
  ): Promise<void> {
    console.log(`[AutoApply:ActivityLogger] log() type=${type} message="${message}"`, opts?.metadata || '');

    const event: ActivityEvent = {
      id: `${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
      type,
      message,
      timestamp: Date.now(),
      platform: opts?.platform,
      metadata: opts?.metadata,
    };

    // Read current log, prepend new event, trim to max
    const currentLog = await this.getLog();
    const updatedLog = [event, ...currentLog].slice(0, MAX_LOG_ENTRIES);

    await new Promise<void>((resolve) => {
      chrome.storage.session.set({ [LOG_KEY]: updatedLog }, resolve);
    });

    console.log(`[AutoApply:ActivityLogger] Event stored. Log now has ${updatedLog.length} entries.`);

    // Broadcast to open UIs
    chrome.runtime.sendMessage({
      type: 'ACTIVITY_EVENT',
      payload: event,
    }).catch(() => {
      // Popup/sidepanel may not be open — that's fine
    });
  },

  /**
   * Get all activity events from session storage.
   */
  async getLog(): Promise<ActivityEvent[]> {
    console.log('[AutoApply:ActivityLogger] getLog() reading from session storage');
    return new Promise((resolve) => {
      chrome.storage.session.get(LOG_KEY, (result) => {
        const log = (result[LOG_KEY] as ActivityEvent[]) || [];
        console.log(`[AutoApply:ActivityLogger] getLog() returned ${log.length} events`);
        resolve(log);
      });
    });
  },

  /**
   * Clear all activity events.
   */
  async clearLog(): Promise<void> {
    console.log('[AutoApply:ActivityLogger] clearLog() clearing all activity events');
    await new Promise<void>((resolve) => {
      chrome.storage.session.set({ [LOG_KEY]: [] }, resolve);
    });
    console.log('[AutoApply:ActivityLogger] clearLog() done');
  },

  /**
   * Update discovery status (partial merge).
   * Merges the partial update with the current status, writes to storage,
   * and broadcasts to any open UIs.
   */
  async setStatus(partial: Partial<DiscoveryStatus>): Promise<void> {
    console.log('[AutoApply:ActivityLogger] setStatus() merging:', partial);
    const current = await this.getStatus();
    const updated: DiscoveryStatus = { ...current, ...partial };

    await new Promise<void>((resolve) => {
      chrome.storage.session.set({ [STATUS_KEY]: updated }, resolve);
    });

    console.log('[AutoApply:ActivityLogger] setStatus() updated:', updated);

    // Broadcast to open UIs
    chrome.runtime.sendMessage({
      type: 'STATUS_UPDATE',
      payload: updated,
    }).catch(() => {
      // Popup/sidepanel may not be open — that's fine
    });
  },

  /**
   * Get current discovery status from session storage.
   */
  async getStatus(): Promise<DiscoveryStatus> {
    console.log('[AutoApply:ActivityLogger] getStatus() reading from session storage');
    return new Promise((resolve) => {
      chrome.storage.session.get(STATUS_KEY, (result) => {
        const status = (result[STATUS_KEY] as DiscoveryStatus) || { ...DEFAULT_STATUS };
        console.log(`[AutoApply:ActivityLogger] getStatus() phase=${status.phase} isRunning=${status.isRunning}`);
        resolve(status);
      });
    });
  },
};
