export const workbench = `
<style>
:root{--bg:#f3f5f6;--panel:#fff;--text:#1c2429;--muted:#56626a;--line:#d9dfe2;--brand:#c24e00;--brand-weak:#fff0e4;--ok:#1b7a4b;--err:#b3261e;--shadow:none}
@media(prefers-color-scheme:dark){:root{--bg:#15191c;--panel:#21272c;--text:#f5f6f8;--muted:#bcc7cd;--line:#455057;--brand:#ffac70;--brand-weak:#492b19;--on-brand:#2c1400;--err:#ffa398;--ok:#89dab1;--warn:#ffcf81;--warn-weak:#443419;--err-weak:#492727;--ok-weak:#153d30}}
[hidden]{display:none!important}
body{font:15px/1.6 var(--font)}
#ctxBar{align-items:center;position:static;padding:10px 22px}
#ctxBar b{font-size:18px;margin-right:20px}
#ctxBar b:before{content:'';display:inline-block;border-radius:50%;width:8px;height:8px;background:#ff7a00;margin:0 11px 3px 0;box-shadow:0 -8px #ffbc00,0 8px #e75d00}
#ctxBar .field label{white-space:nowrap}#ctxBar .field{flex-direction:row;align-items:center;min-width:0;max-width:420px}
#ctxWho{margin-left:auto!important}
#shell{display:grid;grid-template-columns:178px minmax(0,1fr);min-height:calc(100vh - 64px)}
#rail{padding:18px 0;background:var(--panel);border-right:1px solid var(--line)}
#rail button{width:100%;text-align:left;border:0;border-left:3px solid transparent;padding:13px 20px;border-radius:0;font-size:15px}
#rail hr{margin:11px 18px;border:0;border-top:1px solid var(--line)}
#rail button[aria-current],#rail button:hover{color:var(--brand);background:var(--brand-weak);border-color:var(--brand);font-weight:650}
#rail i{display:inline-block;margin-left:6px;background:var(--err);color:var(--panel);padding:1px 7px;border-radius:16px;font:600 12px/18px var(--font)}
#desk{width:100%;max-width:1060px;margin:0 auto;min-width:0;padding:28px 32px 72px;overflow-wrap:anywhere}
#desk h1{font-size:23px;margin-bottom:16px}
#desk .wrap{padding:0}
#desk .top,#desk .steps{position:static;background:none;padding:0 0 14px;border:0}
#desk :focus-visible,#rail :focus-visible{outline:3px solid var(--brand);outline-offset:-3px}
#desk button{font-size:14px;min-height:36px}
#desk .card,#desk details.tool,.wbRow,.starts button{background:var(--panel);border:1px solid var(--line);border-radius:9px;padding:18px 20px}
#today,#tools{max-width:865px}
#today h2{font-size:18px;margin:30px 0 12px}
#todos{margin-top:14px}
.wbRow{display:flex;align-items:center;gap:12px;margin:8px 0}
.wbRow>div{flex:1;min-width:0}
.wbRow small,.starts small,#scope{display:block;color:var(--muted);font-size:13px}
.wbRow.urgent{border-left:4px solid var(--err)}
.starts{display:grid;grid-template-columns:1fr 1fr;gap:12px}
#desk .starts button{text-align:left;line-height:1.8;font-size:16px}
#desk .starts button:not(.primary):hover{border-color:var(--brand);color:var(--brand)}
#desk .starts button.primary{background:var(--brand);color:var(--on-brand);border-color:var(--brand)}
#desk .starts button.primary small{color:inherit}
.tool{margin-top:12px}.tool summary{cursor:pointer;font-weight:600}
@media(max-width:790px){#shell{display:block}#rail{display:flex;overflow:auto;padding:0;border-bottom:1px solid var(--line)}#rail hr,#ctxBar b{display:none}#rail button{width:auto;white-space:nowrap;border-left:none;border-bottom:3px solid transparent;padding:10px 9px}#rail i{margin-left:5px}#desk{padding:19px 14px 66px}#ctxBar{padding:9px 14px}#desk .card,#desk .starts button,.wbRow{padding:14px}#ctxBar .field{flex:1 1 190px}#ctxBar select{min-width:0}.wbRow{flex-wrap:wrap}}

#courseFields{align-items:flex-end;gap:12px}
#courseFields h1{flex-basis:100%;margin:0}
#courseFields .field{flex:1 1 148px;min-width:0}
#desk .fieldrow>label,#desk .field label,#desk .card label{font-size:14px}
#desk input:not([type=checkbox],[type=radio]),#desk select{min-width:0;max-width:100%;min-height:38px}
#desk .card h2{font-size:18px}
#desk .card .hint{font-size:14px}
#desk .drop{padding:28px 14px;background:var(--bg);border:2px dashed var(--line)}
#desk .drop:hover{border-color:var(--brand)}
#desk .card summary{cursor:pointer;font-size:14px;color:var(--muted)}
#stepNav .stepbtn{flex:1;text-align:center;padding:9px 4px}
#stepNav .stepbtn.on{border:1px solid var(--brand);color:var(--brand)}
#desk .paperGuide{display:flex;gap:24px;border-bottom:1px solid var(--line);margin-bottom:16px;color:var(--muted)}
.paperGuide span{padding-bottom:8px}
#p0[data-phase="1"] .paperGuide span:nth-child(1),#p0[data-phase="2"] .paperGuide span:nth-child(2),#p0[data-phase="3"] .paperGuide span:nth-child(3){color:var(--brand);font-weight:650;border-bottom:3px solid}
#desk .names{display:flex;flex-wrap:wrap;gap:8px;max-height:180px;overflow:auto}
#desk .names label{display:flex;gap:6px}
#desk .actions{gap:9px}
#desk img{max-width:100%}
#desk .wrap .pane>.card{margin-bottom:14px}
#desk :is(input,select,textarea){accent-color:var(--brand)}
#desk #daily .grid{grid-template-columns:repeat(auto-fit,minmax(158px,1fr))}
@media(max-width:640px){#desk #stepNav{display:grid!important;grid-template-columns:1fr 1fr}#desk #stepNav[hidden]{display:none!important}#desk .paperGuide{font-size:14px;gap:15px}}

#ctxBar .field select{flex:1}
#ctxBar .field label{font-size:14px}
#desk #reviewItems{max-width:none}
#desk #reviewItems>label{display:flex;align-items:center;gap:12px;white-space:nowrap;max-width:calc(100% - 72px)}
#desk #reviewItems>label select{flex:1}
#desk #mistakeReview>details:first-of-type{margin-bottom:10px}
#desk #paperFileQueue+div{align-items:start}
#desk .card .fieldrow{gap:6px}
#desk .card summary{padding:6px 0}
#desk #paperWorkbench .paper-tabs .on{color:var(--brand);border-color:var(--brand)}
@media(max-width:900px){#paperWorkbench .paper-tabs{display:flex}#paperSplit{grid-template-columns:1fr}#paperSplit[data-tab=questions] #paperSourcePane,#paperSplit[data-tab=source] #paperQuestionsPane{display:none}}
@media(max-width:790px){#rail button{flex:1 0 auto;text-align:center;padding:10px 7px;font-size:14px}#rail i{padding:0 5px}#ctxBar .field{flex-basis:154px}#ctxWho .pill:nth-child(2){display:none}}
</style>
<div id="shell" hidden>
<nav id="rail" aria-label="功能"><button data-view="today">今天</button><hr><button data-view="report" id="reportsOpen">错题报告<i hidden id="reportCount"></i></button><button data-view="paper">录入试卷</button><button data-view="week">本周课程</button><hr><button data-view="tools">更多工具</button></nav>
<main id="desk">
<section id="today"><h1 id="todoTitle">今天要处理的事</h1><div id="scope"></div><div id="todos" role="status"></div>
<h2>开始一件新的事</h2>
<div class="starts"><button data-view="daily"><b>每日练习</b><small>选学生、看题、布置</small></button><button data-view="report"><b>错题报告</b><small>逐题核对，导出一页版</small></button><button data-view="paper"><b>录入试卷</b><small>上传原卷或按知识点组卷</small></button><button data-view="week"><b>本周课程</b><small>排课、课件、任务与发布</small></button></div></section>
<section id="reports" hidden><h1>错题报告</h1></section>
<section id="tools" hidden><h1>更多工具</h1><div class="starts"><button id="goCopy">跨班复制<small>选择来源班级和目标班级</small></button></div>
<details class="tool"><summary>检查更新与升级</summary><button id="checkVersion">检查更新</button> <button id="applyVersion" hidden>安装更新</button> <button id="copyVersion" hidden>复制升级地址</button><p role="status" id="versionNote"></p></details></section>
<section id="courseFields" class="top"></section>
</main></div>`;

