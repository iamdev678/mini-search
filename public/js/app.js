import { fetchResults } from './api.js';
import { renderResults, renderLoading, renderMessage } from './render.js';
import { initTheme } from './theme.js';

const $ = (id) => document.getElementById(id);
const form = $('form'), input = $('q'), box = $('results'), meta = $('meta'), hero = $('hero');
let latest = 0;

async function run(term) {
  const id = ++latest;
  hero.classList.replace('pt-[18vh]', 'pt-2');
  meta.textContent = '';
  renderLoading(box);
  try {
    const { results, tookMs } = await fetchResults(term);
    if (id !== latest) return; // a newer search has started
    if (!results.length) return renderMessage(box, `No results for "${term}"`);
    meta.textContent = `${results.length} results in ${tookMs} ms`;
    renderResults(box, results);
  } catch {
    if (id === latest) renderMessage(box, 'Search failed. Is the server running?', 'error');
  }
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const term = input.value.trim();
  if (!term) return;
  history.replaceState(null, '', '?q=' + encodeURIComponent(term));
  run(term);
});

initTheme($('theme'));
const initial = new URLSearchParams(location.search).get('q');
if (initial) { input.value = initial; run(initial); }
