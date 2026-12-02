import { join } from "node:path";
import { buildApp } from "./app.ts";
import { createDevIssuer, loadOrCreateSigningKey } from "./auth/dev-issuer.ts";
import { createTokenVerifier, remoteKeySet } from "./auth/verify.ts";
import { loadConfig } from "./config.ts";
import { createDatabase } from "./db/client.ts";

const config = loadConfig();
const { db, pool } = createDatabase(config.databaseUrl);

const devIssuer = config.devSignInEnabled
  ? await createDevIssuer(await loadOrCreateSigningKey(join(import.meta.dirname, "..", ".dev-signing-key.json")), {
      issuer: config.auth.issuer,
      audience: config.auth.audience,
    })
  : null;

const app = buildApp({
  db,
  verifyToken: createTokenVerifier(remoteKeySet(config.auth.jwksUrl), config.auth),
  devIssuer,
  logLevel: config.logLevel,
});

app.addHook("onClose", async () => {
  await pool.end();
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void app.close().then(() => process.exit(0));
  });
}

await app.listen({ host: config.host, port: config.port });
if (devIssuer) app.log.warn("Development sign-in is enabled");
