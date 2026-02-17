import { useState, useEffect } from 'react';
import { profileStore } from '@/store/profileStore';
import { DEFAULT_JOB_FILTERS } from '@/store/db';
import type { JobFilters as JobFiltersType, WorkType, ExperienceLevel, DatePosted, JobType } from '@/types';

const WORK_TYPES: { value: WorkType; label: string }[] = [
  { value: 'remote', label: 'Remote' },
  { value: 'hybrid', label: 'Hybrid' },
  { value: 'on-site', label: 'On-site' },
];

const EXPERIENCE_LEVELS: { value: ExperienceLevel; label: string }[] = [
  { value: 'entry', label: 'Entry Level' },
  { value: 'mid', label: 'Mid Level' },
  { value: 'senior', label: 'Senior Level' },
  { value: 'executive', label: 'Executive' },
];

const DATE_POSTED_OPTIONS: { value: DatePosted; label: string }[] = [
  { value: '24h', label: 'Past 24 hours' },
  { value: 'week', label: 'Past week' },
  { value: 'month', label: 'Past month' },
  { value: 'any', label: 'Any time' },
];

const JOB_TYPES: { value: JobType; label: string }[] = [
  { value: 'full-time', label: 'Full-time' },
  { value: 'part-time', label: 'Part-time' },
  { value: 'contract', label: 'Contract' },
  { value: 'internship', label: 'Internship' },
  { value: 'temporary', label: 'Temporary' },
];

