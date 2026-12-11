import type { ExtractionJob, UploadedFile } from "@quizzie/contract";
import { and, eq, inArray } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import { type ExtractionFile, extractQuiz } from "./ai/extraction.ts";
import type { AiProvider } from "./ai/provider.ts";
import { recordCallsIn } from "./ai/record-calls.ts";
import { getMaxQuestionsPerQuiz } from "./app-settings.ts";
import type { Database } from "./db/client.ts";
import { accounts, type ExtractionJobRow, extractionJobs } from "./db/schema.ts";
import { createQuizFromExtraction, withoutPictures } from "./quizzes.ts";

export type AiService = { provider: AiProvider; maxOutputTokens: number };

export type JobRunner = {
  start(jobId: string, files: ExtractionFile[]): void;
  idle(): Promise<void>;
};

declare module "fastify" {
  interface FastifyInstance {
    jobs: JobRunner | null;
  }
}

const DEFAULT_CONCURRENCY = 2;
const UNEXPECTED_FAILURE = "Something went wrong while making the quiz. Try again.";
const INTERRUPTED = "The server restarted before the quiz was made. Try again.";

export function toJobView(job: ExtractionJobRow): ExtractionJob {
  return {
    jobId: job.id,
    status: job.status,
    model: job.model,
    files: job.files,
    quizId: job.quizId,
    reason: job.reason,
    problems: job.problems,
    createdAt: job.createdAt.toISOString(),
    finishedAt: job.finishedAt?.toISOString() ?? null,
  };
}

export async function createJob(
  db: Database,
  accountId: string,
  model: string,
  files: UploadedFile[],
): Promise<ExtractionJobRow> {
  const [job] = await db.insert(extractionJobs).values({ accountId, model, files }).returning();
  if (!job) throw new Error("Job insert returned nothing");
  return job;
}

export async function findJob(db: Database, accountId: string, jobId: string): Promise<ExtractionJobRow | null> {
  const [job] = await db
    .select()
    .from(extractionJobs)
    .where(and(eq(extractionJobs.id, jobId), eq(extractionJobs.accountId, accountId)));
  return job ?? null;
}

export async function failInterruptedJobs(db: Database): Promise<number> {
  const failed = await db
    .update(extractionJobs)
    .set({ status: "failed", reason: INTERRUPTED, finishedAt: new Date() })
    .where(inArray(extractionJobs.status, ["queued", "running"]))
    .returning({ id: extractionJobs.id });
  return failed.length;
}

type Outcome = { quizId: string; notes: string[] } | { reason: string; problems: string[] };

async function makeQuiz(db: Database, ai: AiService, job: ExtractionJobRow, files: ExtractionFile[]): Promise<Outcome> {
  const [account] = await db.select().from(accounts).where(eq(accounts.id, job.accountId));
  if (!account) return { reason: "The account no longer exists.", problems: [] };

  const result = await extractQuiz(
    {
      provider: ai.provider,
      maxOutputTokens: ai.maxOutputTokens,
      recordCall: recordCallsIn(db, { origin: "upload", kind: "extraction", accountId: account.id }),
    },
    { model: job.model, files, maxQuestions: await getMaxQuestionsPerQuiz(db) },
  );
  const runId = result.calls[0]?.runId;
  if (runId) await db.update(extractionJobs).set({ runId }).where(eq(extractionJobs.id, job.id));
  if (!result.ok) return { reason: result.reason, problems: result.problems };
  if (result.response.status === "insufficient_content") {
    return { reason: result.response.reason ?? "No questions were found in these files.", problems: [] };
  }

  const { response, notes } = withoutPictures(result.response);
  if (response.questions.length === 0) {
    return {
      reason: "Every question in these files has a picture, and pictures in quizzes come in a later step.",
      problems: [],
    };
  }
  if (!runId) throw new Error("A successful extraction has no calls");
  return { quizId: await createQuizFromExtraction(db, account, response, runId), notes };
}

export function createJobRunner(
  db: Database,
  ai: AiService,
  log: FastifyBaseLogger,
  concurrency = DEFAULT_CONCURRENCY,
): JobRunner {
  const waiting: { jobId: string; files: ExtractionFile[] }[] = [];
  const running = new Set<Promise<void>>();

  async function run(jobId: string, files: ExtractionFile[]): Promise<void> {
    const [job] = await db
      .update(extractionJobs)
      .set({ status: "running", startedAt: new Date() })
      .where(and(eq(extractionJobs.id, jobId), eq(extractionJobs.status, "queued")))
      .returning();
    if (!job) return;
    let outcome: Outcome;
    try {
      outcome = await makeQuiz(db, ai, job, files);
    } catch (caught) {
      log.error({ err: caught, jobId }, "Extraction job failed");
      outcome = { reason: UNEXPECTED_FAILURE, problems: [] };
    }
    await db
      .update(extractionJobs)
      .set(
        "quizId" in outcome
          ? { status: "succeeded", quizId: outcome.quizId, notes: outcome.notes, finishedAt: new Date() }
          : { status: "failed", reason: outcome.reason, problems: outcome.problems, finishedAt: new Date() },
      )
      .where(eq(extractionJobs.id, jobId));
  }

  function next() {
    while (running.size < concurrency) {
      const job = waiting.shift();
      if (!job) return;
      const task: Promise<void> = run(job.jobId, job.files)
        .catch((caught: unknown) => log.error({ err: caught, jobId: job.jobId }, "Couldn't record a job's result"))
        .finally(() => {
          running.delete(task);
          next();
        });
      running.add(task);
    }
  }

  return {
    start(jobId, files) {
      waiting.push({ jobId, files });
      next();
    },
    async idle() {
      while (running.size > 0) await Promise.all(running);
    },
  };
}
