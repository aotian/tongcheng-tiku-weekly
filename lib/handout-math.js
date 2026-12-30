// Exact rational arithmetic. Only numeric literals may be squared.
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
function value(text) {
  if (typeof text !== 'string' || text.length > 128)
    throw Error('验算式长度异常');
  const tokens = text.match(/sqrt|\d+(?:\.\d+)?|\.\d+|\S/g) || [];
  let i = 0;
  function part() {
    const t = tokens[i++];
    if (t === '-') {
      const [x, d] = part();
      return [-x, d];
    }
    if (t === 'sqrt') {
      if (tokens[i++] !== '(') throw Error('平方根缺少括号');
      const [x, d] = sum();
      if (tokens[i++] !== ')') throw Error('平方根缺少括号');
      const r = root(x * d);
      return [r, d < 0n ? -d : d];
    }
    if (t === '(') {
      const r = sum();
      if (tokens[i++] !== ')') throw Error('无效算式');
      return r;
    }
    if (!/^(?:\d+|\d*\.\d+)$/.test(t)) throw Error('无效算式');
    const [n, f = ''] = t.split('.');
    const x = BigInt(n + f),
      d = 10n ** BigInt(f.length);
    if (tokens[i] === '^') {
      if (tokens[i + 1] !== '2') throw Error('仅支持数字的平方');
      i += 2;
      return [x * x, d * d];
    }
    return [x, d];
  }
  function product() {
    let [a, b] = part();
    while (['*', '/'].includes(tokens[i])) {
      const op = tokens[i++];
      const [x, y] = part();
      if (op === '/' && x === 0n) throw Error('除数为零');
      a *= op === '*' ? x : y;
      b *= op === '*' ? y : x;
    }
    return [a, b];
  }
  function sum() {
    let [a, b] = product();
    while (['+', '-'].includes(tokens[i])) {
      const op = tokens[i++];
      const [x, y] = product();
      a = a * y + (op === '+' ? x : -x) * b;
      b *= y;
    }
    return [a, b];
  }
  const v = sum();
  if (i !== tokens.length) throw Error('无效算式');
  return v;
}
const same = ([a, b], [x, y]) => a * y === b * x;
export function checkArithmetic(checks) {
  for (const { equations, expected } of checks) {
    let covered = expected === null;
    for (const { lhs, rhs } of equations) {
      const v = value(lhs);
      if (!same(v, value(rhs))) throw Error('独立复算等式不成立');
      if (
        !covered &&
        lhs.replace(/[()\s]/g, '') !== rhs.replace(/[()\s]/g, '') &&
        same(v, value(expected))
      )
        covered = true;
    }
    if (!covered) throw Error('独立算式未复算最终数值');
  }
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
export function compareScalar(a, b) {
  const x = scalar(a),
    y = scalar(b);
  if (!x && !y) return null;
  if (!x || !y || x.label !== y.label)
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
