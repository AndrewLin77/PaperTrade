// CSV per RFC 4180, safe to open in a spreadsheet.
//
// Formula injection: a cell that starts with = + - @ (or a tab or carriage return) is run as a formula
// by Excel and Google Sheets, so a list note like =HYPERLINK("https://evil.example", "Click") would
// become a live link in the reader's spreadsheet. Such text cells get a leading apostrophe, which
// spreadsheets show as plain text. Numbers are written as numbers, so -3.5 stays a number.

export type Cell = string | number | null;

const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: Cell): string {
  if (value === null) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  const text = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** A header row and data rows, CRLF line endings, with a BOM so Excel reads UTF-8 names correctly. */
export function toCsv(header: string[], rows: Cell[][]): string {
  return '\uFEFF' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
