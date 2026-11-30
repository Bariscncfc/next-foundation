// Behavior of the data table infrastructure (P9) that must hold without a browser:
//   - zero-based table pages vs one-based backend pages, known and unknown totals, clamping after
//     a delete empties the last page;
//   - sort and filter values from the URL pass through allowlists only;
//   - URL updates omit defaults and keep unrelated parameters;
//   - real TanStack Table instances: server mode renders the backend page untouched, client mode
//     filters, sorts, and paginates itself;
//   - selection is keyed by stable row ids and never includes invisible rows;
//   - column visibility input is sanitized.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

import { hasOverlay, importSource, srcRoot } from "./state-harness.mjs";

writeFileSync(path.join(srcRoot, "__table.mjs"), 'export * from "@tanstack/react-table";\n');
const { createTable } = await importSource("__table.mjs");
const state = await importSource("lib/data-table/state.ts");
const params = await importSource("lib/data-table/search-params.ts");
const { getDataTableModeOptions } = await importSource("lib/data-table/table-options.ts");
const { applySearchParamUpdates, toSearchParamsRecord } =
  await importSource("utils/search-params.ts");
const { z } = await importSource("__packages.mjs");
const projectParams = hasOverlay
  ? await importSource("features/projects/schemas/project-search-params.ts")
  : undefined;

const rows = (count, offset = 0) =>
  Array.from({ length: count }, (_, index) => {
    const n = offset + index + 1;
    return { id: `p-${n}`, name: `Project ${String(n).padStart(2, "0")}`, archived: n % 5 === 0 };
  });

const columns = [
  { id: "name", accessorKey: "name", header: "Name" },
  { id: "archived", accessorKey: "archived", header: "Archived" },
];

/** A TanStack Table instance configured the way `useDataTable` configures it. */
function makeTable(mode, options) {
  const changes = [];
  const resolved = {
    columns,
    getRowId: (row) => row.id,
    renderFallbackValue: null,
    onStateChange: () => {},
    ...options,
    ...getDataTableModeOptions(mode),
    state: {},
  };
  const table = createTable(resolved);
  table.setOptions((previous) => ({
    ...previous,
    state: { ...table.initialState, ...options.state },
    onRowSelectionChange: (updater) => changes.push(updater),
  }));
  return { table, changes };
}

describe("page arithmetic", () => {
  test("zero-based table pages convert to one-based backend pages at the edges only", () => {
    assert.equal(state.toBackendPage(0), 1);
    assert.equal(state.toBackendPage(4), 5);
    assert.equal(state.toBackendPage(-3), 1);
    assert.equal(state.toBackendPage(Number.NaN), 1);
    assert.equal(state.fromBackendPage(1), 0);
    assert.equal(state.fromBackendPage(5), 4);
    assert.equal(state.fromBackendPage(0), 0);
    assert.equal(state.fromBackendPage(2.5), 0);
  });

  test("page counts for known and unknown totals", () => {
    assert.equal(state.getPageCount(0, 10), 0);
    assert.equal(state.getPageCount(47, 10), 5);
    assert.equal(state.getPageCount(50, 10), 5);
    assert.equal(state.getServerPageCount({ kind: "total", totalRows: 47 }, 0, 10), 5);
    assert.equal(state.getServerPageCount({ kind: "unknown-total", hasNextPage: true }, 3, 10), 5);
    assert.equal(state.getServerPageCount({ kind: "unknown-total", hasNextPage: false }, 3, 10), 4);
  });

  test("deleting the last row of the last page moves to the new last page", () => {
    assert.equal(state.clampPageIndex(2, 21, 10), 2);
    assert.equal(state.clampPageIndex(2, 20, 10), 1);
    assert.equal(state.clampPageIndex(7, 0, 10), 0);
    assert.equal(state.clampPageIndex(-1, 30, 10), 0);
  });

  test("row ranges describe the visible rows only", () => {
    assert.deepEqual(state.getPageRowRange(2, 10, 7), { from: 21, to: 27 });
    assert.equal(state.getPageRowRange(0, 10, 0), undefined);
  });
});

describe("sorting allowlist", () => {
  const allowlist = { name: "name", startDate: "start_date" };

  test("only allowlisted columns reach the backend, under the backend's field name", () => {
    assert.deepEqual(state.toBackendSort([{ id: "startDate", desc: true }], allowlist), {
      sortBy: "start_date",
      sortDirection: "desc",
    });
    assert.equal(state.toBackendSort([{ id: "password", desc: false }], allowlist), undefined);
    assert.equal(state.toBackendSort([{ id: "__proto__", desc: false }], allowlist), undefined);
    assert.equal(state.toBackendSort([{ id: "constructor", desc: false }], allowlist), undefined);
    assert.equal(state.toBackendSort([{ id: "toString", desc: false }], allowlist), undefined);
  });

  test("sort parameters parse only for allowed columns and plain directions", () => {
    const allowed = ["name", "startDate"];
    assert.deepEqual(state.parseSortParam("name.desc", allowed), [{ id: "name", desc: true }]);
    for (const value of ["password.asc", "name.up", "name;drop.asc", "name", "", ["name.asc"], 1]) {
      assert.deepEqual(state.parseSortParam(value, allowed), [], String(value));
    }
    assert.equal(state.serializeSortParam([{ id: "name", desc: false }]), "name.asc");
    assert.equal(state.serializeSortParam([]), null);
  });
});

