import { COUNTRY_CODES } from "@quizzie/contract";

export type Option = { value: string; label: string };

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

export function countryName(code: string): string {
  return regionNames.of(code) ?? code;
}

export function countryOptions(): Option[] {
  return COUNTRY_CODES.map((code) => ({ value: code, label: countryName(code) })).sort((a, b) =>
    a.label.localeCompare(b.label),
  );
}

export function detectedTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

function utcOffset(timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "shortOffset" }).formatToParts();
  return parts.find((part) => part.type === "timeZoneName")?.value ?? "";
}

export function timeZoneLabel(timeZone: string): string {
  return `${timeZone.replaceAll("_", " ")} (${utcOffset(timeZone)})`;
}

export function timeZoneOptions(include: (string | null)[]): Option[] {
  const zones = new Set(Intl.supportedValuesOf("timeZone"));
  for (const zone of include) if (zone) zones.add(zone);
  return [...zones].sort().map((zone) => ({ value: zone, label: timeZoneLabel(zone) }));
}
