// share.js: what leaves the app, and only when asked: a picture of the year, and a page of chosen goals for the family.
import * as core from './core.js';
import { headline } from './board.js';
import { whereText } from './goals.js';
import { app, categoryName, put, save, scope, today } from './store.js';
import { date, field, h, pct, showDialog, toast } from './ui.js';

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const isPhone = () => matchMedia('(pointer: coarse)').matches;

// ---------- the year on one page ----------

// Always light, on any device, since it is made to be printed.
const PAPER = { page: '#dfe0da', card: '#ffffff', ink: '#1b1c1a', muted: '#5d5f5a', track: '#d9dad4', sun: '#ea5410', heat: ['#e9eae5', '#f8bd9c', '#f08a52', '#d9541a', '#96300a'] };
const COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const [W, H, M] = [1800, 2400, 100];

function drawPoster(canvas, names) {
  const c = canvas.getContext('2d');
  const ix = core.index(app.data, today());
  const all = ix.goals.filter((g) => g.year === app.year && !g.parentId);
  const cats = core.categories(app.data).filter((x) => !x.parentId);
  const { p } = headline(ix, all);
  const acts = core.activity(ix, all, app.year);
  const updates = [...acts.values()].reduce((n, l) => n + l.length, 0);
  const done = core.measured(ix, all).filter((g) => core.progressAt(ix, g) >= 1).length;
  const font = (size, weight = 600) => { c.font = `${weight} ${size}px 'Hanken Grotesk', system-ui, sans-serif`; };
  const text = (words, x, y, color = PAPER.ink, align = 'left') => { c.fillStyle = color; c.textAlign = align; c.fillText(words, x, y); };
  const box = (x, y, w, height, r, color) => { c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, height, r); c.fill(); };
  const sun = (x, y, r) => { c.fillStyle = PAPER.sun; c.beginPath(); c.arc(x, y, r, 0, 2 * Math.PI); c.fill(); };
  const fit = (words, room) => { if (c.measureText(words).width <= room) return words; let s = words; while (s && c.measureText(`${s}…`).width > room) s = s.slice(0, -1); return `${s.trimEnd()}…`; };
  c.fillStyle = PAPER.page;
  c.fillRect(0, 0, W, H);

  // The year, whose zero is the sun from the icon.
  font(400, 800);
  c.letterSpacing = '-18px';
  let x = M - 14;
  let sunny = false;
  for (const d of String(app.year)) {
    if (d === '0' && !sunny) { sun(x + 146, 320, 130); x += 290; sunny = true; } else { text(d, x, 460); x += c.measureText(d).width; }
  }
  c.letterSpacing = '0px';
  font(170, 800);
  text(pct(p), W - M, 330, PAPER.ink, 'right');
  font(38);
  text('of the year’s goals', W - M, 392, PAPER.muted, 'right');
  text(date(today() > `${app.year}-12-31` ? `${app.year}-12-31` : today(), { month: 'long', year: 'numeric' }), W - M, 446, PAPER.muted, 'right');

  // Every day of it.
  box(M, 540, W - 2 * M, 420, 26, PAPER.card);
  const days = core.daysOf(app.year);
  const lead = (core.weekday(days[0]) + 6) % 7;
  const weeks = Math.ceil((lead + days.length) / 7);
  const cell = (W - 2 * M - 80) / weeks;
  const most = [...acts.values()].map((l) => l.length).sort((a, b) => a - b);
  const top = Math.max(4, most[Math.floor(most.length * 0.95)] ?? 0);
  days.forEach((d, i) => {
    const n = acts.get(d)?.length ?? 0;
    box(M + 40 + Math.floor((lead + i) / 7) * cell, 632 + ((lead + i) % 7) * cell, cell - 5, cell - 5, 5, PAPER.heat[n ? Math.min(4, Math.ceil((n / top) * 4)) : 0]);
    if (d.endsWith('-01')) { font(28); text(date(d, { day: undefined }), M + 40 + Math.floor((lead + i + 6) / 7) * cell, 610, PAPER.muted); }
  });
  font(34);
  text([count(updates, 'update'), count(acts.size, 'day'), `${done} of ${core.measured(ix, all).length} goals finished`].join('   ·   '), M + 40, 924);

  // Every goal, by category, in two columns.
  const mainOf = (g) => core.categories(app.data).find((x) => x.id === g.categoryId)?.parentId ?? g.categoryId;
  const groups = [...cats.map((k, i) => ({ name: k.name, color: COLORS[i] ?? '#888a82', goals: all.filter((g) => mainOf(g) === k.id) })), { name: 'Other', color: '#888a82', goals: all.filter((g) => !cats.some((k) => k.id === mainOf(g))) }].filter((x) => x.goals.length);
  const [from, to] = [1010, H - 90];
  box(M, from, W - 2 * M, to - from, 26, PAPER.card);
  const wide = (W - 2 * M - 80 - 70) / 2;
  if (names) {
    const rows = groups.flatMap((k) => [{ head: k.name, color: k.color }, ...k.goals.map((g) => ({ g, color: k.color }))]);
    let half = Math.ceil(rows.length / 2);
    if (rows[half - 1]?.head && rows.length > 2) half--; // A name does not end up alone at the bottom.
    const high = Math.min(100, (to - from - 70) / Math.max(half, rows.length - half));
    const size = Math.min(38, high * 0.6);
    rows.forEach((r, i) => {
      const left = M + 40 + (i >= half ? wide + 70 : 0);
      const y = from + 35 + (i >= half ? i - half : i) * high;
      const base = y + high * 0.66;
      if (r.head) { font(size * 1.06, 800); text(fit(r.head, wide), left, base, r.color); return; }
      const mind = core.isMind(ix, r.g);
      const v = mind ? 0 : core.progressAt(ix, r.g);
      font(size, 500);
      text(fit(r.g.title, wide * 0.6), left, base);
      if (mind) return text('kept in mind', left + wide, base, PAPER.muted, 'right');
      const bar = left + wide * 0.64;
      box(bar, base - size * 0.52, wide * 0.24, size * 0.36, size * 0.18, PAPER.track);
      if (v > 0) box(bar, base - size * 0.52, Math.max(size * 0.36, wide * 0.24 * v), size * 0.36, size * 0.18, r.color);
      font(size, 700);
      text(pct(v), left + wide, base, PAPER.ink, 'right');
    });
  } else {
    // Without names: a ring for each goal, in the color of its category.
    const list = groups.flatMap((k) => k.goals.filter((g) => !core.isMind(ix, g)).map((g) => ({ color: k.color, v: core.progressAt(ix, g) })));
    const [w, tall] = [W - 2 * M - 80, to - from - 80];
    let per = 1;
    while (Math.ceil(list.length / per) * (w / per) > tall) per++;
    const size = Math.min(w / per, 300);
    const rowsN = Math.ceil(list.length / per);
    list.forEach(({ color, v }, i) => {
      const inRow = i >= (rowsN - 1) * per ? list.length - (rowsN - 1) * per : per;
      const cx = W / 2 + ((i % per) - (inRow - 1) / 2) * size;
      const cy = from + (to - from) / 2 + (Math.floor(i / per) - (rowsN - 1) / 2) * size;
      const r = size * 0.36;
      c.lineWidth = size * 0.1;
      c.lineCap = 'round';
      c.strokeStyle = PAPER.track;
      c.beginPath(); c.arc(cx, cy, r, 0, 2 * Math.PI); c.stroke();
      c.strokeStyle = color;
      if (v > 0) { c.beginPath(); c.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * v); c.stroke(); }
      font(size * 0.19, 700);
      text(pct(v), cx, cy + size * 0.065, PAPER.ink, 'center');
    });
  }
}

