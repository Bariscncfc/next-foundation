"use client";

import { FileIcon, Loader2Icon, UploadIcon, XIcon } from "lucide-react";
import { type DragEvent, type Ref, useCallback, useState } from "react";
import type { FieldPathByValue, FieldValues } from "react-hook-form";

import {
  type FormControlProps,
  FormField,
  type FormFieldBaseProps,
} from "@/components/shared/forms/form-field";
import { Button } from "@/components/ui/button";
import {
  type FileConstraints,
  fileKey,
  type FileRejection,
  type FileValidationMessages,
  formatFileSize,
  validateFiles,
} from "@/lib/forms/files";
import { cn } from "@/utils/cn";

export interface FormFileUploadProps<
  TFieldValues extends FieldValues,
  TName extends FieldPathByValue<TFieldValues, File[] | undefined>,
  TTransformedValues,
>
  extends FormFieldBaseProps<TFieldValues, TName, TTransformedValues>, FileConstraints {
  /** Show image thumbnails. Object URLs are revoked when a preview unmounts. */
  readonly showPreviews?: boolean;
  /** The files are being uploaded; selection is locked and an indeterminate indicator shows. */
  readonly pending?: boolean;
  readonly pendingLabel?: string;
  readonly browseLabel?: string;
  readonly dropLabel?: string;
  /** Accessible name of the selected-file list. */
  readonly selectedFilesLabel?: string;
  /** Accessible name of a file's remove button; `{name}` is replaced by the file name. */
  readonly removeLabel?: string;
  /** Rejection messages, for example localized ones. */
  readonly messages?: FileValidationMessages;
  /** Formats file sizes in the list. Defaults to `formatFileSize` (`1.5 MB`). */
  readonly formatSize?: (bytes: number) => string;
}

// Holds the *selected* `File` objects in form state until submit; they are not uploaded yet and must
// never be copied into persisted or global stores. Validation here is for feedback only and is not
// a security boundary (see `@/lib/forms/files`). Progress is shown as indeterminate because
// `fetch` exposes no upload progress.
export function FormFileUpload<
  TFieldValues extends FieldValues,
  TName extends FieldPathByValue<TFieldValues, File[] | undefined>,
  TTransformedValues = TFieldValues,
>({
  control,
  name,
  label,
  hideLabel,
  description,
  required,
  disabled,
  className,
  ...uploadProps
}: FormFileUploadProps<TFieldValues, TName, TTransformedValues>) {
  return (
    <FormField
      control={control}
      name={name}
      label={label}
      hideLabel={hideLabel}
      description={description}
      required={required}
      disabled={disabled}
      className={className}
      render={({ field, controlProps }) => (
        <FileUploadControl
          {...uploadProps}
          files={readFiles(field.value)}
          onFilesChange={field.onChange}
          onBlur={field.onBlur}
          inputRef={field.ref}
          name={field.name}
          controlProps={controlProps}
          disabled={disabled}
        />
      )}
    />
  );
}

function readFiles(value: unknown): File[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item: unknown): item is File => item instanceof File);
}

interface FileUploadControlProps extends FileConstraints {
  readonly files: readonly File[];
  readonly onFilesChange: (files: File[]) => void;
  readonly onBlur: () => void;
  readonly inputRef: Ref<HTMLInputElement>;
  readonly name: string;
  readonly controlProps: FormControlProps;
  readonly disabled: boolean | undefined;
  readonly showPreviews?: boolean;
  readonly pending?: boolean;
  readonly pendingLabel?: string;
  readonly browseLabel?: string;
  readonly dropLabel?: string;
  /** Accessible name of the selected-file list. */
  readonly selectedFilesLabel?: string;
  /** Accessible name of a file's remove button; `{name}` is replaced by the file name. */
  readonly removeLabel?: string;
  /** Rejection messages, for example localized ones. */
  readonly messages?: FileValidationMessages;
  /** Formats file sizes in the list. Defaults to `formatFileSize` (`1.5 MB`). */
  readonly formatSize?: (bytes: number) => string;
}

