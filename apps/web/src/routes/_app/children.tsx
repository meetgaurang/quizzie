import { MAX_CHILD_PROFILES } from "@quizzie/contract";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { PlusIcon, UsersIcon } from "lucide-react";
import { ChildDevicesDialog } from "@/components/child-devices-dialog";
import { ChildProfileDialog } from "@/components/child-profile-dialog";
import { AppHeader, CrumbPage, PageBody, PageTitle } from "@/components/page-header";
import { RemoveChildDialog } from "@/components/remove-child-dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ageLabel } from "@/lib/labels";
import { useAccount } from "@/lib/use-account";

export const Route = createFileRoute("/_app/children")({
  component: ChildrenPage,
});

function ChildrenPage() {
  const account = useAccount();
  const router = useRouter();
  const reload = () => router.invalidate();
  const canAdd = account.profiles.length < MAX_CHILD_PROFILES;

  return (
    <>
      <AppHeader>
        <CrumbPage>Children</CrumbPage>
      </AppHeader>
      <PageBody>
        <PageTitle
          title="Children"
          description="Children take the quizzes you give them on their own device. Use Devices to set one up; they don't need a password."
          actions={
            canAdd && (
              <ChildProfileDialog trigger={<Button />} onSaved={reload}>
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
              <p className="max-w-sm text-sm text-muted-foreground">Add a child to start giving them quizzes.</p>
            </CardContent>
          </Card>
        ) : (
          <Card className="py-0">
            <ul className="divide-y">
              {account.profiles.map((profile) => (
                <li key={profile.profileId} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <Avatar>
                    <AvatarFallback>{profile.name.trim()[0]?.toUpperCase() ?? "?"}</AvatarFallback>
                  </Avatar>
                  <span className="flex min-w-40 flex-1 items-center gap-2">
                    <span className="truncate font-medium">{profile.name}</span>
                    <Badge variant="secondary">{ageLabel(profile.birthYear)}</Badge>
                  </span>
                  <span className="flex gap-1">
                    <ChildDevicesDialog profile={profile} />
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
          </Card>
        )}
        {!canAdd && (
          <p className="text-sm text-muted-foreground">An account can have up to {MAX_CHILD_PROFILES} children.</p>
        )}
      </PageBody>
    </>
  );
}
