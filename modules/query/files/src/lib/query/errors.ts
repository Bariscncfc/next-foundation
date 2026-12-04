// Safe presentation of query and mutation failures. `ApiError.message` is generic by construction
// (the API layer never copies backend text onto it); anything else is replaced by a fixed sentence
// so a thrown `Error`, a Zod issue, or a stack trace can never reach the screen.
import { isApiError } from "../api/errors.ts";

const GENERIC_MESSAGE = "Something went wrong. Please try again.";

export interface QueryErrorDescription {
  readonly message: string;
  /** Support reference (the request id), when the backend sent one. */
  readonly reference: string | undefined;
}

export function describeQueryError(error: unknown): QueryErrorDescription {
  if (isApiError(error)) return { message: error.message, reference: error.requestId };
  return { message: GENERIC_MESSAGE, reference: undefined };
}
