# 背单词录入

在 DSH 对话里提供中文、英文两列的词表，说明年级和单元。每张独立词表单独预览。暂不自动切换学生计划或直接开放词库。

1. 用 tiku_weekly_vocab_preview 提供 title、grade、unit、可选 school 以及按原文排序的 words，每行包含 word 与 meaning。一次最多 1000 条。重复英文需先核实多义或转录问题。
2. 展示全部词条、年级、单元、数量和接收人数 0。教师检查来源和释义。修改后重新预览。
3. 经教师明确确认后，用 tiku_weekly_vocab_submit 提供 previewId 和 confirm=true。仅原教师可用，预览保留 15 分钟，重启后失效。提交时核验回执中的提交人、词条与顺序。
4. 成功时显示审核草稿编号和“已提交审核”。如网络中断，请先核对审核记录再决定是否重提。学生开放是独立操作。

运行 node --test test/vocab.mjs 验证预览和提交保护。

## 仅向一名学生开放

配套题库接口 /api/teacher/private-vocab 需单独审核和部署。若不可用，请停在提交审核，不可用管理密钥、公开词书、切换计划或重建进度代替。

1. 仅使用本人提交、经平台服务端审核并有版本凭据的学校同步词表。历史审核单缺凭据时先联系平台复核。
2. 用 tiku_weekly_vocab_private_preview 提交 draftId、classId、studentId、studentName。逐字匹配最新班籍并核对词表全文、人数 1 和私有状态。已开放可直接复核，不用再提交。
3. 老师明确确认后，由原账号在 15 分钟内调用 tiku_weekly_vocab_private_open，使用本次 previewId 和 confirm=true。服务器复核权限、班籍、词表指纹、背单词资格和私有归属。
4. 只有 verified 为 true 才可报告成功。超时或回读不符请先重新预览，检查原学生、原审核单和词书编号。相同审核单和学生复用私有词书，计划和进度保持原样。
