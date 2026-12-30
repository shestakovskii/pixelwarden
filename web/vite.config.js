import { fileURLToPath } from "node:url";

const page = (name) => fileURLToPath(new URL(name, import.meta.url));

// Relative links, so the built page works from any folder, including GitHub Pages.
export default {
  base: "./",
  build: { rolldownOptions: { input: [page("index.html"), page("wallet.html")] } },
};
