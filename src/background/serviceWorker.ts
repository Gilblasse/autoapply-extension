import type { ExtensionMessage, ApiSettings } from '@/types';
import { callAI } from '@/services/apiAdapter';
import { startOAuthFlow, validateOpenRouterKey } from '@/services/openRouterAuth';
import { activityLogger } from '@/services/activityLogger';
import { startDiscovery as startJobDiscovery, stopDiscovery as stopJobDiscovery, triggerApplicationGeneration } from '@/services/jobDiscovery';

/**
 * Background Service Worker
 *
 * Handles:
 * - Tab management and orchestration for parallel discovery
 * - AI API calls via adapter (OpenAI or OpenRouter)
 * - OpenRouter OAuth PKCE flow
 * - Activity logging and status tracking
 * - Chrome notifications
 * - Side panel management
 * - Message routing between popup, side panel, and content scripts
 */

// ===== Side Panel Setup =====

chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: false })
  .catch(console.error);

// ===== Message Handler =====

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  console.log(`[AutoApply:SW] Received message: ${message.type}`, message.payload ? '(has payload)' : '');
  handleMessage(message)
    .then((result) => {
      console.log(`[AutoApply:SW] Message ${message.type} handled successfully`);
      sendResponse(result);
    })
    .catch((error) => {
      console.error(`[AutoApply:SW] Message ${message.type} failed:`, error.message);
      sendResponse({ error: error.message });
    });
  return true; // Keep the message channel open for async response
});

async function handleMessage(message: ExtensionMessage): Promise<unknown> {
  switch (message.type) {
    case 'OPEN_SIDE_PANEL':
      return openSidePanel();

    case 'PARSE_RESUME':
      return parseResumeWithAI(message.payload as { resumeText: string });

    case 'VALIDATE_API_KEY':
      return validateApiKeyFromWorker(message.payload as { apiKey: string; provider?: string });

    case 'OPENROUTER_OAUTH':
      return handleOpenRouterOAuth();

    case 'CALL_AI':
      return handleCallAI(message.payload as { systemPrompt: string; userPrompt: string; maxTokens?: number });

    case 'START_DISCOVERY':
      return startDiscovery();

    case 'STOP_DISCOVERY':
      return stopDiscovery();

    case 'GENERATE_APPLICATIONS':
      return generateApplications();

    case 'GET_PROFILE':
      return getProfile();

    case 'GET_DISCOVERY_STATUS':
      return activityLogger.getStatus();

    case 'GET_ACTIVITY_LOG':
      return activityLogger.getLog();

    case 'CLEAR_ACTIVITY_LOG':
      return activityLogger.clearLog();

    default:
      console.warn('Unknown message type:', message.type);
      return null;
  }
}

// ===== Side Panel =====
// Note: chrome.sidePanel.open() must be called directly from a user gesture.
// The popup/dashboard now call it directly instead of relaying through messages.
// This handler is kept as a fallback but will fail if called outside a user gesture context.

async function openSidePanel() {
  console.log('[AutoApply:SW] openSidePanel() querying active tab...');
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) {
    console.log(`[AutoApply:SW] Opening side panel for tab ${tab.id}`);
    await chrome.sidePanel.open({ tabId: tab.id });
  } else {
    console.warn('[AutoApply:SW] No active tab found for side panel');
  }
  return { success: true };
}

// ===== OpenRouter OAuth =====

async function handleOpenRouterOAuth(): Promise<{ key?: string; error?: string }> {
  console.log('[AutoApply:SW] handleOpenRouterOAuth() starting OAuth PKCE flow...');
  try {
    const result = await startOAuthFlow();
    console.log('[AutoApply:SW] OAuth flow completed, got API key');

    // Save the key immediately
    const settings: ApiSettings = {
      provider: 'openrouter',
      apiKey: result.key,
      isValid: true,
      lastValidated: Date.now(),
    };
    await new Promise<void>((resolve) => {
      chrome.storage.local.set({ autoapply_api_settings: settings }, resolve);
    });

    console.log('[AutoApply:SW] OpenRouter API key saved to storage');
    return { key: result.key };
  } catch (error) {
    console.error('[AutoApply:SW] OpenRouter OAuth error:', error);
    return { error: error instanceof Error ? error.message : 'OAuth flow failed.' };
  }
}

