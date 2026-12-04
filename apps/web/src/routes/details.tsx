import { createFileRoute, useRouter } from "@tanstack/react-router";
import { DetailsForm } from "@/components/details-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { loadAccount, requireSignedIn } from "@/lib/account";

export const Route = createFileRoute("/details")({
  beforeLoad: requireSignedIn,
  loader: loadAccount,
  component: DetailsPage,
});

function DetailsPage() {
  const account = Route.useLoaderData();
  const router = useRouter();
  const isNew = account.needsDetails;

  async function goToAccount() {
    await router.invalidate();
    await router.navigate({ to: isNew ? "/" : "/account" });
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col gap-6 px-4 py-10">
      <Card>
        <CardHeader>
          <CardTitle className="font-heading text-xl">{isNew ? "Welcome to Quizzie" : "Your details"}</CardTitle>
          <CardDescription>
            {isNew
              ? "Tell us a little about you before you start. You can change this later."
              : "Change your name, city, country or time zone."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DetailsForm
            account={account}
            onSaved={goToAccount}
            onCancel={isNew ? undefined : () => void router.navigate({ to: "/account" })}
          />
        </CardContent>
      </Card>
    </main>
  );
}
