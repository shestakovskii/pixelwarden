import { fileURLToPath } from "node:url";

const page = (name) => fileURLToPath(new URL(name, import.meta.url));

/** Node wants to be told that a language file is JSON. `npm run web` gives it out as a script, and the browser then refuses it. */
const languages = {
  name: "languages",
  apply: "serve",
  transform: (code, id) => (id.endsWith("/i18n/i18n.js") ? code.replaceAll(', { with: { type: "json" } }', "") : null),
};

// Relative links, so the built page works from any folder, including GitHub Pages.
export default {
  base: "./",
  plugins: [languages],
  build: { rolldownOptions: { input: [page("index.html"), page("wallet.html")] } },
};
