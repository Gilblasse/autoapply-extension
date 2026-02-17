/**
 * LinkedIn Application Form Filling Content Script
 *
 * Injected into LinkedIn pages to:
 * - Detect Easy Apply and external application forms
 * - Analyze form fields (labels, types, required status)
 * - Fill form fields with user data, EEO info, and AI-generated answers
 * - Navigate multi-step Easy Apply forms
 * - Stop before submitting — notify user for review
 *
 * All actions go through the ActionScheduler for human-like behavior.
 * This is a Phase 6 implementation — stub for now.
 */

console.log('[AutoApply] LinkedIn apply content script loaded');

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === 'FILL_LINKEDIN_APPLICATION') {
    fillApplication(message.payload)
      .then(sendResponse)
      .catch((err) => sendResponse({ error: err.message }));
    return true;
  }
});

async function fillApplication(_payload: unknown) {
  // TODO: Phase 6 implementation
  // 1. Click Easy Apply button
  // 2. Analyze each form step
  // 3. Fill fields using profile data + field memory + AI
  // 4. Navigate through multi-step form
  // 5. Stop before final submit
  // 6. Report filled fields back to service worker
  return { fields: [], status: 'not_implemented' };
}
