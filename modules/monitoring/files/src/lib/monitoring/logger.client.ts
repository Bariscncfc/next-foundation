import { createLogger, type LogFields, type Logger } from "./logger.ts";

/**
 * Browser logger. Never accepts raw headers, cookies, tokens, or request bodies: callers must pass
 * only allowlisted, non-sensitive fields. Uses `info` in production and `debug` otherwise; does not
 * import server monitoring config (keeps DSNs and private env out of the client graph).
 */
export const clientLogger: Logger = createLogger({
  serviceName: "next-foundation-app",
  level: process.env.NODE_ENV === "production" ? "info" : "debug",
  prepareFields: (fields) => sanitizeClientFields(fields),
});

const MAX_CLIENT_FIELDS = 20;
const MAX_STRING = 500;

function sanitizeClientFields(fields: LogFields): LogFields {
  const result: Record<string, unknown> = {};
  let count = 0;
  for (const [key, value] of Object.entries(fields)) {
    if (count >= MAX_CLIENT_FIELDS) break;
    if (/pass|secret|token|cookie|authorization|credential/i.test(key)) continue;
    if (value === null || typeof value === "boolean" || typeof value === "number") {
      result[key] = value;
      count += 1;
      continue;
    }
    if (typeof value === "string") {
      result[key] = value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
      count += 1;
    }
  }
  return result;
}

export function createClientLogger(fields: LogFields): Logger {
  return clientLogger.child(sanitizeClientFields(fields));
}
