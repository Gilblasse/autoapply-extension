import { useState } from 'react';
import { Dashboard } from './pages/Dashboard';
import { ResumeUpload } from './pages/ResumeUpload';
import { JobPreferences } from './pages/JobPreferences';
import { JobFilters } from './pages/JobFilters';
import { EEOProfile } from './pages/EEOProfile';
import { AboutMe } from './pages/AboutMe';
import { FieldMemoryPage } from './pages/FieldMemory';
import { ApiSettings } from './pages/ApiSettings';
import { BehaviorSettings } from './pages/BehaviorSettings';

type TabId = 'dashboard' | 'resume' | 'preferences' | 'filters' | 'eeo' | 'about' | 'memory' | 'behavior' | 'api';

interface Tab {
  id: TabId;
  label: string;
  icon: string;
}

const TABS: Tab[] = [
  { id: 'dashboard', label: 'Home', icon: '🏠' },
  { id: 'resume', label: 'Resume', icon: '📄' },
  { id: 'preferences', label: 'Job Prefs', icon: '🎯' },
  { id: 'filters', label: 'Filters', icon: '🔍' },
  { id: 'eeo', label: 'EEO', icon: '📋' },
  { id: 'about', label: 'About Me', icon: '👤' },
  { id: 'memory', label: 'Memory', icon: '🧠' },
  { id: 'behavior', label: 'Behavior', icon: '🤖' },
  { id: 'api', label: 'API', icon: '🔑' },
];

export function Popup() {
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');

  const openSidePanel = async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id) {
        await chrome.sidePanel.open({ tabId: tab.id });
      }
    } catch (err) {
      console.error('[AutoApply:Popup] Failed to open side panel:', err);
    }
  };

  return (
    <div className="popup-container flex flex-col bg-[var(--color-bg)]">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-[var(--color-primary)] text-white">
        <div className="flex items-center gap-2">
          <span className="text-lg font-bold">AutoApply</span>
          <span className="text-xs opacity-75 bg-white/20 px-2 py-0.5 rounded-full">v1.0</span>
        </div>
        <button
          onClick={openSidePanel}
          className="text-xs bg-white/20 hover:bg-white/30 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
        >
          Open Queue →
        </button>
      </div>

      {/* Tab Navigation */}
      <div className="flex overflow-x-auto border-b border-[var(--color-border)] bg-[var(--color-surface)]">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex flex-col items-center px-3 py-2 min-w-[60px] text-xs transition-colors cursor-pointer border-b-2 ${
              activeTab === tab.id
                ? 'border-[var(--color-primary)] text-[var(--color-primary)] bg-[var(--color-primary-light)]'
                : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text)] hover:bg-gray-50'
            }`}
          >
            <span className="text-base mb-0.5">{tab.icon}</span>
            <span className="whitespace-nowrap">{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto">
        {activeTab === 'dashboard' && <Dashboard onNavigateTab={(id) => setActiveTab(id as TabId)} />}
        {activeTab === 'resume' && <ResumeUpload />}
        {activeTab === 'preferences' && <JobPreferences />}
        {activeTab === 'filters' && <JobFilters />}
        {activeTab === 'eeo' && <EEOProfile />}
        {activeTab === 'about' && <AboutMe />}
        {activeTab === 'memory' && <FieldMemoryPage />}
        {activeTab === 'behavior' && <BehaviorSettings />}
        {activeTab === 'api' && <ApiSettings />}
      </div>
    </div>
  );
}
