// Environment-neutral structured log emitter. Server and client entry points supply the minimum
// level, service name, and whether fields must be redacted. Values are always JSON on one line so
// log aggregators can parse them without a vendor SDK.
import type { LogLevel } from "@/config/monitoring";

import { shouldLog } from "./levels.ts";

export type LogFields = Readonly<Record<string, unknown>>;

export interface Logger {
  readonly debug: (message: string, fields?: LogFields) => void;
  readonly info: (message: string, fields?: LogFields) => void;
  readonly warn: (message: string, fields?: LogFields) => void;
  readonly error: (message: string, fields?: LogFields) => void;
  readonly child: (fields: LogFields) => Logger;
}

export interface CreateLoggerOptions {
  readonly serviceName: string;
  readonly level: LogLevel;
  readonly base?: LogFields;
  /** Transforms fields before serialization (redaction on the server; identity on the client). */
  readonly prepareFields?: (fields: LogFields) => LogFields;
  /** Clock override for tests. */
  readonly now?: () => string;
  /** Sink override for tests. Defaults to console methods. */
  readonly write?: (level: LogLevel, line: string) => void;
}

function defaultWrite(level: LogLevel, line: string): void {
  if (level === "error") {
    console.error(line);
    return;
  }
  if (level === "warn") {
    console.warn(line);
    return;
  }
  console.info(line);
}

export function createLogger(options: CreateLoggerOptions): Logger {
  const now = options.now ?? (() => new Date().toISOString());
  const write = options.write ?? defaultWrite;
  const prepare = options.prepareFields ?? ((fields: LogFields) => fields);
  const base = options.base ?? {};

  function emit(level: LogLevel, message: string, fields: LogFields = {}): void {
    if (!shouldLog(level, options.level)) return;
    const prepared = prepare({ ...base, ...fields });
    const entry: Record<string, unknown> = {
      ts: now(),
      level,
      service: options.serviceName,
      msg: message,
      ...prepared,
    };
    write(level, JSON.stringify(entry));
  }

  const logger: Logger = {
    debug: (message, fields) => emit("debug", message, fields),
    info: (message, fields) => emit("info", message, fields),
    warn: (message, fields) => emit("warn", message, fields),
    error: (message, fields) => emit("error", message, fields),
    child: (fields) =>
      createLogger({
        ...options,
        base: { ...base, ...fields },
      }),
  };
  return logger;
}
