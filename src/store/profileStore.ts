import { db, DEFAULT_PROFILE } from './db';
import type { UserProfile, ApiSettings, ApiProvider } from '@/types';

const API_KEY_STORAGE_KEY = 'autoapply_api_settings';

export const profileStore = {
  async get(): Promise<UserProfile> {
    console.log('[AutoApply:ProfileStore] get() loading profile...');
    const profiles = await db.profile.toArray();
    if (profiles.length === 0) {
      console.log('[AutoApply:ProfileStore] No profile found, creating default profile');
      const id = await db.profile.add({
        ...DEFAULT_PROFILE,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      return (await db.profile.get(id))!;
    }
    console.log(`[AutoApply:ProfileStore] Profile loaded (id=${profiles[0].id})`);
    return profiles[0];
  },

  async update(updates: Partial<UserProfile>): Promise<void> {
    console.log('[AutoApply:ProfileStore] update() keys:', Object.keys(updates).join(', '));
    const profile = await this.get();
    await db.profile.update(profile.id!, {
      ...updates,
      updatedAt: Date.now(),
    });
    console.log('[AutoApply:ProfileStore] Profile updated successfully');
  },

  async getApiSettings(): Promise<ApiSettings> {
    console.log('[AutoApply:ProfileStore] getApiSettings() loading...');
    return new Promise((resolve) => {
      chrome.storage.local.get(API_KEY_STORAGE_KEY, (result) => {
        const settings = result[API_KEY_STORAGE_KEY] as ApiSettings | undefined;
        if (settings) {
          console.log(`[AutoApply:ProfileStore] getApiSettings() provider=${settings.provider} valid=${settings.isValid}`);
        } else {
          console.log('[AutoApply:ProfileStore] getApiSettings() no settings found, returning defaults');
        }
        resolve(
          settings || {
            provider: 'openrouter' as ApiProvider,
            apiKey: '',
            isValid: false,
            lastValidated: 0,
          }
        );
      });
    });
  },

  async saveApiSettings(settings: ApiSettings): Promise<void> {
    console.log(`[AutoApply:ProfileStore] saveApiSettings() provider=${settings.provider} valid=${settings.isValid}`);
    return new Promise((resolve) => {
      chrome.storage.local.set({ [API_KEY_STORAGE_KEY]: settings }, resolve);
    });
  },

  async validateApiKey(apiKey: string, provider: ApiProvider = 'openai'): Promise<{ isValid: boolean; error?: string }> {
    console.log(`[AutoApply:ProfileStore] validateApiKey() provider=${provider} keyLength=${apiKey.length}`);
    try {
      // Route validation through the background service worker,
      // since only the service worker has host_permissions CORS access in MV3
      const response = await chrome.runtime.sendMessage({
        type: 'VALIDATE_API_KEY',
        payload: { apiKey, provider },
      });
      if (response?.isValid) {
        console.log('[AutoApply:ProfileStore] API key validated successfully');
        return { isValid: true };
      }
      console.warn('[AutoApply:ProfileStore] API key validation failed:', response?.error);
      return { isValid: false, error: response?.error || 'Validation failed. Check your API key.' };
    } catch (err) {
      console.error('[AutoApply:ProfileStore] validateApiKey() error:', err);
      return { isValid: false, error: `Could not reach service worker: ${err instanceof Error ? err.message : String(err)}` };
    }
  },

  async startOpenRouterOAuth(): Promise<{ key?: string; error?: string }> {
    console.log('[AutoApply:ProfileStore] startOpenRouterOAuth() initiating...');
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'OPENROUTER_OAUTH',
      });
      if (response?.key) {
        console.log('[AutoApply:ProfileStore] OAuth completed successfully');
      } else {
        console.warn('[AutoApply:ProfileStore] OAuth returned no key:', response?.error);
      }
      return response || { error: 'No response from service worker.' };
    } catch (err) {
      console.error('[AutoApply:ProfileStore] OAuth failed:', err);
      return { error: `OAuth failed: ${err instanceof Error ? err.message : String(err)}` };
    }
  },
};
