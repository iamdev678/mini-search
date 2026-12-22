export async function fetchResults(query) {
  const res = await fetch('/api/search?q=' + encodeURIComponent(query));
  if (!res.ok) throw new Error('Search failed');
  return res.json();
}
