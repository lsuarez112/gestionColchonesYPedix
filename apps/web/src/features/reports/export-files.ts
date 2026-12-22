// Convierte un reporte ya armado en archivo: Excel, PDF o CSV. Las librerías se bajan recién al exportar.
import { formatCurrency } from "../../lib/format.ts"
import { formatNumericDate } from "./report-data.ts"

export type ColumnKind = "text" | "integer" | "decimal" | "money" | "date"
export type ReportCell = string | number | Date | null
export interface ReportColumn { header: string; kind: ColumnKind }
export interface ReportTable {
  title: string
  /** Período, vendedor y fecha de emisión: encabezado del PDF. */
  subtitle: string
  columns: ReportColumn[]
  rows: ReportCell[][]
}

export const EXPORT_FORMATS = ["excel", "pdf", "csv"] as const
export type ExportFormat = (typeof EXPORT_FORMATS)[number]
export const FILE_EXTENSION: Record<ExportFormat, string> = { excel: "xlsx", pdf: "pdf", csv: "csv" }

const isNumeric = (kind: ColumnKind) => kind === "integer" || kind === "decimal" || kind === "money"
const decimal = (n: number) => n.toFixed(1).replace(".", ",")

/* ---------- CSV ---------- */
// Los textos vienen de Pedix (clientes, productos): si traen ; o comillas van entre comillas, y si empiezan
// como una fórmula (=, +, -, @) se les antepone un apóstrofo para que la planilla no los ejecute.
const csvCell = (value: ReportCell, kind: ColumnKind) => {
  if (value === null) return ""
  if (value instanceof Date) return formatNumericDate(value)
  if (typeof value === "number") return kind === "decimal" ? decimal(value) : String(value).replace(".", ",")
  const t = /^[=+\-@\t\r]/.test(value) && !/^-?[\d.,]+$/.test(value) ? `'${value}` : value
  return /[;"\n\r]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t
}

/** Excel con configuración regional es-AR espera punto y coma como separador y BOM para leer tildes y ñ. */
export const toCsv = ({ columns, rows }: ReportTable) =>
  "\uFEFF" + [columns.map(c => csvCell(c.header, "text")), ...rows.map(r => r.map((v, k) => csvCell(v, columns[k].kind)))].map(l => l.join(";")).join("\r\n")

/* ---------- Excel ---------- */
const EXCEL_FORMAT: Partial<Record<ColumnKind, string>> = { integer: "#,##0", decimal: "#,##0.0", money: '"$" #,##0', date: "dd/mm/yyyy" }
// Un carácter de control en un texto deja el .xlsx ilegible.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g

/** Celdas con tipo: los importes suman, las fechas filtran y los textos (SKU, teléfono) no se convierten. */
export function toExcelRows({ columns, rows }: ReportTable) {
  const head = columns.map(c => ({ value: c.header, fontWeight: "bold" as const, backgroundColor: "#E9EAEE", align: isNumeric(c.kind) ? "right" as const : "left" as const }))
  return [head, ...rows.map(r => r.map((value, k) => {
    if (value === null || value === "") return null
    if (typeof value === "string") return { value: value.replace(CONTROL_CHARS, ""), type: String }
    const format = EXCEL_FORMAT[columns[k].kind]
    // La librería lee la fecha en UTC: se pasa el día local para que no quede corrido.
    if (value instanceof Date) return { value: new Date(Date.UTC(value.getFullYear(), value.getMonth(), value.getDate())), type: Date, format }
    return { value, type: Number, format }
  }))]
}

async function toExcel(table: ReportTable) {
  const { default: writeXlsxFile } = await import("write-excel-file/browser")
  const columns = table.columns.map((c, k) => ({
    width: Math.min(48, Math.max(c.header.length, ...table.rows.slice(0, 500).map(r => displayCell(r[k], c.kind).length)) + 3),
  }))
  // Excel limita a 31 caracteres el nombre de la hoja.
  return writeXlsxFile(toExcelRows(table), { sheet: table.title.slice(0, 31), columns, stickyRowsCount: 1, orientation: "landscape" }).toBlob()
}

/* ---------- PDF ---------- */
const displayCell = (value: ReportCell, kind: ColumnKind) => {
  if (value === null) return ""
  if (value instanceof Date) return formatNumericDate(value)
  if (typeof value === "string") return value
  return kind === "money" ? formatCurrency(value) : kind === "decimal" ? decimal(value) : value.toLocaleString("es-AR")
}

/** La tipografía del PDF solo tiene caracteres latinos: un emoji en un nombre arruinaría todo el texto. */
export const pdfText = (t: string) =>
  t.normalize("NFC").replaceAll("\u2212", "-").replace(/[^\n\x20-\x7E\xA0-\xFF–—‘’“”•…€™]/gu, "").replace(/ {2,}/g, " ").trim()

export async function toPdf({ title, subtitle, columns, rows }: ReportTable) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")])
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true })
  const wide = columns.length > 12, margin = wide ? 7 : 12
  doc.setProperties({ title })
  doc.setFont("helvetica", "bold").setFontSize(14).text(pdfText(title), margin, 14)
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(95).text(pdfText(subtitle), margin, 20)
  autoTable(doc, {
    head: [columns.map(c => pdfText(c.header))],
    body: rows.map(r => r.map((v, k) => pdfText(displayCell(v, columns[k].kind)))),
    startY: 25,
    margin: { top: 12, right: margin, bottom: 14, left: margin },
    theme: "plain",
    rowPageBreak: "avoid",
    styles: { fontSize: wide ? 5.5 : 8, cellPadding: wide ? 0.8 : 1.6, textColor: 30, lineColor: 220, lineWidth: { bottom: 0.1 }, overflow: "linebreak" },
    headStyles: { fillColor: [233, 234, 238], fontStyle: "bold", valign: "bottom" },
    didParseCell: ({ cell, column, section }) => {
      const { kind } = columns[column.index]
      if (isNumeric(kind)) cell.styles.halign = "right"
      if (kind !== "text" && section === "body") cell.styles.cellWidth = "wrap" // un importe no se parte en dos renglones
    },
  })
  const pages = doc.getNumberOfPages(), { width, height } = doc.internal.pageSize
  doc.setFontSize(8).setTextColor(95)
  for (let n = 1; n <= pages; n++) doc.setPage(n).text(`${n} / ${pages}`, width - margin, height - 7, { align: "right" })
  return doc.output("blob")
}

/* ---------- Descarga ---------- */
export async function downloadReport(table: ReportTable, format: ExportFormat, fileName: string) {
  const blob = format === "excel" ? await toExcel(table)
    : format === "pdf" ? await toPdf(table)
    : new Blob([toCsv(table)], { type: "text/csv;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = fileName
  document.body.append(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
