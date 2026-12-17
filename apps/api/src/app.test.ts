import type { AuthConfig } from "@quizzie/contract";
import { createLocalJWKSet } from "jose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app.ts";
import { DEV_IDENTITIES, type DevIdentity } from "./auth/dev-identities.ts";
import { createDevIssuer, type DevIssuer, generateSigningKey } from "./auth/dev-issuer.ts";
import { createTokenVerifier } from "./auth/verify.ts";
import { loadConfig } from "./config.ts";
import { createDatabase } from "./db/client.ts";
import { runMigrations } from "./db/migrate.ts";
import { accounts, childProfiles } from "./db/schema.ts";

const databaseUrl = process.env.DATABASE_URL ?? "";
const auth = { issuer: "http://test.local/dev/auth", audience: "authenticated" };
const supabaseAuthConfig: AuthConfig = {
  mode: "supabase",
  supabaseUrl: "https://example.supabase.co",
  publishableKey: "sb_publishable_test",
};
const { db, pool } = createDatabase(databaseUrl);

const [alex, sam] = DEV_IDENTITIES;
if (!alex || !sam) throw new Error("Expected test identities");

let issuer: DevIssuer;

async function appWith(devIssuer: DevIssuer | null, verifyingIssuer: DevIssuer = issuer) {
  const app = buildApp({
    db,
    verifyToken: createTokenVerifier(createLocalJWKSet(verifyingIssuer.jwks()), auth),
    devIssuer,
    authConfig: devIssuer ? { mode: "development" } : supabaseAuthConfig,
    deviceLinkSecret: "test-device-link-secret-0123456789abcdef",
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
  const base = { DATABASE_URL: "postgres://u:p@localhost:5432/db" };
  const supabase = {
    AUTH_MODE: "supabase",
    SUPABASE_URL: "https://abc.supabase.co/",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  };
  const linkSecret = { DEVICE_LINK_SECRET: "production-device-link-secret-0123456789" };

  it("refuses development sign-in in production", () => {
    expect(() => loadConfig({ ...base, APP_ENV: "production", AUTH_MODE: "development" })).toThrow(/AUTH_MODE/);
  });

  it("needs the Supabase project in supabase mode", () => {
    expect(() =>
      loadConfig({
        ...base,
        APP_ENV: "production",
        AUTH_MODE: "supabase",
        SUPABASE_URL: "",
        SUPABASE_PUBLISHABLE_KEY: "",
      }),
    ).toThrow(/SUPABASE_URL/);
  });

  it("needs a device link secret in production only", () => {
    expect(() => loadConfig({ ...base, ...supabase, APP_ENV: "production" })).toThrow(/DEVICE_LINK_SECRET/);
    expect(() => loadConfig({ ...base, ...supabase, APP_ENV: "production", DEVICE_LINK_SECRET: "short" })).toThrow(
      /DEVICE_LINK_SECRET/,
    );
    expect(loadConfig({ ...base, ...supabase, ...linkSecret, APP_ENV: "production" }).deviceLinkSecret).toBe(
      linkSecret.DEVICE_LINK_SECRET,
    );
    expect(loadConfig({ ...base, APP_ENV: "development", AUTH_MODE: "development" }).deviceLinkSecret).not.toBe("");
  });

  it("derives the Supabase issuer and signing keys from the project URL", () => {
    expect(loadConfig({ ...base, ...supabase, ...linkSecret, APP_ENV: "production" }).auth).toEqual({
      mode: "supabase",
      issuer: "https://abc.supabase.co/auth/v1",
      audience: "authenticated",
      jwksUrl: "https://abc.supabase.co/auth/v1/.well-known/jwks.json",
      supabaseUrl: "https://abc.supabase.co",
      publishableKey: "sb_publishable_test",
    });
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

describe("GET /auth/config", () => {
  it("tells the web app to use development sign-in", async () => {
    const app = await appWith(issuer);
    expect((await app.inject({ method: "GET", url: "/auth/config" })).json()).toEqual({ mode: "development" });
  });

  it("gives the web app the Supabase project and publishable key", async () => {
    const app = await appWith(null);
    expect((await app.inject({ method: "GET", url: "/auth/config" })).json()).toEqual(supabaseAuthConfig);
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
        resultVisibility: "score_results_and_answers",
        shortAnswerEvaluationDefault: "accepted_answers_only",
        descriptiveEvaluationDefault: "ai_auto",
        allowAnswerUpload: false,
        showQuestionPoints: true,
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
      { accountId: alexAccount.id, name: "Mia", birthYear: 2018 },
      { accountId: samAccount.id, name: "Ava", birthYear: 2016 },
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

async function signedIn(identity: DevIdentity) {
  const app = await appWith(issuer);
  const headers = { authorization: `Bearer ${await tokenFor(identity)}` };
  return {
    send: (method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: object) =>
      app.inject({ method, url, headers, ...(payload ? { payload } : {}) }),
  };
}

const details = { firstName: "Jordan", lastName: null, city: null, country: "NZ", timeZone: "Pacific/Auckland" };

describe("account details and settings", () => {
  it("saves the details a new parent enters", async () => {
    const alexApi = await signedIn(alex);
    expect((await alexApi.send("GET", "/me")).json().account.needsDetails).toBe(true);
    const response = await alexApi.send("PUT", "/me/details", { ...details, firstName: "  Jordan " });
    expect(response.statusCode).toBe(200);
    expect(response.json().account).toMatchObject({ ...details, needsDetails: false });
  });

  it("rejects an unknown country or time zone", async () => {
    const alexApi = await signedIn(alex);
    for (const change of [{ country: "XX" }, { timeZone: "Mars/Olympus" }, { firstName: "" }]) {
      expect((await alexApi.send("PUT", "/me/details", { ...details, ...change })).statusCode).toBe(400);
    }
  });

  it("saves the account settings", async () => {
    const settings = {
      resultVisibility: "score_only",
      shortAnswerEvaluationDefault: "accepted_answers_then_ai",
      descriptiveEvaluationDefault: "manual",
      allowAnswerUpload: true,
      showQuestionPoints: false,
    };
    const response = await (await signedIn(alex)).send("PUT", "/me/settings", settings);
    expect(response.json().account.settings).toEqual(settings);
  });

  it("needs a token", async () => {
    const app = await appWith(issuer);
    expect((await app.inject({ method: "PUT", url: "/me/details", payload: details })).statusCode).toBe(401);
  });
});

describe("child profiles", () => {
  it("adds, renames and removes a child", async () => {
    const alexApi = await signedIn(alex);
    const added = await alexApi.send("POST", "/profiles", { name: "Mia", birthYear: 2018 });
    expect(added.statusCode).toBe(201);
    const [mia] = added.json().account.profiles;
    expect(mia).toMatchObject({ name: "Mia", birthYear: 2018 });

    const renamed = await alexApi.send("PUT", `/profiles/${mia.profileId}`, { name: "Mia Rose", birthYear: 2017 });
    expect(renamed.json().account.profiles).toEqual([
      { profileId: mia.profileId, name: "Mia Rose", birthYear: 2017, avatarColor: mia.avatarColor },
    ]);

    const removed = await alexApi.send("DELETE", `/profiles/${mia.profileId}`);
    expect(removed.json().account.profiles).toEqual([]);
  });

  it("keeps another account's child out of reach", async () => {
    const alexApi = await signedIn(alex);
    const samApi = await signedIn(sam);
    const [mia] = (await alexApi.send("POST", "/profiles", { name: "Mia", birthYear: 2018 })).json().account.profiles;

    expect(
      (await samApi.send("PUT", `/profiles/${mia.profileId}`, { name: "Taken", birthYear: 2018 })).statusCode,
    ).toBe(404);
    expect((await samApi.send("DELETE", `/profiles/${mia.profileId}`)).statusCode).toBe(404);
    expect((await alexApi.send("GET", "/me")).json().account.profiles).toEqual([mia]);
  });

  it("gives each child a colour their brothers and sisters don't have", async () => {
    const alexApi = await signedIn(alex);
    for (const name of ["Mia", "Leo", "Ava"]) await alexApi.send("POST", "/profiles", { name, birthYear: 2016 });
    const profiles = (await alexApi.send("GET", "/me")).json().account.profiles;
    const colours = profiles.map((profile: { avatarColor: string }) => profile.avatarColor);
    expect(new Set(colours).size).toBe(3);

    const leo = profiles.find((profile: { name: string }) => profile.name === "Leo");
    await alexApi.send("DELETE", `/profiles/${leo.profileId}`);
    await alexApi.send("POST", "/profiles", { name: "Zoe", birthYear: 2017 });
    const after = (await alexApi.send("GET", "/me")).json().account.profiles;
    expect(after.find((profile: { name: string }) => profile.name === "Zoe").avatarColor).toBe(leo.avatarColor);
  });

  it("answers 404 for a profile id that isn't a uuid", async () => {
    expect((await (await signedIn(alex)).send("DELETE", "/profiles/not-a-uuid")).statusCode).toBe(404);
  });

  it("needs a birth year for ages 1 to 60", async () => {
    const alexApi = await signedIn(alex);
    const thisYear = new Date().getUTCFullYear();
    for (const birthYear of [null, thisYear, thisYear - 61]) {
      expect((await alexApi.send("POST", "/profiles", { name: "Baby", birthYear })).statusCode).toBe(400);
    }
    expect((await alexApi.send("POST", "/profiles", { name: "Baby" })).statusCode).toBe(400);
  });

  it("stops at 10 children", async () => {
    const alexApi = await signedIn(alex);
    for (let child = 1; child <= 10; child++) {
      expect((await alexApi.send("POST", "/profiles", { name: `Child ${child}`, birthYear: 2015 })).statusCode).toBe(
        201,
      );
    }
    const eleventh = await alexApi.send("POST", "/profiles", { name: "Child 11", birthYear: 2015 });
    expect(eleventh.statusCode).toBe(409);
    expect(eleventh.json().error).toBe("too_many_profiles");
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
