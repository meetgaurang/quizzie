import { describe, expect, it } from "vitest";
import { answerSchema, quizLevelSchema } from "./index.ts";

describe("answer shapes", () => {
  it("accepts every answer type", () => {
    const answers = [
      { type: "single_choice", optionId: "b" },
      { type: "multi_select", optionIds: ["a", "c"] },
      { type: "true_false", value: false },
      { type: "short_answer", text: "chlorophyll" },
      { type: "matching", pairs: [{ leftId: "l1", rightId: "r2" }] },
      { type: "ordering", order: ["i2", "i1", "i3"] },
      { type: "diagram_labelling", labels: [{ id: "A", text: "leaf" }] },
      { type: "fill_in_blanks", blanks: [{ id: "b1", text: "oxygen" }] },
      { type: "descriptive", kind: "text", text: "Plants use light." },
      { type: "descriptive", kind: "upload", uploadIds: ["u1"] },
    ];
    for (const answer of answers) expect(answerSchema.safeParse(answer).success).toBe(true);
  });

  it("rejects repeats, empty picks and unknown types", () => {
    const rejected = [
      { type: "multi_select", optionIds: [] },
      { type: "multi_select", optionIds: ["a", "a"] },
      {
        type: "matching",
        pairs: [
          { leftId: "l1", rightId: "r1" },
          { leftId: "l1", rightId: "r2" },
        ],
      },
      { type: "ordering", order: ["i1", "i1"] },
      {
        type: "fill_in_blanks",
        blanks: [
          { id: "b1", text: "x" },
          { id: "b1", text: "y" },
        ],
      },
      { type: "descriptive", kind: "photo", text: "x" },
      { type: "essay", text: "x" },
    ];
    for (const answer of rejected) expect(answerSchema.safeParse(answer).success).toBe(false);
  });
});

describe("quiz level", () => {
  it("accepts an age range with optional label and curriculum", () => {
    expect(quizLevelSchema.safeParse({ ages: { min: 7, max: 8 }, label: null, curriculum: null }).success).toBe(true);
  });

  it("rejects a reversed or out-of-range age range", () => {
    expect(quizLevelSchema.safeParse({ ages: { min: 9, max: 8 }, label: null, curriculum: null }).success).toBe(false);
    expect(quizLevelSchema.safeParse({ ages: { min: 2, max: 8 }, label: null, curriculum: null }).success).toBe(false);
  });
});
