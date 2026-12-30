import { readSource, readAgain, derivePair } from './handout-derived.js';
import { integerProof, checkTeaching } from './handout-review.js';
import {
  consistent,
  compareScalar,
  answerTarget,
  polynomialConflict,
  checkArithmetic,
  validTransposition,
} from './handout-math.js';
import {
  readLab,
  blindLab,
  solve,
  assemble,
  facts,
  reverse,
} from './handout-experiment.js';
import { evidence } from './handout-vision.js';
import { browser, native } from './handout-native.js';
import { randomUUID, createHash } from 'node:crypto';
import {
  readFile,
  mkdir,
  mkdtemp,
  writeFile,
  rename,
  rm,
} from 'node:fs/promises';
import { join, isAbsolute } from 'node:path';
import { bounded } from './mistake-recheck.js';
import { equivalent } from './mistake-equality.js';
import {
  draft,
  blind,
  audit,
  brief,
  shortDocument,
  questionLabel,
} from './handout-prompts.js';

export const handoutRoute =
  '老师发题目照片说「生成自学解析」「单题自学解析」「自学讲义」时优先调用 tiku_weekly_handout，参数 {}。可以先发照片，再紧接着发生成指令。即使同时提及错题分析也不进入错题、课件或试卷流程，不问班级学生，不入库，不布置。成功后如有 present 工具，使用返回的 files 原样调用 present 交付本地文件；否则直接给出本地彩色 PDF、黑白 PDF 和 HTML 文件链接；失败时立即结束本轮，仅说明待核实原因，禁止改用命令、读文件、排查插件、自动重试或调用其他工具，不代编答案，不绕过校验。';
const get = (service) => (typeof service === 'function' ? service() : service);
class Stop extends Error {}
function need(value, message) {
  if (!value) throw new Stop(message);
}
const valid = (s) => typeof s === 'string' && s.trim().length > 0;
const imageBlocks = (m) =>
  Array.isArray(m?.content) ? m.content.filter((b) => b.type === 'image') : [];
function photos(session) {
  const turns =
    session
      ?.deriveMessages?.()
      .filter(
        (m) =>
          m.role === 'user' && (!m.source?.kind || m.source.kind === 'user'),
      ) || [];
  const last = turns.at(-1);
  need(
    session?.id && last?.id && Array.isArray(last.content),
    '请在当前对话发送题目照片和生成指令',
  );
  let items = imageBlocks(last);
  if (!items.length) {
    const text = last.content
      .filter((c) => c.type === 'text')
      .map((c) => c.text)
      .join('')
      .trim();
    const previous = turns.at(-2);
    if (
      /^(?:请|帮我|请帮我)?(?:生成|制作|做一份)?(?:单题)?自学(?:解析|讲义)[。！! ]*$/.test(
        text,
      ) &&
      previous?.content?.every?.(
        (c) => c.type === 'image' || (c.type === 'text' && !c.text.trim()),
      )
    )
      items = imageBlocks(previous);
  }
  need(
    items.length > 0 && items.length <= 3,
    '请把同一道题的 1～3 张清晰照片与生成指令一起发送',
  );
  const refs = items.map((b) => b.attachment);
  need(
    refs.every(
      (r) =>
        r?.attachmentId &&
        ['image/png', 'image/jpeg', 'image/webp'].includes(r.mediaType) &&
        Number.isSafeInteger(r.bytes) &&
        r.bytes > 0 &&
        r.bytes <= 10 * 1024 * 1024,
    ),
    '仅支持 10 MB 以内的 PNG、JPEG、WebP 原图',
  );
  return refs;
}

