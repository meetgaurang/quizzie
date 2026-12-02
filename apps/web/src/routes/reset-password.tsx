import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getSupabase } from "@/lib/auth";

export const Route = createFileRoute("/reset-password")({
  loader: async () => {
    const { data } = await (await getSupabase()).auth.getSession();
    return { linkWorked: data.session !== null };
  },
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const { linkWorked } = Route.useLoaderData();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    setPending(true);
    setError(null);
    try {
      const { error } = await (await getSupabase()).auth.updateUser({ password });
      if (error) return setError(error.message);
      await router.navigate({ to: "/" });
    } catch {
      setError("Something went wrong. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col gap-6 px-4 py-10">
      <Card>
        <CardHeader>
          <CardTitle className="font-heading text-xl">Set a new password</CardTitle>
          <CardDescription>
            {linkWorked
              ? "Choose the password you'll use to sign in from now on."
              : "This link has expired or was already used. Ask for a new one from the sign-in page."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {linkWorked ? (
            <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="password">New password</Label>
                <Input id="password" name="password" type="password" autoComplete="new-password" required />
              </div>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : "Save password"}
              </Button>
            </form>
          ) : (
            <Link to="/sign-in" className={buttonVariants()}>
              Back to sign in
            </Link>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
