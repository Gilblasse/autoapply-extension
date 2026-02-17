import type { DiscoveredJob } from '@/types';

interface MatchedJobCardProps {
  job: DiscoveredJob;
  isGenerating: boolean;
}

export function MatchedJobCard({ job, isGenerating }: MatchedJobCardProps) {
  const matchColor =
    job.matchScore >= 90 ? 'text-green-600' :
    job.matchScore >= 75 ? 'text-blue-600' :
    job.matchScore >= 60 ? 'text-yellow-600' : 'text-orange-600';

  return (
    <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] overflow-hidden shadow-sm">
      <div className="p-3">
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
            {isGenerating ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-purple-50 text-purple-700">
                <span className="animate-spin w-2.5 h-2.5 border border-purple-500 border-t-transparent rounded-full" />
                Generating
              </span>
            ) : job.status === 'error' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-red-50 text-red-700">
                <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                Error
              </span>
            ) : job.status === 'ready' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-green-50 text-green-700">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500" />
                Ready
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-blue-50 text-blue-700">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                Matched
              </span>
            )}
          </div>
        </div>

        {/* Error message */}
        {job.status === 'error' && job.errorMessage && (
          <p className="text-[10px] text-red-600 mt-1 truncate" title={job.errorMessage}>
            {job.errorMessage}
          </p>
        )}

        {/* Source and salary */}
        <div className="flex items-center gap-2 mt-1.5">
          <span className={`text-[10px] px-1.5 py-0.5 rounded ${
            job.source === 'linkedin' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'
          }`}>
            {job.source === 'linkedin' ? 'LinkedIn' : 'Indeed'}
          </span>
          {job.salary && (
            <span className="text-[10px] text-[var(--color-text-secondary)]">
              {job.salary}
            </span>
          )}
          {job.postedDate && (
            <span className="text-[10px] text-[var(--color-text-secondary)]">
              {job.postedDate}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
