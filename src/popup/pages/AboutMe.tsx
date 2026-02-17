import { useState, useEffect } from 'react';
import { profileStore } from '@/store/profileStore';
import { DEFAULT_ABOUT_ME } from '@/store/db';
import type { AboutMe as AboutMeType } from '@/types';

export function AboutMe() {
  const [aboutMe, setAboutMe] = useState<AboutMeType>(DEFAULT_ABOUT_ME);
  const [saved, setSaved] = useState(false);
  const [newQuestion, setNewQuestion] = useState('');
  const [newAnswer, setNewAnswer] = useState('');

  useEffect(() => {
    loadAboutMe();
  }, []);

  const loadAboutMe = async () => {
    const profile = await profileStore.get();
    setAboutMe(profile.aboutMe);
  };

  const save = async () => {
    await profileStore.update({ aboutMe });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const addQA = () => {
    if (!newQuestion.trim() || !newAnswer.trim()) return;
    setAboutMe({
      ...aboutMe,
      commonQA: [
        ...aboutMe.commonQA,
        { question: newQuestion.trim(), answer: newAnswer.trim() },
      ],
    });
    setNewQuestion('');
    setNewAnswer('');
  };

  const removeQA = (index: number) => {
    setAboutMe({
      ...aboutMe,
      commonQA: aboutMe.commonQA.filter((_, i) => i !== index),
    });
  };

  const updateField = (key: keyof AboutMeType, value: string) => {
    setAboutMe({ ...aboutMe, [key]: value });
  };

  return (
    <div className="p-4 space-y-4">
      <div>
        <h2 className="text-base font-semibold mb-1">About Me</h2>
        <p className="text-xs text-[var(--color-text-secondary)]">
          This information helps the AI generate better cover letters, answer application questions,
          and tailor your resume. The more detail you provide, the better the results.
        </p>
      </div>

      {/* Professional Summary */}
      <TextAreaField
        label="Professional Summary / Elevator Pitch"
        description="A brief overview of who you are professionally"
        value={aboutMe.professionalSummary}
        onChange={(val) => updateField('professionalSummary', val)}
        placeholder="I'm a full-stack developer with 5 years of experience building scalable web applications..."
        rows={3}
      />

      {/* Career Goals */}
      <TextAreaField
        label="Career Goals"
        description="What you're looking for in your next role"
        value={aboutMe.careerGoals}
        onChange={(val) => updateField('careerGoals', val)}
        placeholder="I want to transition into a senior engineering role where I can mentor junior developers..."
        rows={2}
      />

      {/* Work Style & Values */}
      <TextAreaField
        label="Work Style & Values"
        description="Your preferred work environment and what matters to you"
        value={aboutMe.workStyleValues}
        onChange={(val) => updateField('workStyleValues', val)}
        placeholder="I thrive in collaborative environments with a strong engineering culture..."
        rows={2}
      />

      {/* Salary Expectations */}
      <InputField
        label="Salary Expectations"
        value={aboutMe.salaryExpectations}
        onChange={(val) => updateField('salaryExpectations', val)}
        placeholder="e.g., $120k-$150k base + equity"
      />

      {/* Notice Period */}
      <InputField
        label="Notice Period / Availability"
        value={aboutMe.noticePeriod}
        onChange={(val) => updateField('noticePeriod', val)}
        placeholder="e.g., 2 weeks notice, available immediately"
      />

      {/* Additional Context */}
      <TextAreaField
        label="Additional Context"
        description="Anything else the AI should know when generating applications"
        value={aboutMe.additionalContext}
        onChange={(val) => updateField('additionalContext', val)}
        placeholder="I'm relocating to Austin in March. I have a security clearance..."
        rows={2}
      />

      {/* Common Q&A */}
      <div className="space-y-2">
        <label className="block text-sm font-medium">Common Q&A</label>
        <p className="text-xs text-[var(--color-text-secondary)]">
          Pre-answer common application questions so the AI uses your preferred responses
        </p>

        {/* Existing Q&As */}
        {aboutMe.commonQA.length > 0 && (
          <div className="space-y-2">
            {aboutMe.commonQA.map((qa, index) => (
              <div
                key={index}
                className="bg-gray-50 p-2.5 rounded-lg border border-[var(--color-border)] relative"
              >
                <button
                  onClick={() => removeQA(index)}
                  className="absolute top-1 right-2 text-[var(--color-text-secondary)] hover:text-red-500 cursor-pointer text-sm"
                >
                  ×
                </button>
                <p className="text-xs font-medium text-[var(--color-text)] mb-1">Q: {qa.question}</p>
                <p className="text-xs text-[var(--color-text-secondary)]">A: {qa.answer}</p>
              </div>
            ))}
          </div>
        )}

        {/* Add new Q&A */}
        <div className="space-y-1.5 p-2.5 border border-dashed border-[var(--color-border)] rounded-lg">
          <input
            type="text"
            value={newQuestion}
            onChange={(e) => setNewQuestion(e.target.value)}
            placeholder="Question: e.g., Why are you leaving your current role?"
            className="w-full px-3 py-1.5 border border-[var(--color-border)] rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
          />
          <textarea
            value={newAnswer}
            onChange={(e) => setNewAnswer(e.target.value)}
            placeholder="Your preferred answer..."
            rows={2}
            className="w-full px-3 py-1.5 border border-[var(--color-border)] rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] resize-none"
          />
          <button
            onClick={addQA}
            disabled={!newQuestion.trim() || !newAnswer.trim()}
            className="w-full px-3 py-1.5 bg-gray-100 text-[var(--color-text-secondary)] rounded-lg text-xs font-medium hover:bg-gray-200 disabled:opacity-50 cursor-pointer transition-colors"
          >
            + Add Q&A
          </button>
        </div>
      </div>

      {/* Save Button */}
      <button
        onClick={save}
        className="w-full px-4 py-2.5 bg-[var(--color-primary)] text-white rounded-lg text-sm font-medium hover:bg-[var(--color-primary-hover)] cursor-pointer transition-colors"
      >
        {saved ? '✓ Saved!' : 'Save About Me'}
      </button>
    </div>
  );
}

interface TextAreaFieldProps {
  label: string;
  description?: string;
  value: string;
  onChange: (val: string) => void;
  placeholder: string;
  rows?: number;
}

function TextAreaField({ label, description, value, onChange, placeholder, rows = 3 }: TextAreaFieldProps) {
  return (
    <div className="space-y-1">
      <label className="block text-sm font-medium">{label}</label>
      {description && (
        <p className="text-xs text-[var(--color-text-secondary)]">{description}</p>
      )}
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={rows}
        className="w-full px-3 py-2 border border-[var(--color-border)] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] resize-none"
      />
    </div>
  );
}

interface InputFieldProps {
  label: string;
  value: string;
  onChange: (val: string) => void;
  placeholder: string;
}

function InputField({ label, value, onChange, placeholder }: InputFieldProps) {
  return (
    <div className="space-y-1">
      <label className="block text-sm font-medium">{label}</label>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full px-3 py-2 border border-[var(--color-border)] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
      />
    </div>
  );
}
