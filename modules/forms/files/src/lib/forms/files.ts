// Client-side file checks for file inputs and form schemas.
//
// These checks give fast feedback; they are NOT a security boundary. The file name, size, and MIME
// type all come from the user's machine and can be forged. The backend must validate size and type
// again, inspect the content, authorize the storage location, and scan for malware.

/** The parts of a `File` the checks read. A `File` satisfies it; tests can pass plain objects. */
export interface FileLike {
  readonly name: string;
  readonly size: number;
  readonly type: string;
  readonly lastModified?: number;
}

export interface FileConstraints {
  /**
   * Accepted types, as in the `accept` attribute: MIME types (`application/pdf`), wildcards
   * (`image/*`), or extensions (`.csv`). Empty or omitted accepts every type.
   */
  readonly accept?: readonly string[];
  /** Largest accepted size in bytes. */
  readonly maxSizeBytes?: number;
  /** Most files the field holds, including the ones already selected. */
  readonly maxFiles?: number;
}

export type FileRejectionCode = "file-type" | "file-too-large" | "empty-file" | "too-many-files";

export interface FileRejection<TFile extends FileLike = FileLike> {
  readonly file: TFile;
  readonly code: FileRejectionCode;
  readonly message: string;
}

export interface FileValidationResult<TFile extends FileLike = FileLike> {
  readonly accepted: TFile[];
  readonly rejected: FileRejection<TFile>[];
}

/** Display messages for rejections, for example localized ones. The `code` never changes. */
export interface FileValidationMessages {
  readonly type?: (file: FileLike) => string;
  readonly empty?: (file: FileLike) => string;
  readonly tooLarge?: (file: FileLike, maxSizeBytes: number) => string;
  readonly tooMany?: (maxFiles: number) => string;
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot).toLowerCase();
}

/** True when the file's MIME type or extension matches one of the `accept` entries. */
export function matchesAccept(file: FileLike, accept: readonly string[] | undefined): boolean {
  if (accept === undefined || accept.length === 0) return true;
  const type = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  const extension = extensionOf(file.name);
  return accept.some((entry) => {
    const rule = entry.trim().toLowerCase();
    if (rule === "") return false;
    if (rule.startsWith(".")) return extension !== "" && extension === rule;
    if (rule.endsWith("/*")) return type.startsWith(rule.slice(0, -1));
    return type === rule;
  });
}

/**
 * Human-readable size with binary units (`1.5 MB` means 1.5 × 1024² bytes). With a `locale`, the
 * number uses that locale's decimal separator (`1,5 MB` in Turkish); without one it is always
 * `1.5 MB`, never the runtime's default locale, so server and browser output match.
 */
export function formatFileSize(bytes: number, locale?: string): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const rounded = unit === 0 || value >= 10 ? Math.round(value) : Math.round(value * 10) / 10;
  const number =
    locale === undefined
      ? String(rounded)
      : new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(rounded);
  return `${number} ${units[unit]}`;
}

/** Identity of a selected file for lists and duplicate detection (name, size, modification time). */
export function fileKey(file: FileLike): string {
  return `${file.name}:${file.size}:${file.lastModified ?? 0}`;
}

/**
 * Splits newly selected files into accepted and rejected ones. `existing` files count toward
 * `maxFiles`; a file identical to an existing one (same `fileKey`) is skipped silently.
 */
export function validateFiles<TFile extends FileLike>(
  files: readonly TFile[],
  constraints: FileConstraints,
  existing: readonly FileLike[] = [],
  messages: FileValidationMessages = {},
): FileValidationResult<TFile> {
  const accepted: TFile[] = [];
  const rejected: FileRejection<TFile>[] = [];
  const seen = new Set(existing.map(fileKey));

  for (const file of files) {
    const key = fileKey(file);
    if (seen.has(key)) continue;
    if (!matchesAccept(file, constraints.accept)) {
      rejected.push({
        file,
        code: "file-type",
        message: messages.type?.(file) ?? `${file.name} is not an accepted type.`,
      });
    } else if (file.size === 0) {
      rejected.push({
        file,
        code: "empty-file",
        message: messages.empty?.(file) ?? `${file.name} is empty.`,
      });
    } else if (constraints.maxSizeBytes !== undefined && file.size > constraints.maxSizeBytes) {
      rejected.push({
        file,
        code: "file-too-large",
        message:
          messages.tooLarge?.(file, constraints.maxSizeBytes) ??
          `${file.name} is larger than ${formatFileSize(constraints.maxSizeBytes)}.`,
      });
    } else if (
      constraints.maxFiles !== undefined &&
      existing.length + accepted.length >= constraints.maxFiles
    ) {
      rejected.push({
        file,
        code: "too-many-files",
        message:
          messages.tooMany?.(constraints.maxFiles) ??
          `Select at most ${constraints.maxFiles} ${constraints.maxFiles === 1 ? "file" : "files"}.`,
      });
    } else {
      accepted.push(file);
      seen.add(key);
    }
  }
  return { accepted, rejected };
}

/**
 * Appends files under one field name. Send the result as the request `body` of the P6 client and
 * never set `Content-Type` yourself: the runtime adds the multipart boundary.
 */
export function appendFiles(
  formData: FormData,
  fieldName: string,
  files: readonly Blob[],
): FormData {
  for (const file of files) formData.append(fieldName, file);
  return formData;
}
