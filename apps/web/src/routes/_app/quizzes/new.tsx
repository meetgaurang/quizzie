import { type ExtractionJob, UPLOAD_LIMITS, uploadKind } from "@quizzie/contract";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { FileIcon, ImageIcon, LoaderCircleIcon, UploadIcon, XIcon } from "lucide-react";
import { type DragEvent, type FormEvent, useEffect, useRef, useState } from "react";
import { AppHeader, CrumbLink, CrumbPage, PageBody, PageTitle } from "@/components/page-header";
import { SearchableSelect } from "@/components/searchable-select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { MODEL_PRICE_NOTE, modelOptions } from "@/lib/ai-models";
import { ApiError, errorText, getExtractionJob, getQuizMaking, listAiModels, startExtraction } from "@/lib/api";
import { useAccount } from "@/lib/use-account";

export const Route = createFileRoute("/_app/quizzes/new")({
  validateSearch: (search: Record<string, unknown>): { job?: string } =>
    typeof search.job === "string" ? { job: search.job } : {},
  loader: async () => {
    const making = await getQuizMaking();
    const models = making.available && making.canChooseModel ? await listAiModels() : null;
    return { making, models };
  },
  component: NewQuizPage,
});

const POLL_MS = 2000;
const ACCEPT = Object.keys({ "application/pdf": 1, "image/png": 1, "image/jpeg": 1, "image/webp": 1, "image/gif": 1 })
  .concat([".pdf", ".png", ".jpg", ".jpeg", ".webp", ".gif"])
  .join(",");

type Failure = { message: string; problems: string[] };

function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileProblems(files: File[]): string[] {
  const problems: string[] = [];
  if (files.length > UPLOAD_LIMITS.files) problems.push(`Choose at most ${UPLOAD_LIMITS.files} files.`);
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (total > UPLOAD_LIMITS.totalBytes)
    problems.push(`The files add up to more than ${fileSize(UPLOAD_LIMITS.totalBytes)}.`);
  for (const file of files) {
    const kind = uploadKind(file.type);
    if (!kind) problems.push(`${file.name} isn't a PDF, PNG, JPEG, WebP or GIF file.`);
    else if (file.size > (kind === "pdf" ? UPLOAD_LIMITS.pdfBytes : UPLOAD_LIMITS.imageBytes)) {
      problems.push(`${file.name} is too large.`);
    }
  }
  return problems;
}

