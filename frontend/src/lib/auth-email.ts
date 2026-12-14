const EMAIL_KEY = 'auth-email';

const getStorage = (): Storage | null =>
  typeof window === 'undefined' ? null : window.localStorage;

/**
 * The email of the person using the app. The API has no sign-in, so this is
 * what identifies the user. It is kept in local storage to survive a reload.
 */
export const getAuthEmail = (): string | null =>
  getStorage()?.getItem(EMAIL_KEY) ?? null;

export const setAuthEmail = (email: string): void => {
  getStorage()?.setItem(EMAIL_KEY, email);
};

export const clearAuthEmail = (): void => {
  getStorage()?.removeItem(EMAIL_KEY);
};
