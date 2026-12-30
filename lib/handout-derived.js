// Only printed facts cross the vision boundary. No model-computed coefficients or answers.
import { boundary, shortDocument } from './handout-prompts.js';
import { linearTerms, checkArithmetic } from './handout-math.js';

const schema = [
  '只提取印刷原始条件，不解题。仅以下类型按结构返回。其他题只返回 {"kind":"other"}，不得套用相似题。条件、单位、问法、图示不完全匹配或有额外限制则选 other，无法看清仍返回 unclear。',
  '返回 {"kind":"类型","stem":"逐字转写完整印刷题干并保留每个小问和（1）等编号","tasks":["每个印刷小问一个任务代码，按原顺序"],"figures":原题配图张数,"facts":{对应类型全部字段，数值用整数}}。禁止提供答案、解法或多余字段。不要把求解与检验拆开。无图 figures 填 0。',
  'pricing：售价每提高一元销量减少固定数量，提价 x 为闭区间内整数，金额单位元。facts={cost:进价,price:原售价,sales:原销量,drop:每涨一元少卖的数量,lo:提价下界,hi:提价上界,threshold:利润至少达到的金额}。任务 profit 为列利润函数，best 为求最优实际售价和最大利润，qualify 为求利润不少于指定值的所有售价。三项各一问。',
  'wall：长度单位米，足够长直墙旁矩形三边用完篱笆，垂直于墙的边长 x 为正实数。facts={length:篱笆总长,area:指定面积}。任务 domain 为求面积函数和范围，peak 为求最优边长和最大面积，roots 为求指定面积时所有 x。三项各一问。',
  'inverse：反比例函数 y=k/x 给定点，求 k 及给定 x 的 y。facts={px:已知点横坐标,py:已知点纵坐标,at:求值时的横坐标}。必须按印刷分两问，tasks 为 ["coefficient","value"]，注意从图上读取已知点，不得拿待求值的 x 代替。单图或无图。',
  'linear：只解一道仅含整数、括号、加减和乘法的一元一次方程并检验，未知数 x。tasks 为 ["solve"]，facts={equation:"逐字写原方程，不展开不移项"}。无附加条件。',
  '未列入上述类型的题目只返回 {"kind":"other"}。',
].join('\n');
export const readSource = boundary + schema;
export const readAgain =
  boundary +
  '独立从原图重读，先数印刷小问和图示，再逐项核对数字、单位及所求，不能猜测。' +
  schema;
const specs = {
  pricing: ['cost price sales drop lo hi threshold', 'profit best qualify'],
  wall: ['length area', 'domain peak roots'],
  inverse: ['px py at', 'coefficient value'],
  linear: ['equation', 'solve'],
};
const requireFact = (
  ok,
  msg = '两次读图的条件或问序不同，请核对题面数字和小问编号',
) => {
  if (!ok) throw Error(msg);
};
const normalized = (s) =>
  s
    .normalize('NFKC')
    .replace(/\s/g, '')
    .replaceAll('−', '-')
    .replaceAll('×', '*');
