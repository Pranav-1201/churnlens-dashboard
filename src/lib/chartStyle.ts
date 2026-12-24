/** One look for every chart, from the design tokens. */
export const PRIMARY = "hsl(var(--primary))";
export const RISK = "hsl(var(--risk))";
export const INK = "hsl(var(--foreground))";
export const GRID = "hsl(var(--border))";
export const AXIS = { fontSize: 12, fill: "hsl(var(--muted-foreground))" };
export const TOOLTIP = {
  // Wraps, because a long label on one line ran past the edge of a 320 px screen.
  contentStyle: {
    whiteSpace: "normal",
    maxWidth: 180,
    background: "hsl(var(--card))",
    border: "1px solid hsl(var(--input))",
    borderRadius: 4,
  },
  labelStyle: { color: INK },
  itemStyle: { color: INK },
};
