// Local contrast is more stable than a global threshold on photographed paper.
export function scan(gray, w, h) {
  const n = w * h,
    ink = new Uint8Array(n),
    q = new Int32Array(n),
    components = [];
  const gap = Math.max(4, Math.round(w / 150));
  for (let y = gap; y < h - gap; y++)
    for (let x = gap; x < w - gap; x++) {
      const i = y * w + x;
      ink[i] =
        Math.max(
          gray[i - gap],
          gray[i + gap],
          gray[i - gap * w],
          gray[i + gap * w],
        ) -
          gray[i] >
        38
          ? 1
          : 0;
    }
  for (let i = 0; i < n; i++)
    if (ink[i]) {
      let end = 1,
        l = w,
        r = 0,
        t = h,
        b = 0;
      q[0] = i;
      ink[i] = 0;
      for (let j = 0; j < end; j++) {
        const p = q[j],
          x = p % w,
          y = Math.floor(p / w);
        l = Math.min(l, x);
        r = Math.max(r, x);
        t = Math.min(t, y);
        b = Math.max(b, y);
        for (let v = p - w; v <= p + w; v += w)
          for (let u = v - 1; u <= v + 1; u++)
            if (ink[u]) {
              q[end++] = u;
              ink[u] = 0;
            }
      }
      if (r - l > w * 0.03 && b - t > w * 0.025)
        components.push([l, t, r - l + 1, b - t + 1, end]);
    }
  // A paired fan outline defines a perspective-normalized polar frame.
  function dial([x, y, a, b]) {
    const sample = (deg, lo, hi) => {
      let total = 0,
        count = 0;
      const theta = (deg * Math.PI) / 180;
      for (let r = lo; r < hi; r += 0.003) {
        let X = Math.round(x + a * (0.5 + Math.sin(theta) * r)),
          Y = Math.round(
            y + b * (1.42 - 2 * r * Math.cos(theta) + Math.sin(theta) * 0.025),
          );
        total += 255 - gray[Y * w + X];
        count++;
      }
      return total / count;
    };
    const ticks = Array.from({ length: 861 }, (_, i) =>
      sample(i / 10 - 43, 0.524, 0.552),
    );
    const val = (t) => ticks[Math.round((43 + t) * 10)] || 0;
    // Select the spacing by fitting ticks against the gaps on both sides.
    let best = { score: 0 };
    for (let divisions = 18; divisions <= 40; divisions++)
      for (let span = 79; span <= 84; span += 0.5)
        for (let center = -0.65; center <= 0.65; center += 0.1) {
          let score = 0,
            step = span / divisions;
          for (let i = 1; i < divisions; i++) {
            let t = center + (i - divisions / 2) * step;
            score += val(t) - (val(t - step / 2) + val(t + step / 2)) / 2;
          }
          score /= divisions - 1;
          if (score > best.score) best = { score, divisions, center, step };
        }
    const { center, step, divisions } = best;
    function peak(lo, hi) {
      const candidates = [];
      for (let i = -425; i <= 425; i++)
        candidates.push([i / 10, sample(i / 10, lo, hi)]);
      candidates.sort((a, b) => b[1] - a[1]);
      const [angle, power] = candidates[0];
      return {
        angle,
        margin:
          power - candidates.find((c) => Math.abs(c[0] - angle) > step)[1],
        index: Math.round((angle - center) / step + divisions / 2),
      };
    }
    const tip = peak(0.456, 0.503),
      shaft = peak(0.434, 0.49);
    return { box: [x, y, a, b], best, tip, shaft };
  }
  if (components.length > 300) return null;
  const dials = components
    .filter(
      ([x, y, a, b]) =>
        a > w * 0.09 &&
        a / b > 1.7 &&
        a / b < 2.45 &&
        components.some(
          ([l, t, d, e]) =>
            d / a > 0.87 &&
            d / a < 0.97 &&
            l > x &&
            t > y &&
            l + d < x + a &&
            t + e < y + b,
        ),
    )
    .slice(0, 8)
    .map(dial)
    .sort((a, b) => a.box[0] - b.box[0]);
  if (!dials.length) return null;
  for (const d of dials) {
    const [x, y, a, b] = d.box;
    const leads = [0.28, 0.5, 0.72].map((f) => {
      let present = 0;
      for (let i = Math.round(b * 0.25); i < b * 0.385; i++) {
        const row = (y + b + i) * w;
        let dark = 255,
          light = 0;
        for (let j = Math.floor(a * (f - 0.095)); j <= a * (f + 0.095); j++) {
          const v = gray[row + x + j];
          dark = Math.min(v, dark);
          light = Math.max(v, light);
        }
        if (light - dark > 52) present++;
      }
      return present > b * 0.075;
    });
    d.port =
      leads[0] && leads[1] !== leads[2]
        ? leads[1]
          ? 'middle'
          : 'right'
        : leads.some(Boolean)
          ? 'uncertain'
          : 'open';
  }
  const bottom = Math.max(...dials.map((d) => d.box[1] + d.box[3]));
  const assemblies = components.filter(
    ([x, y, a, b]) =>
      y > bottom && a > w * 0.21 && a < w * 0.8 && b / a > 0.33 && b / a < 1.2,
  );
  if (assemblies.length !== 1) return { dials };
  const [x, y, a, b] = assemblies[0];
  const detached = components.filter(
    ([l, t, d, e]) =>
      t > bottom &&
      t + e < y &&
      l > x &&
      l + d < x + a &&
      d / a > 0.14 &&
      d / a < 0.36 &&
      d / e > 0.9 &&
      d / e < 1.5,
  );
  if (detached.length !== 1) return { dials };
  const [l, t, d, e] = detached[0];
  const columns = (lo, hi) => {
    let m = [];
    for (let j = x; j < x + a; j++) {
      let count = 0;
      for (let i = y + Math.floor(lo * b); i < y + hi * b; i++)
        if (gray[i * w + j] < 145) count++;
      if (count > b * 0.036) {
        if (!m.length || j - m.at(-1)[1] > a * 0.023) m.push([j, j]);
        m.at(-1)[1] = j;
      }
    }
    return m.filter(([u, v]) => v - u > a * 0.08);
  };
  const top = columns(0, 0.45),
    base = columns(0.69, 1);
  if (top.length < 2 || base.length < 1 || top[0][1] - top[0][0] < a * 0.29)
    return { dials };
  const [p, r] = base[0],
    [u, v] = top[0];
  if (r - p < a * 0.13 || r - p > a * 0.32 || p < u || r > v) return { dials };
  // Contact candidates relative to individual component silhouettes; never page coordinates.
  function contact(X, Y) {
    const radius = Math.max(2, Math.round(d * 0.043));
    let best = -Infinity,
      point;
    for (let i = Math.round(Y) - radius; i <= Y + radius; i++)
      for (let j = Math.round(X) - radius; j <= X + radius; j++) {
        let z = 0;
        for (let k = -1; k <= 1; k++)
          for (let m = -1; m <= 1; m++) z += 255 - gray[(i + k) * w + j + m];
        z = z / 9 - 5 * Math.hypot(j - X, i - Y);
        if (z > best) {
          best = z;
          point = [j, i];
        }
      }
    return best > 90 ? point : null;
  }
  const pins = {
    V0: contact(l + d * 0.22, t + e * 0.63),
    V1: contact(l + d * 0.45, t + e * 0.63),
    V2: contact(l + d * 0.67, t + e * 0.63),
    P0: contact(p + (r - p) * 0.16, y + b - (r - p) * 0.25),
    RL: contact(u + (v - u) * 0.05, y + (v - u) * 0.46),
    RR: contact(v - (v - u) * 0.07, y + (v - u) * 0.43),
    LL: contact(top[1][0] + d * 0.08, y + d * 0.23),
  };
  if (Object.values(pins).some((z) => !z)) return { dials };
  const pad = Math.round(d * 0.26),
    start = Math.min(...dials.map((z) => z.box[1])),
    left = dials[0].box[0],
    right = dials.at(-1).box;
  const crops = [
    [
      left - pad,
      start - Math.floor(pad * 0.16),
      right[0] + right[2] - left + 2 * pad,
      bottom - start + Math.round(right[3] * 0.94),
    ],
    [
      x - pad,
      t - Math.round(pad * 0.6),
      a + 2 * pad,
      y + b - t + Math.round(pad * 0.78),
    ],
  ];
  if (crops.some(([x, y, a, b]) => x < 0 || y < 0 || x + a > w || y + b > h))
    return { dials };
  return { dials, pins, crops };
}

