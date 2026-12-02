import { z } from "zod";

const booleanFlag = z.enum(["true", "false"]).transform((value) => value === "true");

const configSchema = z
  .object({
    APP_ENV: z.enum(["development", "test", "production"]),
    HOST: z.string().default("127.0.0.1"),
    PORT: z.coerce.number().int().positive().default(3000),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
    DATABASE_URL: z.url(),
    AUTH_ISSUER: z.url(),
    AUTH_AUDIENCE: z.string().min(1),
    AUTH_JWKS_URL: z.url(),
    DEV_SIGN_IN_ENABLED: booleanFlag.default(false),
  })
  .refine((config) => !(config.APP_ENV === "production" && config.DEV_SIGN_IN_ENABLED), {
    message: "DEV_SIGN_IN_ENABLED must not be true when APP_ENV is production",
    path: ["DEV_SIGN_IN_ENABLED"],
  });

export type Config = {
  appEnv: "development" | "test" | "production";
  host: string;
  port: number;
  logLevel: string;
  databaseUrl: string;
  auth: { issuer: string; audience: string; jwksUrl: string };
  devSignInEnabled: boolean;
};

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const result = configSchema.safeParse(env);
  if (!result.success) throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`);
  const config = result.data;
  return {
    appEnv: config.APP_ENV,
    host: config.HOST,
    port: config.PORT,
    logLevel: config.LOG_LEVEL,
    databaseUrl: config.DATABASE_URL,
    auth: { issuer: config.AUTH_ISSUER, audience: config.AUTH_AUDIENCE, jwksUrl: config.AUTH_JWKS_URL },
    devSignInEnabled: config.DEV_SIGN_IN_ENABLED,
  };
}
