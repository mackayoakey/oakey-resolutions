// sample.js: made-up numbers on the person's own goals, for previews and for looking at the charts before the year has begun.
// Nothing here is ever saved.
import * as core from './core.js';
import { app, pretend } from './store.js';

const DAY = (year) => `${year}-08-18`;

function build(data, year) {
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const days = core.daysOf(year).filter((d) => d <= DAY(year));
  const goals = core.alive(data.goals).filter((g) => g.year === year);
  const parents = new Set(goals.map((g) => g.parentId));
  const entries = [];
  const add = (g, date, value) => entries.push({ id: `sample:${entries.length}`, goalId: g.id, date, value, feed: Boolean(g.source), createdAt: new Date(`${date}T09:00`).getTime(), updatedAt: 0 });
  for (const g of goals) {
    if (g.kind === 'list' || (parents.has(g.id) && g.kind !== 'mind')) continue;
    const speed = 0.7 + random() * 0.55;
    if (g.kind === 'done') {
      if (random() < 0.5) add(g, days[Math.floor(random() * days.length)], 1);
    } else if (g.kind === 'mind') {
      for (let i = 20; i < days.length; i += 45) add(g, days[i], 2 + Math.floor(random() * 3));
    } else {
      const start = g.start ?? 0;
      const span = (g.target - start) * (days.length / 365) * speed;
      const whole = Number.isInteger(g.target) && Math.abs(g.target - start) > 1;
      const round = (n) => (whole ? Math.round(n) : Math.round(n * 100) / 100);
      const times = Math.max(1, Math.min(40, whole ? Math.floor(Math.abs(span)) : 24));
      const on = Array.from({ length: times }, () => Math.floor(Math.sqrt(random()) * days.length)).sort((a, b) => a - b);
      let sum = 0;
      on.forEach((d, i) => {
        const next = round((span * (i + 1)) / times);
        if (g.kind === 'level') add(g, days[d], round(start + (span * (d + 1)) / days.length));
        else if (next !== sum) add(g, days[d], next - sum);
        sum = next;
      });
    }
  }
  const month = DAY(year).slice(0, 7);
  const picked = data.settings.findLast((s) => s.id.startsWith(`focus:${year}`) && s.goals?.length)?.goals ?? goals.filter((g) => !g.parentId).slice(0, 4).map((g) => g.id);
  return { ...data, entries, settings: [...data.settings.filter((s) => !/^(focus|recap):/.test(s.id)), { id: `focus:${month}`, goals: picked }, { id: `recap:${core.monthBefore(month)}` }] };
}

// Too little has been logged this year for a chart to show much.
export const isThin = () => {
  const goals = new Set(app.data.goals.filter((g) => g.year === app.year).map((g) => g.id));
  return core.alive(app.data.entries).filter((e) => goals.has(e.goalId) && e.date.startsWith(`${app.year}-`)).length < 15;
};

let made = null;
export function withSample(draw) {
  if (!made || made.year !== app.year || Date.now() - made.at > 5000) made = { at: Date.now(), year: app.year, data: build(app.data, app.year) };
  return pretend(made.data, DAY(app.year), draw);
}
