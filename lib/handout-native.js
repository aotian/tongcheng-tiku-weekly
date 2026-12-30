import { scan, diagramBand } from './handout-vision.js';
// Offline renderer for DSH hosts. Use the existing approved template with Chromium paged media.
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join, win32 } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import nj from '../assets/handout/vendor/nunjucks.cjs';
import validate from '../assets/handout/vendor/validate.cjs';
import { math, rich, checkArithmetic } from './handout-math.js';
const root = fileURLToPath(new URL('../assets/handout/', import.meta.url));
export function engines(platform = process.platform, env = process.env) {
  if (platform === 'win32')
    return [
      ...new Set(
        [
          env.ProgramFiles,
          env['ProgramFiles(x86)'],
          env.ProgramW6432,
          env.LOCALAPPDATA,
        ]
          .filter(Boolean)
          .flatMap((p) => [
            win32.join(p, 'Microsoft/Edge/Application/msedge.exe'),
            win32.join(p, 'Google/Chrome/Application/chrome.exe'),
          ]),
      ),
    ];
  if (platform === 'darwin')
    return ['/Applications', join(env.HOME || '/', 'Applications')].flatMap(
      (p) =>
        ['Google Chrome', 'Microsoft Edge', 'Chromium', 'Brave Browser'].map(
          (n) => join(p, n + '.app', 'Contents/MacOS', n),
        ),
    );
  return [
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/microsoft-edge',
  ];
}
export const browser = () => engines().find((p) => existsSync(p));
const load = (name) => readFile(join(root, name), 'utf8');
function check(ok, msg) {
  if (!ok) throw Error(msg);
}
async function chrome(exe, cwd, signal, options, input) {
  const { stdout } = await promisify(execFile)(
    exe,
    [
      '--headless',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-extensions',
      '--user-data-dir=' + join(cwd, 'profile'),
      ...options,
      pathToFileURL(join(cwd, input)).href,
    ],
    {
      cwd,
      env: Object.fromEntries(
        Object.entries(process.env).filter(([k]) =>
          /^(HOME|PATH|USERPROFILE|SystemRoot|WINDIR|TMP|TEMP|TMPDIR|LANG|LOCALAPPDATA|APPDATA|PROGRAMFILES|PROGRAMFILES\(X86\)|ProgramData|SystemDrive|ComSpec|DISPLAY|XDG_RUNTIME_DIR)$/i.test(
            k,
          ),
        ),
      ),
      windowsHide: true,
      timeout: 45000,
      maxBuffer: 50 * 1024 * 1024,
      signal,
    },
  );
  return stdout;
}
// Executed in a private, offline file, never included in the student document.
async function processImages({ sources, regions }) {
  const pics = await Promise.all(
    sources.map(async (src) => {
      const im = new Image();
      await new Promise((ok, fail) => {
        im.onload = ok;
        im.onerror = fail;
        im.src = src;
      });
      if (im.naturalWidth * im.naturalHeight > 30000000) throw Error('size');
      return im;
    }),
  );
  const sizes = pics.map((im) => [im.naturalWidth, im.naturalHeight]);
  const images = regions.map(({ photo, crop: [x, y, w, h] }) => {
    const im = pics[photo - 1],
      canvas = document.createElement('canvas');
    if (!im || x + w > im.naturalWidth || y + h > im.naturalHeight)
      throw Error('bounds');
    canvas.width = w;
    canvas.height = h;
    const c = canvas.getContext('2d');
    c.drawImage(im, x, y, w, h, 0, 0, w, h);
    const uri = canvas.toDataURL('image/png'),
      pixels = c.getImageData(0, 0, w, h),
      a = pixels.data,
      hist = new Uint32Array(256);
    for (let i = 0; i < a.length; i += 4)
      hist[
        (a[i] = Math.round(a[i] * 0.299 + a[i + 1] * 0.587 + a[i + 2] * 0.114))
      ]++;
    let lo = 0,
      hi = 255,
      n = 0;
    while ((n += hist[lo]) <= w * h * 0.005) lo++;
    n = 0;
    while ((n += hist[hi]) <= w * h * 0.005) hi--;
    for (let i = 0; i < a.length; i += 4)
      a[i] =
        a[i + 1] =
        a[i + 2] =
          hi - lo >= 85 ? ((a[i] - lo) * 255) / (hi - lo) : a[i];
    c.putImageData(pixels, 0, 0);
    return { uri, gray: canvas.toDataURL('image/png'), width: w, height: h };
  });
  let scene = null,
    diagram = null;
  if (!regions.length && pics.length === 1) {
    const [w, h] = sizes[0];
    if (w * h <= 6000000 && w >= 450 && h >= 500) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.drawImage(pics[0], 0, 0);
      const data = ctx.getImageData(0, 0, w, h).data;
      const gray = new Uint8Array(w * h);
      for (let i = 0; i < gray.length; i++) gray[i] = data[i * 4 + 1];
      scene = scan(gray, w, h);
      diagram = diagramBand(gray, w, h);
      if (scene?.pins) {
        // Adjacent question text and the instrument detail. Never used as the source for printing.
        const [face, board] = scene.crops;
        const tail = board[1] + board[3];
        scene.details = [
          [0, tail, w, Math.min(Math.round(w * 0.19), h - tail)],
          face,
          board,
        ]
          .filter((r) => r[3] > 0)
          .map(([x, y, a, b]) => {
            const dest = document.createElement('canvas'),
              z = Math.min(3, 1600 / a);
            dest.width = Math.round(a * z);
            dest.height = Math.round(b * z);
            const dx = dest.getContext('2d');
            dx.filter = 'contrast(150%)';
            dx.drawImage(c, x, y, a, b, 0, 0, dest.width, dest.height);
            return dest.toDataURL('image/jpeg', 0.95).split(',')[1];
          });
      }
    }
  }
  document.body.textContent = JSON.stringify({ sizes, images, scene, diagram });
}
async function canvas(rt, cwd, count, regions, signal) {
  const sources = await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const buf = await readFile(join(cwd, 'input-' + (i + 1)));
      const ext =
        buf.subarray(1, 4).toString() === 'PNG'
          ? 'png'
          : buf[0] === 255 && buf[1] === 216
            ? 'jpeg'
            : buf.subarray(8, 12).toString() === 'WEBP'
              ? 'webp'
              : null;
      check(ext, '图片格式错误');
      return 'data:image/' + ext + ';base64,' + buf.toString('base64');
    }),
  );
  const data = JSON.stringify({ sources, regions }).replaceAll('<', '\\u003c');
  await writeFile(
    join(cwd, 'crop.html'),
    '<meta charset=utf-8><body><script>const scan=' +
      scan.toString() +
      ';const diagramBand=' +
      diagramBand.toString() +
      ';(' +
      processImages.toString() +
      ')(' +
      data +
      ')</script>',
    { mode: 0o600 },
  );
  const out = await chrome(
    rt.browser,
    cwd,
    signal,
    ['--dump-dom', '--virtual-time-budget=8000'],
    'crop.html',
  );
  const result = out.match(/<body>(\{"sizes".*?\})<\/body>/s);
  check(result, '照片无法解码或尺寸超限');
  return JSON.parse(result[1]);
}
function overlay(b, photo, [x, y, w, h]) {
  const ends = [],
    o = b.overlay;
  if (!o) return ends;
  check(
    b.guide &&
      !o.dots &&
      o.paths.length === o.markers.length &&
      o.paths.length === b.guide.items.length,
    '标注编号与说明不符',
  );
  const dots = new Map();
  const inside = ([a, z]) =>
    Number.isFinite(a) &&
    Number.isFinite(z) &&
    a >= 0 &&
    z >= 0 &&
    a <= w &&
    z <= h;
  for (const marker of o.markers) check(inside(marker), '编号超出裁剪范围');
  for (const d of o.paths) {
    check(
      typeof d === 'string' && d.length <= 1000 && /^M[-+., 0-9LCQ]+$/.test(d),
      '标注路径语法无效',
    );
    const tokens = d.match(/[MLCQ]|[-+]?(?:\d+\.?\d*|\.\d+)/g);
    let i = 0,
      start,
      end;
    while (i < tokens.length) {
      const cmd = tokens[i++],
        n = { M: 1, L: 1, Q: 2, C: 3 }[cmd];
      check(n && (cmd === 'M') === !start, '每个编号只允许一条连续路径');
      for (let j = 0; j < n; j++) {
        end = [Number(tokens[i++]), Number(tokens[i++])];
        check(inside(end), '补线超出裁剪范围');
        start ??= end;
      }
    }
    check(
      Math.hypot(start[0] - end[0], start[1] - end[1]) >= 2,
      '标注端点重合',
    );
    ends.push([start, end].map(([a, z]) => [a + x, z + y]));
    for (const pt of [start, end])
      dots.set(String(pt), [...pt, dots.has(String(pt)) ? 3.8 : 3.6]);
  }
  o.dots = [...dots.values()];
  return ends;
}
export async function markup(doc, mode) {
  const files = {};
  for (const n of ['blocks.j2', 'figure.j2', 'document.j2'])
    files[n] = await load(n);
  const env = new nj.Environment(
    {
      getSource: (name) =>
        Object.hasOwn(files, name) ? { src: files[name], path: name } : null,
    },
    { autoescape: true },
  );
  for (const [k, f] of Object.entries({ math, rich }))
    env.addFilter(k, (t) => new nj.runtime.SafeString(f(t)));
  const logo = (await load('assets/tongcheng-logo-color-no-tm.svg')).replace(
    '<svg ',
    '<svg class="tc-logo-svg" aria-label="童澄" ',
  );
  const meta = { docTag: '单题自学解析', ...doc.meta },
    bw = mode === 'bw';
  const quote = (t) =>
    JSON.stringify(t).replaceAll('<', '\\3c ').replaceAll('>', '\\3e ');
  let css =
    (await load('assets/tc-handout-components.css')) +
    '\n' +
    (await load('assets/flow.css'));
  if (bw) css += '\n' + (await load('assets/bw.css'));
  // Chromium supports @page margin boxes but not string-set. Bind escaped metadata at generation time.
  css = css
    .replace('string(tc-subject)', () => quote(meta.subject))
    .replace('string(tc-qnum)', () => quote(meta.questionNumber))
    .replace('string(tc-doctag)', () => quote(meta.docTag));
  css +=
    '\n@media print{body.print-bw{filter:none}.tc-comp-step{break-inside:auto}.tc-step-head,.tc-part-heading{break-after:avoid}.tc-figure-split-media{min-width:0}}';
  return env.render('document.j2', {
    meta,
    blocks: doc.blocks,
    css,
    logo,
    bw,
    labels: {
      problem: '原题题干',
      thinking: '思路引导',
      concept: '关键知识点',
      pitfall: '▲ 易错提醒',
      summary: '方法总结',
      practice: '举一反三 · 自测',
    },
  });
}
export async function native(rt, cwd, req, signal) {
  if (req.count) return canvas(rt, cwd, req.count, [], signal);
  checkArithmetic(req.checks);
  const doc = structuredClone(req.document),
    regions = [],
    targets = [];
  const blocks = doc.blocks.flatMap((b) =>
    b.type === 'step' ? [b, ...b.blocks] : [b],
  );
  check(
    blocks.filter((b) => b.type === 'pitfall').length <= 1,
    '单题请保留一处易错提醒',
  );
  for (const b of blocks) {
    if (b.type === 'table') {
      const n = b.columns.length;
      check(
        b.rows.every((r) => r.length === n) &&
          (!b.widths ||
            (b.widths.length === n &&
              Math.abs(b.widths.reduce((a, v) => a + v, 0) - 100) < 1e-6)) &&
          (!b.numeric || b.numeric.every((i) => i < n)),
        '表格列数或宽度错误',
      );
    }
    if (b.type !== 'figure') continue;
    const { photo, crop } = b;
    check(
      !('src' in b || 'printRange' in b) &&
        Number.isInteger(photo) &&
        req.sizes[photo - 1],
      '插图只能引用本题的附件序号',
    );
    const [x, y, w, h] = crop;
    check(
      crop.length === 4 &&
        crop.every(Number.isInteger) &&
        x >= 0 &&
        y >= 0 &&
        w >= 24 &&
        h >= 24 &&
        x + w <= req.sizes[photo - 1][0] &&
        y + h <= req.sizes[photo - 1][1],
      '原图裁剪范围无效',
    );
    regions.push({ photo, crop, endpoints: overlay(b, photo, crop) });
    targets.push(b);
    delete b.photo;
    delete b.crop;
    b.src = 'local.png';
  }
  check(validate(doc), '讲义结构校验失败');
  for (const b of blocks)
    if (b.type === 'table' && b.numeric === undefined) b.numeric = [];
  if (regions.length) {
    const { images } = await canvas(rt, cwd, req.sizes.length, regions, signal);
    targets.forEach((b, i) => Object.assign(b, images[i]));
  }
  const ready = [];
  for (const mode of ['color', 'bw']) {
    const html = await markup(doc, mode);
    if (mode === 'color' && req.preview) {
      const target = targets.find((b) => b.overlay);
      const svg = html.match(
        /<svg class="tc-annotated-svg"[\s\S]*?<\/svg>/,
      )?.[0];
      check(target && svg, '未能生成审校图');
      const width = 960,
        height = Math.ceil((width * target.height) / target.width);
      const file = join(cwd, 'preview.png');
      await writeFile(
        join(cwd, 'preview.html'),
        '<meta charset=utf-8><style>img,svg{position:absolute;left:0;top:0;width:100%}</style><img src="' +
          target.uri +
          '">' +
          svg,
      );
      await chrome(
        rt.browser,
        cwd,
        signal,
        [
          '--hide-scrollbars',
          '--window-size=' + width + ',' + height,
          '--screenshot=' + file,
        ],
        'preview.html',
      );
    }
    const input = 'result/' + mode + '.html',
      pdf = join(cwd, 'result', mode + '.pdf');
    ready.push({ mode, input, pdf, html });
  }
  if (req.beforePrint)
    await req.beforePrint(
      regions,
      targets.map((t) => t.uri),
    );
  signal?.throwIfAborted();
  async function print({ input, pdf, html }) {
    await writeFile(join(cwd, input), html, { mode: 0o600 });
    await chrome(
      rt.browser,
      cwd,
      signal,
      ['--no-pdf-header-footer', '--print-to-pdf=' + pdf],
      input,
    );
    const bytes = await readFile(pdf);
    const count = (bytes.toString('latin1').match(/\/Type\s*\/Page\b/g) || [])
      .length;
    check(
      bytes.subarray(0, 5).toString() === '%PDF-' && count >= 1 && count <= 16,
      '本机 PDF 导出异常',
    );
    return count;
  }
  const pages = {};
  for (const item of ready) pages[item.mode] = await print(item);
  if (
    pages.color === 2 &&
    pages.bw === 2 &&
    regions.length <= 1 &&
    !targets.some((t) => t.overlay)
  ) {
    // Keep the original pair unless both alternate prints fit. Never scale content.
    const alternatives = [];
    for (const item of ready) {
      const trial = {
        input: item.mode + '.html',
        pdf: join(cwd, item.mode + '.pdf'),
        html: item.html.replace('<html ', '<html class="tc-tight" '),
      };
      if ((await print(trial)) !== 1) break;
      alternatives.push([item, trial]);
    }
    if (alternatives.length === ready.length) {
      for (const [item, trial] of alternatives) {
        await writeFile(join(cwd, item.input), trial.html, { mode: 0o600 });
        await writeFile(item.pdf, await readFile(trial.pdf));
        pages[item.mode] = 1;
      }
    }
  }
  return { pages, figures: regions };
}
