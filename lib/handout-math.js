// Exact rational arithmetic for bounded univariate polynomials.
// A square root is allowed solely for perfect squares (including rational ones).
function root(n) {
  if (n < 0n) throw Error('平方根的被开方数不能为负');
  let lo = 0n,
    hi = n + 1n;
  while (hi - lo > 1n) {
    const mid = (lo + hi) / 2n;
    if (mid * mid <= n) lo = mid;
    else hi = mid;
  }
  if (lo * lo !== n) throw Error('平方根不是精确有理数');
  return lo;
}
// Coefficients in increasing degree, with one shared integer denominator.
// No evaluation of source code. A syntactic variable cannot prove a numeric result.
function poly(c, d = 1n) {
  if (!d) throw Error('除数为零');
  while (c.length > 1 && !c.at(-1)) c.pop();
  if (c.length > 5 || [...c, d].some((n) => n.toString(2).length > 2048))
    throw Error('算式超出精确复算范围');
  return { c, d };
}
function product(a, b) {
  const c = Array(a.c.length + b.c.length - 1).fill(0n);
  a.c.forEach((u, i) => b.c.forEach((v, j) => (c[i + j] += u * v)));
  return poly(c, a.d * b.d);
}
function add(a, b, sign = 1n) {
  return poly(
    Array.from(
      { length: Math.max(a.c.length, b.c.length) },
      (_, i) => (a.c[i] ?? 0n) * b.d + sign * (b.c[i] ?? 0n) * a.d,
    ),
    a.d * b.d,
  );
}
function expression(text) {
  if (typeof text !== 'string' || text.length > 128)
    throw Error('验算式长度异常');
  const tokens =
    text
      .replaceAll('−', '-')
      .replaceAll('×', '*')
      .replaceAll('÷', '/')
      .replaceAll('²', '^2')
      .match(/sqrt|\d+(?:\.\d+)?|\.\d+|\S/g) || [];
  let i = 0,
    variable = '',
    squares = 0;
  const letter = (t) => typeof t === 'string' && /^[A-Za-z]$/.test(t);
  function atom() {
    const t = tokens[i++];
    if (t === '(' || t === 'sqrt') {
      if (t === 'sqrt' && tokens[i++] !== '(') throw Error('平方根缺少括号');
      const p = sum();
      if (tokens[i++] !== ')') throw Error('无效算式');
      if (t === '(') return p;
      if (p.c.length !== 1) throw Error('不支持含变量的根式');
      return poly([root(p.c[0] * p.d)], p.d < 0n ? -p.d : p.d);
    }
    if (letter(t)) {
      if (variable && variable !== t) throw Error('不支持多变量验算式');
      variable = t;
      return poly([0n, 1n]);
    }
    if (!/^(?:\d+|\d*\.\d+)$/.test(t)) throw Error('无效算式');
    const [n, f = ''] = t.split('.');
    return poly([BigInt(n + f)], 10n ** BigInt(f.length));
  }
  function part() {
    if (tokens[i] === '-') {
      i++;
      return product(poly([-1n]), part());
    }
    const start = squares,
      p = atom();
    if (tokens[i] !== '^') return p;
    if (tokens[i + 1] !== '2' || start !== squares)
      throw Error('只支持非嵌套平方');
    squares++;
    i += 2;
    return product(p, p);
  }
  function term() {
    let p = part();
    while (i < tokens.length) {
      const op = tokens[i];
      if (op === '*' || op === '/') i++;
      else if (!(
        (letter(op) && /^[0-9.]/.test(tokens[i - 1])) ||
        (op === '(' && letter(tokens[i - 1]))
      ))
        break;
      const q = part();
      if (op === '/') {
        if (q.c.length !== 1) throw Error('不支持含变量的除数');
        p = poly(
          p.c.map((n) => n * q.d),
          p.d * q.c[0],
        );
      } else p = product(p, q);
    }
    return p;
  }
  function sum() {
    let p = term();
    while (['+', '-'].includes(tokens[i])) {
      const sign = tokens[i++] === '+' ? 1n : -1n;
      p = add(p, term(), sign);
    }
    return p;
  }
  const p = sum();
  if (i !== tokens.length) throw Error('无效算式');
  return { ...p, variable };
}
function value(text) {
  const p = expression(text);
  if (p.variable) throw Error('必须使用数值');
  return [p.c[0], p.d];
}
const same = ([a, b], [x, y]) => a * y === b * x;
export function checkArithmetic(checks) {
  for (const { equations, expected } of checks) {
    let covered = expected === null;
    for (const { lhs, rhs } of equations) {
      const a = expression(lhs),
        b = expression(rhs);
      if (
        (a.variable && b.variable && a.variable !== b.variable) ||
        add(a, b, -1n).c.some(Boolean)
      )
        throw Error('独立复算等式不成立');
      if (
        !covered &&
        !a.variable &&
        !b.variable &&
        lhs.replace(/[()\s]/g, '') !== rhs.replace(/[()\s]/g, '') &&
        same([a.c[0], a.d], value(expected))
      )
        covered = true;
    }
    if (!covered) throw Error('独立算式未复算最终数值');
  }
}

