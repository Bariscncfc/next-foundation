// Localized validation without global state. Zod's global configuration (`z.config`) is shared by
// every request on the server, so it must never hold a locale. Instead:
//
// - `createValidationErrorMap(t)` builds a per-parse error map for Zod's built-in checks:
//     zodResolver(schema, { error: errorMap })        // forms
//     schema.safeParse(input, { error: errorMap })    // server actions, route handlers
//   Messages set on a schema (`z.string().min(3, "…")`) still win over the map.
// - `createLocalizedValidators(t, locale)` wraps the P9 builders with localized messages.
// - `createFieldErrorCodeMessages(t)` turns stable backend error codes into display messages for
//   `mapFieldErrors({ messageForCode })`.
//
// Error codes (`too_short`, `file-too-large`) are machine-readable contracts and never translated or
// shown; only the display message is localized.
import type { useTranslations } from "next-intl";
import type { z } from "zod";

import { type FileLike, type FileValidationMessages, formatFileSize } from "@/lib/forms/files";
import {
  dateOnlyInput,
  type DateOnlyInputOptions,
  dateRangeInput,
  type DateRangeInputOptions,
  fileListInput,
  type FileListInputOptions,
  numberInput,
  type NumberInputOptions,
  optionalDateOnlyInput,
  optionalNumberInput,
  requiredDateRangeInput,
} from "@/lib/forms/validation";
import { type DateOnly, formatDateOnly } from "@/utils/dates";

import type { Locale } from "./config";
import { getDateFnsLocale } from "./date-locale";

type ValidationTranslator = ReturnType<typeof useTranslations<"validation">>;

const toNumber = (value: number | bigint) => Number(value);

/** Per-parse error map for Zod's built-in issues. Returns `undefined` for issues it does not cover. */
export function createValidationErrorMap(t: ValidationTranslator): z.core.$ZodErrorMap {
  return (issue) => {
    switch (issue.code) {
      case "invalid_type":
        return issue.input === undefined || issue.input === null ? t("required") : t("invalid");
      case "too_small": {
        const minimum = toNumber(issue.minimum);
        if (issue.origin === "string") {
          return minimum <= 1 ? t("required") : t("text.tooShort", { minimum });
        }
        if (issue.origin === "number" || issue.origin === "int")
          return t("number.min", { min: minimum });
        if (issue.origin === "array" || issue.origin === "set") {
          return minimum <= 1 ? t("selection.required") : t("selection.tooFew", { minimum });
        }
        return t("invalid");
      }
      case "too_big": {
        const maximum = toNumber(issue.maximum);
        if (issue.origin === "string") return t("text.tooLong", { maximum });
        if (issue.origin === "number" || issue.origin === "int")
          return t("number.max", { max: maximum });
        if (issue.origin === "array" || issue.origin === "set") {
          return t("selection.tooMany", { maximum });
        }
        return t("invalid");
      }
      case "invalid_format":
        if (issue.format === "email") return t("text.email");
        if (issue.format === "url") return t("text.url");
        return t("invalid");
      case "invalid_value":
      case "not_multiple_of":
        return t("invalid");
      default:
        return undefined;
    }
  };
}

/** Localized rejection messages for file inputs and `fileListInput`. */
export function fileValidationMessages(
  t: ValidationTranslator,
  locale: Locale,
): FileValidationMessages & { invalid: string; minFiles: (minFiles: number) => string } {
  return {
    invalid: t("file.invalid"),
    minFiles: (count) => t("file.minFiles", { count }),
    type: (file: FileLike) => t("file.type", { name: file.name }),
    empty: (file: FileLike) => t("file.empty", { name: file.name }),
    tooLarge: (file: FileLike, maxSizeBytes: number) =>
      t("file.tooLarge", { name: file.name, size: formatFileSize(maxSizeBytes, locale) }),
    tooMany: (max: number) => t("file.tooMany", { max }),
  };
}

/**
 * The P9 schema builders with localized default messages. Messages passed by the caller still win.
 * Build the validators where the locale is known (per request on the server, per render in a
 * Client Component); never cache them in module scope.
 */
export function createLocalizedValidators(t: ValidationTranslator, locale: Locale) {
  const dateFnsLocale = getDateFnsLocale(locale);
  const formatDate = (value: DateOnly) => formatDateOnly(value, "PP", { locale: dateFnsLocale });

  const numberMessages = (options: NumberInputOptions): NumberInputOptions["messages"] => ({
    required: t("number.required"),
    invalid: options.integer ? t("number.integer") : t("number.invalid"),
    ...(options.min === undefined ? {} : { min: t("number.min", { min: options.min }) }),
    ...(options.max === undefined ? {} : { max: t("number.max", { max: options.max }) }),
    ...options.messages,
  });

  const dateMessages = (options: DateRangeInputOptions): DateRangeInputOptions["messages"] => ({
    required: t("date.required"),
    invalid: t("date.invalid"),
    ...(options.min === undefined ? {} : { min: t("date.min", { min: formatDate(options.min) }) }),
    ...(options.max === undefined ? {} : { max: t("date.max", { max: formatDate(options.max) }) }),
    rangeOrder: t("date.rangeOrder"),
    ...options.messages,
  });

  return {
    numberInput: (options: NumberInputOptions = {}) =>
      numberInput({ ...options, messages: numberMessages(options) }),
    optionalNumberInput: (options: NumberInputOptions = {}) =>
      optionalNumberInput({ ...options, messages: numberMessages(options) }),
    dateOnlyInput: (options: DateOnlyInputOptions = {}) =>
      dateOnlyInput({ ...options, messages: dateMessages(options) }),
    optionalDateOnlyInput: (options: DateOnlyInputOptions = {}) =>
      optionalDateOnlyInput({ ...options, messages: dateMessages(options) }),
    dateRangeInput: (options: DateRangeInputOptions = {}) =>
      dateRangeInput({ ...options, messages: dateMessages(options) }),
    requiredDateRangeInput: (options: DateRangeInputOptions = {}) =>
      requiredDateRangeInput({ ...options, messages: dateMessages(options) }),
    fileListInput: <TFile extends FileLike = File>(options: FileListInputOptions = {}) =>
      fileListInput<TFile>({
        ...options,
        messages: { ...fileValidationMessages(t, locale), ...options.messages },
      }),
  };
}

/**
 * Stable backend validation codes and their message keys. Extend it with the codes your API
 * documents; unknown codes keep the backend's message.
 */
const FIELD_ERROR_CODES = {
  required: "required",
  invalid: "invalid",
  too_short: "tooShort",
  too_long: "tooLong",
  out_of_range: "outOfRange",
  already_exists: "alreadyExists",
} as const;

/** `messageForCode` for `mapFieldErrors` / `handleSubmitError`. */
export function createFieldErrorCodeMessages(t: ValidationTranslator) {
  return (code: string): string | undefined =>
    Object.hasOwn(FIELD_ERROR_CODES, code)
      ? t(`codes.${FIELD_ERROR_CODES[code as keyof typeof FIELD_ERROR_CODES]}`)
      : undefined;
}
