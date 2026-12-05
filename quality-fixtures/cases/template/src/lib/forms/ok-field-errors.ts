// expect: clean
import { isApiError } from "@/lib/api/errors";
import { mapFieldErrors } from "@/lib/forms/field-errors.api";

export function mapExampleErrors(error: unknown) {
  if (!isApiError(error)) return undefined;
  return mapFieldErrors<{ name: string }>(error.fieldErrors, { fields: ["name"] });
}
