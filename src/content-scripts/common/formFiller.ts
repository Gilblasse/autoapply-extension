/**
 * Generic Form Filler (Content Script)
 *
 * Fills form fields on job application pages using data received
 * from the background service worker. Uses the ActionScheduler
 * for human-like interaction.
 *
 * This runs in the content script context with access to the page DOM.
 */

import type { FormField } from '@/types';
import { typeText, selectOption, toggleCheckbox } from '@/services/typingSimulator';
import { simulateClick } from '@/services/mouseSimulator';
import { scrollToElement } from '@/services/scrollSimulator';
import { humanSleep, shouldOccur } from '@/services/humanBehavior';

/**
 * Fill a single form field with human-like behavior.
 */
async function fillField(fieldId: string, value: string, mousePos: { x: number; y: number }): Promise<{ x: number; y: number }> {
  const element = document.getElementById(fieldId) ||
    document.querySelector(`[name="${fieldId}"]`) as HTMLElement;

  if (!element) {
    console.warn(`[AutoApply] Field not found: ${fieldId}`);
    return mousePos;
  }

  // Scroll the field into view first
  await scrollToElement(element, 120);
  await humanSleep(300, 800);

  // Click the field to focus it
  const newPos = await simulateClick(element, mousePos);
  await humanSleep(200, 500);

  if (element instanceof HTMLInputElement) {
    switch (element.type) {
      case 'text':
      case 'email':
      case 'tel':
      case 'number':
      case 'url':
        await typeText(element, value, {
          isShortField: ['email', 'tel', 'number'].includes(element.type),
        });
        break;

      case 'checkbox':
        if ((value === 'true' || value === 'Yes') !== element.checked) {
          await toggleCheckbox(element);
        }
        break;

      case 'radio':
        if (!element.checked) {
          await toggleCheckbox(element);
        }
        break;

      case 'file':
        // File uploads are handled separately
        console.log(`[AutoApply] File upload field detected: ${fieldId}`);
        break;
    }
  } else if (element instanceof HTMLTextAreaElement) {
    await typeText(element, value, { isShortField: false });
  } else if (element instanceof HTMLSelectElement) {
    await selectOption(element, value);
  }

  // Small pause after filling each field
  await humanSleep(300, 800);

  return newPos;
}

/**
 * Fill all form fields on the page with resolved values.
 * Uses human-like behavior for each field interaction.
 *
 * @param fields - Array of fields with their resolved values
 */
export async function fillAllFields(fields: FormField[]): Promise<void> {
  let mousePos = { x: 0, y: 0 };

  // Don't always fill in order — occasionally skip and come back
  const fieldOrder = [...fields];

  // 20% chance to fill in a slightly shuffled order
  if (shouldOccur(0.2)) {
    // Swap a few adjacent fields
    for (let i = 0; i < fieldOrder.length - 1; i++) {
      if (shouldOccur(0.3)) {
        [fieldOrder[i], fieldOrder[i + 1]] = [fieldOrder[i + 1], fieldOrder[i]];
      }
    }
  }

  for (const field of fieldOrder) {
    if (!field.value) continue; // Skip empty values

    try {
      mousePos = await fillField(field.fieldId, field.value, mousePos);
    } catch (error) {
      console.error(`[AutoApply] Failed to fill field "${field.label}":`, error);
    }

    // Occasional pause between fields (reviewing what we just typed)
    if (shouldOccur(0.15)) {
      await humanSleep(1000, 3000);
    }
  }

  // Final review pause (look over the form)
  await humanSleep(2000, 5000);
}
