/*
 * Campos personalizados del pedido (`customFields`): cada tienda arma los suyos y Pedix no documenta su forma, así que
 * se leen como texto para una persona, sin suponer cuáles vienen. Nunca falla: lo que no dice nada se saltea, y el
 * pedido entero se puede ver igual con su JSON (messages.ts).
 */
const LABELS = ["label", "name", "title", "question", "key"];
const VALUES = ["value", "values", "answer", "response"];
const MAX_DEPTH = 5;

function textOf(value: unknown, depth = 0): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "Sí" : "No";
  if (!value || typeof value !== "object" || depth > MAX_DEPTH) return "";
  if (Array.isArray(value)) return value.map((v) => textOf(v, depth + 1)).filter(Boolean).join(", ");

  const field = value as Record<string, unknown>;
  const labelKey = LABELS.find((k) => typeof field[k] === "string" && field[k].trim());
  const label = labelKey ? (field[labelKey] as string).trim() : "";
  const valueKey = VALUES.find((k) => k in field);
  if (valueKey) {
    const text = textOf(field[valueKey], depth + 1);
    // Un campo que el cliente dejó vacío no aporta nada.
    return text && label ? `${label}: ${text}` : text;
  }
  const rest = pairs(Object.entries(field).filter(([k]) => k !== labelKey && k !== "id"), depth).join(", ");
  return label && rest ? `${label}: ${rest}` : label || rest;
}

const pairs = (entries: [string, unknown][], depth: number) =>
  entries.flatMap(([key, value]) => {
    const text = textOf(value, depth + 1);
    return text ? [`${key}: ${text}`] : [];
  });

/** Un renglón por campo: "DNI: 30111222". Acepta una lista de campos, un objeto `{ campo: valor }` o un texto suelto. */
export function customFieldLines(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => textOf(v)).filter(Boolean);
  if (value && typeof value === "object") return pairs(Object.entries(value), 0);
  const text = textOf(value);
  return text ? [text] : [];
}
