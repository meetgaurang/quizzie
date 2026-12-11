import { createFileRoute, Link, Navigate, useRouter } from "@tanstack/react-router";
import { type ChangeEvent, type FormEvent, useState } from "react";
import { AppHeader, CrumbLink, CrumbPage, PageBody, PageTitle } from "@/components/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, errorText, importQuiz } from "@/lib/api";
import { useAccount } from "@/lib/use-account";

export const Route = createFileRoute("/_app/quizzes/import")({
  component: ImportPage,
});

const SAMPLES = import.meta.env.DEV
  ? import.meta.glob<{ default: unknown }>("../../../../../../packages/contract/samples/*.json")
  : {};

function sampleName(path: string): string {
  return (path.split("/").pop() ?? path).replace(/\.json$/, "").replaceAll("-", " ");
}

function ImportPage() {
  return useAccount().isAppOwner ? <ImportForm /> : <Navigate to="/quizzes/new" replace />;
}

function ImportForm() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; problems: string[] } | null>(null);

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) setText(await file.text());
  }

  async function loadSample(path: string) {
    const load = SAMPLES[path];
    if (load) setText(JSON.stringify((await load()).default, null, 2));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      setError({ message: "That isn't valid JSON. Check that you copied the whole file.", problems: [] });
      return;
    }
    setPending(true);
    setError(null);
    try {
      const quiz = await importQuiz(json);
      await router.invalidate();
      await router.navigate({ to: "/quizzes/$quizId", params: { quizId: quiz.quizId } });
    } catch (caught) {
      setError({ message: errorText(caught), problems: caught instanceof ApiError ? caught.problems : [] });
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <AppHeader>
        <CrumbLink render={<Link to="/quizzes" />}>Quizzes</CrumbLink>
        <CrumbPage>Import</CrumbPage>
      </AppHeader>
      <PageBody>
        <PageTitle
          title="Import a quiz"
          description="For the app owner: paste or choose a quiz extraction file, such as a sample or a reply saved by pnpm ai:compare. It's saved as a draft to check before publishing."
        />
        <Card>
          <CardContent>
            <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="quiz-file">File</Label>
                <input
                  id="quiz-file"
                  type="file"
                  accept="application/json,.json"
                  onChange={(event) => void readFile(event)}
                  className="text-sm file:mr-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5 file:text-sm file:font-medium"
                />
              </div>
              {Object.keys(SAMPLES).length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-muted-foreground">Or load a sample:</span>
                  {Object.keys(SAMPLES).map((path) => (
                    <Button key={path} type="button" variant="outline" size="sm" onClick={() => void loadSample(path)}>
                      {sampleName(path)}
                    </Button>
                  ))}
                </div>
              )}
              <div className="flex flex-col gap-2">
                <Label htmlFor="quiz-json">Quiz JSON</Label>
                <Textarea
                  id="quiz-json"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  rows={14}
                  spellCheck={false}
                  className="font-mono text-xs"
                  placeholder='{ "contractVersion": "1", "status": "ok", … }'
                  required
                />
              </div>
              {error && (
                <Alert variant="destructive">
                  <AlertTitle>{error.message}</AlertTitle>
                  {error.problems.length > 0 && (
                    <AlertDescription>
                      <ul className="list-disc pl-4">
                        {error.problems.map((problem) => (
                          <li key={problem}>{problem}</li>
                        ))}
                      </ul>
                    </AlertDescription>
                  )}
                </Alert>
              )}
              <div className="flex gap-2">
                <Button type="submit" disabled={pending || text.trim() === ""}>
                  {pending ? "Importing…" : "Import"}
                </Button>
                <Button variant="outline" nativeButton={false} render={<Link to="/quizzes" />}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </PageBody>
    </>
  );
}
