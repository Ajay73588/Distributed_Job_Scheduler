import pino, { type Logger } from "pino";

export interface CreateLoggerOptions {
  /** e.g. "backend" or "worker" — tags every log line so aggregated logs are filterable by service. */
  service: string;
  level: string;
  /** Pretty-print in development for human readability; JSON lines in production for log aggregators. */
  pretty?: boolean;
}

/**
 * One structured-logging setup shared by backend and worker, so every log
 * line across the whole system has the same shape (overview: "Detailed,
 * structured logs are the primary tool for diagnosing failures after the
 * fact" — that's only true if the structure is actually consistent).
 *
 * JSON output in production is deliberate: it's what log aggregators
 * (CloudWatch, Datadog, ELK, etc.) expect, so operators can filter/query by
 * field (jobId, workerId, queueId) instead of grepping free text.
 */
export function createLogger(options: CreateLoggerOptions): Logger {
  const { service, level, pretty = false } = options;

  const baseOptions: pino.LoggerOptions = {
    level,
    base: { service },
    timestamp: pino.stdTimeFunctions.isoTime,
  };

  if (!pretty) {
    return pino(baseOptions);
  }

  return pino({
    ...baseOptions,
    transport: {
      target: "pino-pretty",
      options: { colorize: true, translateTime: "HH:MM:ss.l", ignore: "pid,hostname,service" },
    },
  });
}

export type { Logger };
