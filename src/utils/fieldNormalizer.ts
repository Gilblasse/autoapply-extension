/**
 * Normalizes form field labels for consistent matching across different job boards.
 * This allows the field memory system to recognize equivalent fields even when
 * different sites use different label text.
 */

const LABEL_MAPPINGS: Record<string, string> = {
  // Name variations
  'first name': 'first_name',
  'first_name': 'first_name',
  'firstname': 'first_name',
  'given name': 'first_name',
  'last name': 'last_name',
  'last_name': 'last_name',
  'lastname': 'last_name',
  'family name': 'last_name',
  'surname': 'last_name',
  'full name': 'full_name',
  'name': 'full_name',

  // Contact variations
  'email': 'email',
  'email address': 'email',
  'e-mail': 'email',
  'phone': 'phone',
  'phone number': 'phone',
  'telephone': 'phone',
  'mobile': 'phone',
  'mobile number': 'phone',
  'cell phone': 'phone',

  // Location variations
  'city': 'city',
  'state': 'state',
  'state/province': 'state',
  'zip': 'zip_code',
  'zip code': 'zip_code',
  'postal code': 'zip_code',
  'zipcode': 'zip_code',
  'country': 'country',
  'address': 'address',
  'street address': 'address',

  // Professional variations
  'linkedin': 'linkedin_url',
  'linkedin url': 'linkedin_url',
  'linkedin profile': 'linkedin_url',
  'website': 'website_url',
  'portfolio': 'website_url',
  'portfolio url': 'website_url',
  'personal website': 'website_url',
  'github': 'github_url',
  'github url': 'github_url',

  // Experience variations
  'years of experience': 'years_experience',
  'total experience': 'years_experience',
  'experience': 'years_experience',
  'current company': 'current_company',
  'current employer': 'current_company',
  'current title': 'current_title',
  'current job title': 'current_title',
  'current role': 'current_title',

  // Salary variations
  'salary': 'salary_expectation',
  'salary expectation': 'salary_expectation',
  'salary expectations': 'salary_expectation',
  'expected salary': 'salary_expectation',
  'desired salary': 'salary_expectation',
  'compensation': 'salary_expectation',

  // Availability variations
  'start date': 'start_date',
  'available start date': 'start_date',
  'earliest start date': 'start_date',
  'notice period': 'notice_period',
  'availability': 'start_date',

  // Authorization variations
  'authorized to work': 'work_authorization',
  'work authorization': 'work_authorization',
  'legally authorized': 'work_authorization',
  'sponsorship': 'sponsorship_needed',
  'visa sponsorship': 'sponsorship_needed',
  'require sponsorship': 'sponsorship_needed',

  // EEO variations
  'gender': 'eeo_gender',
  'sex': 'eeo_gender',
  'race': 'eeo_race',
  'ethnicity': 'eeo_race',
  'race/ethnicity': 'eeo_race',
  'veteran': 'eeo_veteran',
  'veteran status': 'eeo_veteran',
  'disability': 'eeo_disability',
  'disability status': 'eeo_disability',

  // Education variations
  'highest education': 'education_level',
  'education level': 'education_level',
  'degree': 'education_level',
  'school': 'school_name',
  'university': 'school_name',
  'college': 'school_name',
  'major': 'field_of_study',
  'field of study': 'field_of_study',
  'graduation year': 'graduation_year',
  'graduation date': 'graduation_year',
};

/**
 * Normalizes a form field label for consistent matching.
 * Strips special characters, lowercases, trims, and maps common variations to canonical names.
 */
export function normalizeFieldLabel(label: string): string {
  // Clean up the label
  const cleaned = label
    .toLowerCase()
    .trim()
    .replace(/[*:?()[\]{}]/g, '') // Remove common punctuation
    .replace(/\s+/g, ' ')         // Collapse whitespace
    .replace(/^\s+|\s+$/g, '')    // Trim
    .replace(/required$/i, '')     // Remove "required" suffix
    .trim();

  // Check for known mappings
  const mapped = LABEL_MAPPINGS[cleaned];
  if (mapped) return mapped;

  // If not in mappings, create a snake_case identifier
  return cleaned.replace(/\s+/g, '_');
}

/**
 * Checks if a field label likely represents an EEO question.
 */
export function isEEOField(label: string): boolean {
  const normalized = normalizeFieldLabel(label);
  return normalized.startsWith('eeo_');
}

/**
 * Checks if a field label represents a personal info field.
 */
export function isPersonalField(label: string): boolean {
  const personalFields = [
    'first_name', 'last_name', 'full_name', 'email', 'phone',
    'city', 'state', 'zip_code', 'country', 'address',
    'linkedin_url', 'website_url', 'github_url',
  ];
  return personalFields.includes(normalizeFieldLabel(label));
}
