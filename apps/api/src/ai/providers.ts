import type { AiSettings } from "../config.ts";
import { createOpenRouterProvider } from "./openrouter.ts";
import type { AiProvider } from "./provider.ts";

export function createAiProvider(settings: AiSettings): AiProvider {
  switch (settings.provider) {
    case "openrouter":
      return createOpenRouterProvider(settings.openRouter);
  }
}
