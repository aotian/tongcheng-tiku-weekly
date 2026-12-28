// Translate only interface metadata. Never rewrite question text, formulas or request payloads.
export function words(value) {
  const labels = {
    math: '数学',
    english: '英语',
    chinese: '语文',
    physics: '物理',
    chemistry: '化学',
    cpp: '编程',
    it: '信息科技',
    entrance: '课前',
    exit: '课末',
    in_class: '课中',
    after_class: '课后拓展',
    lesson_sidebar: '随堂练习',
    video: '视频',
    exam: '考试',
    homework: '作业',
    public: '公开',
    targeted: '定向',
    class: '全班',
    draft: '草稿',
    partial: '部分完成',
    published: '已发布',
    not_started: '还没开始',
    in_progress: '正在做',
    pending: '待处理',
    returned: '已退回',
    reset: '已重置',
    overdue: '已过截止',
    late: '逾期提交',
    deleted: '已删除',
    withdrawn: '已撤回',
    closed: '已关闭',
    archived: '已归档',
    active: '进行中',
    submitted: '已提交',
    graded: '已批改',
    running: '进行中',
    done: '已完成',
    failed: '失败',
    topicId: '课件编号',
    UUID: '编号',
    OSS: '文件存储',
    single_choice: '单选',
    multiple_choice: '多选',
    short_text: '简答',
    judge: '判断',
  };
  return String(value ?? '')
    .replace(/\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/gi, (m) => '尾号 ' + m.slice(-6))
    .replace(/\b[a-zA-Z_]+\b/g, (m) => (Object.hasOwn(labels, m) ? labels[m] : m));
}

