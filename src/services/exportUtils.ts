/** Hands a file to the visitor's downloads. */
export function saveFile(content: Blob, filename: string) {
  const url = URL.createObjectURL(content);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Save rows as a CSV file. */
export function exportToCSV(rows: Record<string, unknown>[], filename: string) {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const cell = (v: unknown) => {
    const text = String(v ?? "");
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const csv = [headers, ...rows.map((r) => headers.map((h) => r[h]))].map((r) => r.map(cell).join(",")).join("\n");
  saveFile(new Blob([csv], { type: "text/csv" }), `${filename}.csv`);
}
