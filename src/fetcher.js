import { USER_AGENT } from './robots.js';

export async function fetchHtml(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
    signal: AbortSignal.timeout(10000), // never wait forever
    redirect: 'follow',
  });

  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const type = res.headers.get('content-type') || '';
  if (!type.includes('text/html')) throw new Error(`Not HTML: ${type}`);

  return { status: res.status, html: await res.text(), finalUrl: res.url };
}