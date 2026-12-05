# 输出数据与交付

## 输出组织

默认一个HTML；多方案在页首列总览，每份独立编号和锚点。内部保留JSON及取证记录以便复评，用户指定纯文字时不强制生成HTML。

报告正文中的来源使用材料标题、日期、页码及需要的正式链接。实际文件路径、读取失败记录及处理日志留在内部取证文件。模型应确认哪些来源适合分享；生成器只转义文本，不会自动识别私人内容。

推荐内部取证字段：`source_id, title, locator, date, scope, verification_status`，每条需求关联来源；每条发现关联需求或来源。方案不能读取时仍生成明细状态，说明缺失条件。

## 生成器JSON

必填根字段：`title`、`date`、非空 `reviews`。每个方案必填 `id`、`title`、`conclusion`。`id`为唯一ASCII标识（如plan-a），只用于锚点。

```json
{
  "title": "产品方案批量评审",
  "date": "2026-10-27",
  "perspective": "产品负责人视角；模拟评审判断",
  "common_findings": ["仅填写经多份发现验证的共性问题"],
  "reviews": [{
    "id": "plan-a",
    "title": "客户拜访方案",
    "stage": "方案评审",
    "status": "需修改后复评",
    "conclusion": "具体结论及主要理由",
    "baseline": ["目标用户与场景", "R1：需得到的核心结果"],
    "strengths": ["保留的设计及理由"],
    "structural_issues": ["最多三项结构问题"],
    "findings": [{
      "priority": "critical",
      "location": "第3页，结果展示",
      "current": "材料实际呈现",
      "reason": "需求差距及影响",
      "action": "具体修改动作",
      "acceptance": "怎样核验修改到位",
      "basis": "R1；需求讨论记录，日期及段落",
      "nature": "需求差距／设计建议／待核"
    }],
    "flows": [{
      "title": "关键流程名称",
      "status": "建议流程，具体规则待评审",
      "trigger": "触发与用户目标",
      "input": "输入及必要前提",
      "steps": [{"actor": "用户或系统", "action": "动作", "output": "结果及位置"}],
      "branches": ["必要判断、失败、缺失或冲突的处理"],
      "completion": "完成状态、回看方式与验证条件"
    }],
    "example": {"label": "构造示例，非运行证据", "input": "原始输入", "process": "处理过程", "output": "用户结果", "next": "下一步使用"},
    "scope": [{"stage": "首版建议", "items": ["范围"], "acceptance": "完成判断", "dependencies": "依赖或待评估"}],
    "outline": ["主汇报页及其要回答的问题"],
    "pending": ["缺少的依据、待决策项与最小继续动作"]
  }]
}
```

除必填字段外可省略无关字段，不生成空框或捏造内容填满。`findings`每条必须有有效优先级及五项意见字段；`basis`、`nature`是可选显示字段，但内部分析仍须能说明依据。`flows`存在时须有触发、输入、步骤、必要分支说明及完成条件；无分支时写明本次流程不涉及条件分支。示例存在时必须标注类型。

`status`使用真实状态，例如“结构性预审／材料受阻／需修改后复评／方向可继续细化”；不要把缺信息和未评写成通过。最多三项结构问题不等于最多三条发现。

命令：

```bash
python3 <skill-dir>/scripts/render_review.py --input work/review.json --output output/proposal-review-v1.html
```

仅依赖Python标准库。默认保留文字品牌页眉；可用 `--logo <logo.png>` 指定经授权的PNG标识。不会自动读取外部服务或上传文件。

同名输出拒绝覆盖。需要新版本时更换输出路径，不能让工具自动改写源方案。所有输入文本按文本转义；不能用JSON插入原始HTML或执行脚本。

## 验证与报告

生成器验证数据结构、唯一方案ID、优先级和必要意见字段；这不等于事实核验。默认折叠意见，支持优先级筛选、展开、按方案隔离的流程切换；打印会显示全部意见与流程。

检查相对链接和资源、HTML/JS语法、敏感元信息及内容边界。实际浏览器检查桌面和手机、筛选与展开、流程切换、打印；没有浏览器证据只标结构完成。按用户需求选择是否导出PDF，不把打印按钮存在当作PDF已验收。
