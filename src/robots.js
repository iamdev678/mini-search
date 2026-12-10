import robotsParser from 'robots-parser';

export const USER_AGENT = 'LearnBot/0.1 (student project)';
const cache = new Map(); // origin -> parsed robots rules

async function getRobots(origin) {
  if (cache.has(origin)) return cache.get(origin);

  const robotsUrl = `${origin}/robots.txt`;
  let body = '';
  try {
    const res = await fetch(robotsUrl, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) body = await res.text();
  } catch {
    // no robots.txt reachable -> treat as allow-all
  }
  const robots = robotsParser(robotsUrl, body);
  cache.set(origin, robots);
  return robots;
}

export async function isAllowed(url) {
  const robots = await getRobots(new URL(url).origin);
  return robots.isAllowed(url, USER_AGENT) !== false;
}

export async function getCrawlDelayMs(url) {
  const robots = await getRobots(new URL(url).origin);
  const delay = robots.getCrawlDelay(USER_AGENT);
  return delay ? delay * 1000 : null;
}