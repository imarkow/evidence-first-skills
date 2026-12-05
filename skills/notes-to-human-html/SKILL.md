---
name: notes-to-human-html
description: "Convert raw notes, transcripts, or drafts into a polished single-file mobile-friendly HTML page; defer Chinese tone de-AI polishing rules to humanizer-zh."
---

# Notes To Human HTML

## Workflow

1. Identify audience, relationship, channel, and purpose from the prompt. If missing but important, ask one concise question; otherwise infer conservatively.
2. Extract the useful knowledge points from the raw text before designing. Keep what the audience recognized, asked about, or could act on. Drop noisy transcript fragments, private details, unsupported claims, and inside jokes that would not help the recipient.
3. Rewrite into a human first-person brief before rendering. Load `references/human-voice.md` when tone, respect, or authenticity matters.
4. Choose a visual style. If the user has not chosen one, offer 3-7 named styles from `references/style-options.md` with one-line tradeoffs. If they choose multiple, create separate HTML files and do not overwrite earlier versions.
5. Generate a single HTML file: inline CSS/JS only, mobile-first, readable on WeChat/in-app browsers, product names linked to official sites when available.
6. Validate before handing off: parse HTML, check JavaScript syntax if any script exists, count links, and compare visible text when creating style variants from the same content.

## Copy Rules

- Write like a real person sending a thoughtful follow-up, not a marketing page.
- Prefer concrete scenes, limits, and examples over broad AI slogans.
- Keep respectful phrasing for leaders: “供您参考”, “不成熟处请您指正”, “我个人近期实践”.
- Avoid fake certainty. Use “我现在的体会是”, “我更愿意把它当作”, “这个判断还需要持续验证”.
- Do not invent facts, numbers, product abilities, or official relationships. If the source text is vague, phrase it as observation or personal judgment.
- Remove phrases that sound like template AI writing: “赋能”, “颠覆式”, “全链路闭环”, “降本增效抓手”, “终极进阶”, unless the user explicitly wants that style.

## Rendering

For repeatable output, use `scripts/render_html_brief.py` after the copy has been rewritten into a JSON brief.

Minimum schema:

```json
{
  "title": "页面标题",
  "eyebrow": "给某某",
  "headline": "主标题",
  "subtitle": "一句副标题",
  "intro": ["开场说明"],
  "product_note": "文中带下划线的产品名称均可点击访问官网",
  "sections": [
    {
      "title": "章节标题",
      "kicker": "Optional English Kicker",
      "lead": "章节导语",
      "cards": [
        {
          "title": "产品或方法名",
          "url": "https://example.com",
          "tags": ["标签"],
          "paragraphs": ["正文，可用 [产品名](https://example.com) 内联链接"]
        }
      ]
    }
  ],
  "closing": {
    "title": "最后一段标题",
    "paragraphs": ["总结正文"],
    "principle": "一句原则"
  },
  "footer": "页脚"
}
```

Run:

```bash
python3 path/to/notes-to-human-html/scripts/render_html_brief.py \
  --content brief.json \
  --style executive \
  --output output.html
```

Available styles: `dune`, `swiss`, `executive`, `finance`, `magazine`, `notion`, `lab`.

## File Handling

- Default output name: `主题-风格-vN.html`.
- If a target file exists, create the next version rather than overwriting unless the user explicitly asks to overwrite.
- Keep one HTML file self-contained. Do not require a dev server for static output.
- If the page will be shared on WeChat, remind the user that local `file://` links only open on their own machine; the recipient needs a hosted HTTPS link or the HTML file itself.

## Validation Commands

Use equivalent checks after generation:

```bash
python3 - <<'PY'
from html.parser import HTMLParser
HTMLParser().feed(open("output.html", encoding="utf-8").read())
print("html ok")
PY
```

If the file contains JavaScript:

```bash
node - <<'NODE'
const fs = require("fs");
const html = fs.readFileSync("output.html", "utf8");
for (const [, code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(code);
console.log("js ok");
NODE
```
