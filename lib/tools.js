import { handoutTool } from './handout.js';
import {photoTools} from './vocab-photo.js';
import {reviewer} from './mistake-triage.js';
import {extractPractice} from './practice-set.js';
import {examTools} from './exam-management.js';
import {speechLanguages} from './course-audio.js';
import { vocabularyTools } from './vocab.js';
import {dailyPractice} from './daily-practice.js';
import {onePage} from './one-page.js';
import { rememberTopics, reportTool } from './mistake-reports.js';
import { analyzeMistakes } from './mistakes.js';
/**
 * Agent tools over the same `WeeklyService` the teacher UI uses.
 *
 * The tools add nothing of their own: they translate arguments, call the
 * service, and return a JSON result. Mutating tools are split into a preview
 * call and an execute call so a model cannot skip the teacher's confirmation.
 */

import { prepareSaturday } from './gesp.js';
import { losslessJson } from './json-safe.js';

const OBJECT_OUTPUT = {
  schema: { type: 'object', additionalProperties: true },
  render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
};

const STRING_OUTPUT = {
  schema: { type: 'string' },
  render: (_args, value) => [{ type: 'text', text: String(value) }],
};

function fail(error) {
  const payload = error && typeof error.toJSON === 'function' ? error.toJSON() : { message: String(error?.message ?? error) };
  return { ok: false, error: payload };
}