// ===== API Key Validation =====

async function validateApiKeyFromWorker(
  payload: { apiKey: string; provider?: string }
): Promise<{ isValid: boolean; error?: string }> {
  const provider = payload.provider || 'openai';
  console.log(`[AutoApply:SW] validateApiKeyFromWorker() provider=${provider} keyLength=${payload.apiKey.length}`);

  if (provider === 'openrouter') {
    console.log('[AutoApply:SW] Delegating to OpenRouter key validation');
    return validateOpenRouterKey(payload.apiKey);
  }

  // OpenAI validation
  try {
    const cleanKey = payload.apiKey.replace(/[^\x20-\x7E]/g, '').trim();

    if (!cleanKey) {
      console.warn('[AutoApply:SW] API key is empty after sanitization');
      return { isValid: false, error: 'API key is empty after removing invalid characters.' };
    }

    console.log(`[AutoApply:SW] Validating OpenAI key (cleaned length: ${cleanKey.length})...`);
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${cleanKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o',
        max_tokens: 10,
        messages: [{ role: 'user', content: 'test' }],
      }),
    });

    if (response.ok) {
      console.log('[AutoApply:SW] OpenAI API key is valid (200 OK)');
      return { isValid: true };
    }

    const status = response.status;
    const body = await response.text().catch(() => '');
    console.log(`[AutoApply:SW] API key validation response: ${status} - ${body}`);

    if (status === 401) {
      return { isValid: false, error: `Authentication failed (${status}). Check your API key.` };
    }

    // Other errors (400, 403, 429, etc.) mean the key itself is valid
    // but the request failed for another reason
    return { isValid: true };
  } catch (error) {
    console.error('API key validation network error:', error);
    return { isValid: false, error: `Network error: ${error instanceof Error ? error.message : String(error)}` };
  }
}

// ===== Generic AI Call Handler =====

async function handleCallAI(
  payload: { systemPrompt: string; userPrompt: string; maxTokens?: number }
): Promise<{ text?: string; error?: string }> {
  console.log(`[AutoApply:SW] handleCallAI() maxTokens=${payload.maxTokens || 4096} systemPrompt=${payload.systemPrompt.substring(0, 80)}...`);
  try {
    const text = await callAI(payload.systemPrompt, payload.userPrompt, payload.maxTokens || 4096);
    console.log(`[AutoApply:SW] AI call succeeded, response length: ${text.length} chars`);
    return { text };
  } catch (error) {
    console.error('[AutoApply:SW] AI call failed:', error instanceof Error ? error.message : error);
    return { error: error instanceof Error ? error.message : 'AI call failed.' };
  }
}

// ===== Discovery =====

