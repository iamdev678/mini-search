const el = (tag, className, text) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

function card(r) {
  const root = el('article', 'card bg-base-100 shadow-sm transition hover:shadow-md');
  const body = el('div', 'card-body gap-1 p-5');
  const url = el('div', 'truncate text-xs text-success', r.url);
  const link = el('a', 'link link-hover link-primary text-lg font-semibold', r.title);
  link.href = r.url;
  const snippet = el('p', 'text-sm leading-relaxed');
  snippet.innerHTML = r.snippet; // server escapes the text; only <mark> remains
  body.append(url, link, snippet);
  root.append(body);
  return root;
}

export const renderResults = (box, results) => box.replaceChildren(...results.map(card));

export const renderLoading = (box) =>
  box.replaceChildren(...[1, 2, 3].map(() => el('div', 'skeleton h-28 w-full')));

export const renderMessage = (box, text, type = 'info') =>
  box.replaceChildren(el('div', `alert alert-soft alert-${type}`, text));
