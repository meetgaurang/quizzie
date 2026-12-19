export async function inParallel<T>(items: T[], limit: number, run: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      if (item !== undefined) await run(item);
    }
  });
  await Promise.all(workers);
}

export function slug(model: string): string {
  return model.replace(/[^a-zA-Z0-9.-]+/g, "_");
}

export function money(value: number): string {
  return value === 0 ? "-" : `$${value.toFixed(4)}`;
}

export function markdownTable(header: string[], rows: string[][]): string {
  return [
    `| ${header.join(" | ")} |`,
    `|${header.map(() => "---").join("|")}|`,
    ...rows.map((row) => `| ${row.join(" | ")} |`),
  ].join("\n");
}

export function parseModels(list: string | undefined): string[] {
  return (list ?? "")
    .split(",")
    .map((model) => model.trim())
    .filter(Boolean);
}
