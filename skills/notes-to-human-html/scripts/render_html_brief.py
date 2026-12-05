#!/usr/bin/env python3
"""Render a rewritten brief JSON into a single-file mobile HTML page."""

from __future__ import annotations

import argparse
import html
import json
import re
from pathlib import Path
from typing import Any


STYLE_CHOICES = ("dune", "swiss", "executive", "finance", "magazine", "notion", "lab")


STYLE_LABELS = {
    "dune": "沙丘风",
    "swiss": "瑞士国际主义",
    "executive": "企业内参风",
    "finance": "金融研究备忘录",
    "magazine": "电子杂志风",
    "notion": "知识库风",
    "lab": "AI Lab Notebook",
}


THEMES = {
    "dune": {
        "scheme": "dark",
        "bg": "#16100b",
        "surface": "rgba(34, 24, 15, .78)",
        "surface2": "rgba(255, 241, 205, .065)",
        "text": "#fff2d2",
        "muted": "rgba(255, 242, 210, .70)",
        "accent": "#f3c96f",
        "accent2": "#c68f4e",
        "line": "rgba(243, 201, 111, .24)",
        "font_head": '"Songti SC", "STSong", "Noto Serif CJK SC", serif',
        "font_body": '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif',
        "radius": "0",
        "shadow": "0 24px 70px rgba(0, 0, 0, .24)",
        "body_bg": "radial-gradient(circle at 20% 8%, rgba(243, 201, 111, .18), transparent 28rem), linear-gradient(180deg, #120d08 0%, #25180e 52%, #120d08 100%)",
    },
    "swiss": {
        "scheme": "light",
        "bg": "#f6f5ef",
        "surface": "rgba(255, 255, 255, .86)",
        "surface2": "#f0eee6",
        "text": "#111111",
        "muted": "rgba(17, 17, 17, .68)",
        "accent": "#0057ff",
        "accent2": "#ff4d00",
        "line": "rgba(17, 17, 17, .16)",
        "font_head": '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif',
        "font_body": '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif',
        "radius": "0",
        "shadow": "none",
        "body_bg": "linear-gradient(90deg, rgba(0, 87, 255, .08) 0 1px, transparent 1px 34px), linear-gradient(180deg, #f8f7f2, #efede5)",
    },
    "executive": {
        "scheme": "light",
        "bg": "#f4f1ea",
        "surface": "rgba(255, 255, 255, .72)",
        "surface2": "rgba(30, 107, 111, .065)",
        "text": "#17202a",
        "muted": "rgba(23, 32, 42, .70)",
        "accent": "#1e6b6f",
        "accent2": "#b9892e",
        "line": "rgba(23, 32, 42, .13)",
        "font_head": '"Songti SC", "STSong", "Noto Serif CJK SC", serif',
        "font_body": '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif',
        "radius": "8px",
        "shadow": "0 18px 46px rgba(23, 32, 42, .08)",
        "body_bg": "linear-gradient(180deg, rgba(30, 107, 111, .11), transparent 320px), radial-gradient(circle at 95% 10%, rgba(185, 137, 46, .16), transparent 280px), #f4f1ea",
    },
    "finance": {
        "scheme": "dark",
        "bg": "#0d1417",
        "surface": "rgba(20, 32, 36, .86)",
        "surface2": "rgba(151, 191, 86, .075)",
        "text": "#eef5ea",
        "muted": "rgba(238, 245, 234, .68)",
        "accent": "#97bf56",
        "accent2": "#d6a84f",
        "line": "rgba(151, 191, 86, .22)",
        "font_head": '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif',
        "font_body": '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif',
        "radius": "4px",
        "shadow": "0 18px 48px rgba(0, 0, 0, .24)",
        "body_bg": "linear-gradient(180deg, #0d1417, #131d20 48%, #0d1417), linear-gradient(90deg, rgba(151, 191, 86, .05) 0 1px, transparent 1px 32px)",
    },
    "magazine": {
        "scheme": "light",
        "bg": "#f2eadc",
        "surface": "rgba(255, 251, 241, .82)",
        "surface2": "rgba(112, 55, 36, .06)",
        "text": "#251b14",
        "muted": "rgba(37, 27, 20, .70)",
        "accent": "#8b2f21",
        "accent2": "#b07a32",
        "line": "rgba(37, 27, 20, .14)",
        "font_head": '"Songti SC", "STSong", "Noto Serif CJK SC", serif',
        "font_body": '"Songti SC", "STSong", "Noto Serif CJK SC", serif',
        "radius": "4px",
        "shadow": "0 18px 42px rgba(37, 27, 20, .08)",
        "body_bg": "linear-gradient(180deg, #f8f1e5, #eadfcc)",
    },
    "notion": {
        "scheme": "light",
        "bg": "#fbfbfa",
        "surface": "#ffffff",
        "surface2": "#f4f4f2",
        "text": "#1f1f1f",
        "muted": "rgba(31, 31, 31, .66)",
        "accent": "#2f6fed",
        "accent2": "#8a8a8a",
        "line": "rgba(31, 31, 31, .12)",
        "font_head": 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif',
        "font_body": 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif',
        "radius": "8px",
        "shadow": "0 10px 30px rgba(0, 0, 0, .05)",
        "body_bg": "#fbfbfa",
    },
    "lab": {
        "scheme": "dark",
        "bg": "#08090b",
        "surface": "rgba(20, 22, 26, .92)",
        "surface2": "rgba(255, 255, 255, .045)",
        "text": "#f4f4f0",
        "muted": "rgba(244, 244, 240, .66)",
        "accent": "#9bdcff",
        "accent2": "#f7e36d",
        "line": "rgba(155, 220, 255, .18)",
        "font_head": 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
        "font_body": '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif',
        "radius": "6px",
        "shadow": "0 18px 48px rgba(0, 0, 0, .32)",
        "body_bg": "linear-gradient(180deg, #08090b, #101216), linear-gradient(90deg, rgba(155, 220, 255, .05) 0 1px, transparent 1px 28px)",
    },
}


