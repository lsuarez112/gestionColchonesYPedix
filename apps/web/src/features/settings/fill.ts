/** Completa los marcadores {así} de un texto. */
export const fill = (text: string, values: object) =>
  text.replace(/\{(\w+)\}/g, (marker, key: string) => String((values as Record<string, unknown>)[key] ?? marker))
