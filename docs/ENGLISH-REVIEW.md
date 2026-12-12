# 英语单元复习试用

## 给备课老师

做期末复习时可直接复制[期末备课提示词](ENGLISH-FINAL-PROMPT.md)。

先选一讲，提供原课件、教材版本、年级、单元、课时分钟数和希望学生课末能做的事。附上可用的听力和正式题清单。材料里无需出现学生姓名或成绩。

将下面这段和样例 JSON 一起交给备课助手。

> 请把我提供的这一讲改成英语单元复习课。沿用所附 JSON 的结构，用本课材料替换所有示例。按课堂顺序安排专题和分钟数，总时长与课时一致。词汇补音标、词形、搭配、易混用法和纠错。语法有情境例句与自检。阅读逐字引用原句证据并解释干扰项。写作配提纲、时态、句型、自查和教师评分要点。每段给老师提问、可能错因、追问与板书。安排次日和第七天复习。材料没有的录音和平台题号留空，缺资料单列说明。先生成一份新 JSON 和师生两份本地预览，不覆盖原课、不写草稿、不上传、不发布。

**核对**　打开学生版看原句、听读、自检和两篇写作，检查能否分别作答。打开教师版看进门问答、每页追问与出门清。只把 student.html 给学生。teacher.html、原始 JSON 和绑题建议留给老师。

## 离线试用

以下命令用于源码或含 scripts 目录的离线包。DSH 一键更新用户直接在对话里使用上方提示词即可。需要 Node.js 22。解压后在目录内运行下面的命令。第二个参数需为新目录。可把样例路径替换为老师自己的 JSON 文件。无需安装插件或登录。

```sh
node scripts/preview-english-review.mjs docs/english-unit-review.json 我的预览
```

## 每周课程插件

装有本次变更的版本可调用 `tiku_weekly_courseware_generate`。用 `preset=eng`、`lessonKind=unit_review`、本讲标题和 `stages`，预览务必传 `saveToDraft=false` 和新目录 `outputDir`。可用 `specFile` 指向准备好的 JSON。普通英语课仍支持原输入，只有裸预设保留演示内容。

- 每段填写唯一 id、title、minutes。听读、翻卡、句型、语法、例题、背诵和自检沿用原字段，放入所属阶段。不要再混入顶层 slides 或独立教学内容。正文按纯文本填写。
- wordFamilies 每页 6 行。没有单独的 words 时自动生成词卡，特长词表可用 words 单列精学词。sentences 每页 4 句。
- closeReading 可用 passageId 和 sentenceId 唯一引用同一阶段 passageParagraphs 的原文，也可直接给 en。evidenceSpan 要与原文一致。每页最多 3 句，页内自检使用 closeReadingChecks。teacherGuide 只供教师查看。
- writingTasks 每篇单独输入，字数只控制范文和翻页。切页可回看草稿，刷新后清空。reviews.day1 和 day7 提供自主复习跳转，不创建定时任务。
- 只有取得真实题库候选 ID 后才传 candidateIds。每段 questions 使用 questionId、responseMode 和 knowledge。作答方式支持 single_choice、multiple_choice、judge、short_text。写作仅在平台支持书面作答时填 writingTasks[].questionId，生成 short_text 建议。每段先排 questions，再排写作题，不可重复。原文证据可用 closeReading[].questionRef 指向同段题号。
- 生成器按传入候选集校验，返回 suggestedBinding。老师需在第③步核对课次、课件、题型及题序并完成绑题。正式作答、批阅状态和错题记录以 Learn 为准。离线预览不会读取学生历史或写入成绩。
