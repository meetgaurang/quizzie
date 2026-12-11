import { createFileRoute, useRouter } from "@tanstack/react-router";
import { AppSettingsForm } from "@/components/app-settings-form";
import { AppHeader, CrumbPage, PageBody, PageTitle } from "@/components/page-header";
import { SettingsForm } from "@/components/settings-form";
import { useAccount } from "@/lib/use-account";

export const Route = createFileRoute("/_app/settings")({
  component: SettingsPage,
});

function SettingsPage() {
  const account = useAccount();
  const router = useRouter();

  return (
    <>
      <AppHeader>
        <CrumbPage>Settings</CrumbPage>
      </AppHeader>
      <PageBody>
        <PageTitle
          title="Settings"
          description="Defaults for all your quizzes. You can change them for a single quiz on its Details tab."
        />
        <SettingsForm settings={account.settings} onSaved={() => router.invalidate()} />
        {account.isAppOwner && <AppSettingsForm />}
      </PageBody>
    </>
  );
}
