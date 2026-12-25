// Build the site, print the CV and the résumé, check page counts, rebuild.
//   npm run cv                  # writes public/cv.pdf, and the private copies in CV_OUT
//   npm run cv -- --png DIR     # also writes page PNGs for checking
// Environment:
//   CV_PYTHON      Python with playwright and pypdfium2
//                  (default: ~/site-sources/.venv/bin/python, else python3)
//   CV_OUT         folder for the CV with references and the résumé (default: ~/applications)
//   CV_REFERENCES  references JSON for the private CV
//                  (default: references.json in CV_OUT, if it exists)
// Nothing is replaced unless every PDF has the expected number of pages.
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const venv = join(homedir(), "site-sources/.venv/bin/python");
const python = process.env.CV_PYTHON || (existsSync(venv) ? venv : "python3");
const outDir = resolve(process.env.CV_OUT || join(homedir(), "applications"));
const refs = process.env.CV_REFERENCES || join(outDir, "references.json");
if (process.env.CV_REFERENCES && !existsSync(refs)) {
  console.error(`CV_REFERENCES not found: ${refs}`);
  process.exit(1);
}
const refArgs = existsSync(refs) ? ["--references", refs] : [];
const pngAt = process.argv.indexOf("--png");
const pngArgs = pngAt === -1 ? [] : ["--png", resolve(process.argv[pngAt + 1] ?? "cv-check")];

const docs = [
  { page: "cv-print", pages: 2, dest: join(root, "public/cv.pdf"), extra: [] },
  { page: refArgs.length ? "cv-print-refs" : "cv-print", pages: 2, dest: join(outDir, "cv.pdf"), extra: refArgs, name: "cv-refs" },
  { page: "resume-print", pages: 1, dest: join(outDir, "resume.pdf"), extra: [] },
];

const run = (cmd, args, env = {}) => new Promise((ok, fail) => {
  spawn(cmd, args, { cwd: root, stdio: "inherit", env: { ...process.env, ...env } })
    .on("error", fail)
    .on("close", (code) => (code === 0 ? ok() : fail(new Error(`${cmd} ${args[0]} exited with ${code}`))));
});
const build = (env) => run(process.execPath, [join(root, "node_modules/astro/astro.js"), "build"], env);

const tmp = mkdtempSync(join(tmpdir(), "cv-"));
try {
  await build({ PRINT_PAGES: "1" });
  const results = await Promise.allSettled(docs.map((d) => run(python, [
    join(root, "scripts/make_cv.py"), "--page", d.page, "--out", join(tmp, `${d.name ?? d.page}.pdf`),
    "--expect-pages", String(d.pages), ...d.extra, ...pngArgs,
  ])));
  const failed = docs.filter((_, i) => results[i].status === "rejected").map((d) => d.page);
  if (failed.length) throw new Error(`failed: ${failed.join(", ")}. No PDF was replaced.`);
  mkdirSync(outDir, { recursive: true });
  for (const d of docs) {
    copyFileSync(join(tmp, `${d.name ?? d.page}.pdf`), d.dest);
    console.log(`wrote ${d.dest}`);
  }
  await build();
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
