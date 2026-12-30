import { boundary } from './handout-prompts.js';
import { evidence, wiring } from './handout-vision.js';
const context =
  boundary +
  `
你负责把电学实验照片转换成可复算的数据。图一是原图，其余是同一张图片的局部放大图（末尾设问、表盘、接线图），并非新题。逐项以清楚的局部为准。meters 是从原始像素测量的表盘，按从左到右排列；tick 为从零起的小格数，total 为总小格数，port=open 表示未画导线，middle 或 right 为接入的正接线柱。特别核实定值电阻，单位 Ω 的上部是一个圈，切勿将它当成尾数0。量程看印刷数字，不得把手写推测当成条件。实物图中要区分 V 与 A，按实际导线跟踪电源正极至负极。器材图自动定位的候选结构为：电压表单独放置，电源正经开关、电流表、灯泡接到滑动变阻器上方金属杆，负极尚未接通。请对照原图确认印刷题意，接线位置由几何检测和后续图像审校复核。如不属于先测单灯、后串联变阻器、相同初始电流、两表均变化、调到额定状态、最后判断串联灯串的题型，或实物图不符，返回 {"notMeterLayout":true}。
只输出以下字段，不附说明。除fixed外所有数值用数字，不带单位。q为题号，faces为读数图号，circuit为实物图号，first和next为两名实验者，rated为灯泡额定电压，brightness为首次灯泡亮度 dim 或 bright，ranges为首只电压表两个可能量程，ampScales为电流表两个量程，voltScales为后一次电压表两个量程，三者均为数组，分别照抄中间柱与右柱下面或上面的两个数字，顺序为[中间柱,右柱]，不要自行选择量程，start为滑片起点字母，toward为滑片移动终点字母，left和right为下部左右端标号，upper为已接上端标号，delta为一只表偏转格数，count为灯数，fixed为放大图中紧跟“阻值为”的原文数字和单位Ω（字符串，必须保留Ω），supply为最终灯带供电电压，asks按照片设问顺序排列，电源电压用source、补线用connect、正常发光电阻用resistance、灯带判断用string。不要假设题号、设问顺序或数据。\n`;
const fields =
  '{"q":0,"faces":0,"circuit":0,"first":"","next":"","rated":0,"brightness":"","ranges":[],"ampScales":[],"voltScales":[],"start":"","toward":"","left":"","right":"","upper":"","delta":0,"count":0,"fixed":"","supply":0,"asks":[]}';
export const readLab = context + '只转写事实，不要解题。' + fields;
export const blindLab =
  context +
  '独立重读照片，先看放大末问，逐字读定值电阻的数字和单位，核查表盘下方总图号（整数，不是 a、b、c）。只转写事实，禁止推测答案。' +
  fields;

