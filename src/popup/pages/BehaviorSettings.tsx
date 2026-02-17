import { useState, useEffect } from 'react';
import { profileStore } from '@/store/profileStore';
import { DEFAULT_BEHAVIOR_SETTINGS } from '@/store/db';
import type { BehaviorSettings as BehaviorSettingsType } from '@/types';

const SPEED_PRESETS: { value: BehaviorSettingsType['speedPreset']; label: string; description: string }[] = [
  {
    value: 'cautious',
    label: 'Cautious',
    description: 'Slowest, most human-like. Longer delays, more breaks. Safest against detection.',
  },
  {
    value: 'normal',
    label: 'Normal',
    description: 'Balanced speed and safety. Good for most use cases.',
  },
  {
    value: 'aggressive',
    label: 'Aggressive',
    description: 'Faster processing. Higher risk of detection. Use at your own risk.',
  },
];

export function BehaviorSettings() {
  const [settings, setSettings] = useState<BehaviorSettingsType>(DEFAULT_BEHAVIOR_SETTINGS);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    const profile = await profileStore.get();
    setSettings(profile.behaviorSettings);
  };

  const save = async () => {
    await profileStore.update({ behaviorSettings: settings });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const applyPreset = (preset: BehaviorSettingsType['speedPreset']) => {
    switch (preset) {
      case 'cautious':
        setSettings({
          ...settings,
          speedPreset: 'cautious',
          linkedinDailyViewLimit: 30,
          linkedinDailyApplyLimit: 5,
          indeedDailyViewLimit: 50,
          indeedDailyApplyLimit: 8,
          breakFrequency: 8,
          sessionTimeLimit: 45,
        });
        break;
      case 'normal':
        setSettings({
          ...settings,
          speedPreset: 'normal',
          linkedinDailyViewLimit: 50,
          linkedinDailyApplyLimit: 10,
          indeedDailyViewLimit: 80,
          indeedDailyApplyLimit: 15,
          breakFrequency: 15,
          sessionTimeLimit: 60,
        });
        break;
      case 'aggressive':
        setSettings({
          ...settings,
          speedPreset: 'aggressive',
          linkedinDailyViewLimit: 80,
          linkedinDailyApplyLimit: 20,
          indeedDailyViewLimit: 120,
          indeedDailyApplyLimit: 25,
          breakFrequency: 25,
          sessionTimeLimit: 90,
        });
        break;
    }
  };

  return (
    <div className="p-4 space-y-4">
      <div>
        <h2 className="text-base font-semibold mb-1">Behavior Settings</h2>
        <p className="text-xs text-[var(--color-text-secondary)]">
          Configure how the extension behaves on job boards to mimic natural human browsing.
        </p>
      </div>

      {/* Speed Preset */}
      <div className="space-y-2">
        <label className="block text-sm font-medium">Speed Preset</label>
        <div className="space-y-2">
          {SPEED_PRESETS.map((preset) => (
            <button
              key={preset.value}
              onClick={() => applyPreset(preset.value)}
              className={`w-full text-left p-3 rounded-lg border-2 transition-colors cursor-pointer ${
                settings.speedPreset === preset.value
                  ? 'border-[var(--color-primary)] bg-[var(--color-primary-light)]'
                  : 'border-[var(--color-border)] hover:border-gray-300'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className={`w-3 h-3 rounded-full ${
                  preset.value === 'cautious' ? 'bg-green-500' :
                  preset.value === 'normal' ? 'bg-yellow-500' : 'bg-red-500'
                }`} />
                <span className="text-sm font-medium">{preset.label}</span>
              </div>
              <p className="text-xs text-[var(--color-text-secondary)] mt-1 ml-5">
                {preset.description}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* Daily Limits */}
      <div className="space-y-3">
        <div>
          <label className="block text-sm font-medium">Daily Limits</label>
          <p className="text-xs text-[var(--color-text-secondary)]">
            Max jobs to scrape and applications to submit per day per platform. Keeps activity under detection thresholds.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {/* LinkedIn */}
          <div className="p-2.5 bg-blue-50 rounded-lg border border-blue-200">
            <p className="text-xs font-semibold text-blue-700 mb-2">LinkedIn</p>
            <NumberInput
              label="Max job scrapes"
              value={settings.linkedinDailyViewLimit}
              onChange={(val) => setSettings({ ...settings, linkedinDailyViewLimit: val })}
              min={10}
              max={200}
            />
            <NumberInput
              label="Max applications"
              value={settings.linkedinDailyApplyLimit}
              onChange={(val) => setSettings({ ...settings, linkedinDailyApplyLimit: val })}
              min={1}
              max={50}
            />
          </div>

          {/* Indeed */}
          <div className="p-2.5 bg-purple-50 rounded-lg border border-purple-200">
            <p className="text-xs font-semibold text-purple-700 mb-2">Indeed</p>
            <NumberInput
              label="Max job scrapes"
              value={settings.indeedDailyViewLimit}
              onChange={(val) => setSettings({ ...settings, indeedDailyViewLimit: val })}
              min={10}
              max={200}
            />
            <NumberInput
              label="Max applications"
              value={settings.indeedDailyApplyLimit}
              onChange={(val) => setSettings({ ...settings, indeedDailyApplyLimit: val })}
              min={1}
              max={50}
            />
          </div>
        </div>
      </div>

      {/* Break Frequency */}
      <div className="space-y-1">
        <label className="block text-sm font-medium">
          Break every {settings.breakFrequency} actions
        </label>
        <p className="text-xs text-[var(--color-text-secondary)]">
          How often to take a short pause (simulates checking phone, thinking)
        </p>
        <input
          type="range"
          min="5"
          max="40"
          value={settings.breakFrequency}
          onChange={(e) => setSettings({ ...settings, breakFrequency: parseInt(e.target.value) })}
          className="w-full accent-[var(--color-primary)]"
        />
        <div className="flex justify-between text-xs text-[var(--color-text-secondary)]">
          <span>5 (frequent)</span>
          <span>40 (infrequent)</span>
        </div>
      </div>

      {/* Session Time Limit */}
      <div className="space-y-1">
        <label className="block text-sm font-medium">
          Session time limit: {settings.sessionTimeLimit} minutes
        </label>
        <p className="text-xs text-[var(--color-text-secondary)]">
          Maximum continuous browsing time before mandatory cool-down
        </p>
        <input
          type="range"
          min="15"
          max="120"
          step="15"
          value={settings.sessionTimeLimit}
          onChange={(e) => setSettings({ ...settings, sessionTimeLimit: parseInt(e.target.value) })}
          className="w-full accent-[var(--color-primary)]"
        />
        <div className="flex justify-between text-xs text-[var(--color-text-secondary)]">
          <span>15 min</span>
          <span>120 min</span>
        </div>
      </div>

      {/* Auto-pause toggle */}
      <label className="flex items-center justify-between cursor-pointer p-3 bg-gray-50 rounded-lg border border-[var(--color-border)]">
        <div>
          <p className="text-sm font-medium">Auto-pause on detection</p>
          <p className="text-xs text-[var(--color-text-secondary)]">
            Automatically stop when a CAPTCHA or rate limit is detected
          </p>
        </div>
        <input
          type="checkbox"
          checked={settings.autoPauseOnDetection}
          onChange={(e) => setSettings({ ...settings, autoPauseOnDetection: e.target.checked })}
          className="w-5 h-5 accent-[var(--color-primary)]"
        />
      </label>

      {/* Save Button */}
      <button
        onClick={save}
        className="w-full px-4 py-2.5 bg-[var(--color-primary)] text-white rounded-lg text-sm font-medium hover:bg-[var(--color-primary-hover)] cursor-pointer transition-colors"
      >
        {saved ? '✓ Saved!' : 'Save Behavior Settings'}
      </button>
    </div>
  );
}

interface NumberInputProps {
  label: string;
  value: number;
  onChange: (val: number) => void;
  min: number;
  max: number;
}

function NumberInput({ label, value, onChange, min, max }: NumberInputProps) {
  return (
    <div className="flex items-center justify-between mb-1.5">
      <span className="text-xs">{label}</span>
      <input
        type="number"
        value={value}
        onChange={(e) => {
          const val = parseInt(e.target.value) || min;
          onChange(Math.min(max, Math.max(min, val)));
        }}
        min={min}
        max={max}
        className="w-16 px-2 py-1 border border-gray-300 rounded text-xs text-center focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)]"
      />
    </div>
  );
}
