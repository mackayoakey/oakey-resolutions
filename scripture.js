// scripture.js: the books, chapters and verses of the New Testament and the Book of Mormon, so a reading goal can be
// updated by place ("Mosiah 5") and the app counts the chapters. Verse numbers follow the King James text.
const N = (name, verses) => ({ name, verses: verses.split(' ').map(Number) });
export const WORKS = {
  nt: { name: 'New Testament', books: [
    N('Matthew', '25 23 17 25 48 34 29 34 38 42 30 50 58 36 39 28 27 35 30 34 46 46 39 51 46 75 66 20'),
    N('Mark', '45 28 35 41 43 56 37 38 50 52 33 44 37 72 47 20'),
    N('Luke', '80 52 38 44 39 49 50 56 62 42 54 59 35 35 32 31 37 43 48 47 38 71 56 53'),
    N('John', '51 25 36 54 47 71 53 59 41 42 57 50 38 31 27 33 26 40 42 31 25'),
    N('Acts', '26 47 26 37 42 15 60 40 43 48 30 25 52 28 41 40 34 28 41 38 40 30 35 27 27 32 44 31'),
    N('Romans', '32 29 31 25 21 23 25 39 33 21 36 21 14 23 33 27'),
    N('1 Corinthians', '31 16 23 21 13 20 40 13 27 33 34 31 13 40 58 24'),
    N('2 Corinthians', '24 17 18 18 21 18 16 24 15 18 33 21 14'),
    N('Galatians', '24 21 29 31 26 18'),
    N('Ephesians', '23 22 21 32 33 24'),
    N('Philippians', '30 30 21 23'),
    N('Colossians', '29 23 25 18'),
    N('1 Thessalonians', '10 20 13 18 28'),
    N('2 Thessalonians', '12 17 18'),
    N('1 Timothy', '20 15 16 16 25 21'),
    N('2 Timothy', '18 26 17 22'),
    N('Titus', '16 15 15'),
    N('Philemon', '25'),
    N('Hebrews', '14 18 19 16 14 20 28 13 28 39 40 29 25'),
    N('James', '27 26 18 17 20'),
    N('1 Peter', '25 25 22 19 14'),
    N('2 Peter', '21 22 18'),
    N('1 John', '10 29 24 21 21'),
    N('2 John', '13'),
    N('3 John', '14'),
    N('Jude', '25'),
    N('Revelation', '20 29 22 11 14 17 17 13 21 11 19 17 18 20 8 21 18 24 21 15 27 21'),
  ] },
  bom: { name: 'Book of Mormon', books: [
    N('1 Nephi', '20 24 31 38 22 6 22 38 6 22 36 23 42 30 36 39 55 25 24 22 26 31'),
    N('2 Nephi', '32 30 25 35 34 18 11 25 54 25 8 22 26 6 30 13 25 22 21 34 16 6 22 32 30 33 35 32 14 18 21 9 15'),
    N('Jacob', '19 35 14 18 77 13 27'),
    N('Enos', '27'),
    N('Jarom', '15'),
    N('Omni', '30'),
    N('Words of Mormon', '18'),
    N('Mosiah', '18 41 27 30 15 7 33 21 19 22 29 37 35 12 31 15 20 35 29 26 36 16 39 25 24 39 37 20 47'),
    N('Alma', '33 38 27 20 62 8 27 32 34 32 46 37 31 29 19 21 39 43 36 30 23 35 18 30 17 37 30 14 17 60 38 43 23 41 16 30 47 15 19 26 15 31 54 24 24 41 36 25 30 40 37 40 23 24 35 57 36 41 13 36 21 52 17'),
    N('Helaman', '34 14 37 26 52 41 29 28 41 19 38 26 39 31 17 25'),
    N('3 Nephi', '30 19 26 33 26 30 26 25 22 19 41 48 34 27 24 20 25 39 36 46 29 17 14 18 6 21 33 40 9 2'),
    N('4 Nephi', '49'),
    N('Mormon', '19 29 22 23 24 22 10 41 37'),
    N('Ether', '43 25 28 19 6 30 27 26 35 34 23 41 31 31 34'),
    N('Moroni', '4 3 4 3 2 9 48 30 26 34'),
  ] },
};

// ---------- which books a goal covers ----------

