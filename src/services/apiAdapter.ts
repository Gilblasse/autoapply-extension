/**
 * API Adapter
 *
 * Abstracts the difference between OpenAI and OpenRouter API calls.
 * Both providers use OpenAI-compatible chat completion formats, but with different:
 * - Endpoints
 * - Authentication headers
 * - Model name formats
 *
 * This adapter is used by the service worker to make AI calls
 * regardless of which provider the user has configured.
 */

import type { ApiProvider, ApiSettings } from '@/types';

// ===== Constants =====

const OPENAI_API_URL = 'https://api.openai.com/v1/chat/completions';
const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';

const OPENAI_MODEL = 'gpt-4o';
const OPENROUTER_MODEL = 'anthropic/claude-sonnet-4-20250514';

// ===== Settings Loader =====

export async function getApiSettings(): Promise<ApiSettings> {
  console.log('[AutoApply:API] getApiSettings() loading from storage...');
  return new Promise((resolve, reject) => {
    chrome.storage.local.get('autoapply_api_settings', (result: { [key: string]: unknown }) => {
      const settings = result.autoapply_api_settings as ApiSettings | undefined;
      if (settings?.apiKey && settings?.isValid) {
        console.log(`[AutoApply:API] getApiSettings() provider=${settings.provider} valid=${settings.isValid}`);
        resolve(settings);
      } else {
        console.error('[AutoApply:API] getApiSettings() no valid API key found');
        reject(new Error('No valid API key configured. Please set up your API key in Settings.'));
      }
    });
  });
}

// ===== Provider-Agnostic AI Call =====

/**
 * Make an AI call using whichever provider the user has configured.
 * Both OpenAI and OpenRouter use the same OpenAI-compatible format.
 */
export async function callAI(
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number = 4096
): Promise<string> {
  console.log(`[AutoApply:API] callAI() maxTokens=${maxTokens} prompt="${systemPrompt.substring(0, 60)}..."`);
  const settings = await getApiSettings();

  if (settings.provider === 'openrouter') {
    console.log(`[AutoApply:API] Routing to OpenRouter (model: ${OPENROUTER_MODEL})`);
    return callOpenRouter(settings.apiKey, systemPrompt, userPrompt, maxTokens);
  } else {
    console.log(`[AutoApply:API] Routing to OpenAI (model: ${OPENAI_MODEL})`);
    return callOpenAI(settings.apiKey, systemPrompt, userPrompt, maxTokens);
  }
}

// ===== OpenAI API =====

async function callOpenAI(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number
): Promise<string> {
  console.log(`[AutoApply:API] callOpenAI() sending request to ${OPENAI_API_URL}...`);
  const response = await fetch(OPENAI_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error(`[AutoApply:API] OpenAI API error (${response.status}): ${errorText}`);
    throw new Error(`OpenAI API error (${response.status}): ${errorText}`);
  }

  const data = await response.json();
  const content = data.choices[0].message.content;
  console.log(`[AutoApply:API] callOpenAI() success, response length: ${content.length} chars`);
  return content;
}

// ===== OpenRouter API =====

async function callOpenRouter(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number
): Promise<string> {
  console.log(`[AutoApply:API] callOpenRouter() sending request to ${OPENROUTER_API_URL}...`);
  const response = await fetch(OPENROUTER_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
      'HTTP-Referer': 'https://autoapply-extension.local',
      'X-Title': 'AutoApply',
    },
    body: JSON.stringify({
      model: OPENROUTER_MODEL,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error(`[AutoApply:API] OpenRouter API error (${response.status}): ${errorText}`);
    throw new Error(`OpenRouter API error (${response.status}): ${errorText}`);
  }

  const data = await response.json();
  const content = data.choices[0].message.content;
  console.log(`[AutoApply:API] callOpenRouter() success, response length: ${content.length} chars`);
  return content;
}

// ===== Utility =====

/**
 * Get the model name for the current provider.
 */
export function getModelName(provider: ApiProvider): string {
  return provider === 'openrouter' ? OPENROUTER_MODEL : OPENAI_MODEL;
}
