import "server-only";

import { monitoringConfig } from "@/config/monitoring";
import { redact } from "@/lib/errors/redaction";

import { getRequestContext } from "./context.server.ts";
import { createLogger, type LogFields, type Logger } from "./logger.ts";

function prepareServerFields(fields: LogFields): LogFields {
  const context = getRequestContext();
  const merged: Record<string, unknown> = {
    ...(context?.requestId === undefined ? {} : { requestId: context.requestId }),
    ...(context?.operation === undefined ? {} : { operation: context.operation }),
    ...(context?.route === undefined ? {} : { route: context.route }),
    ...fields,
  };
  const redacted = redact(merged);
  return typeof redacted === "object" && redacted !== null && !Array.isArray(redacted)
    ? (redacted as LogFields)
    : {};
}

/**
 * Server-side structured logger. Always redacts credentials and personal data. Pulls correlation
 * fields from `runWithRequestContext` when present. Safe to call from Route Handlers, Server
 * Actions, and `instrumentation.ts` after the server runtime has started.
 */
export const serverLogger: Logger = createLogger({
  serviceName: monitoringConfig.serviceName,
  level: monitoringConfig.logLevel,
  prepareFields: prepareServerFields,
});

/** Creates a child logger with extra stable fields (for example a feature name). */
export function createServerLogger(fields: LogFields): Logger {
  return serverLogger.child(fields);
}
