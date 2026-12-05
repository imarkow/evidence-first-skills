# 冻结计划与只读核验

**当前状态：扫描、计划预检及移动后结果检查可用；自动移动与回滚未验收，执行入口已禁用写入。** 不得调用其他命令绕过禁用，不把计划检查通过写成已移动。

## 最小计划

沿用 [schemaVersion 1 示例](../assets/execution-plan.example.json)。计划放现有任务work的本批目录，不每天建业务包。

- batchId、mode（organize/daily）、createdAt（含时区）、timezone；operation明写move或copy，旧计划省略按copy兼容。
- sourceRoots、targetRoot为明确绝对路径；units含unitId、kind（bundle/file）、sourceRoot、targetRoot。
- files逐项itemId、unitId、source、target、relativePath、expected（bytes、mtimeMs、sha256）；整体包内部relativePath保持。
- directories列明确空目录；excluded列path、reason、contentInspected:false，不参与迁移或删除。

文档族/角色/确认依据沿用索引或单位说明，可作为附加字段纳入摘要，不建新数据库。未分类项分离为预览待核，不强行填默认项目；检查器拒绝明确unclassified的执行计划。

检查器只核列出项，不发现遗漏。复杂包保留扫描完整性与逐项映射；有排除项不能称完整工程已迁移，空清单不能宣称通过。

## 只读检查与预览

```sh
node "<skill>/scripts/check-plan.mjs" --plan "<plan.json>" --phase pre
node "<skill>/scripts/execute-plan.mjs" --workspace "<工作区>" --plan "<plan.json>"
```

默认只输出JSON，不写文件、不建锁/回执。execute-plan仅接受一个明确工作区内的move计划；传apply true或rollback true会在读取计划前返回execution_disabled_pending_safety_review，不执行任何写入。名称保留为统一入口，不能据名称推定具备执行能力。

planDigest对完整计划稳定序列化后取SHA-256；改映射/指纹须重预览、核授权，不沿用旧摘要。预览可用expect-digest确认计划未变，检查通过不代替当前授权。

pre包括ready、skipped_identical、already_moved、conflict、source_changed、blocked。already_moved只证明当前源不在、目标匹配，不证明由本批移动，不能据此认领或恢复文件。预先存在的同内容目标只列重复候选，不移除源。

哈希前检查路径/云占位元数据；疑似占位或稀疏文件保守阻断。指纹要求bytes和SHA完全一致，mtime只允许≤0.001毫秒表示差；读取期间仍查真实变化。符号链接、敏感/运行/归档路径、目标碰撞均阻止核验通过。

## 结果核验与最少记录

对已有、另行获准完成的操作，可只读检查结果：

```sh
node "<skill>/scripts/check-plan.mjs" --plan "<plan.json>" --phase post-move --expect-digest "<冻结摘要>"
node "<skill>/scripts/check-plan.mjs" --plan "<复制plan.json>" --phase post --expect-digest "<冻结摘要>"
```

post-move要求源不存在且目标符合冻结指纹，成功为move_verified；post保留copy_verified语义。仅证明列出文件当前状态，不证明谁移动、范围完整、元数据保真或业务验收。

普通预览直接回复；需要正式计划时最少保留plan及现有任务记录中的范围、授权、结果和阻塞。复杂包再附inventory/依赖证据，不强制每次七份报告。当前不生成执行回执。

## 尚待完成的执行安全条件

初版字节复制后移源未完整保留macOS扩展属性/权限/硬链接，已撤回实际执行代码。后续实现必须同时满足：文件内容及必要元数据保真、不覆盖、计划摘要绑定、源变化检查、协同锁、中断所有权证据及回滚不覆盖新文件。未经实现验证不能称“可安全重跑/回滚”。

同文件系统保留inode的候选修复补丁未获自动审批，未执行；需要补足针对该实现的授权及临时夹具正确性证据。现阶段不重试、不另换脚本执行该操作。copy、跨工作区迁移、archive、恢复暂存、删除均没有可用自动执行命令。

Windows实机、真实云占位、跨文件系统、断电、非协同竞争、业务材料迁移均未验收。哈希通过不代表HTML动态资源、视觉、声音或业务内容验收，需另核并记录。
