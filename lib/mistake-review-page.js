export const reviewStyle = `
#reports #mistakeReview{padding:0}
#mistakeReview>summary{display:none}
#reports #reviewRefresh{float:right}
#reports details:not(.tr-list)>summary{padding:6px 0;cursor:pointer;color:var(--muted)}
#reports .tr-switch{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px}
#reports .tr-switch button[aria-current]{color:var(--brand);background:var(--brand-weak);border-color:var(--brand)}
#reports .tr-grid div{background:var(--err-weak);border:0;padding:12px;border-radius:8px}
#reports .tr-grid div+div{background:var(--ok-weak)}
#reports .tr-end button:disabled{background:var(--bg);color:var(--muted);border-color:var(--line)}
#reports .tr-card{border-radius:9px}
#reports pre{white-space:pre-wrap;overflow-wrap:anywhere}
#reports .tr-image:focus-visible{outline:3px solid var(--brand)}

#mistakeReview[open]{flex:1 0 100%;min-width:0;background:var(--bg);padding:12px;border-radius:16px}
#mistakeReview[open]>summary{font-size:17px;color:var(--text);font-weight:700}
#reviewItems{max-width:850px;margin:auto;overflow-wrap:anywhere}
#reviewItems>section{margin:12px auto 30px}
.tr-head{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:18px 0 14px}
.tr-head h2{font-size:21px;flex:1 1 auto}
.tr-head span{font-weight:600;color:var(--muted)}
.tr-list>summary{font-size:15px;font-weight:650;color:var(--text);padding:10px 0}
.tr-card{background:var(--panel);padding:16px 18px;border:1px solid var(--line);border-radius:14px;margin-bottom:10px}
.tr-card h3{font-size:15px;line-height:1.65}
.tr-reason{background:var(--brand-weak);color:var(--brand);padding:5px 10px;border-radius:7px;display:inline-block;margin:8px 5px 4px 0;font-weight:600;font-size:13px}
.tr-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:10px 0}
.tr-grid div{border-left:3px solid #dc9385;padding-left:10px;white-space:pre-wrap}
.tr-grid div+div{border-color:#53a889}
.tr-card small{display:block;color:var(--muted);font-size:12px}
.tr-card .tr-image{float:right;max-width:30%;max-height:110px;margin:0 0 4px 12px}
.tr-card footer{clear:both}
.tr-card img,.tr-card canvas{max-width:100%;max-height:220px}
.tr-card canvas{touch-action:none;cursor:crosshair}
.tr-card input:checked+img{outline:3px solid #df680d}
.tr-card label{display:block;margin:6px 0}
.tr-card input{max-width:100%}
.tr-card footer,.tr-end{display:flex;align-items:center;justify-content:flex-end;gap:8px}
.tr-card footer{margin-top:8px}
.tr-end{background:var(--panel);border:1px solid var(--line);padding:12px;border-radius:12px;margin:12px 0;flex-wrap:wrap}
.tr-end span{margin-right:auto;font-size:13px}
.tr-end button{padding:10px 16px;font-size:15px}
`;
export function reviewCards(row, item, submit, showError) {
  function el(parent, tag, txt, cls) {
    const e = document.createElement(tag);
    if (txt != null) {
      if (['h3', 'strong', 'small', 'div', 'span', 'pre'].includes(tag)) panelFormula(e, txt);
      else e.textContent = txt;
    }
    if (cls) e.className = cls;
    parent.append(e);
    return e;
  }
  function fold(parent, title, open = false) {
    const d = el(parent, 'details');
    d.open = open;
    el(d, 'summary', title);
    return d;
  }
  function button(parent, label, click, primary = false) {
    const b = el(parent, 'button', label, primary ? 'primary' : '');
    b.type = 'button';
    b.onclick = () => click(b);
    return b;
  }
  function picker(card, q) {
    const area = fold(card, '补图或换图', !q.preview && q.reasons.some((p) => p.includes('原题图待核对')));
    el(area, 'small', '选图默认使用整张，拖动可框选。仅保存干净题图，避开姓名和作答。');
    const file = el(area, 'input');
    file.type = 'file';
    file.accept = 'image/*';
    const canvas = el(area, 'canvas');
    canvas.hidden = true;
    let box, start, source;
    const save = button(area, '保存题图', (b) => {
      const out = document.createElement('canvas');
      const { x, y, w, h } = box;
      out.width = w;
      out.height = h;
      out.getContext('2d').drawImage(source, x, y, w, h, 0, 0, w, h);
      submit(b, { edit: 'crop', number: q.number, crop: box, inline: out.toDataURL('image/png') });
    });
    save.disabled = true;
    function paint(x, y, w, h) {
      box = { photo: q.crop?.photo || 1, x, y, w, h };
      const ctx = canvas.getContext('2d');
      ctx.drawImage(source, 0, 0);
      ctx.strokeStyle = '#ff7700';
      ctx.lineWidth = Math.max(2, canvas.width / 180);
      ctx.strokeRect(x, y, w, h);
      save.disabled = !(w && h);
    }
    file.onchange = async () => {
      save.disabled = true;
      canvas.hidden = true;
      const f = file.files[0];
      if (!f) return;
      try {
        const image = await createImageBitmap(f);
        if (f !== file.files[0]) return image.close();
        if (image.width * image.height > 16000000) {
          image.close();
          throw Error('图片超过 1600 万像素，请先缩小');
        }
        source?.close();
        source = image;
        canvas.width = image.width;
        canvas.height = image.height;
        canvas.hidden = false;
        paint(0, 0, image.width, image.height);
      } catch (err) {
        showError(err);
      }
    };
    function pos(e) {
      const r = canvas.getBoundingClientRect();
      return ['x', 'y'].map((k, i) => {
        const dim = i ? 'height' : 'width';
        return Math.max(
          0,
          Math.min(canvas[dim], Math.round(((e[i ? 'clientY' : 'clientX'] - r[k]) * canvas[dim]) / r[dim])),
        );
      });
    }
    canvas.tabIndex = 0;
    const hint = '方向键移动选框，按住 Shift 加方向键调整大小，按 Home 恢复整图';
    canvas.setAttribute('aria-label', hint);
    canvas.title = hint;
    canvas.onkeydown = (e) => {
      if (!box || start) return;
      if (e.key === 'Home') {
        e.preventDefault();
        paint(0, 0, canvas.width, canvas.height);
        return;
      }
      const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!delta) return;
      e.preventDefault();
      const { x, y, w, h } = box;
      const [dx, dy] = delta.map((n) => n * (e.altKey ? 1 : 8));
      if (e.shiftKey)
        paint(
          x,
          y,
          Math.max(1, Math.min(canvas.width - x, w + dx)),
          Math.max(1, Math.min(canvas.height - y, h + dy)),
        );
      else
        paint(
          Math.max(0, Math.min(canvas.width - w, x + dx)),
          Math.max(0, Math.min(canvas.height - h, y + dy)),
          w,
          h,
        );
    };
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId);
      start = pos(e);
    };
    canvas.onpointermove = (e) => {
      if (!start) return;
      const [a, b] = start,
        [x, y] = pos(e);
      paint(Math.min(a, x), Math.min(b, y), Math.abs(x - a), Math.abs(y - b));
    };
    canvas.onpointerup = canvas.onpointercancel = () => {
      if (!box.w || !box.h) paint(0, 0, canvas.width, canvas.height);
      start = null;
    };
  }
  const manual = item.groups.filter((q) => q.reasons.length),
    automatic = item.groups.filter((q) => !q.reasons.length);
  const remaining = manual.filter((g) => !g.done);
  const head = el(row, 'div', null, 'tr-head');
  el(head, 'h2', item.title || '错题审核');
  el(
    head,
    'span',
    '共 ' + item.crops.length + ' 题　错 ' + item.groups.filter((q) => q.verdict === '错').length + ' 题',
  );
  if (item.papers?.length && !item.approvedAt) {
    const label = el(row, 'label', '本班原卷 ');
    const select = el(label, 'select');
    el(select, 'option', '选择录入批次，自动补图并复核').value = '';
    for (const p of item.papers) {
      const opt = el(
        select,
        'option',
        (p.title || '未命名') + ' · ' + p.count + ' 题 · ' + p.draftId.slice(-6),
      );
      opt.value = p.draftId;
      opt.selected = p.draftId === item.draftId;
    }
    select.onchange = () => {
      if (select.value) submit(select, { edit: 'paper', draftId: select.value });
    };
  }
  if (item.modelWarning) {
    const notice = el(row, 'p', item.modelWarning);
    notice.setAttribute('role', 'alert');
    notice.className = 'pill warn';
  } else if (item.visionBlocked?.length)
    el(
      row,
      'p',
      '当前模型看不了图，影响 ' + item.visionBlocked.length + ' 题：' + item.visionBlocked.join('、'),
    );
  const manualBox = fold(row, '需要你看 · ' + remaining.length, true);
  const autoBox = fold(row, '已自动核对 · ' + automatic.length);
  manualBox.className = autoBox.className = 'tr-list';
  if (!remaining.length)
    el(manualBox, 'small', item.approvedAt ? '本份报告已审核' : '疑问已处理，可以整份审核。');
  const doneBox =
    manual.length > remaining.length
      ? fold(manualBox, '已看过 · ' + (manual.length - remaining.length))
      : null;
  // Preserve every editor and its listeners while paging between questions.
  const buckets = [manualBox, autoBox, doneBox].filter(Boolean);
  const switches = new Map(buckets.map((d) => [d, el(d, 'div', null, 'tr-switch')]));
  function choose(box, card, tab) {
    for (const article of box.querySelectorAll(':scope > article')) article.hidden = article !== card;
    for (const b of switches.get(box).children) {
      if (b === tab) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    }
  }
  for (const box of buckets)
    box.addEventListener('toggle', () => {
      if (!box.open) return;
      if (box === autoBox) manualBox.open = false;
      else autoBox.open = false;
      if (box !== autoBox) {
        const done = !!doneBox?.open;
        switches.get(manualBox).hidden = done;
        for (const article of manualBox.querySelectorAll(':scope > article'))
          article.hidden = done || !article.dataset.active;
      }
    });
  for (const q of item.groups) {
    const card = el(!q.reasons.length ? autoBox : q.done ? doneBox : manualBox, 'article', null, 'tr-card');
    const box = card.parentNode;
    const pickerRow = switches.get(box);
    const tab = button(pickerRow, q.number || '整卷', () => {
      choose(box, card, tab);
      if (box === manualBox) {
        for (const article of box.querySelectorAll(':scope > article')) delete article.dataset.active;
        card.dataset.active = 'yes';
      }
    });
    if (pickerRow.childElementCount === 1) {
      choose(box, card, tab);
      card.dataset.active = 'yes';
    } else card.hidden = true;
    const media = item.crops.find((v) => v.number === q.number);
    el(card, 'h3', q.number ? '第 ' + q.number + ' 题　' + q.stem : '整卷核对');
    for (const reason of q.reasons)
      el(card, 'span', reason.replace('第' + q.number + '题', '').replace(/^：/, ''), 'tr-reason');
    const conflict =
      !q.answerResolved && q.second && q.reasons.includes('第' + q.number + '题：两次验算不一致');
    if (media) {
      if (media.preview) {
        const image = el(card, 'img', null, 'tr-image');
        image.src = media.preview;
        image.alt = '原题图';
        image.title = '点击查看大图';
        image.style.cursor = 'zoom-in';
        image.tabIndex = 0;
        image.setAttribute('role', 'button');
        image.onkeydown = (e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            image.click();
          }
        };
        image.onclick = () => image.classList.toggle('tr-image');
      }
      const grid = el(card, 'div', null, 'tr-grid');
      for (const [label, value] of [
        ['学生答案', q.original],
        [
          conflict && !q.done ? '正确答案（待选）' : '正确答案',
          conflict && !q.done ? q.first.answer + '　或　' + q.second.answer : q.answer,
        ],
      ]) {
        const d = el(grid, 'div');
        el(d, 'small', label);
        el(d, 'strong', value || '待核实');
      }
      if (q.redMark || q.redAnswer || q.score != null)
        el(
          card,
          'small',
          [
            q.redMark && '红笔 ' + q.redMark,
            q.redAnswer && '红笔答案 ' + q.redAnswer,
            q.score != null && '得分 ' + q.score + ' / ' + (q.points || '—'),
          ]
            .filter(Boolean)
            .join('　'),
        );
      if (q.location) el(card, 'small', (q.causes?.join('、') || '错误位置') + ' · ' + q.location);
      if (q.basis) el(card, 'small', q.basis);
      if (q.steps?.length) {
        const steps = fold(card, q.needsUpdate ? '原解法 · 需更新' : '查看解法');
        for (const step of q.steps) el(steps, 'div', step);
      }
      if (q.first) {
        const evidence = fold(card, '查看验算依据');
        for (const [label, result] of [
          ['首次', q.first],
          ['复核', q.second],
          ['第三次', q.third],
        ]) {
          if (result) el(evidence, 'div', label + '：' + result.answer + ' · ' + result.verification);
        }
        if (!q.second) el(evidence, 'small', '未取得独立验算结果');
      }
      for (const src of (media.diagrams || []).filter(Boolean)) el(card, 'img').src = src;
      if (q.verdict === '错') picker(card, { ...media, reasons: q.reasons });
    }
    if (q.done) {
      if (media) button(card, '要改', (b) => submit(b, { edit: 'reopen', number: q.number }));
      continue;
    }
    const payload = { number: q.number, group: q.reasons[0] },
      edit = el(card, 'div');
    edit.hidden = true;
    const fields = {};
    function field(name, label, value) {
      const wrap = el(edit, 'label', label),
        input = el(wrap, 'textarea');
      input.value = value || '';
      fields[name] = input;
    }
    if (media) {
      field('original', '学生答案', q.original);
      field('answer', '正确答案', q.answer);
      field('verification', '修改答案时填写验算依据');
      if (q.location) {
        field('location', '错在', q.location);
        field('steps', '解法（每行一步）', (q.steps || []).join('\n'));
      }
    }
    if (q.needsUpdate) {
      edit.hidden = false;
      payload.update = true;
      payload.causes = [];
      el(edit, 'strong', '需更新：请重写解法和错误位置，并重新选择错因');
      for (const cause of item.causeOptions) {
        const wrap = el(edit, 'label'),
          box = el(wrap, 'input');
        box.type = 'checkbox';
        wrap.append(cause);
        box.onchange = () =>
          (payload.causes = box.checked
            ? [...payload.causes, cause]
            : payload.causes.filter((v) => v !== cause));
      }
    }
    field('note', '核对备注');
    function select(title, options, change) {
      const s = el(card, 'select');
      s.add(new Option(title, ''));
      for (const v of options) s.add(new Option(v, v));
      s.onchange = () => change(s.value);
    }
    const choices = q.reasons.map((p) => item.topicChoices[p]).find(Boolean);
    if (choices && !choices.selected)
      select('请选择知识点', [...new Set([choices.proposal, ...choices.nodes])], (v) => (payload.choice = v));
    if (conflict) {
      el(card, 'strong', '首次 ' + q.first.answer + '　复核 ' + q.second.answer);
      for (const result of [q.first, q.second]) {
        const label = el(card, 'label'),
          radio = el(label, 'input');
        radio.type = 'radio';
        radio.name = item.reportId + ':answer:' + q.number;
        el(label, 'span', ' 采用 ' + result.answer + ' · ' + result.verification);
        radio.onchange = () => {
          fields.answer.value = payload.answer = result.answer;
          fields.verification.value = payload.verification = result.verification;
        };
      }
      fields.answer.value = '';
    }
    if (!media?.preview)
      q.choices?.forEach((src, i) => {
        const label = el(card, 'label'),
          radio = el(label, 'input');
        radio.type = 'radio';
        radio.name = item.reportId + ':' + q.number;
        radio.onchange = () => submit(radio, { edit: 'figure', number: q.number, image: i });
        el(label, 'img').src = src;
      });
    const footer = el(card, 'footer');
    button(footer, '要改', () => {
      edit.hidden = q.needsUpdate ? false : !edit.hidden;
    });
    button(
      footer,
      '没问题',
      (b) => {
        const changes = edit.hidden
          ? {}
          : Object.fromEntries(
              Object.entries(fields).map(([k, f]) => [k, k === 'steps' ? f.value.split('\n') : f.value]),
            );
        submit(b, { ...payload, ...changes });
      },
      true,
    );
  }
  el(fold(row, '教师版全文'), 'pre', item.detail);
  const note = fold(row, '老师寄语'),
    text = el(note, 'textarea');
  text.value = item.teacherNote;
  button(note, '保存老师寄语', (b) => submit(b, { edit: 'teacherNote', note: text.value }));
  const end = el(row, 'div', null, 'tr-end');
  el(
    end,
    'span',
    remaining.length
      ? '还有 ' + remaining.length + ' 处需要核对'
      : '人工核对 ' + manual.filter((g) => g.number).length + ' 题 · 自动核对 ' + automatic.length + ' 题',
  );
  button(
    end,
    item.approvedAt ? '已整份审核' : '全部看完，审核通过',
    (b) => submit(b, { approve: true }),
    !remaining.length,
  ).disabled = !!item.approvedAt || !!item.pending.length || !!remaining.length;
}