function runtime() {
  const executable = browser();
  need(executable, '当前设备未找到打印浏览器，请联系管理员检查浏览器策略');
  return { browser: executable };
}
async function local(rt, cwd, req, signal) {
  try {
    return await native(rt, cwd, req, signal);
  } catch (e) {
    if (e instanceof Stop) throw e;
    throw new Stop(
      /^[一-龥A-Za-z]*[一-龥]+$/u.test(e.message)
        ? e.message
        : '讲义结构、公式或打印校验失败',
    );
  }
}
async function infer(llm, route, session, refs, system, input, signal) {
  const call = await get(llm).prepareCall(
    {
      ...route,
      maxTokens: 12288,
      ...(String(route.model).toLowerCase().includes('deepseek')
        ? { reasoningEffort: 'off' }
        : {}),
    },
    signal,
  );
  const content = [
    { type: 'text', text: JSON.stringify(input) },
    ...refs.map((attachment) => ({ type: 'image', attachment })),
  ];
  let text = '',
    done = false;
  for await (const chunk of call.stream({
    ...call.config,
    system,
    sessionId: session.id,
    signal,
    messages: [
      {
        role: 'user',
        id: randomUUID(),
        source: { kind: 'weekly-handout' },
        content,
      },
    ],
  })) {
    if (chunk.type === 'text-delta') text += chunk.text;
    if (chunk.type === 'finish') done = chunk.reason?.kind === 'stop';
    need(
      chunk.type !== 'error' && text.length < 100000,
      '模型返回异常，请重试',
    );
  }
  need(done, '模型输出中断，未生成讲义');
  let obj;
  try {
    obj = JSON.parse(
      text
        .trim()
        .replace(/^\x60{3}(?:json)?\s*/i, '')
        .replace(/\x60{3}$/, ''),
    );
  } catch {
    throw new Stop('模型未返回完整讲义数据，请重试');
  }
  need(
    obj && !Array.isArray(obj) && typeof obj === 'object',
    '未能识别题目结构，请确认照片只包含一道完整题。',
  );
  const location = {
    text: '题干',
    diagram: '图示标记',
    number: '数值',
    unit: '单位',
    scale: '表盘刻度',
    options: '选项',
  }[obj.field];
  const part =
    Number.isInteger(obj.part) && obj.part > 0 && obj.part <= 50
      ? '第 ' + obj.part + ' 问的'
      : '';
  const target =
    part + (typeof location === 'string' ? location : '题干、图示及数据');
  need(!obj.unclear, '图片有歧义，请确认' + target + '，补拍清晰局部。');
  need(!obj.conflict, '原题数据不一致，请核对' + target + '与原图是否一致。');
  need(
    !obj.unsupported,
    '当前题型不支持可靠解析，请确认' + target + '及作图要求，改由教师核验。',
  );
  return obj;
}

