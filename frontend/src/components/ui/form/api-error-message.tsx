import { ApiError } from '@/lib/api-error';

/**
 * Shows why an API call failed, with the field issues it listed when the
 * request did not pass the API's own validation.
 */
export const ApiErrorMessage = ({ error }: { error: unknown }) => {
  if (!(error instanceof ApiError)) {
    return null;
  }

  return (
    <div
      role="alert"
      className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700"
    >
      <p>{error.message}</p>
      {error.issues.length > 0 && (
        <ul className="mt-1 list-inside list-disc">
          {error.issues.map((issue) => (
            <li key={`${issue.path}: ${issue.message}`}>{issue.message}</li>
          ))}
        </ul>
      )}
    </div>
  );
};
