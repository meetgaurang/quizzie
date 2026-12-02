import { z } from "zod";

export const authConfigSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("development") }),
  z.object({ mode: z.literal("supabase"), supabaseUrl: z.url(), publishableKey: z.string().min(1) }),
]);
export type AuthConfig = z.infer<typeof authConfigSchema>;
