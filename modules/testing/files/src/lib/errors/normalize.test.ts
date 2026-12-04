import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api/errors";
import { kindForStatus, toSafeError } from "@/lib/errors/normalize";

describe("safe error normalization", () => {
  it("maps status codes to stable kinds", () => {
    expect(kindForStatus(401)).toBe("unauthenticated");
    expect(kindForStatus(403)).toBe("forbidden");
    expect(kindForStatus(422)).toBe("validation");
    expect(kindForStatus(500)).toBe("server");
  });

  it("redacts unknown errors and preserves ApiError request ids", () => {
    const unknown = toSafeError(new Error("secret stack detail"));
    expect(unknown.kind).toBe("unexpected");
    expect(unknown.message).not.toContain("secret");

    const api = toSafeError(
      new ApiError({
        kind: "http",
        status: 500,
        message: "backend boom",
        requestId: "req_abc",
        retryable: true,
      }),
    );
    expect(api.kind).toBe("server");
    expect(api.requestId).toBe("req_abc");
    expect(api.retryable).toBe(true);
  });
});
