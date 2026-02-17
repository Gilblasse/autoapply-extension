import Dexie, { type Table } from 'dexie';
import type {
  UserProfile,
  DiscoveredJob,
  GeneratedApplication,
  FieldMemory,
  DailyUsage,
  WorkType,
  ExperienceLevel,
  JobType,
} from '@/types';

export class AutoApplyDatabase extends Dexie {
  profile!: Table<UserProfile, number>;
  jobs!: Table<DiscoveredJob, number>;
  applications!: Table<GeneratedApplication, number>;
  fieldMemories!: Table<FieldMemory, number>;
  dailyUsage!: Table<DailyUsage, number>;

  constructor() {
    super('AutoApplyDB');

    this.version(1).stores({
      profile: '++id',
      jobs: '++id, title, company, source, matchScore, status, discoveredAt',
      applications: '++id, jobId, status, createdAt',
      fieldMemories: '++id, &fieldIdentifier, lastUpdated',
      dailyUsage: '++id, [date+platform]',
    });

    // v2: Add url index to jobs for deduplication lookups
    this.version(2).stores({
      profile: '++id',
      jobs: '++id, title, company, source, matchScore, status, discoveredAt, url',
      applications: '++id, jobId, status, createdAt',
      fieldMemories: '++id, &fieldIdentifier, lastUpdated',
      dailyUsage: '++id, [date+platform]',
    });
  }
}

export const db = new AutoApplyDatabase();

// ===== Default Values =====

export const DEFAULT_JOB_FILTERS = {
  location: '',
  workType: [] as WorkType[],
  salaryMin: 0,
  salaryMax: 0,
  experienceLevel: [] as ExperienceLevel[],
  datePosted: 'any' as const,
  jobType: [] as JobType[],
  industry: [] as string[],
  excludedTechnologies: [] as string[],
};

export const DEFAULT_EEO_DATA = {
  gender: '',
  raceEthnicity: '',
  veteranStatus: '',
  disabilityStatus: '',
  authorizedToWork: true,
  sponsorshipNeeded: false,
};

export const DEFAULT_ABOUT_ME = {
  professionalSummary: '',
  careerGoals: '',
  workStyleValues: '',
  salaryExpectations: '',
  noticePeriod: '',
  additionalContext: '',
  commonQA: [],
};

export const DEFAULT_BEHAVIOR_SETTINGS = {
  speedPreset: 'normal' as const,
  linkedinDailyViewLimit: 50,
  linkedinDailyApplyLimit: 10,
  indeedDailyViewLimit: 80,
  indeedDailyApplyLimit: 15,
  breakFrequency: 15,
  autoPauseOnDetection: true,
  sessionTimeLimit: 60,
};

export const DEFAULT_PROFILE: Omit<UserProfile, 'id'> = {
  resumeRaw: '',
  resumeStructured: null,
  resumeFileName: '',
  preferredTitles: [],
  excludedCompanies: [],
  excludedTitles: [],
  jobFilters: DEFAULT_JOB_FILTERS,
  eeoData: DEFAULT_EEO_DATA,
  aboutMe: DEFAULT_ABOUT_ME,
  matchThreshold: 70,
  maxApplications: 10,
  behaviorSettings: DEFAULT_BEHAVIOR_SETTINGS,
  createdAt: Date.now(),
  updatedAt: Date.now(),
};
