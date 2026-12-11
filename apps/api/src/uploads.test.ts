import { UPLOAD_LIMITS } from "@quizzie/contract";
import { describe, expect, it } from "vitest";
import { PNG, pdfWithPages } from "./test-files.ts";
import { checkUploads, countPdfPages, sniffFileType } from "./uploads.ts";

describe("uploads", () => {
  it("recognises files by their contents, not their names", () => {
    expect(sniffFileType(pdfWithPages(1))).toEqual({ kind: "pdf", mediaType: "application/pdf" });
    expect(sniffFileType(PNG)).toEqual({ kind: "image", mediaType: "image/png" });
    expect(sniffFileType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))?.mediaType).toBe("image/jpeg");
    expect(sniffFileType(Buffer.from("RIFF\0\0\0\0WEBPVP8 "))?.mediaType).toBe("image/webp");
    expect(sniffFileType(Buffer.from("hello"))).toBeNull();
  });

  it("counts PDF pages", async () => {
    expect(await countPdfPages(pdfWithPages(3))).toEqual({ pages: 3 });
    expect(await countPdfPages(Buffer.from("%PDF-1.4\nnot really"))).toEqual({ problem: "unreadable" });
  });

  it("accepts PDFs and images and summarises them", async () => {
    const checked = await checkUploads([
      { filename: "test.pdf", data: pdfWithPages(2) },
      { filename: "photo.png", data: PNG },
    ]);
    expect(checked).toMatchObject({
      summary: [
        { filename: "test.pdf", kind: "pdf", pages: 2 },
        { filename: "photo.png", kind: "image", pages: 1 },
      ],
    });
    if ("files" in checked) expect(checked.files.map((file) => file.pageCount)).toEqual([2, null]);
  });

  it("explains every problem with the files", async () => {
    const checked = await checkUploads([
      { filename: "notes.txt", data: Buffer.from("hello") },
      { filename: "huge.png", data: Buffer.concat([PNG, Buffer.alloc(UPLOAD_LIMITS.imageBytes)]) },
      { filename: "long.pdf", data: pdfWithPages(UPLOAD_LIMITS.pages + 1) },
    ]);
    expect(checked).toEqual({
      problems: [
        "notes.txt isn't a PDF, PNG, JPEG, WebP or GIF file.",
        "huge.png is larger than 20 MB.",
        `The files have ${UPLOAD_LIMITS.pages + 1} pages; the limit is ${UPLOAD_LIMITS.pages}. Upload fewer pages.`,
      ],
    });
    expect(await checkUploads([])).toEqual({ problems: ["Choose at least one PDF or image."] });
  });
});
