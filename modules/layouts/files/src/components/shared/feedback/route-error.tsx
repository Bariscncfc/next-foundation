"use client";

import type { ReactNode } from "react";

import { ErrorState } from "@/components/shared/feedback/error-state";
import { errorReference, type SafeErrorKind, toSafeError } from "@/lib/errors/normalize";

type Message = { title: string; description: string };

/** Kinds with their own message; every other kind shows the generic one. */
export type RouteErrorKind = Extract<
  SafeErrorKind,
  "network" | "timeout" | "unavailable" | "rate-limited" | "unauthenticated" | "forbidden"
>;

export type RouteErrorLabels = Message & {
  reference: string;
  retry: string;
  kinds: Record<RouteErrorKind, Message>;
};

const defaultLabels: RouteErrorLabels = {
  title: "Something went wrong",
  description: "An unexpected error occurred while loading this page. Please try again.",
  reference: "Reference:",
  retry: "Try again",
  kinds: {
    network: {
      title: "Connection problem",
      description: "We could not reach the server. Check your connection and try again.",
    },
    timeout: {
      title: "This is taking too long",
      description: "The server did not respond in time. Please try again.",
    },
    unavailable: {
      title: "Service unavailable",
      description: "The service is temporarily unavailable. Please try again in a moment.",
    },
    "rate-limited": {
      title: "Too many requests",
      description: "Please wait a moment before trying again.",
    },
    unauthenticated: {
      title: "Sign-in required",
      description: "Your session has ended. Sign in again to continue.",
    },
    forbidden: {
      title: "Access denied",
      description: "You do not have permission to view this content.",
    },
  },
};

function isRouteErrorKind(kind: SafeErrorKind): kind is RouteErrorKind {
  return Object.hasOwn(defaultLabels.kinds, kind);
}

type RouteErrorProps = {
  /** The `error` prop of an `error.tsx` boundary. */
  error: Error & { digest?: string };
  /** The `retry` prop of an `error.tsx` boundary: re-fetches and re-renders the segment. */
  retry: () => void;
  /** Localized text (`useRouteErrorLabels()` from `@/i18n/labels`); English by default. */
  labels?: Partial<RouteErrorLabels>;
  /** A way out next to retry, for example a localized link to the home page. */
  action?: ReactNode;
  /** `h1` when the boundary replaces the whole page, `h2` inside a layout. */
  as?: "h1" | "h2";
  className?: string;
};

/**
 * Content for `error.tsx` boundaries. The message comes from the error's kind, never from
 * `error.message` (production server errors only carry a digest). Retry is offered when repeating
 * may succeed; the support reference is the request id or the server digest.
 */
export function RouteError({
  error,
  retry,
  labels,
  action,
  as = "h1",
  className,
}: RouteErrorProps) {
  const text = { ...defaultLabels, ...labels };
  const safe = toSafeError(error);
  const message = isRouteErrorKind(safe.kind) ? text.kinds[safe.kind] : text;

  return (
    <ErrorState
      as={as}
      bordered={false}
      className={className}
      title={message.title}
      description={message.description}
      reference={errorReference(safe)}
      referenceLabel={text.reference}
      onRetry={safe.retryable ? retry : undefined}
      retryLabel={text.retry}
      action={action}
    />
  );
}
