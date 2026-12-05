# 每日汇报导航（按需）

这是 `workspace-organizer` 的可选步骤，不是第二入口。只要归位零散文件时按 [日常归位](daily-file-routing.md) 完成，不强制建汇报日目录。

## 限定来源和版本

只消费用户明确来源、本次识别文档族、现有索引和有限相邻版本/依赖。取消默认扫描全部项目生命周期目录。记录日期、Asia/Shanghai、cutoffAt、覆盖与未读范围；mtime不证明当日交付。

用主题＋受众/用途＋业务记录确定稳定reportId，沿用已有条目；记录主项目、权威入口、工作版、确认依据、源/导出/依赖，分别标记：

- selectionStatus：confirmed_final / candidate / needs_review / superseded；
- verificationStatus：unreadable / structure_checked / runtime_pending / verified；
- deliveryStatus：unknown / not_sent / sent_verified（需要直接发送证据）。

明确文件/版本确认或可定位验收支持confirmed_final；版本说明须指向这样的依据。最大版本、mtime、文件名不能单独定稿。候选不挤掉确认版，确认与可用性/发送独立。格式之间需核对应，不能称未核实的全套最终版。

## 复用导航，减少产物

复用 `04-reports/00-index/daily-reports/index.md` 和已有日索引。不存在的文件仅在确实需要跨项目汇报入口时建立。日索引链接业务位置、按reportId更新，零变化不建空包。

已有reports.json继续用；只有机器消费需要才新增。清理候选/执行记录仅在确有任务时产生，不每次强制README＋JSON＋清理报告＋runs。工作材料留真实生命周期位置，有正式交付依据才进入50。独立离线包须有用途/授权并标日期快照与权威位置，导航不冒充离线包。

报告实际范围、组数、确认/候选/待核、变化、配套缺失与执行动作；没有清理任务不强算清理体积。

## 清理与记忆

原始证据、唯一源、引用资源、确认结果、有决策价值历史版和未决候选继续保留。完全相同且位置冗余的副本、已验证可重建中间件只列候选，核引用和保留依据后按准确清单的清理授权处理。不可读、依赖未知、争议或已变材料不处理。

可恢复清理遵守 [恢复暂存](recovery-staging.md)，不自动永久删除。每日复盘/跨账号记忆沿用知识库现有协议和导出入口，导航不复制正文，不改记忆任务职责。
