/**
 * OpenRouter OAuth PKCE Service
 *
 * Handles the complete OAuth 2.0 PKCE flow for OpenRouter:
 * 1. Generate code verifier + challenge
 * 2. Open OpenRouter auth page
 * 3. Capture callback with authorization code
 * 4. Exchange code for API key
 *
 * The resulting API key is stored in chrome.storage.local
 * and used for all subsequent OpenRouter API calls.
 */

const OPENROUTER_AUTH_URL = 'https://openrouter.ai/auth';
const OPENROUTER_KEY_EXCHANGE_URL = 'https://openrouter.ai/api/v1/auth/keys';

/**
 * Generate a cryptographically random code verifier (43-128 chars)
 */
export function generateCodeVerifier(): string {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  return base64UrlEncode(array);
}

/**
 * Generate a SHA-256 code challenge from the verifier
 */
export async function generateCodeChallenge(verifier: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(new Uint8Array(digest));
}

/**
 * Base64 URL-safe encoding (no padding, +/ replaced with -_)
 */
function base64UrlEncode(buffer: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < buffer.length; i++) {
    binary += String.fromCharCode(buffer[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Start the OpenRouter OAuth PKCE flow.
 * This should be called from the service worker context.
 *
 * Uses chrome.identity.launchWebAuthFlow() to handle the OAuth redirect
 * within the extension's built-in redirect URL.
 *
 * @returns The API key from OpenRouter
 */
export async function startOAuthFlow(): Promise<{ key: string }> {
  console.log('[AutoApply:OAuth] startOAuthFlow() beginning PKCE flow...');
  const codeVerifier = generateCodeVerifier();
  const codeChallenge = await generateCodeChallenge(codeVerifier);
  console.log('[AutoApply:OAuth] Code verifier and challenge generated');

  // chrome.identity provides a redirect URL like:
  // https://<extension-id>.chromiumapp.org/
  const redirectUrl = chrome.identity.getRedirectURL();
  console.log(`[AutoApply:OAuth] Redirect URL: ${redirectUrl}`);

  const authUrl = new URL(OPENROUTER_AUTH_URL);
  authUrl.searchParams.set('callback_url', redirectUrl);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');

  // Launch the OAuth flow in a browser window
  console.log('[AutoApply:OAuth] Launching web auth flow...');
  const responseUrl = await new Promise<string>((resolve, reject) => {
    chrome.identity.launchWebAuthFlow(
      {
        url: authUrl.toString(),
        interactive: true,
      },
      (redirectResponseUrl) => {
        if (chrome.runtime.lastError) {
          console.error('[AutoApply:OAuth] Web auth flow error:', chrome.runtime.lastError.message);
          reject(new Error(chrome.runtime.lastError.message || 'OAuth flow was cancelled.'));
          return;
        }
        if (!redirectResponseUrl) {
          console.error('[AutoApply:OAuth] No response URL received');
          reject(new Error('No response URL received from OAuth flow.'));
          return;
        }
        console.log('[AutoApply:OAuth] Got redirect response URL');
        resolve(redirectResponseUrl);
      }
    );
  });

  // Extract the authorization code from the callback URL
  const url = new URL(responseUrl);
  const code = url.searchParams.get('code');

  if (!code) {
    console.error('[AutoApply:OAuth] No authorization code in response URL');
    throw new Error('No authorization code received from OpenRouter.');
  }

  console.log('[AutoApply:OAuth] Authorization code received, exchanging for API key...');
  // Exchange the code for an API key
  const apiKey = await exchangeCodeForKey(code, codeVerifier);
  console.log('[AutoApply:OAuth] API key received successfully');
  return { key: apiKey };
}

/**
 * Exchange an authorization code for an OpenRouter API key.
 * Must be called from the service worker (has host_permissions for CORS).
 */
async function exchangeCodeForKey(code: string, codeVerifier: string): Promise<string> {
  console.log('[AutoApply:OAuth] exchangeCodeForKey() sending POST to key exchange endpoint...');
  const response = await fetch(OPENROUTER_KEY_EXCHANGE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      code,
      code_verifier: codeVerifier,
      code_challenge_method: 'S256',
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    console.error(`[AutoApply:OAuth] Key exchange failed (${response.status}): ${errorText}`);
    throw new Error(`OpenRouter key exchange failed (${response.status}): ${errorText}`);
  }

  const data = await response.json();

  if (!data.key) {
    console.error('[AutoApply:OAuth] Response did not contain an API key:', data);
    throw new Error('OpenRouter response did not contain an API key.');
  }

  console.log('[AutoApply:OAuth] Key exchange successful');
  return data.key;
}

/**
 * Validate an OpenRouter API key by making a minimal test request.
 */
export async function validateOpenRouterKey(apiKey: string): Promise<{ isValid: boolean; error?: string }> {
  console.log(`[AutoApply:OAuth] validateOpenRouterKey() keyLength=${apiKey.length}`);
  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'anthropic/claude-sonnet-4-20250514',
        max_tokens: 5,
        messages: [{ role: 'user', content: 'test' }],
      }),
    });

    if (response.ok) {
      console.log('[AutoApply:OAuth] OpenRouter key is valid (200 OK)');
      return { isValid: true };
    }

    const status = response.status;
    const body = await response.text().catch(() => '');

    console.log(`[AutoApply:OAuth] Validation response: ${status} - ${body}`);

    // 401/403 = invalid key
    if (status === 401 || status === 403) {
      return { isValid: false, error: `Authentication failed (${status}). Key may be invalid or expired.` };
    }

    // Other errors (400, 429, etc.) mean the key is valid but request failed
    return { isValid: true };
  } catch (error) {
    console.error('[AutoApply:OAuth] Validation network error:', error);
    return { isValid: false, error: `Network error: ${error instanceof Error ? error.message : String(error)}` };
  }
}
