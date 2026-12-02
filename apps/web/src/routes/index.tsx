import { MAX_CHILD_PROFILES } from "@quizzie/contract";
import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { ChildProfileDialog } from "@/components/child-profile-dialog";
import { RemoveChildDialog } from "@/components/remove-child-dialog";
import { SettingsForm } from "@/components/settings-form";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { loadAccount, requireSignedIn } from "@/lib/account";
import { signOut } from "@/lib/auth";
import { ageLabel } from "@/lib/labels";
import { countryName, timeZoneLabel } from "@/lib/regions";

export const Route = createFileRoute("/")({
  beforeLoad: requireSignedIn,
  loader: async () => {
    const account = await loadAccount();
    if (account.needsDetails) throw redirect({ to: "/details" });
    return account;
  },
  component: AccountPage,
});

function AccountPage() {
  const account = Route.useLoaderData();
  const router = useRouter();
  const reload = () => router.invalidate();

  async function handleSignOut() {
    await signOut();
    await router.navigate({ to: "/sign-in" });
  }

  const name = [account.firstName, account.lastName].filter(Boolean).join(" ");
  const details: [string, string | null][] = [
    ["Email", account.email],
    ["Name", name || null],
    ["City", account.city],
    ["Country", account.country && countryName(account.country)],
    ["Time zone", account.timeZone && timeZoneLabel(account.timeZone)],
  ];

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-10">
      <header className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-muted-foreground">Quizzie</p>
          <h1 className="font-heading text-2xl font-semibold">Hi, {account.firstName}</h1>
        </div>
        <Button variant="outline" onClick={() => void handleSignOut()}>
          Sign out
        </Button>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Account
            {account.isAppOwner && <Badge>App owner</Badge>}
          </CardTitle>
          <CardAction>
            <Link to="/details" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Edit
            </Link>
          </CardAction>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-[6rem_1fr] gap-x-4 gap-y-2 text-sm sm:grid-cols-[8rem_1fr]">
            {details.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="min-w-0 break-words">
                  {value ?? <span className="text-muted-foreground">Not set</span>}
                </dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Children</CardTitle>
          <CardDescription>Children take the quizzes you give them. They don't need their own sign-in.</CardDescription>
          <CardAction>
            {account.profiles.length < MAX_CHILD_PROFILES && (
              <ChildProfileDialog trigger={<Button size="sm" />} onSaved={reload}>
                Add child
              </ChildProfileDialog>
            )}
          </CardAction>
        </CardHeader>
        <CardContent>
          {account.profiles.length === 0 ? (
            <p className="text-sm text-muted-foreground">No children yet. Add one to start giving them quizzes.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {account.profiles.map((profile) => (
                <li
                  key={profile.profileId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2"
                >
                  <span className="flex items-center gap-2">
                    <span className="font-medium">{profile.name}</span>
                    <Badge variant="secondary">{ageLabel(profile.birthYear)}</Badge>
                  </span>
                  <span className="flex gap-1">
                    <ChildProfileDialog
                      profile={profile}
                      trigger={<Button variant="ghost" size="sm" />}
                      onSaved={reload}
                    >
                      Edit
                    </ChildProfileDialog>
                    <RemoveChildDialog profile={profile} onRemoved={reload} />
                  </span>
                </li>
              ))}
            </ul>
          )}
          {account.profiles.length >= MAX_CHILD_PROFILES && (
            <p className="mt-3 text-sm text-muted-foreground">
              An account can have up to {MAX_CHILD_PROFILES} children.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Settings</CardTitle>
          <CardDescription>Defaults for your quizzes.</CardDescription>
        </CardHeader>
        <CardContent>
          <SettingsForm settings={account.settings} onSaved={reload} />
        </CardContent>
      </Card>
    </main>
  );
}