function elapsedText(since: string, now: number): string {
  const seconds = Math.max(0, Math.floor((now - Date.parse(since)) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function useJob(jobId: string | undefined) {
  const [job, setJob] = useState<ExtractionJob | null>(null);
  const [lost, setLost] = useState<string | null>(null);

  useEffect(() => {
    setJob(null);
    setLost(null);
    if (!jobId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      try {
        const latest = await getExtractionJob(jobId);
        if (!active) return;
        setJob(latest);
        if (latest.status === "queued" || latest.status === "running") timer = setTimeout(check, POLL_MS);
      } catch (caught) {
        if (!active) return;
        if (caught instanceof ApiError && caught.code === "not_found") setLost(caught.message);
        else timer = setTimeout(check, POLL_MS * 2);
      }
    };
    void check();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [jobId]);

  return { job, lost };
}

function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}

function NewQuizPage() {
  const { making, models } = Route.useLoaderData();
  const { job: jobId } = Route.useSearch();
  const account = useAccount();
  const router = useRouter();
  const navigate = Route.useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [model, setModel] = useState<string | null>(making.defaultModel);
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [dragging, setDragging] = useState(false);
  const { job, lost } = useJob(jobId);
  const working = Boolean(jobId) && !lost && (!job || job.status === "queued" || job.status === "running");
  const now = useNow(working);

  useEffect(() => {
    if (job?.status !== "succeeded" || !job.quizId) return;
    const quizId = job.quizId;
    void router.invalidate().then(() => router.navigate({ to: "/quizzes/$quizId", params: { quizId } }));
  }, [job, router]);

  function addFiles(added: FileList | null) {
    if (!added) return;
    const names = new Set(files.map((file) => `${file.name}:${file.size}`));
    setFiles([...files, ...[...added].filter((file) => !names.has(`${file.name}:${file.size}`))]);
    setFailure(null);
  }

  function drop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    addFiles(event.dataTransfer.files);
  }

  async function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const problems = fileProblems(files);
    if (problems.length > 0) {
      setFailure({ message: "These files can't be used", problems });
      return;
    }
    setSubmitting(true);
    setFailure(null);
    try {
      const started = await startExtraction(files, making.canChooseModel ? model : null);
      await navigate({ search: { job: started.jobId } });
    } catch (caught) {
      setFailure({ message: errorText(caught), problems: caught instanceof ApiError ? caught.problems : [] });
    } finally {
      setSubmitting(false);
    }
  }

  async function startOver() {
    setFailure(null);
    await navigate({ search: {} });
  }

  const jobFailed = job?.status === "failed" ? job : null;
  const shownFailure: Failure | null =
    failure ??
    (jobFailed ? { message: jobFailed.reason ?? "The quiz couldn't be made.", problems: jobFailed.problems } : null) ??
    (lost ? { message: lost, problems: [] } : null);

  return (
    <>
      <AppHeader>
        <CrumbLink render={<Link to="/quizzes" />}>Quizzes</CrumbLink>
        <CrumbPage>Make a quiz</CrumbPage>
      </AppHeader>
      <PageBody>
        <PageTitle
          title="Make a quiz"
          description="Upload a worksheet, test or exam paper. The AI copies its questions into a draft quiz for you to check before publishing."
        />

        {!making.available ? (
          <Card>
            <CardContent className="text-sm text-muted-foreground">
              {account.isAppOwner
                ? "AI isn't set up on the server yet. Set AI_PROVIDER and the provider's key in apps/api/.env, then restart it."
                : "Making quizzes from files isn't available yet. You can still import a quiz."}
            </CardContent>
          </Card>
        ) : working ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-10 text-center" aria-live="polite">
              <LoaderCircleIcon className="size-8 animate-spin text-primary" aria-hidden />
              <p className="text-lg font-semibold">Making your quiz…</p>
              <p className="max-w-md text-sm text-muted-foreground">
                {job
                  ? `Reading ${job.files.length === 1 ? job.files[0]?.filename : `${job.files.length} files`}${making.canChooseModel ? ` with ${job.model}` : ""}. This usually takes under a minute.`
                  : "Starting…"}
              </p>
              {job && (
                <p className="font-mono text-sm tabular-nums text-muted-foreground">
                  {elapsedText(job.createdAt, now)}
                </p>
              )}
              <p className="max-w-md text-sm text-muted-foreground">
                You can leave this page. The quiz will appear in your quizzes when it's ready.
              </p>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent>
              <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="quiz-files">Files</Label>
                  <label
                    htmlFor="quiz-files"
                    onDragOver={(event) => {
                      event.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={drop}
                    className={`flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors hover:bg-muted/50 ${dragging ? "border-primary bg-muted/50" : ""}`}
                  >
                    <UploadIcon className="size-6 text-muted-foreground" aria-hidden />
                    <span className="font-medium">Choose PDFs or photos</span>
                    <span className="text-sm text-muted-foreground">or drop them here</span>
                  </label>
                  <input
                    ref={input}
                    id="quiz-files"
                    type="file"
                    multiple
                    accept={ACCEPT}
                    className="sr-only"
                    onChange={(event) => {
                      addFiles(event.target.files);
                      event.target.value = "";
                    }}
                  />
                  <p className="text-sm text-muted-foreground">
                    Up to {UPLOAD_LIMITS.files} files and {UPLOAD_LIMITS.pages} pages. Several files make one quiz, in
                    the order shown. Questions with pictures are left out for now.
                  </p>
                </div>

                {files.length > 0 && (
                  <ul className="flex flex-col divide-y rounded-lg border">
                    {files.map((file, index) => (
                      <li key={`${file.name}:${file.size}`} className="flex items-center gap-3 py-2 pr-1 pl-3">
                        {uploadKind(file.type) === "image" ? (
                          <ImageIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        ) : (
                          <FileIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        )}
                        <span className="min-w-0 flex-1 truncate text-sm">{file.name}</span>
                        <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                          {fileSize(file.size)}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove ${file.name}`}
                          onClick={() => setFiles(files.filter((_, at) => at !== index))}
                        >
                          <XIcon />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}

                {making.canChooseModel && models && (
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="quiz-model">Model</Label>
                    <div className="w-full sm:w-[28rem]">
                      <SearchableSelect
                        id="quiz-model"
                        options={modelOptions(models, model)}
                        value={model}
                        onChange={setModel}
                        placeholder="Search models, e.g. claude or gemini"
                      />
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Only you see this choice. Parents get the default model from Settings. {MODEL_PRICE_NOTE}
                    </p>
                  </div>
                )}

                {shownFailure && (
                  <Alert variant="destructive">
                    <AlertTitle>{shownFailure.message}</AlertTitle>
                    {shownFailure.problems.length > 0 && (
                      <AlertDescription>
                        <ul className="list-disc pl-4">
                          {shownFailure.problems.slice(0, 10).map((problem) => (
                            <li key={problem}>{problem}</li>
                          ))}
                          {shownFailure.problems.length > 10 && <li>…and {shownFailure.problems.length - 10} more</li>}
                        </ul>
                      </AlertDescription>
                    )}
                  </Alert>
                )}

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="submit"
                    disabled={submitting || files.length === 0 || (making.canChooseModel && !model)}
                  >
                    {submitting ? "Uploading…" : jobFailed ? "Try again" : "Make quiz"}
                  </Button>
                  {jobFailed && files.length === 0 && (
                    <p className="self-center text-sm text-muted-foreground">Choose the files again to try again.</p>
                  )}
                  {(jobFailed || lost) && (
                    <Button type="button" variant="outline" onClick={() => void startOver()}>
                      Start over
                    </Button>
                  )}
                  <Button variant="outline" nativeButton={false} render={<Link to="/quizzes" />}>
                    Cancel
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}
      </PageBody>
    </>
  );
}
