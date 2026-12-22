export function makeSnippet(text, queryTerms, windowWords = 30, open = '**', close = '**') {
  if (!text) return '';
  const words = text.split(/\s+/).filter(Boolean);
  const terms = new Set(queryTerms);
  const hits = words.map((w) => (w.toLowerCase().match(/[a-z0-9]+/g) || []).some((x) => terms.has(x)));
  const mark = (w) => w.replace(/[a-z0-9]+/gi, (m) => (terms.has(m.toLowerCase()) ? open + m + close : m));

  let best = 0, bestCount = -1, count = 0;
  for (let i = 0; i < words.length; i++) {
    if (hits[i]) count++;
    if (i >= windowWords && hits[i - windowWords]) count--;
    if (count > bestCount) { bestCount = count; best = Math.max(0, i - windowWords + 1); }
  }
  const end = Math.min(words.length, best + windowWords);
  const body = words.slice(best, end).map((w, i) => (hits[best + i] ? mark(w) : w)).join(' ');
  return `${best > 0 ? '… ' : ''}${body}${end < words.length ? ' ...' : ''}`;
}