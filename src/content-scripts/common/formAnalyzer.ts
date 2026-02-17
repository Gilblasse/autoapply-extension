/**
 * Form Analyzer
 *
 * Detects and categorizes form fields on job application pages.
 * Works across different job board form structures.
 */

import type { FormField } from '@/types';
import { normalizeFieldLabel, isEEOField, isPersonalField } from '@/utils/fieldNormalizer';

/**
 * Extract the label text for a form field.
 * Tries multiple strategies to find the label.
 */
function getFieldLabel(element: HTMLElement): string {
  // Strategy 1: Associated <label> via 'for' attribute
  if (element.id) {
    const label = document.querySelector(`label[for="${element.id}"]`);
    if (label?.textContent?.trim()) return label.textContent.trim();
  }

  // Strategy 2: Wrapping <label>
  const parentLabel = element.closest('label');
  if (parentLabel?.textContent?.trim()) {
    // Remove the element's own text content if it's in the label
    const clone = parentLabel.cloneNode(true) as HTMLElement;
    const inputs = clone.querySelectorAll('input, select, textarea');
    inputs.forEach((i) => i.remove());
    const text = clone.textContent?.trim();
    if (text) return text;
  }

  // Strategy 3: aria-label
  const ariaLabel = element.getAttribute('aria-label');
  if (ariaLabel?.trim()) return ariaLabel.trim();

  // Strategy 4: aria-labelledby
  const ariaLabelledBy = element.getAttribute('aria-labelledby');
  if (ariaLabelledBy) {
    const labelElement = document.getElementById(ariaLabelledBy);
    if (labelElement?.textContent?.trim()) return labelElement.textContent.trim();
  }

  // Strategy 5: placeholder
  const placeholder = element.getAttribute('placeholder');
  if (placeholder?.trim()) return placeholder.trim();

  // Strategy 6: name attribute (last resort)
  const name = element.getAttribute('name');
  if (name) return name.replace(/[_-]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  // Strategy 7: Nearby text (previous sibling or parent's text)
  const prev = element.previousElementSibling;
  if (prev?.textContent?.trim() && prev.textContent.length < 100) {
    return prev.textContent.trim();
  }

  return 'Unknown Field';
}

/**
 * Determine the field type from the HTML element.
 */
function getFieldType(element: HTMLElement): FormField['type'] {
  if (element instanceof HTMLSelectElement) return 'select';
  if (element instanceof HTMLTextAreaElement) return 'textarea';

  if (element instanceof HTMLInputElement) {
    const type = element.type.toLowerCase();
    switch (type) {
      case 'email': return 'email';
      case 'tel': return 'tel';
      case 'number': return 'number';
      case 'url': return 'url';
      case 'radio': return 'radio';
      case 'checkbox': return 'checkbox';
      case 'file': return 'file';
      default: return 'text';
    }
  }

  return 'text';
}

/**
 * Categorize a field based on its label.
 */
function categorizeField(label: string): FormField['category'] {
  if (isEEOField(label)) return 'eeo';
  if (isPersonalField(label)) return 'personal';

  const normalized = normalizeFieldLabel(label).toLowerCase();

  // Experience-related
  if (['years_experience', 'current_company', 'current_title', 'salary_expectation', 'start_date', 'notice_period']
    .some((f) => normalized.includes(f))) {
    return 'experience';
  }

  // Education-related
  if (['education_level', 'school_name', 'field_of_study', 'graduation_year', 'degree', 'major', 'gpa']
    .some((f) => normalized.includes(f))) {
    return 'education';
  }

  // If it contains 'question', 'why', 'tell us', 'describe', 'explain' → it's a question
  if (/question|why|tell us|describe|explain|how would|what is|additional/i.test(label)) {
    return 'question';
  }

  return 'other';
}

/**
 * Get select options for a dropdown field.
 */
function getSelectOptions(element: HTMLSelectElement): string[] {
  return Array.from(element.options)
    .filter((opt) => opt.value && opt.value !== '')
    .map((opt) => opt.text || opt.value);
}

/**
 * Analyze a page and extract all form fields.
 *
 * @returns Array of form field descriptors
 */
export function analyzeFormFields(): FormField[] {
  const fields: FormField[] = [];
  const seen = new Set<string>();

  // Find all form fields
  const selectors = 'input:not([type="hidden"]):not([type="submit"]):not([type="button"]), textarea, select';
  const elements = document.querySelectorAll<HTMLElement>(selectors);

  for (const element of elements) {
    // Skip invisible elements
    const style = window.getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden') continue;

    const label = getFieldLabel(element);
    const fieldId = element.id || element.getAttribute('name') || `field_${fields.length}`;

    // Avoid duplicates
    if (seen.has(fieldId)) continue;
    seen.add(fieldId);

    const fieldType = getFieldType(element);
    const required = element.hasAttribute('required') ||
      element.getAttribute('aria-required') === 'true' ||
      label.includes('*');

    const field: FormField = {
      fieldId,
      label: label.replace(/\*$/, '').trim(), // Remove trailing asterisk
      type: fieldType,
      value: '', // Will be filled by formFiller service
      required,
      category: categorizeField(label),
    };

    // Add options for select fields
    if (element instanceof HTMLSelectElement) {
      field.options = getSelectOptions(element);
    }

    fields.push(field);
  }

  return fields;
}

/**
 * Detect if the current page has a job application form.
 */
export function hasApplicationForm(): boolean {
  // Check for common application form indicators
  const indicators = [
    // LinkedIn Easy Apply
    '.jobs-easy-apply-content',
    '[data-test-modal-id="easy-apply-modal"]',
    // Indeed Apply
    '#indeed-apply-widget',
    '.ia-BasePage',
    // Generic application forms
    'form[action*="apply"]',
    'form[action*="application"]',
    '#application-form',
    '.application-form',
  ];

  return indicators.some((selector) => document.querySelector(selector) !== null);
}

/**
 * Detect the current form step in a multi-step application.
 * Returns the current step number and total steps if detectable.
 */
export function detectFormStep(): { current: number; total: number } | null {
  // LinkedIn Easy Apply step indicator
  const linkedinSteps = document.querySelectorAll('.jobs-easy-apply-content .artdeco-completeness-meter-linear__progress-element');
  if (linkedinSteps.length > 0) {
    const progressBar = document.querySelector('.artdeco-completeness-meter-linear__progress-element') as HTMLElement;
    if (progressBar) {
      const width = parseFloat(progressBar.style.width || '0');
      // Approximate step from progress percentage
      const steps = Math.round(100 / Math.max(width, 1));
      const current = Math.round(width / (100 / steps));
      return { current, total: steps };
    }
  }

  // Generic step indicators
  const stepText = document.body.innerText.match(/step\s+(\d+)\s+(?:of|\/)\s+(\d+)/i);
  if (stepText) {
    return { current: parseInt(stepText[1]), total: parseInt(stepText[2]) };
  }

  return null;
}
