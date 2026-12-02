import type { Account } from "@quizzie/contract";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getMe, UnauthorizedError } from "@/lib/api";
import { getAccessToken, signOut } from "@/lib/auth";

export const Route = createFileRoute("/")({
  beforeLoad: async () => {
    if (!(await getAccessToken())) throw redirect({ to: "/sign-in" });
  },
  loader: async () => {
    try {
      return await getMe();
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        await signOut({ everywhere: false });
        throw redirect({ to: "/sign-in" });
      }
      throw error;
    }
  },
  component: AccountPage,
});

const RESULT_VISIBILITY_LABELS: Record<Account["settings"]["resultVisibility"], string> = {
  score_only: "Score only",
  score_and_results: "Score and results",
  score_results_and_answers: "Score, results and answers",
};

const EVALUATION_LABELS: Record<Account["settings"]["descriptiveEvaluationDefault"], string> = {
  ai_auto: "AI grades automatically",
  ai_suggest: "AI suggests, you confirm",
  manual: "You grade by hand",
};

function AccountPage() {
  const { account } = Route.useLoaderData();
  const router = useRouter();

  async function handleSignOut() {
    await signOut();
    await router.navigate({ to: "/sign-in" });
  }

  const name = [account.firstName, account.lastName].filter(Boolean).join(" ");
  const details: [string, string | null][] = [
    ["Email", account.email],
    ["Name", name || null],
    ["City", account.city],
    ["Country", account.country],
    ["Time zone", account.timeZone],
  ];

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-10">
      <header className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-muted-foreground">Quizzie</p>
          <h1 className="font-heading text-2xl font-semibold">
            {account.firstName ? `Hi, ${account.firstName}` : "Welcome to Quizzie"}
          </h1>
        </div>
        <Button variant="outline" onClick={() => void handleSignOut()}>
          Sign out
        </Button>
      </header>

      {account.needsDetails && (
        <Card>
          <CardHeader>
            <CardTitle>Your account was just created</CardTitle>
            <CardDescription>
              You signed in for the first time. Adding your name, country and time zone comes in a later step.
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Account
            {account.isAppOwner && <Badge>App owner</Badge>}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-2 text-sm">
            {details.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted-foreground">{label}</dt>
                <dd>{value ?? <span className="text-muted-foreground">Not set</span>}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Children</CardTitle>
          <CardDescription>Profiles in this account. Children take the quizzes you give them.</CardDescription>
        </CardHeader>
        <CardContent>
          {account.profiles.length === 0 ? (
            <p className="text-sm text-muted-foreground">No child profiles yet.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {account.profiles.map((profile) => (
                <li key={profile.profileId} className="flex items-center justify-between rounded-lg border px-3 py-2">
                  <span className="font-medium">{profile.name}</span>
                  {profile.yearLevel && <Badge variant="secondary">{profile.yearLevel}</Badge>}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Settings</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-[12rem_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">What children see</dt>
            <dd>{RESULT_VISIBILITY_LABELS[account.settings.resultVisibility]}</dd>
            <dt className="text-muted-foreground">Written answers</dt>
            <dd>{EVALUATION_LABELS[account.settings.descriptiveEvaluationDefault]}</dd>
            <dt className="text-muted-foreground">Photo answers</dt>
            <dd>{account.settings.allowAnswerUpload ? "Allowed" : "Not allowed"}</dd>
          </dl>
        </CardContent>
      </Card>
    </main>
  );
}
