import type { AuthError } from "@supabase/supabase-js";
import { useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getSupabase } from "@/lib/auth";

type View = "sign-in" | "sign-up" | "forgot-password";

const VIEWS: Record<View, { title: string; description: string; submit: string; pending: string }> = {
  "sign-in": {
    title: "Sign in to Quizzie",
    description: "Use the email and password you signed up with.",
    submit: "Sign in",
    pending: "Signing in…",
  },
  "sign-up": {
    title: "Create your account",
    description: "We'll email you a link to confirm your address.",
    submit: "Create account",
    pending: "Creating account…",
  },
  "forgot-password": {
    title: "Reset your password",
    description: "We'll email you a link to set a new password.",
    submit: "Send link",
    pending: "Sending…",
  },
};

const ERROR_MESSAGES: Record<string, string> = {
  invalid_credentials: "That email and password don't match an account.",
  email_not_confirmed: "Confirm your email first: open the link we sent you.",
  over_email_send_rate_limit: "Too many emails were sent. Wait a few minutes and try again.",
};

function errorMessage(error: AuthError): string {
  return (error.code && ERROR_MESSAGES[error.code]) || error.message;
}

export function EmailSignIn() {
  const router = useRouter();
  const [view, setView] = useState<View>("sign-in");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const text = VIEWS[view];

  function show(next: View) {
    setView(next);
    setError(null);
    setNotice(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "");
    const password = String(form.get("password") ?? "");
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      const { auth } = await getSupabase();
      const origin = window.location.origin;
      if (view === "sign-in") {
        const { error } = await auth.signInWithPassword({ email, password });
        if (error) return setError(errorMessage(error));
        await router.navigate({ to: "/" });
      } else if (view === "sign-up") {
        const { error } = await auth.signUp({ email, password, options: { emailRedirectTo: `${origin}/` } });
        if (error) return setError(errorMessage(error));
        setNotice(
          `Check ${email} for a link to confirm your account. If you already have an account, sign in instead.`,
        );
      } else {
        const { error } = await auth.resetPasswordForEmail(email, { redirectTo: `${origin}/reset-password` });
        if (error) return setError(errorMessage(error));
        setNotice(`If there's an account for ${email}, we've sent it a link to set a new password.`);
      }
    } catch {
      setError("Something went wrong. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading text-xl">{text.title}</CardTitle>
        <CardDescription>{text.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </div>
          {view !== "forgot-password" && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete={view === "sign-up" ? "new-password" : "current-password"}
                required
              />
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="text-sm">
              {notice}
            </p>
          )}
          <Button type="submit" disabled={pending}>
            {pending ? text.pending : text.submit}
          </Button>
        </form>
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          {view === "sign-in" ? (
            <>
              <Button variant="link" className="px-0" onClick={() => show("sign-up")}>
                Create an account
              </Button>
              <Button variant="link" className="px-0" onClick={() => show("forgot-password")}>
                Forgot your password?
              </Button>
            </>
          ) : (
            <Button variant="link" className="px-0" onClick={() => show("sign-in")}>
              Back to sign in
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
