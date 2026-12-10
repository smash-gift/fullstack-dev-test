/** The error envelope shared by the backend, the Route Handler and the UI. */
export type ErrorBody = { error: { code: string; message: string } };

export const GENERIC_ERROR_MESSAGE = "Something went wrong. Please try again.";

export function errorBody(code: string, message: string): ErrorBody {
  return { error: { code, message } };
}