function lesson({ document, answers }) {
  const blocks = document?.blocks;
  const msg = '教学结构不完整，请确认原题各小问、条件与检验要求是否拍全。';
  need(
    Array.isArray(blocks) && Array.isArray(answers) && answers.every(valid),
    msg,
  );
  // Some vision models group the two lead-in fields inside the problem.
  const problem = blocks.find((b) => b.type === 'problem');
  if (problem) {
    const extra = [];
    if (
      Array.isArray(problem.given) &&
      !blocks.some((b) => b.type === 'given')
    ) {
      extra.push({ type: 'given', items: problem.given });
      delete problem.given;
    }
    if (valid(problem.thinking) && !blocks.some((b) => b.type === 'thinking')) {
      extra.push({ type: 'thinking', text: problem.thinking });
      delete problem.thinking;
    }
    blocks.splice(blocks.indexOf(problem) + 1, 0, ...extra);
  }
  const steps = blocks.filter((b) => b.type === 'step');
  const all = blocks.flatMap((b) =>
    b.type === 'step' ? [b, ...b.blocks] : [b],
  );
  need(
    steps.length &&
      steps.length + 1 === answers.length &&
      steps.every(
        (s, i) =>
          s.number === i + 1 &&
          s.blocks.some(
            (b) => b.type === 'paragraph' && b.text?.trim().length >= 10,
          ),
      ),
    msg,
  );
  need(
    ['problem', 'given', 'thinking', 'pitfall', 'summary'].every((type) =>
      all.some((b) => b.type === type),
    ) &&
      blocks.at(-2)?.type === 'practice' &&
      blocks.at(-1)?.type === 'answer' &&
      all.filter((b) => b.type === 'practice' || b.type === 'answer').length ===
        2,
    msg,
  );
  need(
    !/(?:身份证|准考证号|学生姓名|联系电话|1[3-9]\d{9}|https?:\/\/)/i.test(
      JSON.stringify(document),
    ),
    '讲义可能包含身份信息或外部链接，请裁净题面',
  );
  const source = all.find((b) => b.type === 'problem').text;
  if (/如图|见图|图\s*[0-9一二三四五六七八九十]|下图|图中/.test(source))
    need(
      all.some((b) => b.type === 'figure'),
      '题图未能完整提取，请确认图中标记和题干是否都拍全。',
    );
  if (/画线代替导线|连接完整|补线|连接实物|补全.*图|作图题/.test(source))
    need(
      all.some((b) => b.type === 'figure' && b.overlay?.paths?.length),
      '缺少原图标注，无法交付作图题',
    );
  return {
    practice: blocks.at(-2).text,
    stem: all.find((b) => b.type === 'problem').text,
  };
}
function verifyAnswers(first, second, stem) {
  const mismatch = '独立验算题数或依据不完整，已停止导出，请核对小问数量与顺序';
  need(
    Array.isArray(second.answers) &&
      second.answers.length + 1 === first.answers.length,
    mismatch,
  );
  const checks = [];
  [...second.answers, second.practice].forEach((v, i) => {
    const a = first.answers[i];
    need(
      valid(v?.answer) &&
        valid(v.verification) &&
        v.verification.trim().length >= 5 &&
        Array.isArray(v.checks),
      mismatch,
    );
    const tag = i === second.answers.length ? '自测' : '第 ' + (i + 1) + ' 问';
    need(
      consistent(a, v.answer, v.verification),
      tag + ' 判断结论或坐标与独立验算不符，请核对坐标、符号与条件。',
    );
    need(
      !polynomialConflict(a, v.answer),
      tag + ' 两次函数表达式的变量或系数不一致，请核对列式和展开。',
    );
    const target =
      i === second.answers.length
        ? answerTarget(first.document.blocks.at(-2).text)
        : answerTarget(stem, i);
    const exact = compareScalar(a, v.answer, target);
    if (exact) {
      need(!exact.error, tag + ' ' + exact.error);
      need(v.checks.length, tag + ' 缺少独立算式');
    } else {
      need(
        equivalent(
          {
            stem:
              i === second.answers.length
                ? first.document.blocks.at(-2).text
                : stem,
          },
          a,
          v.answer,
        ) !== false,
        tag + ' 表达式、答案集合或条件不一致，请核对原题与解集',
      );
    }
    const expected = exact?.expected ?? null;
    const group = { equations: v.checks, expected };
    try {
      checkArithmetic([group]);
    } catch (e) {
      const why = /^[一-龥]+$/.test(e.message) ? e.message : '验算式格式不完整';
      throw new Stop(
        tag + ' ' + why + '，请核对原题条件和从已知量求最终值的列式。',
      );
    }
    checks.push(group);
  });
  return checks;
}
// Compare the independent reader's full-photo anchors with projected SVG endpoints.
function checkLinks(links, figures, sizes, count) {
  const fail = '原图标注端点与独立读图不一致，请提供局部清晰照片';
  need(Array.isArray(links) && links.length === count, fail);
  const unused = [...links];
  for (const { photo, endpoints } of figures) {
    const tolerance = Math.min(
      12,
      Math.max(4, Math.min(...sizes[photo - 1]) * 0.01),
    );
    const near = ([x, y], v) =>
      Array.isArray(v) &&
      v.length === 2 &&
      v.every(Number.isFinite) &&
      Math.hypot(x - v[0], y - v[1]) <= tolerance;
    for (const [a, b] of endpoints) {
      const i = unused.findIndex(
        (l) =>
          l?.photo === photo &&
          Array.isArray(l.ends) &&
          l.ends.length === 2 &&
          ((near(a, l.ends[0]) && near(b, l.ends[1])) ||
            (near(a, l.ends[1]) && near(b, l.ends[0]))),
      );
      need(i >= 0, fail);
      unused.splice(i, 1);
    }
  }
}
function checkReview(review, n, figures, lines) {
  const all = (a, num) =>
    Array.isArray(a) && a.length === num && a.every((x) => x === true);
  need(review.privacy === true, '照片可能含隐私，请裁净并补拍');
  need(
    review.source === true,
    '原题转写未通过复核，请确认题干数值和单位，补拍题干。',
  );
  need(
    review.pitfall === true,
    '易错提醒的概念、适用条件或符号未通过独立复核，已停止导出。',
  );
  const issue = {
    reading: '图中读数或题干转写',
    calculation: '运算或代回结果',
    domain: '取值范围或遗漏的解',
    unit: '单位',
    method: '推理依据',
    practice: '自测题及其推导',
  }[review.issue];
  if (
    typeof issue === 'string' &&
    (review.teaching === false ||
      review.practice === false ||
      review.parts?.includes?.(false))
  ) {
    const n = Array.isArray(review.parts) ? review.parts.indexOf(false) : -1;
    throw new Stop(
      (n >= 0 ? '第 ' + (n + 1) + ' 问' : '') +
        issue +
        '未通过复核，已停止导出，请核对。',
    );
  }
  const bad = Array.isArray(review.parts) ? review.parts.indexOf(false) : -1;
  need(
    bad < 0,
    '第 ' + (bad + 1) + ' 问推导未通过复核，请确认已知条件和单位。',
  );
  need(review.practice === true, '自测题与答案未通过复核，请核对原题条件。');
  need(
    review.teaching === true &&
      review.practice === true &&
      all(review.parts, n),
    '逐问推导或自测未通过交叉复核，已停止导出',
  );
  need(
    all(review.figures, figures) && all(review.lines, lines),
    '原图标注未通过端点与编号复核，请提供清晰图示',
  );
}

