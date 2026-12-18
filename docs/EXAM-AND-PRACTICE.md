# 考试管理和一题五练

## 操作路径

先选班级。在第 ③ 步「考试管理」查询全班考试，也可按选定课程或课次筛选。无任务的旧卷请用全班范围查找。点「教师预览」后打开教师端只读链接。正式学生端会要求确认，请勿以学生身份试卷。

- 误点后选「作答记录」，核对学生、已答题数、交卷时间和分数，再选择「重置预演」。确认后该生原作答和评分清除，历史错题保留。
- 更换试卷时，从已发布的任务旁选同班另一份已发布卷，再点「替换预演」。保留任务 ID，不会把旧作答移给新卷。原卷仍可能出现在考试库。
- 下架前先核实全部绑定。仍有已发布任务时先替换或另行撤回，再重新预演。若已经重复挂载，不要再次替换成同一考试，应先撤回多余项。下架保留已有记录。
- 操作超时请刷新「审计」和当前状态，禁止自动重试。仅确认后的维护写入审计。

## 对话示例

> 查本班第 1 讲现有考试，分别列出考试 ID、任务 ID、交卷和作答中人数。若阶段或引用重复，请标出。只读查询。
>
> 帮我预演重置指定学生的进门考，先展示影响范围，等我确认。不要操作作业。

工具为 tiku_weekly_exams、tiku_weekly_exam_detail、tiku_weekly_exam_preview、tiku_weekly_exam_audit 和 tiku_weekly_exam_reset / archive / replace。写操作先传 confirm=false，确认时原样带上所有选择参数、reason（如有）、previewKey 和 confirm=true。预演失效需重新确认。教师面板和对话工具均依赖配套题库接口及迁移。

## 练习题

> 从老师确认的空白原卷 PDF 中分批摘录练习，先列出拟上传的文件及页码。确认后按例题匹配 1 到 5 星各一道，展示来源、答案与验算过程供我核对。确认后生成双版课件，先不发布。

1. 用 tiku_weekly_practice_pdf 传 files 数组，每项含 localPath 与可选 pages（从 1 开始），同时指定 cleanOriginal=true。仅允许无学生作答、姓名和批改痕迹的原卷。单份不超过 20 MB，最多 8 份且总计不超过 40 MB。
2. 预演不上传。教师认可后传 previewKey 和 confirm=true。解析服务会接收整份 PDF 并可能保存页图，只有选定页进入切题。检查返回的 warnings 和候选题号，缺图、跨页题或识别不全时请人工补齐。该流程不创建题库导入任务。
3. 核实后将 needsReview 置为 false。用 tiku_weekly_courseware_generate 传 practicePerExample=true，各 examples[].practice 严格按 1 到 5 星顺序各配一题。缺题时停止并请老师补充。
4. 每题必填 stem、difficulty、sourcePage、originalNo、answer、steps（非空字符串数组）。独立页可用 type 为 practice-set 的 slide，problems 数组格式同上，紧跟 worked-example。两种配置二选一。
5. 教师版可展开答案和分步解法。学生离线版只带题干、来源和星级，不含解答。请先预览，再沿用原有课件发布流程。
