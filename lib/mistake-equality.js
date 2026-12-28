const punctuation = /^[,;:!。?、"'“”‘’]+|[,;:!。?、"'“”‘’.]+$/gu;
function clean(x) {
  return String(x ?? '')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .normalize('NFKC')
    .replace(/[−﹣–—]/gu, '-')
    .replace(/[\s$]|\\(?:left|right|,|!)/g, '')
    .replace(punctuation, '')
    .replace(/\\approx(?![a-z])/g, '≈')
    .replace(/\\pi(?![a-zA-Z])|(?<![a-zA-Z])pi(?![a-zA-Z])/g, 'π')
    .replace(/\\frac\{(π|-?\d+π)\}\{(\d+)\}/g, '$1/$2')
    .replace(/\^\{([23])\}/g, '^$1')
    .replace(/\\(?:d|t)?frac\{(-?\d+|-?\d*\\sqrt\{\d+\})\}\{(\d+|\\sqrt\{\d+\})\}/g, '$1/$2')
    .replace(/\\sqrt\{(\d+)\}/g, '√$1')
    .replace(/\\(?:leq?|geq?)(?![a-z])/g, (m) => (m.startsWith('\\l') ? '≤' : '≥'));
}

const aliases = new Map();
for (const [short, long] of Object.entries({ mm: '毫米', cm: '厘米', dm: '分米', m: '米', km: '千米' })) {
  for (const [power, prefix] of [
    ['', ''],
    ['^2', '平方'],
    ['^3', '立方'],
  ]) {
    aliases.set(short + power, prefix + long);
    aliases.set(prefix + long, prefix + long);
  }
}
for (const unit of ['千克', '克', '小时', '分钟', '元', '度']) aliases.set(unit, unit);
aliases.set('kg', '千克');
aliases.set('g', '克');
const units = [...aliases.keys()]
  .sort((a, b) => b.length - a.length)
  .join('|')
  .replaceAll('^', '\\^');
const suffix = new RegExp('(' + units + ')$');
function impliedUnit(stem) {
  const found = new Set();
  for (const m of stem.matchAll(new RegExp('(?<![A-Za-z])(' + units + ')(?![A-Za-z])', 'gu'))) {
    if (m[0] === '度' && /[长宽高温速角程深]$/.test(m.input.slice(0, m.index))) continue;
    found.add(aliases.get(m[0]));
  }
  return found.size === 1 ? [...found][0] : null;
}

// Exact rational keys avoid rounding a near miss into an equality.
function rational(s) {
  if (!/^[+-]?\d+(?:\.\d+|\/\d+)?$/.test(s)) return;
  const [n, d] = s.includes('/')
    ? s.split('/').map(BigInt)
    : [BigInt(s.replace('.', '')), 10n ** BigInt(s.split('.')[1]?.length || 0)];
  if (!d) return;
  let a = n < 0n ? -n : n,
    b = d;
  while (b) [a, b] = [b, a % b];
  return String(n / a) + '/' + String(d / a);
}

// Compare sign and reduced squared magnitude. No floating point or factorization.
function exactKey(value) {
  const chunks = value.replace(/(?:×|\*|\\times)(?=√)/g, '').split('/');
  if (chunks.length > 2) return;
  function factor(s) {
    const m = s.match(/^([+-]?)(?:(\d+(?:\.\d+)?)(?:√(\d+))?|√(\d+))$/);
    if (!m) return;
    const [n, d] = rational(m[2] || '1')
      .split('/')
      .map(BigInt);
    return { negative: m[1] === '-', top: n * n * BigInt(m[3] ?? m[4] ?? 1), bottom: d * d };
  }
  const a = factor(chunks[0]),
    b = factor(chunks[1] ?? '1');
  if (!a || !b?.top) return;
  const reduced = rational(String(a.top * b.bottom) + '/' + String(a.bottom * b.top));
  return (a.top && a.negative !== b.negative ? '-' : '+') + reduced;
}
function splitAnswers(s) {
  const parts = [];
  let start = 0,
    depth = 0;
  for (let i = 0; i < s.length; i++) {
    if ('([{'.includes(s[i])) depth++;
    else if (')]}'.includes(s[i])) depth--;
    else if (
      !depth &&
      ('、,;'.includes(s[i]) ||
        ('和或与'.includes(s[i]) &&
          /[\dπ)米克元度a-z]/i.test(s[i - 1]) &&
          /[A-Za-z(√π+\-.\d]/.test(s[i + 1])))
    ) {
      parts.push(s.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(s.slice(start));
  return parts;
}
const manual = 'manual';
function parsePart(s, approx) {
  let label = '';
  const variable = s.match(/^([A-Za-z]+)(?:=|(?=≈))/);
  if (variable) {
    label = variable[1];
    s = s.slice(variable[0].length);
  }
  if (!approx && s.includes('≈')) return manual;
  const segments = s.split('=');
  let previous;
  for (let value of segments) {
    if (/^(?:约为?|≈)/.test(value)) {
      if (!approx) return manual;
      value = value.replace(/^(?:约为?|≈)+/, '');
    }
    const unit = value.match(suffix)?.[0];
    const hasUnit = unit && /[\dπ)]/.test(value.slice(0, -unit.length).at(-1) || '');
    if (hasUnit) value = value.slice(0, -unit.length);
    const exact = exactKey(value);
    const part = {
      label,
      value: exact ?? value,
      unit: hasUnit ? aliases.get(unit) : null,
      scalar: exact !== undefined || /^[+-]?(?:\d*π|√\d+)(?:\/[1-9]\d*)?$/.test(value),
    };
    if (
      segments.length > 1 &&
      (!part.scalar ||
        (previous &&
          (previous.value !== part.value || (previous.unit && part.unit && previous.unit !== part.unit))))
    )
      return manual;
    if (previous?.unit) part.unit = previous.unit;
    previous = part;
  }
  return previous;
}

// Only ambiguous representations may go to the model. Invalid chains and
// unsolicited approximations must survive red-mark and third-pass overrides.
export function comparison(q, left, right) {
  const a = clean(left),
    b = clean(right);
  if (!a || !b) return null;
  const letter = (s) =>
    String(s)
      .normalize('NFKC')
      .replace(/[$]/g, '')
      .trim()
      .match(/^(?:答案[：:]?|选)?\(?([A-H])(?:\)|[.、:：\s]|$)/i)?.[1]
      .toUpperCase();
  if (
    /选择|单选|多选/.test((q.type || '') + (q.questionType || '')) ||
    /[A-D][.、．].*[A-D][.、．]/s.test(q.stem) ||
    (/^[A-D]$/.test(a) && /^[A-D][.、]/.test(b)) ||
    (/^[A-D]$/.test(b) && /^[A-D][.、]/.test(a))
  ) {
    const l = letter(left),
      r = letter(right);
    if (l && r && !/多选/.test(q.type + q.questionType)) return l === r;
  }

  const stem = clean(q.stem);
  const approx =
    !/不要近似|不取近似|不得取近似|要求精确值/.test(stem) &&
    /精确到|保留.{0,6}位|四舍五入|近似值|取近似|估算|大约|约为|约等于/.test(stem);
  const ratio =
    /求比(?:值|例)?$|求比值|(?:的|面积|长度|周长|体积|质量|人数|数量|相似|速度|之)比(?!较)|比值|化简比|最简(?:整数)?比/.test(
      stem,
    );
  if (!ratio && a.includes(':') !== b.includes(':') && [a, b].some((v) => /^[\d√.+-]+:[\d√.+-]+$/.test(v)))
    return false;
  const parse = (s) =>
    splitAnswers(s).map((x) => parsePart(ratio ? x.replace(/(?<=[\d])[:](?=[√\d+-])/g, '/') : x, approx));
  const l = parse(a),
    r = parse(b),
    parts = [...l, ...r];
  if (parts.includes(manual)) return manual;
  if (a === b) return true;
  if (parts.every((v) => /^[a-zA-Z\d.+\-√<>≤≥]+$/.test(v.value) && /[<>≤≥]/.test(v.value))) {
    const sorted = (rows) => JSON.stringify([...new Set(rows.map((t) => t.value))].sort());
    return sorted(l) === sorted(r);
  }
  // Do not treat clauses of a prose answer as an unordered solution set.
  if ((l.length > 1 || r.length > 1) && parts.some((v) => !v.scalar && !/^\([^()]+\)$/.test(v.value)))
    return null;
  const labels = new Set(parts.map((x) => x.label).filter(Boolean));
  const multiple =
    /分别求|[A-Za-z]+[和与、及][A-Za-z]+(?:的值|各|分别)|求[A-Za-z]+,[A-Za-z]+|求.{0,16}(?:和|与|、|及).{1,12}(?:的值|的长|的面积|各是|各为)|求[一-龥]*[A-Za-z]+[和与、及][A-Za-z]+|长和宽|长与宽|两个量/.test(
      stem,
    );
  const keepLabels = labels.size > 1 || multiple || parts.some((v) => v.label && !v.scalar);
  const implied = impliedUnit(stem);
  const key = (x) =>
    JSON.stringify([keepLabels ? x.label : '', x.value, x.unit === implied && x.scalar ? null : x.unit]);
  const keys = (rows) => [...new Set(rows.map(key))].sort();
  const x = keys(l),
    y = keys(r);
  if (JSON.stringify(x) === JSON.stringify(y)) return true;
  if (
    keepLabels &&
    JSON.stringify([...new Set(l.map((v) => v.label))].sort()) !==
      JSON.stringify([...new Set(r.map((v) => v.label))].sort())
  )
    return false;
  if (l.length === 1 && r.length === 1) {
    const u = l[0].unit,
      v = r[0].unit;
    if ((u && v && u !== v) || (Boolean(u) !== Boolean(v) && implied && (u || v) !== implied)) return false;
  }
  if (parts.every((x) => x.scalar) && x.length !== y.length) return false;
  if (
    keepLabels &&
    labels.size &&
    parts.every((v) => v.scalar) &&
    JSON.stringify(l.map((v) => v.value).sort()) === JSON.stringify(r.map((v) => v.value).sort())
  )
    return false;
  if (
    parts.every((v) => v.scalar) &&
    new Set(parts.map((v) => v.label)).size === 1 &&
    new Set(parts.map((v) => v.unit)).size === 1
  )
    return false;
  if (parts.some((x) => x.label || x.unit)) return null;
  if (parts.every((x) => x.scalar || /^[\d√π.,/^()+\-]+$/.test(x.value))) return false;
  if (/[<>≤≥≠]|\\(?:lt|gt)/.test(a + b) && !/[一-龥]/.test(a + b)) return false;
  if (/^[A-H]$/i.test(a) && /^[A-H]$/i.test(b)) return false;
  return null;
}
export function equivalent(q, left, right) {
  const result = comparison(q, left, right);
  return result === manual ? null : result;
}