export function setupWorkbench() {
  const el = (tag, text) => {
    const n = document.createElement(tag);
    n.textContent = text;
    return n;
  };
  const desk = $('desk'),
    wrap = document.querySelector('.wrap'),
    rail = $('rail');
  const daily = $('dailyOpen'),
    review = $('mistakeReview');
  daily.dataset.view = 'daily';
  $('reportsOpen').before(daily);
  $('ctxBar').prepend(el('b', '每周课程'), $('selClass').parentNode);
  for (const key of ['selCourse', 'selPlan', 'selLesson', 'selSubject'])
    $('courseFields').append($(key).parentNode);
  for (const node of [$('lessonCardView'), $('englishPhoto').closest('details'), $('hwManagement')]) {
    node.classList.add('tool');
    $('tools').append(node);
  }
  desk.append($('daily'));
  $('reports').append(review);
  $('shell').before($('loginBar'), $('ctxBar'), $('banner'));
  desk.append($('stepNav'), wrap);
  document.querySelector('[data-pane=p0]').hidden = true;
  let current = 'today',
    step = 'p1',
    version = 0;
  function open(view, initial = false) {
    current = view;
    if (view !== 'today') version++;
    for (const b of rail.querySelectorAll('button')) {
      if (b.dataset.view === view) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    $('today').hidden = view !== 'today';
    $('reports').hidden = view !== 'report';
    $('tools').hidden = view !== 'tools';
    $('daily').hidden = view !== 'daily';
    $('ctxBar').querySelector('.field').hidden = view === 'report';
    review.open = view === 'report';
    $('courseFields').hidden = $('stepNav').hidden = view !== 'week';
    wrap.hidden = !['paper', 'week'].includes(view);
    if (!wrap.hidden) switchPane(view === 'paper' ? 'p0' : step);
    if (view === 'today' && !initial) refresh();
    if (view === 'tools' && !source && !$('checkVersion').disabled) update(false);

    window.scrollTo(0, 0);
  }
  for (const b of $('shell').querySelectorAll('[data-view]'))
    b.addEventListener('click', () => {
      if (b.dataset.view === 'daily' && b !== daily) return daily.click();

      open(b.dataset.view);
    });
  $('stepNav').addEventListener('click', (e) => {
    if (e.target.dataset.pane) step = e.target.dataset.pane;
  });
  $('tools').append($('checkVersion').closest('details'));
  $('goCopy').onclick = () => {
    step = 'p1';
    open('week');
    $('mode').value = 'chain-copy';
    syncMode();
    $('sourceClassId').focus();
  };
  let source;
  async function update(apply) {
    const note = $('versionNote');
    $('checkVersion').disabled = $('applyVersion').disabled = true;
    try {
      const r = await api(
        '/update/' + (apply ? 'apply' : 'check'),
        apply ? { method: 'POST', headers: { 'X-Tiku-Update': '1' } } : {},
      );
      source = r.repoUrl;
      note.textContent = r.restartRequired
        ? '请重启后使用新版本'
        : r.hasUpdate
          ? '发现新版本 ' + r.latestVersion + (r.canAutoUpdate ? '' : '，请复制升级地址手动安装')
          : '已是最新版本';
      $('applyVersion').hidden = !r.hasUpdate || !r.canAutoUpdate || r.restartRequired;
      $('copyVersion').hidden = !r.hasUpdate || !source;
    } catch (e) {
      note.textContent = '更新失败，请稍后重试。';
    } finally {
      $('checkVersion').disabled = $('applyVersion').disabled = false;
    }
  }
  $('checkVersion').onclick = () => update(false);
  $('applyVersion').onclick = () => update(true);
  $('copyVersion').onclick = async () => {
    try {
      await navigator.clipboard.writeText(source);
      $('versionNote').textContent = '已复制升级地址';
    } catch {
      $('versionNote').textContent = source;
    }
  };
  function entry(title, sub, action, fn, urgent = false) {
    const row = el('div', ''),
      label = el('div', ''),
      btn = el('button', action);
    row.className = 'wbRow' + (urgent ? ' urgent' : '');
    label.append(el('strong', title), el('small', sub));
    btn.onclick = fn;
    row.append(label, btn);
    return row;
  }
  // Share successful reads and in-flight requests within this teacher's open panel.
  const cache = new Map();
  let owner;
  function read(path) {
    const old = cache.get(path);
    if (old && Date.now() < old.until) return old.promise;
    const slot = { until: Infinity };
    slot.promise = api(path)
      .then((result) => {
        slot.until = Date.now() + 300000;
        return result;
      })
      .catch((e) => {
        if (cache.get(path) === slot) cache.delete(path);
        throw e;
      });
    cache.set(path, slot);
    return slot.promise;
  }
  function invalidate(prefix = '') {
    for (const key of cache.keys()) if (key.startsWith(prefix)) cache.delete(key);
  }
  function classKey() {
    return state.session?.userId ? 'weekly.lastClass.' + state.session.userId : null;
  }
  function restoreClass(fallback) {
    let stored = null;
    try {
      if (classKey()) stored = localStorage.getItem(classKey());
    } catch {}
    const value = stored ?? fallback;
    if (state.classes.some((c) => !c.expired && c.id === value)) $('selClass').value = value;
  }
  async function refresh() {
    const token = ++version,
      selected = $('selClass').value,
      box = $('todos');
    if (!state.canManage || current !== 'today') return;
    const groups = state.classes.filter((c) => (selected ? c.id === selected : !c.expired));
    const over = !selected && groups.length > 10;
    const queue = groups.slice(0, 10);
    const total = queue.length;
    $('scope').textContent = (selected ? '所选班级' : '每班') + '最近 100 份作业 · 本机报告与录入';
    $('reportCount').hidden = true;
    const issues = new Set(),
      papers = [],
      reports = [],
      practice = [];
    let completed = 0,
      localDone = false;
    if (state.classLoadFailed) issues.add('班级读取失败，无法检查每日练习，请刷新重试');
    function paint() {
      if (token !== version) return;
      const rows = [...reports, ...papers, ...practice];
      const loading = !localDone || completed < total;
      $('todoTitle').textContent = rows.length ? '今天要处理 ' + rows.length + ' 件事' : '今天要处理的事';
      box.replaceChildren(...rows);
      rows.forEach((r, i) => r.lastChild.classList.toggle('primary', i === 0));
      if (over) box.append(el('p', '仅检查前 10 个班。请选择班级查看练习'));
      for (const message of issues) box.append(el('p', message));
      if (loading)
        box.append(
          el(
            'p',
            !localDone ? '正在读取报告和试卷…' : '正在读取每日练习 · ' + completed + ' / ' + total + ' 个班',
          ),
        );
      if (!loading && !issues.size && !over && !rows.length) box.textContent = '今天没有要处理的事';
      box.dataset.ready = String(!loading);
    }
    async function check(label, fn) {
      try {
        await fn();
      } catch {
        issues.add(label + '读取失败，请刷新重试');
      }
      paint();
    }
    paint();
    await Promise.all([
      check('错题报告', async () => {
        const items = (await read('/mistakes/reviews')).filter((r) => !r.approvedAt);
        if (token !== version) return;
        $('reportCount').textContent = items.length;
        $('reportCount').hidden = !items.length;
        for (const r of items)
          reports.push(
            entry(r.title || '错题报告', '等待整份审核', '去审核', () => {
              $('reports').dataset.selected = r.reportId;
              open('report');
            }),
          );
      }),
      check('试卷草稿', async () => {
        const { drafts } = await read('/paper/draft');
        for (const d of drafts.filter((d) => d.executionStatus !== 'done'))
          papers.push(
            entry(d.title || '未命名试卷', '录入未完成 · ' + d.questionCount + ' 题', '继续录入', () => {
              open('paper');
              const list = $('paperOpenDrafts');
              if (![...list.options].some((o) => o.value === d.id))
                list.add(new Option(d.title || '未命名试卷', d.id));
              list.value = d.id;
              list.dispatchEvent(new Event('change'));
            }),
          );
      }),
    ]);
    localDone = true;
    paint();
    async function worker() {
      while (queue.length && token === version) {
        const c = queue.shift(),
          label = c.name + '的每日练习';
        await check(label, async () => {
          const { rows } = await read('/homework-list?classId=' + encodeURIComponent(c.id));
          for (const h of rows) {
            if (token !== version) return;
            if (
              Number(h.engine) !== 2 ||
              h.status !== 'published' ||
              h.publish_type !== 'targeted' ||
              !/^每日练习\s*\d+\s*·/.test(h.title)
            )
              continue;
            await check(label, async () => {
              const data = await read(
                '/homework/roster?' + new URLSearchParams({ classId: c.id, homeworkId: h.id }),
              );
              if (!Array.isArray(data.students)) throw Error();
              if (data.students.length !== 1) return;
              const [student] = data.students;
              const state=student.submission_status||student.state;
              if(student.student_id && ['submitted','graded'].includes(state)){
                practice.push(entry(h.title,c.name+' · 已提交','去写反馈',()=>{
                  open('daily');
                  daily.openFeedback(c.id,student.student_id,h.id);
                }));
                return;
              }
              const finished = ['submitted', 'graded', 'returned', 'reset'];
              if (
                student.submitted_at ||
                finished.includes(student.state) ||
                finished.includes(student.submission_status)
              )
                return;
              const due = Date.parse(student.effective_due_at || h.due_date);
              if (!Number.isFinite(due)) return;
              const elapsed = Date.now() - due;
              if (elapsed > 3 * 86400000) return;
              practice.push(
                entry(
                  h.title + ' 还没有提交',
                  c.name +
                    ' · ' +
                    (elapsed >= 0 ? '已过截止 · ' : '') +
                    new Date(due).toLocaleString() +
                    ' 截止',
                  '查看',
                  () => {
                    open('tools');
                    if ($('selClass').value !== c.id) {
                      $('selClass').value = c.id;
                      $('selClass').dispatchEvent(new Event('change'));
                    }
                    $('hwManagement').open = true;
                    showRoster(h.id, h.title).catch(showError);
                  },
                  elapsed >= 0,
                ),
              );
            });
          }
        });
        completed++;
        paint();
      }
    }
    await Promise.all([worker(), worker(), worker()]);
  }
  $('selClass').addEventListener('change', () => {
    try {
      if (classKey()) localStorage.setItem(classKey(), $('selClass').value);
    } catch {}
    refresh();
  });
  return {
    read,
    invalidate,
    restoreClass,
    start() {
      if (owner !== state.session?.userId) {
        invalidate();
        owner = state.session?.userId;
      }
      $('shell').hidden = !state.canManage;
      if (state.canManage)
        open(new URLSearchParams(location.search).get('pane') === 'p0' ? 'paper' : current, true);
    },
    refresh,
  };
}