export async function posterDialog() {
  const canvas = h('canvas', { width: W, height: H, class: 'poster', role: 'img', 'aria-label': `${app.year} on one page` });
  const names = h('input', { type: 'checkbox', checked: true, onchange: () => drawPoster(canvas, names.checked) });
  const send = () => {
    // In one go, because a phone only opens its share sheet right after a press.
    const file = new File([Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), (x) => x.charCodeAt(0))], `resolutions-${app.year}.png`, { type: 'image/png' });
    // On a phone the share sheet has "Save Image" and "Print".
    if (isPhone() && navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
    const link = h('a', { href: URL.createObjectURL(file), download: file.name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  };
  await document.fonts.load("800 40px 'Hanken Grotesk'").catch(() => {});
  drawPoster(canvas, true);
  showDialog(`${app.year} on one page`, null, canvas, h('label', { class: 'check' }, names, h('span', {}, 'With the names of the goals')),
    h('div', { class: 'actions' }, h('button', { class: 'btn primary big', onclick: send }, isPhone() ? 'Save or send' : 'Save picture'), h('button', { class: 'btn', onclick: () => print() }, 'Print')));
}

// ---------- the family page ----------

const colorOf = (g) => { const cats = core.categories(app.data); const c = cats.find((x) => x.id === g.categoryId); const at = cats.filter((x) => !x.parentId).findIndex((x) => x.id === (c?.parentId ?? c?.id)); return at < 0 || at > 7 ? 0 : at + 1; };

export function familyDialog() {
  const { ix, all, cats } = scope();
  const was = app.data.settings.find((x) => x.id === 'family' && !x.deleted);
  const had = new Set(was?.goals ?? []);
  const list = all.filter((g) => !core.isMind(ix, g));
  const groups = [...cats.map((c) => [categoryName(c.id), list.filter((g) => g.categoryId === c.id)]), ['No category', list.filter((g) => !cats.some((c) => c.id === g.categoryId))]].filter(([, l]) => l.length);
  const error = h('p', { class: 'error', role: 'alert' });
  const title = h('input', { name: 'title', maxlength: 60, value: was?.title ?? '', placeholder: `Our ${app.year} goals` });
  const picks = groups.map(([name, l]) => h('fieldset', { class: 'picks' }, h('legend', {}, name), l.map((g) => h('label', {}, h('input', { type: 'checkbox', name: 'goal', value: g.id, checked: had.has(g.id) }), h('span', {}, g.title)))));
  const form = h('form', { oninput: () => { error.textContent = ''; }, onsubmit: (e) => { e.preventDefault(); use('send'); } });
  // Everything on the page is in the link itself, after the #, which a browser never sends to the website.
  const make = () => {
    const ids = new Set(new FormData(form).getAll('goal'));
    const goals = all.filter((g) => ids.has(g.id));
    if (!goals.length) { error.textContent = 'Choose at least one goal.'; return null; }
    if (goals.length > 60) { error.textContent = `That is ${goals.length}. Choose 60 at most.`; return null; }
    const other = (was?.goals ?? []).filter((id) => !all.some((g) => g.id === id)); // another year's choice stays
    if (title.value.trim() !== (was?.title ?? '') || [...ids].sort().join() !== [...had].filter((id) => all.some((g) => g.id === id)).sort().join()) { put('settings', { id: 'family', title: title.value.trim(), goals: [...other, ...ids] }); save(); }
    const packed = core.packShare({ title: title.value.trim() || `Our ${app.year} goals`, date: today(), goals: goals.map((g) => ({ title: g.title, p: core.progressAt(ix, g), where: g.kind === 'done' && !ix.kids(g.id).length ? '' : whereText(ix, g), color: colorOf(g) })) });
    return `${new URL('family.html', location.href.split('#')[0])}#${packed}`;
  };
  const use = async (how) => {
    const url = make();
    if (!url) return;
    if (how === 'see') return void window.open(url, '_blank', 'noopener');
    if (isPhone() && navigator.share) return navigator.share({ title: title.value.trim() || `Our ${app.year} goals`, url }).catch(() => {});
    try {
      await navigator.clipboard.writeText(url);
      toast('Link copied');
    } catch {
      toast('This browser did not allow copying');
    }
  };
  form.append(h('p', { class: 'muted' }, 'Only the goals you check, as they are today. Whoever has the link can see them, without a passcode. The link holds the page itself, so nothing is put online, and it stays as it is until you send a new one.'),
    field('Title', title), ...picks, error, h('div', { class: 'actions' }, h('button', { class: 'btn primary big' }, isPhone() ? 'Send the link' : 'Copy the link'), h('button', { type: 'button', class: 'btn', onclick: () => use('see') }, 'See the page')));
  showDialog('A page for the family', null, form);
}
