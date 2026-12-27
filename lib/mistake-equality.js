const punctuation = /^[,;:!。?、"'“”‘’]+|[,;:!。?、"'“”‘’.]+$/gu;
function clean(x) {
  return String(x ?? '')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .normalize('NFKC')
    .replace(/[−﹣–—]/gu, '-')
    .replace(/[\s$]|\\(?:left|right|,|!)/g, '')
    .replace(punctuation, '')
    .replace(/\\(?:d|t)?frac\{(-?\d+|\\sqrt\{\d+\})\}\{(\d+)\}/g, '$1/$2')
    .replace(/\\sqrt\{(\d+)\}/g, '√$1')
    .replace(/\\(?:leq?|geq?)(?![a-z])/g, (m) => (m.startsWith('\\l') ? '≤' : '≥'));
}
function canonical(q, v, removeVariable) {
  const units =
    String(q.stem)
      .normalize('NFKC')
      .match(
        /平方厘米|平方米|千米|厘米|毫米|米|千克|克|分钟|小时|元|(?<!长|宽|高|温|速|角|程|深)度|(?<![A-Za-z])(?:cm|mm|km|m|kg)(?![A-Za-z])/gu,
      ) || [];
  const values = clean(v)
    .split(/或|、|;/)
    .map((s) => {
      if (removeVariable) s = s.replace(/^[a-zA-Z]=(?=[+\-√.\d])/, '');
      const unit = s.match(
        /(平方厘米|平方米|千米|厘米|毫米|米|千克|克|分钟|小时|元|度|cm|mm|km|m|kg)$/u,
      )?.[0];
      if (
        unit &&
        units.includes(unit) &&
        new Set(units).size === 1 &&
        /^[+\-√.\d/]+$/.test(s.slice(0, -unit.length))
      )
        s = s.slice(0, -unit.length);
      return s;
    });
  return [...new Set(values)].sort().join('或');
}
// null denotes a genuinely unresolved comparison. A model may never override false.
export function equivalent(q, left, right) {
  const a = clean(left),
    b = clean(right);
  if (!a || !b) return null;
  if (a === b) return true;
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
  const vars = new Set(Array.from((a + '或' + b).matchAll(/(?:^|或|、|;)([a-zA-Z])=/g), (m) => m[1]));
  const l = canonical(q, a, vars.size === 1),
    r = canonical(q, b, vars.size === 1);
  if (l === r && l) return true;
  const unitEnd = /[0-9](?:平方厘米|平方米|千米|厘米|毫米|米|千克|克|分钟|小时|元|度|cm|mm|km|m|kg)$/;
  if (unitEnd.test(l) || unitEnd.test(r)) return false;
  if (/^[+-]?[0-9]+(?:[.][0-9]+|\/[0-9]+)?$/.test(l) && /^[+-]?[0-9]+(?:[.][0-9]+|\/[0-9]+)?$/.test(r)) {
    const ratio = (x) =>
      x.includes('/')
        ? x.split('/').map(BigInt)
        : [BigInt(x.replace('.', '')), 10n ** BigInt(x.split('.')[1]?.length || 0)];
    const [a, b] = ratio(l),
      [c, d] = ratio(r);
    return b > 0n && d > 0n && a * d === c * b;
  }
  if (
    /[<>≤≥≠]|\\(?:lt|gt)/.test(l + r) ||
    vars.size > 1 ||
    (/^[\d√./^()+\-或]+$/.test(l) && /^[\d√./^()+\-或]+$/.test(r))
  )
    return false;
  if (/^[A-H]$/i.test(l) && /^[A-H]$/i.test(r)) return false;
  return null;
}
