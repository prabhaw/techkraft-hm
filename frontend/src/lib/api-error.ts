import type { ValidationIssue } from '@/shared/api/types.gen';

type ErrorBody = {
  message?: unknown;
  error?: unknown;
};

/**
 * A failed API call, with the HTTP status and any field-level validation
 * issues the API reported alongside the message.
 */
export class ApiError extends Error {
  readonly status?: number;
  readonly issues: ValidationIssue[];

  constructor(
    message: string,
    {
      status,
      issues = [],
    }: { status?: number; issues?: ValidationIssue[] } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.issues = issues;
  }
}

const isValidationIssue = (value: unknown): value is ValidationIssue =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as ValidationIssue).message === 'string';

const readMessage = (error: unknown): string | undefined => {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }

  const { message } = error as ErrorBody;

  return typeof message === 'string' && message.length > 0
    ? message
    : undefined;
};

const readIssues = (error: unknown): ValidationIssue[] => {
  if (typeof error !== 'object' || error === null) {
    return [];
  }

  const { error: issues } = error as ErrorBody;

  return Array.isArray(issues) ? issues.filter(isValidationIssue) : [];
};

const NETWORK_ERROR_MESSAGE =
  'Could not reach the server. Check your connection and try again.';

/**
 * Turns whatever the generated API client hands back for a failed request into
 * an `ApiError`. The client gives the API's JSON body, the plain-text body, or
 * the error `fetch` threw when the request never got a response.
 */
export const toApiError = (
  error: unknown,
  response?: Response,
  fallback = 'Something went wrong. Please try again.',
): ApiError => {
  if (error instanceof ApiError) {
    return error;
  }

  // No response means the request never made it to the API.
  const message = response
    ? (readMessage(error) ?? fallback)
    : NETWORK_ERROR_MESSAGE;

  return new ApiError(message, {
    status: response?.status,
    issues: readIssues(error),
  });
};
