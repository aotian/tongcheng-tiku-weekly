import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtemp,
  readFile,
  rm,
  readdir,
  copyFile,
  mkdir,
} from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir, homedir } from 'node:os';
import { apply } from '../index.js';
import { createTools } from '../lib/tools.js';
import { handoutRoute } from '../lib/handout.js';

const image = process.env.TC_HANDOUT_PHOTO;
const root =
  process.env.TC_HANDOUT_RUNTIME ||
  join(homedir(), 'tmp', 'tc-single-question-handout');
const text = { type: 'text', text: '生成自学解析' };
const fake = { attachmentId: 'photo', mediaType: 'image/jpeg', bytes: 4 };
const turn = (...content) => ({ id: 'turn', role: 'user', content });
function execFor(messages) {
  return {
    agent: {
      session: {
        id: 'test',
        requestHeader: () => ({
          config: { provider: 'offline', model: 'fixture' },
        }),
        deriveMessages: () => messages,
      },
    },
  };
}
function tool(service = {}, llm, attachments) {
  return createTools(service, llm, attachments).find(
    (t) => t.name === 'tiku_weekly_handout',
  );
}
test('插件启动时注册独立入口并优先于错题提示', () => {
  const names = new Set();
  let prompt;
  const dispose = apply({
    credentials: {},
    provide: () => () => {},
    tools: {
      register(t) {
        names.add(t.name);
        return () => names.delete(t.name);
      },
    },
    webServer: { register: () => () => {} },
    systemPrompt: {
      section(s) {
        prompt = s.text;
        return () => {};
      },
    },
  });
  assert.ok(names.has('tiku_weekly_handout'));
  assert.ok(
    prompt.includes(handoutRoute) &&
      prompt.indexOf(handoutRoute) < prompt.indexOf('tiku_weekly_mistakes'),
  );
  dispose();
  assert.equal(names.size, 0);
});
test('自学解析独立工具，不接受学生、路径或其他消息的附件', async () => {
  let calls = 0;
  const t = tool({
    requireTeacher() {
      calls++;
      throw Error('private');
    },
  });
  assert.match(handoutRoute, /生成自学解析/);
  assert.equal(t.parameters.additionalProperties, false);
  const photo = { type: 'image', attachment: fake };
  for (const args of [
    { studentId: 'x' },
    { params: { studentId: 'x' } },
    { classId: 'x' },
    { path: '/tmp/a' },
    { answer: 'x' },
  ]) {
    assert.equal(
      (await t.execute(args, execFor([turn(photo, text)]))).ok,
      false,
    );
  }
  for (const m of [
    [turn(text)],
    [turn(photo), turn({ type: 'text', text: '其他问题' }), turn(text)],
    [turn(photo, text), turn(text)],
  ]) {
    assert.equal((await t.execute({}, execFor(m))).ok, false);
  }
  assert.equal(calls, 0);
  for (const m of [[turn(photo), turn(text)], [turn(photo, text)]]) {
    const result = await t.execute({}, execFor(m));
    assert.equal(result.ok, false);
    assert.doesNotMatch(result.error, /private/);
  }
  assert.equal(calls, 2);
});

