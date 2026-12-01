import { Preferences } from '@capacitor/preferences';

export const storage = {
  async getString(key: string): Promise<string | null> {
    try {
      const result = await Preferences.get({ key });
      if (result.value !== null && result.value !== undefined) {
        return result.value;
      }
    } catch {
      // Fallback to localStorage in standard web environments
    }
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },

  async setString(key: string, value: string): Promise<void> {
    try {
      await Preferences.set({ key, value });
    } catch {
      // Ignore if Preferences unavailable
    }
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage quota errors
    }
  },

  async remove(key: string): Promise<void> {
    try {
      await Preferences.remove({ key });
    } catch {
      // Ignore
    }
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore
    }
  },

  async getJson<T>(key: string, fallback: T): Promise<T> {
    const raw = await this.getString(key);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  },

  async setJson<T>(key: string, value: T): Promise<void> {
    await this.setString(key, JSON.stringify(value));
  },
};