function validate(raw) {
  const { kind, stem, tasks, figures, facts } = raw;
  requireFact(
    Object.hasOwn(specs, kind) &&
      typeof stem === 'string' &&
      stem.trim() &&
      Array.isArray(tasks) &&
      facts &&
      typeof facts === 'object' &&
      !Array.isArray(facts),
    '题型或原始条件不完整，请核对题面',
  );
  const [fields, allowed] = specs[kind].map((s) => s.split(' '));
  requireFact(
    tasks.length === allowed.length && allowed.every((t) => tasks.includes(t)),
    '小问清单不完整，请核对每问所求',
  );
  const printed = [...normalized(stem).matchAll(/\((\d+)\)/g)].map((m) =>
    Number(m[1]),
  );
  if (kind !== 'linear')
    requireFact(
      printed.length === tasks.length && printed.every((n, i) => n === i + 1),
      '印刷编号与小问清单不一致，请核对各问',
    );
  requireFact(
    figures === 0 || (kind === 'inverse' && figures === 1),
    '图示数量不符，请确认题图完整',
  );
  requireFact(
    Object.keys(facts).length === fields.length &&
      fields.every((k) => Object.hasOwn(facts, k)),
    '原始条件字段不完整，请确认题面',
  );
  for (const key of fields) {
    const n = facts[key];
    if (key === 'equation') {
      requireFact(
        typeof n === 'string' && normalized(stem).includes(normalized(n)),
        '方程与题干不符，请核对符号',
      );
    } else
      requireFact(
        Number.isSafeInteger(n) && Math.abs(n) <= 100000,
        '数据超出精确计算范围，请核对整数条件',
      );
  }
  const printedNumbers =
    normalized(stem)
      .replace(/\(\d+\)/g, ' ')
      .match(/-?\d+(?:\.\d+)?/g)
      ?.map(Number) || [];
  for (const field of fields) {
    if (['equation', 'px', 'py'].includes(field)) continue;
    requireFact(
      printedNumbers.includes(facts[field]),
      '计算所用数据未在转写题面找到，请确认原始数值',
    );
  }
  return fields;
}
const eq = (lhs, rhs) => ({ lhs: String(lhs), rhs: String(rhs) });
function ratio(a, b) {
  requireFact(
    Number.isSafeInteger(a) && Number.isSafeInteger(b) && b !== 0,
    '分式条件无效，请核对分母',
  );
  let x = Math.abs(a),
    y = Math.abs(b);
  while (y) [x, y] = [y, x % y];
  const num = (a * Math.sign(b)) / x,
    den = Math.abs(b) / x;
  return den === 1 ? String(num) : num + '/' + den;
}
function item(title, why, equation, conclusion, answer, checks) {
  return { title, why, equation, conclusion, answer, checks };
}
function pack(raw, plan, diagram, independent) {
  const { tasks, stem, figures } = raw;
  const {
    practice,
    solution,
    result,
    practiceChecks,
    items,
    integerModel,
    ...meta
  } = plan;
  if (independent) {
    const answers = tasks.map((task, i) => {
      const { answer, checks, why } = items[task];
      return { part: i + 1, answer, checks, verification: why };
    });
    return {
      answers,
      practice: {
        answer: result,
        checks: practiceChecks,
        verification: solution,
      },
      figureCount: figures,
      lineCount: 0,
      links: [],
      integerModel,
    };
  }
  return shortDocument(
    {
      ...meta,
      questionNumber: '例题',
      stem,
      integerModel,
      steps: tasks.map((t) => items[t]),
      practice,
      solution,
      result,
    },
    diagram,
  );
}

