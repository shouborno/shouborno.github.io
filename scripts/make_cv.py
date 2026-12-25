"""Print the /cv-print page to public/cv.pdf with headless Chromium.

`npm run cv` calls this for every print page. To print one, run after `PRINT_PAGES=1 npm run build`:
    python scripts/make_cv.py            # writes public/cv.pdf
    python scripts/make_cv.py --png DIR  # also writes page PNGs for checking
    python scripts/make_cv.py --page resume-print --out ~/applications/resume.pdf
Needs `pip install playwright pypdfium2` and `playwright install chromium`.
"""
import argparse, datetime as dt, functools, http.server, json, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--png", type=Path)
    ap.add_argument("--page", default="cv-print", help="print page under /, e.g. resume-print")
    ap.add_argument("--out", type=Path, default=ROOT / "public" / "cv.pdf")
    ap.add_argument("--references", type=Path,
                    help="JSON list of {name, title, relation, email}; added as a final section. "
                         "Kept outside this public repo so referee emails are never published.")
    ap.add_argument("--expect-pages", type=int, help="exit with an error on any other page count")
    args = ap.parse_args()

    srv = http.server.ThreadingHTTPServer(
        ("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT / "dist")))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    out = args.out
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page()
        pg.goto(f"http://127.0.0.1:{srv.server_port}/{args.page}/", wait_until="networkidle")
        pg.evaluate("document.fonts.ready")
        pg.emulate_media(media="print", color_scheme="light")
        if args.references:
            refs = json.loads(args.references.read_text())
            pg.evaluate("""refs => {
                const sec = document.createElement('section');
                sec.innerHTML = '<h2>References</h2>';
                for (const r of refs) {
                    const d = document.createElement('p');
                    d.className = 'plain';
                    d.innerHTML = `<strong>${r.name}</strong>, ${r.title}. ${r.relation}. ` +
                                  `<a href="mailto:${r.email}">${r.email}</a>`;
                    sec.appendChild(d);
                }
                document.body.appendChild(sec);
            }""", refs)
        label = "Résumé" if "resume" in args.page else "CV"
        stamp = dt.date.today().strftime("%B %Y")
        footer = ('<div style="width:100%;text-align:center;font-family:Helvetica,Arial,sans-serif;'
                  f'font-size:7.5pt;color:#5b6573">S. A. I. Shouborno, {label}, {stamp}, page '
                  '<span class="pageNumber"></span> of <span class="totalPages"></span></div>')
        pg.pdf(path=str(out), prefer_css_page_size=True, print_background=True,
               tagged=True, outline=True, display_header_footer=(label == "CV"),
               header_template="<span></span>", footer_template=footer)
        b.close()
    srv.shutdown()

    import pypdfium2 as pdfium
    doc = pdfium.PdfDocument(str(out))
    print(f"{out} written, {len(doc)} pages")
    if args.png:
        args.png.mkdir(parents=True, exist_ok=True)
        for i, page in enumerate(doc):
            page.render(scale=1.6).to_pil().save(args.png / f"{args.page}-{i + 1}.png")
    if args.expect_pages and len(doc) != args.expect_pages:
        raise SystemExit(f"{args.page}: {len(doc)} pages, expected {args.expect_pages}")


if __name__ == "__main__":
    main()
