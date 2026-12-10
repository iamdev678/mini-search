const STOPWORDS = new Set(['the','a','an','and','or','of','to','in','is','it','on','for','with','as','at','by','this','that']);

export function tokenize(text = '') {
  const out = [];
  (text.toLowerCase().match(/[a-z0-9]+/g) || []).forEach((term, position) => {
    if (!STOPWORDS.has(term)) out.push({ term, position }); // keep original position
  });
  return out;
}