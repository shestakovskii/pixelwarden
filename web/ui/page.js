// What both pages, index.html and trial.html, begin with.

/** null where the browser keeps nothing. */
export function browserStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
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
