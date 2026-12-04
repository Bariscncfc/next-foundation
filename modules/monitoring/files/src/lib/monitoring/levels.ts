import type { LogLevel } from "@/config/monitoring";

const RANK: Readonly<Record<LogLevel, number>> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

/** Whether a message at `level` should be emitted given the configured minimum. */
export function shouldLog(level: LogLevel, minimum: LogLevel): boolean {
  return RANK[level] >= RANK[minimum];
}
