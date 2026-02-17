import { useState, useEffect } from 'react';
import { profileStore } from '@/store/profileStore';
import type { ApiSettings as ApiSettingsType, ApiProvider } from '@/types';

export function ApiSettings() {
  const [provider, setProvider] = useState<ApiProvider>('openrouter');
  const [apiKey, setApiKey] = useState('');
  const [isValid, setIsValid] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [isOAuthLoading, setIsOAuthLoading] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    console.log('[AutoApply:ApiSettings] loadSettings() loading...');
    const settings = await profileStore.getApiSettings();
    console.log(`[AutoApply:ApiSettings] loadSettings() provider=${settings.provider} valid=${settings.isValid}`);
    setProvider(settings.provider || 'openrouter');
    if (settings.apiKey) {
      setApiKey(settings.apiKey);
      setIsValid(settings.isValid);
    }
  };

  // ===== OpenRouter OAuth =====

  const handleOpenRouterLogin = async () => {
    console.log('[AutoApply:ApiSettings] handleOpenRouterLogin() starting OAuth...');
    setIsOAuthLoading(true);
    setMessage(null);

    const result = await profileStore.startOpenRouterOAuth();

    if (result.key) {
      console.log('[AutoApply:ApiSettings] OpenRouter login successful');
      setApiKey(result.key);
      setIsValid(true);
      setProvider('openrouter');
      setMessage({ type: 'success', text: 'Connected to OpenRouter successfully!' });
    } else {
      console.error('[AutoApply:ApiSettings] OpenRouter login failed:', result.error);
      setMessage({ type: 'error', text: result.error || 'Failed to connect to OpenRouter.' });
    }

    setIsOAuthLoading(false);
  };

  // ===== ChatGPT / OpenAI API Key =====

  const validateAndSaveOpenAIKey = async () => {
    console.log('[AutoApply:ApiSettings] validateAndSaveOpenAIKey() starting...');
    const cleanedKey = apiKey.replace(/[^\x20-\x7E]/g, '').trim();

    if (!cleanedKey) {
      console.warn('[AutoApply:ApiSettings] Empty API key after sanitization');
      setMessage({ type: 'error', text: 'Please enter an API key' });
      return;
    }

    if (cleanedKey !== apiKey) {
      console.log('[AutoApply:ApiSettings] Key had non-ASCII characters, cleaned');
      setApiKey(cleanedKey);
    }

    setIsValidating(true);
    setMessage(null);

    console.log(`[AutoApply:ApiSettings] Validating OpenAI key (length: ${cleanedKey.length})...`);
    const result = await profileStore.validateApiKey(cleanedKey, 'openai');

    const settings: ApiSettingsType = {
      provider: 'openai',
      apiKey: cleanedKey,
      isValid: result.isValid,
      lastValidated: Date.now(),
    };

    await profileStore.saveApiSettings(settings);
    setIsValid(result.isValid);
    setProvider('openai');
    setIsValidating(false);

    if (result.isValid) {
      console.log('[AutoApply:ApiSettings] OpenAI key validated and saved successfully');
      setMessage({ type: 'success', text: 'ChatGPT API key is valid and saved!' });
    } else {
      console.warn('[AutoApply:ApiSettings] OpenAI key validation failed:', result.error);
      setMessage({ type: 'error', text: result.error || 'Invalid API key. Please check and try again.' });
    }
  };

  // ===== Disconnect / Clear =====

  const disconnect = async () => {
    console.log(`[AutoApply:ApiSettings] disconnect() clearing ${provider} settings`);
    setApiKey('');
    setIsValid(false);
    await profileStore.saveApiSettings({
      provider,
      apiKey: '',
      isValid: false,
      lastValidated: 0,
    });
    console.log('[AutoApply:ApiSettings] Disconnected successfully');
    setMessage({ type: 'success', text: 'Disconnected.' });
  };

  // ===== Switch Provider Tab =====

  const switchProvider = (newProvider: ApiProvider) => {
    console.log(`[AutoApply:ApiSettings] switchProvider() from ${provider} to ${newProvider}`);
    setProvider(newProvider);
    setMessage(null);
    // Don't clear key when switching — allow user to have keys for both
  };

  return (
    <div className="p-4 space-y-4">
      <div>
        <h2 className="text-base font-semibold mb-1">AI Provider</h2>
        <p className="text-xs text-[var(--color-text-secondary)] mb-3">
          Connect an AI provider to enable resume parsing, job matching, and cover letter generation.
        </p>
      </div>

      {/* Status indicator */}
      <div className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm ${
        isValid
          ? 'bg-green-50 text-green-700 border border-green-200'
          : 'bg-amber-50 text-amber-700 border border-amber-200'
      }`}>
        <span className={`w-2 h-2 rounded-full ${isValid ? 'bg-green-500' : 'bg-amber-500'}`} />
        {isValid
          ? `Connected via ${provider === 'openrouter' ? 'OpenRouter' : 'ChatGPT'}`
          : 'No AI provider connected'
        }
      </div>

      {/* Provider Tabs */}
      <div className="flex border border-[var(--color-border)] rounded-lg overflow-hidden">
        <button
          onClick={() => switchProvider('openrouter')}
          className={`flex-1 px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
            provider === 'openrouter'
              ? 'bg-[var(--color-primary)] text-white'
              : 'bg-white text-[var(--color-text-secondary)] hover:bg-gray-50'
          }`}
        >
          OpenRouter (Login)
        </button>
        <button
          onClick={() => switchProvider('openai')}
          className={`flex-1 px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
            provider === 'openai'
              ? 'bg-[var(--color-primary)] text-white'
              : 'bg-white text-[var(--color-text-secondary)] hover:bg-gray-50'
          }`}
        >
          ChatGPT (API Key)
        </button>
      </div>

      {/* Provider-specific UI */}
      {provider === 'openrouter' ? (
        <OpenRouterPanel
          isValid={isValid && provider === 'openrouter'}
          isLoading={isOAuthLoading}
          apiKey={apiKey}
          onLogin={handleOpenRouterLogin}
          onDisconnect={disconnect}
        />
      ) : (
        <ChatGPTPanel
          apiKey={apiKey}
          setApiKey={setApiKey}
          showKey={showKey}
          setShowKey={setShowKey}
          isValid={isValid && provider === 'openai'}
          isValidating={isValidating}
          onValidate={validateAndSaveOpenAIKey}
          onClear={disconnect}
        />
      )}

      {/* Message */}
      {message && (
        <div className={`text-sm px-3 py-2 rounded-lg ${
          message.type === 'success'
            ? 'bg-green-50 text-green-700'
            : 'bg-red-50 text-red-700'
        }`}>
          {message.text}
        </div>
      )}
    </div>
  );
}

// ===== OpenRouter Panel =====

function OpenRouterPanel({
  isValid,
  isLoading,
  apiKey,
  onLogin,
  onDisconnect,
}: {
  isValid: boolean;
  isLoading: boolean;
  apiKey: string;
  onLogin: () => void;
  onDisconnect: () => void;
}) {
  return (
    <div className="space-y-3">
      <p className="text-xs text-[var(--color-text-secondary)]">
        Sign in with your OpenRouter account to use Claude and other AI models. OpenRouter supports Google, GitHub, and email login.
      </p>

      {isValid ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2 px-3 py-2.5 bg-green-50 border border-green-200 rounded-lg">
            <span className="text-green-600 text-lg">&#10003;</span>
            <div className="flex-1">
              <p className="text-sm font-medium text-green-700">Connected to OpenRouter</p>
              <p className="text-xs text-green-600 font-mono truncate">
                {apiKey ? `${apiKey.substring(0, 12)}...${apiKey.substring(apiKey.length - 4)}` : ''}
              </p>
            </div>
          </div>
          <button
            onClick={onDisconnect}
            className="w-full px-4 py-2 border border-red-200 text-red-600 rounded-lg text-sm hover:bg-red-50 cursor-pointer transition-colors"
          >
            Disconnect
          </button>
        </div>
      ) : (
        <button
          onClick={onLogin}
          disabled={isLoading}
          className="w-full px-4 py-2.5 bg-[var(--color-primary)] text-white rounded-lg text-sm font-medium hover:bg-[var(--color-primary-hover)] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors flex items-center justify-center gap-2"
        >
          {isLoading ? (
            <>
              <span className="animate-spin inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
              Connecting...
            </>
          ) : (
            'Sign in with OpenRouter'
          )}
        </button>
      )}

      <div className="text-xs text-[var(--color-text-secondary)] space-y-1 pt-2 border-t border-[var(--color-border)]">
        <p className="font-medium">Why OpenRouter?</p>
        <ul className="list-disc list-inside space-y-0.5 ml-1">
          <li>One-click login (no API key needed)</li>
          <li>Access to Claude and 100+ other models</li>
          <li>Pay-per-use with your OpenRouter balance</li>
          <li>Create a free account at openrouter.ai</li>
        </ul>
      </div>
    </div>
  );
}

// ===== ChatGPT Panel =====

function ChatGPTPanel({
  apiKey,
  setApiKey,
  showKey,
  setShowKey,
  isValid,
  isValidating,
  onValidate,
  onClear,
}: {
  apiKey: string;
  setApiKey: (key: string) => void;
  showKey: boolean;
  setShowKey: (show: boolean) => void;
  isValid: boolean;
  isValidating: boolean;
  onValidate: () => void;
  onClear: () => void;
}) {
  return (
    <div className="space-y-3">
      <p className="text-xs text-[var(--color-text-secondary)]">
        Enter your OpenAI API key to use ChatGPT (GPT-4o). Your key is stored locally and never shared.
      </p>

      {/* API Key Input */}
      <div className="space-y-2">
        <label className="block text-sm font-medium">API Key</label>
        <div className="relative">
          <input
            type={showKey ? 'text' : 'password'}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="sk-..."
            className="w-full px-3 py-2 pr-20 border border-[var(--color-border)] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] focus:border-transparent"
          />
          <button
            onClick={() => setShowKey(!showKey)}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text)] cursor-pointer"
          >
            {showKey ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>

      {/* Actions */}
      <div className="flex gap-2">
        <button
          onClick={onValidate}
          disabled={isValidating || !apiKey.trim()}
          className="flex-1 px-4 py-2 bg-[var(--color-primary)] text-white rounded-lg text-sm font-medium hover:bg-[var(--color-primary-hover)] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          {isValidating ? 'Validating...' : 'Validate & Save'}
        </button>
        {isValid && (
          <button
            onClick={onClear}
            className="px-4 py-2 border border-[var(--color-border)] rounded-lg text-sm text-[var(--color-text-secondary)] hover:bg-gray-50 cursor-pointer transition-colors"
          >
            Clear
          </button>
        )}
      </div>

      {/* Help text */}
      <div className="text-xs text-[var(--color-text-secondary)] space-y-1 pt-2 border-t border-[var(--color-border)]">
        <p className="font-medium">How to get an API key:</p>
        <ol className="list-decimal list-inside space-y-0.5 ml-1">
          <li>Go to platform.openai.com</li>
          <li>Sign in or create an account</li>
          <li>Navigate to API Keys section</li>
          <li>Create a new key and paste it above</li>
        </ol>
      </div>
    </div>
  );
}
