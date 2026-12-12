import test from 'node:test';
import assert from 'node:assert/strict';
import seo from '../lib/seo.js';

const {
  DEFAULT_SITE_URL,
  resolveSiteUrl,
  buildRobotsTxt,
  buildSitemapXml,
  injectSiteUrl
} = seo;

test('resolveSiteUrl uses non-local request host first and falls back to APP_URL on localhost', () => {
  const fromReq = resolveSiteUrl({ headers: { host: 'example.com' } }, 'https://fallback.example.com/');
  assert.equal(fromReq, 'https://example.com');
  const fromLocal = resolveSiteUrl({ headers: { host: 'localhost:3000' } }, 'https://mygame.example.com/');
  assert.equal(fromLocal, 'https://mygame.example.com');
});

test('resolveSiteUrl resolves forwarded headers, localhost without env, and default fallback', () => {
  assert.equal(
    resolveSiteUrl({ headers: { 'x-forwarded-host': 'snake.example.com', 'x-forwarded-proto': 'https' } }),
    'https://snake.example.com'
  );
  assert.equal(
    resolveSiteUrl({ headers: { host: 'localhost:3000' } }),
    'http://localhost:3000'
  );
  assert.equal(resolveSiteUrl(null), DEFAULT_SITE_URL);
});

test('buildRobotsTxt includes allow, socket.io disallow, and sitemap directive', () => {
  const txt = buildRobotsTxt('https://snake.example.com/');
  assert.match(txt, /User-agent: \*/);
  assert.match(txt, /Allow: \//);
  assert.match(txt, /Disallow: \/socket\.io\//);
  assert.match(txt, /Sitemap: https:\/\/snake\.example\.com\/sitemap\.xml/);
});

test('buildSitemapXml renders valid XML urlset with loc and lastmod', () => {
  const xml = buildSitemapXml('https://snake.example.com/', '2026-11-28');
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<loc>https:\/\/snake\.example\.com\/<\/loc>/);
  assert.match(xml, /<lastmod>2026-11-28<\/lastmod>/);
  assert.match(xml, /<priority>1\.0<\/priority>/);
});

test('injectSiteUrl rewrites default URL placeholders to runtime site URL', () => {
  const sample = `<link rel="canonical" href="${DEFAULT_SITE_URL}/"><meta property="og:image" content="${DEFAULT_SITE_URL}/icon-512.png">`;
  const out = injectSiteUrl(sample, 'https://custom.domain.app');
  assert.equal(
    out,
    '<link rel="canonical" href="https://custom.domain.app/"><meta property="og:image" content="https://custom.domain.app/icon-512.png">'
  );
});
