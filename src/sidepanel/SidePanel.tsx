import { useState, useEffect, useCallback } from 'react';
import { jobStore } from '@/store/jobStore';
import { applicationStore } from '@/store/applicationStore';
import type { DiscoveredJob, GeneratedApplication, DiscoveryStatus } from '@/types';
import { ApplicationCard } from './components/ApplicationCard';
import { MatchedJobCard } from './components/MatchedJobCard';
import { ProgressBar } from './components/ProgressBar';

type FilterTab = 'all' | 'pending' | 'reviewed' | 'submitted' | 'skipped';

const DEFAULT_STATUS: DiscoveryStatus = {
  phase: 'idle',
  isRunning: false,
  totalFound: 0,
  totalMatched: 0,
  targetCount: 10,
  activeTabs: 0,
  startedAt: null,
};

export function SidePanel() {
  const [jobs, setJobs] = useState<DiscoveredJob[]>([]);
  const [applications, setApplications] = useState<GeneratedApplication[]>([]);
  const [filter, setFilter] = useState<FilterTab>('all');
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [status, setStatus] = useState<DiscoveryStatus>(DEFAULT_STATUS);

  const loadData = useCallback(async () => {
    const allJobs = await jobStore.getAll();
    const allApps = await applicationStore.getAll();
    const pending = await applicationStore.getPendingCount();
    setJobs(allJobs);
    setApplications(allApps);
    setPendingCount(pending);

    // Load discovery status
    const statusResult = await new Promise<DiscoveryStatus>((resolve) => {
      chrome.storage.session.get('autoapply_discovery_status', (result) => {
        resolve((result.autoapply_discovery_status as DiscoveryStatus) || DEFAULT_STATUS);
      });
    });
    setStatus(statusResult);
    setIsDiscovering(statusResult.isRunning);
  }, []);

  useEffect(() => {
    loadData();

    // Poll for updates every 3 seconds
    const interval = setInterval(loadData, 3000);

    // Listen for storage changes
    const handleStorageChange = (
      changes: { [key: string]: chrome.storage.StorageChange },
      area: string
    ) => {
      if (area === 'session' && changes.autoapply_discovery_status?.newValue) {
        const newStatus = changes.autoapply_discovery_status.newValue as DiscoveryStatus;
        setStatus(newStatus);
        setIsDiscovering(newStatus.isRunning);
      }
    };
    chrome.storage.onChanged.addListener(handleStorageChange);

    return () => {
      clearInterval(interval);
      chrome.storage.onChanged.removeListener(handleStorageChange);
    };
  }, [loadData]);

  const startDiscovery = async () => {
    setIsDiscovering(true);
    await chrome.runtime.sendMessage({ type: 'START_DISCOVERY' });
  };

  const stopDiscovery = async () => {
    setIsDiscovering(false);
    await chrome.runtime.sendMessage({ type: 'STOP_DISCOVERY' });
  };

  const handleGenerateApplications = async () => {
    await chrome.runtime.sendMessage({ type: 'GENERATE_APPLICATIONS' });
    setTimeout(loadData, 1000);
  };

  const getFilteredApplications = () => {
    switch (filter) {
      case 'pending':
        return applications.filter((a) => a.status === 'pending_review');
      case 'reviewed':
        return applications.filter((a) => a.status === 'approved');
      case 'submitted':
        return applications.filter((a) => a.status === 'submitted');
      case 'skipped':
        return applications.filter((a) => a.status === 'skipped');
      default:
        return applications;
    }
  };

  const getJobForApplication = (app: GeneratedApplication): DiscoveredJob | undefined => {
    return jobs.find((j) => j.id === app.jobId);
  };

  const handleApprove = async (appId: number) => {
    await applicationStore.updateStatus(appId, 'approved');
    await loadData();
  };

  const handleSkip = async (appId: number) => {
    await applicationStore.updateStatus(appId, 'skipped');
    await loadData();
  };

  const filteredApps = getFilteredApplications();

  // Build a set of job IDs that already have application records
  const jobIdsWithApps = new Set(applications.map((a) => a.jobId));

  // Jobs without application records (any status — discovered, generating, ready, error, etc.)
  const jobsWithoutApps = jobs.filter((j) => j.id && !jobIdsWithApps.has(j.id));

  // Subset that could still get applications generated
  const generatableJobs = jobsWithoutApps.filter((j) =>
    j.status === 'discovered' || j.status === 'generating'
  );

  const isGenerating = status.phase === 'generating';
  const hasApps = applications.length > 0;
  const hasJobsWithoutApps = jobsWithoutApps.length > 0;

  const FILTER_TABS: { id: FilterTab; label: string; count?: number }[] = [
    { id: 'all', label: 'All', count: applications.length + jobsWithoutApps.length },
    { id: 'pending', label: 'Pending', count: applications.filter((a) => a.status === 'pending_review').length },
    { id: 'reviewed', label: 'Approved', count: applications.filter((a) => a.status === 'approved').length },
    { id: 'submitted', label: 'Submitted', count: applications.filter((a) => a.status === 'submitted').length },
    { id: 'skipped', label: 'Skipped', count: applications.filter((a) => a.status === 'skipped').length },
  ];

  return (
    <div className="sidepanel-container flex flex-col bg-[var(--color-bg)]">
      {/* Header */}
      <div className="px-4 py-3 bg-[var(--color-primary)] text-white">
        <div className="flex items-center justify-between mb-2">
          <h1 className="text-base font-bold">AutoApply Queue</h1>
          <span className="text-xs bg-white/20 px-2 py-0.5 rounded-full">
            {pendingCount} pending
          </span>
        </div>

        {/* Progress */}
        <ProgressBar
          discovered={status.totalFound || jobs.length}
          matched={status.totalMatched || jobs.length}
          ready={applications.filter((a) => a.status === 'pending_review').length}
          total={10}
        />
      </div>

      {/* Status banner when generating */}
      {isGenerating && (
        <div className="px-4 py-2.5 bg-purple-50 border-b border-purple-200 flex items-center gap-2">
          <div className="animate-spin w-4 h-4 border-2 border-purple-500 border-t-transparent rounded-full" />
          <span className="text-xs text-purple-700 font-medium">
            Generating tailored resumes & cover letters...
          </span>
        </div>
      )}

      {/* Filter tabs - show when we have any jobs or applications */}
      {(hasApps || hasJobsWithoutApps) && (
        <div className="flex border-b border-[var(--color-border)] bg-[var(--color-surface)]">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className={`flex-1 py-2 text-xs font-medium transition-colors cursor-pointer border-b-2 ${
                filter === tab.id
                  ? 'border-[var(--color-primary)] text-[var(--color-primary)]'
                  : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text)]'
              }`}
            >
              {tab.label}
              {tab.count !== undefined && tab.count > 0 && (
                <span className="ml-1 text-[10px] bg-gray-100 px-1.5 py-0.5 rounded-full">
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Content area */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {/* Applications list */}
        {hasApps && filteredApps.length > 0 && (
          filteredApps.map((app) => {
            const job = getJobForApplication(app);
            if (!job) return null;
            return (
              <ApplicationCard
                key={app.id}
                application={app}
                job={job}
                onApprove={() => handleApprove(app.id!)}
                onSkip={() => handleSkip(app.id!)}
                onReload={loadData}
              />
            );
          })
        )}

        {/* Jobs without applications (matched, errored, etc.) */}
        {hasJobsWithoutApps && filter === 'all' && (
          <>
            {hasApps && (
              <div className="pt-2 pb-1">
                <h3 className="text-xs font-semibold text-[var(--color-text-secondary)] uppercase tracking-wide">
                  {isGenerating ? 'Generating...' : 'Discovered Jobs'}
                </h3>
              </div>
            )}
            {jobsWithoutApps.map((job) => (
              <MatchedJobCard key={job.id} job={job} isGenerating={job.status === 'generating'} />
            ))}
          </>
        )}

        {/* Empty state */}
        {!hasApps && !hasJobsWithoutApps && (
          <div className="text-center py-12 text-[var(--color-text-secondary)]">
            <div className="text-4xl mb-3">
              {isDiscovering ? '🔍' : '📭'}
            </div>
            <p className="text-sm font-medium">
              {isDiscovering
                ? 'Discovering jobs...'
                : 'No applications yet'}
            </p>
            <p className="text-xs mt-1">
              {isDiscovering
                ? 'Jobs will appear here as they are found and matched'
                : 'Start discovery to find matching jobs'}
            </p>
          </div>
        )}

        {/* Manual generate button - show if there are discovered jobs without apps and not currently generating */}
        {generatableJobs.length > 0 && !isGenerating && !isDiscovering && (
          <button
            onClick={handleGenerateApplications}
            className="w-full mt-2 px-4 py-2.5 bg-purple-600 text-white rounded-lg text-sm font-medium hover:bg-purple-700 cursor-pointer transition-colors"
          >
            Generate Applications ({generatableJobs.length} jobs)
          </button>
        )}
      </div>

      {/* Bottom action bar */}
      <div className="px-4 py-3 border-t border-[var(--color-border)] bg-[var(--color-surface)]">
        {isDiscovering ? (
          <button
            onClick={stopDiscovery}
            className="w-full px-4 py-2.5 bg-red-500 text-white rounded-lg text-sm font-medium hover:bg-red-600 cursor-pointer transition-colors"
          >
            Stop Discovery
          </button>
        ) : (
          <button
            onClick={startDiscovery}
            className="w-full px-4 py-2.5 bg-[var(--color-primary)] text-white rounded-lg text-sm font-medium hover:bg-[var(--color-primary-hover)] cursor-pointer transition-colors"
          >
            Start Discovery
          </button>
        )}
      </div>
    </div>
  );
}