def e(value: Any) -> str:
    return html.escape(str(value or ""), quote=True)


def render_inline(text: Any) -> str:
    raw = str(text or "")
    parts: list[str] = []
    pattern = re.compile(r"\[([^\]]+)\]\((https?://[^)\s]+)\)")
    pos = 0
    for match in pattern.finditer(raw):
        parts.append(html.escape(raw[pos : match.start()]))
        label, url = match.groups()
        parts.append(f'<a class="inline-link" href="{e(url)}" target="_blank" rel="noreferrer">{e(label)}</a>')
        pos = match.end()
    parts.append(html.escape(raw[pos:]))
    rendered = "".join(parts)
    rendered = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", rendered)
    return rendered


def as_list(value: Any) -> list[Any]:
    if value is None:
        return []
    if isinstance(value, list):
        return value
    return [value]


def css(theme: dict[str, str]) -> str:
    return f"""
    :root {{
      --bg: {theme["bg"]};
      --surface: {theme["surface"]};
      --surface2: {theme["surface2"]};
      --text: {theme["text"]};
      --muted: {theme["muted"]};
      --accent: {theme["accent"]};
      --accent2: {theme["accent2"]};
      --line: {theme["line"]};
      --head: {theme["font_head"]};
      --body: {theme["font_body"]};
      --radius: {theme["radius"]};
      --shadow: {theme["shadow"]};
      --max: 840px;
    }}
    * {{ box-sizing: border-box; }}
    html {{ background: var(--bg); scroll-behavior: smooth; }}
    body {{
      margin: 0;
      min-height: 100vh;
      color: var(--text);
      font-family: var(--body);
      letter-spacing: 0;
      -webkit-font-smoothing: antialiased;
      text-rendering: optimizeLegibility;
      background: {theme["body_bg"]};
    }}
    .progress {{
      position: fixed;
      inset: 0 auto auto 0;
      width: 0;
      height: 3px;
      z-index: 20;
      background: linear-gradient(90deg, var(--accent), var(--accent2));
    }}
    .page {{
      width: min(100%, var(--max));
      margin: 0 auto;
      padding: 0 18px 56px;
    }}
    .topbar {{
      position: sticky;
      top: 0;
      z-index: 10;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      min-height: 54px;
      padding: 12px 0 10px;
      border-bottom: 1px solid var(--line);
      color: var(--muted);
      font: 10px/1.4 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      letter-spacing: .1em;
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
    }}
    .mark {{ display: flex; align-items: center; gap: 8px; }}
    .dot {{ width: 16px; height: 16px; border-radius: 50%; background: var(--accent); box-shadow: inset 0 0 0 4px color-mix(in srgb, var(--surface), transparent 20%); }}
    .date {{ text-align: right; }}
    .hero {{
      min-height: 76svh;
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      padding: 42px 0 38px;
      border-bottom: 3px solid var(--accent);
    }}
    .eyebrow {{
      width: fit-content;
      padding: 7px 10px;
      border: 1px solid var(--line);
      background: var(--surface2);
      color: var(--muted);
      font: 11px/1.2 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      letter-spacing: .12em;
    }}
    h1 {{
      margin: 18px 0 0;
      color: var(--text);
      font-family: var(--head);
      font-size: clamp(44px, 13vw, 98px);
      line-height: .96;
      font-weight: 900;
      overflow-wrap: break-word;
    }}
    .subtitle {{
      margin: 20px 0 0;
      color: var(--text);
      font-family: var(--head);
      font-size: clamp(20px, 5.4vw, 32px);
      line-height: 1.28;
      font-weight: 700;
    }}
    .note, p {{
      margin: 0;
      color: var(--muted);
      font-size: 15px;
      line-height: 1.86;
    }}
    .note {{ margin-top: 22px; max-width: 700px; }}
    p + p {{ margin-top: 12px; }}
    .product-note {{
      margin-top: 14px;
      color: var(--muted);
      font: 10px/1.6 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      letter-spacing: .08em;
    }}
    .chain {{
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 7px;
      margin-top: 26px;
    }}
    .chain a {{
      min-height: 64px;
      padding: 9px 8px;
      border: 1px solid var(--line);
      background: var(--surface2);
      color: var(--text);
      text-decoration: none;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }}
    .chain small {{ color: var(--muted); font: 10px/1 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }}
    .chain span {{ font-size: 13px; line-height: 1.25; font-weight: 800; }}
    section {{
      position: relative;
      margin: 28px 0;
      padding: 25px 16px;
      border: 1px solid var(--line);
      border-radius: var(--radius);
      background: var(--surface);
      box-shadow: var(--shadow);
      overflow: hidden;
    }}
    section::before {{
      content: attr(data-index);
      position: absolute;
      top: -12px;
      right: 12px;
      color: color-mix(in srgb, var(--accent), transparent 88%);
      font: 900 88px/1 var(--head);
      pointer-events: none;
    }}
    .section-head {{ position: relative; z-index: 1; margin-bottom: 18px; }}
    .kicker {{
      margin: 0 0 8px;
      color: var(--accent);
      font: 10px/1.4 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      letter-spacing: .16em;
      text-transform: uppercase;
    }}
    h2 {{
      margin: 0;
      color: var(--text);
      font-family: var(--head);
      font-size: clamp(27px, 7vw, 48px);
      line-height: 1.1;
      font-weight: 850;
    }}
    .lead {{ margin-top: 12px; }}
    .cards {{ display: grid; gap: 13px; position: relative; z-index: 1; }}
    .card {{
      padding: 17px 15px;
      border: 1px solid var(--line);
      border-left: 4px solid var(--accent);
      border-radius: calc(var(--radius) * .8);
      background: var(--surface2);
    }}
    .card h3 {{
      margin: 0 0 10px;
      color: var(--text);
      font-family: var(--head);
      font-size: 22px;
      line-height: 1.25;
    }}
    a {{ color: inherit; }}
    .tool-link, .inline-link {{
      text-decoration: none;
      border-bottom: 1px solid color-mix(in srgb, var(--accent), transparent 42%);
      padding-bottom: 1px;
    }}
    .tagrow {{ display: flex; flex-wrap: wrap; gap: 7px; margin-bottom: 12px; }}
    .tag {{
      display: inline-flex;
      align-items: center;
      min-height: 24px;
      padding: 4px 8px;
      border: 1px solid var(--line);
      background: color-mix(in srgb, var(--accent), transparent 92%);
      color: var(--muted);
      font: 10px/1.2 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }}
    strong {{ color: var(--text); font-weight: 800; }}
    .closing {{
      margin-top: 34px;
      padding: 28px 18px 32px;
      border: 1px solid var(--line);
      border-radius: var(--radius);
      background: linear-gradient(135deg, color-mix(in srgb, var(--accent), transparent 84%), var(--surface));
      box-shadow: var(--shadow);
    }}
    .closing .sentence {{
      margin-top: 16px;
      color: var(--muted);
      font-family: var(--head);
      font-size: 20px;
      line-height: 1.62;
      font-weight: 650;
    }}
    .first-principle {{
      margin-top: 18px;
      padding-top: 16px;
      border-top: 1px solid var(--line);
      color: var(--text);
      font-family: var(--head);
      font-size: 21px;
      line-height: 1.55;
      font-weight: 760;
    }}
    .footer {{
      padding: 30px 4px 0;
      color: var(--muted);
      text-align: center;
      font: 10px/1.8 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      letter-spacing: .08em;
    }}
    @media (min-width: 720px) {{
      .page {{ padding-left: 28px; padding-right: 28px; }}
      section {{ padding: 30px 24px; }}
      .cards.two {{ grid-template-columns: repeat(2, minmax(0, 1fr)); }}
      .chain {{ grid-template-columns: repeat(5, minmax(0, 1fr)); }}
    }}
    @media (max-width: 430px) {{
      .page {{ padding-left: 14px; padding-right: 14px; }}
      .note, p {{ font-size: 14px; }}
      .chain a {{ padding: 8px 6px; }}
      .chain span {{ font-size: 12px; }}
      section {{ padding: 23px 15px; }}
    }}
    """