describe("URL state", () => {
  const schema = z.object({
    page: params.pageParam(),
    pageSize: params.pageSizeParam([10, 20, 50], 10),
    sort: params.sortParam(["name"], [{ id: "name", desc: false }]),
    q: params.searchTextParam(20),
    status: params.multiEnumParam(["active", "paused", "done"]),
    owner: params.enumParam(["me", "team"], undefined),
    flagged: params.booleanParam(),
    from: params.dateOnlyParam(),
  });
  const parse = (search) => schema.parse(toSearchParamsRecord(new URLSearchParams(search)));

  test("hand-edited or stale values fall back to defaults instead of throwing", () => {
    assert.deepEqual(
      parse(
        "page=-4&pageSize=13&sort=secret.asc&q=&status=bogus&owner=root&flagged=yes&from=2026-02-30",
      ),
      {
        page: 1,
        pageSize: 10,
        sort: [{ id: "name", desc: false }],
        q: "",
        status: [],
        owner: undefined,
        flagged: undefined,
        from: undefined,
      },
    );
    assert.equal(parse("page=abc").page, 1);
    assert.equal(parse("page=1e9").page, 1);
    assert.equal(parse(`q=${"x".repeat(50)}`).q.length, 20);
  });

  test("valid values parse; multi-values are deduplicated and ordered by the allowlist", () => {
    const parsed = parse(
      "page=3&pageSize=20&status=done&status=active&status=done&flagged=false&from=2026-03-14",
    );
    assert.equal(parsed.page, 3);
    assert.equal(params.pageIndexFromParam(parsed.page), 2);
    assert.equal(parsed.pageSize, 20);
    assert.deepEqual(parsed.status, ["active", "done"]);
    assert.equal(parsed.flagged, false);
    assert.equal(parsed.from, "2026-03-14");
  });

  test("updates omit defaults and keep unrelated parameters", () => {
    const defaults = { pageSize: 10, sorting: [{ id: "name", desc: false }] };
    assert.deepEqual(
      params.toTableSearchParamUpdates(
        { pageIndex: 0, pageSize: 10, sorting: [{ id: "name", desc: false }] },
        defaults,
      ),
      { page: null, pageSize: null, sort: null },
    );
    assert.deepEqual(
      params.toTableSearchParamUpdates(
        { pageIndex: 2, pageSize: 50, sorting: [{ id: "name", desc: true }] },
        defaults,
      ),
      { page: 3, pageSize: 50, sort: "name.desc" },
    );
    const next = applySearchParamUpdates("tab=projects&page=4&status=active", {
      status: ["paused", "done"],
      page: null,
    });
    assert.equal(next.toString(), "tab=projects&status=paused&status=done");
  });
});

describe("table modes", () => {
  test("server mode renders the received page untouched: no client sorting, filtering, or slicing", () => {
    const page = rows(10, 20).reverse();
    const { table } = makeTable("server", {
      data: page,
      rowCount: 47,
      state: {
        pagination: { pageIndex: 2, pageSize: 10 },
        sorting: [{ id: "name", desc: false }],
        globalFilter: "Project 21",
      },
    });
    assert.deepEqual(
      table.getRowModel().rows.map((row) => row.id),
      page.map((row) => row.id),
    );
    assert.equal(table.getPageCount(), 5);
    assert.equal(table.getCanNextPage(), true);
    assert.equal(table.getCanPreviousPage(), true);
  });

  test("server mode with an unknown total advances only while the backend reports more", () => {
    const pagination = { pageIndex: 3, pageSize: 10 };
    const pageCount = (hasNextPage) =>
      makeTable("server", {
        data: rows(10),
        pageCount: state.getServerPageCount({ kind: "unknown-total", hasNextPage }, 3, 10),
        state: { pagination },
      }).table;
    assert.equal(pageCount(true).getCanNextPage(), true);
    assert.equal(pageCount(false).getCanNextPage(), false);
  });

  test("client mode filters, sorts, and paginates every row itself", () => {
    const { table } = makeTable("client", {
      data: rows(25).reverse(),
      state: {
        pagination: { pageIndex: 1, pageSize: 10 },
        sorting: [{ id: "name", desc: false }],
        globalFilter: "",
      },
    });
    assert.equal(table.getPageCount(), 3);
    assert.deepEqual(
      table.getRowModel().rows.map((row) => row.id),
      rows(10, 10).map((row) => row.id),
    );

    const filtered = makeTable("client", {
      data: rows(25),
      globalFilterFn: "includesString",
      state: { pagination: { pageIndex: 0, pageSize: 10 }, globalFilter: "Project 1" },
    }).table;
    assert.equal(filtered.getFilteredRowModel().rows.length, 10);
    assert.equal(filtered.getPageCount(), 1);
  });

  test("the mode options never mix: server mode has no client row models", () => {
    const server = getDataTableModeOptions("server");
    assert.equal(server.manualPagination, true);
    assert.equal(server.manualSorting, true);
    assert.equal(server.manualFiltering, true);
    assert.equal(server.autoResetPageIndex, false);
    for (const key of ["getFilteredRowModel", "getSortedRowModel", "getPaginationRowModel"]) {
      assert.equal(server[key], undefined, key);
    }
    const client = getDataTableModeOptions("client");
    assert.equal(client.manualPagination, false);
    assert.equal(typeof client.getPaginationRowModel, "function");
  });
});

