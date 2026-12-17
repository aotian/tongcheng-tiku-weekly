# 英语课件生成与验收

在每周课程中用 eng 或 nce 生成双版课件。新版按文字在本机合成并嵌入 MP3，旧 audioUrl 不再作为音源。试听课本原声与合成读音后再发布，若必须使用原声请暂缓。Mac 需安装 Samantha（en-US，默认）或 Daniel（en-GB）。Windows 需可用的相应英文 SAPI 语音。两端生成机均需 ffmpeg 可执行，安装后重启应用。学生与教师播放无需安装语音或 ffmpeg。

纯结构预览 saveToDraft=false 时，指定 previewAudio=true 或 outputDir 才合成。可运行 node scripts/preview-english-review.mjs docs/english-unit-review.json 新目录。speechLanguage 指定上述一种音色；词卡、句子、背诵、段落及全文提供双速。quickChecks 每题填 number、source、question、options、answer、explain（hint、steps、pitfall），听力另填 listeningText。学生端不展示出处或听力原稿。教师可从目录跳题，重播、切页停旧音频。录音、听力次数和选择在当前页面会话中保留，关闭或刷新后不保留，不上传录音。

## 120 分钟自学模板

使用 preset=eng、lessonKind=unit_review 和 classMinutes=120。按下表提供 stages，每阶段都需 title。最少 30 道不计分自检，正式题另从题库绑定。知识和方法页先于自检。学生端第一次错误提示思路，第二次给步骤，第三次核对答案和易错点。

|阶段 id|分钟|自检下限|内容|
|---|---:|---:|---|
|entry_review|8|3|上课复习|
|unit_warmup|5|1|导入预测|
|vocabulary|19|3|词汇及搭配|
|listening|13|12|先讲听法，再逐题听辨，固定 12 题|
|text_study|21|2|课文中英对照|
|language_focus|16|3|语法和句型辨析|
|guided_practice|16|3|基础、应用、综合|
|output|11|0|背诵或写作|
|exit_assessment|11|3|独立自查|

词句、段落和背诵逐条填 cn。historyQuestions 提供已用题干，按规范化文本精确查重。hiddenBrands 提供学生端禁止出现的教辅名称。未给历史题干、近似改写、图片水印、音色、出处真伪和翻译准确性都需人工核实。老师预演核对师生题号及私有版大小（最多 3 MiB），超限请分课，不得把教师版改放公开目录。学生课件只写入国内上传签名对应的 /files/ 永久路径。正式发布前在实际设备逐项试听正常和慢速，测试暂停、重播、切页、录音回放及听力作答。
