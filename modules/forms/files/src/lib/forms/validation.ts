// Zod building blocks for form values that HTML inputs cannot represent directly.
//
// Form state holds what the input holds: a number field holds the text the user typed ("", "0",
// "12.", "abc"), a date field holds a `YYYY-MM-DD` string or "". The schema turns that input into
// the output the application submits, so `z.input<typeof schema>` types the form state and
// `z.output<typeof schema>` types the submitted values:
//
//   const schema = z.object({ budget: optionalNumberInput({ min: 0 }) });
//   useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
//     resolver: zodResolver(schema),
//     defaultValues: { budget: "" },
//   });
//
// Empty optional values become `null`, not `undefined`, so a cleared value survives
// `JSON.stringify` and can clear the field on the backend.
import { z } from "zod";

import { compareDateOnly, type DateOnly, isDateOnly } from "@/utils/dates";

import {
  type FileConstraints,
  type FileLike,
  type FileValidationMessages,
  validateFiles,
} from "./files";

// Plain decimal notation only: no exponent, no hex, no thousands separators, no leading "+".
// Locale-specific decimal separators belong to the i18n layer.
const DECIMAL_PATTERN = /^-?\d+(?:\.\d+)?$/;
const INTEGER_PATTERN = /^-?\d+$/;

export type NumberInputParseResult =
  | { readonly kind: "empty" }
  | { readonly kind: "number"; readonly value: number }
  | { readonly kind: "invalid" };

/**
 * Reads the text of a number input. "" (or whitespace) is empty, which is different from "0".
 * Anything that is not a plain finite (and, with `integer`, safe integer) number is invalid; it is
 * never coerced to `NaN`, `0`, or a truncated value.
 */
export function parseNumberInput(
  text: string,
  { integer = false }: { readonly integer?: boolean } = {},
): NumberInputParseResult {
  const trimmed = text.trim();
  if (trimmed === "") return { kind: "empty" };
  if (!(integer ? INTEGER_PATTERN : DECIMAL_PATTERN).test(trimmed)) return { kind: "invalid" };
  const value = Number(trimmed);
  if (!Number.isFinite(value) || (integer && !Number.isSafeInteger(value))) {
    return { kind: "invalid" };
  }
  return { kind: "number", value: Object.is(value, -0) ? 0 : value };
}

/** The text a number input shows for a stored value (`null`/`undefined` show as empty). */
export function toNumberInputValue(value: number | null | undefined): string {
  return value === null || value === undefined || !Number.isFinite(value) ? "" : String(value);
}

export interface NumberInputOptions {
  readonly integer?: boolean;
  readonly min?: number;
  readonly max?: number;
  readonly messages?: {
    readonly required?: string;
    readonly invalid?: string;
    readonly min?: string;
    readonly max?: string;
  };
}

function checkNumber(
  text: string,
  options: NumberInputOptions,
  ctx: z.core.$RefinementCtx<string>,
  required: boolean,
): number | null {
  const result = parseNumberInput(text, options);
  const messages = options.messages ?? {};
  if (result.kind === "empty") {
    if (!required) return null;
    ctx.addIssue({ code: "custom", message: messages.required ?? "Enter a number." });
    return z.NEVER;
  }
  if (result.kind === "invalid") {
    const message =
      messages.invalid ?? (options.integer ? "Enter a whole number." : "Enter a valid number.");
    ctx.addIssue({ code: "custom", message });
    return z.NEVER;
  }
  if (options.min !== undefined && result.value < options.min) {
    ctx.addIssue({
      code: "custom",
      message: messages.min ?? `Enter ${options.min} or more.`,
    });
    return z.NEVER;
  }
  if (options.max !== undefined && result.value > options.max) {
    ctx.addIssue({
      code: "custom",
      message: messages.max ?? `Enter ${options.max} or less.`,
    });
    return z.NEVER;
  }
  return result.value;
}

/** Required number: input `string`, output `number`. */
export function numberInput(options: NumberInputOptions = {}) {
  return z.string().transform((text, ctx): number => checkNumber(text, options, ctx, true) ?? 0);
}

/** Optional number: input `string`, output `number | null` ("" becomes `null`). */
export function optionalNumberInput(options: NumberInputOptions = {}) {
  return z.string().transform((text, ctx) => checkNumber(text, options, ctx, false));
}

export interface DateOnlyInputOptions {
  /** Earliest accepted day (inclusive). */
  readonly min?: DateOnly;
  /** Latest accepted day (inclusive). */
  readonly max?: DateOnly;
  readonly messages?: {
    readonly required?: string;
    readonly invalid?: string;
    readonly min?: string;
    readonly max?: string;
  };
}

