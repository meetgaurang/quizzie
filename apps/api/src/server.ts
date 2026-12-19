import { join } from "node:path";
import type { AuthConfig } from "@quizzie/contract";
import { createLocalJWKSet, type JWTVerifyGetKey } from "jose";
import { createAiProvider } from "./ai/providers.ts";
import { buildApp } from "./app.ts";
import { createDevIssuer, type DevIssuer, loadOrCreateSigningKey } from "./auth/dev-issuer.ts";
import { createTokenVerifier, remoteKeySet } from "./auth/verify.ts";
import { type AuthSettings, loadConfig } from "./config.ts";
import { createDatabase } from "./db/client.ts";
import { failInterruptedJobs } from "./extraction-jobs.ts";

type AuthSetup = { devIssuer: DevIssuer | null; keySet: JWTVerifyGetKey; authConfig: AuthConfig };

async function setUpAuth(auth: AuthSettings): Promise<AuthSetup> {
  if (auth.mode === "supabase") {
    return {
      devIssuer: null,
      keySet: remoteKeySet(auth.jwksUrl),
      authConfig: { mode: "supabase", supabaseUrl: auth.supabaseUrl, publishableKey: auth.publishableKey },
    };
  }
  const signingKey = await loadOrCreateSigningKey(join(import.meta.dirname, "..", ".dev-signing-key.json"));
  const devIssuer = await createDevIssuer(signingKey, auth);
  return { devIssuer, keySet: createLocalJWKSet(devIssuer.jwks()), authConfig: { mode: "development" } };
}

const config = loadConfig();
const { db, pool } = createDatabase(config.databaseUrl);
const { devIssuer, keySet, authConfig } = await setUpAuth(config.auth);

const app = buildApp({
  db,
  verifyToken: createTokenVerifier(keySet, config.auth),
  devIssuer,
  authConfig,
  deviceLinkSecret: config.deviceLinkSecret,
  logLevel: config.logLevel,
  ai: config.ai ? { provider: createAiProvider(config.ai), maxOutputTokens: config.ai.maxOutputTokens } : null,
});

const interrupted = await failInterruptedJobs(db);
if (interrupted > 0) app.log.warn({ interrupted }, "Marked unfinished quiz uploads as failed");

app.addHook("onClose", async () => {
  await pool.end();
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void app.close().then(() => process.exit(0));
  });
}

await app.listen({ host: config.host, port: config.port });
const resumed = await app.grading.resumeWaiting();
if (resumed > 0) app.log.info({ resumed }, "Carrying on AI marking of submitted attempts");
if (devIssuer) app.log.warn("Development sign-in is enabled");
else app.log.info({ issuer: config.auth.issuer }, "Signing in with Supabase");
if (config.ai) app.log.info({ provider: config.ai.provider }, "Making quizzes from files is on");
else app.log.warn("Making quizzes from files is off: AI_PROVIDER isn't set");
