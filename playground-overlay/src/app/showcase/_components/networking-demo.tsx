"use client";

import { InboxIcon } from "lucide-react";
import { useRef, useState } from "react";
import { z } from "zod";

import { ContentCard } from "@/components/shared/content/content-card";
import { EmptyState } from "@/components/shared/feedback/empty-state";
import { ErrorState } from "@/components/shared/feedback/error-state";
import { LoadingState } from "@/components/shared/feedback/loading-state";
import { Button } from "@/components/ui/button";
import { type ApiError, isApiError } from "@/lib/api/errors";
import { createHttpClient } from "@/lib/api/http-client";
import type { PageResponse } from "@/types/pagination";

const pageSchema = z.object({
  items: z.array(z.object({ id: z.number(), name: z.string() })),
  page: z.number(),
  pageSize: z.number(),
  totalItems: z.number().optional(),
});

type Person = z.output<typeof pageSchema>["items"][number];

type DemoState =
  | { status: "idle" }
  | { status: "loading"; label: string }
  | { status: "page"; data: PageResponse<Person> }
  | { status: "empty" }
  | { status: "json"; data: unknown; note: string }
  | { status: "error"; error: ApiError };

function unknownErrorToApiError(error: unknown): ApiError | undefined {
  return isApiError(error) ? error : undefined;
}

/** Playground-only: exercises src/lib/api against the /api/playground fixtures. */
export function NetworkingDemo() {
  const [state, setState] = useState<DemoState>({ status: "idle" });
  const [log, setLog] = useState<string[]>([]);
  const controller = useRef<AbortController | null>(null);

  // A second backend configuration: the base URL is resolved in the browser, per request.
  const [api] = useState(() =>
    createHttpClient({
      baseUrl: () => new URL("/api/playground", window.location.origin).toString(),
      timeout: 5000,
      hooks: {
        beforeRetry: [
          ({ attempt, nextAttempt, delayMs, error }) =>
            setLog((lines) => [
              ...lines,
              `attempt ${attempt} failed (${error.kind} ${error.status ?? ""}); retrying as attempt ${nextAttempt} in ${delayMs} ms`,
            ]),
        ],
      },
    }),
  );

  async function run(label: string, action: () => Promise<DemoState>) {
    setLog([]);
    setState({ status: "loading", label });
    try {
      setState(await action());
    } catch (error) {
      const apiError = unknownErrorToApiError(error);
      if (apiError) setState({ status: "error", error: apiError });
      else throw error;
    }
  }

  const demos: { label: string; run: () => Promise<DemoState> }[] = [
    {
      label: "Load items (GET + schema)",
      run: async () => ({
        status: "page",
        data: await api.get("/items", { schema: pageSchema }),
      }),
    },
    {
      label: "Empty response (204)",
      run: async () => {
        await api.delete("/empty", { parse: "none" });
        return { status: "empty" };
      },
    },
    {
      label: "Validation error (422)",
      run: async () => {
        await api.post("/validation", { json: { email: "", name: "" } });
        return { status: "empty" };
      },
    },
    {
      label: "Server error (500)",
      run: async () => {
        await api.get("/server-error");
        return { status: "empty" };
      },
    },
    {
      label: "Timeout (800 ms)",
      run: async () => {
        await api.get("/slow", { timeout: 800 });
        return { status: "empty" };
      },
    },
    {
      label: "Retry GET (2 failures, then success)",
      run: async () => {
        const response = await api.requestWithMeta<{ recoveredAfterCalls: number }>("/flaky", {
          query: { key: crypto.randomUUID(), failures: 2 },
          retry: { initialDelayMs: 300, jitter: false },
        });
        return {
          status: "json",
          data: response.data,
          note: `Succeeded after ${response.attempts} attempts.`,
        };
      },
    },
    {
      label: "POST is not retried",
      run: async () => {
        await api.post("/flaky", {
          query: { key: crypto.randomUUID(), failures: 2 },
          json: {},
          retry: { initialDelayMs: 300 },
        });
        return { status: "empty" };
      },
    },
    {
      label: "Invalid response shape (schema)",
      run: async () => ({
        status: "page",
        data: await api.get("/invalid-shape", { schema: pageSchema }),
      }),
    },
  ];

  function startCancellable() {
    const current = new AbortController();
    controller.current = current;
    void run("Waiting for a slow endpoint…", async () => {
      await api.get("/slow", { signal: current.signal, timeout: false });
      return { status: "empty" };
    });
  }

  const busy = state.status === "loading";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Networking scenarios">
        {demos.map((demo) => (
          <Button
            key={demo.label}
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void run(demo.label, demo.run)}
          >
            {demo.label}
          </Button>
        ))}
        <Button type="button" variant="outline" disabled={busy} onClick={startCancellable}>
          Start slow request
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={!busy}
          onClick={() => controller.current?.abort()}
        >
          Cancel request
        </Button>
      </div>

      <div aria-live="polite">
        <Result state={state} />
      </div>

      {log.length > 0 ? (
        <ContentCard as="h3" title="Retry log (beforeRetry hook)">
          <ul className="list-disc pl-5 text-sm">
            {log.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </ContentCard>
      ) : null}
    </div>
  );
}

function Result({ state }: { state: DemoState }) {
  switch (state.status) {
    case "idle":
      return (
        <EmptyState
          as="h3"
          icon={<InboxIcon />}
          title="Pick a scenario"
          description="Each button sends a request through src/lib/api to the playground fixtures."
        />
      );
    case "loading":
      return <LoadingState showLabel label={`${state.label}`} />;
    case "empty":
      return (
        <EmptyState
          as="h3"
          icon={<InboxIcon />}
          title="No content"
          description="The request succeeded and the response had no body."
        />
      );
    case "page":
      return (
        <ContentCard as="h3" title="Validated response" description="Typed by the Zod schema.">
          <ul className="list-disc pl-5 text-sm">
            {state.data.items.map((item) => (
              <li key={item.id}>{item.name}</li>
            ))}
          </ul>
        </ContentCard>
      );
    case "json":
      return (
        <ContentCard as="h3" title="Response" description={state.note}>
          <pre className="overflow-x-auto text-sm">{JSON.stringify(state.data, null, 2)}</pre>
        </ContentCard>
      );
    case "error":
      return <ApiErrorResult error={state.error} />;
  }
}

function ApiErrorResult({ error }: { error: ApiError }) {
  return (
    <div className="flex flex-col gap-4">
      <ErrorState
        as="h3"
        title={`${error.kind} error`}
        description={error.message}
        reference={error.requestId}
      />
      <ContentCard as="h3" title="Normalized ApiError">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">kind</dt>
          <dd>{error.kind}</dd>
          <dt className="text-muted-foreground">status</dt>
          <dd>{error.status ?? "none"}</dd>
          <dt className="text-muted-foreground">code</dt>
          <dd>{error.code ?? "none"}</dd>
          <dt className="text-muted-foreground">retryable</dt>
          <dd>{String(error.retryable)}</dd>
        </dl>
        {error.fieldErrors.length > 0 ? (
          <ul className="mt-3 list-disc pl-5 text-sm">
            {error.fieldErrors.map((fieldError) => (
              <li key={`${fieldError.field}:${fieldError.message}`}>
                <strong>{fieldError.field || "form"}</strong>: {fieldError.message}
              </li>
            ))}
          </ul>
        ) : null}
      </ContentCard>
    </div>
  );
}
