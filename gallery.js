// gallery.js: choosing a block for the board by looking at it. Every choice is the real block, drawn small.
import * as core from './core.js';
import { CATEGORY_CHARTS, GENERAL, GOAL_CHARTS, SIZES, canDot, idOf, kindOf, saveBlock, sizeOf, tile } from './board.js';
import { isThin, withSample } from './sample.js';
import { app, categoryName, categoryOptions, save, scope } from './store.js';
import { $, closeDialog, h, icon, options, removeButton, scroller, showDialog, toast } from './ui.js';

const ABOUT = { focus: 'The few goals you chose for this month', year: 'How far you are, against an even pace', standing: 'A square for every goal, by how it is doing', week: 'What you updated lately, day by day', categories: 'Every category side by side', heat: 'Every day of the year at a glance', months: 'How much each month moved you forward', catchup: 'The goals furthest behind, ready to log', mind: 'The goals without a number, taking turns', goals: 'All of them in one table', recent: 'The last things you logged', orbit: 'Every category as a ring' };
const LOOKS = { auto: 'Whatever suits it best', number: 'One big number', gauge: 'A dial with today’s pace', scale: 'A bar and an even pace', line: 'Its path through the year', months: 'What each month added', heat: 'The days you worked on it', dots: 'One dot for each', parts: 'Each part on its own line', recent: 'The last things you logged', goals: 'Each goal on its own line' };
// Charts that make sense for a goal.
const looksOf = (ix, g) => (core.isMind(ix, g) ? [] : Object.entries(GOAL_CHARTS).filter(([k]) => (k !== 'dots' || canDot(g)) && (k !== 'parts' || g.kind === 'list' || ix.kids(g.id).length) && (!['line', 'months', 'gauge', 'scale'].includes(k) || g.kind !== 'done' || ix.kids(g.id).length)));

// The block as it would be on the board, only smaller.
function peek(b) {
  const draw = () => {
    const view = scope();
    const size = b.size ?? sizeOf(view.ix, b);
    const t = tile({ ...b, size }, view);
    return h('section', { class: `card tile ${size}` }, h('header', {}, h('h2', {}, t.title)), t.body);
  };
  // The board's own category filter does not belong in a preview.
  const category = app.category;
  app.category = null;
  try {
    return h('div', { class: 'peek', 'aria-hidden': 'true', inert: true }, isThin() || b.of === 'focus' ? withSample(draw) : draw());
  } finally {
    app.category = category;
  }
}
const sampled = () => isThin() && h('p', { class: 'muted' }, 'Shown with made-up numbers until you have more of your own.');

const onBoard = () => core.blocks(app.data, app.year);
function add(b) {
  const have = new Set(onBoard().map((x) => x.of));
  // A standard block that was removed comes back under its own id. Anything else is a new one.
  const id = have.has(b.of) || kindOf(b.of) === 'category' ? core.newId() : `block:${b.of}`;
  const block = { id, of: b.of, chart: b.chart ?? null, size: b.size ?? null };
  saveBlock(block, { order: Math.min(-100, ...onBoard().map((x) => x.order)) - 10 });
  closeDialog();
  app.category = null;
  save();
  if (location.hash.length > 2) location.hash = '#/';
  scroller().scrollTo(0, 0);
  toast('Added to the top of your board', () => { saveBlock(block, { deleted: true }); save(); });
}

const shot = (b, name, about, { here, picked, onpick }) => h('button', { type: 'button', class: 'shot', 'aria-label': `${name}. ${about}${here ? '. Already on your board' : ''}`, 'aria-pressed': picked == null ? null : String(picked), onclick: onpick },
  peek(b), h('span', { class: 'shotname' }, h('strong', {}, name), h('small', {}, about)), here ? h('span', { class: 'shottag' }, icon('check', 14), 'On your board') : picked == null ? h('span', { class: 'shottag add' }, icon('plus', 14), 'Add') : picked && h('span', { class: 'shottag add' }, icon('check', 14), 'Chosen'));

export const blockDialog = (block) => (block ? change(block) : gallery());