// Independent inverse method: enumerate all meter positions and component
// assignments consistent with Kirchhoff's voltage law and motion. No draft input.
export function reverse(f, meters) {
  const [v, a, b] = meters;
  const possibilities = [];
  for (const range of f.ranges) {
    const lamp = tidy((range / v.total) * v.tick);
    if (f.brightness === 'dim' ? lamp >= f.rated : lamp <= f.rated) continue;
    const input = tidy(a.tick * (f.amp / a.total)),
      reading = tidy(b.tick * (f.volt / b.total));
    if (near(lamp, reading)) continue;
    for (const lower of [f.left, f.right]) {
      const increasing = lower === f.toward;
      if (increasing !== lamp < f.rated) continue;
      for (let k = 1; k <= a.total; k++) {
        const current = tidy((k * f.amp) / a.total);
        if (current > input !== increasing || near(current, input)) continue;
        const remaining = tidy(lamp + reading - f.rated);
        if (remaining < 0 || remaining > f.volt || near(remaining, reading))
          continue;
        const voltsMoved = near(
          Math.abs(remaining - reading) * b.total,
          f.delta * f.volt,
        );
        if (!(Math.abs(k - a.tick) === f.delta || voltsMoved)) continue;
        const resistance = tidy(f.rated / current);
        const requiredVoltage = tidy(
          current * (resistance * f.count + f.fixed),
        );
        const available = tidy(f.supply / current - resistance * f.count);
        const practice =
          available > 0
            ? available
            : tidy(current * (resistance * f.count + 2 * f.fixed));
        possibilities.push({
          firstVoltage: lamp,
          initialCurrent: input,
          measuredVoltage: reading,
          measured: 'slider',
          lower,
          positive: f.upper,
          negative: lower,
          ratedCurrent: current,
          resistance,
          requiredVoltage,
          normal: near(requiredVoltage, f.supply),
          practice,
        });
      }
    }
  }
  requireFact(
    possibilities.length === 1,
    '独立枚举未得到唯一解，请核实电表格数与量程',
  );
  return { facts: f, check: possibilities[0] };
}
export function facts(r, meters) {
  if (r.notMeterLayout === true) return r;
  const match =
    typeof r.fixed === 'string' &&
    r.fixed.trim().match(/^(\d+(?:\.\d+)?)\s*(?:Ω|欧姆|欧)$/);
  requireFact(match, '电阻数值或单位不清，请补拍末问');
  const normalize = (n) =>
    typeof n === 'string' && /^\d+(?:\.\d+)?$/.test(n.trim()) ? Number(n) : n;
  const out = { ...r, fixed: Number(match[1]) };
  for (const key of ['q', 'faces', 'circuit']) {
    const digits = String(r[key])
      .normalize('NFKC')
      .match(/^\s*(?:第|图)?\s*(\d+)\s*题?\s*$/);
    requireFact(digits, '题号或图号不明确');
    out[key] = Number(digits[1]);
  }
  for (const key of ['delta', 'supply', 'count', 'rated'])
    out[key] = normalize(r[key]);
  for (const key of ['ranges', 'ampScales', 'voltScales']) {
    requireFact(Array.isArray(r[key]) && r[key].length === 2, '表盘双量程缺失');
    const values = r[key].map(normalize);
    requireFact(
      values.every((n) => Number.isFinite(n) && n > 0) && values[0] < values[1],
      '表盘刻度与接线顺序不符',
    );
    out[key] = values;
  }
  function active(pair, m) {
    requireFact(['middle', 'right'].includes(m.port), '未识别正接线柱');
    return pair[m.port === 'middle' ? 0 : 1];
  }
  out.amp = active(out.ampScales, meters[1]);
  out.volt = active(out.voltScales, meters[2]);
  return out;
}
const near = (x, y) => typeof x === 'number' && Math.abs(x - y) < 1e-7;
const tidy = (x) => Number(x.toFixed(8));
function requireFact(ok, msg = '原题条件、量程或电路关系存在歧义，请补拍局部') {
  if (!ok) throw Error(msg);
}
export function solve(f, meters) {
  const {
    rated,
    brightness,
    ranges,
    amp,
    volt,
    toward,
    left,
    right,
    upper,
    delta,
    count,
    fixed,
    supply,
    asks,
  } = f;
  requireFact(
    [f.q, f.faces, f.circuit, count, delta].every(Number.isInteger) &&
      Array.isArray(ranges) &&
      ranges.length === 2 &&
      [f.first, f.next].every((s) => /^[\u4e00-\u9fff]{1,4}$/.test(s)) &&
      [f.start, left, right, upper].every((s) => /^[A-Z]$/.test(s)) &&
      new Set([f.start, left, right, upper]).size === 4 &&
      [left, right].includes(toward) &&
      ['dim', 'bright'].includes(brightness),
  );
  requireFact(
    [...ranges, amp, volt, rated, count, fixed, supply, delta].every(
      (n) => Number.isFinite(n) && n > 0 && n < 100000,
    ) &&
      meters.length === 3 &&
      meters[0].port === 'open' &&
      meters.slice(1).every((m) => ['middle', 'right'].includes(m.port)),
  );
  requireFact(
    Array.isArray(asks) &&
      asks.length === 4 &&
      ['source', 'connect', 'resistance', 'string'].every((k) =>
        asks.includes(k),
      ),
  );
  const [v, a, b] = meters;
  requireFact(
    ranges[0] < ranges[1] && near(volt, ranges[b.port === 'middle' ? 0 : 1]),
    '电压表量程与接线位置不符',
  );
  const possible = ranges.map((s) => tidy((s * v.tick) / v.total));
  const choices = possible.filter((u) =>
    brightness === 'dim' ? u < rated : u > rated,
  );
  requireFact(choices.length === 1 && choices[0] > 0);
  const firstVoltage = choices[0],
    initialCurrent = tidy((amp * a.tick) / a.total),
    measuredVoltage = tidy((volt * b.tick) / b.total);
  // Stable source is excluded by the moving voltmeter. A matching lamp voltage is ambiguous.
  requireFact(
    initialCurrent > 0 &&
      measuredVoltage > 0 &&
      !near(firstVoltage, measuredVoltage),
  );
  const total = tidy(firstVoltage + measuredVoltage),
    drop = tidy(total - rated),
    dv = tidy(volt / b.total),
    di = tidy(amp / a.total);
  const shift = tidy(Math.abs(drop - measuredVoltage) / dv);
  requireFact(
    drop >= 0 && drop <= volt && !near(shift, delta),
    '仅凭偏转格数无法唯一判断额定电流',
  );
  const sign = Math.sign(rated - firstVoltage);
  const lower = sign > 0 ? toward : [left, right].find((k) => k !== toward);
  const ratedCurrent = tidy(initialCurrent + sign * delta * di);
  requireFact(ratedCurrent > 0 && ratedCurrent <= amp);
  const resistance = tidy(rated / ratedCurrent),
    lamps = tidy(count * rated),
    requiredVoltage = tidy(lamps + fixed * ratedCurrent);
  requireFact(
    near(resistance * ratedCurrent, rated) && near(drop + rated, total),
  );
  const normal = near(requiredVoltage, supply);
  // Inverse problem, with the fixed resistor as the unknown if the supply permits it.
  const inverse = supply > lamps;
  const practice = inverse
    ? tidy((supply - lamps) / ratedCurrent)
    : tidy(requiredVoltage + fixed * ratedCurrent);
  const exercise = inverse
    ? '保持 ' +
      supply +
      ' V 电源和 ' +
      count +
      ' 只灯串联，定值电阻改为多少 Ω 才能让灯都正常发光？'
    : '灯串不变，将串联定值电阻换成 ' +
      2 * fixed +
      ' Ω，正常发光需要多少伏电源？';
  return {
    check: {
      firstVoltage,
      initialCurrent,
      measuredVoltage,
      measured: 'slider',
      lower,
      positive: upper,
      negative: lower,
      ratedCurrent,
      resistance,
      requiredVoltage,
      normal,
      practice,
    },
    total,
    drop,
    shift,
    dv,
    di,
    possible,
    lamps,
    exercise,
    inverse,
  };
}
export function assemble(scene, f, c, s) {
  const same = (a, b) =>
    Array.isArray(a)
      ? Array.isArray(b) &&
        a.length === b.length &&
        a.every((v, i) => same(v, b[i]))
      : typeof a === 'number'
        ? near(b, a)
        : a === b;
  for (const k of Object.keys(JSON.parse(fields)))
    requireFact(
      same(f[k], s.facts?.[k]),
      '两次读题的实验条件不一致，请核对题干与图示',
    );
  for (const [k, v] of Object.entries(c.check))
    requireFact(same(v, s.check?.[k]), '独立验算与电路推导不一致，已停止导出');
  const {
    q,
    faces,
    circuit,
    first,
    next,
    rated,
    brightness,
    amp,
    volt,
    start,
    toward,
    left,
    upper,
    delta,
    count,
    fixed,
    supply,
    asks,
  } = f;
  const { total, drop, shift, dv, di, possible, lamps, exercise, inverse } = c;
  const {
    firstVoltage: u,
    initialCurrent: i,
    measuredVoltage: v,
    lower,
    ratedCurrent: j,
    resistance: r,
    requiredVoltage: need,
    normal,
    practice,
  } = c.check;
  const meters = evidence(scene),
    [m, a, b] = meters;
  const dim = brightness === 'dim',
    bright = dim ? '较暗' : '过亮',
    direction = dim ? '增大' : '减小';
  const role = (label) => (label === left ? 'RL' : 'RR');
  const leads = (terminal, letter, port) => [
    [
      'P0',
      role(terminal),
      '电源负极接变阻器 ' + terminal + ' 端，闭合主回路。',
    ],
    ['V0', role(terminal), '电压表负接线柱接低电势的 ' + terminal + ' 端。'],
    [
      port === 'middle' ? 'V1' : 'V2',
      'LL',
      '电压表 ' + volt + ' V 柱接灯泡左端，与 ' + letter + ' 端等电位。',
    ],
  ];
  const { overlay, items } = wiring(scene, leads(lower, upper, b.port));
  // Compute absolute terminal pairs separately, without using the path builder.
  const terminal = scene.pins[s.check.lower === s.facts.left ? 'RL' : 'RR'];
  const positive =
    scene.pins[evidence(scene, true)[2].port === 'middle' ? 'V1' : 'V2'];
  const ends = [
    [scene.pins.P0, terminal],
    [scene.pins.V0, terminal],
    [positive, scene.pins.LL],
  ].map((ends) => ({ photo: 1, ends }));
  const titles = {
    source: '求' + first + '的电源电压',
    connect: '补全图 ' + circuit + ' 的实物连线',
    resistance: '求灯泡正常发光时的电阻',
    string: '判断灯串能否正常发光',
  };
  const stem =
    first +
    '和' +
    next +
    '准备用 ' +
    count +
    ' 只相同规格的小灯泡制作灯带，先测小灯泡正常发光时的电阻。' +
    first +
    '将标有“' +
    rated +
    ' V”的灯泡与电流表、开关、电源串联，电压表并在灯泡两端。闭合后灯泡' +
    bright +
    '，示数见图 ' +
    faces +
    ' (a)(b)。' +
    next +
    '更换电源，选用滑动变阻器重新连接电路。把滑片移到图 ' +
    circuit +
    ' 中的 ' +
    start +
    ' 点，闭合开关，电流表示数与图 ' +
    faces +
    ' (b) 相同，电压表示数如图 ' +
    faces +
    ' (c)。继续向 ' +
    toward +
    ' 移动时两表示数均改变，灯正常发光时其中一只表偏转了 ' +
    delta +
    ' 小格。另将 ' +
    count +
    ' 只上述小灯泡和 ' +
    fixed +
    ' Ω 定值电阻串联接到 ' +
    supply +
    ' V 电源。' +
    asks.map((k, i) => '（' + (i + 1) + '）' + titles[k] + '。').join('');
  const blocks = [
    { type: 'problem', text: stem },
    {
      type: 'given',
      items: [
        '额定电压 ' + rated + ' V',
        '滑片在 ' + start + ' 时电流与初次相同',
        '两表示数均变化',
      ],
    },
    {
      type: 'thinking',
      text: '先看接线柱选量程，再数小格。电源换了，什么条件能把两次实验联系起来？',
    },
    {
      type: 'figure',
      photo: 1,
      crop: scene.crops[0],
      alt: '原题电表示数及量程',
      caption:
        '图 ' +
        faces +
        '　(a) 未标接线，结合亮度选量程。 (b) ' +
        amp +
        ' A 量程。 (c) ' +
        volt +
        ' V 量程。',
    },
  ];
  const paragraph = (text) => ({ type: 'paragraph', text }),
    conclusion = (text) => ({ type: 'conclusion', text });
  const explanations = {
    source: [
      paragraph(
        '(a) 指针在第 ' +
          m.tick +
          ' 格，共 ' +
          m.total +
          ' 格。两个量程分别读作 ' +
          possible.join(' V、') +
          ' V。灯泡' +
          bright +
          '，灯压应' +
          (dim ? '低于' : '高于') +
          ' ' +
          rated +
          ' V，取 ' +
          u +
          ' V。',
      ),
      conclusion('忽略导线和电流表分压，电源电压等于灯压，为 ' + u + ' V。'),
    ],
    connect: [
      paragraph(
        '(b) 量程 ' +
          amp +
          ' A，共 ' +
          a.total +
          ' 格，每格 ' +
          di +
          ' A。指针从零起第 ' +
          a.tick +
          ' 格，读数为 ' +
          a.tick +
          ' × ' +
          di +
          ' = ' +
          i +
          ' A。(c) 每格 ' +
          dv +
          ' V，读数为 ' +
          b.tick +
          ' × ' +
          dv +
          ' = ' +
          v +
          ' V。',
      ),
      paragraph(
        '同一灯泡电流相同，灯压仍为 ' +
          u +
          ' V，与 ' +
          v +
          ' V 不符。电压表读数随滑片改变，也不可能测恒定的电源电压，因此测的是变阻器两端电压。',
      ),
    ],
    resistance: [
      paragraph(
        '串联电路总电压为 ' +
          u +
          ' + ' +
          v +
          ' = ' +
          total +
          ' V。灯正常时变阻器分压为 ' +
          total +
          ' − ' +
          rated +
          ' = ' +
          drop +
          ' V。电压表偏转 ' +
          tidy(Math.abs(v - drop)) +
          ' ÷ ' +
          dv +
          ' = ' +
          shift +
          ' 格，所以偏转 ' +
          delta +
          ' 格的是电流表。',
      ),
      {
        type: 'formula',
        rows: [
          {
            tag: '额定电流',
            latex:
              'I = ' +
              i +
              (dim ? ' + ' : ' − ') +
              delta +
              ' × ' +
              di +
              ' = ' +
              j +
              ' A',
          },
          {
            tag: '额定电阻',
            latex: 'R = \\frac{' + rated + ' V}{' + j + ' A} = ' + r + ' Ω',
          },
        ],
      },
      conclusion(
        '反代检验：' +
          j +
          ' A × ' +
          r +
          ' Ω = ' +
          rated +
          ' V，恰好达到额定电压。',
      ),
    ],
    string: [
      paragraph(
        '假设每盏灯都正常发光，串联电流必须为 ' +
          j +
          ' A。灯串分压 ' +
          count +
          ' × ' +
          rated +
          ' = ' +
          lamps +
          ' V，电阻分压 ' +
          j +
          ' × ' +
          fixed +
          ' = ' +
          tidy(j * fixed) +
          ' V。',
      ),
      {
        type: 'bar_compare',
        labels: ['灯串 ' + lamps + ' V', '电阻 ' + tidy(j * fixed) + ' V'],
        values: [lamps, tidy(j * fixed)],
        notes: ['需要 ' + need + ' V', '实际 ' + supply + ' V'],
      },
      conclusion(
        '所需总电压 ' +
          need +
          ' V ' +
          (normal ? '等于' : need > supply ? '大于' : '小于') +
          '实际电压 ' +
          supply +
          ' V，因此灯串' +
          (normal ? '能' : '不能') +
          '正常发光。',
      ),
    ],
  };
  const fmt = {
    source: u + ' V',
    connect: '见图',
    resistance: r + ' Ω',
    string: normal ? '能' : '不能',
  };
  asks.forEach((k, n) => {
    blocks.push({
      type: 'step',
      number: n + 1,
      title: titles[k],
      blocks: explanations[k],
    });
    if (k === 'connect')
      blocks.push({
        type: 'figure',
        photo: 1,
        crop: scene.crops[1],
        alt: '实物图补线',
        caption: '图 ' + circuit + '　编号为新增导线',
        overlay,
        guide: {
          title: '按编号连接',
          items,
          why:
            '向 ' +
            toward +
            ' 移动，电流要' +
            direction +
            '，接入电阻要' +
            (dim ? '减小' : '增大') +
            '，故选下端 ' +
            lower +
            '。',
          check: '接线前断开开关。检查电压表并联，电流从正接线柱流入。',
        },
      });
  });
  const unit = inverse ? ' Ω' : ' V';
  blocks.push(
    {
      type: 'pitfall',
      text: '偏转的格数要用变化量除以每格的值。不能把灯较暗时的电阻直接当成额定电阻。',
    },
    {
      type: 'summary',
      text: '先由相同电流锁定灯压，再用串联分压确定测量对象，最后把额定电流代回整个电路。',
    },
    { type: 'practice', text: exercise },
    {
      type: 'answer',
      text: inverse
        ? '电阻需分担 ' +
          tidy(supply - lamps) +
          ' V，故电阻为 ' +
          tidy(supply - lamps) +
          ' ÷ ' +
          j +
          ' = ' +
          practice +
          ' Ω。代回得 ' +
          lamps +
          ' + ' +
          j +
          ' × ' +
          practice +
          ' = ' +
          supply +
          ' V。'
        : '总电压为 ' +
          lamps +
          ' + ' +
          j +
          ' × ' +
          2 * fixed +
          ' = ' +
          practice +
          ' V。',
    },
  );
  const z = s.check;
  const eq = (lhs, rhs) => ({ lhs: String(lhs), rhs: String(rhs) });
  const checks = {
    source: [
      eq(
        z.firstVoltage + '*' + m.total,
        f.ranges.find((scale) => near((scale * m.tick) / m.total, u)) +
          '*' +
          m.tick,
      ),
      eq(
        f.ranges.find((scale) => near((scale * m.tick) / m.total, u)) +
          '*' +
          m.tick +
          '/' +
          m.total,
        z.firstVoltage,
      ),
    ],
    connect: [],
    resistance: [
      eq(z.ratedCurrent + '*' + z.resistance, rated),
      eq(rated + '/' + z.ratedCurrent, z.resistance),
      eq(
        '(' + z.ratedCurrent + '-' + z.initialCurrent + ')*' + a.total,
        tidy((dim ? 1 : -1) * delta * amp),
      ),
    ],
    string: [eq(z.requiredVoltage + '-' + fixed + '*' + z.ratedCurrent, lamps)],
  };
  const row = (answer, verification, checks) => ({
    answer,
    verification,
    checks,
  });
  const independent = {
    source: z.firstVoltage + ' V',
    connect: '见图',
    resistance: z.resistance + ' Ω',
    string: z.normal ? '能' : '不能',
  };
  const firstDoc = {
    document: {
      meta: {
        subject: '初中物理 · 电学实验',
        questionNumber: '第 ' + q + ' 题',
        title: '从电表读数推断接法与额定电阻',
        lead: '先用亮度判断读数，再用电流变化检查接线。',
      },
      blocks,
    },
    answers: [...asks.map((k) => fmt[k]), practice + unit],
  };
  const second = {
    answers: asks.map((k) =>
      row(
        independent[k],
        k === 'connect'
          ? z.positive + ' 接正极，' + z.negative + ' 接负极'
          : '独立复算并反代核对',
        checks[k],
      ),
    ),
    practice: row(z.practice + unit, '代回串联电路总电压', [
      eq(
        inverse
          ? '(' + supply + '-' + lamps + ')/' + z.ratedCurrent
          : lamps + '+' + z.ratedCurrent + '*' + 2 * fixed,
        z.practice,
      ),
    ]),
    links: ends,
    figureCount: scene.crops.length,
    lineCount: ends.length,
  };
  return { first: firstDoc, second, readings: [u, i, v] };
}
