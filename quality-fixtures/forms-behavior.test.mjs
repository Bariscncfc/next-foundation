// Behavior of the form infrastructure (P9) that must hold without a browser:
//   - number inputs keep "" apart from 0 and never coerce invalid text;
//   - date-only, local date-time, and UTC values stay distinct, without off-by-one days;
//   - file checks (type, size, count, duplicates) and multipart bodies without a manual Content-Type;
//   - backend field errors (RFC 9457, ASP.NET Core) map only onto declared fields, never through
//     prototype paths, and validation failures stay distinct from other failures;
//   - duplicate submission protection and the `beforeunload` guard.
// Components are covered by the type-check, lint fixtures, structure tests, and the production build.
import assert from "node:assert/strict";
import { after, describe, test } from "node:test";

import { hasOverlay, importSource, makeApiErrors } from "./state-harness.mjs";

const validation = await importSource("lib/forms/validation.ts");
const files = await importSource("lib/forms/files.ts");
const fieldErrors = await importSource("lib/forms/field-errors.api.ts");
const submission = await importSource("lib/forms/submission.ts");
const dates = await importSource("utils/dates.ts");
const { createHttpClient } = await importSource("lib/api/http-client.ts");
const { http, kind } = await makeApiErrors();
const schemas = hasOverlay
  ? await importSource("features/projects/schemas/project-form.schema.ts")
  : undefined;

const originalTimeZone = process.env.TZ;
after(() => {
  if (originalTimeZone === undefined) delete process.env.TZ;
  else process.env.TZ = originalTimeZone;
});