// Limit the automatic wiring adapter to a supported physical apparatus layout.
// The solver chooses connections. This adapter only knows geometry.
export function evidence(scene, independent = false) {
  if (!scene?.pins) return null;
  return scene.dials.map(({ tip, shaft, best, port }) => {
    if (
      best.score < 28 ||
      tip.margin < 20 ||
      shaft.margin < 15 ||
      tip.index !== shaft.index ||
      tip.index < 0 ||
      tip.index > best.divisions ||
      port === 'uncertain'
    )
      throw Error('表盘刻度或量程不清，请补拍正面清晰照片');
    return {
      tick: (independent ? shaft : tip).index,
      total: best.divisions,
      port,
    };
  });
}
export function wiring(scene, wires) {
  const { pins, crops } = scene,
    [x, y, w, h] = crops[1],
    round = Math.round;
  const rel = ([u, v]) => [u - x, v - y],
    paths = [],
    markers = [],
    ends = [],
    items = [];
  const used = new Set();
  for (const wire of wires) {
    const [a, b, text] = wire;
    if (
      !Object.hasOwn(pins, a) ||
      !Object.hasOwn(pins, b) ||
      a === b ||
      used.has(a) ||
      !text
    )
      throw Error('接线柱编号缺失或重复');
    used.add(a);
    const start = rel(pins[a]),
      end = rel(pins[b]),
      [sx, sy] = start,
      [ex, ey] = end;
    let mid, path;
    if (a === 'V0' && ['RL', 'RR'].includes(b)) {
      const gutter = round(w * 0.025),
        level = ey + round(h * 0.1);
      path =
        'M ' +
        start +
        ' C ' +
        round(sx * 0.6) +
        ',' +
        round(sy * 0.55) +
        ' ' +
        gutter +
        ',' +
        round(sy * 0.7) +
        ' ' +
        gutter +
        ',' +
        round((sy + ey) / 2) +
        ' L ' +
        gutter +
        ',' +
        ey +
        ' Q ' +
        gutter +
        ',' +
        level +
        ' ' +
        round((ex + gutter) / 2) +
        ',' +
        level +
        ' Q ' +
        ex +
        ',' +
        level +
        ' ' +
        end;
      mid = [round(sx * 0.5), sy - 2];
    } else if (a === 'P0' && ['RL', 'RR'].includes(b)) {
      const level = round((sy + ey) / 2);
      path =
        'M ' +
        start +
        ' C ' +
        sx +
        ',' +
        level +
        ' ' +
        ex +
        ',' +
        level +
        ' ' +
        end;
      mid = [round((sx + ex) / 2) + 9, level + 10];
    } else if (['V1', 'V2'].includes(a) && b === 'LL') {
      const level = round((sy + ey) / 2);
      path =
        'M ' +
        start +
        ' C ' +
        sx +
        ',' +
        level +
        ' ' +
        ex +
        ',' +
        level +
        ' ' +
        end;
      mid = [round((sx + ex) / 2) + 12, level];
    } else throw Error('原图接线布局暂不支持自动描线');
    paths.push(path);
    markers.push(mid);
    ends.push({ photo: 1, ends: [pins[a], pins[b]] });
    items.push(text);
  }
  return { overlay: { paths, markers }, items, ends };
}

