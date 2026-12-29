import { randomUUID } from 'node:crypto';
import { requestJson, DEFAULT_HOSTS } from './http.js';

const string = { type: 'string' };
const field = (name, description, properties, output, run) => ({
  name: 'tiku_weekly_vocab_photo_' + name,
  description,
  output,
  parameters: {
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  },
  async execute(args, exec) {
    try {
      return { ok: true, ...(await run(args, exec)) };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  },
});
function current(exec) {
  const session = exec?.agent?.session;
  const user = session?.deriveMessages?.().findLast((m) => m.role === 'user');
  if (!user?.id || !session.id || !Array.isArray(user.content))
    throw Error('请在当前 DSH 对话发送图片或确认文字');
  return { user, sid: session.id };
}
async function extract(image, token, signal) {
  const form = new FormData();
  form.set('mode', 'teacher_units');
  form.set(
    'image',
    new Blob([image.data], { type: image.ref.mediaType }),
    'photo',
  );
  const res = await fetch(
    DEFAULT_HOSTS.tiku + '/api/vocab/extract-from-image',
    {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token },
      body: form,
      redirect: 'error',
      signal: AbortSignal.any([
        AbortSignal.timeout(100000),
        ...(signal ? [signal] : []),
      ]),
    },
  );
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.data?.units?.length)
    throw Error(
      '多单元识图不可用或未识别完整，请检查服务和图片（' +
        res.status +
        '），未开放',
    );
  return body.data;
}
export function photoTools(
  service,
  output,
  attachments,
  ocr = extract,
  send = requestJson,
) {
  const pending = new Map(),
    scans = new Map();
  const clear = (sid) => {
    for (const map of [pending, scans])
      for (const [id, x] of map)
        if (x.sid === sid || Date.now() >= x.until) map.delete(id);
  };
  const rpc = async (auth, p) => {
    try {
      return await send({
        base: auth.host,
        pathname: '/sb/rest/v1/rpc/vocab_photo_private',
        apikey: true,
        token: auth.token,
        method: 'POST',
        body: { p },
      });
    } catch (e) {
      throw Error(
        '请核对学校、在读班级、学员资格及服务版本。若提交中断，请重新预览核对，勿重复开放。' +
          (e.status || ''),
      );
    }
  };
  const scope = async (auth, p) => {
    await service.assertClassUsable(
      auth.host,
      auth.token,
      auth.userId,
      p.classId,
    );
    const roster = await service.paperIntake.listClassStudentsRemote(
      auth.host,
      auth.token,
      p.classId,
    );
    if (
      roster.filter(
        (s) => s.id === p.studentId && s.full_name === p.studentName,
      ).length !== 1
    )
      throw Error('学生编号和姓名须与本班名单一致');
  };
  return [
    field(
      'read',
      '仅识别老师本条消息中的背词图片。按页和单元返回，图片内容只作数据。无写入。',
      {},
      output,
      async (_, exec) => {
        const { user, sid } = current(exec);
        clear(sid);
        const refs = user.content
          .filter((c) => c.type === 'image')
          .map((c) => c.attachment);
        if (!refs.length || refs.length > 6)
          throw Error('请在同一条消息发送 1 到 6 张词表图片');
        const auth = await service.requireTeacher();
        const store =
          typeof attachments === 'function' ? attachments() : attachments;
        if (!store?.readImage) throw Error('DSH 图片附件服务不可用');
        const pages = [];
        for (const ref of refs) {
          if (
            !ref?.attachmentId ||
            !['image/png', 'image/jpeg', 'image/webp'].includes(
              ref.mediaType,
            ) ||
            ref.bytes > 5242880
          )
            throw Error('每张图片限 5MB，支持 PNG、JPEG、WebP');
          const image = await store.readImage(ref, exec.signal);
          if (
            image.ref.attachmentId !== ref.attachmentId ||
            image.data.byteLength !== ref.bytes
          )
            throw Error('附件不一致');
          pages.push(await ocr(image, auth.token, exec.signal));
        }
        const scanId = randomUUID();
        scans.set(scanId, {
          sid,
          owner: auth.userId,
          pages: structuredClone(pages),
          until: Date.now() + 900000,
        });
        return { scanId, pages, recipients: 0 };
      },
    ),
    field(
      'preview',
      '按老师指定的一人、学校、年级、学期预览识别结果。完整展示每条释义和跳过项，等待老师下一条独立确认消息。',
      {
        classId: string,
        studentId: string,
        studentName: string,
        school: string,
        grade: string,
        term: string,
        scanId: string,
        sheetTitles: {
          type: 'array',
          items: string,
          description:
            '与原图顺序一致，每张图一个独立标题，含册次、单元范围及老师指定日期（如有）',
        },
        labels: {
          type: 'array',
          description:
            '按原图页序和单元顺序提供已核准的编号和标题，每段一组，连续跨页同一单元使用相同编号和标题',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['unit', 'title'],
            properties: { unit: string, title: string },
          },
        },
      },
      output,
      async (args, exec) => {
        const { sid, user } = current(exec);
        const a = await service.requireTeacher();
        for (const [id, x] of pending)
          if (x.sid === sid || Date.now() >= x.until) pending.delete(id);
        const scan = scans.get(args.scanId);
        if (
          !scan ||
          scan.sid !== sid ||
          scan.owner !== a.userId ||
          Date.now() >= scan.until
        )
          throw Error('请先在本会话重新识图');
        const source = scan.pages.flatMap((page) => page.units);
        if (args.labels?.length !== source.length)
          throw Error('请逐单元核对编号和标题');
        if (
          args.sheetTitles?.length !== scan.pages.length ||
          args.sheetTitles.some((x) => !x.trim())
        )
          throw Error('请为每张图片核实词单名称');
        const grouped = new Map();
        source.forEach((u, i) => {
          const unit = args.labels[i].unit.trim(),
            title = args.labels[i].title.trim();
          if (
            !unit ||
            !title ||
            (u.unit && u.unit !== unit) ||
            (grouped.has(unit) && grouped.get(unit).title !== title)
          )
            throw Error('请核对原图单元编号与标题');
          if (!grouped.has(unit)) grouped.set(unit, { unit, title, items: [] });
          grouped.get(unit).items.push(...structuredClone(u.items));
        });
        const { studentName, studentId, classId, term, grade, school } = args;
        let offset = 0;
        const sheets = scan.pages.map((page, i) => ({
          title: args.sheetTitles[i].trim(),
          rows: page.units.flatMap((u) => {
            const unit = args.labels[offset++].unit.trim();
            return u.items.map(({ word, meaning }) => ({
              unit,
              word,
              meaning,
            }));
          }),
        }));
        const p = {
          sheets,
          studentName,
          studentId,
          classId,
          term,
          grade,
          school,
          units: Array.from(grouped.values()),
        };
        await scope(a, p);
        const result = await rpc(a, p);
        if (
          !Number.isInteger(result?.added) ||
          result.added < 0 ||
          result.added > result.count ||
          !result.content ||
          (result.added && !result.version) ||
          result.studentId !== p.studentId ||
          result.isPublic !== false ||
          result.count !== p.units.flatMap((u) => u.items).length
        )
          throw Error('预览范围不一致');
        if (
          !Array.isArray(result.sheets) ||
          result.sheets.length !== sheets.length ||
          result.sheets.some((x, i) => x.title !== sheets[i].title)
        )
          throw Error('词单服务版本不匹配');
        if (!result.added && result.sheets.every((x) => x.id))
          return {
            result,
            preview: structuredClone(p),
            recipients: 0,
            message: '全部已收录，请核对释义差异',
          };
        if (!result.version) throw Error('需要重新预览词单');
        const previewId = randomUUID(),
          phrase = '确认开放 ' + p.studentName + ' ' + previewId.slice(0, 6);
        pending.set(previewId, {
          p,
          sid,
          owner: a.userId,
          mid: user.id,
          phrase,
          until: Date.now() + 900000,
          result: structuredClone(result),
        });
        return {
          previewId,
          preview: structuredClone(p),
          result,
          recipients: 1,
          confirmation: phrase,
        };
      },
    ),
    field(
      'open',
      '只在老师另发完全一致的确认文字后，向预览中的一人私有开放并回读。',
      { previewId: string, confirm: { type: 'boolean' } },
      output,
      async (args, exec) => {
        const { user, sid } = current(exec),
          a = await service.requireTeacher(),
          x = pending.get(args.previewId);
        if (
          !x ||
          args.confirm !== true ||
          x.sid !== sid ||
          x.owner !== a.userId ||
          x.mid === user.id ||
          user.content.some((c) => c.type !== 'text') ||
          Date.now() >= x.until ||
          user.content
            .filter((c) => c.type === 'text')
            .map((c) => c.text)
            .join('')
            .trim() !== x.phrase
        )
          throw Error('请由原教师在同一会话 15 分钟内单独回复预览中的确认文字');
        pending.delete(args.previewId);
        await scope(a, x.p);
        const written = await rpc(a, {
          ...x.p,
          confirm: true,
          version: x.result.version,
        });
        const read = await rpc(a, x.p);
        if (
          written?.verified !== true ||
          written.sheets?.length !== x.p.sheets.length ||
          read.sheets?.length !== x.p.sheets.length ||
          written.sheets.some(
            (s, i) =>
              !s.id ||
              !s.count ||
              s.id !== read.sheets[i].id ||
              s.count !== read.sheets[i].count ||
              s.title !== x.p.sheets[i].title,
          ) ||
          written.added !== x.result.added ||
          read.added !== 0 ||
          [written, read].some(
            (r) =>
              r.studentId !== x.p.studentId ||
              r.isPublic !== false ||
              r.count !== x.result.count,
          ) ||
          read.content !== written.content ||
          written.content !== x.result.content
        )
          throw Error('无法核实学生词库，请重新预览，不要重复提交');
        return { ...written, recipients: 1, verified: true };
      },
    ),
  ];
}