async function replies() {
  const document = JSON.parse(
    await readFile(join(root, 'fixtures/physics-q17.json'), 'utf8'),
  );
  document.meta.lead = '抓住两次电流相同这一条件，判断电压表测的是哪一段。';
  document.blocks[2].blocks = [
    {
      type: 'paragraph',
      text: '图 (a) 指针在中间，可能是 1.5 V 或 7.5 V。灯较暗，电压低于 2.5 V，取 ==1.5 V==。小华只接了灯泡，忽略导线、电流表的电阻，电源电压也是 **1.5 V**。',
    },
  ];
  document.blocks[3].blocks[0].text =
    '图 (b) 选 0.6 A 量程，指针在 0.2 A 左侧两格，读作 ==0.16 A==。图 (c) 选 3 V 量程，满偏为 ==3.0 V==。';
  const figs = document.blocks.filter((b) => b.type === 'figure');
  for (const [i, f] of figs.entries()) {
    delete f.src;
    delete f.printRange;
    f.photo = 1;
    f.crop = i ? [240, 580, 350, 310] : [109, 295, 635, 179];
    if (f.overlay) delete f.overlay.dots;
  }
  document.blocks.unshift({
    type: 'problem',
    text: '小灯泡标有“2.5 V”。小华测得图 14(a)(b) 的示数，灯较暗。小明更换电源、串联变阻器，滑片在 M 时电流不变，电压表如图 (c)。向 B 移动，正常发光时一只表偏了两格。求小华的电源电压，补全图 15，求额定电阻，判断 10 只同规格灯泡和 50 Ω 电阻串联接在 30 V 电源上能否正常发光。',
  });
  const answers = [
    '1.5 V',
    'B 接电源负极、负表笔接 B、3 V 接 C',
    '12.5 Ω',
    '不能正常发光',
    '25 Ω',
  ];
  const row = (answer, verification, ...eq) => ({
    answer,
    verification,
    checks: eq.map((s) => {
      const [lhs, rhs] = s.split('=');
      return { lhs, rhs };
    }),
  });
  const second = {
    answers: [
      row('1.5 V', '较暗排除大于额定值的量程，取小量程的一半', '3/2=1.5'),
      row('负极与表负接 B，电压表正接 C', '移动到 B 时接入电阻要减小。'),
      row(
        '12.5 Ω',
        '电压表变化十格，电流增加两格，反乘电阻核对。',
        '(3-(4.5-2.5))/0.1=10',
        '0.16+2*0.02=0.2',
        '2.5/0.2=12.5',
      ),
      row(
        '不能正常发光',
        '额定电流下所需总压超过实际电源。',
        '10*2.5+0.2*50=35',
      ),
    ],
    practice: row(
      '25 Ω',
      '电阻分压五伏，反代总电压。',
      '(30-25)/0.2=25',
      '25+0.2*25=30',
    ),
    figureCount: 2,
    lineCount: 3,
    links: [
      [
        [315, 859],
        [392, 754],
      ],
      [
        [432, 630],
        [392, 754],
      ],
      [
        [448, 630],
        [474, 710],
      ],
    ].map((ends) => ({ photo: 1, ends })),
  };
  const audit = {
    pitfall: true,
    source: true,
    teaching: true,
    privacy: true,
    practice: true,
    parts: [true, true, true, true],
    figures: [true, true],
    lines: [true, true, true],
  };
  second.answers.forEach((v, i) => (v.part = i + 1));
  return [{ document, answers }, second, audit];
}
test('第17题原始照片，隔离教师会话和模型回放', { skip: !image }, async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), 'tc-handout-test-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const data = await readFile(image);
  let ref = { ...fake, bytes: data.length },
    store = { readImage: async () => ({ data, ref }) };
  if (process.env.TC_DSH_ATTACHMENT) {
    const adapter = await import(process.env.TC_DSH_ATTACHMENT);
    const dir = join(tmp, 'dsh-home', 'attachments', 'v1');
    ref = await adapter.saveImageFile(
      dir,
      { data, mediaType: 'image/jpeg', name: 'question.jpg' },
      {
        maxImageBytes: 10485760,
        maxImageDimension: 8192,
        maxImagePixels: 30000000,
        mediaTypes: ['image/jpeg', 'image/png'],
      },
      { maxBytes: 4194304, maxPixels: 30000000, maxDimension: 8192 },
    );
    store = { readImage: (r, signal) => adapter.readImageFile(dir, r, signal) };
    assert.deepEqual([ref.width, ref.height], [960, 1280]);
  }
  const user = turn({ type: 'image', attachment: ref });
  const exec = execFor([
    user,
    turn(text),
    { ...turn(text), source: { kind: 'runtime-context' } },
  ]);
  let failures = 0;
  async function run(change = () => {}, options = {}) {
    const sequence = await replies();
    change(...sequence);
    sequence.unshift({ notMeterLayout: true });
    const requests = [];
    let auth = 0;
    const service = {
      requireTeacher: async () => ({
        userId: options.changeTeacher && auth++ ? 'other' : 'teacher',
      }),
      handoutRoot: join(tmp, 'handouts'),
    };
    const llm = {
      async resolveModelInfo() {
        return { inputModalities: ['image'] };
      },
      async prepareCall() {
        return {
          config: {},
          async *stream(req) {
            requests.push(req);
            yield {
              type: 'text-delta',
              text: JSON.stringify(sequence.shift()),
            };
            yield { type: 'finish', reason: { kind: 'stop' } };
          },
        };
      },
    };
    const result = await tool(
      service,
      () => llm,
      () => store,
    ).execute({ params: {} }, exec);
    return { result, requests };
  }
  const { result, requests } = await run();
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(requests.length, 4);
  assert.deepEqual(
    result.files.map((f) => f.path),
    [result.pdfPath, result.bwPdfPath, result.htmlPath],
  );
  assert.deepEqual(result.verified, {
    parts: 4,
    arithmetic: 7,
    figures: 2,
    lines: 3,
  });
  assert.deepEqual(result.pages, { color: 2, bw: 2 });
  for (const req of requests) {
    assert.equal(req.messages.length, 1);
    assert.deepEqual(req.messages[0].content[1].attachment, ref);
  }
  const blind = JSON.parse(requests[2].messages[0].content[0].text);
  assert.deepEqual(Object.keys(blind), ['photoSizesWH', 'practice']);
  assert.doesNotMatch(JSON.stringify(blind), /12\.5|25 Ω/);
  const html = await readFile(result.htmlPath, 'utf8');
  assert.match(html, /图 15/);
  assert.match(html, /tc-frac/);
  assert.match(html, /0\.16 A/);
  assert.match(
    await readFile(result.bwHtmlPath, 'utf8'),
    /stroke-dasharray="7 3"/,
  );
  for (const k of ['pdfPath', 'bwPdfPath'])
    assert.equal(
      (await readFile(result[k])).subarray(0, 5).toString(),
      '%PDF-',
    );
  if (process.env.TC_HANDOUT_PROOF) {
    const proof = process.env.TC_HANDOUT_PROOF;
    await mkdir(proof, { recursive: true });
    for (const [k, n] of Object.entries({
      pdfPath: 'color.pdf',
      bwPdfPath: 'bw.pdf',
      htmlPath: 'color.html',
      bwHtmlPath: 'bw.html',
    }))
      await copyFile(result[k], join(proof, n));
  }
  const reject = async (change, match, options) => {
    const { result } = await run(change, options);
    assert.equal(result.ok, false);
    assert.match(result.error, match);
    const teachers = await readdir(join(tmp, 'handouts'));
    assert.equal(teachers.length, 1);
    assert.equal((await readdir(join(tmp, 'handouts', teachers[0]))).length, 1);
    failures++;
  };
  await reject((a) => (a.unclear = true), /歧义/);
  await reject((a) => a.document.blocks.pop(), /结构/);
  await reject((a, b) => (b.answers[2].answer = '13 Ω'), /第 3 问/);
  await reject((a, b) => (b.answers[2].answer = '12.5 V'), /第 3 问/);
  await reject((a, b) => (b.practice.checks[0].rhs = '50'), /等式/);
  await reject(
    (a, b) => (b.practice.checks = [{ lhs: '1+1', rhs: '2' }]),
    /最终数值/,
  );
  await reject((a) => (a.document.blocks[2].src = '../secret'), /序号/);
  await reject(
    (a) => (a.document.blocks[5].overlay.paths[0] = 'M 2,2 L 900,370'),
    /超出/,
  );
  await reject((a, b) => (b.links[0].ends[0] = [10, 10]), /端点/);
  await reject((a, b, c) => (c.lines[1] = false), /标注/);
  await reject((a, b, c) => c.parts.pop(), /复核/);
  await reject((a, b, c) => (c.privacy = false), /隐私/);
  await reject(() => {}, /身份/, { changeTeacher: true });
  t.diagnostic('已拒绝 ' + failures + ' 个异常场景，临时文件清理通过');
});
import { engines } from '../lib/handout-native.js';
import { checkArithmetic } from '../lib/handout-math.js';
test('Windows 系统和用户安装路径无需 PATH 或 Python', () => {
  const dirs = engines('win32', {
    'ProgramFiles(x86)': 'C:/Program Files (x86)',
    LOCALAPPDATA: 'C:/Users/老师/AppData/Local',
  });
  assert.ok(
    dirs.includes(
      String.raw`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`,
    ),
  );
  assert.ok(
    dirs.includes(
      String.raw`C:\Users\老师\AppData\Local\Google\Chrome\Application\chrome.exe`,
    ),
  );
});
test('精确复算拒绝无效输入、除零和不等式', () => {
  const verify = (lhs) =>
    checkArithmetic([{ equations: [{ lhs, rhs: '0.3' }], expected: '0.3' }]);
  verify('0.1+0.2');
  for (const input of ['.', '1/0', '0.4', 'eval(1)'])
    assert.throws(() => verify(input));
});
import { native, browser } from '../lib/handout-native.js';
for (const [name, count] of [
  ['math-short', 1],
  ['physics-long', 3],
]) {
  test(name + ' 双模式分页及表格默认列', { skip: !image }, async () => {
    const cwd = await mkdtemp(join(tmpdir(), '讲义 A4-'));
    try {
      await mkdir(join(cwd, 'result'));
      const document = JSON.parse(
        await readFile(join(root, 'fixtures', name + '.json'), 'utf8'),
      );
      const result = await native({ browser: browser() }, cwd, {
        document,
        sizes: [],
        checks: [],
      });
      assert.deepEqual(result.pages, { color: count, bw: count });
    } finally {
      await rm(cwd, { recursive: true, force: true, maxRetries: 5 });
    }
  });
}
import { consistent } from '../lib/handout-math.js';
import { solve, reverse, assemble, facts } from '../lib/handout-experiment.js';
import { evidence, wiring } from '../lib/handout-vision.js';
test('独立判断不得与计算过程相反，坐标必须匹配', () => {
  assert.equal(consistent('在', '不在', '代入相等，点在直线上'), false);
  assert.equal(consistent('在', '在', '代入不等，所以点不在直线上'), false);
  assert.equal(consistent('点在直线上', '在', '代入后相等'), true);
  assert.equal(consistent('(−2，0)', '(2,0)', '代回'), false);
});
const experiment = {
  q: 9,
  ampScales: [0.6, 3],
  voltScales: [3, 15],
  faces: 6,
  circuit: 7,
  first: '小李',
  next: '小田',
  rated: 2.4,
  brightness: 'dim',
  ranges: [3, 15],
  amp: 0.6,
  volt: 3,
  start: 'P',
  toward: 'X',
  left: 'X',
  right: 'Y',
  upper: 'Z',
  delta: 3,
  count: 5,
  fixed: 20,
  supply: 16,
  asks: ['source', 'connect', 'resistance', 'string'],
};
const meters = [12, 7, 22].map((tick, i) => ({
  tick,
  total: 30,
  port: i ? 'middle' : 'open',
}));
test('新数据、改滑片方向、改刻度和电源后答案随之变化', () => {
  const c = solve(experiment, meters);
  assert.deepEqual(c.check, reverse(experiment, meters).check);
  assert.equal(c.check.lower, 'X');
  assert.equal(c.check.resistance, 12);
  assert.equal(c.check.normal, true);
  const variant = { ...experiment, supply: 15, toward: 'Y', fixed: 15 };
  assert.equal(solve(variant, meters).check.lower, 'Y');
  assert.equal(solve({ ...variant, supply: 14 }, meters).check.normal, false);
  assert.throws(() => solve({ ...experiment, delta: 12 }, meters));
  assert.throws(() => facts({ ...experiment, fixed: '200' }));
  assert.throws(() =>
    evidence({
      pins: {},
      dials: [
        {
          tip: { index: 1, margin: 70 },
          shaft: { index: 2, margin: 70 },
          best: { score: 80 },
        },
      ],
    }),
  );
});
test('原图定位、接线与变更条件的交叉核验', { skip: !image }, async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), '电表 test-'));
  t.after(() => rm(cwd, { recursive: true, force: true, maxRetries: 5 }));
  await copyFile(image, join(cwd, 'input-1'));
  const { scene } = await native({ browser: browser() }, cwd, { count: 1 });
  assert.deepEqual(
    evidence(scene).map((m) => m.tick),
    [15, 8, 30],
  );
  assert.deepEqual(evidence(scene), evidence(scene, true));
  const f = {
    ...experiment,
    rated: 2.5,
    toward: 'Y',
    delta: 2,
    count: 10,
    fixed: 50,
    supply: 30,
  };
  const c = solve(f, evidence(scene)),
    s = reverse(f, evidence(scene, true));
  const pair = assemble(scene, f, c, s);
  assert.equal(c.check.resistance, 12.5);
  assert.equal(c.check.requiredVoltage, 35);
  assert.equal(pair.second.links.length, 3);
  assert.throws(() =>
    assemble(scene, f, c, reverse({ ...f, fixed: 500 }, evidence(scene, true))),
  );
  assert.throws(() => wiring(scene, [['V0', 'V2', '短路']]));
  const opposite = { ...f, toward: 'X', supply: 35 };
  const changed = assemble(
    scene,
    opposite,
    solve(opposite, evidence(scene)),
    reverse(opposite, evidence(scene, true)),
  );
  assert.notDeepEqual(changed.second.links[0], pair.second.links[0]);
  assert.equal(changed.first.answers[3], '能');
});
test('量程按导线选择，图号格式等价，禁止使用模型自填量程覆盖物理接线', () => {
  const input = {
    ...experiment,
    fixed: '20 Ω',
    amp: 999,
    volt: 999,
    faces: '图6',
  };
  const f = facts(input, meters);
  assert.equal(f.amp, 0.6);
  assert.equal(f.volt, 3);
  assert.equal(f.faces, 6);
  assert.equal(
    facts(
      input,
      meters.map((m) => ({ ...m, port: 'right' })),
    ).amp,
    3,
  );
  assert.throws(() => facts({ ...input, voltScales: [15, 3] }, meters));
});

