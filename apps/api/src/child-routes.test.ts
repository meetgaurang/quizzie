import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { createLocalJWKSet } from "jose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app.ts";
import { DEV_IDENTITIES, type DevIdentity } from "./auth/dev-identities.ts";
import { createDevIssuer, type DevIssuer, generateSigningKey } from "./auth/dev-issuer.ts";
import { createTokenVerifier } from "./auth/verify.ts";
import { createDatabase } from "./db/client.ts";
import { runMigrations } from "./db/migrate.ts";
import { accounts, appSettings } from "./db/schema.ts";

const databaseUrl = process.env.DATABASE_URL ?? "";
const auth = { issuer: "http://test.local/dev/auth", audience: "authenticated" };
const { db, pool } = createDatabase(databaseUrl);

const [alex, sam] = DEV_IDENTITIES;
if (!alex || !sam) throw new Error("Expected test identities");

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

let issuer: DevIssuer;
let app: FastifyInstance;

function call(method: Method, url: string, payload?: object, token?: string) {
  return app.inject({
    method,
    url,
    ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}),
    ...(payload ? { payload } : {}),
  });
}

async function signedIn(identity: DevIdentity) {
  const token = (await issuer.issueToken(identity)).accessToken;
  await call("GET", "/me", undefined, token);
  if (identity.seed?.isAppOwner) {
    await db.update(accounts).set({ isAppOwner: true }).where(eq(accounts.authUserId, identity.userId));
  }
  return (method: Method, url: string, payload?: object) => call(method, url, payload, token);
}

type ParentApi = Awaited<ReturnType<typeof signedIn>>;

async function addChild(api: ParentApi, name: string) {
  const response = await api("POST", "/profiles", { name, birthYear: 2016 });
  const profile = response.json().account.profiles.find((p: { name: string }) => p.name === name);
  return profile.profileId as string;
}

async function deviceLink(api: ParentApi, profileId: string) {
  return (await api("GET", `/profiles/${profileId}/device-link`)).json().token as string;
}

async function setUpDevice(api: ParentApi, profileId: string) {
  const token = await deviceLink(api, profileId);
  return (await call("POST", "/child/devices", { token })).json().deviceToken as string;
}

function sample(name: string): Record<string, unknown> {
  const path = join(import.meta.dirname, "..", "..", "..", "packages", "contract", "samples", `${name}.json`);
  return JSON.parse(readFileSync(path, "utf8"));
}

beforeAll(async () => {
  await runMigrations(databaseUrl);
  issuer = await createDevIssuer(await generateSigningKey(), auth);
  app = buildApp({
    db,
    verifyToken: createTokenVerifier(createLocalJWKSet(issuer.jwks()), auth),
    devIssuer: issuer,
    authConfig: { mode: "development" },
    deviceLinkSecret: "test-device-link-secret-0123456789abcdef",
    logLevel: "silent",
  });
  await app.ready();
});