function FileUploadControl({
  files,
  onFilesChange,
  onBlur,
  inputRef,
  name,
  controlProps,
  disabled,
  accept,
  maxSizeBytes,
  maxFiles,
  showPreviews = false,
  pending = false,
  pendingLabel = "Uploading…",
  browseLabel = "Choose files",
  dropLabel = "or drag and drop them here",
  selectedFilesLabel = "Selected files",
  removeLabel = "Remove {name}",
  messages,
  formatSize = formatFileSize,
}: FileUploadControlProps) {
  const [rejections, setRejections] = useState<FileRejection<File>[]>([]);
  const [dragging, setDragging] = useState(false);
  const locked = Boolean(disabled) || pending;
  const single = maxFiles === 1;

  const addFiles = (incoming: readonly File[]) => {
    if (locked || incoming.length === 0) return;
    const existing = single ? [] : files;
    const result = validateFiles(incoming, { accept, maxSizeBytes, maxFiles }, existing, messages);
    setRejections(result.rejected);
    if (result.accepted.length > 0) onFilesChange([...existing, ...result.accepted]);
    onBlur();
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    addFiles(Array.from(event.dataTransfer.files));
  };

  return (
    <div className="flex flex-col gap-3">
      <div
        data-dragging={dragging || undefined}
        data-disabled={locked || undefined}
        onDragEnter={(event) => {
          event.preventDefault();
          if (!locked) setDragging(true);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          const related = event.relatedTarget;
          if (related instanceof Node && event.currentTarget.contains(related)) return;
          setDragging(false);
        }}
        onDrop={handleDrop}
        className={cn(
          "flex flex-col items-center gap-2 rounded-lg border border-dashed border-input p-6 text-center text-sm text-muted-foreground transition-colors",
          "has-[input:focus-visible]:border-ring has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-ring/50",
          "has-[input[aria-invalid=true]]:border-destructive data-dragging:border-primary data-dragging:bg-primary/5",
          "data-disabled:cursor-not-allowed data-disabled:opacity-50",
        )}
      >
        <UploadIcon aria-hidden="true" className="size-6" />
        <input
          {...controlProps}
          ref={inputRef}
          type="file"
          name={name}
          className="sr-only"
          multiple={!single}
          accept={accept && accept.length > 0 ? accept.join(",") : undefined}
          disabled={locked}
          onChange={(event) => {
            addFiles(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
        <p>
          <label
            htmlFor={controlProps.id}
            className={cn(
              "font-medium text-foreground underline underline-offset-4",
              locked ? "cursor-not-allowed" : "cursor-pointer",
            )}
          >
            {browseLabel}
          </label>{" "}
          {dropLabel}
        </p>
      </div>

      {rejections.length > 0 ? (
        <ul role="alert" className="flex flex-col gap-1 text-sm text-destructive">
          {rejections.map((rejection) => (
            <li key={`${fileKey(rejection.file)}:${rejection.code}`}>{rejection.message}</li>
          ))}
        </ul>
      ) : null}

      {files.length > 0 ? (
        <ul aria-label={selectedFilesLabel} className="flex flex-col gap-2">
          {files.map((file) => (
            <li
              key={fileKey(file)}
              className="flex items-center gap-3 rounded-md border bg-card p-2 text-sm text-card-foreground"
            >
              {showPreviews && file.type.startsWith("image/") ? (
                <FilePreview file={file} />
              ) : (
                <FileIcon aria-hidden="true" className="size-8 shrink-0 text-muted-foreground" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{file.name}</span>
                <span className="text-xs text-muted-foreground">{formatSize(file.size)}</span>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={removeLabel.replaceAll("{name}", file.name)}
                disabled={locked}
                onClick={() => {
                  onFilesChange(files.filter((candidate) => candidate !== file));
                  setRejections([]);
                }}
              >
                <XIcon aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      {pending ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2Icon aria-hidden="true" className="size-4 animate-spin" />
          {pendingLabel}
        </p>
      ) : null}
    </div>
  );
}

function FilePreview({ file }: { readonly file: File }) {
  // The object URL lives exactly as long as the <img> node: React 19 runs the returned cleanup when
  // the node unmounts or the file changes, which revokes the URL and releases the blob.
  const attachPreview = useCallback(
    (node: HTMLImageElement | null) => {
      if (!node) return;
      const url = URL.createObjectURL(file);
      node.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [file],
  );

  // eslint-disable-next-line @next/next/no-img-element -- object URLs cannot go through next/image optimization
  return <img ref={attachPreview} alt="" className="size-8 shrink-0 rounded object-cover" />;
}
