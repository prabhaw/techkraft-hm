import { configureAuth } from 'react-query-auth';
import { z } from 'zod';

import { getUserProfile, registerUser } from '@/shared/api/sdk.gen';
import type { RegisterRequest, UserProfile } from '@/shared/api/types.gen';

import { toApiError } from './api-error';
import { clearAuthEmail, getAuthEmail, setAuthEmail } from './auth-email';
import { emailSchema } from './schemas';

// api call definitions for auth (types, schemas, requests):
// these are not part of features as this is a module shared across features

// The API has no sign-in. Signing in only means checking that the email belongs
// to a registered user, and remembering that email for the next visit.

const getUser = async (): Promise<UserProfile | null> => {
  const email = getAuthEmail();

  if (!email) {
    return null;
  }

  const { data, error, response } = await getUserProfile({ query: { email } });

  if (data?.data) {
    return data.data;
  }

  // The email no longer belongs to a user, so nobody is signed in.
  if (response?.status === 404) {
    clearAuthEmail();

    return null;
  }

  throw toApiError(error, response, 'Could not load your profile');
};

const logout = (): Promise<void> => {
  clearAuthEmail();

  return Promise.resolve();
};

export const loginInputSchema = z.object({
  email: emailSchema,
});

export type LoginInput = z.infer<typeof loginInputSchema>;

export const registerInputSchema = z.object({
  email: emailSchema,
  firstName: z
    .string()
    .trim()
    .min(2, 'First name must be at least 2 characters'),
  // The API does not take a last name yet, so it can be left blank.
  lastName: z.string().trim().optional(),
});

export type RegisterInput = z.infer<typeof registerInputSchema>;

const loginWithEmail = async ({
  email,
}: LoginInput): Promise<UserProfile | null> => {
  const { data, error, response } = await getUserProfile({ query: { email } });

  if (!data?.data) {
    throw toApiError(error, response, 'Could not sign in');
  }

  setAuthEmail(email);

  return data.data;
};

const registerWithEmail = async ({
  email,
  firstName,
  lastName,
}: RegisterInput): Promise<UserProfile | null> => {
  // The API documents only email and firstName. The last name goes along with
  // the request so that it is stored once the API accepts it.
  const body: RegisterRequest & { lastName?: string } = {
    email,
    firstName,
    lastName: lastName || undefined,
  };

  const { data, error, response } = await registerUser({ body });

  if (!data?.data) {
    throw toApiError(error, response, 'Could not create the account');
  }

  setAuthEmail(email);

  return data.data;
};

const authConfig = {
  userFn: getUser,
  loginFn: loginWithEmail,
  registerFn: registerWithEmail,
  logoutFn: logout,
};

export const { useUser, useLogin, useRegister, useLogout, AuthLoader } =
  configureAuth<UserProfile | null, Error, LoginInput, RegisterInput>(
    authConfig,
  );