async function startDiscovery() {
  console.log('[AutoApply:SW] startDiscovery() initiating...');
  try {
    await activityLogger.setStatus({
      phase: 'discovering',
      isRunning: true,
      startedAt: Date.now(),
      errorMessage: undefined,
    });
    await activityLogger.log('discovery_started', 'Job discovery started');

    await startJobDiscovery();

    console.log('[AutoApply:SW] startDiscovery() completed successfully');
    return { success: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Discovery failed to start.';
    console.error('[AutoApply:SW] startDiscovery() failed:', message);
    await activityLogger.setStatus({
      phase: 'error',
      isRunning: false,
      errorMessage: message,
    });
    await activityLogger.log('error', message);
    return { error: message };
  }
}

async function stopDiscovery() {
  console.log('[AutoApply:SW] stopDiscovery() initiating...');
  try {
    await stopJobDiscovery();

    const status = await activityLogger.getStatus();
    await activityLogger.setStatus({
      phase: 'idle',
      isRunning: false,
      startedAt: null,
    });
    await activityLogger.log(
      'discovery_stopped',
      `Discovery stopped. Found ${status.totalFound} jobs, ${status.totalMatched} matched.`
    );

    console.log('[AutoApply:SW] stopDiscovery() completed successfully');
    return { success: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to stop discovery.';
    console.error('[AutoApply:SW] stopDiscovery() failed:', message);
    return { error: message };
  }
}

// ===== Application Generation =====

async function generateApplications() {
  console.log('[AutoApply:SW] generateApplications() starting...');
  try {
    await activityLogger.setStatus({
      phase: 'generating',
      isRunning: true,
    });
    await activityLogger.log('generation_started', 'Generating tailored applications...');

    const result = await triggerApplicationGeneration();

    console.log(`[AutoApply:SW] generateApplications() done: ${result.successful} succeeded, ${result.failed} failed`);

    await activityLogger.setStatus({
      phase: 'idle',
      isRunning: false,
    });

    if (result.successful > 0) {
      await activityLogger.log(
        'generation_complete',
        `Generated ${result.successful} application${result.successful !== 1 ? 's' : ''} ready for review`
      );
    }

    return { success: true, ...result };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Application generation failed.';
    console.error('[AutoApply:SW] generateApplications() failed:', message);
    await activityLogger.setStatus({
      phase: 'error',
      isRunning: false,
      errorMessage: message,
    });
    await activityLogger.log('error', message);
    return { error: message };
  }
}

// ===== Resume Parsing =====

async function parseResumeWithAI(payload: { resumeText: string }) {
  console.log(`[AutoApply:SW] parseResumeWithAI() text length: ${payload.resumeText.length} chars`);
  const systemPrompt = `You are a resume parser. Extract structured data from the resume text.
Return a JSON object with exactly this structure (no markdown, just raw JSON):
{
  "name": "string",
  "email": "string",
  "phone": "string",
  "location": "string",
  "linkedinUrl": "string",
  "portfolioUrl": "string",
  "summary": "string",
  "experience": [
    {
      "company": "string",
      "title": "string",
      "location": "string",
      "startDate": "string",
      "endDate": "string",
      "current": boolean,
      "bullets": ["string"]
    }
  ],
  "education": [
    {
      "institution": "string",
      "degree": "string",
      "field": "string",
      "startDate": "string",
      "endDate": "string",
      "gpa": "string",
      "honors": ["string"]
    }
  ],
  "skills": {
    "technical": ["string"],
    "soft": ["string"],
    "tools": ["string"],
    "frameworks": ["string"],
    "other": ["string"]
  },
  "certifications": [
    {
      "name": "string",
      "issuer": "string",
      "date": "string",
      "expiryDate": "string"
    }
  ],
  "projects": [
    {
      "name": "string",
      "description": "string",
      "technologies": ["string"],
      "url": "string"
    }
  ],
  "languages": [
    {
      "name": "string",
      "proficiency": "native|fluent|professional|conversational|basic"
    }
  ]
}

If a field is not found in the resume, use an empty string or empty array.
Return ONLY the JSON object, nothing else.`;

  const result = await callAI(systemPrompt, `Parse this resume:\n\n${payload.resumeText}`);

  try {
    let jsonStr = result.trim();
    if (jsonStr.startsWith('```')) {
      jsonStr = jsonStr.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
    }
    const parsed = JSON.parse(jsonStr);
    console.log(`[AutoApply:SW] parseResumeWithAI() parsed successfully. Name: ${parsed.name || 'unknown'}`);
    return { data: parsed };
  } catch (parseError) {
    console.error('[AutoApply:SW] parseResumeWithAI() JSON parse failed:', parseError);
    throw new Error('Failed to parse AI response as JSON. Please try again.');
  }
}

// ===== Profile =====

async function getProfile() {
  console.log('[AutoApply:SW] getProfile() reading all local storage');
  return new Promise((resolve) => {
    chrome.storage.local.get(null, (all) => {
      console.log(`[AutoApply:SW] getProfile() returned ${Object.keys(all).length} storage keys`);
      resolve(all);
    });
  });
}

// ===== Notifications =====

export function sendNotification(title: string, message: string) {
  console.log(`[AutoApply:SW] sendNotification() title="${title}" message="${message}"`);
  chrome.notifications.create({
    type: 'basic',
    iconUrl: 'icons/icon128.png',
    title,
    message,
    priority: 2,
  });
}

// ===== Badge =====

export function updateBadge(count: number) {
  console.log(`[AutoApply:SW] updateBadge() count=${count}`);
  if (count > 0) {
    chrome.action.setBadgeText({ text: count.toString() });
    chrome.action.setBadgeBackgroundColor({ color: '#6366f1' });
  } else {
    chrome.action.setBadgeText({ text: '' });
  }
}

// ===== Extension Install Handler =====

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    console.log('AutoApply installed successfully!');
  }
});

console.log('AutoApply service worker initialized.');