def render_card(card: dict[str, Any]) -> str:
    title = e(card.get("title", ""))
    url = card.get("url")
    if url:
        title_html = f'<a class="tool-link" href="{e(url)}" target="_blank" rel="noreferrer">{title}</a>'
    else:
        title_html = title
    tags = "".join(f'<span class="tag">{e(tag)}</span>' for tag in as_list(card.get("tags")))
    paragraphs = "".join(f"<p>{render_inline(p)}</p>" for p in as_list(card.get("paragraphs")))
    return f"""
        <article class="card">
          <h3>{title_html}</h3>
          {f'<div class="tagrow">{tags}</div>' if tags else ''}
          {paragraphs}
        </article>
    """


def render(data: dict[str, Any], style: str) -> str:
    theme = THEMES[style]
    sections = as_list(data.get("sections"))
    nav = "".join(
        f'<a href="#s{i}"><small>{i:02d}</small><span>{e(section.get("nav") or section.get("title") or f"章节 {i}")}</span></a>'
        for i, section in enumerate(sections, 1)
    )
    section_html = []
    for i, section in enumerate(sections, 1):
        cards = as_list(section.get("cards"))
        section_html.append(
            f"""
    <section id="s{i}" data-index="{i:02d}">
      <div class="section-head">
        {f'<p class="kicker">{e(section.get("kicker"))}</p>' if section.get("kicker") else ''}
        <h2>{e(section.get("title"))}</h2>
        {f'<p class="lead">{render_inline(section.get("lead"))}</p>' if section.get("lead") else ''}
      </div>
      <div class="cards {'two' if len(cards) == 2 else ''}">
        {''.join(render_card(card) for card in cards)}
      </div>
    </section>
            """
        )
    intro = "".join(f'<p class="note">{render_inline(p)}</p>' for p in as_list(data.get("intro")))
    closing = data.get("closing") or {}
    closing_paragraphs = "".join(f'<p class="sentence">{render_inline(p)}</p>' for p in as_list(closing.get("paragraphs")))
    principle = closing.get("principle")
    return f"""<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="color-scheme" content="{theme["scheme"]}">
  <title>{e(data.get("title") or data.get("headline") or "HTML Brief")}</title>
  <style>{css(theme)}</style>
</head>
<body>
  <div class="progress" id="progress" aria-hidden="true"></div>
  <main class="page">
    <nav class="topbar" aria-label="页面信息">
      <div class="mark"><span class="dot" aria-hidden="true"></span><span>{e(data.get("top_label") or "AI 实战小结")}</span></div>
      <div class="date">{e(STYLE_LABELS[style])}</div>
    </nav>
    <header class="hero">
      <div class="eyebrow">{e(data.get("eyebrow") or "Brief")}</div>
      <h1>{e(data.get("headline") or data.get("title") or "Brief").replace(chr(10), "<br>")}</h1>
      {f'<div class="subtitle">{render_inline(data.get("subtitle"))}</div>' if data.get("subtitle") else ''}
      {intro}
      {f'<p class="product-note">{e(data.get("product_note"))}</p>' if data.get("product_note") else ''}
      <div class="chain" aria-label="章节导航">{nav}</div>
    </header>
    {''.join(section_html)}
    {f'''
    <section class="closing" data-index="∞">
      <div class="section-head"><h2>{e(closing.get("title") or "小结")}</h2></div>
      {closing_paragraphs}
      {f'<div class="first-principle">{render_inline(principle)}</div>' if principle else ''}
    </section>
    ''' if closing else ''}
    {f'<footer class="footer">{e(data.get("footer"))}</footer>' if data.get("footer") else ''}
  </main>
  <script>
    const progress = document.getElementById("progress");
    const updateProgress = () => {{
      const scrollTop = window.scrollY || document.documentElement.scrollTop;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      progress.style.width = max > 0 ? Math.min(100, Math.max(0, scrollTop / max * 100)) + "%" : "0";
    }};
    updateProgress();
    window.addEventListener("scroll", updateProgress, {{ passive: true }});
  </script>
</body>
</html>
"""


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--content", required=True, help="Path to rewritten brief JSON.")
    parser.add_argument("--style", choices=STYLE_CHOICES, default="executive")
    parser.add_argument("--output", required=True, help="Output HTML path.")
    args = parser.parse_args()

    data = json.loads(Path(args.content).read_text(encoding="utf-8"))
    output = Path(args.output)
    output.write_text(render(data, args.style), encoding="utf-8")
    print(f"wrote {output}")


if __name__ == "__main__":
    main()
