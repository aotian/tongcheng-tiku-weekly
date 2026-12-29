import test from 'node:test';
import assert from 'node:assert/strict';
import { photoTools } from '../lib/vocab-photo.js';

test('照片仅来自当前消息，校验学生和确认人，私有开放后回读，禁止重放', async () => {
  let userId = 't',
    writes = 0,
    studentName = '学生';
  const service = {
    requireTeacher: async () => ({ userId }),
    assertClassUsable: async () => {},
    paperIntake: {
      listClassStudentsRemote: async () => [
        { id: 's', full_name: studentName },
      ],
    },
  };
  let user = { id: '1', role: 'user', content: [] };
  const session = { id: 'a', deriveMessages: () => [user] },
    exec = { agent: { session } };
  const [read, preview, open] = photoTools(
    service,
    {},
    () => ({ readImage: (ref) => ({ ref, data: new Uint8Array(4) }) }),
    async () => ({
      units: [
        {
          unit: 'U1',
          title: 'Jobs',
          items: [
            {
              word: 'police officer',
              meaning: '警察',
              kind: 'phrase',
              inferred: true,
            },
          ],
        },
      ],
    }),
    async ({ body: { p } }) => {
      assert.equal(p.units[0].items[0].meaning, '警察');
      const added = writes ? 0 : 1;
      if (p.confirm) {
        assert.equal(p.version, 'receipt');
        writes++;
      }
      return {
        sheets: p.sheets.map((s, i) => ({
          title: s.title,
          count: 1,
          id: writes ? String(i) : null,
        })),
        version: 'receipt',
        studentId: 's',
        count: 2,
        added,
        isPublic: false,
        verified: !!p.confirm,
        content: 'hash',
      };
    },
  );
  const no = async (tool, args = {}) =>
    assert.equal((await tool.execute(args, exec)).ok, false);
  await no(read);
  user.content = ['a', 'b'].map((attachmentId) => ({
    type: 'image',
    attachment: { attachmentId, mediaType: 'image/png', bytes: 4 },
  }));
  const scan = await read.execute({}, exec);
  const p = {
    classId: 'c',
    studentName,
    studentId: 's',
    sheetTitles: ['上周', '本周'],
    scanId: scan.scanId,
    school: '学校',
    term: '3A',
    grade: '三年级',
    labels: scan.pages.map(() => ({ unit: 'U1', title: 'Jobs' })),
  };
  await no(preview, { ...p, labels: [] });
  await no(preview, { ...p, studentId: 'x' });
  const a = await preview.execute(p, exec);
  assert.equal(a.preview.units[0].items.length, 2);
  a.preview.units[0].items[0].meaning = '篡改';
  const args = { previewId: a.previewId, confirm: true };
  await no(open, args);
  user = { id: '2', role: 'user', content: [{ type: 'text', text: '确认' }] };
  await no(open, args);
  user.content[0].text = a.confirmation;
  session.id = 'foreign';
  await no(open, args);
  session.id = 'a';
  userId = 'other';
  await no(open, args);
  userId = 't';
  await no(open, { ...args, confirm: false });
  assert.equal(writes, 0);
  assert.equal((await open.execute(args, exec)).verified, true);
  await no(open, args);
  assert.equal((await preview.execute(p, exec)).recipients, 0);
  assert.equal(writes, 1);
});
