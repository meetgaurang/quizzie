import multipart from "@fastify/multipart";
import {
  aiModelsResponseSchema,
  appSettingsResponseSchema,
  appSettingsSchema,
  extractionJobResponseSchema,
  quizMakingSchema,
  UPLOAD_LIMITS,
} from "@quizzie/contract";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { AiProviderError } from "./ai/provider.ts";
import { getAppSettings, updateAppSettings } from "./app-settings.ts";
import type { AccountRow } from "./db/schema.ts";
import { type AiService, createJob, findJob, type JobRunner, toJobView } from "./extraction-jobs.ts";
import type { RouteHelpers } from "./quiz-routes.ts";
import { checkUploads, type ReceivedFile } from "./uploads.ts";

const jobParamsSchema = z.object({ jobId: z.uuid() });

const UPLOAD_ERRORS: Record<string, string> = {
  FST_REQ_FILE_TOO_LARGE: `Each file must be ${UPLOAD_LIMITS.pdfBytes / (1024 * 1024)} MB or smaller.`,
  FST_FILES_LIMIT: `Upload at most ${UPLOAD_LIMITS.files} files at a time.`,
  FST_PARTS_LIMIT: "The upload has too many parts.",
  FST_INVALID_MULTIPART_CONTENT_TYPE: "Send the files as a multipart form.",
};

const AI_UNAVAILABLE = { error: "ai_unavailable", message: "Making quizzes from files isn't set up on this server" };

type Upload = { files: ReceivedFile[]; model: string | null };

async function readUpload(request: FastifyRequest): Promise<Upload | { problem: string }> {
  const upload: Upload = { files: [], model: null };
  try {
    for await (const part of request.parts()) {
      if (part.type === "file") upload.files.push({ filename: part.filename || "file", data: await part.toBuffer() });
      else if (part.fieldname === "model" && typeof part.value === "string" && part.value.trim() !== "") {
        upload.model = part.value.trim();
      }
    }
  } catch (caught) {
    const code = (caught as { code?: string }).code ?? "";
    const problem = UPLOAD_ERRORS[code];
    if (problem) return { problem };
    throw caught;
  }
  return upload;
}

export function registerExtractionRoutes(
  app: FastifyInstance,
  { db, requireAccount, parse }: RouteHelpers,
  ai: (AiService & { jobs: JobRunner }) | null,
) {
  app.register(multipart, {
    limits: {
      fileSize: UPLOAD_LIMITS.pdfBytes,
      files: UPLOAD_LIMITS.files,
      fields: 5,
      fieldSize: 1000,
      parts: UPLOAD_LIMITS.files + 5,
    },
  });

  async function requireAppOwner(request: FastifyRequest, reply: FastifyReply): Promise<AccountRow | null> {
    const account = await requireAccount(request, reply);
    if (!account) return null;
    if (!account.isAppOwner) {
      await reply.code(403).send({ error: "forbidden", message: "Only the app owner can do this" });
      return null;
    }
    return account;
  }

  async function unknownModel(model: string): Promise<string | null> {
    if (!ai) return null;
    try {
      await ai.provider.capabilities(model);
      return null;
    } catch (caught) {
      if (caught instanceof AiProviderError && caught.kind === "unknown_model")
        return `There's no model called ${model}`;
      throw caught;
    }
  }

  app.get("/quiz-making", async (request, reply) => {
    const account = await requireAccount(request, reply);
    if (!account) return reply;
    const { extractionModel } = await getAppSettings(db);
    return quizMakingSchema.parse({
      available: ai !== null && (extractionModel !== null || account.isAppOwner),
      defaultModel: extractionModel,
      canChooseModel: account.isAppOwner,
    });
  });

  app.post("/extraction-jobs", async (request, reply) => {
    const account = await requireAccount(request, reply);
    if (!account) return reply;
    if (!ai) return reply.code(503).send(AI_UNAVAILABLE);

    const upload = await readUpload(request);
    if ("problem" in upload) {
      return reply.code(400).send({ error: "invalid_upload", message: upload.problem, problems: [] });
    }
    const chosen = account.isAppOwner ? upload.model : null;
    const model = chosen ?? (await getAppSettings(db)).extractionModel;
    if (!model) {
      return reply.code(409).send({ error: "no_model", message: "Choose a model for making quizzes first" });
    }
    const checked = await checkUploads(upload.files);
    if ("problems" in checked) {
      return reply
        .code(400)
        .send({ error: "invalid_upload", message: "These files can't be used", problems: checked.problems });
    }
    const missing = chosen ? await unknownModel(chosen) : null;
    if (missing) return reply.code(400).send({ error: "unknown_model", message: missing });

    const job = await createJob(db, account.id, model, checked.summary);
    ai.jobs.start(job.id, checked.files);
    return reply.code(202).send(extractionJobResponseSchema.parse({ job: toJobView(job) }));
  });

  app.get("/extraction-jobs/:jobId", async (request, reply) => {
    const account = await requireAccount(request, reply);
    if (!account) return reply;
    const params = jobParamsSchema.safeParse(request.params);
    const job = params.success ? await findJob(db, account.id, params.data.jobId) : null;
    if (!job) return reply.code(404).send({ error: "not_found", message: "No upload with that id in this account" });
    return extractionJobResponseSchema.parse({ job: toJobView(job) });
  });

  app.get("/ai/models", async (request, reply) => {
    if (!(await requireAppOwner(request, reply))) return reply;
    if (!ai) return reply.code(503).send(AI_UNAVAILABLE);
    const models = (await ai.provider.listModels()).sort((a, b) => a.id.localeCompare(b.id));
    return aiModelsResponseSchema.parse({
      models: models.map(({ maxOutputTokens: _, ...model }) => model),
    });
  });

  app.get("/app-settings", async (request, reply) => {
    if (!(await requireAppOwner(request, reply))) return reply;
    return appSettingsResponseSchema.parse({ settings: await getAppSettings(db) });
  });

  app.put("/app-settings", async (request, reply) => {
    if (!(await requireAppOwner(request, reply))) return reply;
    const settings = await parse(appSettingsSchema, request.body, reply);
    if (!settings) return reply;
    for (const model of [settings.extractionModel, settings.gradingModel]) {
      const missing = model ? await unknownModel(model) : null;
      if (missing) return reply.code(400).send({ error: "unknown_model", message: missing });
    }
    return appSettingsResponseSchema.parse({ settings: await updateAppSettings(db, settings) });
  });
}