describe("selection and visibility", () => {
  test("selection is keyed by row id and only selectable visible rows can be selected", () => {
    const { table, changes } = makeTable("server", {
      data: rows(10),
      rowCount: 10,
      enableRowSelection: (row) => !row.original.archived,
      state: { pagination: { pageIndex: 0, pageSize: 10 }, rowSelection: { "p-3": true } },
    });
    assert.deepEqual(
      table.getSelectedRowModel().rows.map((row) => row.id),
      ["p-3"],
    );
    assert.equal(table.getRow("p-5").getCanSelect(), false);

    table.toggleAllPageRowsSelected(true);
    const next = changes.at(-1)({ "p-3": true });
    assert.deepEqual(state.getSelectedRowIds(next), [
      "p-1",
      "p-2",
      "p-3",
      "p-4",
      "p-6",
      "p-7",
      "p-8",
      "p-9",
    ]);
  });

  test("rows that left the screen drop out of the selection", () => {
    const selection = { "p-1": true, "p-2": false, "p-11": true };
    assert.deepEqual(state.retainVisibleSelection(selection, ["p-1", "p-2", "p-3"]), {
      "p-1": true,
    });
    assert.deepEqual(state.getSelectedRowIds({ b: true, a: true, c: false }), ["a", "b"]);
  });

  test("column visibility input keeps only known hideable columns with boolean values", () => {
    const parsed = JSON.parse(
      '{"name":false,"owner":"no","secret":false,"__proto__":{"x":1},"budget":true}',
    );
    assert.deepEqual(state.sanitizeColumnVisibility(parsed, ["name", "owner", "budget"]), {
      name: false,
      budget: true,
    });
    assert.deepEqual(state.sanitizeColumnVisibility(["name"], ["name"]), {});
    assert.deepEqual(state.sanitizeColumnVisibility(null, ["name"]), {});

    const { table } = makeTable("client", {
      data: rows(3),
      state: { columnVisibility: { archived: false } },
    });
    assert.deepEqual(
      table.getVisibleLeafColumns().map((column) => column.id),
      ["name"],
    );
  });
});

describe("example project list (playground)", { skip: !hasOverlay }, () => {
  test("the URL can only request allowlisted sort fields and filter values", () => {
    const parsed = projectParams.parseProjectSearchParams({
      sort: "ownerEmail.asc",
      status: ["archived", "deleted", "archived"],
      priority: "urgent",
      confidential: "1",
      page: "0",
    });
    const query = projectParams.toProjectListQuery(parsed);
    assert.equal(query.sortBy, "updatedAt");
    assert.equal(query.sortDirection, "desc");
    assert.deepEqual(query.status, ["archived"]);
    assert.equal(query.priority, undefined);
    assert.equal(query.confidential, undefined);
    assert.equal(query.page, 1);
    assert.equal(projectParams.hasActiveProjectFilters(parsed), true);
    assert.equal(
      projectParams.hasActiveProjectFilters(projectParams.parseProjectSearchParams({})),
      false,
    );
  });

  test("every sortable column maps to a backend field through the allowlist", () => {
    for (const [columnId, field] of Object.entries(projectParams.PROJECT_SORT_FIELDS)) {
      const query = projectParams.toProjectListQuery(
        projectParams.parseProjectSearchParams({ sort: `${columnId}.asc` }),
      );
      assert.equal(query.sortBy, field);
      assert.equal(query.sortDirection, "asc");
    }
  });
});
