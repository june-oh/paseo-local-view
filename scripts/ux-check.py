"""Exercise the shipped reader in isolation. Native chat needs a separate device pass."""
import json
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
out = root / ".ux-local"
out.mkdir(exist_ok=True)
data = json.loads(subprocess.check_output(
    ["node", "--experimental-strip-types", "scripts/ux-fixtures.mjs"], cwd=root
).decode("utf-8-sig"))
(out / "wide.md").write_text(data["samples"]["md"], encoding="utf8")
results = []


def reach_end(box):
    return box.evaluate("""el => {
        const extra = el.scrollWidth - el.clientWidth;
        el.scrollLeft = extra;
        const last = el.querySelector("tbody tr td:last-child");
        const rect = last.getBoundingClientRect(), edge = el.getBoundingClientRect();
        return extra > 0 && el.scrollLeft >= extra-1 && rect.right <= edge.right+1
            && rect.right > edge.left && getComputedStyle(el).overflowX === 'auto';
    }""")


def inspect(page, pages, name):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    def load(ext):
        page.goto("about:blank")
        page.set_content(pages[ext])
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), name
    load("md")
    tables = page.locator("article .table")
    assert tables.count() == 2, name
    page.screenshot(path=out / (name + ".png"))
    assert reach_end(tables.first), name
    assert page.locator("main").evaluate("el => el.scrollWidth <= el.clientWidth"), name
    page.screenshot(path=out / (name + "-end.png"))
    def overflow(box):
        return box.evaluate("el => el.scrollWidth - el.clientWidth")
    prose = overflow(tables.last)
    code = overflow(page.locator("article pre"))
    page.locator("#wrap").click()
    toggled = overflow(tables.last)
    page.locator("#mode").click()
    assert "마지막 열" in page.locator(".source").inner_text(), name
    load("csv")
    assert reach_end(page.locator(".grid")), name
    page.locator("tbody td").last.click()
    assert "마지막 열" in page.locator(".detail").inner_text(), name
    load("txt")
    assert page.locator("#wrap").get_attribute("aria-pressed") == "true"
    txt = overflow(page.locator("main"))
    assert not errors, errors
    results.append(dict(case=name, proseOverflow=prose, wrapToggleOverflow=toggled,
                        codeOverflow=code, textOverflow=txt))


with sync_playwright() as pw:
    for engine in ("chromium", "webkit"):
        browser = getattr(pw, engine).launch()
        for size, width, height in (("mobile",390,820), ("pc",1200,820),
                                   ("portrait",820,1180), ("landscape",1180,820), ("split",375,820)):
            for theme, pages in data["pages"].items():
                page = browser.new_page(viewport={"width":width,"height":height}, has_touch=size!="pc")
                inspect(page, pages, f"{engine}-{theme}-{size}")
                page.close()
        browser.close()
(out / "results.json").write_text(json.dumps(results, indent=2), encoding="utf8")
for r in results:
    print(r)
    if r["proseOverflow"] or r["textOverflow"] or r["codeOverflow"]:
        print("::warning::Review wrapped content in " + r["case"])
if any(r["proseOverflow"] or r["textOverflow"] or r["codeOverflow"] for r in results):
    raise SystemExit("Wrapped content overflows. See .ux-local/results.json.")
