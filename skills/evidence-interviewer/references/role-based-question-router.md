# Role-Based Interview Router

## First Step: Confirm Role

Before generating questions, identify the interview role.

If the user did not state the role, ask:

```text
这轮按哪个岗位面？产品经理 / UX或UI交互设计师 / 开发或架构 / 其他？
```

If the user already stated the role, do not ask again. State the selected role at the top of the output.

If the resume title and user-stated role conflict, follow the user-stated role and add a short risk note. Example: `岗位按 UX 交互设计师处理；简历里有产品/管理表述，相关内容只作为辅助验证。`

## Role Routes

### Product Manager / AI Product Owner

Focus:

- Product positioning and boundaries
- User journey and lifecycle
- PRD quality and requirement trade-offs
- AI/Agent/RAG capability boundaries
- Metrics, ROI, commercialization, adoption
- Cross-functional ownership
- Evidence and decision loops

Pressure-test with:

- `这个指标怎么算？`
- `哪些是目标，哪些是上线后实测？`
- `你亲自定义了什么，还是只跟进落地？`
- `为什么不做成通用流程系统？`

Fail signals:

- Only tells business stories without metric definitions.
- Confuses demo, PRD, pilot, and production launch.
- Cannot separate user value, business value, and technical feasibility.
- Cannot state what not to build.

### UX / UI Interaction Designer

Focus:

- Information architecture
- Screen flow and task flow
- Interaction states and edge cases
- AI trust, evidence, confidence, and editable states
- Component systems and design tokens
- B-side information density
- Cross-platform layout: mobile, web, pad
- Usability validation and design handoff

Pressure-test with:

- `请现场设计一个核心页面/组件。`
- `这条 AI 结论证据不足时，界面怎么降级？`
- `哪些状态必须被组件覆盖？`
- `用户如何从结论反查原始证据？`
- `如何验证这不是好看，而是真的更快、更准？`

Pass answer should include:

- Concrete layout hierarchy, not just visual style.
- Component states: empty, loading, weak evidence, confirmed, disputed, edited, closed.
- Role-specific views for the different user roles in the scenario.
- Evidence traceability, versioning, and responsibility display for AI-generated content.
- Validation tasks and measurable UX criteria.

Fail signals:

- Only talks about emotion, polish, atmosphere, or visual trend.
- Designs AI conclusions as fixed truth without evidence state.
- Cannot describe interaction states, edge cases, or task closure.
- Turns B-side work surfaces into large marketing-style or C-side immersive pages.

Recommended output columns:

```markdown
| 题目/能力点 | 为什么这样问 | 合格答案要点 | 不通过关键点 | 继续追问 |
```

### Developer / Engineer

Focus:

- System boundaries and module ownership
- API/data contracts
- Frontend/backend/client responsibilities
- Performance, reliability, monitoring, fallback
- Security, permissions, privacy, compliance
- Release quality, gray release, rollback
- Code ownership vs integration work
- Incident review and engineering trade-offs

Pressure-test with:

- `请画完整调用链和数据流。`
- `你负责哪一层代码？核心类/模块叫什么？`
- `性能指标优化前后是多少？如何采样？`
- `线上故障怎么发现、降级、回滚？`
- `这个方案为什么不用更简单的实现？`

Pass answer should include:

- Concrete modules, interfaces, data structures, and runtime flow.
- Metrics with sample, percentile, before/after, and monitoring source.
- Failure modes and fallback behavior.
- Clear distinction between personal implementation, team implementation, and vendor/platform capability.

Fail signals:

- Calls UI rendering or integration work "AI architecture" without model/data/service ownership.
- Uses broad terms like architecture, performance, stability without metrics or code boundaries.
- Cannot explain rollback, observability, or incident handling.
- Claims ownership of platform decisions but only implemented client-side display.

Recommended output columns:

```markdown
| 题目/能力点 | 判定原因 | 合格答案要点 | 不通过关键点 | 继续追问 |
```

### Architect / Tech Lead / Engineering Manager

Focus:

- Architecture trade-offs and long-term maintainability
- Team execution model and review mechanism
- Technical strategy, standards, governance
- Risk management, quality system, incident response
- Platform reuse and migration plans

Fail signals:

- Only describes hands-on coding, with no governance or scaling view.
- Cannot explain why a design was selected over alternatives.
- Uses team outcomes without stating decision ownership.

## Scenario Adaptation

当用户提供具体业务场景时，把场景的生命周期、证据要求和反馈机制映射到对应岗位的题目（产品：边界与指标；设计：页面、组件与状态；开发：数据模型、权限、审计与回滚）。

## Output Discipline

- Do not use one generic question set for every role.
- Do not pressure a UX candidate as if they were an AI product manager unless the user explicitly asks.
- Do not pressure a developer as if they owned product strategy unless the resume claims it.
- If a candidate is cross-functional, separate `主岗位必问` and `跨岗加压题`.
- End with `建议优先追问` listing the 4-6 highest-signal questions.