// First route evaluates unit margin times demand. Independent route recovers
// coefficients by finite differences and evaluates the polynomial in Horner form.
function pricing(
  { cost, price, sales, drop, lo, hi, threshold },
  tasks,
  reverse,
) {
  requireFact(
    cost >= 0 &&
      price >= cost &&
      price > 0 &&
      sales > 0 &&
      drop > 0 &&
      lo >= 0 &&
      lo < hi &&
      hi - lo <= 10000 &&
      sales >= hi * drop &&
      threshold >= 0,
    '请核对进价、销量与提价区间',
  );
  const margin = price - cost;
  const direct = (x) => (price + x - cost) * (sales - drop * x);
  const a = reverse ? (direct(2) - 2 * direct(1) + direct(0)) / 2 : -drop;
  const c = reverse ? direct(0) : margin * sales;
  const b = reverse ? direct(1) - c - a : sales - margin * drop;
  const calc = (x) => (reverse ? (a * x + b) * x + c : direct(x));
  const rows = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  const top = Math.max(...rows.map(calc)),
    wins = rows.filter((x) => calc(x) === top),
    eligible = rows.filter((x) => calc(x) >= threshold);
  requireFact(eligible.length <= 32, '符合条件的售价较多，请人工核对完整集合');
  const prices = (xs) => xs.map((x) => price + x + '元').join('、');
  const checks = (x) =>
    eq(
      '(' +
        price +
        '+' +
        x +
        '-' +
        cost +
        ')*(' +
        sales +
        '-' +
        drop +
        '*' +
        x +
        ')',
      calc(x),
    );
  const polynomial =
    a + 'x²' + (b >= 0 ? '+' : '') + b + 'x' + (c >= 0 ? '+' : '') + c;
  const factored = '(x+' + margin + ')(' + sales + '−' + drop + 'x)';
  const model = 'W=' + polynomial;
  const domain = lo + '≤x≤' + hi + '，x 为整数';
  const peakAnswer = prices(wins) + '，最大利润为' + top + '元';
  const qualified = eligible.length ? prices(eligible) : '无符合条件的售价';
  const vertex = ratio(-b, 2 * a);
  const candidates = [
    ...new Set([
      Math.max(lo, Math.min(hi, Math.floor(-b / (2 * a)))),
      Math.max(lo, Math.min(hi, Math.ceil(-b / (2 * a)))),
    ]),
  ];
  const edge = eligible.length
    ? [
        ...new Set([
          eligible[0] - 1,
          eligible[0],
          eligible.at(-1),
          eligible.at(-1) + 1,
        ]),
      ].filter((x) => x >= lo && x <= hi)
    : wins;
  const show = (xs) => xs.map((x) => 'W(' + x + ')=' + calc(x)).join('，');
  const trial = Math.floor((lo + hi) / 2);
  return {
    subject: '初中数学 · 二次函数',
    title: '提价、销量与利润',
    lead: '先把售价和销量写成提价的函数，再在允许的整数中比较利润。',
    given: [
      '原价 ' + price + ' 元，进价 ' + cost + ' 元',
      '原销量 ' + sales + '，每提价一元少卖 ' + drop,
      domain,
    ],
    thinking: '利润等于每件利润乘销量。提价和实际售价相差一个原价。',
    items: {
      profit: item(
        '建立利润函数',
        '提价 x 元后，每件利润是原价加提价再减进价，销量按固定数量递减。',
        'W=' + factored + '=' + polynomial,
        '取值范围为 ' +
          domain +
          '。代入下界核对，W(' +
          lo +
          ')=' +
          calc(lo) +
          '。',
        model + '（' + domain + '）',
        [
          eq(
            '(x+' + margin + ')*(' + sales + '-' + drop + '*x)',
            a + '*x^2+' + b + '*x+' + c,
          ),
          checks(lo),
        ],
      ),
      best: item(
        '比较可取整数的利润',
        '抛物线开口向下，越靠近对称轴利润越高。比较区间内最靠近对称轴的整数。',
        'x₀=' + vertex + '，' + show(candidates),
        '最优提价为 ' +
          wins.join('、') +
          ' 元，加回原价，售价为' +
          peakAnswer +
          '。',
        peakAnswer,
        wins.flatMap((x) => [checks(x), eq(price + '+' + x, price + x)]),
      ),
      qualify: item(
        '找出全部达标售价',
        '逐个代入区间内的整数，保留利润达到门槛的值。开口向下，达标整数连续，可核对边界。',
        'W≥' + threshold + '，' + show(edge),
        (eligible.length
          ? '达标提价为 ' + eligible.join('、') + ' 元，对应售价为'
          : '最高利润仍低于门槛，') +
          qualified +
          '。',
        qualified,
        edge.map(checks),
      ),
    },
    integerModel: {
      a,
      b,
      c,
      lo,
      hi,
      scale: 1,
      shift: price,
      part: tasks.indexOf('best') + 1,
      goal: 'max',
    },
    pitfall: '提价与售价不同。',
    summary: '用乘积建模，比较整数最值，再将满足条件的自变量换回实际售价。',
    practice:
      '沿用原题的进价、销量变化规律和提价范围，若售价为 ' +
      (price + trial) +
      ' 元，求对应的总利润。',
    result: calc(trial) + ' 元',
    solution:
      '提价 ' +
      trial +
      ' 元，每件利润 ' +
      (margin + trial) +
      ' 元，销量 ' +
      (sales - drop * trial) +
      '，相乘得 ' +
      calc(trial) +
      ' 元，与 W(' +
      trial +
      ') 一致。',
    practiceChecks: [checks(trial)],
  };
}

