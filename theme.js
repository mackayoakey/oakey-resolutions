// Runs before the page is drawn, so the chosen look never flashes. Each device keeps its own choice.
(() => {
  let look = 'auto';
  try { look = localStorage.getItem('resolutions.theme') || 'auto'; } catch { /* Uses the device's look. */ }
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const apply = () => {
    const on = look === 'dark' || (look === 'auto' && dark.matches);
    document.documentElement.dataset.theme = on ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]').content = on ? '#121311' : '#dfe0da';
  };
  dark.addEventListener('change', apply);
  apply();
  window.look = { get: () => look, set(next) { look = next; try { localStorage.setItem('resolutions.theme', next); } catch { /* Lasts until the app closes. */ } apply(); } };
})();
