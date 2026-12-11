const CHECKED_AFTERWARDS = new Set([
  "$schema",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
  "pattern",
  "format",
]);

const NAMED_SCHEMAS = new Set(["properties", "$defs", "definitions", "patternProperties"]);

function mapValues(record: object, map: (value: unknown) => unknown): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).map(([name, value]) => [name, map(value)]));
}

export function toModelSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toModelSchema);
  if (schema === null || typeof schema !== "object") return schema;
  return Object.fromEntries(
    Object.entries(schema)
      .filter(([key]) => !CHECKED_AFTERWARDS.has(key))
      .map(([key, value]) => [
        key === "oneOf" ? "anyOf" : key,
        NAMED_SCHEMAS.has(key) && value !== null && typeof value === "object"
          ? mapValues(value, toModelSchema)
          : toModelSchema(value),
      ]),
  );
}
