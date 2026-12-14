/**
 * Only paths inside the app are accepted, so a crafted link cannot send the
 * user to another site after signing in.
 */
export const getRedirectTo = (value: string | null): string | null =>
  value && value.startsWith('/') && !value.startsWith('//') ? value : null;