export function setupForms() {
  const make = (tag, title) => Object.assign(document.createElement(tag), { textContent: title || '' });
  function advanced(input, label) {
    const field = input.closest('.fieldrow'),
      details = make('details');
    field.before(details);
    details.append(make('summary', '更多设置 · ' + label), field);
    return details;
  }
  $('paperSettings').querySelector('summary').after($('paperKnowledgeId').closest('.fieldrow'));
  advanced($('chatGroupId'), '群通知');
  function chooser(id, title) {
    const input = $(id),
      field = input.closest('.fieldrow'),
      box = advanced(input, '手填' + title + '编号');
    const label = make('label', title),
      select = make('select');
    label.htmlFor = select.id = id + 'Choice';
    const wrap = make('div');
    wrap.className = 'fieldrow';
    box.before(wrap);
    wrap.append(label, select, box);
    field.querySelector('label').textContent = title + '编号';
    select.onchange = () => {
      input.value = select.value;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    input.addEventListener('input', () => {
      select.value = input.value;
    });
    return select;
  }
  const plan = chooser('copyFromPlanId', '来源计划'),
    topic = chooser('lessonTopicId', '课件'),
    ref = chooser('taskRef', '关联内容'),
    review = chooser('topicReport', '已审核报告');
  function mirror(from, to, placeholder) {
    const fill = () => {
      const value = $(to.id.replace('Choice', '')).value;
      to.replaceChildren(
        new Option(placeholder, ''),
        ...[...from.options].filter((o) => o.value).map((o) => new Option(o.text, o.value)),
      );
      if (value && ![...to.options].some((o) => o.value === value))
        to.add(new Option('已手填 · 请核对', value));
      to.value = value;
    };
    fill();
    new MutationObserver(fill).observe(from, { childList: true });
    return fill;
  }
  mirror($('selPlan'), plan, '选择教学计划');
  mirror($('teacherTopicId'), topic, '可选课件');
  const video = mirror($('teacherTopicId'), ref, '选择视频课件');
  function references() {
    if ($('taskType').value === 'video') {
      video();
      ref.closest('.fieldrow').querySelector('details').hidden = false;
    } else {
      // The existing task builder only reads a reference for videos.
      ref.replaceChildren(new Option('自动使用本次新建内容', ''));
      ref.closest('.fieldrow').querySelector('details').hidden = true;
    }
  }
  $('taskType').addEventListener('change', () => {
    $('taskRef').value = '';
    references();
  });
  new MutationObserver(references).observe($('teacherTopicId'), { childList: true });

  review.add(new Option('不使用讲评报告', ''));
  new MutationObserver(async () => {
    if ($('topicCard').hidden) return;
    try {
      const items = await workbenchUI.read('/mistakes/reviews');
      review.replaceChildren(
        new Option('不使用讲评报告', ''),
        ...items
          .filter((i) => i.approvedAt)
          .map((i) => new Option(i.title + ' · ' + i.approvedAt.slice(0, 10), i.reportId)),
      );
      review.value = $('topicReport').value;
    } catch {
      review.replaceChildren(new Option('读取失败，可在更多设置中填写', ''));
    }
  }).observe($('topicCard'), { attributes: true, attributeFilter: ['hidden'] });
  $('topicStudent').addEventListener('change', () => {
    review.value = '';
  });
  const input = $('hwAssigned'),
    box = advanced(input, '补充学生编号');
  const names = make('div'),
    holder = make('div');
  holder.className = 'fieldrow';
  box.before(holder);
  holder.append(make('label', '定向学生'), names, box);
  names.className = 'names';
  const selected = () =>
    new Set(
      input.value
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    );
  const markStudents = () => {
    const ids = selected();
    for (const b of names.querySelectorAll('input')) {
      b.checked = ids.delete(b.value);
    }
    box.open = ids.size > 0;
  };
  input.addEventListener('input', markStudents);
  let sequence = 0;
  async function students() {
    const id = $('selClass').value,
      token = ++sequence;
    holder.hidden = $('hwPublishType').value !== 'targeted';
    if (holder.hidden) return;
    names.textContent = id ? '正在读取学生…' : '请在顶部选择班级';
    if (!id) return;
    try {
      const data = await api('/class-students?classId=' + encodeURIComponent(id));
      if (sequence !== token) return;
      names.replaceChildren();
      for (const s of data.students) {
        const label = make('label'),
          b = make('input');
        b.type = 'checkbox';
        b.value = s.id;
        b.onchange = () => {
          const ids = selected();
          if (b.checked) ids.add(b.value);
          else ids.delete(b.value);
          input.value = [...ids].join(',');
        };
        label.append(b, s.full_name || '未命名学生');
        names.append(label);
      }
      markStudents();
    } catch {
      if (token === sequence) names.textContent = '名单读取失败，请刷新后重试';
    }
  }
  $('hwPublishType').addEventListener('change', students);
  students();
  let previous = $('selClass').value;
  function resetClass() {
    if (previous === $('selClass').value) return;
    previous = $('selClass').value;
    input.value = '';
    $('chatGroupId').value = '';
    $('taskRef').value = '';
    $('lessonTopicId').value = '';
    $('copyFromPlanId').value = '';
    topic.value = ref.value = plan.value = '';
    students();
  }
  const title = make('h1', '本周课程');
  $('courseFields').prepend(title);
  function primary() {
    const banked = !$('topicCard').hidden;
    const check = $('paperPublishCard').style.display !== 'none';
    const active = banked
      ? $('topicPick').hidden
        ? 'topicLoad'
        : 'topicPreview'
      : check
        ? $('btnPaperExecute').disabled
          ? 'btnPaperPreview'
          : 'btnPaperExecute'
        : 'btnPaperIngest';
    for (const id of ['btnPaperIngest', 'btnPaperPreview', 'btnPaperExecute', 'topicPreview', 'topicLoad']) {
      $(id).classList.toggle('primary', active === id);
      $(id).classList.remove('secondary');
    }
    $('p0').dataset.phase = banked || active === 'btnPaperExecute' ? '3' : check ? '2' : '1';
    $('btnDryRun').className = $('btnExecute').disabled ? 'primary' : 'secondary';
    $('btnExecute').classList.toggle('primary', !$('btnExecute').disabled);
  }
  const observer = new MutationObserver(primary);
  for (const id of ['topicCard', 'topicPick', 'paperPublishCard', 'btnPaperExecute', 'btnExecute'])
    observer.observe($(id), { attributes: true, attributeFilter: ['hidden', 'style', 'disabled'] });
  primary();
  return { markStudents: students, resetClass };
}
