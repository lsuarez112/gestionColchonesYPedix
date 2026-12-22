import assert from "node:assert/strict"
import { test } from "node:test"
import { pdfText, toCsv, toExcelRows, type ReportTable } from "./export-files.ts"

const table: ReportTable = {
  title: "Prueba",
  subtitle: "",
  columns: [
    { header: "Cliente", kind: "text" }, { header: "Fecha", kind: "date" },
    { header: "Parte %", kind: "decimal" }, { header: "Total", kind: "money" },
  ],
  rows: [["=HOY()", new Date(2026, 11, 3), 5, 1500], ['Ana; "Ñ"', null, 12.34, 0]],
}

test("CSV: punto y coma, coma decimal, comillas y fórmulas anuladas", () => {
  assert.equal(toCsv(table), '\uFEFFCliente;Fecha;Parte %;Total\r\n\'=HOY();03/12/2026;5,0;1500\r\n"Ana; ""Ñ""";;12,3;0')
})

test("Excel: números y fechas con tipo, textos como texto", () => {
  const [, row, second] = toExcelRows(table)
  assert.deepEqual(row[0], { value: "=HOY()", type: String })
  assert.deepEqual(row[1], { value: new Date("2026-12-03T00:00Z"), type: Date, format: "dd/mm/yyyy" })
  assert.deepEqual(row[3], { value: 1500, type: Number, format: '"$" #,##0' })
  assert.equal(second[1], null)
})

test("PDF: saca lo que la tipografía no dibuja y deja tildes y ñ", () => {
  assert.equal(pdfText("Peña 🧁 & Muñoz −5"), "Peña & Muñoz -5")
})