// The only permitted source of an omitted label is an unambiguous printed question.
export function answerTarget(stem, index = 0) {
  const parts = stem.split(/[（(]\s*\d{1,2}\s*[）)]/);
  const t = (parts.length > 1 ? parts[index + 1] || '' : stem).replace(
    /\s/g,
    '',
  );
  const request = t.slice(Math.max(0, t.indexOf('求')));
  if (/分别|和|与|及|、|或|以及/.test(request.replace(/(?:并|及)检验/g, '')))
    return '';
  const targets = [
    ...t.matchAll(
      /求(?:出)?([a-zA-Z]{1,4})(?:的)?(?:值|长(?:度)?)?(?=[，。！？；,.!?;]|$)/g,
    ),
  ];
  if (targets.length === 1 && t.split('求').length === 2) return targets[0][1];
  if (/解(?:下列|这个)?方程/.test(t) && /[=＝]/.test(t)) {
    const names = new Set(t.match(/[A-Za-z]/g) || []);
    if (names.size === 1) return [...names][0];
  }
  return '';
}
const esc = (s) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
const symbols = {
  times: '×',
  div: '÷',
  Omega: 'Ω',
  cdot: '·',
  pm: '±',
  le: '≤',
  ge: '≥',
  ne: '≠',
  pi: 'π',
  Delta: 'Δ',
  to: '→',
  approx: '≈',
};
const units = new Set(
  'V A mA kV W kW J kJ s h min m cm mm km g kg mol L mL Hz N Pa kPa C K'.split(
    ' ',
  ),
);
export function math(src) {
  let s = src.trim().replace(/^\$(.*)\$$/s, '$1'),
    i = 0;
  function bad() {
    throw Error('不支持的公式语法');
  }
  function group(level, roman = false) {
    if (s[i++] !== '{' || level > 24) bad();
    const t = seq(level, roman);
    if (!t.trim() || s[i++] !== '}') bad();
    return t;
  }
  function seq(level, roman) {
    let out = '';
    while (i < s.length && s[i] !== '}') {
      const c = s[i++];
      if (c === '\\') {
        const cmd = s.slice(i).match(/^[a-zA-Z]+|^[,; ]/)?.[0];
        if (!cmd) bad();
        i += cmd.length;
        if (cmd === 'frac') {
          const n = group(level + 1),
            d = group(level + 1);
          out +=
            '<span class="tc-frac"><span class="tc-num"><span>' +
            n +
            '</span></span><span class="tc-den"><span>' +
            d +
            '</span></span></span>';
        } else if (['em', 'mathbf', 'text', 'mathrm'].includes(cmd)) {
          const t = group(level + 1, cmd !== 'em');
          out +=
            cmd === 'em'
              ? '<span class="tc-em">' + t + '</span>'
              : cmd === 'mathbf'
                ? '<strong>' + t + '</strong>'
                : t;
        } else if (Object.hasOwn(symbols, cmd)) out += symbols[cmd];
        else if (',; '.includes(cmd)) out += ' ';
        else bad();
      } else if (c === '_' || c === '^') {
        if (!out || i === s.length) bad();
        const tag = c === '_' ? 'sub' : 'sup',
          arg =
            s[i] === '{'
              ? group(level + 1, true)
              : /[\p{L}\d]/u.test(s[i])
                ? s[i++]
                : bad();
        out += '<' + tag + '>' + arg + '</' + tag + '>';
      } else if (c === '{' || c === '$') bad();
      else if (/[A-Za-z]/.test(c)) {
        const word = s.slice(i - 1).match(/^[A-Za-z]+/)[0];
        out +=
          roman || (units.has(word) && /\d\s*$/.test(s.slice(0, i - 1)))
            ? word
            : '<var>' + word + '</var>';
        i += word.length - 1;
      } else out += esc({ '-': '−', '*': '×', '/': '÷' }[c] || c);
    }
    return out;
  }
  const result = seq(0, false);
  if (i !== s.length || !result.trim()) bad();
  return result;
}
export function rich(text) {
  const parts = text.split('$');
  if (parts.length % 2 !== 1) throw Error('行内公式缺少分隔符');
  return parts
    .map((t, i) => {
      if (i % 2) return '<span class="tc-math-inline">' + math(t) + '</span>';
      if (t.includes('\\')) throw Error('公式未编译');
      return esc(t)
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/==(.+?)==/g, '<span class="tc-em">$1</span>');
    })
    .join('');
}

