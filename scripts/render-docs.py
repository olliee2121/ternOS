#!/usr/bin/env python3
"""Render the small TernOS Markdown manual to self-contained HTML without pip deps."""
from __future__ import annotations

import html
import re
import sys
from pathlib import Path


def inline(text: str) -> str:
    text = html.escape(text, quote=False)
    text = re.sub(r"`([^`]+)`", r"<code>\1</code>", text)
    text = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(r"\*([^*]+)\*", r"<em>\1</em>", text)

    def link(match: re.Match[str]) -> str:
        label, target = match.group(1), match.group(2)
        if target.endswith(".md"):
            target = target[:-3] + ".html"
        safe = html.escape(target, quote=True)
        rel = ' rel="noopener noreferrer"' if target.startswith(("https://", "http://")) else ""
        return f'<a href="{safe}"{rel}>{label}</a>'

    return re.sub(r"\[([^\]]+)\]\(([^)]+)\)", link, text)


def render_markdown(source: str) -> str:
    lines = source.splitlines()
    out: list[str] = []
    paragraph: list[str] = []
    list_kind: str | None = None
    in_code = False
    code: list[str] = []

    def flush_paragraph() -> None:
        nonlocal paragraph
        if paragraph:
            out.append("<p>" + inline(" ".join(x.strip() for x in paragraph)) + "</p>")
            paragraph = []

    def close_list() -> None:
        nonlocal list_kind
        if list_kind:
            out.append(f"</{list_kind}>")
            list_kind = None

    for raw in lines:
        line = raw.rstrip()
        if line.startswith("```"):
            flush_paragraph()
            close_list()
            if in_code:
                out.append("<pre><code>" + html.escape("\n".join(code)) + "</code></pre>")
                code = []
                in_code = False
            else:
                in_code = True
            continue
        if in_code:
            code.append(line)
            continue
        if not line.strip():
            flush_paragraph()
            close_list()
            continue
        heading = re.match(r"^(#{1,4})\s+(.+)$", line)
        if heading:
            flush_paragraph()
            close_list()
            level = len(heading.group(1))
            out.append(f"<h{level}>{inline(heading.group(2))}</h{level}>")
            continue
        if re.match(r"^\s*[-*]\s+", line):
            flush_paragraph()
            if list_kind != "ul":
                close_list()
                out.append("<ul>")
                list_kind = "ul"
            out.append("<li>" + inline(re.sub(r"^\s*[-*]\s+", "", line)) + "</li>")
            continue
        if re.match(r"^\s*\d+\.\s+", line):
            flush_paragraph()
            if list_kind != "ol":
                close_list()
                out.append("<ol>")
                list_kind = "ol"
            out.append("<li>" + inline(re.sub(r"^\s*\d+\.\s+", "", line)) + "</li>")
            continue
        if line.startswith("> "):
            flush_paragraph()
            close_list()
            out.append("<blockquote>" + inline(line[2:]) + "</blockquote>")
            continue
        paragraph.append(line)
    flush_paragraph()
    close_list()
    if in_code:
        out.append("<pre><code>" + html.escape("\n".join(code)) + "</code></pre>")
    return "\n".join(out)


def main() -> int:
    if len(sys.argv) != 3:
        print("Usage: render-docs.py <markdown-directory> <output-directory>", file=sys.stderr)
        return 2
    source_dir = Path(sys.argv[1])
    output_dir = Path(sys.argv[2])
    output_dir.mkdir(parents=True, exist_ok=True)
    files = sorted(source_dir.glob("*.md"))
    if not files:
        raise SystemExit(f"No Markdown files found in {source_dir}")
    for source in files:
        title = source.stem.replace("-", " ").title()
        text = source.read_text(encoding="utf-8")
        match = re.search(r"(?m)^#\s+(.+)$", text)
        if match:
            title = match.group(1).strip()
        body = render_markdown(text)
        html_doc = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><title>{html.escape(title)} · TernOS manual</title><style>
:root{{color-scheme:dark;--bg:#0b1118;--panel:#121c27;--text:#eaf1f7;--muted:#a3b2c0;--line:#263648;--accent:#69d5c2;--link:#9fc4ff}}*{{box-sizing:border-box}}body{{margin:0;background:var(--bg);color:var(--text);font:16px/1.7 system-ui,sans-serif}}header,main,footer{{max-width:900px;margin:auto;padding:18px 22px}}header{{border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center}}header a{{color:var(--text);text-decoration:none;font-weight:700}}main{{padding-top:38px;padding-bottom:60px}}a{{color:var(--link)}}h1,h2,h3{{letter-spacing:-.03em;line-height:1.2}}h1{{font-size:2.4rem}}h2{{margin-top:2rem}}code,pre{{background:#071019;border:1px solid var(--line);border-radius:8px}}code{{padding:2px 5px}}pre{{padding:15px;overflow:auto}}blockquote{{border-left:3px solid var(--accent);padding:8px 14px;background:var(--panel)}}li{{margin:5px 0}}footer{{border-top:1px solid var(--line);color:var(--muted);font-size:13px}}.crumb{{font-size:13px;color:var(--muted)}}
</style></head><body><header><a href="/">TernOS · Manual</a><a href="index.html">All topics</a></header><main><p class="crumb">TERNOS / DOCUMENTATION</p>{body}</main><footer>Purpose-built NAS and virtualisation appliance · Review security notes before exposing services.</footer></body></html>'''
        (output_dir / f"{source.stem}.html").write_text(html_doc, encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
