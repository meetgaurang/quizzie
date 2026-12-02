import { type AuthConfig, authConfigSchema } from "@quizzie/contract";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { clearAccessToken, readAccessToken } from "./session";

let authConfig: AuthConfig | null = null;
let supabase: SupabaseClient | null = null;

export async function getAuthConfig(): Promise<AuthConfig> {
  if (authConfig) return authConfig;
  const response = await fetch("/api/auth/config");
  if (!response.ok) throw new Error(`Loading the sign-in settings failed with ${response.status}`);
  authConfig = authConfigSchema.parse(await response.json());
  return authConfig;
}

export async function getSupabase(): Promise<SupabaseClient> {
  const config = await getAuthConfig();
  if (config.mode !== "supabase") throw new Error("Supabase sign-in is not turned on");
  supabase ??= createClient(config.supabaseUrl, config.publishableKey);
  return supabase;
}

export async function getAccessToken(): Promise<string | null> {
  const config = await getAuthConfig();
  if (config.mode === "development") return readAccessToken();
  const { data } = await (await getSupabase()).auth.getSession();
  return data.session?.access_token ?? null;
}

export async function signOut({ everywhere = true } = {}): Promise<void> {
  const config = await getAuthConfig();
  if (config.mode === "development") return clearAccessToken();
  await (await getSupabase()).auth.signOut({ scope: everywhere ? "global" : "local" });
}
