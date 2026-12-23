import type { ReactNode } from "react";

/** A chart with its reading in words and its numbers as a table (docs/DESIGN.md, rule 6). */
export function Figure({ title, reading, columns, rows, children }: {
  title: string;
  reading: ReactNode;
  columns: string[];
  rows: (string | number)[][];
  children: ReactNode;
}) {
  return (
    <figure className="min-w-0">
      <figcaption>
        <h3 className="text-lg">{title}</h3>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">{reading}</p>
      </figcaption>
      <div aria-hidden className="mt-4">{children}</div>
      <details className="mt-3 text-sm">
        <summary className="link inline-block cursor-pointer py-2">Show the numbers</summary>
        <DataTable caption={title} columns={columns} rows={rows} tall />
      </details>
    </figure>
  );
}

/** Scrolls inside itself on a narrow screen, and can be scrolled with the keyboard. `relative`
 *  keeps the hidden caption inside too; without it the caption widens the whole page. */
export function DataTable({ caption, columns, rows, tall }: {
  caption: string;
  columns: string[];
  rows: ReactNode[][];
  tall?: boolean;
}) {
  return (
    <div tabIndex={0} role="region" aria-label={caption} className={`relative overflow-auto ${tall ? "max-h-80" : ""}`}>
      <table className="table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>{columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Label, bar and value per row. Text, so it needs no separate table. */
export function BarList({ items, max }: {
  items: { label: string; value: number; text: string; tone?: "primary" | "risk" }[];
  max?: number;
}) {
  const top = max ?? Math.max(...items.map((i) => Math.abs(i.value)));
  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li key={item.label} className="text-sm">
          <div className="flex justify-between gap-4">
            <span className="min-w-0 break-words">{item.label}</span>
            <span className="shrink-0 tabular-nums">{item.text}</span>
          </div>
          <div aria-hidden className="mt-1 h-2 bg-muted">
            <div
              className={`h-full ${item.tone === "risk" ? "bg-risk" : "bg-primary"}`}
              style={{ width: `${top > 0 ? (Math.abs(item.value) / top) * 100 : 0}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
