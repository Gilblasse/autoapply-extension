
interface ProgressBarProps {
  discovered: number;
  matched: number;
  ready: number;
  total: number;
}

export function ProgressBar({ discovered, matched, ready, total }: ProgressBarProps) {
  const progress = total > 0 ? Math.min((ready / total) * 100, 100) : 0;

  return (
    <div className="space-y-1.5">
      {/* Progress bar */}
      <div className="w-full bg-white/20 rounded-full h-2 overflow-hidden">
        <div
          className="h-full bg-white rounded-full transition-all duration-500 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      {/* Stats row */}
      <div className="flex justify-between text-[10px] text-white/80">
        <span>🔍 {discovered} found</span>
        <span>🎯 {matched} matched</span>
        <span>📋 {ready}/{total} ready</span>
      </div>
    </div>
  );
}
