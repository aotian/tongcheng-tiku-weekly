export const dailyHtml = `
<style>
#daily{max-width:890px;margin:auto}
#daily header{padding:0 0 14px}
#daily section{padding:0}
#daily #dpControls{padding:18px;background:var(--panel);border:1px solid var(--line);border-radius:9px}
#daily nav button.active{background:var(--brand-weak);color:var(--brand);border-color:transparent}
#daily nav button:last-child{margin-left:auto}
#daily .actions{justify-content:flex-end}
#daily .dpReview{float:right}
#dpContent{display:flow-root}
#daily *{box-sizing:border-box;min-width:0;overflow-wrap:anywhere}

#daily h2,#daily h3,#daily p{margin:0 0 6px}
#daily h2{font-size:24px;letter-spacing:1px}
#daily h3{font-size:17px}
#daily small{font-size:13px;color:var(--muted)}
#daily .brand{color:#af4908;font-weight:700;font-size:13px;letter-spacing:2px}
#daily nav,#daily .actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
#daily button{min-height:36px;padding:7px 15px;border-radius:9px;border:1px solid var(--line);color:var(--text);background:var(--panel);font-weight:600;cursor:pointer}
#daily button:disabled{opacity:.55;cursor:default}
#daily button.active{background:var(--brand);color:var(--on-brand);border-color:var(--brand)}
#daily button.close{float:right;color:#656b77}
#daily .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:10px;margin:0 0 12px}
#daily label{display:block;font-size:13px;font-weight:600;color:var(--text)}
#daily input:not([type=checkbox]),#daily select,#daily textarea{display:block;width:100%;height:39px;margin-top:4px;padding:6px 10px;border-radius:8px;border:1px solid var(--line);background:var(--panel);color:var(--text);font:14px/1.5 system-ui}
#daily input[type=checkbox]{width:16px;vertical-align:middle;accent-color:#ab4506;margin-right:7px}
#daily textarea{height:90px;resize:vertical}
#daily .tile{background:var(--panel);border:1px solid var(--line);border-radius:13px;margin:10px 0;padding:14px 16px;white-space:pre-wrap}
#daily .hint{background:var(--brand-weak);color:var(--brand);padding:10px 14px;border-radius:9px;margin:10px 0;white-space:pre-line}
#daily .tag{display:inline-block;color:var(--brand);background:var(--brand-weak);font-size:13px;font-weight:600;border-radius:6px;padding:2px 8px;margin-bottom:6px}
#daily [hidden]{display:none!important}
#daily .dpOption{display:block;padding:4px 0;line-height:1.38}
#daily math{font-size:1.12em;vertical-align:baseline}
#daily .dpOption span:has(math){display:inline-block;margin:0;vertical-align:middle}
#daily .dpSource{display:block;margin:2px 0 7px 24px;color:var(--brand)}
#daily details summary{cursor:pointer;color:var(--muted);margin:8px 0}
#daily .swap{float:right}
#daily .choice{border-top:1px solid #eee4db;padding:12px 0;margin-top:10px}
#daily .copy{font-size:15px;line-height:1.6;height:108px}
#daily table{width:100%;font-size:14px;border-collapse:collapse;white-space:normal}
#daily th,#daily td{padding:8px 4px;border-bottom:1px solid var(--line);text-align:left}
#daily .dpWrong{color:var(--brand);background:var(--brand-weak)}
#daily .dpEditor img{display:block;width:100%;margin:12px auto;max-width:680px}
#daily .dpPair{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:12px}
#daily .dpAdvice,#daily .dpIssue{color:var(--brand);display:block}
#daily .dpEditor label{margin-top:10px}
#daily .dpEditor textarea{height:58px}
</style>
<div id="daily" hidden><header>
<h2>每日练习</h2><small id="dpGroup"></small>
<nav aria-label="练习步骤"><button>1　选学生</button><button disabled>2　看题</button><button disabled>3　核对并布置</button><button>练习反馈</button></nav></header>
<section><div id="dpNotice" role="status" hidden class="hint"></div>
<div id="dpControls"><div class="grid">
<label>学生<select id="dpStudent"></select></label>
<label>难度<select id="dpLevel"><option value="中等">中等为主</option><option value="基础">基础为主</option><option>不限</option></select></label><label>题量<input id="dpCount" type="number" value="5" min="1" max="20"></label>
<label>截止时间（北京时间）<input type="datetime-local" id="dpTime"><small role="alert" id="dpTimeError" style="color:var(--err,#ba3630)"></small></label></div>
<details id="dpMore"><summary id="dpSettings">更多设置</summary><div class="grid">
<label>学科<input id="dpSubject" placeholder="请选择或填写学科"></label>
<label>教材<select id="dpEdition"><option>沪教版</option><option>浙教版</option></select></label>
<label>不用哪份卷子的题<small>这里填的卷子，题目不会被选中</small><input id="dpExclude" placeholder="例如：期末练习；单元测试"></label>
</div><label><input type="checkbox" id="dpPaper">允许试卷原题（仍排除上面指定的试卷）</label>
</details>
<div class="actions"><button id="dpSuggest" class="active">下一步，看题</button></div></div>
<div id="dpContent"></div></section></div>`;

