import { readFile, writeFile } from "node:fs/promises";
import { exportJWK, generateKeyPair, importJWK, type JSONWebKeySet, type JWK, SignJWT } from "jose";
import type { DevIdentity } from "./dev-identities.ts";

const ALGORITHM = "ES256";
const KEY_ID = "quizzie-dev-key";
const TOKEN_LIFETIME_SECONDS = 60 * 60;

type SigningKey = { privateJwk: JWK; publicJwk: JWK };

export type DevIssuer = {
  jwks: () => JSONWebKeySet;
  issueToken: (identity: DevIdentity) => Promise<{ accessToken: string; expiresIn: number }>;
};

export async function generateSigningKey(): Promise<SigningKey> {
  const { privateKey, publicKey } = await generateKeyPair(ALGORITHM, { extractable: true });
  const privateJwk = { ...(await exportJWK(privateKey)), kid: KEY_ID, alg: ALGORITHM };
  const publicJwk = { ...(await exportJWK(publicKey)), kid: KEY_ID, alg: ALGORITHM, use: "sig" };
  return { privateJwk, publicJwk };
}

export async function loadOrCreateSigningKey(path: string): Promise<SigningKey> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as SigningKey;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const key = await generateSigningKey();
    await writeFile(path, JSON.stringify(key, null, 2), { mode: 0o600 });
    return key;
  }
}

export async function createDevIssuer(
  key: SigningKey,
  options: { issuer: string; audience: string },
): Promise<DevIssuer> {
  const privateKey = await importJWK(key.privateJwk, ALGORITHM);
  return {
    jwks: () => ({ keys: [key.publicJwk] }),
    issueToken: async (identity) => {
      const accessToken = await new SignJWT({ email: identity.email, role: "authenticated" })
        .setProtectedHeader({ alg: ALGORITHM, kid: KEY_ID, typ: "JWT" })
        .setIssuer(options.issuer)
        .setAudience(options.audience)
        .setSubject(identity.userId)
        .setIssuedAt()
        .setExpirationTime(`${TOKEN_LIFETIME_SECONDS}s`)
        .sign(privateKey);
      return { accessToken, expiresIn: TOKEN_LIFETIME_SECONDS };
    },
  };
}
