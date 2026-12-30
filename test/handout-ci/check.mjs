import assert from 'node:assert/strict';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readFile } from 'node:fs/promises';
export async function checkPdf(path) {
  const pdf = await getDocument({
    data: new Uint8Array(await readFile(path)),
    isEvalSupported: false,
    useSystemFonts: false,
  }).promise;
  try {
    assert.equal(pdf.numPages, 1);
    const page = await pdf.getPage(1);
    const box = page.getViewport({ scale: 1 });
    assert.ok(Math.abs(box.width - 595) < 2 && Math.abs(box.height - 842) < 2);
    const { items } = await page.getTextContent();
    const text = items
      .map((t) => t.str)
      .join('')
      .replace(/\s/g, '')
      .normalize('NFKC')
      .replaceAll('⻚', '页');
    assert.match(text, /令纵坐标为零/);
    assert.match(text, /第1页\/共1页/);
    assert.match(text, /3x=6,x=63=2/);
    assert.doesNotMatch(text, /\$|\\frac|�/);
    const six = items.find(
      (t) =>
        t.str.trim() === '6' &&
        items.some(
          (v) =>
            v.str.trim() === '3' &&
            Math.abs(v.transform[4] - t.transform[4]) < 3 &&
            t.transform[5] - v.transform[5] > 4 &&
            t.transform[5] - v.transform[5] < 22,
        ),
    );
    assert.ok(six, '分子 6 与分母 3 必须在 PDF 中上下堆叠');
    console.log(
      process.platform,
      'A4',
      pdf.numPages,
      '页，中文和分式 6/3 已验证',
    );
  } finally {
    await pdf.destroy();
  }
}
