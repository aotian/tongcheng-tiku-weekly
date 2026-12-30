// Only canonicalize lossless representations. Never infer a missing answer.
const nonempty = (s) => typeof s === 'string' && s.trim().length > 0;
function answer(s) {
  return typeof s === 'number' && Number.isSafeInteger(s) ? String(s) : s;
}
export function prepareLesson(raw) {
  const r = structuredClone(raw);
  const fail = (m) => {
    throw new Error(m);
  };
  if (!Array.isArray(r.steps) || !r.steps.length || !nonempty(r.stem))
    fail('教案缺少原题或分问步骤，请核对完整题干');
  const printed = [...r.stem.matchAll(/[（(]\s*([1-9]\d?)\s*[）)]/g)].map(
    (x) => +x[1],
  );
  if (
    printed.length &&
    printed[0] === 1 &&
    printed.every((x, i) => x === i + 1) &&
    printed.length !== r.steps.length
  )
    fail('步骤数与题面小问数不符，请核对印刷编号');
  if (
    !printed.length &&
    /解(?:下列|这个)?方程/.test(r.stem) &&
    /检验|验算/.test(r.stem) &&
    r.steps.length !== 1
  )
    fail('解方程及检验被拆为多问，请核对方程数量和小问编号');
  for (const [i, s] of r.steps.entries()) {
    if (!s || typeof s !== 'object') fail('解析步骤字段不完整，请核对各问');
    s.answer = answer(s.answer);
    if (!nonempty(s.answer))
      fail('答案字段不完整，未能开始独立验算，请核对小问');
    if (![s.title, s.why, s.conclusion].every(nonempty))
      fail('步骤缺少设问、理由或结论，请核对原题设问');
    if (s.equation != null && typeof s.equation !== 'string')
      fail('步骤算式结构异常，请核对公式');
    if (s.part != null && s.part !== i + 1)
      fail('草稿小问序号不连续，请核对原题编号');
  }
  r.result = answer(r.result);
  if (![r.practice, r.solution, r.result].every(nonempty))
    fail('自测条件、解答或结果缺失，无法核验');
  if (/如图|见图|图中|下图|上图/.test(r.practice))
    fail('自测引用了未独立提供的图示，无法核验新条件');
  if (
    ![r.subject, r.title, r.lead, r.thinking, r.pitfall, r.summary].every(
      nonempty,
    ) ||
    !Array.isArray(r.given) ||
    !r.given.length ||
    !r.given.every(nonempty)
  )
    fail('草稿缺少已知条件或教学说明，请核对题干信息');
  return r;
}

// Two independent readings of a finite integer quadratic, plus exhaustive exact evaluation.
// The requested value can differ from the decision variable by an affine mapping.
export function integerProof(first, second, stem) {
  const left = first.integerModel,
    right = second.integerModel;
  const needed =
    /整数/.test(stem) &&
    /最大|最小|最高|最低/.test(stem) &&
    /[a-zA-Z]\s*(?:²|\^2)/.test(first.answers.join(''));
  if (!needed && left == null && right == null) return;
  const fields = ['a', 'b', 'c', 'lo', 'hi', 'scale', 'shift', 'part', 'goal'];
  if (!left || !right || fields.some((k) => left[k] !== right[k]))
    throw Error('整数最值的两份模型缺失或不一致，请核对系数、范围和所求量');
  const { a, b, c, lo, hi, scale, shift, part, goal } = left;
  if (
    ![a, b, c, lo, hi, scale, shift, part].every(Number.isSafeInteger) ||
    !a ||
    !scale ||
    hi < lo ||
    hi - lo > 10000 ||
    !['max', 'min'].includes(goal) ||
    part < 1 ||
    part >= first.answers.length
  )
    throw Error('整数最值的范围或系数无法精确枚举，请核对题目条件');
  let best,
    points = [];
  for (let x = BigInt(lo); x <= BigInt(hi); x++) {
    const y = (BigInt(a) * x + BigInt(b)) * x + BigInt(c);
    if (best === undefined || (goal === 'max' ? y > best : y < best)) {
      best = y;
      points = [];
    }
    if (y === best) points.push(BigInt(scale) * x + BigInt(shift));
  }
  points.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const expected = [...points, best].map(String);
  for (const s of [
    first.answers[part - 1],
    second.answers?.[part - 1]?.answer,
  ]) {
    const numbers =
      typeof s === 'string'
        ? s.replaceAll('−', '-').match(/[+-]?\d+(?:\.\d+)?/g)
        : null;
    if (
      !numbers ||
      numbers.length !== expected.length ||
      numbers.some((x, i) => x !== expected[i])
    )
      throw Error('整数最优点或最值未通过逐点枚举，请核对并列解和实际所求量');
  }
  return { part, points: expected.slice(0, -1), value: String(best) };
}

export function checkTeaching(blocks) {
  for (const block of blocks) {
    const t = block.text || '';
    if (
      /(?:面积|长度|边长|边界)(?:值)?(?:为负或为零|为零或为负|可以为负)/.test(t)
    )
      throw Error('请核对实际量是否允许为负，以及端点是否能取到');
    if (block.type === 'step') checkTeaching(block.blocks);
  }
}