const NAMED = [ // what people call a group of New Testament books: the first and the last
  [/\bgospels\b/i, 0, 3], [/\bacts\b/i, 4, 4], [/\bpaul/i, 5, 17],
];
const has = (title, name) => new RegExp(`(?<![\\w]|\\d )${name}(?!\\w)`, 'i').test(title);
const chaptersIn = (books, from, to) => books.slice(from, to + 1).reduce((n, b) => n + b.verses.length, 0);

// The books a goal of chapters is about: { work, from, to }, where from and to are places in the work's list. null for any other
// goal. The name says it ("Read the New Testament"), and goal.scripture ("nt", "bom" or "off") when the person chose. A part of
// such a goal, or a goal about one book, has to have as many chapters as its books do.
export function scopeOf(goal, parent) {
  if (goal.kind !== 'total' || goal.source || goal.scripture === 'off' || !/^chapters?$/i.test(goal.unit ?? '')) return null;
  const all = (work) => ({ work, from: 0, to: WORKS[work].books.length - 1 });
  const named = Object.keys(WORKS).find((k) => goal.title.toLowerCase().includes(WORKS[k].name.toLowerCase()));
  const above = parent && scopeOf(parent);
  if (!above && (goal.scripture || named)) return all(goal.scripture || named);
  for (const work of above ? [above.work] : Object.keys(WORKS)) {
    const { books } = WORKS[work];
    const group = work === 'nt' && NAMED.find(([name]) => name.test(goal.title));
    const found = books.map((b, i) => (has(goal.title, b.name) ? i : -1)).filter((i) => i >= 0);
    const [from, to] = group ? [group[1], group[2]] : [found[0], found.at(-1)];
    if (from != null && chaptersIn(books, from, to) === goal.target) return { work, from, to };
  }
  return null;
}

// ---------- how far each book has been read ----------
// An update made by place carries at: { book, chapter, verse, all }. The chapter is finished, or read up to the verse when there
// is one, and all says that every book before it is read too. Updates with only a number fill the chapters in order.

export const booksOf = (scope) => WORKS[scope.work].books.slice(scope.from, scope.to + 1);
export function readSoFar(scope, entries, start = 0) {
  const books = booksOf(scope);
  const read = books.map(() => 0);
  let front = -1; // the book reached by reading in order
  const add = (n) => {
    if (n > 0) for (let i = 0; i < read.length && n > 0; i++) { const more = Math.min(n, books[i].verses.length - read[i]); read[i] += more; n -= more; }
    else for (let i = read.length - 1; i >= 0 && n < 0; i--) { const less = Math.min(-n, read[i]); read[i] -= less; n += less; }
  };
  add(start);
  for (const { at, value } of entries) {
    const i = at ? books.findIndex((b) => b.name === at.book) : -1;
    if (i < 0) { add(value); continue; }
    if (at.all) {
      for (let k = 0; k < i; k++) read[k] = books[k].verses.length;
      // Going back to an earlier place takes back what was only counted by being before the old one.
      for (let k = i + 1; k <= front; k++) read[k] = 0;
      front = i;
    }
    read[i] = place(books[i], at);
  }
  return read;
}
const place = (book, { chapter, verse }) => (!chapter ? 0 : verse && verse < book.verses[chapter - 1] ? chapter - 1 + verse / book.verses[chapter - 1] : chapter);
export const chaptersRead = (read) => Math.round(read.reduce((a, b) => a + b, 0) * 1e4) / 1e4;

// The place a number of chapters into a book comes to.
export function placeIn(book, n) {
  const whole = Math.floor(n + 1e-6);
  const verse = Math.round((n - whole) * (book.verses[whole] ?? 0));
  return verse > 0 ? { chapter: whole + 1, verse } : { chapter: whole, verse: 0 };
}
// Where someone is: the book of the last update, or the furthest one with anything read. null before the start.
export function placeNow(scope, entries, start = 0) {
  const books = booksOf(scope);
  const read = readSoFar(scope, entries, start);
  const last = entries.findLast((e) => e.at)?.at;
  const named = books.findIndex((b) => b.name === last?.book);
  const i = named >= 0 && read[named] ? named : read.findLastIndex((n) => n > 0);
  return i < 0 ? null : { book: books[i].name, ...placeIn(books[i], read[i]), all: last?.all ?? true };
}
export const sayPlace = ({ book, chapter, verse }, chapters = 0) => (!chapter ? `${book}, not started` : chapters === 1 && !verse ? book : `${book} ${chapter}${verse ? `:${verse}` : ''}`);
export const sizeOf = (scope, name) => booksOf(scope).find((b) => b.name === name)?.verses.length ?? 0;
