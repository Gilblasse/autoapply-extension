// ===== User Profile Types =====

export interface UserProfile {
  id?: number;
  resumeRaw: string;
  resumeStructured: StructuredResume | null;
  resumeFileName: string;
  preferredTitles: string[];
  excludedCompanies: string[];
  excludedTitles: string[];
  jobFilters: JobFilters;
  eeoData: EEOData;
  aboutMe: AboutMe;
  matchThreshold: number;
  maxApplications: number;
  behaviorSettings: BehaviorSettings;
  createdAt: number;
  updatedAt: number;
}

export interface StructuredResume {
  name: string;
  email: string;
  phone: string;
  location: string;
  linkedinUrl: string;
  portfolioUrl: string;
  summary: string;
  experience: WorkExperience[];
  education: Education[];
  skills: Skills;
  certifications: Certification[];
  projects: Project[];
  languages: Language[];
}

export interface WorkExperience {
  company: string;
  title: string;
  location: string;
  startDate: string;
  endDate: string;
  current: boolean;
  bullets: string[];
}

export interface Education {
  institution: string;
  degree: string;
  field: string;
  startDate: string;
  endDate: string;
  gpa: string;
  honors: string[];
}

export interface Skills {
  technical: string[];
  soft: string[];
  tools: string[];
  frameworks: string[];
  other: string[];
}

export interface Certification {
  name: string;
  issuer: string;
  date: string;
  expiryDate: string;
}

export interface Project {
  name: string;
  description: string;
  technologies: string[];
  url: string;
}

export interface Language {
  name: string;
  proficiency: 'native' | 'fluent' | 'professional' | 'conversational' | 'basic';
}

// ===== Job Filter Types =====

export interface JobFilters {
  location: string;
  workType: WorkType[];
  salaryMin: number;
  salaryMax: number;
  experienceLevel: ExperienceLevel[];
  datePosted: DatePosted;
  jobType: JobType[];
  industry: string[];
  excludedTechnologies: string[];
}

export type WorkType = 'remote' | 'hybrid' | 'on-site';
export type ExperienceLevel = 'entry' | 'mid' | 'senior' | 'executive';
export type DatePosted = '24h' | 'week' | 'month' | 'any';
export type JobType = 'full-time' | 'part-time' | 'contract' | 'internship' | 'temporary';

// ===== EEO Types =====

export interface EEOData {
  gender: string;
  raceEthnicity: string;
  veteranStatus: string;
  disabilityStatus: string;
  authorizedToWork: boolean;
  sponsorshipNeeded: boolean;
}

// ===== About Me Types =====

export interface AboutMe {
  professionalSummary: string;
  careerGoals: string;
  workStyleValues: string;
  salaryExpectations: string;
  noticePeriod: string;
  additionalContext: string;
  commonQA: CommonQA[];
}

export interface CommonQA {
  question: string;
  answer: string;
}

// ===== Behavior Settings Types =====

export interface BehaviorSettings {
  speedPreset: 'cautious' | 'normal' | 'aggressive';
  linkedinDailyViewLimit: number;
  linkedinDailyApplyLimit: number;
  indeedDailyViewLimit: number;
  indeedDailyApplyLimit: number;
  breakFrequency: number; // actions between breaks
  autoPauseOnDetection: boolean;
  sessionTimeLimit: number; // minutes
}

// ===== Job Types =====

export type JobSource = 'linkedin' | 'indeed';

export type JobStatus =
  | 'discovered'
  | 'generating'
  | 'filling'
  | 'ready'
  | 'reviewed'
  | 'submitted'
  | 'skipped'
  | 'error';

export interface DiscoveredJob {
  id?: number;
  title: string;
  company: string;
  location: string;
  description: string;
  url: string;
  source: JobSource;
  matchScore: number;
  postedDate: string;
  salary: string;
  discoveredAt: number;
  status: JobStatus;
  errorMessage?: string;
}

// ===== Application Types =====

export type ApplicationStatus =
  | 'pending_review'
  | 'approved'
  | 'submitted'
  | 'skipped';

export interface GeneratedApplication {
  id?: number;
  jobId: number;
  tailoredResume: StructuredResume;
  resumeHtml: string;
  coverLetter: string;
  filledFields: FormField[];
  aiAnswers: QAField[];
  status: ApplicationStatus;
  createdAt: number;
  reviewedAt?: number;
}

