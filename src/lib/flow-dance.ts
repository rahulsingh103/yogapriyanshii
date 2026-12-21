/**
 * The "Dance" (owner-approved 2026-12-20): the Flow mark drawn as a moving dancer who stands, gathers, sweeps
 * her leg up behind her and catches the foot, which closes the logo's loop. `playIntro` is the homepage opening,
 * `replay` the header logo's hover. A lazy chunk: only src/lib/opener.ts loads it, never the homepage bundle.
 * Coordinates are the mark's own viewBox units. The readable preview is design/logos/round-2/source/.
 */

type Point = readonly [number, number];
/** Half the brush width at 201 even steps along a stroke. */
type Widths = readonly number[];

const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** How far `t` is through a..b, 0 to 1. */
const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const easeInOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2);
const easeOut = (x: number) => 1 - (1 - x) ** 4;
const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

// ---------- brush: a tapered stroke through body points, the same maths as the logo artwork ----------

/** Natural cubic spline through y at the knots t. */
function spline(t: number[], y: number[]) {
  const n = t.length;
  const a = Array<number>(n).fill(0);
  const b = Array<number>(n).fill(1);
  const c = Array<number>(n).fill(0);
  const d = Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const h0 = t[i] - t[i - 1];
    const h1 = t[i + 1] - t[i];
    a[i] = h0;
    b[i] = 2 * (h0 + h1);
    c[i] = h1;
    d[i] = 6 * ((y[i + 1] - y[i]) / h1 - (y[i] - y[i - 1]) / h0);
  }
  for (let i = 1; i < n; i++) {
    const m = a[i] / b[i - 1];
    b[i] -= m * c[i - 1];
    d[i] -= m * d[i - 1];
  }
  const M = Array<number>(n);
  M[n - 1] = d[n - 1] / b[n - 1];
  for (let i = n - 2; i >= 0; i--) M[i] = (d[i] - c[i] * M[i + 1]) / b[i];
  return (q: number) => {
    let j = 0;
    while (j < n - 2 && q > t[j + 1]) j++;
    const h = t[j + 1] - t[j];
    const A = (t[j + 1] - q) / h;
    const B = 1 - A;
    return A * y[j] + B * y[j + 1] + (((A ** 3 - A) * M[j] + (B ** 3 - B) * M[j + 1]) * h * h) / 6;
  };
}

/** A smooth curve through the points, sampled at `steps` + 1 places, with the length covered so far. */
function trace(points: readonly Point[], steps: number, target?: readonly Point[], pull = 0) {
  const t = [0];
  for (let i = 1; i < points.length; i++)
    t.push(t[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]) ** 0.7);
  const X = spline(t, points.map((p) => p[0]));
  const Y = spline(t, points.map((p) => p[1]));
  const at: Point[] = [];
  const length = [0];
  for (let i = 0; i <= steps; i++) {
    const q = (t[t.length - 1] * i) / steps;
    const [tx, ty] = target?.[i] ?? [0, 0];
    at.push(target ? [lerp(X(q), tx, pull), lerp(Y(q), ty, pull)] : [X(q), Y(q)]);
    if (i) length.push(length[i - 1] + Math.hypot(at[i][0] - at[i - 1][0], at[i][1] - at[i - 1][1]));
  }
  return { at, length };
}

/** Brush widths from [place 0..1, full width] keys, softened so no key shows as a kink. */
function widths(keys: readonly Point[]): Widths {
  const linear = (x: number) => {
    let i = 0;
    while (i < keys.length - 2 && x > keys[i + 1][0]) i++;
    return lerp(keys[i][1], keys[i + 1][1], (x - keys[i][0]) / (keys[i + 1][0] - keys[i][0]));
  };
  return Array.from({ length: 201 }, (_, i) => {
    let sum = 0;
    let weight = 0;
    for (let o = -18; o <= 18; o++) {
      const x = i / 200 + o / 100;
      const g = Math.exp(-0.5 * (o / 6) ** 2);
      const v =
        x < 0 ? 2 * keys[0][1] - linear(-x) : x > 1 ? 2 * keys[keys.length - 1][1] - linear(2 - x) : linear(x);
      sum += g * v;
      weight += g;
    }
    return Math.max(sum / weight, 6) / 2;
  });
}

/**
 * The outline of one stroke. `shown` is how much of it is drawn, counted back from its end;
 * `pull` (0 to 1) melts it into `target`, the finished logo's own curve.
 */
