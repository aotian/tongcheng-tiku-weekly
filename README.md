# 童澄每周课程助手

在 DSH 侧边栏打开「每周课程」，进入 `/tiku-weekly`。插件使用当前童澄教师会话，权限由题库后台校验。

## 单题自学解析

发送题目照片并说「生成自学解析」。详见[运行条件和验算流程](docs/HANDOUT.md)。

## 作业 v2

选择班级，打开第③步。③-B「管理本班作业与学生提交」按行显示作业。点「删除」可核对接收人数、已提交人数和关联任务；点「学生提交」可查看名单，再点该生的「重置作答」。③-D 的已有作业任务行也可进入删除预演。核对后勾选确认框，再点「确认执行」。未提交的学生只显示提示。

对话工具和错误码见 [作业 v2 工具契约](docs/HOMEWORK-V2.md)。完整发布向导见 [设计文档](docs/DESIGN.md)。

需要先录整卷再单独布置错题时，使用[仅入库与按知识点组卷](docs/PAPER-TOPICS.md)。

老师可在 DSH 对话中上传作答照片并要求分析错题，详见[学生错题分析与举一反三](docs/MISTAKES.md)。

## 英语单元复习

使用 `preset=eng` 和 `lessonKind=unit_review` 按专题编排师生两版。[教师试用说明](docs/ENGLISH-REVIEW.md) · [45 分钟样例](docs/english-unit-review.json)

[考试管理与一题五练操作说明](docs/EXAM-AND-PRACTICE.md)
