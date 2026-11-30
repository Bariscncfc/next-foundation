# Forms & Data Management

How generated applications build forms (React Hook Form + Zod) and data tables (TanStack Table v8) with the P9 infrastructure. Decisions and trade-offs: [ADR-0019](../adr/0019-forms-and-data-table-architecture.md).

| Area | Location |
| :--- | :--- |
| Field components | `src/components/shared/forms/` |
| Value schemas, error mapping, files, submission guards | `src/lib/forms/` |
| Unsaved-changes hook | `src/hooks/use-unsaved-changes.ts` |
| Date helpers | `src/utils/dates.ts` |
| Table hook and components | `src/components/shared/data-table/` |
| Table state, URL builders, mode options | `src/lib/data-table/` |

Both layers are independent (neither imports the other) and import no auth, query, API client, or store module. Features connect them to data and permissions.

---

## 1. Forms

### 1.1 Schema and form

Form state holds what the inputs hold; the schema turns it into what you submit. Type the form with both sides of the schema and call React Hook Form directly. There is no wrapper.

```tsx
const schema = z.object({
  name: z.string().trim().min(3, "Use at least 3 characters."),
  budget: optionalNumberInput({ min: 0 }),           // input "" | "12.5", output number | null
  headcount: numberInput({ integer: true, min: 1 }), // input "3", output 3
  dueDate: dateOnlyInput(),                          // input "2026-03-14" | "", output "2026-03-14"
  timeline: requiredDateRangeInput(),                // input { from, to }, output { from, to }
});

type FormInput = z.input<typeof schema>;
type FormOutput = z.output<typeof schema>;

const form = useForm<FormInput, unknown, FormOutput>({
  resolver: zodResolver(schema),
  defaultValues: { name: "", budget: "", headcount: "1", dueDate: "", timeline: { from: "", to: "" } },
  mode: "onTouched",
});
```

Rules:

- **Explicit defaults for every field.** Empty text is `""`, empty selections are `""` or `[]`, never `undefined`.
- **Numbers stay text in the form.** `""` is empty (a required error or `null`), never `0`. `"1e3"`, `"12."`, `"1,000"`, and `"0x10"` are invalid instead of being coerced. Use `toNumberInputValue(n)` to show a stored number.
- **Cross-field rules** go in `superRefine` with a `path` (they run once every field is individually valid).
- Submit with `onSubmit={(event) => void form.handleSubmit(save)(event)}` (`no-misused-promises`).

### 1.2 Field components

Every field takes `control`, `name`, `label`, optional `description`, `required`, `disabled`, and `hideLabel`, and wires `id`, `aria-invalid`, `aria-describedby` (description and error), and `aria-required`.