function withTimeZone(timeZone, run) {
  const previous = process.env.TZ;
  process.env.TZ = timeZone;
  try {
    return run();
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
}

function issues(schema, value) {
  const result = schema.safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

function recordSetError() {
  const calls = [];
  const setError = (name, error, options) => calls.push({ name, error, options });
  return { calls, setError };
}

const fakeFile = (name, size, type, lastModified = 1) => ({ name, size, type, lastModified });

describe("number inputs", () => {
  const { parseNumberInput, numberInput, optionalNumberInput, toNumberInputValue } = validation;

  test('"" is empty, "0" is zero, and neither becomes the other', () => {
    assert.deepEqual(parseNumberInput(""), { kind: "empty" });
    assert.deepEqual(parseNumberInput("   "), { kind: "empty" });
    assert.deepEqual(parseNumberInput("0"), { kind: "number", value: 0 });
    assert.deepEqual(parseNumberInput("-0"), { kind: "number", value: 0 });
    assert.deepEqual(parseNumberInput(" 42.5 "), { kind: "number", value: 42.5 });
  });

  test("text that is not a plain number is invalid, never NaN, 0, or truncated", () => {
    for (const text of [
      "abc",
      "12.",
      ".5",
      "1e3",
      "0x10",
      "1,000",
      "+1",
      "Infinity",
      "NaN",
      "1 2",
    ]) {
      assert.deepEqual(parseNumberInput(text), { kind: "invalid" }, text);
    }
    assert.deepEqual(parseNumberInput("1.5", { integer: true }), { kind: "invalid" });
    assert.deepEqual(parseNumberInput("9007199254740993", { integer: true }), { kind: "invalid" });
    assert.deepEqual(parseNumberInput("-12", { integer: true }), { kind: "number", value: -12 });
  });

  test("required and optional schemas: input text, output number or null", () => {
    const required = numberInput({ integer: true, min: 1, max: 10 });
    assert.equal(required.parse("3"), 3);
    assert.deepEqual(issues(required, ""), ["Enter a number."]);
    assert.deepEqual(issues(required, "2.5"), ["Enter a whole number."]);
    assert.deepEqual(issues(required, "0"), ["Enter 1 or more."]);
    assert.deepEqual(issues(required, "11"), ["Enter 10 or less."]);

    const optional = optionalNumberInput({ min: 0 });
    assert.equal(optional.parse(""), null);
    assert.equal(optional.parse("0"), 0);
    assert.deepEqual(issues(optional, "abc"), ["Enter a valid number."]);
    assert.equal(JSON.stringify({ budget: optional.parse("") }), '{"budget":null}');
  });

  test("stored values round-trip into input text", () => {
    assert.equal(validation.toNumberInputValue(null), "");
    assert.equal(toNumberInputValue(undefined), "");
    assert.equal(toNumberInputValue(0), "0");
    assert.equal(toNumberInputValue(Number.NaN), "");
    assert.equal(toNumberInputValue(1250.5), "1250.5");
  });
});

describe("dates", () => {
  const {
    isDateOnly,
    fromDateOnly,
    toDateOnly,
    formatDateOnly,
    localDateTimeToUtc,
    utcToLocalDateTime,
  } = dates;

  test("date-only values are validated as real calendar days", () => {
    assert.ok(isDateOnly("2024-02-29"));
    assert.ok(!isDateOnly("2026-02-29"));
    assert.ok(!isDateOnly("2026-02-30"));
    assert.ok(!isDateOnly("2026-13-01"));
    assert.ok(!isDateOnly("2026-3-14"));
    assert.ok(!isDateOnly("2026-03-14T00:00:00Z"));
    assert.ok(!isDateOnly(20260314));
  });

  test("a date-only value keeps its day in every time zone (no UTC-midnight off-by-one)", () => {
    for (const timeZone of [
      "UTC",
      "America/Los_Angeles",
      "Pacific/Kiritimati",
      "Pacific/Pago_Pago",
    ]) {
      withTimeZone(timeZone, () => {
        for (const day of ["2026-01-01", "2026-03-08", "2026-11-01", "2026-12-31", "2024-02-29"]) {
          const local = fromDateOnly(day);
          assert.equal(local.getHours(), 0, `${timeZone} ${day} is local midnight`);
          assert.equal(toDateOnly(local), day, `${timeZone} ${day}`);
          assert.equal(formatDateOnly(day, "yyyy-MM-dd"), day, `${timeZone} ${day} formatted`);
        }
      });
    }
  });

  test("local date-time and UTC timestamps convert through the current zone, not as date-only", () => {
    withTimeZone("America/New_York", () => {
      // Daylight saving time started on 2026-03-08 in New York (UTC-4 afterwards).
      assert.equal(localDateTimeToUtc("2026-03-14T09:30"), "2026-03-14T13:30:00.000Z");
      assert.equal(localDateTimeToUtc("2026-01-14T09:30"), "2026-01-14T14:30:00.000Z");
      assert.equal(utcToLocalDateTime("2026-03-14T13:30:00.000Z"), "2026-03-14T09:30");
      // 02:30 UTC on the 15th is still the evening of the 14th in New York.
      assert.equal(utcToLocalDateTime("2026-03-15T02:30:00Z"), "2026-03-14T22:30");
    });
    assert.throws(() => localDateTimeToUtc("2026-03-14"), RangeError);
    assert.throws(() => localDateTimeToUtc("2026-02-30T10:00"), RangeError);
    assert.throws(() => utcToLocalDateTime("2026-03-14T13:30:00"), RangeError);
  });

  test("date schemas: required, invalid, bounds, and range order", () => {
    const due = validation.dateOnlyInput({ min: "2026-01-01", max: "2026-12-31" });
    assert.equal(due.parse("2026-06-01"), "2026-06-01");
    assert.deepEqual(issues(due, ""), ["Select a date."]);
    assert.deepEqual(issues(due, "2026-02-30"), ["Enter a valid date."]);
    assert.deepEqual(issues(due, "2025-12-31"), ["Select 2026-01-01 or later."]);

    assert.equal(validation.optionalDateOnlyInput().parse(""), null);

    const open = validation.dateRangeInput();
    assert.deepEqual(open.parse({ from: "", to: "2026-05-01" }), { from: null, to: "2026-05-01" });
    const reversed = open.safeParse({ from: "2026-05-02", to: "2026-05-01" });
    assert.equal(reversed.success, false);
    assert.deepEqual(reversed.error.issues[0].path, ["to"]);

    const required = validation.requiredDateRangeInput();
    assert.deepEqual(required.parse({ from: "2026-05-01", to: "2026-05-01" }), {
      from: "2026-05-01",
      to: "2026-05-01",
    });
    assert.deepEqual(issues(required, { from: "", to: "" }), ["Select a date.", "Select a date."]);
  });
});

describe("files", () => {
  const { matchesAccept, validateFiles, formatFileSize, appendFiles } = files;

  test("accept rules match MIME types, wildcards, and extensions", () => {
    assert.ok(matchesAccept(fakeFile("a.PDF", 1, "application/pdf"), [".pdf"]));
    assert.ok(matchesAccept(fakeFile("a.png", 1, "image/png"), ["image/*"]));
    assert.ok(matchesAccept(fakeFile("a.txt", 1, "text/plain; charset=utf-8"), ["text/plain"]));
    assert.ok(
      !matchesAccept(fakeFile("a.exe", 1, "application/x-msdownload"), ["image/*", ".pdf"]),
    );
    assert.ok(!matchesAccept(fakeFile(".pdf", 1, ""), [".pdf"]), "a dotfile has no extension");
    assert.ok(matchesAccept(fakeFile("anything", 1, ""), []));
  });

  test("validation rejects by type, emptiness, size, and count, and skips duplicates", () => {
    const existing = [fakeFile("kept.pdf", 10, "application/pdf")];
    const result = validateFiles(
      [
        fakeFile("kept.pdf", 10, "application/pdf"),
        fakeFile("a.pdf", 10, "application/pdf"),
        fakeFile("b.exe", 10, "application/octet-stream"),
        fakeFile("c.pdf", 0, "application/pdf"),
        fakeFile("d.pdf", 3 * 1024 * 1024, "application/pdf"),
        fakeFile("e.pdf", 10, "application/pdf"),
      ],
      { accept: [".pdf"], maxSizeBytes: 2 * 1024 * 1024, maxFiles: 2 },
      existing,
    );
    assert.deepEqual(
      result.accepted.map((file) => file.name),
      ["a.pdf"],
    );
    assert.deepEqual(
      result.rejected.map(({ file, code }) => [file.name, code]),
      [
        ["b.exe", "file-type"],
        ["c.pdf", "empty-file"],
        ["d.pdf", "file-too-large"],
        ["e.pdf", "too-many-files"],
      ],
    );
    assert.match(result.rejected[2].message, /larger than 2 MB/);
  });

  test("sizes use binary units", () => {
    assert.equal(formatFileSize(0), "0 B");
    assert.equal(formatFileSize(1536), "1.5 KB");
    assert.equal(formatFileSize(2 * 1024 * 1024), "2 MB");
    assert.equal(formatFileSize(-1), "0 B");
  });

  test("fileListInput applies the same rules in the schema", () => {
    const schema = validation.fileListInput({ minFiles: 1, accept: [".pdf"], maxFiles: 1 });
    assert.deepEqual(issues(schema, []), ["Select a file."]);
    assert.deepEqual(issues(schema, [fakeFile("a.png", 5, "image/png")]), [
      "a.png is not an accepted type.",
    ]);
    assert.deepEqual(issues(schema, [{ name: "x" }]), ["Select a valid file."]);
    assert.equal(schema.parse([fakeFile("a.pdf", 5, "application/pdf")]).length, 1);
  });

  test("a FormData body gets its multipart boundary from the runtime, and the P6 client adds none", async () => {
    const form = appendFiles(new FormData(), "files", [
      new File(["one"], "one.txt", { type: "text/plain" }),
      new File(["two"], "two.txt", { type: "text/plain" }),
    ]);
    assert.equal(form.getAll("files").length, 2);

    const calls = [];
    const api = createHttpClient({
      baseUrl: "https://api.example.com",
      fetch: async (input, init) => {
        calls.push(new Request(input, init));
        return new Response(JSON.stringify({ ok: true }), {
          status: 201,
          headers: { "content-type": "application/json" },
        });
      },
    });
    const controller = new AbortController();
    await api.post("/upload", { body: form, signal: controller.signal });
    const [request] = calls;
    assert.match(request.headers.get("content-type") ?? "", /^multipart\/form-data; boundary=/);
    const received = await request.formData();
    assert.deepEqual(
      received.getAll("files").map((file) => file.name),
      ["one.txt", "two.txt"],
    );
  });

  test("an aborted upload rejects as cancelled and is not retried", async () => {
    let attempts = 0;
    let started;
    const inFlight = new Promise((resolve) => {
      started = resolve;
    });
    const api = createHttpClient({
      baseUrl: "https://api.example.com",
      fetch: (_input, init) =>
        new Promise((_resolve, reject) => {
          attempts += 1;
          init.signal.addEventListener("abort", () => reject(init.signal.reason));
          started();
        }),
    });
    const controller = new AbortController();
    const pending = api.post("/upload", { body: new FormData(), signal: controller.signal });
    await inFlight;
    controller.abort();
    await assert.rejects(pending, (error) => error.kind === "cancelled");
    assert.equal(attempts, 1);
  });
});

describe("backend field errors", () => {
  const {
    parseFieldPath,
    toCamelCaseSegment,
    mapFieldErrors,
    handleSubmitError,
    flattenFormErrors,
  } = fieldErrors;

  test("paths from common backends parse into segments", () => {
    assert.deepEqual(parseFieldPath("email"), ["email"]);
    assert.deepEqual(parseFieldPath("items.0.qty"), ["items", "0", "qty"]);
    assert.deepEqual(parseFieldPath("Items[0].Qty"), ["Items", "0", "Qty"]);
    assert.deepEqual(parseFieldPath("/items/0/qty"), ["items", "0", "qty"]);
    assert.deepEqual(parseFieldPath("#/items/0"), ["items", "0"]);
    assert.deepEqual(parseFieldPath("$.items[1].name"), ["items", "1", "name"]);
    assert.deepEqual(parseFieldPath(""), []);
    assert.deepEqual(parseFieldPath("$"), []);
  });

  test("prototype paths and malformed names are rejected", () => {
    for (const raw of [
      "__proto__",
      "__proto__.polluted",
      "constructor.prototype.polluted",
      "a.prototype",
      "/__proto__/x",
      "a..b",
      "a b",
      "a.b.c.d.e.f.g.h.i",
      "x".repeat(201),
    ]) {
      assert.equal(parseFieldPath(raw), undefined, raw);
    }
  });

  test("segments are camel-cased before matching", () => {
    assert.equal(toCamelCaseSegment("Email"), "email");
    assert.equal(toCamelCaseSegment("ID"), "id");
    assert.equal(toCamelCaseSegment("URLValue"), "urlValue");
    assert.equal(toCamelCaseSegment("first_name"), "firstName");
    assert.equal(toCamelCaseSegment("start-date"), "startDate");
    assert.equal(toCamelCaseSegment("12"), "12");
  });

  test("only declared fields, aliases, and resolved paths are applied; the rest is form-level", () => {
    const mapped = mapFieldErrors(
      [
        { field: "Email", message: "Taken." },
        { field: "email", message: "Second message for the same field." },
        { field: "StartDate", message: "Too early." },
        { field: "Lines[2].Qty", message: "Out of stock." },
        { field: "Lines[2].Secret", message: "Not resolvable." },
        { field: "CostCenter", message: "Unknown field." },
        { field: "$", message: "Form-level rule." },
        { field: "__proto__.polluted", message: "Unsafe." },
        { field: "Name", message: "   " },
      ],
      {
        fields: ["email", "name"],
        aliases: { startDate: "schedule.from" },
        resolve: ([list, index, key]) =>
          list === "lines" && /^\d+$/.test(index ?? "") && key === "qty"
            ? `lines.${index}.qty`
            : undefined,
      },
    );
    assert.deepEqual(mapped.fieldErrors, [
      { name: "email", message: "Taken." },
      { name: "schedule.from", message: "Too early." },
      { name: "lines.2.qty", message: "Out of stock." },
      { name: "name", message: "This value is not valid." },
    ]);
    assert.deepEqual(mapped.formErrors, [
      "Not resolvable.",
      "Unknown field.",
      "Form-level rule.",
      "Unsafe.",
    ]);
    assert.deepEqual(mapped.unknownFields, ["Lines[2].Secret", "CostCenter", "__proto__.polluted"]);
    assert.equal({}.polluted, undefined);
    assert.equal(Object.prototype.polluted, undefined);
  });

  test("an alias table cannot be reached through inherited keys", () => {
    const mapped = mapFieldErrors([{ field: "toString", message: "x" }], {
      aliases: { other: "name" },
    });
    assert.deepEqual(mapped.fieldErrors, []);
    assert.deepEqual(mapped.unknownFields, ["toString"]);
  });

  test("validation failures are written into the form; other failures are returned once", () => {
    const validationError = http(422, {
      fieldErrors: [
        { field: "email", message: "Taken." },
        { field: "", message: "Try again later." },
      ],
    });
    const form = recordSetError();
    const result = handleSubmitError(validationError, form.setError, { fields: ["email"] });
    assert.equal(result.kind, "validation");
    assert.deepEqual(form.calls, [
      {
        name: "email",
        error: { type: "server", message: "Taken." },
        options: { shouldFocus: true },
      },
      {
        name: "root.server",
        error: { type: "server", message: "Try again later." },
        options: undefined,
      },
    ]);

    for (const error of [
      http(500, { requestId: "req-9" }),
      http(422),
      http(403, { fieldErrors: [{ field: "email", message: "x" }] }),
      kind("network"),
      kind("timeout"),
      new Error("raw internal detail"),
    ]) {
      const other = recordSetError();
      const outcome = handleSubmitError(error, other.setError, { fields: ["email"] });
      assert.equal(outcome.kind, "failure");
      assert.equal(other.calls.length, 0, "a failure never touches the fields");
      assert.doesNotMatch(outcome.message, /raw internal detail/);
    }
    assert.equal(handleSubmitError(http(500, { requestId: "req-9" }), () => {}).reference, "req-9");
  });

  test("an ASP.NET Core ValidationProblemDetails response maps end to end through the P6 client", async () => {
    const body = {
      type: "https://tools.ietf.org/html/rfc9110#section-15.5.1",
      title: "One or more validation errors occurred.",
      status: 400,
      detail: "Internal: SqlException at ProjectsRepository.cs:42",
      traceId: "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-00",
      errors: {
        Name: ["A project with this name already exists."],
        "Milestones[0].Title": ["Milestone titles must be unique."],
        CostCenter: ["Legacy projects need a cost center."],
        $: ["Compliance projects must be confidential."],
      },
    };
    const api = createHttpClient({
      baseUrl: "https://api.example.com",
      fetch: async () =>
        new Response(JSON.stringify(body), {
          status: 400,
          headers: { "content-type": "application/problem+json", "x-request-id": "req-42" },
        }),
    });
    const error = await api.post("/projects", { json: {} }).then(
      () => assert.fail("expected a 400"),
      (reason) => reason,
    );
    assert.equal(error.requestId, "req-42", "the request id comes from the header, not traceId");
    const form = recordSetError();
    const result = handleSubmitError(error, form.setError, {
      fields: ["name"],
      resolve: ([list, index, key]) =>
        list === "milestones" && key === "title" ? `milestones.${Number(index)}.title` : undefined,
    });
    assert.equal(result.kind, "validation");
    assert.deepEqual(
      form.calls.map(({ name, error: { message } }) => [name, message]),
      [
        ["name", "A project with this name already exists."],
        ["milestones.0.title", "Milestone titles must be unique."],
        [
          "root.server",
          "Legacy projects need a cost center. Compliance projects must be confidential.",
        ],
      ],
    );
    assert.doesNotMatch(JSON.stringify(form.calls), /SqlException|One or more validation/);
  });

  test("nested form errors flatten in order for the error summary", () => {
    const flat = flattenFormErrors({
      name: { type: "too_small", message: "Too short.", ref: { focus() {} } },
      timeline: { to: { type: "custom", message: "End before start." } },
      milestones: [undefined, { title: { type: "server", message: "Duplicate." } }],
      root: { server: { type: "server", message: "Form-level." } },
    });
    assert.deepEqual(flat, [
      { name: "name", message: "Too short." },
      { name: "timeline.to", message: "End before start." },
      { name: "milestones.1.title", message: "Duplicate." },
      { name: "root.server", message: "Form-level." },
    ]);
    assert.equal(fieldErrors.firstErrorMessage({ to: { type: "custom", message: "x" } }), "x");
  });
});

describe("submission guards", () => {
  test("singleFlight shares the pending call and allows a new one after it settles", async () => {
    let runs = 0;
    let release;
    const submit = submission.singleFlight(async (value) => {
      runs += 1;
      await new Promise((resolve) => {
        release = resolve;
      });
      return value;
    });
    const first = submit("a");
    const second = submit("b");
    assert.equal(first, second);
    release();
    assert.equal(await first, "a");
    assert.equal(runs, 1);

    const failing = submission.singleFlight(async () => {
      runs += 1;
      throw new Error("boom");
    });
    await assert.rejects(failing(), /boom/);
    await assert.rejects(failing(), /boom/);
    assert.equal(runs, 3, "a rejected call does not block the next one");
  });

  test("the beforeunload listener exists only while enabled and is registered once", () => {
    const listeners = new Set();
    let added = 0;
    const target = {
      addEventListener: (_type, listener) => {
        added += 1;
        listeners.add(listener);
      },
      removeEventListener: (_type, listener) => listeners.delete(listener),
    };
    const guard = submission.createBeforeUnloadGuard(target);
    assert.equal(listeners.size, 0);
    guard.enable();
    guard.enable();
    assert.equal(added, 1);
    assert.equal(guard.enabled, true);

    const event = {
      defaultPrevented: false,
      returnValue: undefined,
      preventDefault() {
        this.defaultPrevented = true;
      },
    };
    for (const listener of listeners) listener(event);
    assert.equal(event.defaultPrevented, true);
    assert.equal(event.returnValue, true);

    guard.disable();
    guard.disable();
    assert.equal(listeners.size, 0);
    assert.equal(guard.enabled, false);
  });
});

describe("example project form (playground)", { skip: !hasOverlay }, () => {
  const valid = () => ({
    ...schemas.emptyProjectFormValues(),
    name: "Nova Platform",
    category: "engineering",
    subcategory: "frontend",
    ownerId: "owner-1",
    headcount: "4",
    timeline: { from: "2026-04-01", to: "2026-06-30" },
    milestones: [{ title: "Beta", dueDate: "2026-05-15" }],
  });

  test("valid input becomes a payload with null for empty optional values", () => {
    const values = schemas.projectFormSchema.parse(valid());
    const payload = schemas.toProjectPayload(values);
    assert.equal(payload.budget, null);
    assert.equal(payload.headcount, 4);
    assert.equal(payload.startDate, "2026-04-01");
    assert.equal(payload.endDate, "2026-06-30");
    assert.equal(payload.confidentialReason, null);
  });

  test("cross-field rules: subcategory, confidential reason, milestone inside the timeline", () => {
    const result = schemas.projectFormSchema.safeParse({
      ...valid(),
      subcategory: "legal",
      confidential: true,
      milestones: [{ title: "Late", dueDate: "2026-07-01" }],
    });
    assert.equal(result.success, false);
    assert.deepEqual(result.error.issues.map((issue) => issue.path.join(".")).sort(), [
      "confidentialReason",
      "milestones.0.dueDate",
      "subcategory",
    ]);
  });

  test("the form's error mapping understands the fixture backend's ASP.NET Core names", () => {
    const mapped = fieldErrors.mapFieldErrors(
      [
        { field: "Name", message: "Taken." },
        { field: "EndDate", message: "Before start." },
        { field: "Milestones[1].Title", message: "Duplicate." },
        { field: "Milestones[99].Title", message: "Out of range." },
        { field: "CostCenter", message: "Unknown." },
      ],
      schemas.projectFieldErrorMapping,
    );
    assert.deepEqual(
      mapped.fieldErrors.map(({ name }) => name),
      ["name", "timeline.to", "milestones.1.title"],
    );
    assert.deepEqual(mapped.formErrors, ["Out of range.", "Unknown."]);
  });

  test("edit values round-trip through the schema", () => {
    const project = {
      id: "p1",
      name: "Apollo Portal",
      status: "archived",
      priority: "high",
      category: "design",
      subcategory: "visual",
      ownerId: "o1",
      ownerName: "Ada",
      budget: 0,
      headcount: 3,
      startDate: "2026-01-10",
      endDate: "2026-02-10",
      tags: ["internal"],
      confidential: false,
      confidentialReason: null,
      milestones: [],
      attachments: [],
      updatedAt: "2026-01-01T00:00:00.000Z",
      capabilities: { canEdit: false, canDelete: false },
    };
    const values = schemas.toProjectFormValues(project);
    assert.equal(values.budget, "0", "a zero budget is not shown as empty");
    assert.equal(values.status, "completed", "archived is not an editable status");
    assert.equal(schemas.projectFormSchema.parse(values).budget, 0);
  });
});
