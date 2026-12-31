// reading.js: updating a scripture goal by book and chapter, with a verse if wanted. The chapters are counted by scripture.js.
import * as core from './core.js';
import * as scripture from './scripture.js';
import { app, put, save, today } from './store.js';
import { amount, choice, field, h, withUnit } from './ui.js';

// How a goal is updated by place, or null when it is not: its books, and the goals that hold them. A New Testament goal with
// parts such as Gospels and Acts is updated from the top, and the update goes to the part that has the book.
export function readerOf(ix, goal) {
  const scope = core.scopeIn(ix, goal);
  if (!scope) return null;
  const kids = ix.kids(goal.id);
  if (!kids.length) return { scope, parts: [{ goal, scope }] };
  const parts = kids.map((k) => ({ goal: k, scope: !ix.kids(k.id).length && core.scopeIn(ix, k) })).sort((a, b) => a.scope?.from - b.scope?.from);
  // Every book has to be in exactly one part.
  const whole = parts.every((p, i) => p.scope && p.scope.from === (i ? parts[i - 1].scope.to + 1 : scope.from)) && parts.at(-1).scope.to === scope.to;
  return whole ? { scope, parts } : null;
}
// Where someone is in it: { book, chapter, verse, all }, or null before the start.
export function placeOf(ix, goal) {
  const reader = readerOf(ix, goal);
  if (!reader) return null;
  const at = reader.parts.map((p) => ({ entry: ix.entries(p.goal.id).findLast((e) => e.at), here: scripture.placeNow(p.scope, ix.entries(p.goal.id), p.goal.start ?? 0) })).filter((x) => x.here);
  const latest = at.filter((x) => x.entry && !x.entry.at.filled).sort((a, b) => b.entry.date.localeCompare(a.entry.date) || b.entry.createdAt - a.entry.createdAt)[0];
  return (latest ?? at.at(-1))?.here ?? null;
}
export function placeText(ix, goal) {
  const here = placeOf(ix, goal);
  return here ? scripture.sayPlace(here, scripture.sizeOf(core.scopeIn(ix, goal), here.book)) : '';
}
export const sayEntry = (at) => scripture.sayPlace(at, Object.values(scripture.WORKS).flatMap((w) => w.books).find((b) => b.name === at.book)?.verses.length);

// What an update by place changes: [{ goal, value, at }], one for each part of the goal it moves.
function changes(ix, reader, at) {
  const mine = reader.parts.findIndex((p) => scripture.booksOf(p.scope).some((b) => b.name === at.book));
  return reader.parts.map((p, i) => {
    const books = scripture.booksOf(p.scope);
    // An earlier part is finished along the way, when everything before the place is read.
    const to = i === mine ? at : i < mine && at.all ? { book: books.at(-1).name, chapter: books.at(-1).verses.length, verse: 0, all: true, filled: true } : null;
    if (!to) return null;
    const entries = ix.entries(p.goal.id);
    const start = p.goal.start ?? 0;
    const [was, is] = [scripture.readSoFar(p.scope, entries, start), scripture.readSoFar(p.scope, [...entries, { at: to }], start)];
    if (was.every((n, k) => Math.abs(n - is[k]) < 1e-6)) return null;
    return { goal: p.goal, at: to, value: core.tidy(scripture.chaptersRead(is) - core.valueAt(ix, p.goal)) };
  }).filter(Boolean);
}
const placeFrom = (f) => ({ book: f.get('book'), chapter: Number(f.get('chapter')), verse: Number(f.get('verse') || 0), all: f.get('all') !== 'no' });

// The three choices, starting from where the goal stands, and what they come to.
export function placeFields(goal) {
  const ix = core.index(app.data);
  const reader = readerOf(ix, goal);
  const books = scripture.booksOf(reader.scope);
  const here = placeOf(ix, goal);
  const read = new Map(reader.parts.flatMap((p) => { const r = scripture.readSoFar(p.scope, ix.entries(p.goal.id), p.goal.start ?? 0); return scripture.booksOf(p.scope).map((b, i) => [b.name, r[i]]); }));
  const opt = (value, label, on) => h('option', { value, selected: on }, label);
  const book = h('select', { name: 'book', onchange: () => { fill(scripture.placeIn(books[book.selectedIndex], read.get(book.value))); } },
    books.map((b) => { const n = read.get(b.name); return opt(b.name, `${b.name}${n >= b.verses.length ? ' (read)' : n ? ` (${Math.floor(n)} of ${b.verses.length})` : ''}`, b.name === here?.book); }));
  const chapter = h('select', { name: 'chapter', onchange: () => { verses(0); say(); } });
  const verse = h('select', { name: 'verse', onchange: () => say() });
  const verseField = field('Verse (optional)', verse);
  const before = h('div', { class: 'field' }, h('span', {}, 'What have you read?'), choice('all', [['yes', 'Everything up to here'], ['no', 'Only this book']], here?.all === false ? 'no' : 'yes', () => say()));
  const sum = h('p', { class: 'sum', 'aria-live': 'polite' });
  const el = h('div', { class: 'place' }, field('Book', book), h('div', { class: 'pair' }, field('Finished chapter', chapter), verseField), before, sum);
  const verses = (now) => {
    const n = books[book.selectedIndex].verses[Number(chapter.value) - 1] ?? 0;
    verseField.hidden = !n;
    verse.replaceChildren(opt('', 'All of it', !now), ...Array.from({ length: Math.max(0, n - 1) }, (_, i) => opt(i + 1, `Up to ${i + 1}`, i + 1 === now)));
  };
  const fill = (at) => {
    chapter.replaceChildren(opt(0, 'None yet', !at.chapter), ...books[book.selectedIndex].verses.map((_, i) => opt(i + 1, i + 1, i + 1 === at.chapter)));
    verses(at.verse);
    before.hidden = book.selectedIndex === 0;
    say();
  };
  const say = () => {
    const at = { book: book.value, chapter: Number(chapter.value), verse: Number(verse.value || 0), all: (before.querySelector(':checked')?.value ?? 'yes') !== 'no' };
    const list = changes(ix, reader, at);
    const now = reader.parts.reduce((n, p) => n + core.valueAt(ix, p.goal), 0) + list.reduce((n, x) => n + x.value, 0);
    sum.textContent = `That makes ${amount(Math.round(now * 10) / 10)} of ${withUnit(goal.target, goal.unit)}.`;
  };
  fill(here ?? { chapter: 0, verse: 0 });
  return [el, h('div', { class: 'pair' }, field('Date', h('input', { name: 'date', type: 'date', required: true, value: today() })), field('Note (optional)', h('input', { name: 'note', maxlength: 200 })))];
}

// Saves what was chosen: { text, undo }, or what is missing.
export function savePlace(goal, f, day = f.get('date')) {
  const ix = core.index(app.data);
  const at = placeFrom(f);
  const list = changes(ix, readerOf(ix, goal), at);
  if (!list.length) return 'That is where you already are. Choose a new place first.';
  const note = (f.get('note') ?? '').trim();
  const made = list.map((x) => put('entries', { goalId: x.goal.id, value: x.value, at: x.at, date: day, note: x.at === at ? note : '' }));
  save();
  return { text: sayEntry(at), entry: made.at(-1), undo: () => { for (const e of made) put('entries', { ...e, deleted: true }); save(); } };
}
