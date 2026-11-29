// Renders every card as a standalone animated SVG string.
// Data cards (stats, rings, calendar, activity) only need the contribution calendar.
// Content cards (header, stack, build, contact) are drawn from the user's config.

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = (n) => n.toLocaleString('en-US');
const r2 = (n) => Math.round(n * 100) / 100;
const fmt = (iso, withYear = false) =>
  new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC',
  });
// Show the year on both ends only when a range crosses into a new year.
const range = (a, b) =>
  a === b ? fmt(a, true) : `${fmt(a, a.slice(0, 4) !== b.slice(0, 4))} – ${fmt(b, true)}`;
const monthName = (key, long = false) =>
  new Date(key + '-01T00:00:00Z').toLocaleDateString('en-US', { month: long ? 'long' : 'short', year: long ? 'numeric' : undefined, timeZone: 'UTC' });
const slugId = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
const monthOnly = (key) => new Date(key + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });

const FONT = `-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif`;
const MONO = `ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace`;

const DEFAULT_THEME = {
  accent: { light: '#1a7f37', dark: '#3fb950' },
  accent2: { light: '#2da44e', dark: '#2ea043' },
  soft: { light: '#dafbe1', dark: '#0f2e1a' },
  // Calendar cells from "no contributions" to "most contributions".
  levels: {
    light: ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#216e39'],
    dark: ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'],
  },
  // Highlight that sweeps across the calendar.
  sweep: '#56d364',
};

