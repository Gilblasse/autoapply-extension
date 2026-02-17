import React, { useState, useEffect } from 'react';
import { profileStore } from '@/store/profileStore';

export function JobPreferences() {
  const [preferredTitles, setPreferredTitles] = useState<string[]>([]);
  const [excludedCompanies, setExcludedCompanies] = useState<string[]>([]);
  const [excludedTitles, setExcludedTitles] = useState<string[]>([]);
  const [matchThreshold, setMatchThreshold] = useState(70);
  const [maxApplications, setMaxApplications] = useState(10);
  const [saved, setSaved] = useState(false);

  // Input states for tag inputs
  const [titleInput, setTitleInput] = useState('');
  const [companyInput, setCompanyInput] = useState('');
  const [excludeTitleInput, setExcludeTitleInput] = useState('');

  useEffect(() => {
    loadPreferences();
  }, []);

  const loadPreferences = async () => {
    const profile = await profileStore.get();
    setPreferredTitles(profile.preferredTitles);
    setExcludedCompanies(profile.excludedCompanies);
    setExcludedTitles(profile.excludedTitles);
    setMatchThreshold(profile.matchThreshold);
    setMaxApplications(profile.maxApplications);
  };

  const save = async () => {
    await profileStore.update({
      preferredTitles,
      excludedCompanies,
      excludedTitles,
      matchThreshold,
      maxApplications,
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const addTag = (
    value: string,
    list: string[],
    setList: React.Dispatch<React.SetStateAction<string[]>>,
    setInput: React.Dispatch<React.SetStateAction<string>>
  ) => {
    const trimmed = value.trim();
    if (trimmed && !list.includes(trimmed)) {
      setList([...list, trimmed]);
    }
    setInput('');
  };

  const removeTag = (
    index: number,
    list: string[],
    setList: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    setList(list.filter((_, i) => i !== index));
  };

  const handleKeyDown = (
    e: React.KeyboardEvent,
    value: string,
    list: string[],
    setList: React.Dispatch<React.SetStateAction<string[]>>,
    setInput: React.Dispatch<React.SetStateAction<string>>
  ) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(value, list, setList, setInput);
    }
  };

  return (
    <div className="p-4 space-y-4">
      <div>
        <h2 className="text-base font-semibold mb-1">Job Preferences</h2>
        <p className="text-xs text-[var(--color-text-secondary)]">
          Configure which jobs to search for and which to exclude.
        </p>
      </div>

      {/* Preferred Job Titles */}
      <TagInput
        label="Preferred Job Titles"
        description="The job titles you want to search for"
        tags={preferredTitles}
        inputValue={titleInput}
        onInputChange={setTitleInput}
        onKeyDown={(e) => handleKeyDown(e, titleInput, preferredTitles, setPreferredTitles, setTitleInput)}
        onAdd={() => addTag(titleInput, preferredTitles, setPreferredTitles, setTitleInput)}
        onRemove={(i) => removeTag(i, preferredTitles, setPreferredTitles)}
        placeholder="e.g., Software Engineer"
      />

      {/* Excluded Companies */}
      <TagInput
        label="Excluded Companies"
        description="Companies you don't want to apply to"
        tags={excludedCompanies}
        inputValue={companyInput}
        onInputChange={setCompanyInput}
        onKeyDown={(e) => handleKeyDown(e, companyInput, excludedCompanies, setExcludedCompanies, setCompanyInput)}
        onAdd={() => addTag(companyInput, excludedCompanies, setExcludedCompanies, setCompanyInput)}
        onRemove={(i) => removeTag(i, excludedCompanies, setExcludedCompanies)}
        placeholder="e.g., Company Name"
      />

      {/* Excluded Job Titles */}
      <TagInput
        label="Excluded Job Titles"
        description="Job titles you want to skip"
        tags={excludedTitles}
        inputValue={excludeTitleInput}
        onInputChange={setExcludeTitleInput}
        onKeyDown={(e) => handleKeyDown(e, excludeTitleInput, excludedTitles, setExcludedTitles, setExcludeTitleInput)}
        onAdd={() => addTag(excludeTitleInput, excludedTitles, setExcludedTitles, setExcludeTitleInput)}
        onRemove={(i) => removeTag(i, excludedTitles, setExcludedTitles)}
        placeholder="e.g., Intern"
      />

      {/* Match Threshold */}
      <div className="space-y-1">
        <label className="block text-sm font-medium">
          Match Threshold: {matchThreshold}%
        </label>
        <p className="text-xs text-[var(--color-text-secondary)]">
          Only show jobs with at least this match score
        </p>
        <input
          type="range"
          min="0"
          max="100"
          value={matchThreshold}
          onChange={(e) => setMatchThreshold(parseInt(e.target.value))}
          className="w-full accent-[var(--color-primary)]"
        />
        <div className="flex justify-between text-xs text-[var(--color-text-secondary)]">
          <span>0% (All jobs)</span>
          <span>100% (Perfect match)</span>
        </div>
      </div>

      {/* Max Applications */}
      <div className="space-y-1">
        <label className="block text-sm font-medium">Applications Per Session</label>
        <p className="text-xs text-[var(--color-text-secondary)]">
          How many applications to prepare per discovery session
        </p>
        <input
          type="number"
          min="1"
          max="50"
          value={maxApplications}
          onChange={(e) => setMaxApplications(parseInt(e.target.value) || 1)}
          className="w-20 px-3 py-2 border border-[var(--color-border)] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
        />
      </div>

      {/* Save Button */}
      <button
        onClick={save}
        className="w-full px-4 py-2.5 bg-[var(--color-primary)] text-white rounded-lg text-sm font-medium hover:bg-[var(--color-primary-hover)] cursor-pointer transition-colors"
      >
        {saved ? '✓ Saved!' : 'Save Preferences'}
      </button>
    </div>
  );
}

interface TagInputProps {
  label: string;
  description: string;
  tags: string[];
  inputValue: string;
  onInputChange: (val: string) => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
  placeholder: string;
}

function TagInput({
  label,
  description,
  tags,
  inputValue,
  onInputChange,
  onKeyDown,
  onAdd,
  onRemove,
  placeholder,
}: TagInputProps) {
  return (
    <div className="space-y-1">
      <label className="block text-sm font-medium">{label}</label>
      <p className="text-xs text-[var(--color-text-secondary)]">{description}</p>

      {/* Tags */}
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-1">
          {tags.map((tag, index) => (
            <span
              key={index}
              className="inline-flex items-center gap-1 px-2 py-0.5 bg-[var(--color-primary-light)] text-[var(--color-primary)] rounded-full text-xs"
            >
              {tag}
              <button
                onClick={() => onRemove(index)}
                className="hover:text-red-500 cursor-pointer font-bold"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Input */}
      <div className="flex gap-1">
        <input
          type="text"
          value={inputValue}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          className="flex-1 px-3 py-1.5 border border-[var(--color-border)] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
        />
        <button
          onClick={onAdd}
          disabled={!inputValue.trim()}
          className="px-3 py-1.5 bg-[var(--color-primary)] text-white rounded-lg text-xs font-medium hover:bg-[var(--color-primary-hover)] disabled:opacity-50 cursor-pointer transition-colors"
        >
          Add
        </button>
      </div>
      <p className="text-xs text-[var(--color-text-secondary)]">Press Enter or comma to add</p>
    </div>
  );
}
