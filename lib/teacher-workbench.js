export const workbench = `
<style>
:root{--bg:#f3f5f6;--panel:#fff;--text:#1c2429;--muted:#56626a;--line:#d9dfe2;--brand:#c24e00;--brand-weak:#fff0e4;--ok:#1b7a4b;--err:#b3261e;--shadow:none}
@media(prefers-color-scheme:dark){:root{--bg:#15191c;--panel:#21272c;--text:#f5f6f8;--muted:#bcc7cd;--line:#455057;--brand:#ffac70;--brand-weak:#492b19;--on-brand:#2c1400;--err:#ffa398;--ok:#89dab1;--warn:#ffcf81;--warn-weak:#443419;--err-weak:#492727;--ok-weak:#153d30}}
[hidden]{display:none!important}
body{font:15px/1.6 var(--font)}
#ctxBar{align-items:center;position:static;padding:10px 22px}
#ctxBar b{font-size:18px;margin-right:20px}
#ctxBar b:before{content:'';display:inline-block;border-radius:50%;width:8px;height:8px;background:#ff7a00;margin:0 11px 3px 0;box-shadow:0 -8px #ffbc00,0 8px #e75d00}
#ctxBar .field{flex-direction:row;align-items:center;min-width:0;max-width:420px}
#ctxWho{margin-left:auto!important}
#shell{display:grid;grid-template-columns:178px minmax(0,1fr);min-height:calc(100vh - 64px)}
#rail{padding:18px 0;background:var(--panel);border-right:1px solid var(--line)}
#rail button{width:100%;text-align:left;border:0;border-left:3px solid transparent;padding:13px 20px;border-radius:0;font-size:15px}
#rail hr{margin:11px 18px;border:0;border-top:1px solid var(--line)}
#rail button[aria-current],#rail button:hover{color:var(--brand);background:var(--brand-weak);border-color:var(--brand);font-weight:650}
#rail i{float:right;background:var(--err);color:var(--panel);padding:1px 7px;border-radius:16px;font:600 12px/18px var(--font)}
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
#desk .starts button:hover{border-color:var(--brand);color:var(--brand)}
.tool{margin-top:12px}.tool summary{cursor:pointer;font-weight:600}
@media(max-width:790px){#shell{display:block}#rail{display:flex;overflow:auto;padding:0;border-bottom:1px solid var(--line)}#rail hr,#ctxBar b{display:none}#rail button{width:auto;white-space:nowrap;border-left:none;border-bottom:3px solid transparent;padding:12px}#rail i{margin-left:5px}#desk{padding:19px 14px 66px}#ctxBar{padding:9px 14px}#desk .card,#desk .starts button,.wbRow{padding:14px}#ctxBar .field{flex:1 1 190px}#ctxBar select{min-width:0}.wbRow{flex-wrap:wrap}}
</style>
<div id="shell" hidden>
<nav id="rail" aria-label="功能"><button data-view="today">今天</button><hr><button data-view="report" id="reportsOpen">错题报告<i hidden id="reportCount"></i></button><button data-view="paper">录入试卷</button><button data-view="week">本周课程</button><hr><button data-view="tools">更多工具</button></nav>
<main id="desk">
<section id="today"><h1 id="todoTitle">今天要处理的事</h1><div id="scope"></div><div id="todos" role="status"></div>
<h2>开始一件新的事</h2>
<div class="starts"><button data-view="daily"><b>每日练习</b><small>选学生、看题、布置</small></button><button data-view="report"><b>错题报告</b><small>逐题核对，导出一页版</small></button><button data-view="paper"><b>录入试卷</b><small>上传原卷或按知识点组卷</small></button><button data-view="week"><b>本周课程</b><small>排课、课件、任务与发布</small></button></div></section>
<section id="reports" hidden><h1>错题报告</h1></section>
<section id="tools" hidden><h1>更多工具</h1><div class="starts"><button id="goCopy">跨班复制<small>选择来源班级和目标班级</small></button><button id="goHw">作业管理<small>查看提交、重置作答或删除</small></button></div>
<details class="tool"><summary>插件更新</summary><button id="checkVersion">检查更新</button> <button id="applyVersion" hidden>安装更新</button> <button id="copyVersion" hidden>复制升级地址</button><p role="status" id="versionNote"></p></details></section>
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
  $('shell').before($('banner'));
  desk.append($('stepNav'), wrap);
  document.querySelector('[data-pane=p0]').hidden = true;
  let current = 'today',
    step = 'p1',
    version = 0;
  function open(view, initial = false) {
    current = view;
    for (const b of rail.querySelectorAll('button')) {
      if (b.dataset.view === view) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    $('today').hidden = view !== 'today';
    $('reports').hidden = view !== 'report';
    $('tools').hidden = view !== 'tools';
    $('daily').hidden = view !== 'daily';
    review.open = view === 'report';
    $('courseFields').hidden = $('stepNav').hidden = view !== 'week';
    wrap.hidden = !['paper', 'week'].includes(view);
    if (!wrap.hidden) switchPane(view === 'paper' ? 'p0' : step);
    if (view === 'today' && !initial) refresh();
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
  $('goCopy').onclick = () => {
    step = 'p1';
    open('week');
    $('mode').value = 'chain-copy';
    syncMode();
    $('sourceClassId').focus();
  };
  $('goHw').onclick = () => {
    if (!$('selClass').value) {
      banner('请先在顶部选择班级', 'warn');
      $('selClass').focus();
      return;
    }
    $('hwManagement').open = true;
    $('hwManagement').querySelector('summary').focus();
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
  async function refresh() {
    const token = ++version,
      selected = $('selClass').value,
      box = $('todos');
    if (!state.canManage || current !== 'today') return;
    $('scope').textContent =
      (selected ? '当前班级' : '未过期班级') + '各最近 100 份作业 · 本机全部报告与录入';
    $('todoTitle').textContent = '今天要处理的事';
    box.textContent = '正在读取待办…';
    $('reportCount').hidden = true;
    const issues = new Set(),
      rows = [];
    const read = async (label, fn) => {
      try {
        await fn();
      } catch {
        issues.add(label + '读取失败，请刷新重试');
      }
    };
    const groups = state.classes.filter((c) => (selected ? c.id === selected : !c.expired));
    async function worker() {
      while (groups.length && token === version) {
        const c = groups.shift();
        await read(c.name + '的每日练习', async () => {
          const { rows: list } = await api('/homework-list?classId=' + encodeURIComponent(c.id));
          for (const h of list.filter((h) => Number(h.engine) === 2 && /^每日练习\s*\d+\s*·/.test(h.title))) {
            if (token !== version) return;
            // Existing maintenance preview maps strictly to dry_run=1. Never use a mutation or set pendingMaintenance.
            await read(c.name + '的每日练习', async () => {
              const p = await maintenanceRequest('delete', {
                classId: c.id,
                homeworkId: h.id,
                confirm: false,
              });
              if (!p.status || !Number.isInteger(p.submitted_count) || !Number.isInteger(p.recipient_count))
                throw Error();
              if (
                p.status === 'published' &&
                p.publish_type === 'targeted' &&
                p.recipient_count === 1 &&
                p.submitted_count === 0
              )
                rows.push(
                  entry(
                    h.title + ' 还没有提交',
                    c.name + (p.due_date ? ' · ' + new Date(p.due_date).toLocaleString() + ' 截止' : ''),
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
                    true,
                  ),
                );
            });
          }
        });
      }
    }
    await Promise.all([
      worker(),
      worker(),
      worker(),
      read('错题报告', async () => {
        const items = (await api('/mistakes/reviews')).filter((r) => !r.approvedAt);
        if (token !== version) return;
        $('reportCount').textContent = items.length;
        $('reportCount').hidden = !items.length;
        for (const r of items)
          rows.push(
            entry(r.title || '错题报告', '等待整份审核', '去审核', () => {
              $('reports').dataset.selected = r.reportId;
              open('report');
            }),
          );
      }),
      read('试卷草稿', async () => {
        const { drafts } = await api('/paper/draft');
        for (const d of drafts.filter((d) => d.executionStatus !== 'done'))
          rows.push(
            entry(d.title || '未命名试卷', '录入未完成 · ' + d.questionCount + ' 题', '继续录入', () => {
              open('paper');
              $('paperOpenDrafts').value = d.id;
              $('paperOpenDrafts').dispatchEvent(new Event('change'));
            }),
          );
      }),
    ]);
    if (token !== version) return;
    box.replaceChildren(...rows.sort((a, b) => Number(b.matches('.urgent')) - Number(a.matches('.urgent'))));
    if (rows.length) {
      $('todoTitle').textContent = '今天要处理 ' + rows.length + ' 件事';
      (rows.find((r) => r.lastChild.textContent === '去审核') || rows[0]).lastChild.className = 'primary';
    }
    for (const msg of issues) box.append(el('p', msg));
    if (!issues.size && !rows.length) box.textContent = '今天没有要处理的事';
  }
  $('selClass').addEventListener('change', refresh);
  return {
    start() {
      $('shell').hidden = !state.canManage;
      if (state.canManage)
        open(new URLSearchParams(location.search).get('pane') === 'p0' ? 'paper' : current, true);
    },
    refresh,
  };
}
