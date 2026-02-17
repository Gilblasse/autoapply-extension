import { useState, useEffect, useCallback } from 'react';
import { profileStore } from '@/store/profileStore';
import { jobStore } from '@/store/jobStore';
import { applicationStore } from '@/store/applicationStore';
import { db } from '@/store/db';
import type { DiscoveryStatus, ActivityEvent, ApiSettings, UserProfile } from '@/types';

// ===== Types =====

interface DashboardProps {
  onNavigateTab: (tabId: string) => void;
}

interface ReadinessItem {
  id: string;
  label: string;
  isReady: boolean;
  tabId: string;
  detail?: string;
}

interface Stats {
  jobsFound: number;
  jobsMatched: number;
  pendingReview: number;
  submittedToday: number;
}

// ===== Default Values =====

const DEFAULT_STATUS: DiscoveryStatus = {
  phase: 'idle',
  isRunning: false,
  totalFound: 0,
  totalMatched: 0,
  targetCount: 10,
  activeTabs: 0,
  startedAt: null,
};

// ===== Dashboard Component =====

export function Dashboard({ onNavigateTab }: DashboardProps) {
  const [status, setStatus] = useState<DiscoveryStatus>(DEFAULT_STATUS);
  const [activityLog, setActivityLog] = useState<ActivityEvent[]>([]);
  const [readiness, setReadiness] = useState<ReadinessItem[]>([]);
  const [stats, setStats] = useState<Stats>({ jobsFound: 0, jobsMatched: 0, pendingReview: 0, submittedToday: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [showAllActivity, setShowAllActivity] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  // ===== Load Data =====

  const loadData = useCallback(async () => {
    console.log('[AutoApply:Dashboard] loadData() starting...');
    try {
      // Load discovery status and activity log from session storage
      const [statusResult, logResult] = await Promise.all([
        new Promise<DiscoveryStatus>((resolve) => {
          chrome.storage.session.get('autoapply_discovery_status', (result) => {
            resolve((result.autoapply_discovery_status as DiscoveryStatus) || DEFAULT_STATUS);
          });
        }),
        new Promise<ActivityEvent[]>((resolve) => {
          chrome.storage.session.get('autoapply_activity_log', (result) => {
            resolve((result.autoapply_activity_log as ActivityEvent[]) || []);
          });
        }),
      ]);

      setStatus(statusResult);
      setActivityLog(logResult);

      // Load profile and API settings for readiness
      const [profile, apiSettings] = await Promise.all([
        profileStore.get(),
        profileStore.getApiSettings(),
      ]);

      setReadiness(computeReadiness(profile, apiSettings));

      // Load stats from stores
      const [jobCount, pendingCount, allApps] = await Promise.all([
        jobStore.getCount(),
        applicationStore.getPendingCount(),
        applicationStore.getAll(),
      ]);

      // Count submitted today
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const submittedToday = allApps.filter(
        (a) => a.status === 'submitted' && a.reviewedAt && a.reviewedAt >= todayStart.getTime()
      ).length;

      setStats({
        jobsFound: statusResult.totalFound || jobCount,
        jobsMatched: statusResult.totalMatched || 0,
        pendingReview: pendingCount,
        submittedToday,
      });

      console.log(`[AutoApply:Dashboard] loadData() complete. Status: phase=${statusResult.phase}, events=${logResult.length}, stats: found=${statusResult.totalFound || jobCount} matched=${statusResult.totalMatched || 0} pending=${pendingCount} submitted=${submittedToday}`);
    } catch (err) {
      console.error('[AutoApply:Dashboard] loadData() error:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // ===== Initialize & Listen for Updates =====

  useEffect(() => {
    loadData();

    // Listen for storage changes (session storage updates from service worker)
    const handleStorageChange = (
      changes: { [key: string]: chrome.storage.StorageChange },
      area: string
    ) => {
      if (area === 'session') {
        if (changes.autoapply_discovery_status?.newValue) {
          console.log('[AutoApply:Dashboard] Storage change: discovery status updated', (changes.autoapply_discovery_status.newValue as DiscoveryStatus).phase);
          setStatus(changes.autoapply_discovery_status.newValue as DiscoveryStatus);
        }
        if (changes.autoapply_activity_log?.newValue) {
          const newLog = changes.autoapply_activity_log.newValue as ActivityEvent[];
          console.log(`[AutoApply:Dashboard] Storage change: activity log updated (${newLog.length} events)`);
          setActivityLog(newLog);
        }
      }
    };

    chrome.storage.onChanged.addListener(handleStorageChange);

    // Also poll stats every 10 seconds (jobs/apps counts from IndexedDB)
    const statsInterval = setInterval(async () => {
      const [jobCount, pendingCount] = await Promise.all([
        jobStore.getCount(),
        applicationStore.getPendingCount(),
      ]);
      setStats((prev) => ({ ...prev, jobsFound: Math.max(prev.jobsFound, jobCount), pendingReview: pendingCount }));
    }, 10000);

    return () => {
      chrome.storage.onChanged.removeListener(handleStorageChange);
      clearInterval(statsInterval);
    };
  }, [loadData]);

  // ===== Actions =====

  const isReady = readiness.every((r) => r.isReady);

  const handleStart = async () => {
    console.log('[AutoApply:Dashboard] handleStart() clicked — sending START_DISCOVERY');
    setActionError(null);
    const response = await chrome.runtime.sendMessage({ type: 'START_DISCOVERY' });
    if (response?.error) {
      console.error('[AutoApply:Dashboard] Start discovery error:', response.error);
      setActionError(response.error);
    } else {
      console.log('[AutoApply:Dashboard] Discovery started successfully');
    }
  };

  const handleStop = async () => {
    console.log('[AutoApply:Dashboard] handleStop() clicked — sending STOP_DISCOVERY');
    setActionError(null);
    const response = await chrome.runtime.sendMessage({ type: 'STOP_DISCOVERY' });
    if (response?.error) {
      console.error('[AutoApply:Dashboard] Stop discovery error:', response.error);
      setActionError(response.error);
    } else {
      console.log('[AutoApply:Dashboard] Discovery stopped successfully');
    }
  };

  const openSidePanel = async () => {
    console.log('[AutoApply:Dashboard] openSidePanel() clicked');
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id) {
        await chrome.sidePanel.open({ tabId: tab.id });
      }
    } catch (err) {
      console.error('[AutoApply:Dashboard] Failed to open side panel:', err);
    }
  };

  const handleClearJobs = async () => {
    console.log('[AutoApply:Dashboard] handleClearJobs() clearing all jobs, applications, daily usage, and session storage');
    setActionError(null);
    try {
      // Clear IndexedDB tables
      await jobStore.clear();
      await applicationStore.clear();
      await db.dailyUsage.clear();

      // Clear session storage (discovery status, activity log)
      await chrome.storage.session.remove([
        'autoapply_discovery_status',
        'autoapply_activity_log',
      ]);

      // Reset local state
      setConfirmClear(false);
      setStatus(DEFAULT_STATUS);
      setActivityLog([]);
      setStats({ jobsFound: 0, jobsMatched: 0, pendingReview: 0, submittedToday: 0 });

      console.log('[AutoApply:Dashboard] All jobs, applications, daily usage, and session storage cleared');
    } catch (err) {
      console.error('[AutoApply:Dashboard] Failed to clear jobs:', err);
      setActionError('Failed to clear jobs. Please try again.');
    }
  };

  // ===== Render =====

  if (isLoading) {
    return (
      <div className="p-4 flex items-center justify-center h-48">
        <div className="animate-spin w-6 h-6 border-2 border-[var(--color-primary)] border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="p-4 space-y-4">
      {/* Readiness Checklist */}
      <ReadinessChecklist items={readiness} onNavigateTab={onNavigateTab} />

      {/* Status Banner */}
      <StatusBanner status={status} />

      {/* Action Error */}
      {actionError && (
        <div className="text-sm px-3 py-2 rounded-lg bg-red-50 text-red-700">
          {actionError}
        </div>
      )}

      {/* Start/Stop Button */}
      <StartStopButton
        isRunning={status.isRunning}
        isReady={isReady}
        firstUnready={readiness.find((r) => !r.isReady)}
        onStart={handleStart}
        onStop={handleStop}
      />

      {/* Stats Grid */}
      <StatsGrid stats={stats} />

      {/* Activity Feed */}
      <ActivityFeed
        events={activityLog}
        showAll={showAllActivity}
        onToggleShowAll={() => setShowAllActivity(!showAllActivity)}
      />

      {/* Open Review Queue */}
      <button
        onClick={openSidePanel}
        className="w-full flex items-center justify-between px-4 py-3 bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg hover:bg-gray-50 cursor-pointer transition-colors"
      >
        <div className="flex items-center gap-2">
          <span className="text-base">📋</span>
          <span className="text-sm font-medium">Open Review Queue</span>
        </div>
        <div className="flex items-center gap-2">
          {stats.pendingReview > 0 && (
            <span className="text-xs bg-[var(--color-primary)] text-white px-2 py-0.5 rounded-full">
              {stats.pendingReview} pending
            </span>
          )}
          <span className="text-[var(--color-text-secondary)]">→</span>
        </div>
      </button>

      {/* Clear All Jobs */}
      <div>
        {confirmClear ? (
          <div className="px-3 py-2.5 bg-red-50 border border-red-200 rounded-lg space-y-2">
            <p className="text-xs text-red-700 font-medium">
              This will permanently delete all discovered jobs, queued applications, and reset daily usage limits. This cannot be undone.
            </p>
              <div className="flex gap-2">
                <button
                  onClick={handleClearJobs}
                  className="flex-1 px-3 py-1.5 bg-red-600 text-white text-xs font-medium rounded-lg hover:bg-red-700 cursor-pointer transition-colors"
                >
                  Yes, clear everything
                </button>
                <button
                  onClick={() => setConfirmClear(false)}
                  className="flex-1 px-3 py-1.5 bg-white text-gray-700 text-xs font-medium rounded-lg border border-gray-300 hover:bg-gray-50 cursor-pointer transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setConfirmClear(true)}
              disabled={status.isRunning}
              className="w-full flex items-center justify-center gap-1.5 px-4 py-2 text-xs text-red-500 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <span>🗑</span>
              <span>Clear all jobs</span>
            </button>
        )}
      </div>
    </div>
  );
}

// ===== Readiness Checklist =====

function ReadinessChecklist({
  items,
  onNavigateTab,
}: {
  items: ReadinessItem[];
  onNavigateTab: (tabId: string) => void;
}) {
  const allReady = items.every((i) => i.isReady);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-[var(--color-text-secondary)] uppercase tracking-wide">
          Setup Checklist
        </h3>
        {allReady && (
          <span className="text-xs text-green-600 font-medium">All set!</span>
        )}
      </div>
      <div className="space-y-1">
        {items.map((item) => (
          <button
            key={item.id}
            onClick={() => !item.isReady && onNavigateTab(item.tabId)}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition-colors ${
              item.isReady
                ? 'bg-green-50 cursor-default'
                : 'bg-amber-50 hover:bg-amber-100 cursor-pointer'
            }`}
          >
            <span className={`text-sm ${item.isReady ? 'text-green-600' : 'text-amber-500'}`}>
              {item.isReady ? '✓' : '○'}
            </span>
            <span className={`text-sm flex-1 ${item.isReady ? 'text-green-700' : 'text-amber-700'}`}>
              {item.label}
            </span>
            {item.detail && (
              <span className="text-xs text-[var(--color-text-secondary)]">{item.detail}</span>
            )}
            {!item.isReady && (
              <span className="text-xs text-amber-600">Set up →</span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

// ===== Status Banner =====

function StatusBanner({ status }: { status: DiscoveryStatus }) {
  const config = getPhaseConfig(status.phase);

  return (
    <div className={`flex items-center gap-3 px-3 py-2.5 rounded-lg border ${config.bgClass} ${config.borderClass}`}>
      <div className="relative">
        <span className={`block w-2.5 h-2.5 rounded-full ${config.dotClass}`} />
        {status.isRunning && (
          <span className={`absolute inset-0 w-2.5 h-2.5 rounded-full ${config.dotClass} animate-ping`} />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className={`text-sm font-medium ${config.textClass}`}>{config.label}</p>
        {status.isRunning && status.startedAt && (
          <p className={`text-xs ${config.subtextClass}`}>
            Running for {formatElapsed(Date.now() - status.startedAt)}
          </p>
        )}
        {status.phase === 'error' && status.errorMessage && (
          <p className="text-xs text-red-600 truncate">{status.errorMessage}</p>
        )}
      </div>
      {status.isRunning && (
        <div className="text-xs text-right">
          <p className={config.subtextClass}>{status.totalFound} found</p>
          <p className={config.subtextClass}>{status.totalMatched} matched</p>
        </div>
      )}
    </div>
  );
}

// ===== Start/Stop Button =====

function StartStopButton({
  isRunning,
  isReady,
  firstUnready,
  onStart,
  onStop,
}: {
  isRunning: boolean;
  isReady: boolean;
  firstUnready?: ReadinessItem;
  onStart: () => void;
  onStop: () => void;
}) {
  if (isRunning) {
    return (
      <button
        onClick={onStop}
        className="w-full px-4 py-3 bg-red-500 text-white rounded-lg text-sm font-semibold hover:bg-red-600 cursor-pointer transition-colors flex items-center justify-center gap-2"
      >
        <span>⏹</span>
        Stop Discovery
      </button>
    );
  }

  return (
    <div className="space-y-1">
      <button
        onClick={onStart}
        disabled={!isReady}
        className="w-full px-4 py-3 bg-green-600 text-white rounded-lg text-sm font-semibold hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors flex items-center justify-center gap-2"
      >
        <span>🔍</span>
        Start Discovery
      </button>
      {!isReady && firstUnready && (
        <p className="text-xs text-center text-[var(--color-text-secondary)]">
          Complete setup to enable: {firstUnready.label}
        </p>
      )}
    </div>
  );
}

// ===== Stats Grid =====

function StatsGrid({ stats }: { stats: Stats }) {
  const items = [
    { label: 'Jobs Found', value: stats.jobsFound, icon: '🔍' },
    { label: 'Matched', value: stats.jobsMatched, icon: '🎯' },
    { label: 'Pending Review', value: stats.pendingReview, icon: '📋' },
    { label: 'Submitted Today', value: stats.submittedToday, icon: '✅' },
  ];

  return (
    <div className="grid grid-cols-2 gap-2">
      {items.map((item) => (
        <div
          key={item.label}
          className="flex items-center gap-2.5 px-3 py-2.5 bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg"
        >
          <span className="text-lg">{item.icon}</span>
          <div>
            <p className="text-lg font-bold text-[var(--color-text)]">{item.value}</p>
            <p className="text-[10px] text-[var(--color-text-secondary)] leading-tight">{item.label}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

// ===== Activity Feed =====

function ActivityFeed({
  events,
  showAll,
  onToggleShowAll,
}: {
  events: ActivityEvent[];
  showAll: boolean;
  onToggleShowAll: () => void;
}) {
  const visibleEvents = showAll ? events : events.slice(0, 8);

  return (
    <div className="space-y-1.5">
      <h3 className="text-xs font-semibold text-[var(--color-text-secondary)] uppercase tracking-wide">
        Recent Activity
      </h3>

      {events.length === 0 ? (
        <div className="text-center py-4 text-[var(--color-text-secondary)]">
          <p className="text-xs">No activity yet. Start discovery to see events here.</p>
        </div>
      ) : (
        <div className="space-y-0.5">
          {visibleEvents.map((event) => (
            <div key={event.id} className="flex items-start gap-2 px-2 py-1.5 rounded hover:bg-gray-50">
              <span className="text-xs mt-0.5">{getEventIcon(event.type)}</span>
              <p className="text-xs text-[var(--color-text)] flex-1 leading-relaxed">
                {event.message}
              </p>
              <span className="text-[10px] text-[var(--color-text-secondary)] whitespace-nowrap mt-0.5">
                {formatRelativeTime(event.timestamp)}
              </span>
            </div>
          ))}
        </div>
      )}

      {events.length > 8 && (
        <button
          onClick={onToggleShowAll}
          className="w-full text-xs text-[var(--color-primary)] hover:underline cursor-pointer py-1"
        >
          {showAll ? 'Show less' : `Show all ${events.length} events`}
        </button>
      )}
    </div>
  );
}

// ===== Helpers =====

function computeReadiness(profile: UserProfile, apiSettings: ApiSettings): ReadinessItem[] {
  return [
    {
      id: 'resume',
      label: 'Resume uploaded & parsed',
      isReady: !!profile.resumeStructured,
      tabId: 'resume',
      detail: profile.resumeFileName || undefined,
    },
    {
      id: 'titles',
      label: 'Job titles configured',
      isReady: profile.preferredTitles.length > 0,
      tabId: 'preferences',
      detail: profile.preferredTitles.length > 0
        ? `${profile.preferredTitles.length} title${profile.preferredTitles.length !== 1 ? 's' : ''}`
        : undefined,
    },
    {
      id: 'api',
      label: 'AI provider connected',
      isReady: apiSettings.isValid,
      tabId: 'api',
      detail: apiSettings.isValid
        ? `via ${apiSettings.provider === 'openrouter' ? 'OpenRouter' : 'ChatGPT'}`
        : undefined,
    },
  ];
}

function getPhaseConfig(phase: string) {
  switch (phase) {
    case 'discovering':
      return {
        label: 'Discovering jobs...',
        bgClass: 'bg-blue-50',
        borderClass: 'border-blue-200',
        dotClass: 'bg-blue-500',
        textClass: 'text-blue-700',
        subtextClass: 'text-blue-600',
      };
    case 'matching':
      return {
        label: 'Matching jobs to your profile...',
        bgClass: 'bg-indigo-50',
        borderClass: 'border-indigo-200',
        dotClass: 'bg-indigo-500',
        textClass: 'text-indigo-700',
        subtextClass: 'text-indigo-600',
      };
    case 'generating':
      return {
        label: 'Generating applications...',
        bgClass: 'bg-purple-50',
        borderClass: 'border-purple-200',
        dotClass: 'bg-purple-500',
        textClass: 'text-purple-700',
        subtextClass: 'text-purple-600',
      };
    case 'paused':
      return {
        label: 'Paused',
        bgClass: 'bg-yellow-50',
        borderClass: 'border-yellow-200',
        dotClass: 'bg-yellow-500',
        textClass: 'text-yellow-700',
        subtextClass: 'text-yellow-600',
      };
    case 'error':
      return {
        label: 'Error',
        bgClass: 'bg-red-50',
        borderClass: 'border-red-200',
        dotClass: 'bg-red-500',
        textClass: 'text-red-700',
        subtextClass: 'text-red-600',
      };
    default:
      return {
        label: 'Idle — Ready to search',
        bgClass: 'bg-gray-50',
        borderClass: 'border-gray-200',
        dotClass: 'bg-gray-400',
        textClass: 'text-gray-700',
        subtextClass: 'text-gray-500',
      };
  }
}

function getEventIcon(type: string): string {
  switch (type) {
    case 'discovery_started': return '🚀';
    case 'discovery_stopped': return '⏹';
    case 'jobs_found': return '🔍';
    case 'job_matched': return '🎯';
    case 'generation_started': return '⚙️';
    case 'generation_complete': return '✨';
    case 'application_ready': return '📋';
    case 'application_submitted': return '✅';
    case 'rate_limit_warning': return '⚠️';
    case 'detection_warning': return '🛑';
    case 'error': return '❌';
    case 'break_taken': return '☕';
    default: return '📝';
  }
}

function formatRelativeTime(timestamp: number): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);

  if (seconds < 10) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  return `${Math.floor(hours / 24)}d ago`;
}

function formatElapsed(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  if (minutes === 0) return `${seconds}s`;
  return `${minutes}m ${seconds}s`;
}