function checkDateOnly(
  value: string,
  options: DateOnlyInputOptions,
  ctx: z.core.$RefinementCtx<string>,
  required: boolean,
): DateOnly | null {
  const messages = options.messages ?? {};
  if (value === "") {
    if (!required) return null;
    ctx.addIssue({ code: "custom", message: messages.required ?? "Select a date." });
    return z.NEVER;
  }
  if (!isDateOnly(value)) {
    ctx.addIssue({ code: "custom", message: messages.invalid ?? "Enter a valid date." });
    return z.NEVER;
  }
  if (options.min !== undefined && compareDateOnly(value, options.min) < 0) {
    ctx.addIssue({ code: "custom", message: messages.min ?? `Select ${options.min} or later.` });
    return z.NEVER;
  }
  if (options.max !== undefined && compareDateOnly(value, options.max) > 0) {
    ctx.addIssue({ code: "custom", message: messages.max ?? `Select ${options.max} or earlier.` });
    return z.NEVER;
  }
  return value;
}

/** Required date-only value: input and output are `YYYY-MM-DD` strings (never a timestamp). */
export function dateOnlyInput(options: DateOnlyInputOptions = {}) {
  return z
    .string()
    .transform((value, ctx): DateOnly => checkDateOnly(value, options, ctx, true) ?? "");
}

/** Optional date-only value: "" becomes `null`. */
export function optionalDateOnlyInput(options: DateOnlyInputOptions = {}) {
  return z.string().transform((value, ctx) => checkDateOnly(value, options, ctx, false));
}

const RANGE_ORDER_MESSAGE = "The end date must be on or after the start date.";

export interface DateRangeInputOptions extends DateOnlyInputOptions {
  readonly messages?: DateOnlyInputOptions["messages"] & {
    /** Shown on `to` when it is before `from`. */
    readonly rangeOrder?: string;
  };
}

/**
 * An open date range: input `{ from: string; to: string }` ("" for an open end), output
 * `{ from: DateOnly | null; to: DateOnly | null }`. `to` before `from` is an error on `to`.
 */
export function dateRangeInput(options: DateRangeInputOptions = {}) {
  const end = optionalDateOnlyInput(options);
  const message = options.messages?.rangeOrder ?? RANGE_ORDER_MESSAGE;
  return z.object({ from: end, to: end }).superRefine((range, ctx) => {
    if (range.from !== null && range.to !== null && compareDateOnly(range.to, range.from) < 0) {
      ctx.addIssue({ code: "custom", path: ["to"], message });
    }
  });
}

/** A date range with both ends required: output `{ from: DateOnly; to: DateOnly }`. */
export function requiredDateRangeInput(options: DateRangeInputOptions = {}) {
  const end = dateOnlyInput(options);
  const message = options.messages?.rangeOrder ?? RANGE_ORDER_MESSAGE;
  return z.object({ from: end, to: end }).superRefine((range, ctx) => {
    if (compareDateOnly(range.to, range.from) < 0) {
      ctx.addIssue({ code: "custom", path: ["to"], message });
    }
  });
}

function isFileLike(value: unknown): value is FileLike {
  return (
    typeof value === "object" &&
    value !== null &&
    "name" in value &&
    typeof value.name === "string" &&
    "size" in value &&
    typeof value.size === "number" &&
    "type" in value &&
    typeof value.type === "string"
  );
}

export interface FileListInputOptions extends FileConstraints {
  /** Fewest files required (default 0). */
  readonly minFiles?: number;
  readonly messages?: FileValidationMessages & {
    /** A list entry that is not a file. */
    readonly invalid?: string;
    readonly minFiles?: (minFiles: number) => string;
  };
}

/**
 * A list of selected files validated with the same rules as the file input. Client-side checks are
 * a convenience for the user, never a security boundary.
 */
export function fileListInput<TFile extends FileLike = File>(options: FileListInputOptions = {}) {
  return z
    .array(
      z.custom<TFile>(isFileLike, { message: options.messages?.invalid ?? "Select a valid file." }),
    )
    .superRefine((files, ctx) => {
      const minFiles = options.minFiles ?? 0;
      if (files.length < minFiles) {
        ctx.addIssue({
          code: "custom",
          message:
            options.messages?.minFiles?.(minFiles) ??
            (minFiles === 1 ? "Select a file." : `Select at least ${minFiles} files.`),
        });
        return;
      }
      const { rejected } = validateFiles(files, options, [], options.messages);
      const first = rejected[0];
      if (first !== undefined) ctx.addIssue({ code: "custom", message: first.message });
    });
}
