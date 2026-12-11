"""Rebuild static auto Narrative HTML from yearly JSON (Python 3, no dependencies).
Run: python poetry/auto-narrative/build.py
The JSON records are the source of truth. Preserve HTML, dates, and sequence.
"""
from pathlib import Path
import json
import re

root = Path(__file__).resolve().parent
sections = []
ids = set()
year_files = sorted((f for f in (root / "data").glob("*.json") if re.fullmatch(r"\d{4}", f.stem)), reverse=True)
for file in year_files:
    year = file.stem
    records = json.loads(file.read_text(encoding="utf-8"))
    articles = []
    for row in records:
        date, identifier, html = row["date"], row["id"], row["html"]
        if not re.fullmatch(r"\d{8}", date) or date[:4] != year or not re.fullmatch(r"an-\d{8}(?:-\d+)?", identifier) or identifier in ids:
            raise ValueError(f"Invalid or duplicate record: {identifier}")
        ids.add(identifier)
        articles.append(f'<article class="archive-poem" id="{identifier}" aria-label="{date}">\n{html}\n</article>')
    sections.append(f'<section class="archive-year" id="year-{year}" aria-label="{year}">\n' + "\n".join(articles) + "\n</section>")
path = root / "index.html"
page = path.read_text(encoding="utf-8")
start, end = "<!-- archive:start -->", "<!-- archive:end -->"
if page.count(start) != 1 or page.count(end) != 1:
    raise ValueError("Archive markers missing or duplicated")
before, rest = page.split(start, 1)
_, after = rest.split(end, 1)
page = before + start + "\n" + "\n".join(sections) + "\n" + end + after
links = " ".join(f'<a href="#year-{f.stem}">{f.stem}</a>' for f in year_files)
page = re.sub(r'(<nav class="an-years" aria-label="Years">).*?(</nav>)', lambda m: m[1]+links+m[2], page, count=1, flags=re.S)
path.write_text(page, encoding="utf-8")
(root / "data" / "index.json").write_text(json.dumps({"schema": 1, "years": [f.stem for f in year_files]}, indent=2) + "\n", encoding="utf-8")
print(f"Rendered {len(ids)} dated entries; refreshed Worlding index")