function brush(points: readonly Point[], width: Widths, shown: number, target?: readonly Point[], pull = 0) {
  if (shown <= 0.01) return '';
  const STEPS = 240;
  const SIDES = 96;
  const { at, length } = trace(points, STEPS, pull ? target : undefined, pull);
  const left: Point[] = [];
  const right: Point[] = [];
  let j = 0;
  for (let i = 0; i <= SIDES; i++) {
    const u = 1 - shown + (shown * i) / SIDES;
    const s = u * length[STEPS];
    while (j < STEPS - 1 && length[j + 1] < s) j++;
    const f = (s - length[j]) / (length[j + 1] - length[j] || 1);
    const x = lerp(at[j][0], at[j + 1][0], f);
    const y = lerp(at[j][1], at[j + 1][1], f);
    const a = at[Math.max(j - 1, 0)];
    const b = at[Math.min(j + 2, STEPS)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let half = width[Math.min(200, Math.round(u * 200))];
    if (shown < 1) half *= Math.min(1, 0.12 + (i / SIDES) * 4);
    const nx = (-(b[1] - a[1]) / l) * half;
    const ny = ((b[0] - a[0]) / l) * half;
    left.push([x + nx, y + ny]);
    right.push([x - nx, y - ny]);
  }
  const xy = (p: Point) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
  const line = (side: Point[]) => side.map(xy).join('L');
  /** A round cap from one side to the other. */
  const cap = (p: Point, q: Point) => {
    const r = (Math.hypot(p[0] - q[0], p[1] - q[1]) / 2).toFixed(1);
    return `A${r} ${r} 0 0 0 ${xy(q)}`;
  };
  const back = right.slice().reverse();
  return `M${line(left)}${cap(left[SIDES], back[0])}L${line(back.slice(1))}${cap(back[SIDES], left[0])}Z`;
}

// ---------- choreography: stand, gather, sweep, reach, settle ----------

/** Seconds at which the dancer holds each pose below. */
const KEYS = [0, 0.5, 0.9, 1.35, 1.78, 2.2];
/** From here on the finished logo itself is shown. */
const SETTLED = 2.3;

/** The logo's closed loop (back arm and lifted leg), and where along it the hand meets the foot. */
const LOOP = trace([[445, 490], [500, 290], [665, 165], [835, 265], [840, 455], [700, 600], [490, 640]], 1200);
const JOIN = 0.35;
const onLoop = (u: number): Point => {
  const i = LOOP.length.findIndex((l) => l >= u * LOOP.length[1200]);
  return LOOP.at[i < 0 ? 1200 : i];
};
/** A stretch of the loop, so the two limbs melt into the logo with no visible corner. */
const loopArc = (a: number, b: number) => Array.from({ length: 241 }, (_, i) => onLoop(lerp(a, b, i / 240)));

// Front hand to standing foot.
const FRONT: Point[][] = [
  [[255, 650], [335, 560], [455, 470], [500, 650], [500, 955]],
  [[255, 650], [335, 560], [455, 470], [500, 650], [500, 955]],
  [[345, 770], [375, 640], [478, 505], [512, 680], [500, 955]],
  [[70, 420], [255, 455], [432, 488], [498, 655], [500, 955]],
  [[128, 88], [272, 316], [436, 472], [500, 646], [500, 955]],
  [[150, 130], [290, 335], [440, 480], [500, 650], [500, 955]],
];
// Lifted leg, foot to hip: standing beside the other leg, stepping back, straight out behind, curling up, caught.
const LEG: Point[][] = [
  [[572, 952], [560, 885], [545, 805], [522, 725], [495, 640]],
  [[572, 952], [560, 885], [545, 805], [522, 725], [495, 640]],
  [[705, 915], [655, 868], [606, 806], [560, 735], [508, 665]],
  [[962, 520], [860, 606], [742, 656], [612, 668], [490, 645]],
  [[815, 150], [884, 300], [850, 462], [704, 602], [490, 640]],
  [JOIN, 0.5, 0.67, 0.84, 1].map(onLoop),
];
// Back arm, hand to shoulder: hanging, reaching back, up to catch the foot.
const ARM: Point[][] = [
  [[578, 735], [572, 650], [535, 560], [470, 490]],
  [[578, 735], [572, 650], [535, 560], [470, 490]],
  [[672, 668], [618, 606], [560, 556], [490, 520]],
  [[690, 352], [610, 384], [520, 430], [440, 495]],
  [[585, 150], [528, 232], [482, 345], [445, 487]],
  [JOIN, 0.23, 0.12, 0].map(onLoop),
];
const HEAD: Point[] = [[436, 300], [436, 300], [462, 338], [392, 262], [376, 200], [380, 215]];

const WEIGHT = 1.18;
const FRONT_WIDTHS = widths([[0, 16], [0.3, 58 * WEIGHT], [0.62, 112 * WEIGHT], [1, 20 * WEIGHT]]);
const LOOP_WIDTHS = widths([[0, 60 * WEIGHT], [0.25, 34 * WEIGHT], [0.62, 118 * WEIGHT], [0.85, 72 * WEIGHT], [1, 50 * WEIGHT]]);
const loopWidths = (a: number, b: number): Widths =>
  Array.from({ length: 201 }, (_, i) => LOOP_WIDTHS[Math.round(lerp(a, b, i / 200) * 200)]);
// The limbs start as a slim leg and arm and grow into the logo's brush weight as the loop closes.
const LEG_WIDTHS = [widths([[0, 16], [0.45, 62], [1, 92]]), loopWidths(JOIN, 1)];
const ARM_WIDTHS = [widths([[0, 14], [0.5, 38], [1, 58]]), loopWidths(JOIN, 0)];
const LEG_ARC = loopArc(JOIN, 1);
const ARM_ARC = loopArc(JOIN, 0);
const grow = ([from, to]: Widths[], f: number): Widths => from.map((v, i) => lerp(v, to[i], f));

/** One coordinate over time: a cubic through the poses that never overshoots a turning point. */
function valueAt(v: number[], t: number) {
  const last = KEYS.length - 1;
  if (t <= KEYS[0]) return v[0];
  if (t >= KEYS[last]) return v[last];
  let i = 0;
  while (t > KEYS[i + 1]) i++;
  const h = KEYS[i + 1] - KEYS[i];
  const s = (t - KEYS[i]) / h;
  const slope = (j: number) =>
    j <= 0 || j >= last || (v[j + 1] - v[j]) * (v[j] - v[j - 1]) <= 0 ? 0 : (v[j + 1] - v[j - 1]) / (KEYS[j + 1] - KEYS[j - 1]);
  const s2 = s * s;
  const s3 = s2 * s;
  return (
    (2 * s3 - 3 * s2 + 1) * v[i] +
    (s3 - 2 * s2 + s) * h * slope(i) +
    (-2 * s3 + 3 * s2) * v[i + 1] +
    (s3 - s2) * h * slope(i + 1)
  );
}
const pointAt = (poses: Point[], t: number): Point => [valueAt(poses.map((p) => p[0]), t), valueAt(poses.map((p) => p[1]), t)];
/** `lag` lets the hand and foot trail the body by a few hundredths of a second. */
const pose = (poses: Point[][], t: number, lag: number[]) => lag.map((late, i) => pointAt(poses.map((p) => p[i]), t - late));

/** Adds the moving strokes beside the mark's own path, which hides while they stand in for it. */
function dancer(svg: SVGElement) {
  const still = svg.querySelector('path')!;
  const add = (parent: Element, tag: string) =>
    parent.appendChild(document.createElementNS('http://www.w3.org/2000/svg', tag));
  const group = add(svg, 'g');
  const [front, leg, arm] = [0, 1, 2].map(() => add(group, 'path'));
  const head = add(group, 'circle');
  svg.style.overflow = 'visible'; // Her foot swings outside the mark's box.
  return {
    /** `drawIn`: the strokes also grow from nothing at the start. */
    draw(t: number, drawIn: boolean) {
      const done = t >= SETTLED;
      group.setAttribute('display', done ? 'none' : 'inline');
      still.style.display = done ? '' : 'none';
      if (done) return;
      const shown = (a: number, b: number) => (drawIn ? easeInOut(span(t, a, b)) : 1);
      const thicken = easeInOut(span(t, 1.15, 2.22));
      const melt = easeInOut(span(t, 1.95, 2.24));
      front.setAttribute('d', brush(pose(FRONT, t, [0.08, 0.04, 0, 0, 0]), FRONT_WIDTHS, shown(0, 0.62)));
      leg.setAttribute('d', brush(pose(LEG, t, [0.08, 0.06, 0.04, 0.02, 0]), grow(LEG_WIDTHS, thicken), shown(0.26, 0.6), LEG_ARC, melt));
      arm.setAttribute('d', brush(pose(ARM, t, [0.06, 0.04, 0.02, 0]), grow(ARM_WIDTHS, thicken), shown(0.45, 0.76), ARM_ARC, melt));
      const [x, y] = pointAt(HEAD, t - 0.03);
      head.setAttribute('cx', String(x));
      head.setAttribute('cy', String(y));
      head.setAttribute('r', String(74 * (drawIn ? easeOut(span(t, 0.4, 0.75)) : 1)));
    },
    remove() {
      group.remove();
      still.style.display = '';
      svg.style.overflow = '';
    },
  };
}

// ---------- the homepage opening ----------

const RATE = 1.15;
const END = 3.95;
/** Where a tap, wheel, scroll or key jumps to: the glide into the header. */
const GLIDE = 3.2;
const WORDS = 3.65;
const COVER_GONE = 3.8;
const SKIP_EVENTS = ['pointerdown', 'wheel', 'touchmove', 'scroll', 'keydown'] as const;

/**
 * Plays the opening on `cover` and always ends in `onDone`, once: on time, skipped or after an error.
 * Everything it changed is undone before that call.
 */
export function playIntro(cover: HTMLElement, onDone: () => void) {
  let frame = 0;
  let undo = () => {};
  const finish = () => {
    cancelAnimationFrame(frame);
    undo();
    undo = () => {};
    onDone();
  };

  try {
    const logo = document.querySelector<HTMLElement>('[data-flow-logo]')!;
    // A copy of the header's own logo, so it lands on it exactly.
    const layer = logo.cloneNode(true) as HTMLElement;
    let clock = 0;
    const skip = () => {
      clock = Math.max(clock, GLIDE);
    };
    undo = () => {
      for (const type of SKIP_EVENTS) window.removeEventListener(type, skip);
      layer.remove();
      logo.style.opacity = '';
    };

    layer.removeAttribute('data-flow-logo');
    layer.setAttribute('data-flow-intro', '');
    layer.setAttribute('aria-hidden', 'true');
    // One above the cover's 100 (index.html).
    Object.assign(layer.style, { position: 'fixed', left: '0', top: '0', zIndex: '101', transformOrigin: '0 0', whiteSpace: 'nowrap', pointerEvents: 'none' });
    const mark = layer.querySelector('svg')!;
    Object.assign(mark.style, { position: 'relative', zIndex: '1' });
    // The name slides out from behind the mark, inside a clip that reaches under it and leaves room for the g and y.
    const name = layer.lastElementChild as HTMLElement;
    const clip = document.createElement('span');
    Object.assign(clip.style, { overflow: 'hidden', padding: '.25em 0 .25em 14px', margin: '-.25em 0 -.25em -14px' });
    name.replaceWith(clip);
    clip.append(name);
    name.style.display = 'inline-block';
    const dance = dancer(mark);
    const markWidth = logo.querySelector('svg')!.getBoundingClientRect().width;

    const render = (t: number) => {
      const home = logo.getBoundingClientRect();
      const width = window.innerWidth;
      const height = window.innerHeight;
      const lockup = Math.min(5.2, height / home.height / 3.1, (width - 56) / home.width);
      const alone = Math.min(lockup * 1.75, (height * 0.56) / home.height);
      const recentre = easeInOut(span(t, 2.1, 2.8));
      const glide = easeInOut(span(t, GLIDE, END));
      const big = lerp(alone, lockup, recentre);
      const x = lerp((width - markWidth * big) / 2, (width - home.width * big) / 2, recentre);
      const y = (height - home.height * big) / 2;
      layer.style.transform = `translate(${lerp(x, home.left, glide)}px,${lerp(y, home.top, glide)}px) scale(${lerp(big, 1, glide)})`;
      name.style.transform = `translateX(${(easeInOut(span(t, 2.25, 3.05)) - 1) * 114}%)`;
      cover.style.opacity = String(1 - easeInOut(span(t, 3.25, COVER_GONE)));
      if (t >= COVER_GONE) cover.style.display = 'none';
      // The hero's words wait for this (src/index.css).
      if (t >= WORDS) document.documentElement.dataset.opener = 'handoff';
      dance.draw(t, true);
    };

    let last = 0;
    const tick = (now: number) => {
      // The clock starts on the first frame, so a tab opened in the background still sees the dance.
      if (last) clock += ((now - last) / 1000) * RATE;
      last = now;
      if (clock >= END) return finish();
      try {
        render(clock);
        frame = requestAnimationFrame(tick);
      } catch {
        finish();
      }
    };

    cover.style.transition = 'none'; // The preloader's own fade would trail behind these frames.
    cover.setAttribute('aria-hidden', 'true');
    render(0);
    document.body.append(layer);
    logo.style.opacity = '0'; // Not `visibility`: the link keeps its name and focus.
    for (const type of SKIP_EVENTS) window.addEventListener(type, skip, { passive: true });
    frame = requestAnimationFrame(tick);
  } catch {
    finish();
  }
}

// ---------- the header logo's hover ----------

let replaying = false;

/** Repeats the dance once inside the small mark, starting from the standing pose. */
export function replay(svg: SVGElement) {
  if (replaying) return;
  replaying = true;
  const dance = dancer(svg);
  let start = 0;
  const stop = () => {
    dance.remove();
    replaying = false;
  };
  const tick = (now: number) => {
    start ||= now;
    const t = KEYS[1] + (now - start) / 1000;
    if (t >= SETTLED || !svg.isConnected) return stop();
    try {
      dance.draw(t, false);
      requestAnimationFrame(tick);
    } catch {
      stop();
    }
  };
  requestAnimationFrame(tick);
}
