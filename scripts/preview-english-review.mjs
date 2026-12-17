// Local preview only. No teacher session, draft storage, or upload.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { generatePair } from '../lib/courseware-v2.js';

const [, , file, dir] = process.argv;
if (!file || !dir) throw new Error('用法：node scripts/preview-english-review.mjs 输入.json 新目录');
const input = JSON.parse(readFileSync(file, 'utf8'));
if (input.preset !== 'eng' || input.lessonKind !== 'unit_review') throw new Error('仅支持英语单元复习课');
const result = await generatePair({...input,previewAudio:true});
const folder = resolve(dir);
mkdirSync(folder); // Deliberately refuse to overwrite a previous preview.
writeFileSync(join(folder, 'student.html'), result.studentHtml);
writeFileSync(join(folder, 'teacher.html'), result.teacherHtml);
if (result.suggestedBinding) {
  writeFileSync(join(folder, 'suggested-binding.json'), JSON.stringify(result.suggestedBinding, null, 2));
}
console.log('学生版', result.studentSlideCount, '页，教师版', result.teacherSlideCount, '页。输出到', folder);
for (const warning of result.warnings) console.warn(warning);