async function generate(service, llm, attachments, exec, signal) {
  const session = exec?.agent?.session;
  const refs = photos(session);
  let userId;
  try {
    ({ userId } = await service.requireTeacher());
  } catch {
    throw new Stop('请确认童澄教师账号已登录并具有教师权限');
  }
  need(userId, '需教师身份');
  const rt = runtime();
  const opts = session.requestHeader?.()?.config || {};
  const route = {
    provider: opts.provider ?? exec.agent.options?.provider,
    model: opts.model ?? exec.agent.options?.model,
  };
  const adapter = get(llm);
  need(
    adapter?.prepareCall &&
      adapter.resolveModelInfo &&
      (
        await adapter.resolveModelInfo(route.provider, route.model, signal)
      ).inputModalities?.includes('image'),
    '请在 DSH 选择支持图片的模型',
  );
  const store = get(attachments);
  need(store?.readImage, 'DSH 附件服务不可用');
  const root = join(
    service.handoutRoot,
    createHash('sha256').update(String(userId)).digest('hex').slice(0, 24),
  );
  await mkdir(root, { recursive: true, mode: 0o700 });
  const tmp = await mkdtemp(join(root, '.work-'));
  try {
    for (const [i, ref] of refs.entries()) {
      const im = await store.readImage(ref, signal);
      need(
        im?.ref?.attachmentId === ref.attachmentId &&
          im.ref.mediaType === ref.mediaType &&
          im.data?.byteLength === ref.bytes,
        '图片附件不一致，请重新发送',
      );
      await writeFile(join(tmp, 'input-' + (i + 1)), im.data, { mode: 0o600 });
    }
    const { sizes, scene, diagram } = await local(
      rt,
      tmp,
      { count: refs.length },
      signal,
    );
    const views = [...refs];
    if (scene?.pins && scene.dials.length === 3 && store.saveImage)
      for (const detail of scene.details) {
        views.push(
          await store.saveImage({
            data: Buffer.from(detail, 'base64'),
            mediaType: 'image/jpeg',
            name: 'detail.jpg',
          }),
        );
      }
    // Optional local QA for synthetic exercises. Never include images, IDs, prompts or model history.
    const traceDir = process.env.TC_HANDOUT_QA_DIR;
    const traceId = randomUUID();
    async function record(stage, values) {
      if (traceDir && isAbsolute(traceDir)) {
        await writeFile(
          join(traceDir, traceId + '-' + stage + '.json'),
          JSON.stringify(values),
          { flag: 'wx', mode: 0o600 },
        );
      }
    }
    const ask = (prompt, body) =>
      bounded(
        () =>
          infer(
            llm,
            route,
            session,
            views,
            prompt,
            { photoSizesWH: sizes, ...body },
            signal,
          ),
        signal,
      );
    const safe = (fn, fallback = '原图数据不足，无法独立验证读数和接线') => {
      try {
        return fn();
      } catch (e) {
        throw new Stop(
          /^[一-龥，、]+$/u.test(e.message) ? e.message : fallback,
        );
      }
    };
    const meters =
      scene?.dials?.length === 3 ? safe(() => evidence(scene)) : null;
    const observed = meters ? await ask(readLab, { meters }) : null;
    const data = observed ? safe(() => facts(observed, meters)) : null;
    if (data?.notMeterLayout) views.splice(refs.length);
    const lab = data && !data.notMeterLayout;
    let pair, independentResult;
    if (lab) {
      const computed = safe(() => solve(data, meters));
      const independentMeters = safe(() => evidence(scene, true));
      const other = await ask(blindLab, { meters: independentMeters });
      need(!other.notMeterLayout, '两次实验类型判断不一致，请核对原图');
      const independent = safe(() =>
        reverse(facts(other, independentMeters), independentMeters),
      );
      independentResult = independent.check;
      pair = safe(() => assemble(scene, data, computed, independent));
    }
    const single = !meters && refs.length === 1;
    const source = single ? await ask(readSource, {}) : null;
    let computedPair;
    if (source && source.kind !== 'other') {
      // Independent re-read gets only the original photo, never the first extraction.
      const other = await ask(readAgain, {});
      await record(
        'inputs',
        [source, other].map(({ kind, tasks, facts, figures }) => ({
          kind,
          tasks,
          facts,
          figures,
        })),
      );
      computedPair = safe(
        () => derivePair(source, other, diagram),
        '原始条件无法独立计算，请核对题图及小问',
      );
    }
    const simple =
      single && !computedPair
        ? await ask(brief, { separateDiagram: !!diagram })
        : null;
    if (simple && !simple.extended && traceDir) {
      const types = (o) =>
        Object.fromEntries(
          Object.entries(o || {})
            .filter(([k]) => /^[a-zA-Z]{1,24}$/.test(k))
            .map(([k, v]) => [
              k,
              v == null ? 'empty' : Array.isArray(v) ? 'array' : typeof v,
            ]),
        );
      await record('shape', {
        fields: types(simple),
        steps: Array.isArray(simple.steps) ? simple.steps.map(types) : [],
      });
    }
    const first = computedPair
      ? computedPair.first
      : lab
        ? pair.first
        : simple && !simple.extended
          ? safe(
              () => shortDocument(simple, diagram),
              '解析步骤或答案字段不完整，未能开始独立验算，请核对每个小问及所求量。',
            )
          : await ask(draft, {});
    for (const block of first.document?.blocks || []) {
      if (block.type === 'practice' && valid(block.text))
        block.text = block.text.replace(/^自测[：:]\s*/, '');
      if (block.type === 'answer' && valid(block.text))
        block.text = block.text.replace(
          /^(?:自测(?:参考)?答案|自测|参考答案)[：:]\s*/,
          '',
        );
    }
    const { stem, practice } = lesson(first);
    need(
      first.document.blocks.every(
        (b) => b.type !== 'pitfall' || validTransposition(String(b.text)),
      ),
      '易错提醒中的移项符号有误，已停止导出，请核对移项前后的正负号。',
    );
    await record('draft', first.answers);
    need(
      !first.answers.some((x) =>
        /需修正|待核实|待计算|待补充|计算有误/.test(x),
      ),
      '解答包含未完成的推导，请核对原题及自测条件。',
    );
    const meta = first.document.meta;
    if (meta) meta.questionNumber = questionLabel(meta.questionNumber);
    // No draft, answer, explanation, crop or model history in the blind call.
    const second = computedPair
      ? computedPair.second
      : lab
        ? pair.second
        : await ask(blind, { practice });
    if (Array.isArray(second.answers))
      await record(
        'blind',
        [...second.answers, second.practice].map((v) => ({
          part: v?.part,
          answer: v?.answer,
          checks: v?.checks,
        })),
      );
    if (!lab && Array.isArray(second.answers))
      second.answers.forEach((v, i) =>
        need(
          v?.part === i + 1,
          '第 ' + (i + 1) + ' 问验算序号错位，请核对小问顺序。',
        ),
      );
    if (traceDir && (first.integerModel || second.integerModel))
      await record('models', {
        first: first.integerModel,
        second: second.integerModel,
      });
    const checks = verifyAnswers(first, second, stem);
    if (!lab) {
      safe(
        () => checkTeaching(first.document.blocks),
        '教学说明不完整，请核对原题',
      );
      const proof = safe(
        () => integerProof(first, second, stem),
        '整数最值无法复核，请核对条件',
      );
      if (proof) await record('enumeration', proof);
    }
    await mkdir(join(tmp, 'result'), { mode: 0o700 });
    let lines, figureCount;
    const { pages } = await local(
      rt,
      tmp,
      {
        document: first.document,
        sizes,
        checks,
        preview: !!lab && !!store.saveImage,
        beforePrint: async (figures, images) => {
          figureCount = figures.length;
          lines = figures.reduce((sum, f) => sum + f.endpoints.length, 0);
          need(
            figures.length === second.figureCount && lines === second.lineCount,
            '原图或补线数量不一致，请确认图示是否完整、需要补几条线。',
          );
          checkLinks(second.links, figures, sizes, lines);
          if (lab && store.saveImage)
            views[views.length - 1] = await store.saveImage({
              data: await readFile(join(tmp, 'preview.png')),
              mediaType: 'image/png',
              name: 'overlay.png',
            });
          if (
            diagram &&
            (computedPair || (simple && !simple.extended)) &&
            images.length === 1 &&
            store.saveImage
          ) {
            views.push(
              await store.saveImage({
                data: Buffer.from(images[0].split(',')[1], 'base64'),
                mediaType: 'image/png',
                name: 'figure.png',
              }),
            );
          }
          const review = await ask(
            audit,
            lab
              ? {
                  extracted: data,
                  lesson: first.document,
                  meters,
                  readings: pair.readings,
                  independent: independentResult,
                  figures,
                  pins: scene.pins,
                  description:
                    '首图为原始整题，第二张为末问局部，第三张为表盘。核对 extracted 的题干事实与原图，电阻单位易与零混淆，请读局部。表盘(a)无导线时由亮度定量程，其他表用 port 对应的实际接线柱量程。最后一张是实际印刷叠图。编号只对应新增线，未涂色的是原有导线。SVG路径相对于裁剪左上，figures.endpoints已经折回整图绝对坐标。原题可等义精简。请分别列出每问、每幅讲义插图和每根补线的布尔判定，失败时补充reason列出不符的具体事实。',
                }
              : {
                  first,
                  second,
                  figures,
                  ...(computedPair
                    ? {
                        sourceFacts: source.facts,
                        tasks: source.tasks,
                        description:
                          '逐问核对原图的条件、单位、范围、限制和所求是否完全匹配，图中坐标、每问结论、自测或提醒有误均拒绝。',
                      }
                    : {}),
                },
          );
          await record('review', {
            source: review.source,
            parts: review.parts,
            teaching: review.teaching,
            pitfall: review.pitfall,
            practice: review.practice,
            issue: review.issue,
          });
          checkReview(review, second.answers.length, figures.length, lines);
          need(
            (await service.requireTeacher()).userId === userId,
            '教师身份已变化，请重新生成',
          );
        },
      },
      signal,
    );
    signal.throwIfAborted();
    const dest = join(root, randomUUID());
    await rename(join(tmp, 'result'), dest);
    return {
      ok: true,
      pdfPath: join(dest, 'color.pdf'),
      bwPdfPath: join(dest, 'bw.pdf'),
      htmlPath: join(dest, 'color.html'),
      bwHtmlPath: join(dest, 'bw.html'),
      files: [
        {
          path: join(dest, 'color.pdf'),
          description: '单题自学解析 · 彩色 A4',
        },
        { path: join(dest, 'bw.pdf'), description: '单题自学解析 · 黑白 A4' },
        {
          path: join(dest, 'color.html'),
          description: '单题自学解析 · 可切换黑白的离线讲义',
        },
      ],
      pages,
      verified: {
        parts: second.answers.length,
        arithmetic: checks.reduce((n, g) => n + g.equations.length, 0),
        figures: figureCount,
        lines,
      },
      recipients: 0,
    };
  } finally {
    await rm(tmp, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 200,
    });
  }
}

export function handoutTool(service, output, llm, attachments) {
  return {
    name: 'tiku_weekly_handout',
    description:
      '题目照片生成自学解析。自动独立验算、复核图示并导出本地彩色和黑白 PDF 与 HTML。无需班级学生，不入库。',
    output,
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    async execute(args = {}, exec) {
      const signal = AbortSignal.any([
        AbortSignal.timeout(600000),
        ...(exec?.signal ? [exec.signal] : []),
      ]);
      try {
        need(
          args &&
            !Array.isArray(args) &&
            typeof args === 'object' &&
            (!Object.keys(args).length ||
              (Object.keys(args).length === 1 &&
                args.params &&
                typeof args.params === 'object' &&
                !Array.isArray(args.params) &&
                !Object.keys(args.params).length)),
          '仅接受当前对话的题目照片',
        );
        return await generate(service, llm, attachments, exec, signal);
      } catch (e) {
        return {
          ok: false,
          error: signal.aborted
            ? '操作已取消或超时'
            : e instanceof Stop
              ? e.message
              : '教师登录、模型或本地讲义运行环境不可用，请检查后重试',
        };
      }
    },
  };
}
