import { type AuthConfig, meResponseSchema } from "@quizzie/contract";
import { sql } from "drizzle-orm";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { findOrCreateAccount, listChildProfiles, toAccountView } from "./accounts.ts";
import { DEV_IDENTITIES, findDevIdentity } from "./auth/dev-identities.ts";
import type { DevIssuer } from "./auth/dev-issuer.ts";
import type { Identity, TokenVerifier } from "./auth/verify.ts";
import type { Database } from "./db/client.ts";

export type AppDependencies = {
  db: Database;
  verifyToken: TokenVerifier;
  devIssuer: DevIssuer | null;
  authConfig: AuthConfig;
  logLevel?: string;
};

function bearerToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return token === "" ? null : token;
}

export function buildApp({ db, verifyToken, devIssuer, authConfig, logLevel = "info" }: AppDependencies) {
  const app = Fastify({ logger: { level: logLevel } });

  async function requireIdentity(request: FastifyRequest, reply: FastifyReply): Promise<Identity | null> {
    const token = bearerToken(request);
    const identity = token ? await verifyToken(token) : null;
    if (!identity) {
      await reply.code(401).send({ error: "unauthorized", message: "Sign in to continue" });
      return null;
    }
    return identity;
  }

  app.get("/health", async () => {
    await db.execute(sql`select 1`);
    return { status: "ok" };
  });

  app.get("/auth/config", async () => authConfig);

  app.get("/me", async (request, reply) => {
    const identity = await requireIdentity(request, reply);
    if (!identity) return reply;
    const account = await findOrCreateAccount(db, identity);
    const profiles = await listChildProfiles(db, account.id);
    return meResponseSchema.parse({ account: toAccountView(account, profiles, identity.email) });
  });

  if (devIssuer) {
    app.get("/dev/auth/jwks.json", async () => devIssuer.jwks());

    app.get("/dev/auth/test-parents", async () => ({
      parents: DEV_IDENTITIES.map(({ userId, email, displayName, description }) => ({
        userId,
        email,
        displayName,
        description,
      })),
    }));

    app.post<{ Body: { userId?: unknown } }>("/dev/auth/sign-in", async (request, reply) => {
      const userId = typeof request.body?.userId === "string" ? request.body.userId : "";
      const identity = findDevIdentity(userId);
      if (!identity)
        return reply.code(400).send({ error: "unknown_test_parent", message: "No test parent with that id" });
      return devIssuer.issueToken(identity);
    });
  }

  return app;
}
