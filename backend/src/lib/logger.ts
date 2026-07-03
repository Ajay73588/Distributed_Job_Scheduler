import { createLogger, type Logger } from "@job-scheduler/shared";
import { getEnv } from "../config/env.js";

const env = getEnv();

export const logger: Logger = createLogger({
  service: "backend",
  level: env.LOG_LEVEL,
  pretty: env.NODE_ENV === "development",
});
