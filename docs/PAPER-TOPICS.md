# 仅入库与按知识点组卷

## 教师操作

1. 在「每周课程 → 原卷录入」勾选「仅入库不发作业」，选目标班级。文件区只接收无姓名、无作答和批改的空白原卷。已作答照片请在 DSH 对话中使用下方提示词。
2. 打开对应草稿，核对题数、题号、题干、选项、小问、标准答案、解析和知识点 ID。逐题检查查重提示，命中同题时选择复用。默认不留题图。确需保留时，先在本机裁出纯题图并清除痕迹，老师核对后再上传独立题图，开启保留题图并保存设置。不要上传整张答卷。
3. 先预检和预演。确认接收人数为 0、题图干净、入库范围正确再执行。学校由班级确定，未挂学校时使用教师默认校。班级和年级用于选校及坐标校验，题库可见范围沿用平台学校权限。完成后不建考试、作业或通知。
4. 在同一来源卷下选择唯一学生。可填已整份审核的讲评报告 ID 带出错题，或自行勾选。报告必须匹配班级、学生、科目，错题编号和题干必须与来源卷相符。没有判错依据时不自动猜测。
5. 点击「从题库读取原题」，按知识点、题号或勾选状态筛选。每道选中的错题配 2 道不同练习。填 #题库ID 复用题库题，直接填文字下发自拟题。自拟题不会写入题库。
6. 设截止时间，预演所选卷。每张卷先列同一知识点的所有原题，再按原题号配练习。默认每题 1 分。核对标题、题目清单、班级、学生、接收人数 1 和截止时间，分别确认。未确认的卷不会发出。

## 发给 DSH 的提示词

> 请看我发的两页已作答练习，先把全卷 13 道原题转写成干净的结构化题目，保留页码和原题号，去掉学生姓名、作答、红笔和订正。不要把原始照片交给录入或上传工具。请让我选择班级，按真实知识点查重、预检、预演，仅入库不发作业。先停下来等我确认。入库后我会指定学生和错题，请按知识点各出一张专项卷，每道错题后配 2 道练习。逐卷展示清单，等我逐张确认再发。

## 工具约定

- tiku_weekly_paper_ingest 传 commitOnly=true。已作答照片额外传 fromAnsweredPhoto=true，仅传 questions，不传 files 或 textContent。只有空白文件可声明 cleanOriginal=true。keepImages 默认 false，仅用于已清理的独立题图。插件不会自动辨认图片内的笔迹，转写、裁图和发布前都需人工核实。
- tiku_weekly_paper_preflight → tiku_weekly_paper_preview → 教师确认后 tiku_weekly_paper_execute。执行传相同 draftId、commitOnly=true、confirm=true、previewKey。改稿需重新预演。返回 newQuestionCount、reusedQuestionCount、questions 及其 questionId。已有题用 reuseQuestionId。来源卷保存在当前教师本机，勿删除草稿或换机重建以重试。
- tiku_weekly_paper_topics 始终传 draftId、classId、studentId。filter 按 reportId 或 wrongNumbers 选错题，可加 knowledgeIds、originalNos，wrongOnly=false 查看全部。preview 重传判错依据、dueDate 及 practice 数组，每项填 forQuestion 原题号和 questionId 或 prompt。返回 generatedCount、papers、每卷 recipientCount 和 previewId。publish 仅传单个 previewId 和 confirm=true，并保留上述三个身份参数。
- 同一设备、同一教师、来源卷、学生和知识点复用发布回执。网络中断后使用原草稿重试，filter 的 receipts 可查已发布和待核实的卷。发送结果未知时用原 previewId 和 reconcileOnly=true 查回，查不到时停下核实，不盲发。服务端没有跨设备发布幂等键，请勿从多台设备分别发布同一批任务。