import { fileURLToPath } from 'node:url';
const synthetic = fileURLToPath(new URL('./handout-ci/', import.meta.url));
const runPrint = process.env.TC_PDF_CI === '1';
test(
  '真实浏览器打印 A4 后用 PDF.js 查中文和分数坐标',
  { skip: !runPrint },
  async (t) => {
    const { checkPdf } = await import('./handout-ci/check.mjs');
    const cwd = await mkdtemp(join(tmpdir(), '真实打印 A4-'));
    t.after(() => rm(cwd, { recursive: true, force: true, maxRetries: 6 }));
    await mkdir(join(cwd, 'result'));
    const document = JSON.parse(
      await readFile(join(synthetic, 'math-short.json'), 'utf8'),
    );
    assert.ok(browser(), '需要 Edge 或 Chrome');
    await native({ browser: browser() }, cwd, {
      document,
      sizes: [],
      checks: [],
    });
    for (const name of ['color', 'bw']) {
      const pdf = join(cwd, 'result', name + '.pdf');
      await checkPdf(pdf);
      if (process.env.TC_PDF_DIR) {
        await mkdir(process.env.TC_PDF_DIR, { recursive: true });
        await copyFile(pdf, join(process.env.TC_PDF_DIR, name + '.pdf'));
      }
    }
  },
);
const briefReply = {
  subject: '数学',
  questionNumber: '例题',
  title: '直线与横轴',
  lead: '观察纵坐标',
  stem: '已知直线 y = 3x − 6，求它与横轴的交点。',
  given: ['y = 3x − 6'],
  thinking: '令纵坐标为零。',
  steps: [
    {
      title: '求交点',
      why: '横轴上的点纵坐标等于零，代入求解。',
      equation: '3x = 6',
      conclusion: '交点为(2,0)。',
      answer: '(2,0)',
    },
  ],
  pitfall: '不要混淆横轴与纵轴。',
  summary: '先令纵坐标等于零。',
  practice: '求 y=x−1 与横轴交点。',
  solution: '横坐标为1，代回纵坐标为零。',
  result: '(1,0)',
};
const item = (answer) => ({
  part: 1,
  answer,
  verification: '代回检查纵坐标为零。',
  checks: [],
});
const blindReply = {
  answers: [item('(2,0)')],
  practice: item('(1,0)'),
  figureCount: 0,
  lineCount: 0,
  links: [],
};
for (const [label, sequence, message] of [
  [
    '非实验题返回缺项不误报电路读数',
    [{ ...briefReply, steps: [{ ...briefReply.steps[0], answer: null }] }],
    /答案字段不完整.*独立验算/,
  ],
  [
    '照片模糊',
    [{ unclear: true, part: 1, field: 'diagram' }],
    /第 1 问的图示标记/,
  ],
  [
    '原题数据冲突',
    [briefReply, { conflict: true, field: 'unit' }],
    /数据不一致.*单位/,
  ],
  [
    '不支持的题型',
    [{ unsupported: true, field: 'options' }],
    /题型不支持.*选项/,
  ],
  [
    '独立验算错位',
    [briefReply, { ...blindReply, answers: [{ ...item('(2,0)'), part: 2 }] }],
    /第 1 问.*错位/,
  ],
  [
    '独立验算不同',
    [briefReply, { ...blindReply, answers: [item('(3,0)')] }],
    /第 1 问.*独立验算不符/,
  ],
  [
    '提醒没有单独通过审校',
    [
      briefReply,
      blindReply,
      {
        privacy: true,
        source: true,
        teaching: true,
        practice: true,
        parts: [true],
        figures: [],
        lines: [],
      },
    ],
    /易错提醒/,
  ],
  [
    '终审不通过',
    [briefReply, blindReply, { privacy: true, source: false }],
    /转写未通过/,
  ],
]) {
  test(
    label + '，指出核对位置并停止，不留下讲义',
    { skip: !runPrint && !browser() },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), '拒绝出件-'));
      t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }));
      const data = await readFile(join(synthetic, 'source.jpg'));
      const ref = { ...fake, bytes: data.length };
      let calls = 0;
      const llm = {
        resolveModelInfo: async () => ({ inputModalities: ['image'] }),
        prepareCall: async () => ({
          config: {},
          async *stream() {
            const next =
              calls++ === 0 ? { kind: 'other' } : sequence[calls - 2];
            if (next?.source === false)
              assert.deepEqual(
                (await readdir(dir, { recursive: true })).filter(
                  (f) => /\.(pdf|html)$/.test(f) && !f.endsWith('crop.html'),
                ),
                [],
              );
            yield { type: 'text-delta', text: JSON.stringify(next) };
            yield { type: 'finish', reason: { kind: 'stop' } };
          },
        }),
      };
      const result = await tool(
        { requireTeacher: async () => ({ userId: 'test' }), handoutRoot: dir },
        () => llm,
        () => ({ readImage: async () => ({ ref, data }) }),
      ).execute({}, execFor([turn({ type: 'image', attachment: ref }, text)]));
      assert.equal(result.ok, false);
      assert.match(result.error, message);
      assert.equal(calls, sequence.length + 1);
      assert.equal(result.files, undefined);
      assert.equal((await readdir(dir, { recursive: true })).length, 1);
    },
  );
}
import { diagramBand } from '../lib/handout-vision.js';
import { shortDocument, questionLabel } from '../lib/handout-prompts.js';
test('独立配图按墨迹与留白定位，文字行和被切断的图形不作自动配图', () => {
  const w = 800,
    h = 700,
    g = new Uint8Array(w * h).fill(238);
  for (const y of [36, 102, 165]) g.fill(12, w * y + 48, w * y + 720);
  assert.equal(diagramBand(g, w, h), null);
  for (let y = 260; y < 520; y++) g.fill(14, w * y + 220, w * y + 490);
  const region = diagramBand(g, w, h);
  assert.ok(
    region[0] < 220 &&
      region[0] + region[2] > 490 &&
      region[1] > 165 &&
      region[1] < 260 &&
      region[1] + region[3] > 520,
  );
  const doc = shortDocument(briefReply, region);
  assert.deepEqual(doc.document.blocks[1].crop, region);
  assert.equal(doc.document.blocks[1].type, 'figure');
  g.fill(12, 320 * w, 320 * w + 250);
  assert.equal(diagramBand(g, w, h), null);
});

