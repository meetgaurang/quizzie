import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { EmailSignIn } from "@/components/email-sign-in";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { devSignIn, listTestParents, type TestParent } from "@/lib/api";
import { getAccessToken, getAuthConfig } from "@/lib/auth";
import { saveAccessToken } from "@/lib/session";

export const Route = createFileRoute("/sign-in")({
  beforeLoad: async () => {
    if ((await getAuthConfig()).mode === "supabase" && (await getAccessToken())) throw redirect({ to: "/" });
  },
  loader: async () => {
    const config = await getAuthConfig();
    return config.mode === "development" ? { parents: await listTestParents() } : { parents: null };
  },
  component: SignInPage,
});

function SignInPage() {
  const { parents } = Route.useLoaderData();
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col gap-6 px-4 py-10">
      {parents ? <DevSignIn parents={parents} /> : <EmailSignIn />}
    </main>
  );
}

function DevSignIn({ parents }: { parents: TestParent[] }) {
  const router = useRouter();
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function signIn(userId: string) {
    setPendingUserId(userId);
    setError(null);
    try {
      saveAccessToken(await devSignIn(userId));
      await router.navigate({ to: "/" });
    } catch {
      setError("Signing in didn't work. Is the API running?");
    } finally {
      setPendingUserId(null);
    }
  }

  return (
    <>
      <div className="flex flex-col gap-2">
        <Badge variant="outline">Development sign-in</Badge>
        <h1 className="font-heading text-2xl font-semibold">Sign in to Quizzie</h1>
        <p className="text-sm text-muted-foreground">
          Pick a test parent. This page exists only in local development; set AUTH_MODE=supabase in the API to sign in
          with Supabase.
        </p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <ul className="flex flex-col gap-3">
        {parents.map((parent) => (
          <li key={parent.userId}>
            <Card>
              <CardHeader>
                <CardTitle>{parent.displayName}</CardTitle>
                <CardDescription>
                  {parent.description}
                  <br />
                  {parent.email}
                </CardDescription>
                <CardAction>
                  <Button onClick={() => void signIn(parent.userId)} disabled={pendingUserId !== null}>
                    {pendingUserId === parent.userId ? "Signing in…" : "Sign in"}
                  </Button>
                </CardAction>
              </CardHeader>
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}