export function bindDaily(api, headers, classes) {
  const el = (id) => document.getElementById(id),
    dialog = el('daily'),
    body = el('dpContent'),
    controls = el('dpControls');
  const tabs = [...dialog.querySelectorAll('nav button')];
  let batchChoices = {};
  let group,
    plan,
    request,
    busy = false;
  function add(parent, tag, value, cls = '') {
    const n = document.createElement(tag);
    n.textContent = value;
    n.className = cls;
    parent.append(n);
    return n;
  }
  function button(parent, value, fn, cls = '') {
    const b = add(parent, 'button', value, cls);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }
  function notice(msg = '') {
    el('dpNotice').hidden = !msg;
    el('dpNotice').textContent = msg;
  }
  let pendingTopics;
  function page(index) {
    body.replaceChildren();
    notice();
    controls.hidden = index !== 0;
    if (index) el('dpMore').open = false;
    tabs[1].disabled = !plan;
    tabs[2].disabled = !plan || !!plan.gaps.length || !!pendingTopics;
    window.scrollTo(0, 0);
    tabs.forEach((b, i) => (b.className = i === index ? 'active' : ''));
    dialog.scrollTop = 0;
  }
  function clear() {
    pendingTopics = null;
    plan = null;
    request = null;
    page(0);
  }
  const post = (data) => api('/daily', { method: 'POST', headers: headers(), body: data });
  async function run(fn) {
    if (busy) return;
    busy = true;
    el('selClass').disabled = true;

    dialog.querySelector('nav').inert = true;
    dialog.querySelector('section').inert = true;
    notice('正在核对，请稍候…');
    try {
      await fn();
    } catch (e) {
      notice(e.message);
      dialog.scrollTop = 0;
    } finally {
      busy = false;
      el('selClass').disabled = false;
      settings();
      dialog.querySelector('nav').inert = false;
      dialog.querySelector('section').inert = false;
    }
  }
  async function selectGroup() {
    clear();
    batchChoices = {};
    group = el('selClass').value;
    el('dpGroup').textContent = group ? el('selClass').selectedOptions[0].textContent : '请在顶部选择班级';
    el('dpStudent').replaceChildren(new Option('请选择一名学生', ''));
    el('dpSubject').value = '';
    if (!group) return;
    if (classes().find((c) => c.id === group)?.expired) return notice('请选择未过期的班级');
    const r = await api('/class-students?' + new URLSearchParams({ classId: group }));
    for (const s of r.students) el('dpStudent').add(new Option(s.full_name || '未命名', s.id));
    const result = await post({ action: 'subjects', classId: group, edition: el('dpEdition').value });
    el('dpSubject').value = result.subject || '';
    notice(result.subject ? '' : '无法确定唯一学科，请手动填写');
  }
  function settings() {
    const exclude = el('dpExclude').value.trim();
    el('dpSettings').textContent = [
      '更多设置',
      el('dpSubject').value || '待选学科',
      el('dpEdition').value,
      el('dpPaper').checked ? '允许试卷原题' : '排除试卷原题',
      exclude,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  settings();
  el('selClass').addEventListener('change', () => {
    if (started) run(selectGroup);
  });
  document.addEventListener('weekly-recheck', clear);
  let automaticDate = '';
  function tomorrow() {
    automaticDate = new Date(Date.now() + 32 * 3600000).toISOString().slice(0, 10) + 'T20:30';
    el('dpTime').value = automaticDate;
    el('dpTimeError').textContent = '';
  }
  function checkDue() {
    const time = el('dpTime');
    const past = !(Date.parse(time.value + ':00+08:00') > Date.now());
    if (past && automaticDate && time.value === automaticDate) {
      tomorrow();
      return true;
    }
    el('dpTimeError').textContent = past ? '请选择晚于现在的截止时间' : '';
    return !past;
  }
  el('dpTime').oninput = () => {
    automaticDate = '';
    checkDue();
  };
  let started = false;
  el('dailyOpen').onclick = () => {
    if (started && group === el('selClass').value) return;
    return run(async () => {
      started = true;
      tomorrow();
      el('dpExclude').value = '';
      el('dpPaper').checked = false;
      await selectGroup();
    });
  };
  controls.oninput = () => {
    settings();
    clear();
  };
  controls.onchange = settings;
  function input() {
    if (!group || group !== el('selClass').value) throw Error('请先在顶部选择班级');
    if (!el('dpStudent').value) throw Error('请先选择学生');
    return {
      classId: group,
      studentId: el('dpStudent').value,
      subject: el('dpSubject').value.trim(),
      edition: el('dpEdition').value,
      difficulty: el('dpLevel').value,
      count: +el('dpCount').value,
      exclude: el('dpExclude').value.split(/[;；]/),
      batchChoices: { ...batchChoices },
      includePaper: el('dpPaper').checked,
      dueDate: el('dpTime').value + ':00+08:00',
    };
  }
  function suggest(params) {
    return run(async () => {
      if (!checkDue()) {
        clear();
        return;
      }
      const args = { ...(params || input()), dueDate: el('dpTime').value + ':00+08:00' };
      const data = await post({ ...args, action: 'suggest' });
      request = {
        ...args,
        topics: data.selected.map((t) => t.id),
        picks: data.picks.map((q) => q?.id || null),
      };
      pendingTopics = null;
      plan = data;
      show();
    });
  }
  function show() {
    page(1);
    if (!plan) return;
    notice((plan.outstanding || []).join(' · '));
    if (plan.emptyHistory) add(body, 'div', '暂无错题记录，以下按可选题数量推荐', 'hint');
    for (const r of plan.unbound || []) {
      const card = add(body, 'div', '', 'tile');
      add(card, 'strong', r.title + ' · 尚未关联学生');
      add(card, 'p', '确认后仅在本机记住关联，原报告不变。');
      button(card, '关联给当前学生 · ' + el('dpStudent').selectedOptions[0].textContent, async () => {
        let done = false;
        await run(async () => {
          await post({ ...input(), action: 'linkReport', reportId: r.id, confirm: true });
          done = true;
        });
        if (done) await suggest();
      });
    }
    if (plan.unmatched?.length) {
      const card = add(body, 'details', '', 'hint');
      add(card, 'summary', '有 ' + plan.unmatched.length + ' 题没对上，点开查看');
      for (const u of plan.unmatched)
        add(card, 'div', u.title + ' · 第' + u.number + '题 · ' + u.name + '（' + u.reason + '）');
    }
    if (plan.warning) add(body, 'small', plan.warning);
    if (plan.batches?.length) {
      const list = add(body, 'details', '', 'tile');
      const excluded = plan.batches.filter((b) => b.exclude && (b.uniqueCount ?? b.count));
      const total = excluded.reduce((n, b) => n + (b.uniqueCount ?? b.count), 0);
      add(
        list,
        'summary',
        '不用哪些卷子的题 · 已排除 ' +
          excluded.length +
          ' 份原卷，' +
          total +
          ' 题' +
          (plan.batches.some((b) => b.exclude === null) ? ' · 有批次待选择' : ' '),
      );
      for (const b of plan.batches) {
        const row = add(list, 'label');
        const c = add(row, 'input');
        c.type = 'checkbox';
        c.indeterminate = b.exclude === null;
        c.checked = b.exclude === true;
        row.append(
          b.title +
            ' · ' +
            (b.uniqueCount ?? b.count) +
            ' 题' +
            (b.uniqueCount < b.count ? '（重复题已扣除）' : ''),
        );
        function choose(value) {
          batchChoices[b.draftId] = value;
          suggest(input());
        }
        c.onchange = () => choose(c.checked);
        if (c.indeterminate) {
          add(row, 'small', '请选择是否排除');
          button(row, '可用', () => choose(false));
        }
      }
    }
    if (plan.resume)
      button(body, '恢复今日草稿的选题和截止时间', () => {
        const d = plan.resume;
        el('dpCount').value = d.count;
        el('dpTime').value = new Date(Date.parse(d.dueDate) + 8 * 3600000).toISOString().slice(0, 16);
        suggest({ ...input(), ...d });
      });
    const box = add(body, 'div', '', 'tile');
    add(box, 'h3', '选择 1–3 个知识点');
    add(box, 'small', '优先复习错题，连续两次全对后轮换。可手选跨年级知识点。');
    const choices = add(box, 'div');
    choices.style.cssText = 'max-height:205px;overflow:auto';
    const hidden = plan.topics.filter((t) => !t.available).length;
    const closed = document.createElement('details');
    add(closed, 'summary', '可选 0 题 · ' + hidden + ' 个知识点');
    for (const t of plan.topics) {
      const row = add(t.available ? choices : closed, 'label');
      const c = add(row, 'input');
      c.type = 'checkbox';
      c.value = t.id;
      c.checked = (pendingTopics || request.topics).includes(t.id);
      row.append(
        t.grade +
          ' · ' +
          t.name +
          '　' +
          (t.streak >= 2
            ? '已连续全对，建议轮换'
            : '错 ' + t.wrong + ' 题' + (t.streak ? ' · 连续全对 ' + t.streak + ' 次' : '')) +
          '　可选 ' +
          t.available +
          ' 题',
      );
      for (const source of t.sources || []) add(row, 'small', source, 'dpSource');
    }
    if (hidden) choices.append(closed);
    button(box, '按勾选重新选题', () => {
      const topics = [...choices.querySelectorAll(':checked')].map((n) => n.value);
      if (!topics.length) return notice('至少勾选一个知识点');
      suggest({ ...input(), topics });
    });
    choices.onchange = () => {
      pendingTopics = [...choices.querySelectorAll(':checked')].map((n) => n.value);
      tabs[2].disabled = true;
      body.querySelectorAll('.dpReview').forEach((b) => (b.disabled = true));
      notice('请先按勾选重新选题');
    };
    tabs[1].disabled = false;
    for (const h of plan.existing)
      add(
        body,
        'div',
        (h.status === 'draft' ? '今日已有草稿，预览一致时将继续该草稿' : '今日已布置') + ' · ' + h.title,
        'hint',
      );
    for (const message of plan.substitutions || []) add(body, 'div', message, 'hint');
    for (const g of plan.gaps)
      add(body, 'div', g.name + '，缺 ' + g.missing + ' 题。请手动选择、减少题量或补题。', 'hint');
    add(body, 'h3', plan.title);
    questions(true);
    button(body, '上一步，选学生', () => page(0));
    if (!plan.gaps.length)
      button(body, alreadyAssigned() ? '只读核对' : '核对并布置', preview, 'active dpReview').disabled =
        !!pendingTopics;
    if (pendingTopics) notice('请先按勾选重新选题');
  }
  function stem(row, q) {
    function showPictures(urls) {
      for (const url of urls || []) {
        const img = add(row, 'img', '');
        img.style.cssText = 'display:block;max-width:100%;max-height:240px;margin:6px 0';
        img.alt = '题目配图';
        img.referrerPolicy = 'no-referrer';
        img.onerror = () => img.replaceWith(document.createTextNode('配图加载失败，请核对原题'));
        img.src = url;
      }
    }
    panelFormula(add(row, 'div', ''), [q.stem, ...q.parts].join('\n'));
    showPictures(q.images);
    q.options.forEach((option, i) => {
      panelFormula(add(row, 'div', '', 'dpOption'), option);
      showPictures(q.optionImages?.[i]);
    });
    if (q.batchTitles?.length) add(row, 'small', '录入：' + q.batchTitles.join('、'));
    if (q.paper) add(row, 'small', '来源：' + q.paper);
  }
  function questions(edit) {
    plan.picks.forEach((q, i) => {
      const row = add(body, 'div', '', 'tile');
      if (edit)
        button(
          row,
          '换题',
          () => {
            if (row.querySelector('.list')) {
              row.querySelector('.list').remove();
              return;
            }
            const list = add(row, 'div', '', 'list');
            add(list, 'h4', '同知识点备选 · ' + plan.alternatives[i].length + ' 题');
            for (const alt of plan.alternatives[i]) {
              const item = add(list, 'div', '', 'choice');
              add(item, 'small', alt.difficulty + ' · ' + (alt.auto ? '自动批改' : '手动选入 · 需老师批改'));
              stem(item, alt);
              button(item, '选用这道题', () =>
                suggest({ ...request, picks: request.picks.map((x, k) => (i === k ? alt.id : x)) }),
              );
            }
          },
          'swap',
        );
      add(
        row,
        'div',
        i +
          1 +
          '　' +
          (plan.slots[i]?.name || '待补') +
          (q ? ' · ' + q.difficulty + (q.auto ? ' · 自动批改' : ' · 手动批改') : ''),
        'tag',
      );
      if (q) stem(row, q);
      else add(row, 'p', '暂无合适的自动批改题');
    });
  }
  function alreadyAssigned() {
    return plan.existing.some((h) => h.status !== 'draft');
  }
  function preview() {
    return run(async () => {
      if (!plan || plan.gaps.length) throw Error('请先生成完整的选题建议');
      if (!checkDue() || request.dueDate !== el('dpTime').value + ':00+08:00') {
        clear();
        return;
      }
      const readOnly = alreadyAssigned();
      if (!readOnly) plan = await post({ ...request, action: 'preview' });
      page(2);
      if (readOnly) notice('今天已经布置过每日练习。这里只能查看选题，不会重复布置。');
      const heading = add(body, 'h3', plan.title);
      const title = add(add(body, 'label', plan.prefix), 'input');
      title.value = plan.suffix;
      title.maxLength = 75;
      title.id = 'dpSuffix';
      const points = add(add(body, 'label', '每题分值'), 'input');
      points.type = 'number';
      points.min = 1;
      points.max = 100;
      points.value = plan.points;
      points.id = 'dpPoints';
      const total = add(body, 'small', '总分 ' + plan.points * plan.picks.length + ' 分');
      const update = button(body, '重新核对修改', () => {
        request = { ...request, titleSuffix: title.value, points: +points.value };
        preview();
      });
      update.hidden = true;
      add(
        body,
        'div',
        plan.group +
          '　/　' +
          plan.student +
          '　·　接收人数：1　·　' +
          plan.picks.length +
          ' 题\n截止 ' +
          plan.dueDate.slice(0, 16).replace('T', ' ') +
          '（北京时间）　·　提交后公布答案',
        'hint',
      );
      questions(false);
      const actions = add(body, 'div', '', 'actions');
      button(actions, '返回换题', show);
      if (readOnly) {
        title.readOnly = points.readOnly = true;
        return;
      }
      const publish = button(
        actions,
        '确认布置给这 1 名学生',
        (e) =>
          run(async () => {
            e.target.disabled = true;
            const r = await post({ action: 'publish', previewId: plan.previewId, confirm: true });
            clear();
            notice('已布置 · ' + r.title + ' · 接收人数：1');
          }),
        'active',
      );
      title.oninput = points.oninput = () => {
        publish.disabled = true;
        update.hidden = false;
        heading.textContent = plan.prefix + title.value;
        total.textContent = '总分 ' + Number(points.value) * plan.picks.length + ' 分 · 修改后请重新核对';
      };
    });
  }
  function report(preferred) {
    return run(async () => {
      const args = input();
      const { reports } = await post({ ...args, action: 'summary' });
      page(3);
      add(body, 'h3', '练习反馈');
      if (!reports.length) return notice('暂无已提交的每日练习。');
      const select = add(body, 'select');
      select.setAttribute('aria-label', '选择已提交的练习');
      reports.forEach((r) => select.add(new Option(r.title, r.id)));
      if (preferred) select.value = preferred;
      const content = add(body, 'div');
      select.onchange = () => {
        content.replaceChildren();
        notice();
        const r = reports.find((x) => x.id === select.value);
        if (!r) return notice('这份练习不在当前学科的已提交记录中，请核对。');
        const send = (action, data) =>
          post({ ...args, action, revision: r.revision, homeworkId: r.id, ...data });
        add(
          content,
          'p',
          r.complete
            ? '答对 ' + r.correct + ' / ' + r.rows.length + ' 题　·　得分 ' + r.score + ' / ' + r.total
            : '还有题目待批改，暂不能复制或导出',
          'hint',
        );
        const card = add(content, 'div', '', 'tile');
        const table = add(card, 'table');
        const header = add(table, 'tr');
        for (const t of ['题号', '情况', '学生答案', '正确答案', '知识点', '原卷同类错题'])
          add(header, 'th', t);
        for (const q of r.rows) {
          const tr = add(table, 'tr');
          for (const t of [
            q.number,
            q.right == null ? '待批改' : q.right ? '对' : '错',
            q.original || '—',
            q.answer || '—',
            q.name,
            q.related.join('、'),
          ])
            panelFormula(add(tr, 'td'), t);
          tr.className = q.right === false ? 'dpWrong' : '';
        }
        add(content, 'h3', '文字反馈');
        const text = add(content, 'textarea', r.summary, 'copy');
        let generated = r.summary;
        function refreshSummary(value) {
          if(text.value===generated && text.value!==value){
            text.value=value;
            copy.disabled=true;
          }
          generated=value;
        }
        text.setAttribute('aria-label', '修改文字反馈');
        function reminder(f) {
          const note = add(f.parentNode, 'small', '', 'dpAdvice');
          note.setAttribute('role', 'status');
          const update = () => {
            note.textContent = /粗心|已(?:经)?掌握|没看清|不认真|忘记|审题不仔细/.test(f.value)
              ? '请核实这句话是否有依据，建议只写可观察到的表现。'
              : '';
          };
          f.addEventListener('input', update);
          update();
        }
        reminder(text);
        text.oncopy = (e) => {
          if (copy.disabled) e.preventDefault();
        };
        const actions = add(content, 'div', '', 'actions');
        const image = button(actions, '一页图', () =>
          run(async () => {
            let selection;
            try {
              selection = await window.weeklyModelSelection?.();
            } catch {}
            const { draft, issues, notice: reason } = await send('feedbackDraft', { selection });
            refreshSummary(r.summary);
            editor.replaceChildren();
            add(editor, 'h3', r.allRight ? '这次全对 · 代表题' : '第 ' + r.number + ' 题讲解');
            const fields = {},
              errors = {};
            notice(reason || '');
            if (reason) add(editor, 'p', reason, 'hint');
            function field(key, title, v) {
              const f = add(add(editor, 'label', title), 'textarea', v);
              fields[key] = f;
              errors[key] = add(f.parentNode, 'small', issues[key] || '', 'dpIssue');
              f.oninput = () => {
                errors[key].textContent = '';
              };
              reminder(f);
            }
            draft.methods.forEach((m, i) => {
              const row = add(editor, 'div', '', 'dpPair');
              const before = editor.childElementCount;
              field('shortNames' + i, '第 ' + (i + 1) + ' 题短名（10 字以内）', draft.shortNames[i]);
              field('methods' + i, '核心方法', m);
              row.append(...Array.from(editor.children).slice(before));
            });
            for (const [k, title] of Object.entries({
              example: '题目要点',
              idea: '正确想法',
              contrast: r.allRight ? '复查方法' : '错在哪里（只对照作答与正确步骤）',
              observation: '学习观察',
              next: '下一次练习',
            }))
              field(k, title, draft[k]);
            const tools = add(editor, 'div', '', 'actions');
            const output = add(editor, 'div');
            async function render(confirm) {
              for (const k of ['idea', 'example', 'contrast', 'observation', 'next'])
                draft[k] = fields[k].value;
              for (const k of ['methods', 'shortNames'])
                draft[k] = draft[k].map((_, i) => fields[k + i].value);
              const { inline, checkedSummary, issues: invalid } = await send(confirm ? 'feedbackExport' : 'feedbackPreview', {
                confirm,
                draft,
              });
              output.replaceChildren();
              if (invalid) {
                for (const [key, msg] of Object.entries(invalid)) errors[key].textContent = msg;
                save.disabled = true;
                notice('请修改标出的内容，其他字段已保留。');
                fields[Object.keys(invalid)[0]].scrollIntoView({ block: 'center' });
                return;
              }
              if (confirm) {
                refreshSummary(checkedSummary);
                const link = add(output, 'a', '下载练习反馈');
                link.download = '练习反馈.png';
                link.href = inline;
              }
              const img = add(output, 'img');
              img.alt = '练习反馈一页图';
              img.src = inline;
              img.draggable = false;
              img.oncontextmenu = (e) => e.preventDefault();
              save.disabled = false;
              notice();
              output.scrollIntoView({ block: 'start' });
            }
            button(tools, '更新预览', () => run(() => render(false)));
            const save = button(tools, '已核对，确认导出', () => run(() => render(true)), 'active');
            save.disabled = true;
            editor.oninput = () => {
              refreshSummary(r.summary);
              save.disabled = true;
              output.replaceChildren();
            };
            if (!Object.keys(issues).length) await render(false);
            else {
              notice(reason || '请补全标出的内容，其他字段已保留。');
              editor.scrollIntoView({ block: 'start' });
            }
          }),
        );
        const verify = button(
          actions,
          '确认文字',
          () =>
            run(async () => {
              const checked = await send('feedbackText', { text: text.value, confirm: true });
              text.value = checked.text;
              copy.disabled = false;
              notice('已确认，可以复制。');
            }),
          'active',
        );
        const copy = button(actions, '复制文字', () =>
          run(async () => {
            await navigator.clipboard.writeText(text.value);
            notice('已复制，未自动发送。');
          }),
        );
        copy.disabled = true;
        text.oninput = () => {
          copy.disabled = true;
          notice();
        };
        image.disabled = verify.disabled = !r.complete;
        const editor = add(content, 'div', '', 'dpEditor');
      };
      select.onchange();
    });
  }
  el('dailyOpen').openFeedback = async (classId, studentId, homeworkId) => {
    if (busy) return;
    started = false;
    el('selClass').value = classId;
    el('selClass').dispatchEvent(new Event('change'));
    await el('dailyOpen').onclick();
    el('dpStudent').value = studentId;
    await report(homeworkId);
  };
  el('dpSuggest').onclick = () => (plan ? show() : suggest());
  tabs[0].onclick = () => page(0);
  tabs[1].onclick = show;
  tabs[2].onclick = preview;
  tabs[3].onclick = () => report();
}