test('题号保留实际编号，缺失或生成指令只显示例题', () => {
  for (const value of [
    undefined,
    '第 题，无题号写例题',
    '第 … 题',
    '无题号',
    '',
  ])
    assert.equal(questionLabel(value), '例题');
  for (const value of ['第 36 题', '第十题', '7'])
    assert.equal(questionLabel(value), value);
});

import { compareScalar } from '../lib/handout-math.js';
test('精确分式、同一单位和变量，不能混淆精度、缺项与错位', () => {
  for (const [a, b] of [
    ['(3/4)', '0.75'],
    ['−3÷5', '-6/10'],
    ['4 焦耳', '4 J'],
    ['x=1/4', 'x=0.25'],
    ['$\\frac{1}{2}$', '0.50'],
  ])
    assert.ok(compareScalar(a, b).expected);
  for (const [a, b] of [
    ['1/3', '0.3333333333333333'],
    ['9007199254740992', '9007199254740993'],
    ['2 J', '2'],
    ['3 m', '3 M'],
    ['1/0', '1/0'],
    ['2(1/3)', '7'],
    ['2\\frac{1}{3}', '7'],
    ['3A', '3V'],
    ['x=3', 'y=3'],
    ['y=2x+1', '3'],
    ['-3/5', '3/5'],
  ])
    assert.ok(compareScalar(a, b).error);
  const { expected } = compareScalar('1/3', '2/6');
  assert.throws(
    () =>
      checkArithmetic([{ expected, equations: [{ lhs: '2+2', rhs: '4' }] }]),
    /最终数值/,
  );
  assert.throws(
    () =>
      checkArithmetic([
        { expected, equations: [{ lhs: '1/3', rhs: '0.333' }] },
      ]),
    /等式/,
  );
  assert.throws(
    () =>
      checkArithmetic([
        { expected, equations: [{ lhs: '(2 / 6)', rhs: '2/6' }] },
      ]),
    /最终数值/,
  );
  assert.equal(compareScalar('x=1或2', 'x=1或2'), null);
});
test('精确开方及数字平方必须得到最终数值，代回与平方证据不能替代', () => {
  const run = (lhs, rhs, expected = rhs) =>
    checkArithmetic([{ expected, equations: [{ lhs, rhs }] }]);
  run('sqrt(5*20)', '10');
  run('sqrt(9/16)', '0.75');
  run('-3*5^2+1', '-74');
  run('-2^2', '-4');
  assert.throws(() => run('sqrt(5*20)', '-10'));
  assert.throws(() => run('sqrt(2)', '1.414'));
  assert.throws(() => run('sqrt(-1)', '1'));
  assert.throws(() => run('5^20', '25'));
  assert.throws(() => run('(5^2)^2', '625'));
  assert.throws(() => run('5*20', '100', '10'), /最终数值/);
  assert.throws(() => run('2*3+1', '7', '3'), /最终数值/);
});
test('应用题必须在对应步骤展示最终量，进入审校前避免只剩中间变量', () => {
  const t = structuredClone(briefReply);
  t.steps[0].conclusion = '代入得横坐标为2。';
  const step = shortDocument(t).document.blocks.find((x) => x.type === 'step');
  assert.match(step.blocks.at(-1).text, /答：\(2,0\)/);
});
import { validTransposition } from '../lib/handout-math.js';
test('易错提醒自身也必须正确变号', () => {
  assert.ok(validTransposition('−3 移项后变为 +3，2.5 移项后为 −2.5'));
  assert.equal(validTransposition('−3 移项后变为 −3'), false);
});
import {
  integerProof,
  prepareLesson,
  checkTeaching,
} from '../lib/handout-review.js';
test('整数二次最值逐点枚举，双方一致仍须拒绝连续顶点、漏解及错误变量', () => {
  const model = {
    a: -4,
    b: 12,
    c: 1,
    lo: -5,
    hi: 6,
    scale: 2,
    shift: 8,
    part: 2,
    goal: 'max',
  };
  function proof(answer, other = model, alt = answer) {
    return integerProof(
      { integerModel: model, answers: ['y=−4x²+12x+1', answer, '自测'] },
      { integerModel: other, answers: [{}, { answer: alt }] },
      '整数最大值',
    );
  }
  assert.deepEqual(proof('10 或 12，最大值 9'), {
    part: 2,
    points: ['10', '12'],
    value: '9',
  });
  for (const bad of ['10，9', '1，2，9', '10或12，10', '10，12，9.1'])
    assert.throws(() => proof(bad), /枚举/);
  assert.throws(() => proof('10，12，9', model, '12，9'), /枚举/);
  assert.throws(() => proof('10，12，9', { ...model, lo: 0 }), /模型/);
  assert.throws(
    () => integerProof({ answers: ['y=x²', '自测'] }, {}, '最小值，整数'),
    /模型/,
  );
  Object.assign(model, { a: 1, b: 2, c: -2, scale: -1, shift: 0, goal: 'min' });
  assert.equal(proof('1，−3').value, '-3');
});
test('按印刷编号拆问，求解和检验同属一问，缺项不可推测', () => {
  const raw = {
    ...briefReply,
    stem: '解方程并代回检验',
    steps: [{ ...briefReply.steps[0], answer: 0 }],
  };
  assert.equal(prepareLesson(raw).steps[0].answer, '0');
  assert.throws(
    () => prepareLesson({ ...raw, steps: [...raw.steps, ...raw.steps] }),
    /拆为多问/,
  );
  assert.throws(
    () => prepareLesson({ ...raw, stem: '（1）求值（2）判断' }),
    /编号/,
  );
  assert.throws(() => prepareLesson({ ...raw, steps: [{}] }), /答案字段/);
  assert.throws(
    () => prepareLesson({ ...raw, practice: '如图，更换一个点' }),
    /图示/,
  );
});
test('教学文字检查范围包含步骤正文', () => {
  assert.throws(
    () =>
      checkTeaching([{ type: 'step', blocks: [{ text: '面积为负或为零' }] }]),
    /端点/,
  );
  checkTeaching([{ text: '实际长度为正，不能取到端点。' }]);
});
import { answerTarget, polynomialConflict } from '../lib/handout-math.js';
import { teachingReminder } from '../lib/handout-review.js';
test('恒等式按系数精确比较，符号验算不能冒充最终数值依据', () => {
  const run = (lhs, rhs, expected = null) =>
    checkArithmetic([{ equations: [{ lhs, rhs }], expected }]);
  run('(3-5)^2', '4', '4');
  run('x*(9-3*x)', '-3*x^2+9*x');
  run('(x-0.3)^2', 'x²-0.6x+0.09');
  run('(-5)^2', '25');
  run('1/3+2/3', '1');
  for (const [a, b] of [
    ['x*(x-1)', '0'],
    ['x*x', 'y*y'],
    ['x/x', '1'],
    ['1/(x-1)', '0'],
    ['sqrt(x²)', 'x'],
    ['-(2-5)^2', '9'],
    ['(x+1)^2', 'x²+1'],
    ['2^10', '1024'],
    ['(3^2)^2', '81'],
    ['2(1/3)', '7'],
  ])
    assert.throws(() => run(a, b));
  assert.throws(() => run('x-x+8', '8', '8'), /最终数值/);
  assert.ok(polynomialConflict('S=3x²−6x（单位）', 'S=3*x^2-5*x'));
  assert.equal(polynomialConflict('y=x*(x-5)', 'y=x²−5x'), false);
});
test('只有题面唯一指明所求量时才统一空标签，保留单位和变量约束', () => {
  for (const [q, k] of [
    ['在三角形中，D、E 分别在两边，求 MN 的长度。', 'MN'],
    ['解方程并检验：4(z+1)=12', 'z'],
    ['求 k 的值。', 'k'],
  ]) {
    assert.equal(answerTarget(q), k);
    assert.equal(compareScalar('2', k + '=2', answerTarget(q)).expected, '2');
    assert.ok(compareScalar('2', 'b=2', k).error);
    assert.ok(compareScalar('2', k + '=2 A', k).error);
  }
  assert.ok(compareScalar('2', 'x=2').error);
  assert.equal(answerTarget('求 x 和 y 的值。'), '');
  assert.equal(answerTarget('（1）求 x。（2）求 y。', 1), 'y');
  assert.ok(compareScalar('y=2', 'y=2', 'x').error);
});
test('易错提醒给出正向核查依据，不沿用错误反例', () => {
  assert.match(
    teachingReminder('解方程并检验', '把移项变号说成错误'),
    /移项时要变号/,
  );
  assert.match(
    teachingReminder('重物匀速上升', '重力和拉力是同一个力'),
    /合力为零/,
  );
  assert.match(teachingReminder('直角三角形', '相似比算错底数'), /对应顶点/);
});