// Compare common short verdicts before falling back to symbolic equivalence.
export function consistent(a, b, reason) {
  const clean = (s) =>
    s
      .normalize('NFKC')
      .replace(/[。!\s$]/g, '')
      .replaceAll('−', '-');
  function verdict(s) {
    const t = clean(s);
    if (/^(否|不在|不是|不成立|不正确|错误|不能|不满足|不可以|错)$/.test(t))
      return false;
    if (/^(是|在|成立|正确|能|满足|可以|对)$/.test(t)) return true;
    const flags = [
      ...t.matchAll(
        /(不?在)(?:这条|该|此)?(?:直线|图像|函数图像|曲线|抛物线)(?:上|上面)|(?:因此|所以|故|结论为|应为)(不?能|不?成立|不?满足)(?=[\u4e00-\u9fa5]|$)/g,
      ),
    ];
    if (flags.length)
      return !(flags.at(-1)[1] || flags.at(-1)[2]).startsWith('不');
  }
  const left = verdict(a),
    right = verdict(b),
    evidence = verdict(reason);
  if (left !== undefined && right !== undefined && left !== right) return false;
  if (right !== undefined && evidence !== undefined && right !== evidence)
    return false;
  const pair = (s) =>
    clean(s).match(/^(?:[A-Za-z])?\((-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)\)$/);
  const p = pair(a),
    q = pair(b);
  return !(p && q) || (+p[1] === +q[1] && +p[2] === +q[2]);
}

// Only normalize a complete scalar. Keep variable labels, case, units and signs.
function scalar(text) {
  const s = text
    .trim()
    .replace(/^\$([^$]+)\$$/, '$1')
    .replaceAll('−', '-')
    .replaceAll('÷', '/')
    .replace(/(^|[=＝+\-]\s*)\\(?:d?frac)\{(-?\d+)\}\{(\d+)\}/, '$1$2/$3')
    .replace(/(^|[=＝+\-]\s*)\(([+-]?\d+\s*\/\s*\d+)\)/, '$1$2');
  const match = s.match(
    /^(?:([a-zA-Z]{1,4})\s*[=＝]\s*)?([+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:\s*\/\s*\d+)?)\s*([a-zA-ZΩ℃%]+|焦耳|安培|伏特|欧姆|瓦特|牛顿|元|米|秒|度|°)?$/,
  );
  if (!match) return null;
  const [, label = '', raw, u = ''] = match;
  const units = new Map(
    Object.entries({
      焦耳: 'J',
      安培: 'A',
      伏特: 'V',
      欧姆: 'Ω',
      瓦特: 'W',
      牛顿: 'N',
      米: 'm',
      秒: 's',
    }),
  );
  return { label, number: raw.replace(/^\+/, ''), unit: units.get(u) ?? u };
}
export function compareScalar(a, b, target = '') {
  const x = scalar(a),
    y = scalar(b);
  if (!x && !y) return null;
  if (
    !x ||
    !y ||
    (x.label || target) !== (y.label || target) ||
    (target && (x.label || target) !== target)
  )
    return { error: '答案格式或所求量不同，请核对变量和结果写法' };
  if (x.unit !== y.unit)
    return { error: '单位不一致或缺失，请核对题目要求的单位' };
  try {
    if (!same(value(x.number), value(y.number)))
      return { error: '两次所得数值不同，请核对原图读数、列式与计算' };
  } catch {
    return { error: '数值或分母无效，请核对分式' };
  }
  return { expected: y.number };
}

// Validate explicit claims about moving a constant across an equality.
export function validTransposition(text) {
  for (const [, a, b] of text
    .replaceAll('−', '-')
    .matchAll(
      /(?<![\d.])([+-]?\d+(?:\.\d+)?)\s*移项后(?:应|要)?(?:变为|变成|为)\s*([+-]?\d+(?:\.\d+)?)(?![\d.a-zA-Z])/g,
    )) {
    if (
      !same(
        value(a.replace(/^\+/, '')),
        value('-(' + b.replace(/^\+/, '') + ')'),
      )
    )
      return false;
  }
  return true;
}

// Extra veto for differing polynomial answers, in addition to the domain/unit review.
export function polynomialConflict(left, right) {
  const parse = (s) => {
    const m = s
      .trim()
      .match(
        /^([A-Za-z])\s*[=＝]\s*([0-9a-zA-Z.+\-−×÷*\/^²()\s]+?)(?:[，,；;（]|$)/,
      );
    if (!m) return;
    try {
      return { label: m[1], ...expression(m[2]) };
    } catch {
      return;
    }
  };
  const a = parse(left),
    b = parse(right);
  if (!a || !b || (!a.variable && !b.variable)) return false;
  return (
    a.label !== b.label ||
    a.variable !== b.variable ||
    add(a, b, -1n).c.some(Boolean)
  );
}

// Accept a linear polynomial only after the exact parser has proved its degree.
export function linearTerms(text) {
  const { c, d, variable } = expression(text);
  if (
    c.length > 2 ||
    d !== 1n ||
    (variable && variable !== 'x') ||
    c.some((v) => v > 1000000n || v < -1000000n)
  )
    throw Error('方程不是支持的整系数一次式');
  return [Number(c[1] || 0n), Number(c[0])];
}