export function JobFilters() {
  const [filters, setFilters] = useState<JobFiltersType>(DEFAULT_JOB_FILTERS);
  const [saved, setSaved] = useState(false);
  const [excludedInput, setExcludedInput] = useState('');

  useEffect(() => {
    loadFilters();
  }, []);

  const loadFilters = async () => {
    const profile = await profileStore.get();
    setFilters(profile.jobFilters);
  };

  const save = async () => {
    await profileStore.update({ jobFilters: filters });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const toggleArrayValue = <T extends string>(
    key: keyof JobFiltersType,
    value: T
  ) => {
    const current = filters[key] as T[];
    const updated = current.includes(value)
      ? current.filter((v) => v !== value)
      : [...current, value];
    setFilters({ ...filters, [key]: updated });
  };

  return (
    <div className="p-4 space-y-4">
      <div>
        <h2 className="text-base font-semibold mb-1">Job Filters</h2>
        <p className="text-xs text-[var(--color-text-secondary)]">
          These filters will be applied when searching on LinkedIn and Indeed.
        </p>
      </div>

      {/* Location */}
      <div className="space-y-1">
        <label className="block text-sm font-medium">Location</label>
        <input
          type="text"
          value={filters.location}
          onChange={(e) => setFilters({ ...filters, location: e.target.value })}
          placeholder="e.g., San Francisco, CA or United States"
          className="w-full px-3 py-2 border border-[var(--color-border)] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
        />
      </div>

      {/* Work Type */}
      <CheckboxGroup
        label="Work Type"
        options={WORK_TYPES}
        selected={filters.workType}
        onToggle={(val) => toggleArrayValue('workType', val)}
      />

      {/* Salary Range */}
      <div className="space-y-1">
        <label className="block text-sm font-medium">Salary Range</label>
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)] text-sm">$</span>
            <input
              type="number"
              value={filters.salaryMin || ''}
              onChange={(e) => setFilters({ ...filters, salaryMin: parseInt(e.target.value) || 0 })}
              placeholder="Min"
              className="w-full pl-7 pr-3 py-2 border border-[var(--color-border)] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
            />
          </div>
          <span className="text-[var(--color-text-secondary)]">—</span>
          <div className="relative flex-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)] text-sm">$</span>
            <input
              type="number"
              value={filters.salaryMax || ''}
              onChange={(e) => setFilters({ ...filters, salaryMax: parseInt(e.target.value) || 0 })}
              placeholder="Max"
              className="w-full pl-7 pr-3 py-2 border border-[var(--color-border)] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
            />
          </div>
        </div>
      </div>

      {/* Experience Level */}
      <CheckboxGroup
        label="Experience Level"
        options={EXPERIENCE_LEVELS}
        selected={filters.experienceLevel}
        onToggle={(val) => toggleArrayValue('experienceLevel', val)}
      />

      {/* Date Posted */}
      <div className="space-y-1">
        <label className="block text-sm font-medium">Date Posted</label>
        <select
          value={filters.datePosted}
          onChange={(e) => setFilters({ ...filters, datePosted: e.target.value as DatePosted })}
          className="w-full px-3 py-2 border border-[var(--color-border)] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] bg-white"
        >
          {DATE_POSTED_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* Job Type */}
      <CheckboxGroup
        label="Job Type"
        options={JOB_TYPES}
        selected={filters.jobType}
        onToggle={(val) => toggleArrayValue('jobType', val)}
      />

      {/* Industry */}
      <div className="space-y-1">
        <label className="block text-sm font-medium">Industry</label>
        <input
          type="text"
          value={filters.industry.join(', ')}
          onChange={(e) =>
            setFilters({
              ...filters,
              industry: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
            })
          }
          placeholder="e.g., Technology, Finance (comma-separated)"
          className="w-full px-3 py-2 border border-[var(--color-border)] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
        />
      </div>

      {/* Excluded Technologies/Skills */}
      <div className="space-y-1">
        <label className="block text-sm font-medium">Exclude Technologies / Skills</label>
        <p className="text-xs text-[var(--color-text-secondary)]">
          Jobs mentioning these in the description will be skipped. Press Enter or comma to add.
        </p>
        <input
          type="text"
          value={excludedInput}
          onChange={(e) => setExcludedInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              const value = excludedInput.trim().replace(/,+$/, '').trim();
              if (value && !(filters.excludedTechnologies || []).includes(value)) {
                setFilters({
                  ...filters,
                  excludedTechnologies: [...(filters.excludedTechnologies || []), value],
                });
              }
              setExcludedInput('');
            }
          }}
          onBlur={() => {
            const value = excludedInput.trim().replace(/,+$/, '').trim();
            if (value && !(filters.excludedTechnologies || []).includes(value)) {
              setFilters({
                ...filters,
                excludedTechnologies: [...(filters.excludedTechnologies || []), value],
              });
            }
            setExcludedInput('');
          }}
          placeholder="e.g., Salesforce, SAP, COBOL, PHP"
          className="w-full px-3 py-2 border border-[var(--color-border)] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
        />
        {(filters.excludedTechnologies || []).length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            {filters.excludedTechnologies.map((tech) => (
              <span
                key={tech}
                className="inline-flex items-center gap-1 px-2 py-0.5 bg-red-50 text-red-700 text-xs rounded-full border border-red-200"
              >
                {tech}
                <button
                  onClick={() =>
                    setFilters({
                      ...filters,
                      excludedTechnologies: filters.excludedTechnologies.filter((t) => t !== tech),
                    })
                  }
                  className="text-red-400 hover:text-red-600 cursor-pointer"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Save Button */}
      <button
        onClick={save}
        className="w-full px-4 py-2.5 bg-[var(--color-primary)] text-white rounded-lg text-sm font-medium hover:bg-[var(--color-primary-hover)] cursor-pointer transition-colors"
      >
        {saved ? '✓ Saved!' : 'Save Filters'}
      </button>
    </div>
  );
}

interface CheckboxGroupProps<T extends string> {
  label: string;
  options: { value: T; label: string }[];
  selected: T[];
  onToggle: (value: T) => void;
}

function CheckboxGroup<T extends string>({ label, options, selected, onToggle }: CheckboxGroupProps<T>) {
  return (
    <div className="space-y-1">
      <label className="block text-sm font-medium">{label}</label>
      <div className="flex flex-wrap gap-2">
        {options.map((opt) => (
          <button
            key={opt.value}
            onClick={() => onToggle(opt.value)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
              selected.includes(opt.value)
                ? 'bg-[var(--color-primary)] text-white'
                : 'bg-gray-100 text-[var(--color-text-secondary)] hover:bg-gray-200'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}
