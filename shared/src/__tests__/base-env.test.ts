import { describe, expect, it, vi } from "vitest";
import { baseEnvSchema, loadEnv } from "../config/base-env.js";

describe("loadEnv", () => {
  it("parses a valid environment and applies defaults", () => {
    const env = loadEnv(baseEnvSchema, {
      DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
    });
    expect(env.NODE_ENV).toBe("development");
    expect(env.LOG_LEVEL).toBe("info");
    expect(env.DATABASE_URL).toBe("postgresql://user:pass@localhost:5432/db");
  });

  it("respects explicitly provided values over defaults", () => {
    const env = loadEnv(baseEnvSchema, {
      DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
      NODE_ENV: "production",
      LOG_LEVEL: "error",
    });
    expect(env.NODE_ENV).toBe("production");
    expect(env.LOG_LEVEL).toBe("error");
  });

  it("rejects a missing DATABASE_URL via the injected error handler instead of the real one", () => {
    const onInvalid = vi.fn((message: string) => {
      throw new Error(message);
    });

    expect(() => loadEnv(baseEnvSchema, {}, onInvalid as never)).toThrow(/DATABASE_URL/);
    expect(onInvalid).toHaveBeenCalledOnce();
  });

  it("rejects a non-postgresql DATABASE_URL", () => {
    const onInvalid = vi.fn((message: string) => {
      throw new Error(message);
    });

    expect(() =>
      loadEnv(baseEnvSchema, { DATABASE_URL: "mysql://user:pass@localhost/db" }, onInvalid as never),
    ).toThrow(/postgresql/);
  });
});
