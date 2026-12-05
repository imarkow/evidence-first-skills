# evidence-first-skills

> **让 AI 不再编造事实、不再静默覆盖文件、不再写出“赋能/闭环/抓手”式的模板腔。**
> 一套**证据优先、默认只读预演、人话输出**的跨平台 Agent Skills 套件，原生适配 **Claude Code**、**OpenAI Codex**、**Cursor** 与 **Antigravity**。

[English](README.md) · **简体中文**

---

## 为什么需要这套 Skills？

在高频使用 Coding Agent 处理真实工作流（写产品评审、整理散落文件、把录音纪要发给协作者、做候选人面试、写复杂提问）时，最常见三类失真与风险：

1. **幻觉式补全**：上下文缺少条件时，AI 倾向自己编造技术栈、日期或验收结论，把“推断”写成“事实”。
2. **黑盒高风险操作**：让 AI 整理目录或更新文档时，容易出现静默覆盖、误删或误判定稿。
3. **浓重的 AI 模板腔**：生成的总结与汇报充斥空洞口号，放到真实协作群或手机端阅读时显得极不专业。

**`evidence-first-skills`** 从长期实战工作流中抽象而来，采用 **“声明式指令契约 (`SKILL.md`) + 零依赖确定性脚本 (`scripts/`) + 按需加载参考 (`references/`)”** 解决上述问题。

---

## 四大核心设计哲学

| 原则 | 具体机制 | 带来的实际收益 |
|---|---|---|
| **1. Evidence-First 证据分层** | 严格区分**已证实事实 / 观察 / 推断 / 待核缺口**；缺少条件时显式占位，严禁虚构 | 评审、面试与提问零幻觉，每条结论可回溯依据 |
| **2. Preview-by-Default 默认只读** | 目录整理与批量操作默认只输出**只读元数据盘点与 SHA-256 冻结清单**，执行入口默认禁用写入 | 零误删覆盖风险，人机授权边界清晰 |
| **3. De-AI Human Voice 去 AI 味** | 禁用“赋能、抓手、全链路闭环”等模板黑话，用克制、真实的第一人称与具体场景表达 | 发给同事、客户或业务负责人可直接阅读 |
| **4. Self-Contained 确定性交付** | 借助 Python / Node.js 本地脚本生成**单文件内联 HTML**，自带结构与安全校验，无需服务器 | 浏览器与移动端双击即开，零第三方包依赖 |

---

## 包含的 Skills 一览

| Skill | 一句话定位 | 核心机制与配套脚本 | 典型输入 → 输出 |
|---|---|---|---|
| [`proposal-review`](skills/proposal-review/SKILL.md) | 产品/技术方案八维度评审专家 | 五段式修改意见（位置→现状→原因→动作→复评标准）+ [`render_review.py`](skills/proposal-review/scripts/render_review.py) | 方案文档/PRD/原型 → 分级修改清单 + 交互式单文件评审 HTML |
| [`notes-to-human-html`](skills/notes-to-human-html/SKILL.md) | 去 AI 味单文件移动简报生成器 | 7 套内置视觉主题（`dune` / `swiss` / `executive` / `finance` / `magazine` / `notion` / `lab`）+ [`render_html_brief.py`](skills/notes-to-human-html/scripts/render_html_brief.py) | 杂乱笔记/逐字稿 → 克制得体的单文件移动友好 HTML |
| [`workspace-organizer`](skills/workspace-organizer/SKILL.md) | 本地文档族安全整理与预检工具 | 只读盘点 [`inventory-source.mjs`](skills/workspace-organizer/scripts/inventory-source.mjs) + SHA-256 校验 [`check-plan.mjs`](skills/workspace-organizer/scripts/check-plan.mjs) | 零散目录/多版本文件 → 归类与重复候选预演（零覆盖） |
| [`evidence-interviewer`](skills/evidence-interviewer/SKILL.md) | 证据导向面试出题与追问框架 | 5–8 条“主张账本” + N/A 诚实评分 + 单步最小信息增益追问 | 简历 + JD / 面试记录 → 针对性深挖题 / 单步追问 / 评估 |
| [`polish-prompt`](skills/polish-prompt/SKILL.md) | 对齐 8 个常见 AI 协作维度的提问润色器 | 对齐角色、背景、步骤、约束、验收等 8 个维度，缺项用 `【待补充】` 标出 | 一句口语提问 → 结构化可直接复制的高分 Prompt |

---

## 快速安装与本地测试

### 环境要求
- **Python 3.9+**（仅用标准库，无需 `pip install`）
- **Node.js 18+**（用于 `workspace-organizer` 脚本及安全测试）

### 接入你的 AI 客户端

```bash
git clone https://github.com/imarkow/evidence-first-skills.git
cd evidence-first-skills

# 方式 1：接入项目级通用目录（OpenAI Codex / Antigravity / .agents 标准）
mkdir -p /path/to/your-project/.agents/skills
cp -R skills/* /path/to/your-project/.agents/skills/

# 方式 2：软链至全局 Claude Code（方便后续 git pull 同步更新）
mkdir -p ~/.claude/skills
ln -s "$(pwd)/skills/"* ~/.claude/skills/

# 方式 3：软链至全局 .agents（Cursor / Codex）
mkdir -p ~/.agents/skills
ln -s "$(pwd)/skills/"* ~/.agents/skills/
```

### 运行示例渲染与全量验证

```bash
# 运行 Python 单元测试（技能契约、死链检查、HTML 渲染器全覆盖）
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p "test_*.py" -v

# 运行 workspace-organizer Node.js 安全与策略测试
node --test skills/workspace-organizer/tests/*.test.mjs

# 运行仓库脱敏门禁检查
bash tests/check_sanitization.sh

# 可选：严格模式（要求本地 .sanitize-terms.local.txt 存在，该文件已被 git 忽略）
SANITIZE_STRICT=1 bash tests/check_sanitization.sh
```

> **私有词表说明**：自定义本地敏感词表请放在 `.sanitize-terms.local.txt`（已被 `.gitignore` 忽略，永不提交）。在严格检查场景或 CI 中可设置 `SANITIZE_STRICT=1`。

---

## License

基于 [MIT License](LICENSE) 开源发布。
