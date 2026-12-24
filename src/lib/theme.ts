import { useSyncExternalStore } from "react";

/** Light or dark: the system's preference until the visitor picks one. */
const KEY = "churnlens-theme";
const listeners = new Set<() => void>();

const isDark = () => document.documentElement.classList.contains("dark");

function apply(dark: boolean) {
  document.documentElement.classList.toggle("dark", dark);
  listeners.forEach((l) => l());
}

function saved(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null; // storage can be blocked; the system preference still works
  }
}

/** Call once before the first render. */
export function startTheme() {
  const system = window.matchMedia("(prefers-color-scheme: dark)");
  const choice = saved();
  apply(choice ? choice === "dark" : system.matches);
  system.addEventListener("change", (e) => {
    if (!saved()) apply(e.matches);
  });
}

export function useTheme() {
  const dark = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    isDark,
    () => false,
  );
  const toggle = () => {
    apply(!dark);
    try {
      localStorage.setItem(KEY, dark ? "light" : "dark");
    } catch {
      // The choice then lasts for this visit only.
    }
  };
  return { dark, toggle };
}