// A tall uninterrupted band below text can be an illustration. Keep margins
// for labels, reject edge-touching regions, and require independent review.
export function diagramBand(gray, w, h) {
  const runs = [];
  for (let y = 0; y < h; y++) {
    let left = w,
      right = -1;
    for (let x = 0; x < w; x++)
      if (gray[y * w + x] < 145) {
        left = Math.min(left, x);
        right = x;
      }
    if (right < left) continue;
    const last = runs.at(-1);
    if (!last || y - last.bottom > Math.max(3, w * 0.009))
      runs.push({ top: y, bottom: y, left, right });
    else {
      last.bottom = y;
      last.left = Math.min(left, last.left);
      last.right = Math.max(right, last.right);
    }
  }
  if (runs.length < 2) return null;
  const last = runs.pop();
  const rows = runs.map((r) => r.bottom - r.top + 1).sort((a, b) => a - b);
  const height = last.bottom - last.top + 1,
    width = last.right - last.left + 1;
  if (
    height < Math.max(h * 0.24, rows[Math.floor(rows.length / 2)] * 3) ||
    width < w * 0.12 ||
    width > w * 0.94 ||
    last.top < h * 0.12
  )
    return null;
  const pad = Math.ceil(w * 0.018);
  const top = Math.max(
    last.top - pad,
    Math.ceil((last.top + runs.at(-1).bottom) / 2),
  );
  if (last.left < pad || last.right + pad >= w || last.bottom + pad >= h)
    return null;
  return [last.left - pad, top, width + 2 * pad, last.bottom + pad - top + 1];
}
