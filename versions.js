// versions.js: every version of the app, newest first. Settings shows this list, and the first entry is the version in use.
// Every change to the app gets one: x.y.0 for something new, and x.y.z for a fix. A test checks this against `main`.
export const VERSIONS = [
  { version: '2.0.0', date: '2026-12-30', changes: [
    'A new Update window: larger, with a panel of its own color for each category. Change the number itself, up or down, and it saves by itself. Type +5 to add 5',
    'A new Charts page about the whole year: where you are heading, what is ahead and behind, what moved, where your updates go, and your rhythm. Move, resize or hide any chart, or press Choose charts',
    'Add a block shows every block as it will look, and one press puts it on the board',
    'The board: a square for every goal instead of a bar, focus goals in equal cards, all categories on one line, and a straight line for an even pace',
    'A new heatmap: one unbroken year, with the days of the week, and shades that fit how often you update',
    'On a computer the side menu stands still, pages no longer bounce, and a page that fits does not scroll',
    'Settings, General is shorter and tidier',
    'Ideas: each has its date and time, Later is folded away, and a whole list can be moved to Done',
    'The bottom of the menu says when the last sync was',
    'The icon beside the name, with its orange sun in it',
    'The next year joins the year menu each July',
  ] },
  { version: '1.9.1', date: '2026-12-29', changes: [
    'Smoother scrolling: the page no longer redraws itself while you scroll, and only does so when something changed',
  ] },
  { version: '1.9.0', date: '2026-12-29', changes: [
    'Goals can follow Lexium: words known, learned and read, pages, and books finished, for each language and all together. Settings, Sync shows whether it can be read',
  ] },
  { version: '1.8.0', date: '2026-12-29', changes: [
    'Choose up to 5 goals to focus on each month. They come first on the board',
    'A recap of each month: what was finished, what moved, and what slipped. It shows up on the board when a month ends, and Charts has them all',
    'Give a book its number of pages, and a half-read book counts as half',
    'Goals have a size: S, M, L or XL. Bigger ones count for more in every average',
    'The Goals page is one line for each category until you open it',
    'A quiet line says what each goal needs this week',
    'Change any past update: its amount, day or note',
    'Journal, in Charts or under J: every note and check-in in one place',
  ] },
  { version: '1.7.0', date: '2026-12-29', changes: [
    'Catch up goes through your goals one at a time, starting with the one that has waited longest. Save, skip, or stop at any point. It is on the board, in the Update window, and under R',
  ] },
  { version: '1.6.0', date: '2026-12-29', changes: [
    'Update any goal from one window: press Update, find the goal, and change it right there',
    'A new board about the whole year: where your goals stand, the last 7 days, every category, and progress each month. Tiles for single goals are only there if you add them',
    'Orbit fits on one page. Press a category to see what is inside it',
    'Each category in Goals has a ⋯ menu to edit, move, or delete it, and to reorder them all',
    'The month table in Charts is grouped by category, and each category unfolds into its goals',
    'Keyboard shortcuts for every tab and more. Settings lists them, and so does pressing ?',
    'Ideas: one press copies the Sooner list, each list has Delete all, and ideas no longer have a type',
    'The year menu has its own look, and Settings opens on General with Ideas last',
  ] },
  { version: '1.5.0', date: '2026-12-29', changes: [
    'No more sign-in. Paste your token once on each device, and after that it only asks for your passcode',
    'Only devices with “Mackay” in their name are let in',
    'Press the year to choose another one. Years start at 2027',
    'Settings has a Version history button, a check for updates, and a way to restore a backup',
  ] },
  { version: '1.4.0', date: '2026-12-29', changes: [
    'Goals to keep in mind: no number, just a quick check-in. The board brings them back through the year',
    'List goals, such as 12 books: add them as you go, with a language for each, and let one count when another goal is done',
    'Goals can follow bests beaten, a 10K or half-marathon run, and hours of comprehension, conversation and other activities',
    'With only a few things to do, such as 4 visits, a goal is not behind until a whole one is due',
    'Long lists of goals fold up by category on the board',
  ] },
  { version: '1.3.0', date: '2026-12-29', changes: [
    'The Goals tab makes categories and subcategories, with a plus on each to add a goal there',
    'A new goal window that fits any goal: a total, something regular, a level, a limit, or something to finish',
    'Type a name like “Read 24 books” or “Run 3 times a week” and the rest fills itself in',
    'Parts are now called sub-goals, and can be added right from the Goals tab',
    'The board appears once you have 4 goals, and arranges itself as you add more',
    'Up to 8 goals get their own tile, shared between categories. Every goal is in the All goals table',
    'If you move tiles yourself, your order is kept. “Arrange the board for me” hands it back',
  ] },
  { version: '1.2.0', date: '2026-12-29', changes: [
    'Sign in with your Lexium email and password, once on each device. No more pasting tokens',
  ] },
  { version: '1.1.0', date: '2026-12-29', changes: [
    'Every screen says so when a device is not connected, or has stopped syncing, with a button to connect',
    'Connecting a device keeps the goals already on it and joins them with your other devices',
    'Changes from another device show up within about a minute while the app is open',
  ] },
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