// Complete the square directly, then independently solve by discriminant and
// substitute both roots in the original perimeter. All quotients have denominator 2,4 or 8.
function wall({ length: L, area: A }, tasks, reverse) {
  requireFact(L > 0 && A > 0, '请核对篱笆长度和指定面积');
  const delta = L * L - 8 * A;
  const d = Math.sqrt(delta);
  requireFact(
    Number.isSafeInteger(d) && d * d === delta,
    '指定面积没有可精确处理的有理数解，请核对面积和边长条件',
  );
  const axis = reverse ? -L / -4 : L / 4;
  const max = reverse ? axis * (L - 2 * axis) : (L * L) / 8;
  const gap = Math.sqrt((max - A) / 2);
  const roots = [
    ...new Set(reverse ? [(L - d) / 4, (L + d) / 4] : [axis - gap, axis + gap]),
  ];
  requireFact(
    roots.every((x) => x > 0 && x < L / 2 && x * (L - 2 * x) === A),
    '面积代回或边长范围不成立，请核对题面',
  );
  const domain = '0<x<' + L / 2,
    poly = '−2x²+' + L + 'x';
  const rootsAnswer = roots.map((x) => x + ' m').join(' 或 ');
  const peak = 'x=' + axis + ' m，最大面积为 ' + max + ' m²';
  const trial = L / 8,
    y = reverse ? L * trial - 2 * trial * trial : trial * (L - 2 * trial);
  return {
    subject: '初中数学 · 二次函数',
    title: '靠墙矩形的面积与边长',
    lead: '由三条边的总长度消去一条边，再用配方看出最大面积。',
    given: [
      '篱笆总长 ' + L + ' m',
      '两条垂直于墙的边各长 x m',
      '平行于墙的边长为 (' + L + '−2x) m',
    ],
    thinking: '先保证两种边长都为正，再看平方项的变化如何影响面积。',
    items: {
      domain: item(
        '表示面积并确定范围',
        '用总长减去两条垂直边的长度，得到第三边。两种边长相乘就是矩形面积。',
        'S=x(' + L + '−2x)=' + poly,
        '由 x>0 且 ' +
          L +
          '−2x>0，得 ' +
          domain +
          '。端点都会使一条边长为零，不能取。',
        'S=' + poly + '，' + domain,
        [eq('x*(' + L + '-2*x)', '-2*x^2+' + L + '*x')],
      ),
      peak: item(
        '求最大面积',
        '把面积式配成顶点式。平方项非负，前面的系数为负，所以平方项为零时面积最大。',
        'S=−2(x−' + axis + ')²+' + max,
        '顶点在允许范围内。此时第三边长 ' +
          L / 2 +
          ' m，代回得 ' +
          axis +
          '×' +
          L / 2 +
          '=' +
          max +
          '。',
        peak,
        [
          eq(L + '/4', axis),
          eq(axis + '*(' + L + '-2*' + axis + ')', max),
          eq('-2*(x-' + axis + ')^2+' + max, 'x*(' + L + '-2*x)'),
        ],
      ),
      roots: item(
        '反求所有可行边长',
        '令面积等于指定值，利用顶点式求出与对称轴的距离，检查所有可能的边长。',
        '(x−' + axis + ')²=(' + max + '−' + A + ')÷2=' + gap * gap,
        '与对称轴的距离为 ' +
          gap +
          '，故 x 为 ' +
          rootsAnswer +
          '。代回检验：' +
          roots.map((x) => x + '×' + (L - 2 * x) + '=' + A).join('，') +
          '，两种边长均为正。',
        rootsAnswer,
        [
          eq('sqrt(' + L + '^2-8*' + A + ')', d),
          ...roots.map((x) => eq(x + '*(' + L + '-2*' + x + ')', A)),
        ],
      ),
    },
    pitfall: '两种边长都必须大于零。',
    summary:
      '先用周长关系确定定义域，再配方求最值。反求边长时要逐一检查候选解。',
    practice:
      '沿用原题的三边围法和总长。若垂直于墙的一边为 ' +
      trial +
      ' m，求矩形面积。',
    solution:
      '另一种边长为 ' +
      L +
      '−2×' +
      trial +
      '=' +
      (L - 2 * trial) +
      ' m。代入面积式得 ' +
      trial +
      '×' +
      (L - 2 * trial) +
      '=' +
      y +
      ' m²，三边总长仍为 ' +
      L +
      ' m。',
    result: y + ' m²',
    practiceChecks: [
      eq(trial + '*(' + L + '-2*' + trial + ')', y),
      eq('2*' + trial + '+' + (L - 2 * trial), L),
    ],
  };
}
function inverse({ px, py, at }, tasks, reverse) {
  requireFact(px && py && at, '反比例函数的已知坐标和横坐标都不能为零');
  const k = reverse ? py * px : px * py;
  const scale = ratio(px, at).split('/').map(Number);
  const y = reverse ? ratio(py * scale[0], scale[1] ?? 1) : ratio(k, at);
  const multiplier = at === px * 2 ? 3 : 2;
  const trial = px * multiplier,
    answer = reverse ? ratio(py, multiplier) : ratio(k, trial);
  return {
    subject: '初中数学 · 反比例函数',
    title: '由已知点确定反比例函数',
    lead: '利用横、纵坐标的乘积不变，先确定比例系数，再求函数值。',
    given: [
      '反比例函数 y=k/x',
      '已知点 (' + px + '，' + py + ')',
      '待求值处 x=' + at,
    ],
    thinking: '只要点在图像上，横、纵坐标的乘积就等于同一个 k。',
    items: {
      coefficient: item(
        '确定比例系数',
        '把等式两边同乘非零的 x，得 k=xy。代入已知点的两个坐标。',
        'k=(' + px + ')×(' + py + ')=' + k,
        '把 k=' +
          k +
          ' 代回，' +
          k +
          '÷(' +
          px +
          ')=' +
          py +
          '，与已知纵坐标相符。',
        String(k),
        [eq(py + '*' + px, k), eq(k + '/(' + px + ')', py)],
      ),
      value: item(
        '求指定横坐标对应的函数值',
        '用已经确定的比例系数除以给定的非零横坐标，再用乘积不变来检验。',
        'y=' + k + '÷(' + at + ')=' + y,
        '当 x=' +
          at +
          ' 时，y=' +
          y +
          '。代回得 (' +
          at +
          ')×(' +
          y +
          ')=' +
          k +
          '，符合原函数。',
        y,
        [
          eq('(' + py + ')*(' + px + ')/(' + at + ')', y),
          eq('(' + at + ')*(' + y + ')', k),
        ],
      ),
    },
    pitfall:
      '求比例系数时要用同一个点的横、纵坐标相乘。求函数值时，分母应换成题目指定的非零横坐标。',
    summary: '已知一点先求 k，再求另一点的坐标，最后核对乘积。',
    practice:
      '反比例函数 y=k/x 的图像经过 (' +
      px +
      '，' +
      py +
      ')。求 x=' +
      trial +
      ' 时的函数值。',
    solution:
      '横坐标变为原来的 ' +
      multiplier +
      ' 倍，纵坐标变为原来的 1/' +
      multiplier +
      '，即 ' +
      answer +
      '。检验：(' +
      trial +
      ')×(' +
      answer +
      ')=' +
      k +
      '。',
    result: answer,
    practiceChecks: [
      eq('(' + px + ')*(' + py + ')/(' + trial + ')', answer),
      eq('(' + trial + ')*(' + answer + ')', k),
    ],
  };
}

