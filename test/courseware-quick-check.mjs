import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { renderCoursewarePair } from '../lib/courseware-v2.js';

const question = { question: '求 x', options: ['A. 1', 'B. 2'], answer: 'A' };
const defaults = { hint: '结合本节核心知识点分析。', steps: '按题干条件与选项逐一核对。', pitfall: '注意审题细节，别漏条件。' };

// Exercise the shipped page script with one quick check as the initial slide.
function checkTabs(html, index, expected, legacyExplain) {
  const script = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));
  const payload = /const COURSE = (.*);\n  const ROLE/;
  const course = JSON.parse(script.match(payload)[1]);
  const slide = course.slides.filter(s => s.type === 'quick-check')[index];
  assert.deepEqual(slide.explain, expected);
  if (legacyExplain !== undefined) slide.explain = legacyExplain;
  const elements = Object.fromEntries(
    ['slideMain', 'explainBody', 'progFill', 'pageNum', 'btnPrev', 'btnNext', 'tocList', 'btnToc', 'btnCloseToc', 'tocMask']
      .map(id => [id, { style: {}, querySelectorAll: () => [] }]),
  );
  const tabs = Object.keys(expected).map(tier => ({ dataset: { tier }, classList: { add() {}, remove() {} } }));
  const document = {
    getElementById: id => elements[id],
    querySelectorAll: selector => selector === '#explainDrawer .explain-tab' ? tabs : [],
    addEventListener(event, fn) { if (event === 'DOMContentLoaded') fn(); },
  };
  let typeset;
  vm.runInNewContext(script.replace(payload, () => 'const COURSE = ' + JSON.stringify({ ...course, slides: [slide] }) + ';\n  const ROLE'), {
    document, window: { renderMathInElement: el => { typeset = el; } },
  });
  assert.equal(elements.slideMain.innerHTML.match(/id="explainBody"[^>]*>(.*?)<\/div>/s)[1], expected.hint);
  for (const tab of tabs) {
    tab.onclick();
    assert.equal(elements.explainBody.innerHTML, expected[tab.dataset.tier]);
    assert.equal(typeset, elements.explainBody);
  }
}

test('单题字符串在双版提示页签保留公式，旧课件字符串也可直接切换三级讲解', () => {
  const raw = '  先求 $x$。  ';
  const pair = renderCoursewarePair({ quickCheck: { ...question, explain: raw } });
  assert.equal(pair.warnings.filter(w => /quickCheck #1.*字符串.*思路提示/.test(w)).length, 1);
  for (const html of [pair.studentHtml, pair.teacherHtml]) {
    const expected = { ...defaults, hint: raw.trim() };
    checkTabs(html, 0, expected);
    checkTabs(html, 0, expected, raw);
  }
});

test('多题完整对象、部分对象及缺省讲解逐题补齐，告警保留原序号', () => {
  const full = { hint: '读题', steps: '代入', pitfall: '检查单位' };
  const inputs = [full, { hint: '提示' }, null, undefined, '最后一题'];
  const expected = [full, { ...defaults, hint: '提示' }, defaults, defaults, { ...defaults, hint: '最后一题' }];
  const pair = renderCoursewarePair({ quickChecks: inputs.map(explain => ({ ...question, explain })) });
  assert.deepEqual(pair.warnings.filter(w => w.includes('quickCheck')), ['quickCheck #5 的 explain 是字符串，已自动归一到「思路提示」。']);
  for (const html of [pair.studentHtml, pair.teacherHtml]) {
    expected.forEach((value, index) => checkTabs(html, index, value));
  }
});
