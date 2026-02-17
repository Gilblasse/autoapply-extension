import { useState, useEffect } from 'react';
import { profileStore } from '@/store/profileStore';
import { DEFAULT_EEO_DATA } from '@/store/db';
import type { EEOData } from '@/types';

const GENDER_OPTIONS = [
  'Male',
  'Female',
  'Non-binary',
  'Prefer not to say',
  'Other',
];

const RACE_OPTIONS = [
  'American Indian or Alaska Native',
  'Asian',
  'Black or African American',
  'Hispanic or Latino',
  'Native Hawaiian or Other Pacific Islander',
  'White',
  'Two or More Races',
  'Prefer not to say',
];

const VETERAN_OPTIONS = [
  'I am a veteran',
  'I am not a veteran',
  'Prefer not to say',
];

const DISABILITY_OPTIONS = [
  'Yes, I have a disability',
  'No, I do not have a disability',
  'Prefer not to say',
];

export function EEOProfile() {
  const [eeo, setEeo] = useState<EEOData>(DEFAULT_EEO_DATA);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    loadEEO();
  }, []);

  const loadEEO = async () => {
    const profile = await profileStore.get();
    setEeo(profile.eeoData);
  };

  const save = async () => {
    await profileStore.update({ eeoData: eeo });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="p-4 space-y-4">
      <div>
        <h2 className="text-base font-semibold mb-1">EEO Information</h2>
        <p className="text-xs text-[var(--color-text-secondary)]">
          Pre-fill Equal Employment Opportunity questions. These will be auto-applied to all applications.
          This data is stored locally and never shared.
        </p>
      </div>

      {/* Info banner */}
      <div className="flex items-start gap-2 px-3 py-2 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-700">
        <span>ℹ️</span>
        <span>EEO questions are voluntary. "Prefer not to say" is always a valid response.</span>
      </div>

      {/* Gender */}
      <SelectField
        label="Gender"
        value={eeo.gender}
        options={GENDER_OPTIONS}
        onChange={(val) => setEeo({ ...eeo, gender: val })}
      />

      {/* Race/Ethnicity */}
      <SelectField
        label="Race / Ethnicity"
        value={eeo.raceEthnicity}
        options={RACE_OPTIONS}
        onChange={(val) => setEeo({ ...eeo, raceEthnicity: val })}
      />

      {/* Veteran Status */}
      <SelectField
        label="Veteran Status"
        value={eeo.veteranStatus}
        options={VETERAN_OPTIONS}
        onChange={(val) => setEeo({ ...eeo, veteranStatus: val })}
      />

      {/* Disability Status */}
      <SelectField
        label="Disability Status"
        value={eeo.disabilityStatus}
        options={DISABILITY_OPTIONS}
        onChange={(val) => setEeo({ ...eeo, disabilityStatus: val })}
      />

      {/* Work Authorization */}
      <div className="space-y-2">
        <label className="block text-sm font-medium">Work Authorization</label>
        <div className="space-y-2">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={eeo.authorizedToWork}
              onChange={(e) => setEeo({ ...eeo, authorizedToWork: e.target.checked })}
              className="rounded accent-[var(--color-primary)]"
            />
            <span className="text-sm">I am authorized to work in the United States</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={eeo.sponsorshipNeeded}
              onChange={(e) => setEeo({ ...eeo, sponsorshipNeeded: e.target.checked })}
              className="rounded accent-[var(--color-primary)]"
            />
            <span className="text-sm">I will require visa sponsorship</span>
          </label>
        </div>
      </div>

      {/* Save Button */}
      <button
        onClick={save}
        className="w-full px-4 py-2.5 bg-[var(--color-primary)] text-white rounded-lg text-sm font-medium hover:bg-[var(--color-primary-hover)] cursor-pointer transition-colors"
      >
        {saved ? '✓ Saved!' : 'Save EEO Information'}
      </button>
    </div>
  );
}

interface SelectFieldProps {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}

function SelectField({ label, value, options, onChange }: SelectFieldProps) {
  return (
    <div className="space-y-1">
      <label className="block text-sm font-medium">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 border border-[var(--color-border)] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] bg-white"
      >
        <option value="">Select...</option>
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    </div>
  );
}
