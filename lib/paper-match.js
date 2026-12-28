// Parent question numbers are only lookup keys. Always verify the shared stem too.
export function parentNo(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .trim()
    .match(/^第?\s*0*(\d+)(?=$|[\s题.、(])/u)?.[1];
}
function stemText(value) {
  return String(value ?? '')
    .split(/\n\s*(?:[AＡ][.、．]|[（(]\d+[）)]|[①②③④])/)[0]
    .replace(/^\s*(?:第\d+题|[（(]\d+[）)]|[①②③④])\s*/, '')
    .normalize('NFKC')
    .replace(/[−–]/g, '-')
    .replace(/\\(?:d|t)?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '$1/$2')
    .replace(
      /\\(?:sqrt|angle|triangle|parallel|odot|times|leq?|geq?|approx|circ)(?![a-zA-Z])/g,
      (x) =>
        ({
          sqrt: '√',
          angle: '∠',
          triangle: '△',
          parallel: '∥',
          odot: '⊙',
          times: '×',
          le: '≤',
          leq: '≤',
          ge: '≥',
          geq: '≥',
          approx: '≈',
          circ: '°',
        })[x.slice(1)],
    )
    .replace(/\\(?:sin|cos|tan)(?![a-zA-Z])/g, (x) => x.slice(1))
    .replace(/\\[a-zA-Z]+/g, '')
    .replace(/[\s$\\^_{}()[\]，,。；;！：:、？?!'"“”]/gu, '')
    .replace(/\.(?!\d)/g, '');
}
export function matchesStem(a, b) {
  const x = stemText(a),
    y = stemText(b);
  if (!x || !y) return false;
  if (x === y) return true;
  if (Math.min(x.length, y.length) < 10 || Math.min(x.length, y.length) < 0.78 * Math.max(x.length, y.length))
    return false;
  // Never fuzzy-match a changed numeric condition, sign or direction.
  const facts = (s) => s.match(/\d+(?:\.\d+)?|[<>≤≥=+√-]|不正确|错误/g)?.join('|') || '';
  if (facts(x) !== facts(y)) return false;
  const counts = new Map();
  for (let i = 1; i < x.length; i++) {
    const k = x.slice(i - 1, i + 1);
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  let hits = 0;
  for (let i = 1; i < y.length; i++) {
    const k = y.slice(i - 1, i + 1);
    if (counts.get(k) > 0) {
      hits++;
      counts.set(k, counts.get(k) - 1);
    }
  }
  return (2 * hits) / (x.length + y.length - 2) >= 0.84;
}
export function matchPaper(q, paper) {
  const n = parentNo(q.number);
  if (!n) return;
  const rows = paper.questions.filter((d) => parentNo(d.number) === n);
  if (rows.length === 1 && matchesStem(q.stem, rows[0].stem)) return rows[0];
}
export function chooseFigures(q, images) {
  if (images.length < 2) return images;
  const part = String(q.stem)
    .split(/\n\s*[（(]\d+[）)]/)
    .at(-1);
  const refs = [...new Set([...part.matchAll(/图\s*(\d+)/g)].map((m) => m[1]))];
  if (refs.length !== 1) return images;
  const hits = images.filter(
    (img) => String(img.figureNo ?? img.figure_no ?? img.caption?.match(/图\s*(\d+)/)?.[1]) === refs[0],
  );
  return hits.length === 1 ? hits : images;
}
