import { ValidationError } from "@job-scheduler/shared";
import cronParser from "cron-parser";

/**
 * Validates a cron expression and returns its next occurrence after
 * `from`. Isolated in its own module (rather than inlined into the
 * scheduler loop or the recurring-schedules service) so it's trivially
 * unit-testable and has exactly one reason to change: the cron library.
 */
export function computeNextRunAt(cronExpression: string, timezone: string, from: Date = new Date()): Date {
  try {
    const interval = cronParser.parseExpression(cronExpression, { currentDate: from, tz: timezone });
    return interval.next().toDate();
  } catch (err) {
    throw new ValidationError(
      `Invalid cron expression "${cronExpression}": ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}
