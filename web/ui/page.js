// What both pages, index.html and wallet.html, begin with.
import { inStudio } from "./choices.js";
import { KEY } from "./profile/store.js";

/** Whoever tries looks in the studio does it with a copy, so the real profile stays as it is. */
export const STUDIO_KEY = `${KEY}.studio`;

/** null where the browser keeps nothing. */
export function browserStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Where the profile is kept. */
export function profileStorage() {
  const storage = browserStorage();
  if (!inStudio || !storage) return storage;
  return {
    getItem: (key) => storage.getItem(STUDIO_KEY) ?? storage.getItem(key),
    setItem: (_, value) => storage.setItem(STUDIO_KEY, value),
  };
}

/** The page is complete without its decoration, so a failure there must not stop it. */
export async function decorate(name, start) {
  try {
    return await start();
  } catch (error) {
    console.warn(`${name} is off: ${error.message}`);
    return null;
  }
}