| Component | Value | Notes |
| :--- | :--- | :--- |
| `FormInput`, `FormTextarea` | `string` | Native props pass through. |
| `FormNumberInput` | `string` | `inputMode` numeric/decimal; `integer` prop. |
| `FormSelect` | `TValue \| ""` | Typed options, `disabled` options, `loading`, `emptyLabel`, `clearable`, `onValueChange`. |
| `FormMultiSelect` | `string[]` | Checkbox list in a popover, optional search, keeps option order. |
| `FormCombobox` | `string` | Local filtering, or `onSearchChange` (debounced) for async options from a query; `valueLabel` shows the current value before options load. |
| `FormCheckbox`, `FormSwitch` | `boolean` | |
| `FormRadioGroup` | `TValue \| ""` | Fieldset and legend; horizontal or vertical. |
| `FormDatePicker` | `YYYY-MM-DD \| ""` | `min`, `max`, `isDateDisabled`, `displayFormat`, `locale`. |
| `FormDateRangePicker` | `{ from, to }` | Two months; pair with `dateRangeInput` or `requiredDateRangeInput`. |
| `FormFileUpload` | `File[]` | See [Files](#14-files). |
| `FormField` | any | Render prop for a custom control (`field`, `fieldState`, `ids`, `controlProps`). |
| `FormErrorSummary` | | After a submit: links to invalid fields (focus) and shows form-level errors. Needs `FormProvider`. |
| `FormActions` | | Submit button disabled with `aria-busy` while submitting or `pending`; extra buttons as children. |

Async options belong to the feature: keep the search text in state, feed it to a `useQuery` with `placeholderData: keepPreviousData`, and pass `options`, `loading`, and `onSearchChange` to `FormCombobox`.

Dependent selects: derive the child options from `useWatch`, and clear a child value that no longer fits in the parent's `onValueChange` (`setValue(child, "", { shouldDirty: true })`).

### 1.3 Dates

| Kind | Example | Use |
| :--- | :--- | :--- |
| Date-only | `"2026-03-14"` | Due dates, birthdays. Never convert to a timestamp. |
| Local date-time | `"2026-03-14T09:30"` | `<input type="datetime-local">`. Convert with `localDateTimeToUtc` in the browser. |
| UTC timestamp | `"2026-03-14T13:30:00.000Z"` | Instants. Display with `Intl.DateTimeFormat` in the viewer's zone; `utcToLocalDateTime` for inputs. |

Never call `new Date("2026-03-14")` (UTC midnight, the previous day west of UTC). `fromDateOnly` returns local midnight for pickers; `formatDateOnly` formats with date-fns.

### 1.4 Files

```tsx
const schema = z.object({
  files: fileListInput({ minFiles: 1, accept: ["application/pdf", ".pdf"], maxSizeBytes: 2 * 1024 * 1024, maxFiles: 5 }),
});

<FormFileUpload control={form.control} name="files" label="Attachments"
  accept={["application/pdf", ".pdf"]} maxSizeBytes={2 * 1024 * 1024} maxFiles={5}
  showPreviews pending={upload.isPending} />
```

- `maxFiles={1}` makes a single-file field. Drag and drop, removal, and rejection messages are built in.
- Image previews use object URLs that are revoked when the preview unmounts.
- Keep `File` objects in form state only: not in Zustand, not in the query cache, not in `localStorage`.
- Upload with `appendFiles(new FormData(), "files", files)` as the P6 `body`. **Never set `Content-Type`**: the runtime adds the multipart boundary.
- Pass an `AbortSignal` from an `AbortController` you own, offer a Cancel button, and abort on unmount. Uploads (POST) are not retried.
- Show `pending` (an indeterminate busy state). **Do not simulate progress**; `fetch` reports no upload progress.

> **Client-side file validation is not a security boundary.** Name, size, and MIME type come from the user's machine and can be forged. The server must validate size, type, and count again, inspect content, authorize the storage location, and scan for malware.

### 1.5 Backend validation errors

```ts
const mapping: FieldErrorMappingOptions<FormInput> = {
  fields: ["name", "budget", "tags"],                     // compared after camel-casing segments
  aliases: { startDate: "timeline.from", endDate: "timeline.to" },
  resolve: ([list, index, key]) =>
    list === "milestones" && /^\d$/.test(index ?? "") && key === "title"
      ? `milestones.${Number(index)}.title`
      : undefined,
};

async function save(values: FormOutput) {
  try {
    await mutation.mutateAsync(toPayload(values));
  } catch (error) {
    const result = handleSubmitError(error, form.setError, mapping);
    if (result.kind === "failure") setFailure(result); // { message, reference, status, retryable }
  }
}
```

- Validation failures (`400`, `409`, `422` with field errors) are written into the form (`type: "server"`), focusing the first field. Form-level and unknown-field messages go to `errors.root.server`, which `FormErrorSummary` shows.
- Everything else (network, timeout, `5xx`, `403`) is a **failure**: show `message` once (inline alert or toast) with `reference`. Fields are not touched.
- Names are untrusted. Only `fields`, own-key `aliases`, and `resolve` results are applied; `__proto__`, `constructor`, `prototype`, malformed, and overly deep paths never reach `setError`. Raw response bodies never reach the form.

**RFC 9457 / ASP.NET Core example.** This response:

```json
{
  "type": "https://tools.ietf.org/html/rfc9110#section-15.5.1",
  "title": "One or more validation errors occurred.",
  "status": 400,
  "traceId": "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-00",
  "errors": {
    "Name": ["A project with this name already exists."],
    "Milestones[0].Title": ["Milestone titles must be unique."],
    "CostCenter": ["Legacy projects need a cost center."],
    "$": ["Compliance projects must be confidential."]
  }
}
```

maps `Name` to `name` and `Milestones[0].Title` to `milestones.0.title`, and turns `CostCenter` (unknown) and `$` (form-level) into `errors.root.server`. `title` and `detail` are not shown. P6 reads the support reference from `x-request-id` (or a `requestId` body field), **not** from `traceId`: send `x-request-id` from the backend, or map `traceId` with a P6 `ErrorAdapter`.

### 1.6 Submitting and editing

- Submit through a TanStack mutation (`mutationOptions` in the feature, P7 conventions): no automatic retry, targeted invalidation, and the component decides on toasts.
- `isSubmitting` disables the submit button while the submit promise is pending. Await `mutateAsync` inside the submit handler so the state covers the request. `singleFlight(fn)` guards handlers that can fire twice before a re-render.
- **Edit forms** load data with a query and pass it as `values` with `resetOptions: { keepDirtyValues: true }`: a refetch updates untouched fields and never overwrites the user's edits. Mount the form with `key={entity.id}` so switching records starts a fresh form.
- Field arrays: `useFieldArray`, key rows by `field.id`, enforce min/max in the schema, and disable "Add" at the maximum.
- Conditional fields: read the controlling value with `useWatch`; require the dependent field in `superRefine`, and drop it from the payload when hidden.

### 1.7 Unsaved changes

```tsx
const { isDirty, isSubmitting } = useFormState({ control: form.control });
const unsaved = useUnsavedChanges(isDirty && !isSubmitting);

<Sheet open onOpenChange={(open) => { if (!open) unsaved.confirmNavigation(onClose); }}>…</Sheet>
<ConfirmDialog {...unsaved.dialogProps} title="Discard unsaved changes?" confirmLabel="Discard" variant="destructive" />
```

- The browser's `beforeunload` prompt (reload, tab close, external navigation) is registered only while the form is dirty.
- `confirmNavigation(proceed)` confirms navigation **your code controls**: closing a sheet or dialog, Cancel buttons, programmatic `router.push`.
- **Limitations:** App Router offers no API to block `<Link>` clicks or Back/Forward, and this template does not patch the router or the History API. For critical drafts, keep the editor in a dialog or sheet, autosave, or store a draft.

---

## 2. Data tables

### 2.1 Modes

```tsx
const table = useDataTable({
  mode: "server",                        // or "client"
  data: page?.items ?? [],
  columns,
  getRowId: (row) => row.id,             // required: selection is keyed by backend ids
  state: { pagination, sorting, rowSelection },
  serverPagination: { kind: "total", totalRows: page?.totalItems ?? 0 },
  onPaginationChange, onSortingChange, onRowSelectionChange,
});

<DataTable table={table} caption="Projects" status={query.status} isFetching={query.isFetching}
  emptyState={…} errorState={…} />
<DataTablePagination table={table} serverPagination={…} pageSizeOptions={[10, 20, 50]} />
```

- **`client`**: the table holds every row and filters, sorts, and paginates them. Use it for small, complete lists.
- **`server`**: the backend filters, sorts, and paginates; the table renders the page unchanged (manual pagination, sorting, filtering, no client row models). Pagination must be controlled.
- `mode` must not change for a mounted table; remount with a new `key`.
- Unknown totals (cursor APIs): `serverPagination: { kind: "unknown-total", hasNextPage }`. The pager then shows no "of N" and no First/Last.
- `DataTable` renders a skeleton while `pending`, the `errorState` on `error`, and `emptyState` for no rows. Distinguish "no data yet" from "no matches for these filters". With `placeholderData: keepPreviousData`, the previous page stays visible (dimmed, `aria-busy`) while the next one loads.

### 2.2 URL state

```ts
const urlSchema = z.object({
  page: pageParam(),                                    // one-based, invalid -> 1
  pageSize: pageSizeParam([10, 20, 50], 10),
  sort: sortParam(Object.keys(SORT_FIELDS), [{ id: "updatedAt", desc: true }]),
  q: searchTextParam(100),
  status: multiEnumParam(STATUSES),
  priority: enumParam(PRIORITIES, undefined),
  confidential: booleanParam(),
  from: dateOnlyParam(),
});
```

- Parse with `urlSchema.parse(toSearchParamsRecord(new URLSearchParams(useSearchParams())))` on every render. The URL is the only owner of list state; do not mirror it in Zustand or local state.
- Table pages are zero-based (`pageIndexFromParam`, `toBackendPage`), URL and backend pages are one-based.
- Write with `useSearchParamUpdates()` and `toTableSearchParamUpdates(next, defaults)`, which omits defaults. Unrelated parameters are preserved.
- Push history entries for page, page size, sort, and filter changes (Back undoes them); replace for search typing and page corrections.
- **Every filter or sort change resets the page** (`page: null`).
- After a delete empties the last page, move to `clampPageIndex(...)` with `history: "replace"`.
- **Never forward user-provided field names.** Map sort columns through an allowlist (`toBackendSort(sorting, { name: "name", startDate: "start_date" })`) and filter values through enum schemas. The backend must allowlist again.
- URL-driven tables set `enableSortingRemoval: false`, because the URL cannot tell "unsorted" from "default sort".

### 2.3 Toolbar, filters, selection, columns

- `DataTableToolbar` (filters, actions, Reset), `DataTableSearch` (debounced, Enter flushes), `DataTableFacetedFilter` (single or multiple, with counts), `DataTableDateRangeFilter`, and `DataTableColumnVisibility`.
- Selection: add `createSelectionColumn({ rowLabel })` (page-scoped select-all with an indeterminate state), restrict with `enableRowSelection`, and show `DataTableSelectionActions`. Keep selection per query (a page, filter, or sort change clears it) and pass it through `retainVisibleSelection(selection, visibleIds)`, so bulk actions only act on visible rows.
- Column visibility and sizing (`size` on a column) live in table state and are not persisted. If a feature persists them, restore through `sanitizeColumnVisibility`.

### 2.4 Permissions

The table has no permission logic. Features:

- gate toolbar actions with `usePermission("…")`;
- render row actions from server-provided capabilities (for example `canEdit`, `canDelete`) and pass `enableRowSelection` accordingly;
- rely on the server to re-check every request (hidden buttons are not access control).

There is no generic CRUD engine: each feature owns its columns, queries, mutations, and dialogs.

---

## 3. Testing

| Command | Covers |
| :--- | :--- |
| `pnpm test:forms` | Number, date, and time-zone parsing; files and multipart bodies; field-error mapping (unsafe paths, ASP.NET Core end to end); `singleFlight`; `beforeunload` guard; dependency and structure rules. |
| `pnpm test:data-table` | Page arithmetic, sort allowlists, URL parsing and updates, server and client modes on real TanStack Table instances, selection by row id, column visibility sanitizing. |

Both also run in `pnpm check:architecture`, CI, and `pnpm validate:standalone`. Component interaction tests (keyboard, focus, screen readers) are part of P13.

## 4. Playground showcase

`/showcase/data-management` (playground only; sign in through `/showcase/auth/login`) is a complete projects feature. It requires `NEXT_PUBLIC_API_BASE_URL=/api/playground` and includes:

- create and edit in a sheet;
- dependent selects, an async owner combobox, milestones as a field array, a conditional field, and server-only rules (duplicate name, budget approval, unknown `CostCenter`, form-level compliance rule);
- a simulated 503 that shows a failure with a reference;
- attachments with cancellable uploads;
- a server-mode table with URL state, filters, selection, and bulk archive;
- a client-mode owners table and a cursor-paginated table.

Compare the demo accounts Ada (admin), Grace (editor), and Linus (viewer, other tenant). None of it ships in generated applications.