function gallery() {
  const { ix, all } = scope();
  const have = new Set(onBoard().map((x) => x.of));
  const cats = categoryOptions();
  let tab = 'all';
  let goal = all.find((g) => !core.isMind(ix, g))?.id ?? all[0]?.id;
  let category = cats[0]?.[0];
  const tabs = h('div', { class: 'chips small', role: 'group', 'aria-label': 'What the block is about' });
  const pick = h('div', { class: 'shotpick' });
  const list = h('div', { class: 'shots' });
  const chooser = (label, value, items, onchange) => h('label', {}, h('span', {}, label), h('select', { onchange: (e) => { onchange(e.target.value); draw(); } }, items(value)));
  function draw() {
    tabs.replaceChildren(...[['all', 'The whole year'], all.length && ['goal', 'One goal'], cats.length && ['category', 'One category']].filter(Boolean).map(([id, name]) => h('button', { type: 'button', 'aria-pressed': String(tab === id), onclick: () => { tab = id; draw(); } }, name)));
    pick.hidden = tab === 'all';
    if (tab === 'all') {
      // What is not there yet comes first.
      list.replaceChildren(...Object.entries(GENERAL).sort(([a], [b]) => have.has(a) - have.has(b)).map(([of, name]) => shot({ of }, name, ABOUT[of], { here: have.has(of), onpick: () => add({ of }) })));
    } else if (tab === 'goal') {
      const g = ix.byId.get(goal);
      pick.replaceChildren(chooser('Goal', goal, (v) => [...cats, ['none', 'No category']].map(([id, name]) => [name, all.filter((x) => (id === 'none' ? !cats.some(([c]) => c === x.categoryId) : x.categoryId === id))]).filter(([, l]) => l.length).map(([name, l]) => h('optgroup', { label: name }, options(l.map((x) => [x.id, x.title]), v))), (v) => { goal = v; }));
      const looks = looksOf(ix, g);
      const of = `goal:${goal}`;
      list.replaceChildren(...(looks.length ? looks : [['auto', 'Check-ins']]).map(([chart, name]) => shot({ of, chart }, name, looks.length ? LOOKS[chart] : 'How it has been going, month by month', { onpick: () => add({ of, chart }) })));
    } else {
      pick.replaceChildren(chooser('Category', category, (v) => options(cats, v), (v) => { category = v; }));
      const of = `category:${category}`;
      list.replaceChildren(...Object.entries(CATEGORY_CHARTS).map(([chart, name]) => shot({ of, chart }, name, LOOKS[chart], { onpick: () => add({ of, chart }) })));
    }
    list.parentElement?.scrollTo(0, 0);
  }
  draw();
  showDialog('Add a block', null, h('div', { class: 'shottop' }, tabs, pick), h('div', { class: 'shotbox' }, list, sampled()));
  $('dialog').classList.add('wide');
  $('dialog').querySelector('.dhead > div').append(h('p', { class: 'muted' }, 'Press one to put it on your board. You can move and resize it there.'));
}

// The shape a size has on the board, four columns wide.
const SHAPE = { small: [1, 1], wide: [2, 1], tall: [1, 2], large: [2, 2], full: [4, 1] };
const shape = (size) => h('span', { class: 'shape', 'aria-hidden': 'true' }, Array.from({ length: 8 }, (_, i) => h('i', { class: i % 4 < SHAPE[size][0] && Math.floor(i / 4) < SHAPE[size][1] ? 'on' : null })));

function change(block) {
  const { ix } = scope();
  const kind = kindOf(block.of);
  const g = kind === 'goal' && ix.byId.get(idOf(block.of));
  const looks = g ? looksOf(ix, g) : kind === 'category' ? Object.entries(CATEGORY_CHARTS) : [];
  let { chart, size } = block;
  chart ??= looks[0]?.[0] ?? null;
  const styles = h('div', { class: 'shots' });
  const sizes = h('div', { class: 'sizes', role: 'group', 'aria-label': 'Size' });
  const preview = h('div', { class: 'preview' });
  const draw = () => {
    const now = { of: block.of, chart, size };
    styles.replaceChildren(...looks.map(([k, name]) => shot({ of: block.of, chart: k }, name, LOOKS[k], { picked: k === chart, onpick: () => { chart = k; size = null; draw(); styles.querySelector('[aria-pressed="true"]').focus(); } })));
    sizes.replaceChildren(...Object.entries(SIZES).map(([k, name]) => h('button', { type: 'button', 'aria-pressed': String(k === sizeOf(ix, now)), onclick: () => { size = k; draw(); sizes.querySelector('[aria-pressed="true"]').focus(); } }, shape(k), name)));
    preview.replaceChildren(peek({ ...now, size: sizeOf(ix, now) }));
  };
  draw();
  showDialog(g ? g.title : kind === 'category' ? categoryName(idOf(block.of)) : GENERAL[block.of], 'Change this block',
    h('div', { class: 'shotbox' }, h('h3', {}, 'Size'), sizes, looks.length ? [h('h3', {}, 'Style'), styles] : [h('h3', {}, 'How it will look'), preview], sampled()),
    h('div', { class: 'actions shotend' }, h('button', { type: 'button', class: 'btn primary big', onclick: () => { saveBlock(block, { chart, size: size ?? null }); closeDialog(); save(); } }, 'Save block'),
      removeButton('Remove from board', 'Remove it? Goals are kept', () => {
        saveBlock(block, { deleted: true });
        closeDialog();
        save();
        toast('Block removed', () => { saveBlock(block); save(); });
      })));
  $('dialog').classList.add('wide', ...(looks.length ? [] : ['mid']));
}
