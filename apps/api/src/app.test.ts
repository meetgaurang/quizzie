import { createLocalJWKSet } from "jose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app.ts";
import { DEV_IDENTITIES } from "./auth/dev-identities.ts";
import { createDevIssuer, type DevIssuer, generateSigningKey } from "./auth/dev-issuer.ts";
import { createTokenVerifier } from "./auth/verify.ts";
import { loadConfig } from "./config.ts";
import { createDatabase } from "./db/client.ts";
import { runMigrations } from "./db/migrate.ts";
import { accounts, childProfiles } from "./db/schema.ts";

const databaseUrl = process.env.DATABASE_URL ?? "";
const auth = { issuer: "http://test.local/dev/auth", audience: "authenticated" };
const { db, pool } = createDatabase(databaseUrl);

const [alex, sam] = DEV_IDENTITIES;
if (!alex || !sam) throw new Error("Expected test identities");

let issuer: DevIssuer;

async function appWith(devIssuer: DevIssuer | null, verifyingIssuer: DevIssuer = issuer) {
  const app = buildApp({
    db,
    verifyToken: createTokenVerifier(createLocalJWKSet(verifyingIssuer.jwks()), auth),
    devIssuer,
    logLevel: "silent",
  });
  await app.ready();
  return app;
}

async function tokenFor(identity: (typeof DEV_IDENTITIES)[number], from: DevIssuer = issuer): Promise<string> {
  return (await from.issueToken(identity)).accessToken;
}

beforeAll(async () => {
  await runMigrations(databaseUrl);
  issuer = await createDevIssuer(await generateSigningKey(), auth);
});

beforeEach(async () => {
  await db.delete(childProfiles);
  await db.delete(accounts);
});

afterAll(async () => {
  await pool.end();
});

describe("config", () => {
  const base = {
    DATABASE_URL: "postgres://u:p@localhost:5432/db",
    AUTH_ISSUER: "https://example.test/auth/v1",
    AUTH_AUDIENCE: "authenticated",
    AUTH_JWKS_URL: "https://example.test/auth/v1/.well-known/jwks.json",
  };

  it("refuses development sign-in in production", () => {
    expect(() => loadConfig({ ...base, APP_ENV: "production", DEV_SIGN_IN_ENABLED: "true" })).toThrow(
      /DEV_SIGN_IN_ENABLED/,
    );
  });

  it("leaves development sign-in off unless it is turned on", () => {
    expect(loadConfig({ ...base, APP_ENV: "production" }).devSignInEnabled).toBe(false);
  });
});

describe("GET /health", () => {
  it("reports ok when the database answers", async () => {
    const app = await appWith(null);
    const response = await app.inject({ method: "GET", url: "/health" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
  });
});

describe("GET /me", () => {
  it("needs a token", async () => {
    const app = await appWith(issuer);
    expect((await app.inject({ method: "GET", url: "/me" })).statusCode).toBe(401);
  });

  it("rejects a token signed with another key", async () => {
    const app = await appWith(issuer);
    const otherIssuer = await createDevIssuer(await generateSigningKey(), auth);
    const response = await app.inject({
      method: "GET",
      url: "/me",
      headers: { authorization: `Bearer ${await tokenFor(alex, otherIssuer)}` },
    });
    expect(response.statusCode).toBe(401);
  });

  it("rejects a token for another audience", async () => {
    const otherAudience = await createDevIssuer(await generateSigningKey(), { ...auth, audience: "other" });
    const app = await appWith(null, otherAudience);
    const response = await app.inject({
      method: "GET",
      url: "/me",
      headers: { authorization: `Bearer ${await tokenFor(alex, otherAudience)}` },
    });
    expect(response.statusCode).toBe(401);
  });

  it("creates the account on first sign-in, once", async () => {
    const app = await appWith(issuer);
    const headers = { authorization: `Bearer ${await tokenFor(alex)}` };
    const first = await app.inject({ method: "GET", url: "/me", headers });
    const second = await app.inject({ method: "GET", url: "/me", headers });
    expect(first.statusCode).toBe(200);
    expect(first.json().account).toMatchObject({
      email: alex.email,
      firstName: null,
      isAppOwner: false,
      needsDetails: true,
      settings: {
        resultVisibility: "score_and_results",
        descriptiveEvaluationDefault: "ai_auto",
        allowAnswerUpload: false,
      },
      profiles: [],
    });
    expect(second.json().account.accountId).toBe(first.json().account.accountId);
    expect(await db.$count(accounts)).toBe(1);
  });

  it("shows each parent only their own child profiles", async () => {
    const [alexAccount] = await db
      .insert(accounts)
      .values({ authUserId: alex.userId, firstName: "Alex", country: "AU", timeZone: "Australia/Sydney" })
      .returning();
    const [samAccount] = await db.insert(accounts).values({ authUserId: sam.userId }).returning();
    if (!alexAccount || !samAccount) throw new Error("Seed failed");
    await db.insert(childProfiles).values([
      { accountId: alexAccount.id, name: "Mia", yearLevel: "Year 3" },
      { accountId: samAccount.id, name: "Ava" },
    ]);

    const app = await appWith(issuer);
    const response = await app.inject({
      method: "GET",
      url: "/me",
      headers: { authorization: `Bearer ${await tokenFor(alex)}` },
    });
    expect(response.json().account).toMatchObject({ firstName: "Alex", needsDetails: false });
    expect(response.json().account.profiles.map((profile: { name: string }) => profile.name)).toEqual(["Mia"]);
  });
});

describe("development sign-in", () => {
  it("does not exist when it is turned off", async () => {
    const app = await appWith(null);
    expect((await app.inject({ method: "GET", url: "/dev/auth/test-parents" })).statusCode).toBe(404);
    expect((await app.inject({ method: "GET", url: "/dev/auth/jwks.json" })).statusCode).toBe(404);
    const signIn = await app.inject({ method: "POST", url: "/dev/auth/sign-in", payload: { userId: alex.userId } });
    expect(signIn.statusCode).toBe(404);
  });

  it("issues a token that /me accepts", async () => {
    const app = await appWith(issuer);
    const signIn = await app.inject({ method: "POST", url: "/dev/auth/sign-in", payload: { userId: sam.userId } });
    expect(signIn.statusCode).toBe(200);
    const me = await app.inject({
      method: "GET",
      url: "/me",
      headers: { authorization: `Bearer ${signIn.json().accessToken}` },
    });
    expect(me.json().account.email).toBe(sam.email);
  });

  it("rejects an unknown test parent", async () => {
    const app = await appWith(issuer);
    const signIn = await app.inject({ method: "POST", url: "/dev/auth/sign-in", payload: { userId: "nobody" } });
    expect(signIn.statusCode).toBe(400);
  });
});