export function renderAll({ cal, config = {} }) {
  const theme = { ...DEFAULT_THEME, ...(config.theme ?? {}) };
  const days = cal.weeks.flatMap((w) => w.contributionDays);

  // ---------- shared building blocks ----------
  const style = (extra = '') => `
  <style>
    :root { --bg:#ffffff; --border:#d0d7de; --text:#1f2328; --muted:#59636e; --accent:${theme.accent.light}; --accent2:${theme.accent2.light}; --soft:${theme.soft.light}; --grid:#eaeef2; }
    @media (prefers-color-scheme: dark) {
      :root { --bg:#0d1117; --border:#30363d; --text:#e6edf3; --muted:#9198a1; --accent:${theme.accent.dark}; --accent2:${theme.accent2.dark}; --soft:${theme.soft.dark}; --grid:#21262d; }
    }
    text { font-family: ${FONT}; fill: var(--text); }
    .muted { fill: var(--muted); }
    .accent { fill: var(--accent); }
    .rise { opacity: 0; transform: translateY(8px); animation: rise .7s cubic-bezier(.2,.7,.2,1) forwards; }
    @keyframes rise { to { opacity: 1; transform: translateY(0); } }
    @media (prefers-reduced-motion: reduce) { * { animation: none !important; } .rise, .c { opacity: 1 !important; transform: none !important; } }
    ${extra}
  </style>`;
  const frame = (w, h) => `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="10" fill="var(--bg)" stroke="var(--border)"/>`;
  // A thin accent line across the top whose highlight sweeps from left to right.
  const sheen = (w) => `
  <defs><linearGradient id="sheen" x1="0" x2="1" y1="0" y2="0">
    <stop offset="0" stop-color="var(--accent2)" stop-opacity=".15"/>
    <stop offset=".5" stop-color="var(--accent)" stop-opacity="1"/>
    <stop offset="1" stop-color="var(--accent2)" stop-opacity=".15"/>
    <animate attributeName="x1" values="-1;1" dur="4s" repeatCount="indefinite"/>
    <animate attributeName="x2" values="0;2" dur="4s" repeatCount="indefinite"/>
  </linearGradient></defs>
  <rect x="10" y="0.5" width="${w - 20}" height="3" rx="1.5" fill="url(#sheen)"/>`;
  const svg = (w, h, label, body, extraStyle = '') =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">${style(extraStyle)}\n${body}\n</svg>\n`;

  // ---------- derived data ----------
  let longest = { len: 0, start: null, end: null };
  let run = { len: 0, start: null };
  for (const d of days) {
    if (d.contributionCount > 0) {
      run = run.len ? { len: run.len + 1, start: run.start } : { len: 1, start: d.date };
      if (run.len > longest.len) longest = { len: run.len, start: run.start, end: d.date };
    } else run = { len: 0, start: null };
  }
  let i = days.length - 1;
  if (days[i].contributionCount === 0) i--; // today may simply not have started yet
  const current = { len: 0, start: null, end: i >= 0 ? days[i].date : null };
  for (; i >= 0 && days[i].contributionCount > 0; i--) { current.len++; current.start = days[i].date; }

  const byMonth = new Map();
  for (const d of days) byMonth.set(d.date.slice(0, 7), (byMonth.get(d.date.slice(0, 7)) ?? 0) + d.contributionCount);
  const months = [];
  {
    const last = days.at(-1).date;
    let y = +last.slice(0, 4), m = +last.slice(5, 7);
    for (let k = 0; k < 12; k++) {
      const key = `${y}-${String(m).padStart(2, '0')}`;
      months.unshift({ key, count: byMonth.get(key) ?? 0 });
      if (--m === 0) { m = 12; y--; }
    }
  }
  const thisMonth = months.at(-1);
  const yearTotal = months.reduce((s, m) => s + m.count, 0);
  const activeMonths = months.filter((m) => m.count > 0).length;
  const out = {};

  // ---------- header ----------
  const h = config.header;
  if (h?.name) {
    // Without typed lines the card is shorter and shows just the title, subtitle and status.
    const typing = (h.lines?.length ?? 0) > 0;
    const lines = typing ? h.lines : ['-'];
    const HW = 800, HH = typing ? 190 : 128, fs = 18, charW = fs * 0.56, tx = 74, ty = 150;
    // One shared timeline: a clip rectangle types each line in, holds it, then erases it.
    const TYPE = 0.06, ERASE = 0.025, HOLD = 1.8, GAP = 0.35;
    const slots = [];
    let t = 0;
    for (const l of lines) {
      const start = t, held = start + l.length * TYPE + HOLD;
      t = held + l.length * ERASE + GAP;
      slots.push({ l, start, held, end: t });
    }
    const total = t;
    const pts = [];
    for (const s of slots) {
      for (let k = 0; k <= s.l.length; k++) pts.push([s.start + k * TYPE, k * charW]);
      for (let k = s.l.length - 1; k >= 0; k--) pts.push([s.held + (s.l.length - k) * ERASE, k * charW]);
    }
    pts[0][0] = 0;
    const keyTimes = pts.map(([tt]) => (tt / total).toFixed(4));
    for (let k = 1; k < keyTimes.length; k++) if (+keyTimes[k] <= +keyTimes[k - 1]) keyTimes[k] = (+keyTimes[k - 1] + 0.0001).toFixed(4);
    keyTimes.push('1');
    const widths = [...pts.map(([, w]) => r2(w)), 0];
    const xs = widths.map((w) => r2(tx + w + 2));
    const dur = `${r2(total)}s`;
    const lineEls = slots.map((s, k) => {
      const a = (s.start / total).toFixed(4), b = (s.end / total).toFixed(4);
      const anim = slots.length === 1 ? ''
        : k === 0 ? `<animate attributeName="opacity" values="1;0" keyTimes="0;${b}" calcMode="discrete" dur="${dur}" repeatCount="indefinite"/>`
          : k === slots.length - 1 ? `<animate attributeName="opacity" values="0;1" keyTimes="0;${a}" calcMode="discrete" dur="${dur}" repeatCount="indefinite"/>`
            : `<animate attributeName="opacity" values="0;1;0" keyTimes="0;${a};${b}" calcMode="discrete" dur="${dur}" repeatCount="indefinite"/>`;
      return `<text x="${tx}" y="${ty}" font-size="${fs}" class="accent" style="font-family:${MONO}" textLength="${r2(Math.max(1, s.l.length) * charW)}" lengthAdjust="spacing" opacity="${k === 0 ? 1 : 0}">${esc(s.l)}${anim}</text>`;
    }).join('\n    ');
    const floaterWords = h.floaters ?? ['</>', '{ }', '=>', '$_', 'SELECT', 'git push', '200 OK', 'fn()'];
    const floatSpots = [[520, 175, 0], [610, 185, 1.6], [700, 170, 3.1], [560, 180, 4.4], [655, 190, 5.8], [470, 185, 7.2], [735, 182, 2.4], [760, 188, 6.5]];
    const floaters = floaterWords.slice(0, floatSpots.length).map((word, k) => {
      const [x, y, d] = floatSpots[k];
      return `<text x="${x}" y="${y}" class="float" style="animation-delay:${d}s">${esc(word)}</text>`;
    }).join('\n    ');
    const status = h.status ? `<g class="rise" style="animation-delay:.45s">
    <circle cx="${HW - 186}" cy="40" r="5" fill="var(--accent)" class="dot"/>
    <circle cx="${HW - 186}" cy="40" r="5" fill="var(--accent)"/>
    <text x="${HW - 172}" y="45" font-size="14" class="muted">${esc(h.status)}</text>
  </g>` : '';
    out.header = svg(HW, HH, [h.name, h.subtitle, ...(typing ? lines : [])].filter(Boolean).join('. '), `
  ${frame(HW, HH)}${sheen(HW)}
  <g style="font-family:${MONO}" class="muted" font-size="13">
    ${floaters}
  </g>
  <g class="rise"><text x="40" y="66" font-size="32" font-weight="700">${esc(h.name)}</text></g>
  <g class="rise" style="animation-delay:.15s">
    <text x="40" y="98" font-size="16" class="muted">${esc(h.subtitle ?? '')}${h.highlight ? `${h.subtitle ? ' · ' : ''}<tspan class="accent" font-weight="600">${esc(h.highlight)}</tspan>` : ''}</text>
  </g>
  ${typing ? `<g class="rise" style="animation-delay:.3s">
    <text x="40" y="${ty}" font-size="${fs}" class="muted" style="font-family:${MONO}">&gt;_</text>
    <defs><clipPath id="type"><rect x="${tx}" y="${ty - fs}" width="0" height="${fs + 8}">
      <animate attributeName="width" values="${widths.join(';')}" keyTimes="${keyTimes.join(';')}" calcMode="discrete" dur="${dur}" repeatCount="indefinite"/>
    </rect></clipPath></defs>
    <g clip-path="url(#type)">
    ${lineEls}
    </g>
    <rect y="${ty - fs + 3}" width="${r2(charW * 0.9)}" height="${fs + 2}" fill="var(--accent)" class="blink" x="${tx + 2}">
      <animate attributeName="x" values="${xs.join(';')}" keyTimes="${keyTimes.join(';')}" calcMode="discrete" dur="${dur}" repeatCount="indefinite"/>
    </rect>
  </g>` : ''}
  ${status}`, `
    .dot { transform-origin: center; transform-box: fill-box; animation: pulse 2s ease-out infinite; }
    @keyframes pulse { 0% { opacity: .6; transform: scale(1); } 100% { opacity: 0; transform: scale(2.6); } }
    .blink { animation: blink 1s steps(1) infinite; }
    @keyframes blink { 50% { opacity: 0; } }
    .float { opacity: 0; animation: float 9s linear infinite; }
    @keyframes float { 0% { opacity: 0; transform: translateY(0); } 15% { opacity: .5; } 85% { opacity: .5; } 100% { opacity: 0; transform: translateY(-120px); } }`);
  }

  // ---------- stats (odometer numbers) ----------
  // Every digit is a column of 0-9 that rolls up and lands on its value.
  const roll = (value, cx, y, size, delay, id, accent) => {
    const dw = size * 0.62, cw = size * 0.3, lh = size * 1.2;
    const chars = [...String(value)];
    const width = chars.reduce((w, ch) => w + (/\d/.test(ch) ? dw : cw), 0);
    let x = cx - width / 2;
    const cls = accent ? ' class="accent"' : '';
    return chars.map((ch, j) => {
      const x0 = x;
      x += /\d/.test(ch) ? dw : cw;
      if (!/\d/.test(ch)) return `<text x="${r2(x0 + cw / 2)}" y="${y}" font-size="${size}" font-weight="700"${cls}>${esc(ch)}</text>`;
      const seq = [...Array(10).keys(), ...Array.from({ length: +ch + 1 }, (_, n) => n)];
      return `<defs><clipPath id="${id}c${j}"><rect x="${r2(x0)}" y="${r2(y - size)}" width="${r2(dw)}" height="${r2(size * 1.25)}"/></clipPath></defs>
    <g clip-path="url(#${id}c${j})"><g>
      ${seq.map((n, s) => `<text x="${r2(x0 + dw / 2)}" y="${r2(y + s * lh)}" font-size="${size}" font-weight="700"${cls}>${n}</text>`).join('')}
      <animateTransform attributeName="transform" type="translate" values="0 0;0 -${r2((seq.length - 1) * lh)}" keyTimes="0;1" calcMode="spline" keySplines=".15 .75 .25 1" begin="${delay}s" dur="${r2(1.1 + j * 0.12)}s" fill="freeze"/>
    </g></g>`;
    }).join('\n    ');
  };
  {
    const SW = 800, SH = 150, col = SW / 4;
    const cells = [
      { value: num(cal.totalContributions), label: 'Contributions', sub: 'last 12 months' },
      { value: num(thisMonth.count), label: monthName(thisMonth.key, true), sub: 'so far this month' },
      { value: `${current.len}`, label: 'Current streak', sub: current.len ? range(current.start, current.end) : 'starts today', accent: true },
      { value: `${longest.len}`, label: 'Longest streak', sub: longest.len ? range(longest.start, longest.end) : '–' },
    ];
    out.stats = svg(SW, SH, `${cal.totalContributions} contributions in the last year, ${thisMonth.count} this month, current streak ${current.len} days, longest streak ${longest.len} days`, `
  ${frame(SW, SH)}${sheen(SW)}
  ${[1, 2, 3].map((k) => `<line x1="${col * k}" y1="34" x2="${col * k}" y2="${SH - 30}" stroke="var(--border)"/>`).join('')}
  ${cells.map((c, k) => `<g class="rise" style="animation-delay:${k * 0.12}s" text-anchor="middle">
    ${roll(c.value, col * k + col / 2, 68, 30, 0.3 + k * 0.15, `n${k}`, c.accent)}
    <text x="${col * k + col / 2}" y="96" font-size="14" font-weight="600">${esc(c.label)}</text>
    <text x="${col * k + col / 2}" y="118" font-size="12" class="muted">${esc(c.sub)}</text>
  </g>`).join('\n  ')}`);
  }

  // ---------- activity (bars per month) ----------
  {
    const AW = 800, AH = 300, pl = 52, pr = 24, pt = 70, pb = 44;
    const iw = AW - pl - pr, ih = AH - pt - pb;
    const max = Math.max(10, ...months.map((m) => m.count));
    const step = Math.ceil(max / 4 / 10) * 10 || 10;
    const top = step * 4;
    const slot = iw / months.length, bw = slot * 0.56;
    const yv = (v) => pt + ih - (ih * v) / top;
    const bars = months.map((m, k) => {
      const x = pl + slot * k + (slot - bw) / 2;
      const bh = r2((ih * m.count) / top);
      const y = r2(pt + ih - bh);
      const delay = r2(0.25 + k * 0.07);
      const isNow = k === months.length - 1;
      const glow = isNow && m.count ? `<rect x="${r2(x - 4)}" y="${r2(y - 4)}" width="${r2(bw + 8)}" height="${r2(bh + 4)}" rx="7" fill="var(--accent)" opacity="0">
      <animate attributeName="opacity" values="0;.28;0" dur="2.4s" begin="${r2(delay + 0.9)}s" repeatCount="indefinite"/>
    </rect>` : '';
      return `<g>
    ${glow}
    <title>${monthName(m.key, true)}: ${num(m.count)} contributions</title>
    <rect x="${r2(x)}" y="${pt + ih}" width="${r2(bw)}" height="0" rx="4" fill="url(#bar)"${isNow ? ' stroke="var(--accent)" stroke-width="1.5"' : ''}>
      <animate attributeName="height" from="0" to="${bh}" begin="${delay}s" dur=".8s" fill="freeze" calcMode="spline" keyTimes="0;1" keySplines=".2 .7 .2 1"/>
      <animate attributeName="y" from="${pt + ih}" to="${y}" begin="${delay}s" dur=".8s" fill="freeze" calcMode="spline" keyTimes="0;1" keySplines=".2 .7 .2 1"/>
    </rect>
    ${m.count ? `<text x="${r2(x + bw / 2)}" y="${r2(y - 8)}" font-size="12" font-weight="600" text-anchor="middle" class="rise" style="animation-delay:${r2(delay + 0.6)}s">${num(m.count)}</text>` : ''}
    <text x="${r2(x + bw / 2)}" y="${AH - 18}" font-size="12" text-anchor="middle" class="muted"${isNow ? ' font-weight="600"' : ''}>${monthName(m.key)}</text>
  </g>`;
    }).join('\n  ');
    const prev = months.at(-2);
    let badge = '';
    if (prev.count > 0) {
      const pct = Math.round(((thisMonth.count - prev.count) / prev.count) * 100);
      const label = `${pct >= 0 ? '▲' : '▼'} ${Math.abs(pct)}% vs ${monthOnly(prev.key)}`;
      const pw = r2(label.length * 7 + 20);
      badge = `<g class="rise" style="animation-delay:1.6s">
      <rect x="${pl + 196}" y="21" width="${pw}" height="24" rx="12" fill="var(--soft)" stroke="var(--accent)" stroke-opacity=".5"/>
      <text x="${r2(pl + 196 + pw / 2)}" y="37" font-size="12" font-weight="600" text-anchor="middle" class="accent">${esc(label)}</text>
    </g>`;
    }
    out.activity = svg(AW, AH, `Contributions per month over the last 12 months, ${yearTotal} in total`, `
  <defs><linearGradient id="bar" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="var(--accent)"/><stop offset="1" stop-color="var(--accent2)" stop-opacity=".55"/>
  </linearGradient></defs>
  ${frame(AW, AH)}${sheen(AW)}
  <g class="rise">
    <text x="${pl}" y="38" font-size="15" font-weight="600">Contributions per month</text>
    ${badge}
    <text x="${AW - pr}" y="38" font-size="13" class="muted" text-anchor="end">${num(yearTotal)} in the last 12 months · ${activeMonths} active months</text>
  </g>
  ${[0, 1, 2, 3, 4].map((k) => `<line x1="${pl}" x2="${AW - pr}" y1="${yv(k * step)}" y2="${yv(k * step)}" stroke="var(--grid)"${k ? ' stroke-dasharray="3 4"' : ''}/>
  <text x="${pl - 10}" y="${yv(k * step) + 4}" font-size="11" class="muted" text-anchor="end">${k * step}</text>`).join('\n  ')}
  ${bars}`);
  }

  // ---------- rings (consistency) ----------
  {
    const activeDays = days.filter((d) => d.contributionCount > 0).length;
    const activeWeeks = cal.weeks.filter((w) => w.contributionDays.some((d) => d.contributionCount > 0)).length;
    const rings = [
      { n: activeDays, of: days.length, label: 'active days', sub: 'in the last year' },
      { n: activeWeeks, of: cal.weeks.length, label: 'active weeks', sub: 'in the last year' },
      { n: activeMonths, of: 12, label: 'active months', sub: 'in the last 12' },
    ];
    const RW = 800, RH = 150, rcol = RW / 3, rr = 36, C = 2 * Math.PI * rr;
    out.rings = svg(RW, RH, rings.map((g) => `${g.n} of ${g.of} ${g.label}`).join(', '), `
  <defs><linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="var(--accent)"/><stop offset="1" stop-color="var(--accent2)"/>
  </linearGradient></defs>
  ${frame(RW, RH)}${sheen(RW)}
  ${rings.map((g, k) => {
    const cx = rcol * k + 70, cy = RH / 2 + 2, ratio = Math.min(1, g.n / g.of);
    return `<g class="rise" style="animation-delay:${r2(k * 0.12)}s">
    <circle cx="${cx}" cy="${cy}" r="${rr}" fill="none" stroke="var(--grid)" stroke-width="9"/>
    <circle cx="${cx}" cy="${cy}" r="${rr}" fill="none" stroke="url(#ring)" stroke-width="9" stroke-linecap="round"
      stroke-dasharray="${r2(C)}" stroke-dashoffset="${r2(C)}" transform="rotate(-90 ${cx} ${cy})">
      <animate attributeName="stroke-dashoffset" from="${r2(C)}" to="${r2(C * (1 - ratio))}" begin="${r2(0.3 + k * 0.2)}s" dur="1.4s" fill="freeze" calcMode="spline" keyTimes="0;1" keySplines=".2 .7 .2 1"/>
    </circle>
    <text x="${cx}" y="${cy + 5}" font-size="14" font-weight="700" text-anchor="middle" class="accent">${Math.round(ratio * 100)}%</text>
    <text x="${cx + rr + 24}" y="${cy - 6}" font-size="26" font-weight="700">${num(g.n)}<tspan font-size="14" font-weight="400" class="muted"> / ${num(g.of)}</tspan></text>
    <text x="${cx + rr + 24}" y="${cy + 16}" font-size="13" font-weight="600">${esc(g.label)}</text>
    <text x="${cx + rr + 24}" y="${cy + 33}" font-size="12" class="muted">${esc(g.sub)}</text>
  </g>`;
  }).join('\n  ')}`);
  }

  // ---------- calendar ----------
  // Cells light up in a wave from left to right, then a soft highlight keeps
  // sweeping across the days that have contributions.
  {
    const nonZero = days.map((d) => d.contributionCount).filter((c) => c > 0).sort((a, b) => a - b);
    const q = (p) => nonZero[Math.min(nonZero.length - 1, Math.floor(p * nonZero.length))] ?? 1;
    const cuts = [q(0.25), q(0.5), q(0.75)];
    const level = (c) => (c === 0 ? 0 : c <= cuts[0] ? 1 : c <= cuts[1] ? 2 : c <= cuts[2] ? 3 : 4);
    const CW = 800, CH = 196, cell = 11, cg = 3, cx0 = 44, cy0 = 54, sweepW = 160;
    const cells = [];
    cal.weeks.forEach((w, wi) => w.contributionDays.forEach((d) => {
      const dow = new Date(d.date + 'T00:00:00Z').getUTCDay();
      cells.push({ x: cx0 + wi * (cell + cg), y: cy0 + dow * (cell + cg), d, wi, dow });
    }));
    const labels = [];
    cal.weeks.forEach((w, wi) => {
      const first = w.contributionDays[0].date;
      if (wi > 0 && wi < cal.weeks.length - 2 && first.slice(5, 7) !== cal.weeks[wi - 1].contributionDays[0].date.slice(5, 7)) {
        labels.push(`<text x="${cx0 + wi * (cell + cg)}" y="${cy0 - 10}" font-size="11" class="muted">${monthName(first.slice(0, 7))}</text>`);
      }
    });
    out.calendar = svg(CW, CH, `Contribution calendar: ${cal.totalContributions} contributions in the last year`, `
  <defs>
    <linearGradient id="sweep" x1="0" x2="1" y1="0" y2="0">
      <stop offset="0" stop-color="${esc(theme.sweep)}" stop-opacity="0"/><stop offset=".5" stop-color="${esc(theme.sweep)}" stop-opacity=".6"/><stop offset="1" stop-color="${esc(theme.sweep)}" stop-opacity="0"/>
    </linearGradient>
    <mask id="filled">${cells.filter((c) => c.d.contributionCount > 0).map((c) => `<rect x="${c.x}" y="${c.y}" width="${cell}" height="${cell}" rx="2" fill="#fff"/>`).join('')}</mask>
  </defs>
  ${frame(CW, CH)}${sheen(CW)}
  <g class="rise"><text x="${cx0}" y="26" font-size="15" font-weight="600">${num(cal.totalContributions)} contributions in the last year</text></g>
  ${labels.join('')}
  ${[['Mon', 1], ['Wed', 3], ['Fri', 5]].map(([t, r]) => `<text x="${cx0 - 8}" y="${cy0 + r * (cell + cg) + 9}" font-size="10" class="muted" text-anchor="end">${t}</text>`).join('')}
  ${cells.map((c) => `<rect x="${c.x}" y="${c.y}" width="${cell}" height="${cell}" rx="2" class="c l${level(c.d.contributionCount)}" style="animation-delay:${r2(0.2 + c.wi * 0.025 + c.dow * 0.012)}s"><title>${fmt(c.d.date, true)}: ${c.d.contributionCount}</title></rect>`).join('')}
  <g mask="url(#filled)">
    <rect x="-${sweepW}" y="${cy0}" width="${sweepW}" height="${7 * (cell + cg)}" fill="url(#sweep)">
      <animate attributeName="x" values="-${sweepW};${CW}" dur="5s" begin="2s" repeatCount="indefinite"/>
    </rect>
  </g>
  <g font-size="10">
    <text x="${CW - 178}" y="${CH - 18}" class="muted">Less</text>
    ${[0, 1, 2, 3, 4].map((l) => `<rect x="${CW - 150 + l * 15}" y="${CH - 28}" width="${cell}" height="${cell}" rx="2" class="l${l}"/>`).join('')}
    <text x="${CW - 70}" y="${CH - 18}" class="muted">More</text>
  </g>`, `
    ${theme.levels.light.map((c, k) => `.l${k} { fill: ${c}; }`).join(' ')}
    @media (prefers-color-scheme: dark) { ${theme.levels.dark.map((c, k) => `.l${k} { fill: ${c}; }`).join(' ')} }
    .c { opacity: 0; animation: pop .45s ease-out forwards; }
    @keyframes pop { from { opacity: 0; } to { opacity: 1; } }`);
  }

  // ---------- stack (marquee) ----------
  // Rows of pills scrolling in alternating directions, faded out at the edges.
  const rows = (config.stack ?? []).filter((row) => row?.length);
  if (rows.length) {
    const MW = 800, pillH = 32, gapX = 10, rowGap = 12, padY = 20;
    const MH = padY * 2 + rows.length * pillH + (rows.length - 1) * rowGap;
    const marquee = rows.map((items, k) => {
      let x = 0;
      const one = items.map((item) => {
        const [name, color] = Array.isArray(item) ? item : [item.name, item.color];
        const w = r2(String(name).length * 7.6 + 42);
        const el = `<g transform="translate(${r2(x)} 0)">
        <rect width="${w}" height="${pillH}" rx="${pillH / 2}" fill="var(--bg)" stroke="var(--border)"/>
        <circle cx="18" cy="${pillH / 2}" r="5" fill="${esc(color ?? 'var(--accent)')}"/>
        <text x="30" y="${pillH / 2 + 5}" font-size="13" font-weight="600">${esc(name)}</text>
      </g>`;
        x += w + gapX;
        return el;
      }).join('');
      const width = r2(x);
      // The row is drawn twice side by side, so sliding it by exactly one width loops seamlessly.
      return `<g transform="translate(0 ${padY + k * (pillH + rowGap)})"><g class="${k % 2 ? 'mright' : 'mleft'}" style="--w:-${width}px; animation-duration:${r2(width / 28)}s">${one}<g transform="translate(${width} 0)">${one}</g></g></g>`;
    }).join('\n    ');
    out.stack = svg(MW, MH, `Tech stack: ${rows.flat().map((it) => (Array.isArray(it) ? it[0] : it.name)).join(', ')}`, `
  <defs>
    <linearGradient id="fade" x1="0" x2="1" y1="0" y2="0">
      <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".08" stop-color="#fff"/>
      <stop offset=".92" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <mask id="edges"><rect x="0" y="0" width="${MW}" height="${MH}" fill="url(#fade)"/></mask>
  </defs>
  ${frame(MW, MH)}${sheen(MW)}
  <g mask="url(#edges)">
    ${marquee}
  </g>`, `
    .mleft { animation: mleft linear infinite; }
    .mright { animation: mright linear infinite; }
    @keyframes mleft { from { transform: translateX(0); } to { transform: translateX(var(--w)); } }
    @keyframes mright { from { transform: translateX(var(--w)); } to { transform: translateX(0); } }`);
  }

  // ---------- build (service cards with looping icons) ----------
  const icons = {
    layers: `<g>${[0, 1, 2].map((k) => `<rect x="0" y="${k * 9}" width="30" height="7" rx="2" fill="var(--accent)" opacity="${1 - k * 0.25}"><animate attributeName="x" values="0;${k % 2 ? -3 : 3};0" dur="${2 + k * 0.4}s" repeatCount="indefinite"/></rect>`).join('')}</g>`,
    bag: `<g><path d="M3 10 L27 10 L24 28 L6 28 Z" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/><path d="M10 10 Q10 2 15 2 Q20 2 20 10" fill="none" stroke="var(--accent)" stroke-width="2.5"/>
      ${[0, 1, 2].map((k) => `<circle cx="${9 + k * 6}" cy="19" r="2" fill="var(--accent)"><animate attributeName="cy" values="19;15;19" dur="1.2s" begin="${k * 0.2}s" repeatCount="indefinite"/></circle>`).join('')}</g>`,
    gear: `<g transform="translate(15 15)"><g><path d="${Array.from({ length: 8 }, (_, k) => { const a = (k * Math.PI) / 4; return `M${r2(Math.cos(a) * 9)} ${r2(Math.sin(a) * 9)} L${r2(Math.cos(a) * 14)} ${r2(Math.sin(a) * 14)}`; }).join(' ')}" stroke="var(--accent)" stroke-width="5" stroke-linecap="round"/>
      <circle r="9" fill="none" stroke="var(--accent)" stroke-width="3"/><circle r="3.5" fill="var(--accent)"/>
      <animateTransform attributeName="transform" type="rotate" values="0;360" dur="6s" repeatCount="indefinite"/></g></g>`,
    play: `<g><rect x="0" y="4" width="30" height="20" rx="3" fill="none" stroke="var(--accent)" stroke-width="2.5"/><path d="M12 9 L20 14 L12 19 Z" fill="var(--accent)"/>
      <rect x="0" y="27" width="30" height="3" rx="1.5" fill="var(--grid)"/><rect x="0" y="27" width="0" height="3" rx="1.5" fill="var(--accent)"><animate attributeName="width" values="0;30;30" keyTimes="0;.8;1" dur="2.6s" repeatCount="indefinite"/></rect></g>`,
    link: `<g><circle cx="4" cy="15" r="4" fill="var(--accent)"/><circle cx="28" cy="15" r="4" fill="var(--accent)"/><line x1="8" y1="15" x2="24" y2="15" stroke="var(--grid)" stroke-width="2.5"/>
      <circle cy="15" r="2.6" fill="var(--accent)"><animate attributeName="cx" values="8;24;8" dur="1.8s" repeatCount="indefinite"/></circle></g>`,
    shield: `<g><path d="M15 1 L28 6 V15 Q28 25 15 30 Q2 25 2 15 V6 Z" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M9 15 L13.5 19.5 L21 11" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="20" stroke-dashoffset="20">
      <animate attributeName="stroke-dashoffset" values="20;0;0;20" keyTimes="0;.35;.85;1" dur="3s" repeatCount="indefinite"/></path></g>`,
    code: `<g><path d="M10 7 L2 15 L10 23 M20 7 L28 15 L20 23" fill="none" stroke="var(--accent)" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="13.5" y="8" width="3" height="14" rx="1.5" fill="var(--accent)"><animate attributeName="opacity" values="1;0;1" dur="1s" calcMode="discrete" repeatCount="indefinite"/></rect></g>`,
    chart: `<g>${[0, 1, 2, 3].map((k) => `<rect x="${k * 8}" y="30" width="6" height="0" rx="1.5" fill="var(--accent)"><animate attributeName="height" values="0;${8 + k * 6};${8 + k * 6};0" keyTimes="0;.3;.85;1" dur="3s" begin="${k * 0.15}s" repeatCount="indefinite"/><animate attributeName="y" values="30;${22 - k * 6};${22 - k * 6};30" keyTimes="0;.3;.85;1" dur="3s" begin="${k * 0.15}s" repeatCount="indefinite"/></rect>`).join('')}</g>`,
    // A heartbeat line that keeps redrawing itself.
    pulse: `<g><path d="M1 16 H8 L11 8 L16 25 L20 11 L23 16 H29" fill="none" stroke="var(--accent)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="60" stroke-dashoffset="60">
      <animate attributeName="stroke-dashoffset" values="60;0;0;-60" keyTimes="0;.45;.7;1" dur="2.4s" repeatCount="indefinite"/></path></g>`,
    // Three stacked cards fanning out and back.
    cards: `<g>${[2, 1, 0].map((k) => `<rect x="5" y="7" width="20" height="16" rx="3" fill="var(--bg)" stroke="var(--accent)" stroke-width="2" opacity="${1 - k * 0.3}" transform="rotate(0 15 30)"><animateTransform attributeName="transform" type="rotate" values="0 15 30;${(k - 1) * 12} 15 30;${(k - 1) * 12} 15 30;0 15 30" keyTimes="0;.3;.7;1" dur="3.2s" repeatCount="indefinite"/></rect>`).join('')}</g>`,
  };

  // ---------- projects: one linkable card per project ----------
  // Rendered as separate files (project-<id>.svg) so each can be wrapped in its own link.
  const wrap = (text, maxChars) => {
    const lines = [''];
    for (const word of String(text).split(/\s+/)) {
      const cur = lines[lines.length - 1];
      if ((cur + ' ' + word).trim().length > maxChars && cur) lines.push(word);
      else lines[lines.length - 1] = (cur + ' ' + word).trim();
    }
    return lines;
  };
  (config.projects ?? []).forEach((pr, idx) => {
    if (!pr?.name) return;
    const id = slugId(pr.id ?? pr.name);
    const PW = 420, PH = 200;
    const lines = wrap(pr.description ?? '', 56).slice(0, 3);
    const tags = (pr.tags ?? []).slice(0, 4);
    let tx = 24;
    const pills = tags.map((t) => {
      const w = r2(String(t).length * 6.2 + 22);
      const el = `<g transform="translate(${r2(tx)} ${PH - 42})"><rect width="${w}" height="22" rx="11" fill="var(--soft)"/><text x="${r2(w / 2)}" y="15" font-size="11.5" font-weight="600" text-anchor="middle" class="accent">${esc(t)}</text></g>`;
      tx += w + 6;
      return el;
    }).join('');
    out[`project-${id}`] = svg(PW, PH, `${pr.name}: ${pr.description ?? ''}`, `
  ${frame(PW, PH)}${sheen(PW)}
  <g class="rise" style="animation-delay:${r2(idx * 0.15)}s">
    <rect x="24" y="24" width="46" height="46" rx="12" fill="var(--soft)"/>
    <g transform="translate(32 31)">${icons[pr.icon] ?? icons.code}</g>
    <text x="84" y="44" font-size="19" font-weight="700">${esc(pr.name)}</text>
    <text x="84" y="64" font-size="12.5" class="muted">${esc(pr.subtitle ?? 'Open source')}</text>
  </g>
  <g class="rise" style="animation-delay:${r2(idx * 0.15 + 0.15)}s">
    ${lines.map((l, k) => `<text x="24" y="${100 + k * 19}" font-size="13.5" class="muted">${esc(l)}</text>`).join('')}
  </g>
  <g class="rise" style="animation-delay:${r2(idx * 0.15 + 0.3)}s">${pills}</g>
  <g class="nudge"><text x="${PW - 24}" y="44" font-size="13" font-weight="600" text-anchor="end" class="accent">${esc(pr.cta ?? 'View on GitHub')} →</text></g>`, `
    .nudge { animation: nudge 1.8s ease-in-out infinite; }
    @keyframes nudge { 0%, 100% { transform: translateX(0); } 50% { transform: translateX(4px); } }`);
  });
  const cards = (config.build ?? []).slice(0, 9);
  if (cards.length) {
    const BW = 800, pad = 16, gap = 12, cols = 3, cw = (BW - 2 * pad - (cols - 1) * gap) / cols, ch = 104;
    const nrows = Math.ceil(cards.length / cols);
    const BH = pad * 2 + nrows * ch + (nrows - 1) * gap;
    out.build = svg(BW, BH, cards.map((c) => c.title).join(', '), cards.map((c, k) => {
      const x = r2(pad + (k % cols) * (cw + gap)), y = r2(pad + Math.floor(k / cols) * (ch + gap));
      const [l1 = '', l2 = ''] = c.lines ?? [];
      return `<g class="rise" style="animation-delay:${r2(k * 0.12)}s"><g transform="translate(${x} ${y})">
      <rect x="0.5" y="0.5" width="${r2(cw - 1)}" height="${ch - 1}" rx="10" fill="var(--bg)" stroke="var(--border)"/>
      <rect x="12" y="0.5" width="${r2(cw - 24)}" height="2" rx="1" fill="var(--accent)" opacity=".5"/>
      <g transform="translate(18 20)">${icons[c.icon] ?? icons.code}</g>
      <text x="62" y="36" font-size="14" font-weight="700">${esc(c.title)}</text>
      <text x="18" y="72" font-size="12" class="muted">${esc(l1)}</text>
      <text x="18" y="89" font-size="12" class="muted">${esc(l2)}</text>
    </g></g>`;
    }).join('\n  '));
  }

  // ---------- contact ----------
  const ct = config.contact;
  if (ct?.title) {
    const GW = 800, GH = 176;
    const button = ct.button ?? 'Get in touch';
    const bwid = Math.max(170, r2(button.length * 9 + 70));
    const bx = GW - 40 - bwid;
    out.contact = svg(GW, GH, [ct.title, ct.subtitle, ct.line].filter(Boolean).join('. '), `
  <defs><radialGradient id="blob"><stop offset="0" stop-color="var(--accent)" stop-opacity=".22"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></radialGradient></defs>
  ${frame(GW, GH)}${sheen(GW)}
  <circle cx="660" cy="90" r="150" fill="url(#blob)">
    <animate attributeName="cx" values="640;700;640" dur="9s" repeatCount="indefinite"/>
    <animate attributeName="cy" values="70;110;70" dur="7s" repeatCount="indefinite"/>
  </circle>
  <g class="rise">
    <text x="40" y="64" font-size="26" font-weight="700">${esc(ct.title)}</text>
    ${ct.subtitle ? `<text x="40" y="94" font-size="15" class="muted">${esc(ct.subtitle)}</text>` : ''}
  </g>
  ${ct.line ? `<g class="rise" style="animation-delay:.25s"><text x="40" y="136" font-size="14" class="muted">${esc(ct.line)}</text></g>` : ''}
  <g class="rise" style="animation-delay:.4s"><g transform="translate(${bx} 68)">
    <rect class="ring" x="0" y="0" width="${bwid}" height="44" rx="22" fill="none" stroke="var(--accent)" stroke-width="2"/>
    <rect x="0" y="0" width="${bwid}" height="44" rx="22" fill="var(--accent)"/>
    <text x="${r2((bwid - 34) / 2)}" y="28" font-size="15" font-weight="700" text-anchor="middle" style="fill:var(--bg)">${esc(button)}</text>
    <g class="nudge"><text x="${bwid - 34}" y="28" font-size="17" font-weight="700" style="fill:var(--bg)">→</text></g>
  </g></g>`, `
    .ring { transform-box: fill-box; transform-origin: center; animation: ring 2.2s ease-out infinite; }
    @keyframes ring { 0% { opacity: .55; transform: scale(1); } 100% { opacity: 0; transform: scale(1.18, 1.6); } }
    .nudge { animation: nudge 1.6s ease-in-out infinite; }
    @keyframes nudge { 0%, 100% { transform: translateX(0); } 50% { transform: translateX(5px); } }`);
  }

  // ---------- divider ----------
  {
    const DW = 800, DH = 14;
    out.divider = `<svg xmlns="http://www.w3.org/2000/svg" width="${DW}" height="${DH}" viewBox="0 0 ${DW} ${DH}" role="presentation">${style()}
  <defs><linearGradient id="dl" x1="0" x2="1"><stop offset="0" stop-color="var(--border)" stop-opacity="0"/><stop offset=".15" stop-color="var(--border)"/><stop offset=".85" stop-color="var(--border)"/><stop offset="1" stop-color="var(--border)" stop-opacity="0"/></linearGradient>
  <linearGradient id="glow" x1="0" x2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity="0"/><stop offset=".5" stop-color="var(--accent)"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
  <rect x="0" y="${DH / 2 - 0.5}" width="${DW}" height="1" fill="url(#dl)"/>
  <rect x="-200" y="${DH / 2 - 1}" width="200" height="2" rx="1" fill="url(#glow)">
    <animate attributeName="x" values="-200;${DW}" dur="4.5s" repeatCount="indefinite"/>
  </rect>
  <circle cx="${DW / 2}" cy="${DH / 2}" r="3" fill="var(--accent)"><animate attributeName="opacity" values=".35;1;.35" dur="2.4s" repeatCount="indefinite"/></circle>
</svg>
`;
  }

  return { cards: out, summary: { total: cal.totalContributions, thisMonth: thisMonth.count, current: current.len, longest: longest.len } };
}