export interface FormField {
  fieldId: string;
  label: string;
  type: 'text' | 'textarea' | 'select' | 'radio' | 'checkbox' | 'file' | 'email' | 'tel' | 'number' | 'url';
  value: string;
  options?: string[];
  required: boolean;
  category: 'personal' | 'experience' | 'education' | 'eeo' | 'question' | 'other';
}

export interface QAField {
  question: string;
  answer: string;
  fieldId: string;
}

// ===== Field Memory Types =====

export interface FieldMemory {
  id?: number;
  fieldIdentifier: string;
  value: string;
  source: string;
  lastUpdated: number;
}

// ===== Rate Limiting Types =====

export interface DailyUsage {
  id?: number;
  date: string; // YYYY-MM-DD
  platform: JobSource;
  jobViews: number;
  applications: number;
}

// ===== Session Types =====

export interface SessionStats {
  startTime: number;
  actionCount: number;
  jobsViewed: number;
  applicationsStarted: number;
  lastActionTime: number;
  breaksTaken: number;
  platform: JobSource;
}

// ===== Action Scheduler Types =====

export type ActionType = 'click' | 'type' | 'scroll' | 'navigate' | 'wait' | 'hover' | 'select' | 'upload';

export interface ScheduledAction {
  type: ActionType;
  target?: Element | null;
  value?: string;
  options?: {
    scrollDirection?: 'up' | 'down';
    scrollAmount?: number;
    clickOffset?: { x: number; y: number };
    selectValue?: string;
  };
  priority: number;
  description?: string;
}

// ===== Activity Log & Discovery Status Types =====

export type ActivityEventType =
  | 'discovery_started'
  | 'discovery_stopped'
  | 'jobs_found'
  | 'job_matched'
  | 'generation_started'
  | 'generation_complete'
  | 'application_ready'
  | 'application_submitted'
  | 'rate_limit_warning'
  | 'detection_warning'
  | 'error'
  | 'break_taken';

export interface ActivityEvent {
  id: string;
  type: ActivityEventType;
  message: string;
  timestamp: number;
  platform?: JobSource;
  metadata?: Record<string, unknown>;
}

export type DiscoveryPhase =
  | 'idle'
  | 'discovering'
  | 'matching'
  | 'generating'
  | 'paused'
  | 'error';

export interface DiscoveryStatus {
  phase: DiscoveryPhase;
  isRunning: boolean;
  totalFound: number;
  totalMatched: number;
  targetCount: number;
  activeTabs: number;
  startedAt: number | null;
  errorMessage?: string;
}

// ===== Message Types (Chrome Extension Messaging) =====

export type MessageType =
  | 'START_DISCOVERY'
  | 'STOP_DISCOVERY'
  | 'DISCOVERY_PROGRESS'
  | 'JOB_FOUND'
  | 'START_APPLICATION'
  | 'APPLICATION_READY'
  | 'APPLICATION_ERROR'
  | 'FILL_FORM'
  | 'FORM_FILLED'
  | 'GET_PROFILE'
  | 'GET_JOBS'
  | 'GET_APPLICATIONS'
  | 'UPDATE_JOB_STATUS'
  | 'UPDATE_APPLICATION_STATUS'
  | 'RATE_LIMIT_WARNING'
  | 'DETECTION_WARNING'
  | 'PAUSE_ALL'
  | 'RESUME_ALL'
  | 'OPEN_SIDE_PANEL'
  | 'PARSE_RESUME'
  | 'VALIDATE_API_KEY'
  | 'OPENROUTER_OAUTH'
  | 'CALL_AI'
  | 'GET_DISCOVERY_STATUS'
  | 'GET_ACTIVITY_LOG'
  | 'ACTIVITY_EVENT'
  | 'STATUS_UPDATE'
  | 'CLEAR_ACTIVITY_LOG'
  | 'DISCOVER_LINKEDIN_JOBS'
  | 'DISCOVER_INDEED_JOBS'
  | 'FILL_LINKEDIN_APPLICATION'
  | 'FILL_INDEED_APPLICATION'
  | 'GENERATE_APPLICATIONS';

export interface ExtensionMessage {
  type: MessageType;
  payload?: unknown;
}

// ===== API Settings =====

export type ApiProvider = 'openai' | 'openrouter';

export interface ApiSettings {
  provider: ApiProvider;
  apiKey: string;
  isValid: boolean;
  lastValidated: number;
}