beforeEach(async () => {
  await db.delete(accounts);
  await db.delete(appSettings);
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

describe("setting up a child's device", () => {
  it("sets up any number of devices with the child's link", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const token = await deviceLink(api, leo);
    expect(await deviceLink(api, leo)).toBe(token);

    expect((await call("POST", "/child/device-link/check", { token })).json()).toEqual({ childName: "Leo" });
    const first = await call("POST", "/child/devices", { token });
    expect(first.statusCode).toBe(201);
    expect(first.json().childName).toBe("Leo");
    const second = await call("POST", "/child/devices", { token });
    expect(second.statusCode).toBe(201);

    expect((await api("GET", `/profiles/${leo}/devices`)).json().devices).toHaveLength(2);
  });

  it("stops the old link working on reset, and keeps devices signed in", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const oldLink = await deviceLink(api, leo);
    const deviceToken = await setUpDevice(api, leo);

    const reset = await api("POST", `/profiles/${leo}/device-link/reset`);
    const newLink = reset.json().token;
    expect(newLink).not.toBe(oldLink);
    expect(await deviceLink(api, leo)).toBe(newLink);

    const refused = await call("POST", "/child/devices", { token: oldLink });
    expect(refused.statusCode).toBe(410);
    expect(refused.json().error).toBe("link_not_usable");
    expect((await call("POST", "/child/device-link/check", { token: oldLink })).statusCode).toBe(410);
    expect((await call("POST", "/child/devices", { token: newLink })).statusCode).toBe(201);
    expect((await call("GET", "/child/home", undefined, deviceToken)).statusCode).toBe(200);
  });

  it("refuses a link that was changed or belongs to no child", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const token = await deviceLink(api, leo);
    const [id, signature = ""] = token.split(".");
    const changed = `${id}.${signature.startsWith("A") ? "B" : "A"}${signature.slice(1)}`;
    for (const bad of [changed, `AAAAAAAAAAAAAAAAAAAAAA.${signature}`, "not-a-link"]) {
      expect((await call("POST", "/child/devices", { token: bad })).statusCode).toBe(410);
    }
  });

  it("replaces the device's old sign-in when it's set up again", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const mia = await addChild(api, "Mia");
    const asMia = await setUpDevice(api, mia);

    const switched = await call("POST", "/child/devices", { token: await deviceLink(api, leo) }, asMia);
    expect(switched.json().childName).toBe("Leo");
    expect((await call("GET", "/child/home", undefined, asMia)).statusCode).toBe(401);
    expect((await api("GET", `/profiles/${mia}/devices`)).json().devices).toEqual([]);
    expect((await api("GET", `/profiles/${leo}/devices`)).json().devices).toHaveLength(1);
  });

  it("names a device from what it sends, and lets the parent rename it", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const token = await deviceLink(api, leo);
    await call("POST", "/child/devices", { token, deviceName: "  Safari on iPad  " });
    await call("POST", "/child/devices", { token });
    const devices = (await api("GET", `/profiles/${leo}/devices`)).json().devices;
    expect(devices.map((d: { name: string }) => d.name).sort()).toEqual(["Safari on iPad", "Unknown device"]);

    const ipad = devices.find((d: { name: string }) => d.name === "Safari on iPad");
    const path = `/profiles/${leo}/devices/${ipad.deviceId}`;
    const renamed = await api("PATCH", path, { name: "Leo's iPad" });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json().devices.map((d: { name: string }) => d.name)).toContain("Leo's iPad");
    expect((await api("PATCH", path, { name: "   " })).statusCode).toBe(400);
    expect((await api("PATCH", path, { name: "x".repeat(61) })).statusCode).toBe(400);

    const samApi = await signedIn(sam);
    expect((await samApi("PATCH", path, { name: "Mine now" })).statusCode).toBe(404);
  });

  it("only shows links and devices for the account's own children", async () => {
    const alexApi = await signedIn(alex);
    const samApi = await signedIn(sam);
    const leo = await addChild(alexApi, "Leo");
    expect((await samApi("GET", `/profiles/${leo}/device-link`)).statusCode).toBe(404);
    expect((await samApi("POST", `/profiles/${leo}/device-link/reset`)).statusCode).toBe(404);
    expect((await samApi("GET", `/profiles/${leo}/devices`)).statusCode).toBe(404);
  });

  it("lists a child's devices and signs one out", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const deviceToken = await setUpDevice(api, leo);
    expect((await call("GET", "/child/home", undefined, deviceToken)).statusCode).toBe(200);

    const devices = (await api("GET", `/profiles/${leo}/devices`)).json().devices;
    expect(devices).toHaveLength(1);
    const signedOut = await api("DELETE", `/profiles/${leo}/devices/${devices[0].deviceId}`);
    expect(signedOut.json().devices).toEqual([]);

    const home = await call("GET", "/child/home", undefined, deviceToken);
    expect(home.statusCode).toBe(401);
    expect(home.json().error).toBe("device_signed_out");
  });

  it("lets a device sign itself out", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const deviceToken = await setUpDevice(api, leo);
    const otherDevice = await setUpDevice(api, leo);

    expect((await call("DELETE", "/child/devices/current", undefined, deviceToken)).statusCode).toBe(204);
    expect((await call("GET", "/child/home", undefined, deviceToken)).statusCode).toBe(401);
    expect((await call("GET", "/child/home", undefined, otherDevice)).statusCode).toBe(200);
    expect((await api("GET", `/profiles/${leo}/devices`)).json().devices).toHaveLength(1);
    expect((await call("DELETE", "/child/devices/current", undefined, deviceToken)).statusCode).toBe(204);
  });

  it("signs devices out when the child is removed", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const deviceToken = await setUpDevice(api, leo);
    await api("DELETE", `/profiles/${leo}`);
    expect((await call("GET", "/child/home", undefined, deviceToken)).statusCode).toBe(401);
  });
});

describe("a child's home", () => {
  it("lists only published quizzes given to that child", async () => {
    const api = await signedIn(alex);
    const leo = await addChild(api, "Leo");
    const mia = await addChild(api, "Mia");
    const deviceToken = await setUpDevice(api, leo);

    const given = (await api("POST", "/quizzes/import", sample("photosynthesis"))).json().quiz;
    await api("POST", `/quizzes/${given.quizId}/publish`);
    await api("PUT", `/quizzes/${given.quizId}/assignments`, { profileIds: [leo] });
    const forMia = (await api("POST", "/quizzes/import", sample("shapes-and-fractions"))).json().quiz;
    await api("POST", `/quizzes/${forMia.quizId}/publish`);
    await api("PUT", `/quizzes/${forMia.quizId}/assignments`, { profileIds: [mia] });
    await api("POST", "/quizzes/import", sample("water-cycle"));

    const home = (await call("GET", "/child/home", undefined, deviceToken)).json();
    expect(home.childName).toBe("Leo");
    expect(home.quizzes.map((q: { quizId: string }) => q.quizId)).toEqual([given.quizId]);
    expect(home.quizzes[0]).toMatchObject({ title: given.title, questionCount: given.questions.length });
  });

  it("refuses a request without a device sign-in", async () => {
    expect((await call("GET", "/child/home")).statusCode).toBe(401);
    expect((await call("GET", "/child/home", undefined, "not-a-real-token")).statusCode).toBe(401);
  });
});

it("doesn't treat a parent's sign-in as a child's device", async () => {
  const token = (await issuer.issueToken(alex)).accessToken;
  expect((await call("GET", "/child/home", undefined, token)).statusCode).toBe(401);
});
