/**
 * Typing Simulator
 *
 * Simulates character-by-character typing with realistic timing,
 * occasional typos, and natural pauses. Dispatches full key event chains.
 */

import { typingDelay, humanDelay, shouldOccur, sleep, humanSleep } from './humanBehavior';

// Common typo substitutions (adjacent keys on QWERTY)
const TYPO_MAP: Record<string, string[]> = {
  a: ['s', 'q', 'z'],
  b: ['v', 'n', 'g'],
  c: ['x', 'v', 'd'],
  d: ['s', 'f', 'e'],
  e: ['w', 'r', 'd'],
  f: ['d', 'g', 'r'],
  g: ['f', 'h', 't'],
  h: ['g', 'j', 'y'],
  i: ['u', 'o', 'k'],
  j: ['h', 'k', 'u'],
  k: ['j', 'l', 'i'],
  l: ['k', 'o', 'p'],
  m: ['n', 'j', 'k'],
  n: ['b', 'm', 'h'],
  o: ['i', 'p', 'l'],
  p: ['o', 'l'],
  q: ['w', 'a'],
  r: ['e', 't', 'f'],
  s: ['a', 'd', 'w'],
  t: ['r', 'y', 'g'],
  u: ['y', 'i', 'j'],
  v: ['c', 'b', 'f'],
  w: ['q', 'e', 's'],
  x: ['z', 'c', 's'],
  y: ['t', 'u', 'h'],
  z: ['a', 'x'],
};

/**
 * Get a typo character for a given key.
 */
function getTypo(char: string): string {
  const lower = char.toLowerCase();
  const typos = TYPO_MAP[lower];
  if (!typos || typos.length === 0) return char;
  const typo = typos[Math.floor(Math.random() * typos.length)];
  return char === char.toUpperCase() ? typo.toUpperCase() : typo;
}

/**
 * Dispatch a complete key event chain for a single character.
 * Sequence: keydown → keypress → beforeinput → input → keyup
 */
function dispatchKeyEvents(element: Element, char: string): void {
  const keyCode = char.charCodeAt(0);

  // keydown
  element.dispatchEvent(new KeyboardEvent('keydown', {
    key: char,
    code: `Key${char.toUpperCase()}`,
    keyCode,
    which: keyCode,
    bubbles: true,
    cancelable: true,
  }));

  // keypress
  element.dispatchEvent(new KeyboardEvent('keypress', {
    key: char,
    code: `Key${char.toUpperCase()}`,
    keyCode,
    which: keyCode,
    charCode: keyCode,
    bubbles: true,
    cancelable: true,
  }));

  // For input elements, update the value and dispatch input event
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype,
      'value'
    )?.set;

    if (nativeInputValueSetter) {
      nativeInputValueSetter.call(element, element.value + char);
    }

    element.dispatchEvent(new InputEvent('input', {
      data: char,
      inputType: 'insertText',
      bubbles: true,
      cancelable: false,
    }));
  }

  // keyup
  element.dispatchEvent(new KeyboardEvent('keyup', {
    key: char,
    code: `Key${char.toUpperCase()}`,
    keyCode,
    which: keyCode,
    bubbles: true,
    cancelable: true,
  }));
}

/**
 * Dispatch a Backspace key event to delete the last character.
 */
function dispatchBackspace(element: Element): void {
  element.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Backspace',
    code: 'Backspace',
    keyCode: 8,
    which: 8,
    bubbles: true,
    cancelable: true,
  }));

  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype,
      'value'
    )?.set;

    if (nativeInputValueSetter) {
      nativeInputValueSetter.call(element, element.value.slice(0, -1));
    }

    element.dispatchEvent(new InputEvent('input', {
      inputType: 'deleteContentBackward',
      bubbles: true,
      cancelable: false,
    }));
  }

  element.dispatchEvent(new KeyboardEvent('keyup', {
    key: 'Backspace',
    code: 'Backspace',
    keyCode: 8,
    which: 8,
    bubbles: true,
    cancelable: true,
  }));
}

/**
 * Type text into an element character by character with human-like behavior.
 *
 * @param element - The input or textarea element to type into
 * @param text - The text to type
 * @param options - Typing options
 */
export async function typeText(
  element: Element,
  text: string,
  options: {
    baseSpeed?: number;
    typoRate?: number;
    isShortField?: boolean;
  } = {}
): Promise<void> {
  const {
    baseSpeed = 120,
    typoRate = 0.035, // 3.5% chance per character
    isShortField = false,
  } = options;

  // Focus the element first
  if (element instanceof HTMLElement) {
    element.focus();
  }
  await sleep(humanDelay(100, 300));

  // Clear existing content if any
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    if (element.value) {
      // Select all and delete
      element.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'a',
        code: 'KeyA',
        ctrlKey: true,
        bubbles: true,
      }));
      await sleep(humanDelay(50, 150));
      dispatchBackspace(element);
      await sleep(humanDelay(100, 300));
    }
  }

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    // Should we make a typo? (less likely for short fields like name/email)
    const shouldTypo = !isShortField && shouldOccur(typoRate) && char.match(/[a-zA-Z]/);

    if (shouldTypo) {
      // Type the wrong character
      const typoChar = getTypo(char);
      dispatchKeyEvents(element, typoChar);
      await sleep(humanDelay(80, 200));

      // Realize the mistake (brief pause)
      await sleep(humanDelay(150, 500));

      // Backspace to correct
      dispatchBackspace(element);
      await sleep(humanDelay(80, 200));

      // Type the correct character
      dispatchKeyEvents(element, char);
    } else {
      dispatchKeyEvents(element, char);
    }

    // Variable delay between characters
    const delay = typingDelay(baseSpeed);
    await sleep(delay);

    // Occasional pause mid-word for longer texts (thinking)
    if (!isShortField && i > 0 && i % Math.floor(humanDelay(15, 40)) === 0) {
      if (shouldOccur(0.15)) {
        await humanSleep(800, 2500);
      }
    }
  }

  // Dispatch change event after finishing
  element.dispatchEvent(new Event('change', { bubbles: true }));

  // Brief pause after typing (natural behavior)
  await sleep(humanDelay(200, 500));
}

/**
 * Select an option from a dropdown with natural behavior.
 */
export async function selectOption(
  selectElement: HTMLSelectElement,
  value: string
): Promise<void> {
  // Focus the dropdown
  selectElement.focus();
  await sleep(humanDelay(200, 500));

  // Open the dropdown
  selectElement.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  await sleep(humanDelay(300, 800)); // "Reading" the options

  // Pause as if scanning options
  await humanSleep(500, 1500);

  // Set the value
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  if (nativeSetter) {
    nativeSetter.call(selectElement, value);
  }

  // Dispatch change event
  selectElement.dispatchEvent(new Event('change', { bubbles: true }));
  selectElement.dispatchEvent(new Event('input', { bubbles: true }));

  // Close pause
  await sleep(humanDelay(200, 400));
}

/**
 * Toggle a checkbox or radio button with natural behavior.
 */
export async function toggleCheckbox(element: HTMLInputElement): Promise<void> {
  // Pause before clicking (reading the label)
  await humanSleep(300, 800);

  // Toggle
  element.checked = !element.checked;
  element.dispatchEvent(new Event('change', { bubbles: true }));
  element.dispatchEvent(new Event('input', { bubbles: true }));

  // Brief pause after
  await sleep(humanDelay(150, 400));
}
