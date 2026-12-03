// Request correlation ids (P14): generation, validation, Proxy header ensure.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { importSource } from "./monitoring-harness.mjs";

const {
  createRequestId,
  ensureRequestIdHeader,
  parseRequestId,
  REQUEST_ID_HEADER,
  requestIdFromHeaders,
} = await importSource("lib/monitoring/correlation.ts");

describe("correlation ids", () => {
  test("createRequestId returns a UUID accepted by the parser", () => {
    const id = createRequestId();
    assert.equal(parseRequestId(id), id);
    assert.match(id, /^[0-9a-f-]{36}$/i);
  });

  test("parseRequestId rejects unsafe values", () => {
    assert.equal(parseRequestId(""), undefined);
    assert.equal(parseRequestId("bad id with spaces"), undefined);
    assert.equal(parseRequestId("<script>"), undefined);
    assert.equal(parseRequestId("a".repeat(200)), undefined);
    assert.equal(parseRequestId("req_1.2:3-4"), "req_1.2:3-4");
  });

  test("ensureRequestIdHeader keeps a valid id and replaces an invalid one", () => {
    const keep = new Headers({ [REQUEST_ID_HEADER]: "client-req-1" });
    assert.equal(ensureRequestIdHeader({ headers: keep }), "client-req-1");
    assert.equal(keep.get(REQUEST_ID_HEADER), "client-req-1");

    const replace = new Headers({ [REQUEST_ID_HEADER]: "not valid" });
    const generated = ensureRequestIdHeader({ headers: replace });
    assert.equal(parseRequestId(generated), generated);
    assert.equal(replace.get(REQUEST_ID_HEADER), generated);
    assert.notEqual(generated, "not valid");
  });

  test("requestIdFromHeaders reads only the validated header", () => {
    const headers = new Headers({ [REQUEST_ID_HEADER]: "ok-1", "x-correlation-id": "other" });
    assert.equal(requestIdFromHeaders(headers), "ok-1");
  });
});
