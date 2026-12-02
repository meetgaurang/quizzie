import { createRemoteJWKSet, errors, type JWTVerifyGetKey, jwtVerify } from "jose";

export type Identity = { authUserId: string; email: string | null };

export type TokenVerifier = (token: string) => Promise<Identity | null>;

export function remoteKeySet(jwksUrl: string): JWTVerifyGetKey {
  return createRemoteJWKSet(new URL(jwksUrl));
}

export function createTokenVerifier(
  keySet: JWTVerifyGetKey,
  options: { issuer: string; audience: string },
): TokenVerifier {
  return async (token) => {
    try {
      const { payload } = await jwtVerify(token, keySet, { issuer: options.issuer, audience: options.audience });
      if (typeof payload.sub !== "string" || payload.sub === "") return null;
      return { authUserId: payload.sub, email: typeof payload.email === "string" ? payload.email : null };
    } catch (error) {
      if (error instanceof errors.JOSEError) return null;
      throw error;
    }
  };
}
