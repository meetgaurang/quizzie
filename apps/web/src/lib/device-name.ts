import { MAX_DEVICE_NAME_LENGTH, UNKNOWN_DEVICE_NAME } from "@quizzie/contract";

type DeviceClues = { userAgent: string; maxTouchPoints: number; model: string | null };

const BROWSERS: [RegExp, string][] = [
  [/EdgiOS|EdgA|Edg\//, "Edge"],
  [/SamsungBrowser/, "Samsung Internet"],
  [/OPR\/|OPiOS/, "Opera"],
  [/FxiOS|Firefox\//, "Firefox"],
  [/CriOS|Chrome\//, "Chrome"],
  [/Version\/[\d.]+.*Safari\//, "Safari"],
];

const NOT_A_MODEL = new Set(["K", "Mobile", "Tablet"]);

function browserName(userAgent: string): string | null {
  return BROWSERS.find(([pattern]) => pattern.test(userAgent))?.[1] ?? null;
}

function androidModel(userAgent: string, model: string | null): string | null {
  if (model) return model;
  const fromAgent = /Android [\d.]+; ([^;)]+)/
    .exec(userAgent)?.[1]
    ?.replace(/ Build\/.*$/, "")
    .replace(/^SAMSUNG /i, "")
    .trim();
  return fromAgent && !NOT_A_MODEL.has(fromAgent) ? fromAgent : null;
}

function deviceKind({ userAgent, maxTouchPoints, model }: DeviceClues): string | null {
  if (/iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return "iPad";
  if (/iPhone/.test(userAgent)) return "iPhone";
  if (/Android/.test(userAgent)) return androidModel(userAgent, model) ?? "Android";
  if (/CrOS/.test(userAgent)) return "Chromebook";
  if (/Windows/.test(userAgent)) return "Windows";
  if (/Macintosh/.test(userAgent)) return "Mac";
  if (/Linux/.test(userAgent)) return "Linux";
  return null;
}

export function deviceNameFrom(clues: DeviceClues): string {
  const browser = browserName(clues.userAgent);
  const device = deviceKind(clues);
  const name = browser && device ? `${browser} on ${device}` : (device ?? browser ?? UNKNOWN_DEVICE_NAME);
  return name.slice(0, MAX_DEVICE_NAME_LENGTH);
}

type UserAgentData = { getHighEntropyValues(hints: string[]): Promise<{ model?: string }> };

async function modelFromClientHints(): Promise<string | null> {
  const data = (navigator as Navigator & { userAgentData?: UserAgentData }).userAgentData;
  if (!data) return null;
  try {
    const { model } = await data.getHighEntropyValues(["model"]);
    return model?.trim() || null;
  } catch {
    return null;
  }
}

export async function detectDeviceName(): Promise<string> {
  return deviceNameFrom({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    model: await modelFromClientHints(),
  });
}
