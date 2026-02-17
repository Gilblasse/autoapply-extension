/**
 * Form Filler Service
 *
 * Orchestrates the form-filling process for job applications.
 * Coordinates between content scripts, field memory, EEO data,
 * profile data, and AI-generated answers.
 */

import { profileStore } from '@/store/profileStore';
import { fieldMemoryStore } from '@/store/fieldMemoryStore';
import { answerFormQuestion } from './aiGenerator';
import { normalizeFieldLabel, isEEOField, isPersonalField } from '@/utils/fieldNormalizer';
import type { FormField, StructuredResume, EEOData } from '@/types';

/**
 * Resolve the value for a form field using the priority chain:
 * 1. Field Memory (user's previous edits)
 * 2. EEO Profile (for EEO-related fields)
 * 3. Personal Info from Resume (name, email, phone, etc.)
 * 4. AI-Generated Answer (for unknown/free-text fields)
 */
export async function resolveFieldValue(field: FormField): Promise<string> {
  const profile = await profileStore.get();

  // Priority 1: Field Memory
  const memorizedValue = await fieldMemoryStore.lookup(field.label);
  if (memorizedValue !== null) {
    return memorizedValue;
  }

  // Priority 2: EEO Profile
  if (isEEOField(field.label)) {
    return resolveEEOField(field.label, profile.eeoData);
  }

  // Priority 3: Personal Info from Resume
  if (isPersonalField(field.label) && profile.resumeStructured) {
    const personalValue = resolvePersonalField(field.label, profile.resumeStructured);
    if (personalValue) return personalValue;
  }

  // Priority 4: AI-Generated Answer
  if (field.type === 'textarea' || field.category === 'question') {
    try {
      return await answerFormQuestion(field.label);
    } catch (error) {
      console.error('[AutoApply] AI answer generation failed:', error);
      return '';
    }
  }

  return '';
}

/**
 * Resolve a personal info field from the structured resume.
 */
function resolvePersonalField(label: string, resume: StructuredResume): string {
  const normalized = normalizeFieldLabel(label);

  const mapping: Record<string, string> = {
    first_name: resume.name.split(' ')[0] || '',
    last_name: resume.name.split(' ').slice(1).join(' ') || '',
    full_name: resume.name,
    email: resume.email,
    phone: resume.phone,
    city: resume.location.split(',')[0]?.trim() || '',
    state: resume.location.split(',')[1]?.trim() || '',
    linkedin_url: resume.linkedinUrl,
    website_url: resume.portfolioUrl,
    github_url: '', // Not in standard resume structure
    address: resume.location,
  };

  return mapping[normalized] || '';
}

/**
 * Resolve an EEO field from the user's EEO profile.
 */
function resolveEEOField(label: string, eeo: EEOData): string {
  const normalized = normalizeFieldLabel(label);

  const mapping: Record<string, string> = {
    eeo_gender: eeo.gender,
    eeo_race: eeo.raceEthnicity,
    eeo_veteran: eeo.veteranStatus,
    eeo_disability: eeo.disabilityStatus,
    work_authorization: eeo.authorizedToWork ? 'Yes' : 'No',
    sponsorship_needed: eeo.sponsorshipNeeded ? 'Yes' : 'No',
  };

  return mapping[normalized] || '';
}

/**
 * Resolve values for all fields in a form.
 * Returns the fields array with values populated.
 */
export async function resolveAllFields(fields: FormField[]): Promise<FormField[]> {
  const resolvedFields: FormField[] = [];

  for (const field of fields) {
    const value = await resolveFieldValue(field);
    resolvedFields.push({ ...field, value });
  }

  return resolvedFields;
}
