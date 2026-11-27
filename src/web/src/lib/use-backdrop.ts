import { useCallback, useEffect, useSyncExternalStore } from "react";
import { backdrops, defaultBackdrop, isBackdropId, type BackdropId } from "./backdrops";

const KEY = "suva-backdrop-v1";

/** A stored value that is not a known backdrop must not break the workspace. */
export function parseStoredBackdrop(raw: string | null): BackdropId {
  return isBackdropId(raw) ? raw : defaultBackdrop;
}

let current: BackdropId = defaultBackdrop;
let loaded = false;
const subs = new Set<() => void>();

function load() {
  if (loaded) return;
  loaded = true;
  try {
    current = parseStoredBackdrop(localStorage.getItem(KEY));
  } catch {
    /* storage unavailable: keep the default */
  }
  subs.forEach((f) => f());
}

function choose(next: BackdropId) {
  current = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* storage unavailable: the choice still applies for this visit */
  }
  subs.forEach((f) => f());
}

function subscribe(f: () => void) {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}

export function useBackdrop() {
  const id = useSyncExternalStore(
    subscribe,
    () => current,
    () => defaultBackdrop,
  );

  useEffect(() => {
    load();
  }, []);

  const backdrop =
    backdrops.find((b) => b.id === id) ?? backdrops.find((b) => b.id === defaultBackdrop);
  if (!backdrop) throw new Error("The backdrop list must contain the default backdrop.");

  return { backdrop, choose: useCallback(choose, []) };
}
