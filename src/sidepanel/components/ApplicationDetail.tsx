import { useState } from 'react';
import type { GeneratedApplication, DiscoveredJob } from '@/types';
import { applicationStore } from '@/store/applicationStore';
import { fieldMemoryStore } from '@/store/fieldMemoryStore';

interface ApplicationDetailProps {
  application: GeneratedApplication;
  job: DiscoveredJob;
  onApprove: () => void;
  onSkip: () => void;
  onClose: () => void;
  onReload: () => void;
}

type DetailTab = 'overview' | 'resume' | 'cover' | 'fields';

export function ApplicationDetail({
  application,
  job,
  onApprove,
  onSkip,
  onClose,
  onReload,
}: ApplicationDetailProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [editingField, setEditingField] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [coverLetter, setCoverLetter] = useState(application.coverLetter);
  const [coverEdited, setCoverEdited] = useState(false);

  const tabs: { id: DetailTab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'resume', label: 'Resume' },
    { id: 'cover', label: 'Cover Letter' },
    { id: 'fields', label: 'Fields' },
  ];

  const handleFieldEdit = async (fieldId: string, newValue: string, label: string) => {
    // Update in the application
    const updatedFields = application.filledFields.map((f) =>
      f.fieldId === fieldId ? { ...f, value: newValue } : f
    );
    await applicationStore.update(application.id!, { filledFields: updatedFields });

    // Save to field memory
    await fieldMemoryStore.save(label, newValue, job.source);

    setEditingField(null);
    setEditValue('');
    onReload();
  };

  const handleCoverLetterSave = async () => {
    await applicationStore.update(application.id!, { coverLetter });
    setCoverEdited(false);
    onReload();
  };

  return (
    <div className="border-t border-[var(--color-border)]">
      {/* Detail tabs */}
      <div className="flex border-b border-[var(--color-border)] bg-gray-50">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex-1 py-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
              activeTab === tab.id
                ? 'text-[var(--color-primary)] border-b-2 border-[var(--color-primary)] bg-white'
                : 'text-[var(--color-text-secondary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="p-3 max-h-80 overflow-y-auto">
        {/* Overview */}
        {activeTab === 'overview' && (
          <div className="space-y-2 text-xs">
            <div>
              <p className="font-medium text-[var(--color-text)]">{job.title}</p>
              <p className="text-[var(--color-text-secondary)]">{job.company} · {job.location}</p>
            </div>
            <div className="bg-gray-50 p-2 rounded-lg">
              <p className="font-medium mb-1">Job Description</p>
              <p className="text-[var(--color-text-secondary)] line-clamp-6">
                {job.description?.substring(0, 500)}
                {(job.description?.length || 0) > 500 ? '...' : ''}
              </p>
            </div>
            <div className="flex gap-2">
              <span className="text-[10px] px-2 py-1 bg-blue-50 text-blue-700 rounded">
                Match: {job.matchScore}%
              </span>
              <span className="text-[10px] px-2 py-1 bg-gray-100 text-gray-600 rounded">
                {job.source === 'linkedin' ? 'LinkedIn' : 'Indeed'}
              </span>
              {job.salary && (
                <span className="text-[10px] px-2 py-1 bg-green-50 text-green-700 rounded">
                  {job.salary}
                </span>
              )}
            </div>
            <a
              href={job.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block text-[var(--color-primary)] hover:underline text-[11px]"
            >
              View Original Posting →
            </a>
          </div>
        )}

        {/* Resume */}
        {activeTab === 'resume' && (
          <div className="space-y-2 text-xs">
            <p className="text-[var(--color-text-secondary)]">
              Tailored resume for this position:
            </p>
            {application.tailoredResume ? (
              <div className="space-y-2">
                <div className="bg-gray-50 p-2 rounded-lg">
                  <p className="font-medium">{application.tailoredResume.name}</p>
                  <p className="text-[var(--color-text-secondary)]">
                    {application.tailoredResume.email} · {application.tailoredResume.phone}
                  </p>
                </div>
                {application.tailoredResume.summary && (
                  <div className="bg-gray-50 p-2 rounded-lg">
                    <p className="font-medium mb-1">Summary</p>
                    <p className="text-[var(--color-text-secondary)]">
                      {application.tailoredResume.summary}
                    </p>
                  </div>
                )}
                {application.tailoredResume.experience?.map((exp, i) => (
                  <div key={i} className="bg-gray-50 p-2 rounded-lg">
                    <p className="font-medium">{exp.title}</p>
                    <p className="text-[var(--color-text-secondary)]">
                      {exp.company} · {exp.startDate} - {exp.current ? 'Present' : exp.endDate}
                    </p>
                    <ul className="list-disc list-inside mt-1 text-[var(--color-text-secondary)]">
                      {exp.bullets?.slice(0, 3).map((b, j) => (
                        <li key={j}>{b}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[var(--color-text-secondary)] italic">No tailored resume generated yet</p>
            )}
          </div>
        )}

        {/* Cover Letter */}
        {activeTab === 'cover' && (
          <div className="space-y-2">
            <textarea
              value={coverLetter}
              onChange={(e) => { setCoverLetter(e.target.value); setCoverEdited(true); }}
              rows={12}
              className="w-full px-3 py-2 border border-[var(--color-border)] rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] resize-none"
              placeholder="Cover letter will appear here after AI generation..."
            />
            {coverEdited && (
              <button
                onClick={handleCoverLetterSave}
                className="w-full px-3 py-1.5 bg-[var(--color-primary)] text-white rounded-lg text-xs font-medium cursor-pointer"
              >
                Save Changes
              </button>
            )}
          </div>
        )}

        {/* Form Fields */}
        {activeTab === 'fields' && (
          <div className="space-y-1.5">
            {application.filledFields.length === 0 ? (
              <p className="text-xs text-[var(--color-text-secondary)] italic">
                No form fields captured yet
              </p>
            ) : (
              application.filledFields.map((field) => (
                <div
                  key={field.fieldId}
                  className="flex items-start gap-2 p-2 bg-gray-50 rounded-lg"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-[10px] font-medium text-[var(--color-text-secondary)] uppercase tracking-wide">
                      {field.label}
                      {field.required && <span className="text-red-400 ml-0.5">*</span>}
                    </p>
                    {editingField === field.fieldId ? (
                      <div className="flex gap-1 mt-1">
                        <input
                          type="text"
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          className="flex-1 px-2 py-1 border border-[var(--color-border)] rounded text-xs focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)]"
                          autoFocus
                        />
                        <button
                          onClick={() => handleFieldEdit(field.fieldId, editValue, field.label)}
                          className="px-2 py-1 bg-[var(--color-primary)] text-white rounded text-[10px] cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          onClick={() => setEditingField(null)}
                          className="px-2 py-1 bg-gray-200 rounded text-[10px] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs text-[var(--color-text)] truncate">{field.value || '—'}</p>
                    )}
                  </div>
                  {editingField !== field.fieldId && (
                    <button
                      onClick={() => { setEditingField(field.fieldId); setEditValue(field.value); }}
                      className="text-[10px] text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] cursor-pointer shrink-0"
                    >
                      ✏️
                    </button>
                  )}
                </div>
              ))
            )}

            {/* AI Q&A Answers */}
            {application.aiAnswers.length > 0 && (
              <>
                <div className="border-t border-[var(--color-border)] my-2" />
                <p className="text-[10px] font-semibold text-[var(--color-text-secondary)] uppercase tracking-wider">
                  AI-Answered Questions
                </p>
                {application.aiAnswers.map((qa, i) => (
                  <div key={i} className="p-2 bg-blue-50 rounded-lg">
                    <p className="text-[10px] font-medium text-blue-700">Q: {qa.question}</p>
                    <p className="text-xs text-blue-900 mt-0.5">{qa.answer}</p>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </div>

      {/* Actions */}
      {application.status === 'pending_review' && (
        <div className="flex border-t border-[var(--color-border)]">
          <button
            onClick={onApprove}
            className="flex-1 py-2.5 text-xs font-medium text-white bg-[var(--color-success)] hover:bg-green-600 cursor-pointer transition-colors"
          >
            ✓ Approve
          </button>
          <button
            onClick={onSkip}
            className="flex-1 py-2.5 text-xs font-medium text-[var(--color-text-secondary)] bg-gray-50 hover:bg-gray-100 cursor-pointer transition-colors"
          >
            Skip
          </button>
          <button
            onClick={onClose}
            className="flex-1 py-2.5 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-gray-50 cursor-pointer transition-colors"
          >
            Close
          </button>
        </div>
      )}

      {application.status !== 'pending_review' && (
        <div className="flex border-t border-[var(--color-border)]">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-gray-50 cursor-pointer transition-colors"
          >
            Close
          </button>
        </div>
      )}
    </div>
  );
}
