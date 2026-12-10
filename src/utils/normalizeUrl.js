const SKIP_EXT = /\.(jpg|jpeg|png|gif|svg|webp|pdf|zip|gz|mp4|mp3|css|js|ico|xml)$/i;

export function normalizeUrl(raw, base) {
  try {
    const u = new URL(raw, base); // resolves relative links like "/page/2/" against the base
    if (!['http:', 'https:'].includes(u.protocol)) return null; // drops mailto:, javascript:
    if (SKIP_EXT.test(u.pathname)) return null;

    u.hash = ''; // #section doesn't change the page

    if (u.protocol === 'http:') u.protocol = 'https:'; // http and https are the same page here
    u.pathname = u.pathname.replace(/\/page\/1\/?$/, '') || '/'; // /tag/life/page/1 -> /tag/life

    for (const key of [...u.searchParams.keys()]) {
      if (key.startsWith('utm_')) u.searchParams.delete(key); // tracking params
    }
    u.searchParams.sort(); // ?a=1&b=2 and ?b=2&a=1 are the same page
    if (u.pathname.length > 1 && u.pathname.endsWith('/')) {
      u.pathname = u.pathname.slice(0, -1);
    }
    return u.toString();
  } catch {
    return null;
  }
}