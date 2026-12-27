# 学生错题分析与举一反三

调用只读工具 `tiku_weekly_mistakes`，传必填 classId，用 studentName 或优先使用 studentId 匹配班籍。keywords 是知识点关键词数组，knowledgeIds 是节点 ID 字符串数组，limit 为每组题数，默认 6，范围 1–50。工具仅接收这些参数。照片留在当前对话，模型结合 guide 分析。

match.status 为 ambiguous 或 unmatched 时展示 candidates 并请老师确认。matched 后调用 knowledge_nodes 对齐知识点，再检索真题。completedQuestionIds 仅代表可见逐题批改证据，参考 historyStatus 和老师提供的原题排重。INVALID_MISTAKE_ARGS 表示参数错误。教师会话或班级权限错误沿用鉴权工具返回的错误码；请检查登录账号与班级。

老师要求布置时选用 tiku_weekly_draft，它能直接引用已有题并承载单份作业文本，无需上传课件或创建试卷。设置 step2.skipUpload=true，step3.homework.publishType="targeted"，assignedTo 仅含已确认的学生 ID，设置 status="published" 并填写 title 和 dueDate。已有题用 questionId；自拟题用 itemType="prompt"、prompt_md 和 response_kinds=["text"]。清除预演中无关任务。调用 tiku_weekly_dry_run，展示标题、逐题内容、学生、接收人数：1 和截止时间。确认预演只有预期作业且老师明确同意后调用 tiku_weekly_execute。不要使用 paper_ingest 导入学生照片或自拟题。

有照片并提及错题、讲评或分析时，先完成班级与学生确认。匹配工具返回 reportId，save 只接受当前会话中匹配成功的编号，保存到教师本机。record 包含 questions、exercises、pending，字段见工具参数。清晰且无订正填「无订正」，读不清应如实记录。独立验算与红蓝笔冲突写入 conflict 或 pending。教师在 /tiku-weekly 的「错题待核对」面板查看原记录，逐项确认，可填写备注。render 凭 reportId 和 audience 读取保存稿；对外只展示 report 正文。教师版保留核对信息，学生版练习答案置后，家长版提供本周安排。

每份报告都需要老师在面板点击「全部看完，审核通过」，包括没有待核对项的报告。改动分析、练习或新增待核对项会使整份审核失效。逐项确认与整份审核均写入本机报告日志，教师可查看时间、报告号和事项。

教师面板每次加载都会领取独立的随机口令，仅用于本页的确认和英语手写转写请求。页面不缓存，口令在插件重启、超过 8 小时或被更新的 128 个页面挤出后失效。遇到 403 请重新打开完整向导，先核对已保存的状态。工具没有确认入口。

有 Sec-Fetch-Site 时只接受 same-origin。缺失时，普通浏览器须提供与本机页面完全一致的 Origin。标准 DSH 桌面端在转发前核查来源，转发时同时移除 Origin 和 Sec-Fetch-Site，因此仅允许从无这两个头的页面请求取得的口令配合相同的 127.0.0.1 端口和页面声明的固定来源 dsh-app://app。自定义来源头不能替代已有的原生来源头。所有路径都检查面板标记、页面口令和教师身份。

已知边界：页面口令用于防止其他页面伪造请求。能控制同源页面或读取已授权教师页面内容的本机程序仍可能模拟点击，审核日志不能单独证明教师本人操作。

使用本次匹配返回的 reportId 调用 knowledge_nodes，或在 mistakes 匹配时一并查询知识点；匹配时使用返回的具体节点名，缺失时按下文处理。每道错题至少配两道不同练习，逐题填写 forQuestion，题干去掉空白后至少10个字符。各题提醒分别撰写，错误位置具体说明学生作答，避免照抄解法。

### 知识树缺少合适节点时

matched 使用本报告查到的具体知识点。parent 使用查到的非叶章节、节或单元名，并填具体建议 topicProposal。unmatched 只填具体建议，先对本报告用至少两个不同关键词检索（包括无结果的查询）。通过 mistakes 或 knowledge_nodes 追加查询时带原 reportId。通用学科名不能代替具体知识点。

后两种会自动产生待核对项。老师在该项旁选候选节点或「使用建议名称」，点「没问题」同时保存选择并确认该题，再审核全文。选择同步到本题练习的知识点并写入日志，仅影响本机报告。未匹配统计按 unmatched 题数计算。

### 讲评导出与学生档案（0.3.33）

1. 确认班级与学生后取 reportId。教师历史读取复用只读查询 POST /api/teacher/wrong-book，传 student_ids。扩展响应的 data 提供 source_type、source_ref_id、mastered，attemptedQuestionIds 来自学习记录。旧响应显示历史不完整。
2. 保存报告时提供 title、subject、grade、unit、week 和依据已掌握题写的 praise。逐题必须含完整 stem。填写所问 asked、有证据的 answerKey 和原图像素框 crop（photo 从 1 开始）。几何图的 points 为数学单位坐标，以端点对描述 segments 和垂直关系，以顶点序列描述 polygons；每种情形各给一个 figures 条目。自拟练习附 figure，文字条件充分可标 figureFree。
3. 在「错题待核对」选择干净的题图，默认使用整张，也可以鼠标或触摸拖选。确认只含必要区域后保存。插件复用 paper_image_upload 的上传实现，保留裁剪 PNG 和永久 HTTPS 地址，拖选时未选中的区域留在浏览器。照片确实缺失时，老师可在核对项备注说明。老师可填寄语，再整份审核。调整裁剪、寄语或分析内容后须重新审核。
4. 生成 student 或 parent 后打开返回的 htmlPath。文件可离线使用。家长版在有 Chrome 或 Edge 的电脑上同时提供 pngPath，没有可用浏览器或导出失败时返回原因。旧版报告需重新补全题干。
5. 老师主动选择写入后，调用 tiku_weekly_mistakes_push（reportId），展示服务端预演的错题数、学习记录、候选排除原因及计划到期时间。老师核对后对同一报告调用 confirm=true。只发送错题和题库练习。重复提交沿用原 reportId，按后端幂等回执展示。服务端未部署时保留本地审核稿，待恢复后重新预演。

