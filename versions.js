// versions.js: every version of the app, newest first. Settings shows this list, and the first entry is the version in use.
export const VERSIONS = [
  { version: '1.0.1', date: '2026-12-29', changes: ['New Toggl time counts after about an hour, without opening Oakey LTM first'] },
  { version: '1.0.0', date: '2026-12-29', changes: [
    'A new design, in light and dark, with a board of tiles you can move, resize, add and remove',
    'Daily heatmap, gauges, rulers, month bars and more, plus Charts and Orbit screens',
    'Ideas list that copies out for Claude',
    'Passcode for each device, with named devices and log-in history',
    'Works fully in airplane mode',
    'A moment to celebrate each finished goal',
  ] },
  { version: '0.2.1', date: '2026-12-29', changes: ['New app icon'] },
  { version: '0.2.0', date: '2026-12-29', changes: ['Goals can take their progress from Personal Bests and Oakey LTM'] },
  { version: '0.1.0', date: '2026-12-29', changes: ['First version: categories, goals with parts, updates, and sync between devices'] },
];
export const VERSION = VERSIONS[0].version;
