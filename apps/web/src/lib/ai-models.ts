import type { AiModel } from "@quizzie/contract";
import type { Option } from "@/lib/regions";

function price(usdPerMillion: number | null): string {
  if (usdPerMillion === null) return "?";
  if (usdPerMillion === 0) return "free";
  return `$${usdPerMillion < 1 ? usdPerMillion.toFixed(2) : usdPerMillion.toFixed(usdPerMillion % 1 === 0 ? 0 : 2)}`;
}

export function modelOptions(models: AiModel[], current: string | null): Option[] {
  const options = models.map((model) => ({
    value: model.id,
    label: `${model.id} · ${price(model.inputUsdPerMillion)} in / ${price(model.outputUsdPerMillion)} out${model.readsPdf ? "" : " · no PDF reading"}`,
  }));
  if (current && !models.some((model) => model.id === current)) options.unshift({ value: current, label: current });
  return options;
}

export const MODEL_PRICE_NOTE = "Prices are US dollars per million tokens. A page usually needs a few thousand.";
