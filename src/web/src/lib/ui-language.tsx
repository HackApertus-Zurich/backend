import { useEffect, useSyncExternalStore } from "react";
import { uiMessages } from "./ui-messages";

export type UiLanguage = "en" | "de" | "fr";
const storageKey = "suva-ui-language";
const defaultLanguage: UiLanguage = "de";
let current: UiLanguage = defaultLanguage;
let loaded = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function parseUiLanguage(value: string | null): UiLanguage {
  return value === "en" || value === "fr" || value === "de" ? value : defaultLanguage;
}

function notify() {
  for (const listener of listeners) listener();
}

function setLanguage(language: UiLanguage) {
  current = language;
  try {
    localStorage.setItem(storageKey, language);
  } catch {
    /* Keep the choice in memory. */
  }
  notify();
}

export function useUiLanguage() {
  const language = useSyncExternalStore(
    subscribe,
    () => current,
    () => defaultLanguage,
  );
  useEffect(() => {
    if (loaded) return;
    loaded = true;
    try {
      current = parseUiLanguage(localStorage.getItem(storageKey));
    } catch {
      /* Use the default. */
    }
    notify();
  }, []);

  return {
    language,
    setLanguage,
    t: (message: string) =>
      language === "en" ? message : (uiMessages[message]?.[language] ?? message),
  };
}

export function Ui({ children }: { children: string }) {
  return useUiLanguage().t(children);
}
