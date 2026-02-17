/**
 * Notification Service
 *
 * Handles Chrome notifications, badge count updates,
 * and activity logging for each notification event.
 */

import { activityLogger } from './activityLogger';
import type { JobSource } from '@/types';

/**
 * Send a Chrome notification.
 */
export function notify(title: string, message: string, iconUrl?: string): void {
  console.log(`[AutoApply:Notify] notify() title="${title}" message="${message}"`);
  chrome.notifications.create({
    type: 'basic',
    iconUrl: iconUrl || 'icons/icon128.png',
    title,
    message,
    priority: 2,
  });
}

/**
 * Notify user that applications are ready for review.
 */
export function notifyApplicationsReady(count: number): void {
  console.log(`[AutoApply:Notify] notifyApplicationsReady() count=${count}`);
  const msg = `${count} application${count !== 1 ? 's' : ''} ${count !== 1 ? 'are' : 'is'} ready for your review.`;
  notify('Applications Ready for Review', msg);
  activityLogger.log('application_ready', `${count} application${count !== 1 ? 's' : ''} ready for review`, {
    metadata: { count },
  });
}

/**
 * Notify user that a specific application is ready.
 */
export function notifyApplicationReady(jobTitle: string, company: string): void {
  console.log(`[AutoApply:Notify] notifyApplicationReady() job="${jobTitle}" company="${company}"`);
  notify('Application Ready', `Application for ${jobTitle} at ${company} is ready for review.`);
  activityLogger.log('application_ready', `Application ready: ${jobTitle} at ${company}`, {
    metadata: { jobTitle, company },
  });
}

/**
 * Notify user that discovery is complete.
 */
export function notifyDiscoveryComplete(jobsFound: number, matched: number): void {
  console.log(`[AutoApply:Notify] notifyDiscoveryComplete() found=${jobsFound} matched=${matched}`);
  notify('Discovery Complete', `Found ${jobsFound} jobs, ${matched} match your criteria.`);
  activityLogger.log('discovery_stopped', `Discovery complete: ${jobsFound} found, ${matched} matched`, {
    metadata: { jobsFound, matched },
  });
}

/**
 * Notify user about rate limiting.
 */
export function notifyRateLimit(platform: string): void {
  console.warn(`[AutoApply:Notify] notifyRateLimit() platform=${platform}`);
  notify('Rate Limit Warning', `Approaching daily limit on ${platform}. Discovery will pause automatically.`);
  activityLogger.log('rate_limit_warning', `Approaching daily limit on ${platform}`, {
    platform: platform as JobSource,
  });
}

/**
 * Notify user about detection warning.
 */
export function notifyDetection(platform: string): void {
  console.warn(`[AutoApply:Notify] notifyDetection() platform=${platform} — possible bot detection`);
  notify('Activity Paused', `${platform} may have detected automated activity. Please solve any CAPTCHA and resume.`);
  activityLogger.log('detection_warning', `Possible detection on ${platform} — activity paused`, {
    platform: platform as JobSource,
  });
}

/**
 * Update the extension badge with pending review count.
 */
export function updateBadgeCount(count: number): void {
  console.log(`[AutoApply:Notify] updateBadgeCount() count=${count}`);
  if (count > 0) {
    chrome.action.setBadgeText({ text: count.toString() });
    chrome.action.setBadgeBackgroundColor({ color: '#6366f1' });
  } else {
    chrome.action.setBadgeText({ text: '' });
  }
}
