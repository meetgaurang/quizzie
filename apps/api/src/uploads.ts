import { UPLOAD_LIMITS, type UploadedFile } from "@quizzie/contract";
import { getDocument, PasswordException } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { ExtractionFile } from "./ai/extraction.ts";

export type ReceivedFile = { filename: string; data: Buffer };

type Sniffed = { kind: "pdf" | "image"; mediaType: string };

function startsWith(data: Buffer, bytes: number[], offset = 0): boolean {
  return bytes.every((byte, index) => data[offset + index] === byte);
}

const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));

export function sniffFileType(data: Buffer): Sniffed | null {
  if (startsWith(data, ascii("%PDF-"))) return { kind: "pdf", mediaType: "application/pdf" };
  if (startsWith(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return { kind: "image", mediaType: "image/png" };
  if (startsWith(data, [0xff, 0xd8, 0xff])) return { kind: "image", mediaType: "image/jpeg" };
  if (startsWith(data, ascii("GIF87a")) || startsWith(data, ascii("GIF89a"))) {
    return { kind: "image", mediaType: "image/gif" };
  }
  if (startsWith(data, ascii("RIFF")) && startsWith(data, ascii("WEBP"), 8))
    return { kind: "image", mediaType: "image/webp" };
  return null;
}

export type PdfPages = { pages: number } | { problem: "password" | "unreadable" };

export async function countPdfPages(data: Buffer): Promise<PdfPages> {
  const loading = getDocument({ data: new Uint8Array(data), verbosity: 0 });
  try {
    const document = await loading.promise;
    return { pages: document.numPages };
  } catch (caught) {
    return { problem: caught instanceof PasswordException ? "password" : "unreadable" };
  } finally {
    await loading.destroy();
  }
}

const megabytes = (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`;

export async function checkUploads(
  received: ReceivedFile[],
): Promise<{ files: ExtractionFile[]; summary: UploadedFile[] } | { problems: string[] }> {
  const problems: string[] = [];
  if (received.length === 0) problems.push("Choose at least one PDF or image.");
  if (received.length > UPLOAD_LIMITS.files) problems.push(`Upload at most ${UPLOAD_LIMITS.files} files at a time.`);
  const total = received.reduce((sum, file) => sum + file.data.length, 0);
  if (total > UPLOAD_LIMITS.totalBytes) {
    problems.push(
      `The files add up to more than ${megabytes(UPLOAD_LIMITS.totalBytes)}. Upload fewer or smaller files.`,
    );
  }

  const files: ExtractionFile[] = [];
  for (const file of received) {
    const type = sniffFileType(file.data);
    if (!type) {
      problems.push(`${file.filename} isn't a PDF, PNG, JPEG, WebP or GIF file.`);
      continue;
    }
    const limit = type.kind === "pdf" ? UPLOAD_LIMITS.pdfBytes : UPLOAD_LIMITS.imageBytes;
    if (file.data.length > limit) {
      problems.push(`${file.filename} is larger than ${megabytes(limit)}.`);
      continue;
    }
    let pageCount: number | null = null;
    if (type.kind === "pdf") {
      const counted = await countPdfPages(file.data);
      if ("problem" in counted) {
        problems.push(
          counted.problem === "password"
            ? `${file.filename} is protected with a password. Save a copy without the password and upload that.`
            : `${file.filename} can't be opened as a PDF.`,
        );
        continue;
      }
      pageCount = counted.pages;
    }
    files.push({ ...type, filename: file.filename, data: file.data, pageCount });
  }

  const pages = files.reduce((sum, file) => sum + (file.pageCount ?? 1), 0);
  if (pages > UPLOAD_LIMITS.pages) {
    problems.push(`The files have ${pages} pages; the limit is ${UPLOAD_LIMITS.pages}. Upload fewer pages.`);
  }
  if (problems.length > 0) return { problems };
  return {
    files,
    summary: files.map((file) => ({
      filename: file.filename,
      kind: file.kind,
      sizeBytes: file.data.length,
      pages: file.pageCount ?? 1,
    })),
  };
}