function linear({ equation }, tasks, reverse) {
  const text = normalized(equation);
  requireFact(
    /^[0-9x()+*\-=]+$/.test(text) &&
      text.split('=').length === 2 &&
      text.includes('x') &&
      !/\d{6}/.test(text),
    '请核对方程符号和未知数',
  );
  const [l, r] = text.replace(/(\d|\))(?=[x(])/g, '$1*').split('=');
  const at = (s, x) => s.replaceAll('x', '(' + x + ')');
  const terms = (s) => {
    const exact = linearTerms(s);
    if (!reverse) return exact;
    const zero = linearTerms(at(s, 0))[1],
      one = linearTerms(at(s, 1))[1];
    return [one - zero, zero];
  };
  const [a, b] = terms(l),
    [c, d] = terms(r);
  requireFact(a !== c, '一次项抵消，无法确定唯一解，请核对原式');
  const sol = reverse ? ratio(b - d, c - a) : ratio(d - b, a - c);
  const left = ratio(a * (d - b) + b * (a - c), a - c);
  const factor = a - c,
    constant = d - b;
  const show = (m, t) => m + 'x' + (t >= 0 ? '+' : '') + t;
  const extra = constant + factor;
  const trial = reverse ? ratio(extra, factor) : ratio(d - b + a - c, a - c);
  return {
    subject: '初中数学 · 一元一次方程',
    title: '解方程并检验',
    lead: '先整理两边的同类项，再用求出的解检验原等式。',
    given: ['方程 ' + text, '把解代回原式检验'],
    thinking: '等式两边做相同的运算，把未知数集中到一边。',
    items: {
      solve: item(
        '化简、求解与代回',
        '先用分配律去括号，合并每一侧的同类项。两边同时减去右侧的一次项和左侧的常数。',
        show(a, b) +
          '=' +
          show(c, d) +
          '，' +
          factor +
          'x=' +
          constant +
          '，x=' +
          sol,
        '两边同除以 ' +
          factor +
          '，得到 x=' +
          sol +
          '。代回原方程，左边=' +
          at(l, sol).replaceAll('*', '×') +
          '=' +
          left +
          '，右边=' +
          at(r, sol).replaceAll('*', '×') +
          '=' +
          left +
          '，等式成立。',
        sol,
        [
          eq('(' + b + '-(' + d + '))/(' + c + '-(' + a + '))', sol),
          eq(at(l, sol), at(r, sol)),
          eq(at(l, sol), left),
        ],
      ),
    },
    pitfall: '移项时要变号。',
    summary:
      '先保持等式平衡，再化系数为一。代回原方程能发现展开或移项时的错误。',
    practice: '解方程 ' + factor + '(x−1)=' + constant + '，并检验。',
    result: trial,
    solution:
      '展开得 ' +
      factor +
      'x=' +
      extra +
      '，所以 x=' +
      trial +
      '。代回左边得 ' +
      factor +
      '×(' +
      trial +
      '−1)=' +
      constant +
      '，等于右边。',
    practiceChecks: [
      eq('(' + constant + ')/(' + factor + ')+1', trial),
      eq(factor + '*((' + trial + ')-1)', constant),
    ],
  };
}
const solvers = { pricing, wall, inverse, linear };
export function derivePair(source, other, diagram) {
  const fields = validate(source);
  validate(other);
  requireFact(
    source.kind === other.kind &&
      source.figures === other.figures &&
      source.tasks.every((t, i) => other.tasks[i] === t),
  );
  requireFact(
    fields.every((k) =>
      k === 'equation'
        ? normalized(source.facts[k]) === normalized(other.facts[k])
        : source.facts[k] === other.facts[k],
    ),
    '两次读图的原始数值或方程不同，请核对题干与图中数据',
  );
  requireFact(
    Boolean(source.figures) === Boolean(diagram),
    '配图与独立识图不一致，请确认题图完整',
  );
  const solve = solvers[source.kind];
  const draft = solve(source.facts, source.tasks, false);
  const blind = solve(other.facts, other.tasks, true);
  const first = pack(source, draft, diagram, false),
    second = pack(other, blind, undefined, true);
  const answers = [...second.answers, second.practice];
  requireFact(
    answers.every((row, i) => row.answer === first.answers[i]),
    '两条计算路径的结果不一致，请核对题目条件',
  );
  // A generated derivation must itself satisfy the same exact arithmetic gate.
  checkArithmetic(
    answers.map((row) => ({ equations: row.checks, expected: null })),
  );
  return { first, second };
}
