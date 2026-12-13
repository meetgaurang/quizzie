import { z } from "zod";
import type { OpenRouterSettings } from "./ai/openrouter.ts";

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const configSchema = z
  .object({
    APP_ENV: z.enum(["development", "test", "production"]),
    HOST: z.string().default("127.0.0.1"),
    PORT: z.coerce.number().int().positive().default(3000),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
    DATABASE_URL: z.url(),
    AUTH_MODE: z.enum(["development", "supabase"]),
    SUPABASE_URL: optional(z.url()),
    SUPABASE_PUBLISHABLE_KEY: optional(z.string().min(1)),
    AI_PROVIDER: optional(z.enum(["openrouter"])),
    AI_TIMEOUT_SECONDS: z.coerce.number().int().positive().default(600),
    AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().positive().default(32000),
    OPENROUTER_API_KEY: optional(z.string().min(1)),
    OPENROUTER_BASE_URL: z.url().default("https://openrouter.ai/api/v1"),
    OPENROUTER_DATA_COLLECTION: z.enum(["allow", "deny"]).default("deny"),
    DEVICE_LINK_SECRET: optional(z.string().min(32)),
  })
  .refine((config) => !(config.APP_ENV === "production" && config.AUTH_MODE === "development"), {
    message: "AUTH_MODE must not be development when APP_ENV is production",
    path: ["AUTH_MODE"],
  })
  .refine((config) => config.AUTH_MODE !== "supabase" || (config.SUPABASE_URL && config.SUPABASE_PUBLISHABLE_KEY), {
    message: "SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are needed when AUTH_MODE is supabase",
    path: ["AUTH_MODE"],
  })
  .refine((config) => config.APP_ENV !== "production" || config.DEVICE_LINK_SECRET, {
    message: "DEVICE_LINK_SECRET is needed when APP_ENV is production",
    path: ["DEVICE_LINK_SECRET"],
  })
  .refine((config) => config.AI_PROVIDER !== "openrouter" || config.OPENROUTER_API_KEY, {
    message: "OPENROUTER_API_KEY is needed when AI_PROVIDER is openrouter",
    path: ["AI_PROVIDER"],
  });

export const TOKEN_AUDIENCE = "authenticated";

const DEVELOPMENT_DEVICE_LINK_SECRET = "quizzie-development-device-link-secret";

export type AuthSettings =
  | { mode: "development"; issuer: string; audience: string }
  | {
      mode: "supabase";
      issuer: string;
      audience: string;
      jwksUrl: string;
      supabaseUrl: string;
      publishableKey: string;
    };

export type AiSettings = {
  provider: "openrouter";
  maxOutputTokens: number;
  openRouter: OpenRouterSettings;
};

export type Config = {
  appEnv: "development" | "test" | "production";
  host: string;
  port: number;
  logLevel: string;
  databaseUrl: string;
  auth: AuthSettings;
  ai: AiSettings | null;
  deviceLinkSecret: string;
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
    auth: authSettings(config),
    ai: aiSettings(config),
    deviceLinkSecret: config.DEVICE_LINK_SECRET ?? DEVELOPMENT_DEVICE_LINK_SECRET,
  };
}

function authSettings(config: z.infer<typeof configSchema>): AuthSettings {
  if (config.AUTH_MODE === "development") {
    return { mode: "development", issuer: `http://${config.HOST}:${config.PORT}/dev/auth`, audience: TOKEN_AUDIENCE };
  }
  const supabaseUrl = (config.SUPABASE_URL ?? "").replace(/\/+$/, "");
  return {
    mode: "supabase",
    issuer: `${supabaseUrl}/auth/v1`,
    audience: TOKEN_AUDIENCE,
    jwksUrl: `${supabaseUrl}/auth/v1/.well-known/jwks.json`,
    supabaseUrl,
    publishableKey: config.SUPABASE_PUBLISHABLE_KEY ?? "",
  };
}

function aiSettings(config: z.infer<typeof configSchema>): AiSettings | null {
  if (config.AI_PROVIDER !== "openrouter") return null;
  return {
    provider: "openrouter",
    maxOutputTokens: config.AI_MAX_OUTPUT_TOKENS,
    openRouter: {
      apiKey: config.OPENROUTER_API_KEY ?? "",
      baseUrl: config.OPENROUTER_BASE_URL,
      dataCollection: config.OPENROUTER_DATA_COLLECTION,
      timeoutMs: config.AI_TIMEOUT_SECONDS * 1000,
    },
  };
}