import { derivePair } from '../lib/handout-derived.js';
test('两次读图按原始条件计算，提价并列最优、达标全集、问序和边界', () => {
  const input = {
    kind: 'pricing',
    stem: '进价3元，原价5元，销量18，每涨1元少卖2件，提价整数0≤x≤8。（1）利润函数（2）最优售价及利润（3）利润至少56元的售价',
    tasks: ['profit', 'best', 'qualify'],
    figures: 0,
    facts: {
      cost: 3,
      price: 5,
      sales: 18,
      drop: 2,
      lo: 0,
      hi: 8,
      threshold: 56,
    },
  };
  const { first, second } = derivePair(input, structuredClone(input));
  assert.equal(first.answers[1], '8元、9元，最大利润为60元');
  assert.equal(first.answers[2], '7元、8元、9元、10元');
  integerProof(first, second, input.stem);
  assert.throws(() =>
    derivePair(input, { ...input, facts: { ...input.facts, hi: 5 } }),
  );
  assert.throws(() =>
    derivePair(input, { ...input, tasks: ['best', 'profit', 'qualify'] }),
  );
  const changed = { ...input, facts: { ...input.facts, threshold: 65 } };
  assert.throws(() => derivePair(changed, changed));
});
test('围墙面积配方和判别式双解、重根与倒序任务', () => {
  for (const area of [192, 200]) {
    const raw = {
      kind: 'wall',
      stem:
        '篱笆40米靠墙围矩形（1）面积函数和范围（2）面积为' +
        area +
        '时的边长（3）最大面积及边长',
      tasks: ['domain', 'roots', 'peak'],
      figures: 0,
      facts: { length: 40, area },
    };
    const pair = derivePair(raw, structuredClone(raw));
    assert.equal(pair.first.answers[1], area === 192 ? '8 m 或 12 m' : '10 m');
    assert.match(pair.first.answers[2], /200 m/);
  }
});
test('反比例函数两问逐项对应，拒绝漏问、重号和缺图', () => {
  const raw = {
    kind: 'inverse',
    stem: '经过点P（1）求k（2）x=8时求y',
    tasks: ['coefficient', 'value'],
    figures: 1,
    facts: { px: -3, py: 4, at: 8 },
  };
  const diagram = [0, 0, 10, 10];
  assert.deepEqual(
    derivePair(raw, structuredClone(raw), diagram).first.answers.slice(0, 2),
    ['-12', '-3/2'],
  );
  for (const bad of [
    { ...raw, tasks: ['coefficient'] },
    { ...raw, stem: raw.stem.replace('（2）', '（1）') },
    { ...raw, tasks: ['value', 'value'] },
  ]) {
    assert.throws(() => derivePair(bad, bad, diagram));
  }
  assert.throws(() => derivePair(raw, raw));
});
test('方程由系数与两次求值交叉验证，拒绝非线性及退化式', () => {
  const solve = (equation) => {
    const raw = {
      kind: 'linear',
      stem: '求解并检验 ' + equation,
      tasks: ['solve'],
      figures: 0,
      facts: { equation },
    };
    return derivePair(raw, raw).first.answers[0];
  };
  assert.equal(solve('2(3x−1)=x+9'), '11/5');
  assert.throws(() => solve('x*x=3'));
  assert.throws(() => solve('2x=2x'));
});
