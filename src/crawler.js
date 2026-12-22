import * as cheerio from 'cheerio';

export function parseHtml(html) {
  const $ = cheerio.load(html);

  // 1) grab links BEFORE removing nav/header, since navigation holds important links
  const links = $('a[href]')
    .map((_, a) => $(a).attr('href'))
    .get();

  // 2) strip non-content elements, then extract readable text
  $('script, style, noscript, nav, footer, header, iframe, svg').remove();
  const title = $('title').first().text().trim();
  const text = $('body').text().replace(/\s+/g, ' ').trim();

  return { title, text, links };
}