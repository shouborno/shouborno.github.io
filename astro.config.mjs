import { readdirSync, rmSync } from "node:fs";
import { defineConfig } from "astro/config";

// The *-print pages only exist to be printed to PDF by `npm run cv`, which
// sets PRINT_PAGES=1. Every other build, including the deployed one, drops them.
const dropPrintPages = {
  name: "drop-print-pages",
  hooks: {
    "astro:build:done": ({ dir }) => {
      if (process.env.PRINT_PAGES) return;
      for (const d of readdirSync(dir)) {
        if (/^(cv|resume)-print/.test(d)) rmSync(new URL(`${d}/`, dir), { recursive: true });
      }
    },
  },
};

export default defineConfig({
  site: "https://shouborno.github.io",
  trailingSlash: "ignore",
  integrations: [dropPrintPages],
});
