import type { ChildProfile, ProfileQuiz } from "@quizzie/contract";
import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { ChildAvatar } from "@/components/child-avatar";
import { ChildDetailsForm } from "@/components/child-details-form";
import { ChildDevices } from "@/components/child-devices";
import { DeleteChildDialog } from "@/components/delete-child-dialog";
import { AppHeader, CrumbLink, CrumbPage, PageBody } from "@/components/page-header";
import { ResultsLink, StatusLine } from "@/components/quiz/quiz-children";
import { TabCount } from "@/components/tab-count";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiError, getProfileQuizzes } from "@/lib/api";
import { childQuizStatus, finishedOf } from "@/lib/child-quiz-status";
import { ageLabel } from "@/lib/labels";
import { useAccount } from "@/lib/use-account";

const TABS = ["quizzes", "devices", "details"] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute("/_app/children/$profileId")({
  validateSearch: z.object({ tab: z.enum(TABS).optional() }),
  loader: async ({ params }) => {
    try {
      return { quizzes: await getProfileQuizzes(params.profileId) };
    } catch (error) {
      if (error instanceof ApiError && error.code === "not_found") throw notFound();
      throw error;
    }
  },
  component: ChildPage,
});

function ChildPage() {
  const { profileId } = Route.useParams();
  const { tab = "quizzes" } = Route.useSearch();
  const { quizzes } = Route.useLoaderData();
  const account = useAccount();
  const router = useRouter();
  const navigate = Route.useNavigate();
  const profile = account.profiles.find((candidate) => candidate.profileId === profileId);
  if (!profile) return null;

  const chooseTab = (next: Tab) =>
    void navigate({ search: { tab: next === "quizzes" ? undefined : next }, replace: true });

  return (
    <>
      <AppHeader>
        <CrumbLink render={<Link to="/children" />}>Children</CrumbLink>
        <CrumbPage>{profile.name}</CrumbPage>
      </AppHeader>
      <PageBody>
        <div className="flex items-center gap-3">
          <ChildAvatar name={profile.name} color={profile.avatarColor} />
          <h1 className="truncate font-heading text-2xl font-semibold">{profile.name}</h1>
          <Badge variant="secondary">{ageLabel(profile.birthYear)}</Badge>
        </div>
        <Tabs value={tab} onValueChange={(value) => chooseTab(value as Tab)} className="gap-4">
          <TabsList
            variant="line"
            className="w-full justify-start overflow-x-auto [scrollbar-width:none] group-data-horizontal/tabs:h-11 sm:w-fit"
          >
            <TabsTrigger value="quizzes" className="gap-1 px-1 text-base sm:gap-1.5 sm:px-4">
              Quizzes <TabCount count={quizzes.length} />
            </TabsTrigger>
            <TabsTrigger value="devices" className="gap-1 px-1 text-base sm:gap-1.5 sm:px-4">
              Devices
            </TabsTrigger>
            <TabsTrigger value="details" className="gap-1 px-1 text-base sm:gap-1.5 sm:px-4">
              Details
            </TabsTrigger>
          </TabsList>
          <TabsContent value="quizzes">
            <ChildQuizzes profile={profile} quizzes={quizzes} />
          </TabsContent>
          <TabsContent value="devices">
            <ChildDevices profile={profile} />
          </TabsContent>
          <TabsContent value="details" className="flex flex-col gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg font-semibold">Details</CardTitle>
                <CardDescription>A first name or nickname is enough to tell your children apart.</CardDescription>
              </CardHeader>
              <CardContent>
                <ChildDetailsForm profile={profile} onSaved={() => router.invalidate()} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-lg font-semibold">Delete {profile.name}</CardTitle>
                <CardDescription>
                  Deletes {profile.name}'s profile, devices and every quiz result. You'll see exactly what first.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <DeleteChildDialog
                  profile={profile}
                  trigger={<Button variant="destructive" />}
                  onDeleted={async () => {
                    await router.navigate({ to: "/children" });
                    await router.invalidate();
                  }}
                >
                  Delete {profile.name}
                </DeleteChildDialog>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageBody>
    </>
  );
}

const STATUS_ORDER = { taking: 0, to_do: 1, reassigned: 2, finished: 3, not_assigned: 4 };

function ChildQuizzes({ profile, quizzes }: { profile: ChildProfile; quizzes: ProfileQuiz[] }) {
  if (quizzes.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col gap-1 py-6">
          <p className="font-medium">No quizzes yet</p>
          <p className="text-sm text-muted-foreground">
            Assign a quiz to {profile.name} from its Children tab on the{" "}
            <Link to="/quizzes" className="underline underline-offset-4">
              Quizzes page
            </Link>
            .
          </p>
        </CardContent>
      </Card>
    );
  }
  const now = Date.now();
  const rows = quizzes
    .map((quiz) => ({ quiz, status: childQuizStatus(quiz) }))
    .sort(
      (a, b) =>
        STATUS_ORDER[a.status.kind] - STATUS_ORDER[b.status.kind] ||
        (b.quiz.finished?.lastSubmittedAt ?? "").localeCompare(a.quiz.finished?.lastSubmittedAt ?? "") ||
        a.quiz.title.localeCompare(b.quiz.title),
    );
  return (
    <Card className="py-0">
      <ul className="divide-y">
        {rows.map(({ quiz, status }) => {
          const finished = finishedOf(status);
          return (
            <li key={quiz.quizId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1 basis-56">
                <Link
                  to="/quizzes/$quizId"
                  params={{ quizId: quiz.quizId }}
                  className="block truncate text-sm font-medium underline underline-offset-4"
                >
                  {quiz.title}
                </Link>
                <StatusLine status={status} now={now} />
              </div>
              {finished && (
                <div className="ml-auto shrink-0">
                  <ResultsLink
                    quizId={quiz.quizId}
                    profileId={profile.profileId}
                    toMark={finished.toMark}
                    label={`for ${quiz.title}`}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