export function createTools(service,llm,attachments) {
  service.feedbackModel=()=>typeof llm==="function"?llm():llm;
  service.reviewSolver = options => reviewer(llm,{agent:{options,session:{id:'weekly-panel-review'}}},attachments);
  const tools = vocabularyTools(service, OBJECT_OUTPUT);
  tools.push(handoutTool(service, OBJECT_OUTPUT, llm, attachments));
  tools.push(...photoTools(service,OBJECT_OUTPUT,attachments));
  tools.push({
    name:'tiku_weekly_daily',description:'单生每日练习，只读选题建议或查看逐题评分，练习反馈请到面板确认。topics 为 1–3 个知识点 ID。布置必须在每日练习面板预览、确认，不通过其他工具代发。',
    parameters:{type:'object',required:['classId','studentId','subject','action'],properties:{
      classId:{type:'string'},studentId:{type:'string'},subject:{type:'string'},action:{enum:['suggest','summary']},
      topics:{type:'array',items:{type:'string'},maxItems:3},count:{type:'integer',minimum:1,maximum:20},
      difficulty:{enum:['基础','中等','不限']},edition:{enum:['沪教版','浙教版']},exclude:{type:'array',items:{type:'string'}},includePaper:{type:'boolean'},batchChoices:{type:'object',additionalProperties:{type:'boolean'},description:'按 draftId 指定是否排除本机仅入库批次'}
    }},output:OBJECT_OUTPUT,async execute(args){
      try{return await dailyPractice(service,args);}catch(e){return fail(e);}
    }
  });

  tools.push({
    name: 'tiku_weekly_check_update',
    description: '检查每周课程插件版本及安装位置是否支持一键更新。',
    parameters: { type: 'object', properties: {} },
    output: OBJECT_OUTPUT,
    async execute() {
      try { return { ok: true, ...(await service.updater.check()) }; }
      catch (error) { return fail(error); }
    },
  });

  tools.push({
    name: 'tiku_weekly_status',
    description: '查看童澄教师登录状态、角色与是否具备发布权限。不返回令牌。',
    parameters: { type: 'object', properties: {} },
    output: OBJECT_OUTPUT,
    async execute() {
      try {
        return { ok: true, ...(await service.status()) };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_classes',
    description: '列出当前老师可用班级（含是否过期、是否归属本人）。可管理范围由平台教师班级接口决定。',
    parameters: { type: 'object', properties: {} },
    output: OBJECT_OUTPUT,
    async execute() {
      try {
        return { ok: true, ...(await service.classes()) };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_candidates',
    description: '按关键词读取某课次的随堂练习（lesson_sidebar）候选题，以及当前绑题状态。只返回接口给到的候选，不虚构题目。',
    parameters: {
      type: 'object',
      properties: {
        lessonId: { type: 'string', description: '课次 id' },
        classId: { type: 'string', description: '班级 id（用于权限与可见范围）' },
        courseId: { type: 'string', description: '课程 id' },
        keyword: { type: 'string', description: '题干或知识点名称，可空' },
        knowledgeId: { type: 'string', description: '章节或知识点 ID，包含子节点' },
      },
      required: ['lessonId', 'classId', 'courseId'],
    },
    output: OBJECT_OUTPUT,
    async execute(args) {
      try {
        return { ok: true, ...(await service.candidates(args ?? {})) };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_chain_preview',
    description: '跨班复制任务链的差异预览（只读）。返回将复制/跳过/冲突清单与预览哈希；套用必须带回这个哈希。',
    parameters: {
      type: 'object',
      properties: {
        courseId: { type: 'string' },
        sourceClassId: { type: 'string' },
        targetClassId: { type: 'string' },
      },
      required: ['courseId', 'sourceClassId', 'targetClassId'],
    },
    output: OBJECT_OUTPUT,
    async execute(args) {
      try {
        return { ok: true, ...(await service.previewChain(args ?? {})) };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_draft',
    description:
      '写入某一班的课件发布草稿（step1 建课排课 / step2 课件 / step3 绑题作业考试任务链）。必须带 context.classId。各班草稿分开保存，写化学班不会清掉数学班。只改草稿，不写童澄后台。修改或替换已有课次/课件时，严禁先将旧课程设为 draft 再新建课程；必须复用已有 courseId / lessonId / coursewareTopicId 原地更新。',
    parameters: {
      type: 'object',
      properties: {
        section: { type: 'string', enum: ['step1', 'step2', 'step3'], description: '草稿分节' },
        context: {
          type: 'object',
          description: '目标上下文：classId / courseId / planId / lessonId',
          properties: {
            classId: { type: 'string' },
            courseId: { type: 'string' },
            planId: { type: 'string' },
            lessonId: { type: 'string' },
          },
        },
        step1: { type: 'object', description: '优先在原课程追加课次，只有明确另建同科课程才传 independentCourse:true。建课/章节/课次/计划/跨班复制输入', additionalProperties: true },
        studentFile: { type: 'string', description: '学生版 HTML 的本机路径。插件读取文件内容，不要只把路径写进草稿。' },
        teacherFile: { type: 'string', description: '教师版 HTML 的本机路径。插件读取文件内容，不要只把路径写进草稿。' },
        step2: { type: 'object', description: '课件输入。学生版、教师版可带 path 本机路径，或直接带已读好的 bytes。只发作业、不覆盖已上线课件时传 skipUpload: true（或 mode: "keep"）。', additionalProperties: true },
        step3: { type: 'object', description: '作业按题型提供 questionType，选择题须有题库 questionId，填空直接填，主观题允许文字及图片，听力保留 audioUrl。绑题、作业、考试、任务链、群卡片输入。作业 publish_type 只能是 public、targeted 或 class；class 表示全班可见且 assigned_to 必须为空数组。', additionalProperties: true },
      },
      required: ['section'],
    },
    output: OBJECT_OUTPUT,
    async execute(args) {
      try {
        const { section, ...rest } = args ?? {};
        if (!['step1', 'step2', 'step3'].includes(section)) {
          return { ok: false, error: { message: 'section 只能是 step1 / step2 / step3' } };
        }
        return { ok: true, ...(await service.putDraftSection(section, rest)) };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_dry_run',
    description:
      '发布前预演：把指定班级的课件草稿编译成待执行步骤清单（含每步请求体、被拦截项），不写库。有多份未完成草稿时必须传 classId。执行前必须先把这份清单给老师确认。',
    parameters: {
      type: 'object',
      properties: { classId: { type: 'string', description: '要预演的班级。同时开着多个班时必填' } },
    },
    output: OBJECT_OUTPUT,
    async execute(args) {
      try {
        return { ok: true, ...(await service.dryRun(args?.classId)) };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_execute',
    description:
      '执行一次已预演的批次（会真实写入童澄后台）。老师明确确认后才能调用；被拦截的批次会被拒绝。',
    parameters: {
      type: 'object',
      properties: { batchId: { type: 'string', description: 'tiku_weekly_dry_run 返回的批次 id' } },
      required: ['batchId'],
    },
    output: OBJECT_OUTPUT,
    async execute(args) {
      try {
        return { ok: true, ...(await service.execute(args?.batchId)) };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_retry',
    description: '单步重试一次失败或等待中的步骤，不重跑整批。',
    parameters: {
      type: 'object',
      properties: {
        batchId: { type: 'string' },
        stepId: { type: 'string', description: '步骤 id，例如 course.create、homework.create' },
      },
      required: ['batchId', 'stepId'],
    },
    output: OBJECT_OUTPUT,
    async execute(args) {
      try {
        return { ok: true, ...(await service.retry(args?.batchId, args?.stepId)) };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_undo',
    description: '撤回一个已成功步骤：随堂绑题、任务链、作业 v2 软删、群卡片撤回。其它步骤没有撤回接口。',
    parameters: {
      type: 'object',
      properties: { batchId: { type: 'string' }, stepId: { type: 'string' } },
      required: ['batchId', 'stepId'],
    },
    output: OBJECT_OUTPUT,
    async execute(args) {
      try {
        return { ok: true, ...(await service.undo(args?.batchId, args?.stepId)) };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_page',
    description: '返回可视化向导页面的地址。老师要在 DSH 里点开就会用这个页。',
    parameters: { type: 'object', properties: {} },
    output: STRING_OUTPUT,
    async execute() {
      return '可视化向导：打开 DSH 侧边栏的「每周课程」入口，或访问本机 Host 的 /tiku-weekly 路径。';
    },
  });

  tools.push({
    name:'tiku_weekly_mistakes', description:'只读匹配学生、读取错题分析规则并检索举一反三候选。',
    parameters:{type:'object',additionalProperties:false,required:['classId'],properties:{
      subject:{enum:['math','english','it'],description:'学科必需。省略时仅从明确班级科目推断，否则请老师选择。'},classId:{type:'string'},studentName:{type:'string'},studentId:{type:'string'},reportId:{type:'string',description:'追加检索时提供同班同一学生的原报告号'},
      keywords:{type:'array',items:{type:'string'}},knowledgeIds:{type:'array',items:{type:'string'}},
      limit:{type:'integer',minimum:1,maximum:50},
    }}, output:OBJECT_OUTPUT,
    async execute(args){try{return {ok:true,...await analyzeMistakes(service,args ?? {})}}catch(e){return fail(e)}},
  });
  tools.push({
    name:'tiku_weekly_mistakes_push',description:'整份审核后，先只读预演写入学生档案，老师确认后才可 confirm=true。',
    parameters:{type:'object',additionalProperties:false,required:['reportId'],properties:{reportId:{type:'string'},confirm:{type:'boolean',default:false}}},
    output:OBJECT_OUTPUT,async execute(args){try{return await reportTool(service,'push',args || {})}catch(e){return fail(e)}},
  });
  tools.push({
    name:'tiku_weekly_one_page',description:'出一页版。只传 reportId 读取草稿或已由老师确认的 PNG 路径。补齐草稿后带原 revision、editId 和完整 draft 再调，不能替老师确认。缺少实际分数请留空。不得写姓名、学校、考号或提供图片。',
    parameters:{type:'object',required:['reportId'],properties:{
      reportId:{type:'string'},revision:{type:'string'},editId:{type:['string','null']},
      draft:{type:'object',properties:{
        ...Object.fromEntries(['date','grade','edition','score','total','focus','detail','number','stem','idea','missed','observation','training','plan'].map(k=>[k,{type:'string'}])),
        rows:{type:'array',minItems:1,maxItems:8,items:{type:'object',properties:{
          topic:{type:'string'},numbers:{type:'array',items:{type:'string'}},method:{type:'string'},status:{enum:['稳定','先补','后补']}
        }}}
      }}
    }},output:OBJECT_OUTPUT,async execute(args){try{return await onePage(service,args)}catch(e){return fail(e)}},
  });
  for (const action of ['save','render']) {
    const saving=action==='save';
    tools.push({
      name:'tiku_weekly_mistakes_'+action,
      description:saving?'在本机保存已匹配学生的结构化分析。冲突写入 pending，报告编号来自学生匹配。':'按固定模板从本机已保存的分析生成报告。',
      parameters:{type:'object',required:['reportId',saving?'record':'audience'],properties:{
        reportId:{type:'string'},...(saving?{record:{type:'object',required:['subject','questions','exercises','pending'],properties:{
          ...Object.fromEntries(['title','subject','grade','unit','week','praise'].map(k=>[k,{type:'string'}])),
          draftId:{type:'string',description:'仅入库原卷的本机草稿编号'},examId:{type:'string',description:'本校原卷 ID，自动匹配错题配图'},paperTitle:{type:'string',description:'原卷准确标题'},totalScore:{type:'number'},
          diagnosis:{type:'object',properties:{advice:{type:'string'},tags:{type:'array',items:{type:'string'}}}},
          questions:{type:'array',items:{type:'object',description:'已匹配时可填本报告检索到的 knowledgeId，同名叶节点请按章节指定编号。每题填写 redMark（可见勾叉）、redAnswer（红笔答案），没有就填无，不得推断。英语错题填写 signals、questionType 及题型动作 studentTip，选填 compare，红笔答案注明 answerKeySource。stem 逐字题干、asked 所问、answerKey 可见参考答案；crop={photo,x,y,w,h}，figures 每种情况一张，points 为数学单位；number/verdict/original/correction/answer/verification（至少八字）/plainTopic（家长用语）为文本；topicStatus=matched 填 topic，parent 填 topic 与 topicProposal，unmatched 只填 topicProposal；错题另填 causes 数组、steps 数组、location 和 studentTip（不含评分的鼓励句）。可填本校原题 questionId，需图填 needsImage，得分 score，异常填 unclear、scoreMismatch、causeMismatch 布尔值，红笔答案 redAnswer，redMark 仅录可见红笔，conflict 记录冲突。'}},
          exercises:{type:'array',items:{type:'object',description:'forQuestion（对应错题号）、topic、prompt（至少10个非空白字符）、answer，以及 questionId 或 source=自拟；英语按原题型，单题填 acceptedAnswers，短文用 passage 和 blanks 逐空填答案及来源，省略外层 answer。自拟几何题附 figure 或 figureFree=true。',properties:{
            ...Object.fromEntries(['forQuestion','topic','prompt','answer','questionId','source','questionType'].map(k=>[k,{type:'string'}])),
            figure:{type:'object'},figureFree:{type:'boolean'},acceptedAnswers:{type:'array',items:{type:'string'}},
            options:{type:'array',description:'单选为字符串数组，微完形为每空一组的二维数组',items:{anyOf:[{type:'string'},{type:'array',items:{type:'string'},minItems:3,maxItems:4}]}},
            wordBox:{type:'array',items:{type:'string'}},wordClasses:{type:'array',items:{type:'string'}},passage:{type:'string'},
            blanks:{type:'array',items:{type:'object',required:['acceptedAnswers'],properties:{forQuestion:{type:'string'},acceptedAnswers:{type:'array',items:{type:'string'}}}}}
          }}},pending:{type:'array',items:{type:'string'}},
        }}}:{audience:{enum:['teacher','student','parent']}}),
      }},output:OBJECT_OUTPUT,
      async execute(args,exec){try{return await reportTool(service,action,args || {},reviewer(llm,exec,attachments))}catch(e){return fail(e)}},
    });
  }
  tools.push({
    name: 'tiku_weekly_gesp', description: '二阶班续课：读取技能、交接、班籍、近期个人 OJ、已有作业和课程；keyword 检索真实 OJ 候选。',
    parameters: {type:'object', properties:{classId:{type:'string'},keyword:{type:'string'}}}, output:OBJECT_OUTPUT,
    async execute(args) { try { return await prepareSaturday(service,args || {}); } catch(e) { return fail(e); } },
  }, {
    name:'tiku_weekly_cards', description:'读取或保存单个学生的六题备课卡草稿。修改一题时读取当前版本并提交完整六题；班级必须一致。仅预演。',
    parameters:{type:'object',properties:{classId:{type:'string'}, studentId:{type:'string'}, revision:{type:'integer'}, lesson:{type:'string'}, questions:{type:'array',items:{type:'object',properties:{id:{type:'string'},title:{type:'string'},reason:{type:'string'}},required:['id','title','reason']}}}},output:OBJECT_OUTPUT,
    async execute(args) { try { return await service.lessonCards(args || {}); } catch(e) { return fail(e); } },
  }, {
    name:'tiku_weekly_card_preview',description:'从一张已审核的分层题单生成单生定向作业和课中任务预演。目标班及学生须单独指定；不会推群消息。',
    parameters:{type:'object',properties:Object.fromEntries(['sourceClassId','sourceStudentId','classId','studentId','courseId','lessonId','title','dueDate','revision'].map(k=>[k,{type:k==='revision'?'integer':'string'}])),required:['sourceClassId','sourceStudentId','classId','studentId','courseId','lessonId','title','dueDate','revision']},output:OBJECT_OUTPUT,
    async execute(args){try{return await service.prepareCard(args)}catch(e){return fail(e)}},
  },{
    name:'tiku_weekly_edit_homework', description:'按已核实的班级和作业读取原作业到共享草稿，修改后先预演 PATCH。',parameters:{type:'object',properties:{homeworkId:{type:'string'},classId:{type:'string'}},required:['homeworkId','classId']},output:OBJECT_OUTPUT,
    async execute(args){try{return await service.startEdit(args)}catch(e){return fail(e)}},
  });

  const str = { type: 'string', minLength: 1 };
  tools.push(...examTools(service,OBJECT_OUTPUT,fail));
  tools.push({
    name:'tiku_weekly_practice_pdf',
    description:'从多份空白 PDF 按页摘录练习候选，先预演，教师确认上传后传 previewKey 与 confirm=true。仅解析，不入库。请核对来源、题干、答案、步骤，按星级填入 examples[].practice。',
    parameters:{type:'object',additionalProperties:false,required:['files','cleanOriginal'],properties:{
      files:{type:'array',minItems:1,maxItems:8,items:{type:'object',required:['localPath'],properties:{
        localPath:str,pages:{type:'array',items:{type:'integer',minimum:1}},
      }}},cleanOriginal:{type:'boolean'},confirm:{type:'boolean',default:false},previewKey:str,
    }},output:OBJECT_OUTPUT,
    async execute(input){try{return await extractPractice(service,input)}catch(e){return fail(e)}},
  });
  for (const operation of ['delete', 'reset']) {
    const reset = operation === 'reset';
    tools.push({
      name: 'tiku_weekly_homework_' + operation,
      description: reset
        ? '预演单个学生这份作业的提交状态与得分。教师确认后传 confirm=true 重置该生作答。尚未提交时无需重置。'
        : '预演删除一份作业，查看人数、总分、任务链和风险。教师确认后传 confirm=true 软删作业并撤回关联任务。',
      parameters: { type: 'object', additionalProperties: false,
        properties: { classId: { ...str, description: '当前班级 UUID' }, homeworkId: { ...str, description: '作业 UUID' },
          confirm: { type: 'boolean', default: false, description: '默认只读预演，教师确认后执行' },
          ...(reset ? { studentId: { ...str, description: '单个学生 UUID' }, reason: { type: 'string', description: '重置原因' } } : {}) },
        required: reset ? ['classId','homeworkId','studentId'] : ['classId','homeworkId'] },
      output: OBJECT_OUTPUT,
      async execute(args) {
        try { return await service.maintainHomework(operation, args ?? {}); }
        catch (error) { return fail(error); }
      },
    });
  }
  const num = { type: 'integer', minimum: 1 };
  const bool = { type: 'boolean' };
  const list = items => ({ type: 'array', items, minItems: 1 });
  const bankTools = [
    ['edu_list', '检索 EDU 试卷目录', { keyword: str, page: num, limit: num, status: str, type: str }],
    ['edu_preview', '查看 EDU 全卷题目与题型分布', { assessmentId: str }, ['assessmentId']],
    ['edu_import', '默认预览。教师确认后传 confirm=true 导入；默认查重并存档。', {
      assessmentId: str, targetKnowledgeId: str, mode: { enum: ['questions', 'exam'] }, confirm: bool,
      duplicateCheck: bool, title: str, description: str, duration: num, totalScore: { type: 'number' },
      scorePerQuestion: { type: 'number' }, publish: bool }, ['assessmentId', 'targetKnowledgeId']],
    ['bank_search', '按学科、年级、题库分类名称、关键词和原题号范围分页查题', {
      subject: str, grade: str, category: str, keyword: str, page: num, limit: num, fromNumber: num, toNumber: num }],
    ['bank_get', '按一个或多个题库 ID 读取标准答案及小问', { questionId: str, questionIds: list(str) }],
    ['paper_bind', '按草稿顺序题号批量绑定。dryRun 预览；低置信度仅在教师明确确认后传 confirmLowConfidence。', {
      draftId: str, bindings: list({ type: 'object', properties: { questionNumber: num, bankQuestionId: str }, required: ['questionNumber', 'bankQuestionId'] }),
      overwriteAnswers: bool, confirmLowConfidence: bool, dryRun: bool }, ['bindings']],
    ['paper_image_upload', '上传本地文件或公网 HTTPS 图片，返回实测尺寸和字节数', { path: str, url: str }],
    ['paper_set_images', '批量更新草稿题目的配图，指定 oldUrl 时仅替换该图', {
      draftId: str, questionNumbers: list(num), images: { type: 'array', items: str }, oldUrl: str }, ['questionNumbers', 'images']],
    ['paper_topics','仅入库后，按来源卷和本班学生筛选。filter 传已审核 reportId 或老师核实的 wrongNumbers，wrongOnly=false 看全部。preview 重传错题依据、截止时间和每道错题 2 项 practice（forQuestion 为原题号，题库用 questionId，自拟用 prompt）。展示每卷全部内容和接收人数：1；逐卷经老师确认才可 publish，传单个 previewId 和 confirm=true。', {
      draftId:str,classId:str,studentId:str,action:{type:'string',enum:['filter','preview','publish']},
      knowledgeIds:list(str),originalNos:list(str),wrongNumbers:list(str),reportId:str,wrongOnly:bool,
      practice:list({type:'object',properties:{forQuestion:str,questionId:str,prompt:str},required:['forQuestion']}),
      dueDate:str,previewId:str,confirm:bool,reconcileOnly:bool
    },['draftId','classId','studentId','action']],
    ['paper_preflight', '只读检查整卷答案、图片、分值、知识点与复用 ID', { draftId: str }],
  ];
  for (const [name, description, properties, required = []] of bankTools) {
    tools.push({ name: 'tiku_weekly_' + name, description, parameters: { type: 'object', properties, required }, output: OBJECT_OUTPUT,
      async execute(args) {
        try { return { ok: true, ...await service.paperBankTool(name, args || {}) }; }
        catch (error) { return fail(error); }
      },
    });
  }

  // ── paper intake & single-student targeted homework tools ───────────────

  tools.push({
    name: 'tiku_weekly_knowledge_nodes',
    description: '查询童澄题库真实的知识树章节与知识点节点（返回 id、name、fullPath、kgCode）。原卷录入或建题需要 targetKnowledgeId 时，应先主动调用本工具检索匹配，不要让老师手动找 ID。',
    parameters: {
      type: 'object',
      properties: {
        reportId: {type:'string',description:'错题分析时传本次报告号，登记返回的节点名称'},
        subject: { type: 'string', description: '可选：学科关键词，如“数学”“英语”“物理”“化学”“语文”' },
        keyword: { type: 'string', description: '可选：章节或知识点名称/编码关键词，如“相似”“二次函数”“九年级”“一模”' },
        type: { type: 'string', description: '可选：节点类型（subject / stage / grade / semester / chapter / topic）' },
        parentId: { type: 'string', description: '可选：父节点 ID（传 root 只看顶级节点）' },
        onlyWithKgCode: { type: 'boolean', description: '可选：仅返回带有标准 kg_code 编码的节点' },
        limit: { type: 'integer', description: '最多返回条数，默认 50，最大 200' },
      },
    },
    output: OBJECT_OUTPUT,
    async execute(args) {
      try {
        const {reportId,...filters}=args ?? {};
        const result=await service.knowledgeNodes(filters);
        if(reportId) rememberTopics(service,(await service.requireTeacher()).userId,reportId,result.nodes,[filters.keyword]);
        return {ok:true,...result};
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_paper_ingest',
    description: '接收原卷（文本 PDF、扫描 PDF、单张或多张图片本地路径/URL）或直接接收已识别的结构化题目数组，新建一份可编辑校卷草稿，不写正式题库，也不覆盖其他学科已经打开的草稿。支持传 appendToDraftId 分批追加到同一份整卷草稿；当助手已直接看清原卷图片/题目时，可直接传 questions 跳过服务端二次 AI 解析以避免大卷超时或截断。',
    parameters: {
      type: 'object',
      properties: {
        commitOnly:{type:'boolean',description:'仅入库，不创建作业或考试，不通知学生'},
        fromAnsweredPhoto:{type:'boolean',description:'已作答照片必须为 true，配合 commitOnly，仅传脱敏 questions，严禁传 files 或原图'},
        keepImages:{type:'boolean',description:'默认不保留题图，开启后仅接受已去掉作答痕迹的独立题图'},
        cleanOriginal:{type:'boolean',description:'仅限已确认无姓名、作答、批改的空白卷文件'},
        appendToDraftId: { type: 'string', description: '可选：已有草稿 ID。传入后将本次页面与题目追加到该草稿末尾（不会新建零散草稿），适合多页整卷分批录入' },
        totalScore: { type: 'number', exclusiveMinimum: 0 },
        title: { type: 'string', description: '试卷与定向作业标题，如《分数运算专项练习》' },
        subject: { type: 'string', description: '学科，默认 math' },
        classId: { type: 'string', description: '目标班级 UUID' },
        studentName: { type: 'string', description: '目标学生姓名或称呼（如“张同学”）' },
        dueDate: { type: 'string', description: '截止时间 ISO 字符串' },
        targetKnowledgeId: { type: 'string', description: '题库目标知识点/章节 ID（新建题目入库时必填）' },
        files: {
          type: 'array',
          description: '原卷文件列表，每项提供 localPath 或 url（可选 fileName / mimeType）；与 questions 同时传入时，图片仍会自动上传以供配图绑定',
          items: {
            type: 'object',
            properties: {
              localPath: { type: 'string' },
              url: { type: 'string' },
              fileName: { type: 'string' },
              mimeType: { type: 'string' },
            },
          },
        },
        textContent: { type: 'string', description: '若无文件，可直接提供原卷纯文本' },
        questions: {
          type: 'array',
          description: '可选：助手已直接识别好的结构化题目数组。传入后跳过服务端 /api/teacher/import/parse 二次解析，直接进入查重、校对与入库流程',
          items: {
            type: 'object',
            properties: {
              reuseQuestionId: str,
              originalNo: { type: 'string', description: '原卷题号，如 "1"、"25"' },
              sourcePage: { type: 'integer', description: '所在页码（从 1 开始）' },
              usePageImage: { type: 'boolean', description: '为 true 时自动将对应 sourcePage 上传后的原图 URL 绑定到本题 images' },
              type: { type: 'string', description: '题型：choice / blank / calculation / open-ended / material / judge' },
              content: { type: 'string', description: '完整题干（支持 LaTeX 公式）' },
              options: { type: 'array', description: '选择题选项数组：[{ label, text }]', items: { type: 'object', additionalProperties: true } },
              correct_option: { type: 'string', description: '标准答案，不确定可留空' },
              analysis: { type: 'string', description: '解析或答题要点' },
              score: { type: 'number', description: '分值' },
              difficulty: { type: 'integer', description: '难度 1-5' },
              images: { type: 'array', items: { type: 'string' }, description: '题目配图 URL 列表' },
              parts: { type: 'array', description: '多小问大题拆分数组', items: { type: 'object', additionalProperties: true } },
              knowledge_points: { type: 'array', items: { type: 'string' }, description: '知识点标签数组' },
              target_knowledge_id: { type: 'string', description: '可选：本题专属的知识树节点 ID（优先于整卷 targetKnowledgeId）' },
              needsReview: { type: 'boolean', description: '是否标记为待核对' },
            },
            required: ['content'],
            additionalProperties: true,
          },
        },
      },
    },
    output: OBJECT_OUTPUT,
    async execute(args) {
      try {
        return { ok: true, ...(await service.paperIngest(args ?? {})) };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_paper_list',
    description: '列出这个账号下全部原卷录入草稿。数学和化学可以同时留着，互不覆盖。当前打开的一份 active 为 true。',
    parameters: { type: 'object', properties: {} },
    output: OBJECT_OUTPUT,
    async execute() {
      try {
        const res = await service.paperGet(null);
        return { ok: true, drafts: res.drafts ?? [], activeDraftId: res.draft?.id ?? null };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_course_drafts',
    description: '列出各班未发布的课件草稿。每个 classId 一份，切换班级不会删掉其他班。已选课次会带回当前绑定的 coursewareTopicId、lessonTitle 和 html_url。',
    parameters: { type: 'object', properties: {} },
    output: OBJECT_OUTPUT,
    async execute() {
      try {
        const res = await service.listOpenCourseDrafts();
        return { ok: true, courseDrafts: res.courseDrafts ?? [] };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_lessons',
    description: '读取一门课的课次。每条包含当前课次名称 lessonTitle、已绑定的 coursewareTopicId 和学生版 html_url。覆盖已有课件前先读这一步。修改或替换已有课次/课件时，严禁先将旧课程设为 draft 再新建课程；必须复用已有 courseId / lessonId / coursewareTopicId 原地更新。',
    parameters: {
      type: 'object',
      properties: {
        courseId: { type: 'string' },
        chapterId: { type: 'string' },
      },
      required: ['courseId'],
    },
    output: OBJECT_OUTPUT,
    async execute(args) {
      try {
        return { ok: true, ...(await service.lessons(args?.courseId, args?.chapterId)) };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_topic_update',
    description: '原地更新已有课件主题的标题、html_url 和学生是否可见。不新建 topic_id。',
    parameters: {
      type: 'object',
      properties: {
        topicId: { type: 'integer', description: '已绑定到课次的 coursewareTopicId' },
        name: { type: 'string', description: '主题标题' },
        htmlUrl: { type: 'string', description: '学生版课件地址' },
        htmlVisibleToStudents: { type: 'boolean' },
      },
      required: ['topicId'],
    },
    output: OBJECT_OUTPUT,
    async execute(args) {
      try {
        return { ok: true, ...(await service.updateCoursewareTopic(args ?? {})) };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_lesson_link',
    description: '把 topic_id 绑定到指定 lesson_id 的课件范围，并可同时修改课次名称。绑定会读回确认；未确认成功时不要上传教师版。',
    parameters: {
      type: 'object',
      properties: {
        lessonId: { type: 'string' },
        topicId: { type: 'integer' },
        title: { type: 'string', description: '新的课次名称。不传则不改标题。' },
      },
      required: ['lessonId'],
    },
    output: OBJECT_OUTPUT,
    async execute(args) {
      try {
        return { ok: true, ...(await service.linkLessonCourseware(args ?? {})) };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_paper_get',
    description: '读取一份原卷校对草稿。可以同时保留多份录入；不传 draftId 只读当前打开的那一份，并在 drafts 里返回全部列表。操作其他学科必须传那一份的 draftId。',
    parameters: {
      type: 'object',
      properties: {
        draftId: { type: 'string', description: '可选草稿 ID，不填则读取当前活跃草稿' },
        questionNumber: { type: 'integer', description: '可选，只看第 N 题（从 1 开始）' },
      },
    },
    output: OBJECT_OUTPUT,
    async execute(args) {
      try {
        const res = await service.paperGet(args?.draftId ?? null);
        if (res.draft && Number.isInteger(Number(args?.questionNumber))) {
          const idx = Number(args.questionNumber) - 1;
          return {
            ok: true,
            draftId: res.draft.id,
            revision: res.draft.revision,
            title: res.draft.title,
            questionNumber: Number(args.questionNumber),
            question: res.draft.questions[idx] ?? null,
          };
        }
        return { ok: true, ...res };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_paper_student',
    description: '按班级与姓名精确匹配单个学生（重名时返回候选名单供老师选择），或设置试卷标题/截止时间/知识点等元信息。',
    parameters: {
      type: 'object',
      properties: {
        commitOnly: bool, keepImages: bool,
        draftId: { type: 'string' },
        classId: { type: 'string' },
        studentName: { type: 'string' },
        totalScore: { type: 'number', exclusiveMinimum: 0 },
        studentId: { type: 'string', description: '重名消歧时传入明确选中的学生 UUID' },
        title: { type: 'string' },
        dueDate: { type: 'string' },
        targetKnowledgeId: { type: 'string' },
      },
    },
    output: OBJECT_OUTPUT,
    async execute(args) {
      try {
        const a = args ?? {};
        if (a.commitOnly!==undefined || a.keepImages!==undefined || a.totalScore !== undefined || a.title !== undefined || a.dueDate !== undefined || a.targetKnowledgeId !== undefined) {
          await service.paperUpdateMeta({
            draftId: a.draftId,commitOnly:a.commitOnly,keepImages:a.keepImages,
            ...(a.totalScore !== undefined ? { totalScore: a.totalScore } : {}),
            ...(a.title !== undefined ? { title: a.title } : {}),
            ...(a.dueDate !== undefined ? { dueDate: a.dueDate } : {}),
            ...(a.targetKnowledgeId !== undefined ? { targetKnowledgeId: a.targetKnowledgeId } : {}),
          });
        }
        if (a.classId || a.studentName || a.studentId) {
          return { ok: true, ...(await service.paperResolveStudent(a)) };
        }
        return { ok: true, ...(await service.paperGet(a.draftId ?? null)) };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_paper_edit',
    description: '按题号修改共享草稿中的某道题（题干、选项、答案、解析、分值、配图或复用已有题 ID），面板与对话立刻看到同一版本。',
    parameters: {
      type: 'object',
      properties: {
        draftId: { type: 'string' },
        questionNumber: { type: 'integer', description: '题号（从 1 开始）' },
        questionId: { type: 'string' },
        confirmLowConfidence: { type: 'boolean' },
        patch: {
          type: 'object',
          description: '要更新的字段：content / options / correct_option / analysis / score / images / reuseQuestionId / target_knowledge_id / needsReview',
          additionalProperties: true,
        },
      },
      required: ['patch'],
    },
    output: OBJECT_OUTPUT,
    async execute(args) {
      try {
        return { ok: true, ...(await service.paperEditQuestion(args ?? {})) };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_paper_split',
    description: '把识别粘连在一起的一道题拆成两道题。',
    parameters: {
      type: 'object',
      properties: {
        draftId: { type: 'string' },
        questionNumber: { type: 'integer' },
        splitIndex: { type: 'integer' },
        secondContent: { type: 'string', description: '拆出作为第二题的题干文本' },
      },
      required: ['questionNumber'],
    },
    output: OBJECT_OUTPUT,
    async execute(args) {
      try {
        return { ok: true, ...(await service.paperSplitQuestion(args ?? {})) };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_paper_merge',
    description: '把错切的两道题合并为一道题（同时合并配图与小问）。',
    parameters: {
      type: 'object',
      properties: {
        draftId: { type: 'string' },
        firstNumber: { type: 'integer' },
        secondNumber: { type: 'integer' },
      },
      required: ['firstNumber', 'secondNumber'],
    },
    output: OBJECT_OUTPUT,
    async execute(args) {
      try {
        return { ok: true, ...(await service.paperMergeQuestions(args ?? {})) };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_paper_preview',
    description: '仅入库时展示全部题目、接收人数 0 并返回 previewKey。单生定向发布前预演：展示试卷标题、题数、班级、学生姓名与「接收人数：1」，不写入正式题库或发布作业。',
    parameters: {
      type: 'object',
      properties: { draftId: { type: 'string' } },
    },
    output: OBJECT_OUTPUT,
    async execute(args) {
      try {
        return { ok: true, ...(await service.paperPreview(args?.draftId ?? null)) };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_paper_execute',
    description: '仅入库模式需老师核对全部题目和题图并明确确认后传 commitOnly=true、confirm=true 和本版 previewKey，不建作业或考试。普通模式老师明确确认后执行：新题入库 -> 创建仅留存的正式试卷（不发考试）-> 按原题顺序发布单生定向作业。支持中断续做与幂等防重。',
    parameters: {
      type: 'object',
      properties: { draftId: str, commitOnly: bool, confirm: bool, previewKey: str },
    },
    output: OBJECT_OUTPUT,
    async execute(args) {
      try {
        return { ok: true, ...(await service.paperExecute(args?.draftId ?? null,args??{})) };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_courseware_templates',
    description: '列出插件内置的童澄全科统一课件模板（含新概念英语 2、英语、语文、数学、物理、化学、Python 创造课 7 个学科子模板）及师生双端隔离规范。',
    parameters: { type: 'object', properties: {} },
    output: OBJECT_OUTPUT,
    async execute() {
      try {
        return { ok: true, ...service.coursewarePresets() };
      } catch (error) {
        return fail(error);
      }
    },
  });

  tools.push({
    name: 'tiku_weekly_courseware_generate',
    description: '按童澄全科统一底座 + 7 学科子模板一键生成学生自学版与教师讲课版双版单文件 HTML，并自动填入第 ② 步草稿以便预演上传。不直接上传平台。数学、物理、化学封面使用本学科三步，压轴课用 subQuestions 逐问成页，每页最多 2 张图。数学抛物线实验和化学烧杯动画默认关闭，只有显式打开才加。窄屏由样式自动单栏。',
    parameters: {
      type: 'object',
      properties: {
        preset: {
          type: 'string',
          description: '学科子模板：nce（新概念英语2）/ eng / chn / math / phys / chem / python。subject=math 时强制走数学模板。',
        },
        subject: { type: 'string', description: '学科。math 或 数学 时忽略其他模板，强制数学课。' },
        lessonKind: {
          type: 'string',
          description: '英语单元复习用 preset=eng、lessonKind=unit_review 和 stages。数学课型：new_lesson（新授课）或 sprint_review（一模/压轴冲刺）。压轴课必须用 subQuestions 逐问拆解，不能交 5 页通用精简壳。',
        },
        stages: {
          type: 'array',
          description: '英语单元复习按顺序传入各专题。每项必填 id、title、minutes，所有教学内容放在对应专题内。可用 words、passageParagraphs、reciteLines、sentences、grammarSlides、examples、quickChecks。wordFamilies 每行提供 en、ph、cn、partOfSpeech、forms[]、collocations[]、contrastPairs[]、example、commonError。closeReading 每项可加 question、evidenceSpan（原句片段）、questionRef（本阶段题库 ID）、reasoning、distractorNotes[]。writingTasks 每篇提供 title、genre、prompt、outline[]、sentenceFrames[]、tenseGuide、checklist[]、minWords、modelAnswer、rubric、可选 questionId。教师私有 teacherGuide 含 ask、expectedAnswer、wrongReason、followUp、boardPlan。正式题 questions 每项含 questionId、responseMode、knowledge，不得编造 ID。',
          items: { type: 'object', additionalProperties: true },
        },
        reviews: { type: 'object', description: '间隔复习安排，day1 和 day7 各含 prompt、stageIds[]。', additionalProperties: true },
        candidateIds: { type: 'array', items: { type: 'string' }, description: '本次题库返回的候选 ID。带正式题时必传。返回 suggestedBinding 供第③步另行核对，不自动绑题。' },
        title: { type: 'string', description: '本讲标题，如 Lesson 84 · On strike' },
        headerTitle: { type: 'string', description: '顶栏显示标题，如 新概念英语 2 · Lesson 84 On strike' },
        coverGoal: { type: 'string', description: '本课学习目标' },
        topicName: { type: 'string', description: '写入平台课件主题 topics.name 的名称' },
        category: { type: 'string', description: '课件分类（如 英语 / 数学 / 物理 / 化学 / 语文 / 信息科技）' },
        lessonLabel: { type: 'string', description: '封面徽章标签，如 Lesson 83' },
        words: {
          type: 'array',
          description: '英语/新概念翻面词卡（超过 6 个自动分页；建议每个词必带 ph 音标；本机预合成双速 MP3）：[{ emoji, en, ph, cn, audioUrl? }]',
          items: { type: 'object', additionalProperties: true },
        },
        audioUrl: { type: 'string', description: '旧版字段，正式生成将按原文重新合成双速 MP3，不沿用外链' },
        passage: { type: 'string', description: '可选完整英文课文纯文本（按换行分段）；无需内置在插件中，每次对话直接传入即可' },
        passageParagraphs: {
          type: 'array',
          description: '完整课文听读中英对照段落（可选 audioUrl 播放单句 MP3）：[{ en, cn, audioUrl? }]',
          items: { type: 'object', additionalProperties: true },
        },
        passageCheck: {
          type: 'object',
          description: '可选：课文听读页内直嵌的即时理解小题：{ prompt, options: [{ key, text }], answer, explain }',
          additionalProperties: true,
        },
        closeReading: {
          type: 'array',
          description: '逐句精读（每 3 句自动分页，含结构拆解、可隐藏译文、单句音频与可选页内小题）：[{ en, cn, structure, audioUrl?, inlineCheck? }]',
          items: { type: 'object', additionalProperties: true },
        },
        closeReadingChecks: {
          type: 'array',
          description: '可选：按逐句精读分页顺序对应的页内即时小题数组（学生端作答后解锁下一页）',
          items: { type: 'object', additionalProperties: true },
        },
        grammarSlides: {
          type: 'array',
          description: '语法/句型专题精讲页数组（支持 inlineCheck 页内即测）：[{ title, formula?, points, pitfall?, conclusion?, inlineCheck? }]',
          items: { type: 'object', additionalProperties: true },
        },
        summaryWriting: {
          type: 'object',
          description: '用证据写摘要页（含文本框实写，学生端写满 minWords 词解锁范文与下一页）：{ title?, prompt, keywords: string[], modelAnswer, minWords?: number, checklist?: string[] }',
          additionalProperties: true,
        },
        historyQuestions: {type:'array',items:{type:'string'},description:'已使用的历史题干，用于本地查重，不写入师生课件'},
        hiddenBrands: {type:'array',items:{type:'string'},description:'学生课件禁用的教辅品牌词'},
        previewAudio: {type:'boolean',description:'仅结构预览时也实际合成双速 MP3'},
        speechLanguage: {type:'string',enum:speechLanguages,description:'按教材选择本机合成音色，需安装对应语音与 ffmpeg'},
        classMinutes: {
          type: 'integer',
          description: '教师版课堂倒计时默认总时长（分钟，如 45 / 90 / 120，默认 90）',
        },
        reciteLines: {
          type: 'array',
          description: '新概念 L0-L3 四级渐隐背诵句（超过 4 句自动分页，可选 audioUrl）：[{ full, cn, blanks1, blanks2, lead, audioUrl? }]',
          items: { type: 'object', additionalProperties: true },
        },
        sentences: {
          type: 'array',
          description: '英语句型精读：[{ en, cn, note }]',
          items: { type: 'object', additionalProperties: true },
        },
        segments: {
          type: 'array',
          description: '语文点词精注段落：[{ text } | { word, pinyin, meaning, note }]',
          items: { type: 'object', additionalProperties: true },
        },
        formula: { type: 'string', description: '数学/化学 KaTeX 核心公式。原样写入 slide.formula：已有 $...$ 或 $$...$$ 不再包裹，反斜杠不翻倍。' },
        points: { type: 'array', items: { type: 'string' }, description: '核心要点列表' },
        pitfall: { type: 'string', description: '高频易错提醒' },
        example: {
          type: 'object',
          description: '单道分步例题：{ title, problem, source, steps: [{ label, text }], figure? 或 figures?: [图片地址或 { src, alt, caption }] }。多道题请用 examples。',
          additionalProperties: true,
        },
        practicePerExample: {type:'boolean',description:'开启一题五练。每道例题后生成独立练习页，学生版不含练习答案与步骤。'},
        examples: {
          type: 'array',
          description: '多道分步例题。可配置 practice 数组，按 1～5 星各 1 题，逐题必填 stem、difficulty（整数）、sourcePage（正整数）、originalNo、answer（字符串）、steps（字符串数组）。新授课每项可写 steps。压轴冲刺每项必须写 subQuestions: [{ label, goal, entry, steps: [{ label, text }], answer, pitfall }]，题干里的 (1)(2)(3) 要逐问对齐。单页最多 2 张图，放 figures。公式用 $...$ 或 $$...$$。',
          items: { type: 'object', additionalProperties: true },
        },
        includeMathSandbox: { type: 'boolean', description: '数学抛物线参数实验。默认关闭。只有这节课确实要演示二次函数图像时才传 true。几何、相似等习题课不要打开。' },
        includeChemSim: { type: 'boolean', description: '化学课是否包含烧杯除杂反应动画实验' },
        code: { type: 'string', description: 'Python PRIMM 预测代码' },
        quickCheck: { type: 'object', description: '单道随堂不计分自检题：{ title, question, options: [{ key: "A", text: "..." }]（也自动兼容 ["A. 文本"] 字符串数组）, answer, explain }。explain 推荐传 { hint, steps, pitfall } 三段对象；纯字符串会作为思路提示，并自动补默认分步解析和易错避坑。', additionalProperties: true },
        quickChecks: {
          type: 'array',
          description: '听力题逐题提供 listeningText，题号 number、出处 source。多道随堂不计分自检题数组（每题独立一页，带三级讲解；options 推荐 [{ key: "A", text: "..." }]，也兼容 ["A. 文本"] 字符串数组）。explain 推荐传 { hint, steps, pitfall } 三段对象；纯字符串会作为思路提示，并自动补默认分步解析和易错避坑。',
          items: { type: 'object', additionalProperties: true },
        },
        conclusions: {
          type: 'array',
          items: { type: 'string' },
          description: '本课核心结论与口诀列表（每科必写，学生版与老师版收口页均展示）',
        },
        entranceExam: { type: 'object', description: '仅教师版可见的进门考讲评页', additionalProperties: true },
        exitExam: { type: 'object', description: '仅教师版可见的出门清收口页', additionalProperties: true },
        context: {
          type: 'object',
          description: '同步写入草稿的上下文（classId / courseId / planId / lessonId）',
          additionalProperties: true,
        },
        saveToDraft: { type: 'boolean', description: '默认 true，生成后直接填入第 ② 步双版上传草稿' },
        outputDir: { type: 'string', description: '可选：直接将生成的双端 HTML 与 spec.json 落盘到本地目录并返还文件路径' },
        filePrefix: { type: 'string', description: '可选：配合 outputDir 使用的文件前缀，如 L84（输出 L84-student.html / L84-teacher.html）' },
        specFile: { type: 'string', description: '可选：本地 spec JSON 文件路径；传入后从文件读取完整课件参数并可被本次入参覆盖' },
      },
      required: ['preset', 'title'],
    },
    output: OBJECT_OUTPUT,
    async execute(args) {
      try {
        return { ok: true, ...(await service.generateCoursewareV2(args ?? {})) };
      } catch (error) {
        return fail(error);
      }
    },
  });

  return tools.map((tool) => {
    if (typeof tool.execute !== 'function') return tool;
    const execute = tool.execute;
    return {
      ...tool,
      async execute(args,exec) {
        return losslessJson(await execute(args,exec));
      },
    };
  });
}