### 英语试卷讲评（0.3.35）

在班级内选择学生后，传入学科 `subject: "english"`。未指定时使用班级学科，班级信息不足时由老师选择。每份新报告都需显式保存 math 或 english。本机可分别覆盖通用 SKILL.md 和 subjects/english.md、subjects/math.md，均在 ~/.codex/skills/tongcheng-mistake-analysis/ 下。

在教师面板「英语单题手写转写」选择只含该题的照片，填写题干，提交后核对原文。面板使用当前登录态调用题库 handwriting 模式，回传手写文字。红笔归属请看原卷；红笔答案的 answerKeySource 填「老师红笔」，答案与两次验算相符时随整份审核确认，有疑问时先核对。

英语错题保存完整 stem 和逐字引用原句的 signals，必填原卷题型 questionType 和结合解题动作的 studentTip，可填 compare。自拟练习另写 acceptedAnswers；开放题请限定作答要求，使答案可以列全。diagnosis.advice 写一句建议，diagnosis.tags 写两三个可操作的结构提示。教师版和学生版展示按错题统计的高频原因，家长版沿用通俗知识点。审核后先预演，教师确认后才写入。无配图的英语题发送空 images 数组。

#### 英语举一反三

- 单题沿用 forQuestion、topic、prompt、answer 和来源。选择题的 options 为 3–4 项，答案用字母。句型转换给出整句、改写要求与 acceptedAnswers。词形转换用括号给原词。
- 短文用 passage 及按空排列的 blanks，每空填 forQuestion、acceptedAnswers。外层沿用第一空的 forQuestion、topic，prompt 写作答要求。微完形的 options 每空一组。选词填空的 wordBox 与 wordClasses 一一对应，须有多余词，每词限用一次。自拟合并短文只交一次，支持 5 选 4 或 6 选 5，每道原错题至少对应两空。题库题保留单一来源以便写回。
- 学生版与家长版按实际作答空数统计，同一篇短文只印一次。浏览器打印学生版时答案另起一页。旧记录可继续查看，重新保存时按新版规则补字段。

## 试卷分析一页版

告诉 DSH「出一页版」，指定已保存的错题报告。一次只生成这一种版本。数学、英语和信息科技分别用 math、english、it，信息科技仅支持本地讲评，暂不写回档案。

1. 调用 `tiku_weekly_one_page`，只传 `reportId`。已有确认成图时返回本地 PNG 路径，否则从报告读取内容与可选错题。缺少报告号时先让老师选择，不根据姓名自行猜选。
2. 按报告补全 `draft`，再连同返回的 `reportId`、`revision`、`editId`（首次为 null）提交。每道题的原题号在 rows.numbers 中恰好出现一次，超过 8 行请归并知识板块。number 选 1 道已判错题，同时更新 stem、idea、missed。核心方法、学习观察和训练计划以实际步骤为依据。只有卷面或老师明示的分数才可填 score 和 total，未知填空字符串，不折算。教材不明时留给老师填写。姓名只能在面板选填，正文不得包含学校、考号、账号和姓名。公式可写成 `$\frac{1}{2}$` 等完整数学表达式。
3. 在「错题待核对」中先逐项确认并审核整份报告。展开「试卷分析一页版」复核并修改。已写回的报告也可用报告编号单独打开。核对隐私和分数后点「老师确认并导出 PNG」。导出使用本机 Chrome 或 Edge，按固定字号检查页面，超长时按提示精简。只采用该题已有的第一张结构化示意图，不用原卷或作答照片。
4. 点击下载或让 DSH 再次取图。图片为 2160 × 3330 像素。导出使用教师本地报告目录下的独立文件 one-page.png，重新确认会替换该图片。原报告更新后旧确认失效。原三版与档案接口不附加一页版数据。


## 按题核对

打开「错题待核对」。同题的疑问合并在「需要你看」，「已自动核对」可展开抽查。点击「要改」可修改原答、正确答案、验算依据和解法，再点「没问题」确认。两次验算不同时必须明确选用其中一次或手填答案和依据。若需改变判定、错因分类或配套练习，请先让 DSH 修订原报告，再重新审核。已审核的旧稿不自动重算。整份审核在本机记录当前教师 ID、时间和按题去重的两组数量，改动后须重新审核。

保存工具在当前 DSH 模型路由中分批发起新的无历史请求，每批最多 10 题。先只给题号、干净题干，完成后另行检查错因与原答。两轮会产生额外模型调用。没有模型服务、条件不足或返回无法解析时转人工。不要将个人信息放进题干和原答。手写与红笔证据仍来自首次读卷，保存工具不接收整卷照片。

本校原卷填 examId 或准确的 paperTitle，缺省用报告标题检索。要求当前班级与试卷、题目同校，且卷题关联和去空白题干唯一匹配，可用逐题 questionId 消歧。仅给错题带图，多张备选由老师点选。需图的非几何题请标 needsImage。纯文字题不要求题图。
