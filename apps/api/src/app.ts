import {
  type AuthConfig,
  accountDetailsInputSchema,
  accountSettingsSchema,
  childProfileInputSchema,
  MAX_CHILD_PROFILES,
  meResponseSchema,
} from "@quizzie/contract";
import { sql } from "drizzle-orm";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { z } from "zod";
import {
  addChildProfile,
  findOrCreateAccount,
  getAccount,
  listChildProfiles,
  removeChildProfile,
  toAccountView,
  updateAccountDetails,
  updateAccountSettings,
  updateChildProfile,
} from "./accounts.ts";
import { DEV_IDENTITIES, findDevIdentity } from "./auth/dev-identities.ts";
import type { DevIssuer } from "./auth/dev-issuer.ts";
import type { Identity, TokenVerifier } from "./auth/verify.ts";
import { registerChildRoutes } from "./child-routes.ts";
import type { Database } from "./db/client.ts";
import type { AccountRow } from "./db/schema.ts";
import { type AiService, createJobRunner } from "./extraction-jobs.ts";
import { registerExtractionRoutes } from "./extraction-routes.ts";
import { createGradingRunner } from "./grading.ts";
import { registerQuizRoutes } from "./quiz-routes.ts";

export type AppDependencies = {
  db: Database;
  verifyToken: TokenVerifier;
  devIssuer: DevIssuer | null;
  authConfig: AuthConfig;
  deviceLinkSecret: string;
  logLevel?: string;
  ai?: AiService | null;
};

type Caller = { identity: Identity; account: AccountRow };

const profileParamsSchema = z.object({ profileId: z.uuid() });

function bearerToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return token === "" ? null : token;
}

export function buildApp({
  db,
  verifyToken,
  devIssuer,
  authConfig,
  deviceLinkSecret,
  logLevel = "info",
  ai = null,
}: AppDependencies) {
  const app = Fastify({ logger: { level: logLevel } });
  const jobs = ai ? createJobRunner(db, ai, app.log) : null;
  app.decorate("jobs", jobs);
  app.decorate("grading", createGradingRunner(db, ai, app.log));

  async function requireCaller(request: FastifyRequest, reply: FastifyReply): Promise<Caller | null> {
    const token = bearerToken(request);
    const identity = token ? await verifyToken(token) : null;
    if (!identity) {
      await reply.code(401).send({ error: "unauthorized", message: "Sign in to continue" });
      return null;
    }
    return { identity, account: await findOrCreateAccount(db, identity) };
  }

  async function parse<T>(schema: z.ZodType<T>, value: unknown, reply: FastifyReply): Promise<T | null> {
    const result = schema.safeParse(value);
    if (result.success) return result.data;
    await reply.code(400).send({ error: "invalid_request", message: z.prettifyError(result.error) });
    return null;
  }

  async function notFound(reply: FastifyReply) {
    return reply.code(404).send({ error: "not_found", message: "No child profile with that id in this account" });
  }

  async function accountResponse({ identity, account }: Caller) {
    const [current, profiles] = await Promise.all([getAccount(db, account.id), listChildProfiles(db, account.id)]);
    return meResponseSchema.parse({ account: toAccountView(current, profiles, identity.email) });
  }

  app.get("/health", async () => {
    await db.execute(sql`select 1`);
    return { status: "ok" };
  });

  app.get("/auth/config", async () => authConfig);

  app.get("/me", async (request, reply) => {
    const caller = await requireCaller(request, reply);
    if (!caller) return reply;
    return accountResponse(caller);
  });

  app.put("/me/details", async (request, reply) => {
    const caller = await requireCaller(request, reply);
    if (!caller) return reply;
    const details = await parse(accountDetailsInputSchema, request.body, reply);
    if (!details) return reply;
    await updateAccountDetails(db, caller.account.id, details);
    return accountResponse(caller);
  });

  app.put("/me/settings", async (request, reply) => {
    const caller = await requireCaller(request, reply);
    if (!caller) return reply;
    const settings = await parse(accountSettingsSchema, request.body, reply);
    if (!settings) return reply;
    await updateAccountSettings(db, caller.account.id, settings);
    return accountResponse(caller);
  });

  app.post("/profiles", async (request, reply) => {
    const caller = await requireCaller(request, reply);
    if (!caller) return reply;
    const profile = await parse(childProfileInputSchema, request.body, reply);
    if (!profile) return reply;
    if ((await addChildProfile(db, caller.account.id, profile)) === "limit_reached") {
      return reply
        .code(409)
        .send({ error: "too_many_profiles", message: `An account can have up to ${MAX_CHILD_PROFILES} children` });
    }
    return reply.code(201).send(await accountResponse(caller));
  });

  app.put("/profiles/:profileId", async (request, reply) => {
    const caller = await requireCaller(request, reply);
    if (!caller) return reply;
    const params = profileParamsSchema.safeParse(request.params);
    if (!params.success) return notFound(reply);
    const profile = await parse(childProfileInputSchema, request.body, reply);
    if (!profile) return reply;
    if (!(await updateChildProfile(db, caller.account.id, params.data.profileId, profile))) return notFound(reply);
    return accountResponse(caller);
  });

  app.delete("/profiles/:profileId", async (request, reply) => {
    const caller = await requireCaller(request, reply);
    if (!caller) return reply;
    const params = profileParamsSchema.safeParse(request.params);
    if (!params.success) return notFound(reply);
    if (!(await removeChildProfile(db, caller.account.id, params.data.profileId))) return notFound(reply);
    return accountResponse(caller);
  });

  const routeHelpers = {
    db,
    parse,
    requireAccount: async (request: FastifyRequest, reply: FastifyReply) =>
      (await requireCaller(request, reply))?.account ?? null,
  };
  registerQuizRoutes(app, routeHelpers);
  registerChildRoutes(app, routeHelpers, deviceLinkSecret);
  registerExtractionRoutes(app, routeHelpers, ai && jobs ? { ...ai, jobs } : null);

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
