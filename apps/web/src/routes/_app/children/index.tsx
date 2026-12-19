import { MAX_CHILD_PROFILES, type MeResponse } from "@quizzie/contract";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { ChevronRightIcon, PlusIcon, UsersIcon } from "lucide-react";
import { ChildAvatar } from "@/components/child-avatar";
import { ChildProfileDialog } from "@/components/child-profile-dialog";
import { AppHeader, CrumbPage, PageBody, PageTitle } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ageLabel } from "@/lib/labels";
import { useAccount } from "@/lib/use-account";

export const Route = createFileRoute("/_app/children/")({
  component: ChildrenPage,
});

function ChildrenPage() {
  const account = useAccount();
  const router = useRouter();
  const canAdd = account.profiles.length < MAX_CHILD_PROFILES;

  async function openAdded(me: MeResponse) {
    const known = new Set(account.profiles.map((profile) => profile.profileId));
    const added = me.account.profiles.find((profile) => !known.has(profile.profileId));
    await router.invalidate();
    if (added) {
      await router.navigate({
        to: "/children/$profileId",
        params: { profileId: added.profileId },
        search: { tab: "devices" },
      });
    }
  }

  return (
    <>
      <AppHeader>
        <CrumbPage>Children</CrumbPage>
      </AppHeader>
      <PageBody>
        <PageTitle
          title="Children"
          description="Children take the quizzes you assign them on their own device, which you set up from their page. They don't need a password."
          actions={
            canAdd && (
              <ChildProfileDialog trigger={<Button />} onAdded={openAdded}>
                <PlusIcon />
                Add child
              </ChildProfileDialog>
            )
          }
        />
        {account.profiles.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-muted">
                <UsersIcon className="size-6 text-muted-foreground" />
              </span>
              <p className="font-medium">No children yet</p>
              <p className="max-w-sm text-sm text-muted-foreground">Add a child to start assigning them quizzes.</p>
            </CardContent>
          </Card>
        ) : (
          <Card className="py-0">
            <ul className="divide-y">
              {account.profiles.map((profile) => (
                <li key={profile.profileId}>
                  <Link
                    to="/children/$profileId"
                    params={{ profileId: profile.profileId }}
                    className="flex items-center gap-3 px-4 py-3 outline-none hover:bg-muted/50 focus-visible:bg-muted/50"
                  >
                    <ChildAvatar name={profile.name} color={profile.avatarColor} />
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="truncate font-medium underline underline-offset-4">{profile.name}</span>
                      <Badge variant="secondary">{ageLabel(profile.birthYear)}</Badge>
                    </span>
                    <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {!canAdd && (
          <p className="text-sm text-muted-foreground">An account can have up to {MAX_CHILD_PROFILES} children.</p>
        )}
      </PageBody>
    </>
  );
}
