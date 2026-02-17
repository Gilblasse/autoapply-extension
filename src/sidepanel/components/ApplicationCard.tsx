import { useState } from 'react';
import type { GeneratedApplication, DiscoveredJob } from '@/types';
import { ApplicationDetail } from './ApplicationDetail';

interface ApplicationCardProps {
  application: GeneratedApplication;
  job: DiscoveredJob;
  onApprove: () => void;
  onSkip: () => void;
  onReload: () => void;
}

export function ApplicationCard({ application, job, onApprove, onSkip, onReload }: ApplicationCardProps) {
  const [expanded, setExpanded] = useState(false);

  const statusColors: Record<string, { bg: string; text: string; dot: string }> = {
    pending_review: { bg: 'bg-yellow-50', text: 'text-yellow-700', dot: 'bg-yellow-500' },
    approved: { bg: 'bg-green-50', text: 'text-green-700', dot: 'bg-green-500' },
    submitted: { bg: 'bg-blue-50', text: 'text-blue-700', dot: 'bg-blue-500' },
    skipped: { bg: 'bg-gray-50', text: 'text-gray-500', dot: 'bg-gray-400' },
  };

  const status = statusColors[application.status] || statusColors.pending_review;

  const matchColor =
    job.matchScore >= 90 ? 'text-green-600' :
    job.matchScore >= 75 ? 'text-blue-600' :
    job.matchScore >= 60 ? 'text-yellow-600' : 'text-orange-600';

  return (
    <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] overflow-hidden shadow-sm">
      {/* Card header */}
      <div
        onClick={() => setExpanded(!expanded)}
        className="p-3 cursor-pointer hover:bg-gray-50 transition-colors"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-semibold text-[var(--color-text)] truncate">
              {job.title}
            </h3>
            <p className="text-xs text-[var(--color-text-secondary)] truncate">
              {job.company} · {job.location}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className={`text-xs font-bold ${matchColor}`}>
              {job.matchScore}%
            </span>
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${status.bg} ${status.text}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
              {application.status === 'pending_review' ? 'Review' :
               application.status === 'approved' ? 'Approved' :
               application.status === 'submitted' ? 'Submitted' : 'Skipped'}
            </span>
          </div>
        </div>

        {/* Source and date */}
        <div className="flex items-center gap-2 mt-1.5">
          <span className={`text-[10px] px-1.5 py-0.5 rounded ${
            job.source === 'linkedin' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'
          }`}>
            {job.source === 'linkedin' ? 'LinkedIn' : 'Indeed'}
          </span>
          {job.salary && (
            <span className="text-[10px] text-[var(--color-text-secondary)]">
              💰 {job.salary}
            </span>
          )}
          <span className="text-[10px] text-[var(--color-text-secondary)]">
            {expanded ? '▲' : '▼'}
          </span>
        </div>
      </div>

      {/* Quick actions (visible when not expanded) */}
      {!expanded && application.status === 'pending_review' && (
        <div className="flex border-t border-[var(--color-border)]">
          <button
            onClick={(e) => { e.stopPropagation(); setExpanded(true); }}
            className="flex-1 py-2 text-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-primary-light)] cursor-pointer transition-colors"
          >
            Review
          </button>
          <div className="w-px bg-[var(--color-border)]" />
          <button
            onClick={(e) => { e.stopPropagation(); onSkip(); }}
            className="flex-1 py-2 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-gray-50 cursor-pointer transition-colors"
          >
            Skip
          </button>
        </div>
      )}

      {/* Expanded detail view */}
      {expanded && (
        <ApplicationDetail
          application={application}
          job={job}
          onApprove={onApprove}
          onSkip={onSkip}
          onClose={() => setExpanded(false)}
          onReload={onReload}
        />
      )}
    </div>
  );
}
