'use strict';

const DEFAULT_SITE_URL = 'https://ais-pre-oft6m7tlrpbbggyq72nddx-923068173755.europe-west2.run.app';

function stripTrailingSlash(url) {
  return String(url || '').replace(/\/+$/, '');
}

function escapeXml(str) {
  return String(str).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&apos;'
  }[ch]));
}

function resolveSiteUrl(req, envAppUrl) {
  let localFallback = '';
  if (req && req.headers) {
    const rawHost = req.headers['x-forwarded-host'] || req.headers.host;
    if (rawHost && typeof rawHost === 'string') {
      const host = rawHost.split(',')[0].trim();
      if (host) {
        const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');
        const rawProto = req.headers['x-forwarded-proto'];
        let proto = rawProto && typeof rawProto === 'string'
          ? rawProto.split(',')[0].trim().toLowerCase()
          : '';
        if (proto !== 'http' && proto !== 'https') {
          proto = isLocal ? 'http' : 'https';
        }
        const resolved = stripTrailingSlash(`${proto}://${host}`);
        if (!isLocal) return resolved;
        localFallback = resolved;
      }
    }
  }
  if (envAppUrl && typeof envAppUrl === 'string' && envAppUrl.trim()) {
    return stripTrailingSlash(envAppUrl.trim());
  }
  return localFallback || DEFAULT_SITE_URL;
}

function buildRobotsTxt(siteUrl) {
  const base = stripTrailingSlash(siteUrl) || DEFAULT_SITE_URL;
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /socket.io/',
    '',
    `Sitemap: ${base}/sitemap.xml`,
    ''
  ].join('\n');
}

function buildSitemapXml(siteUrl, lastMod = '2026-11-28') {
  const base = stripTrailingSlash(siteUrl) || DEFAULT_SITE_URL;
  const loc = escapeXml(`${base}/`);
  const safeLastMod = escapeXml(lastMod);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    '  <url>',
    `    <loc>${loc}</loc>`,
    `    <lastmod>${safeLastMod}</lastmod>`,
    '    <changefreq>weekly</changefreq>',
    '    <priority>1.0</priority>',
    '  </url>',
    '</urlset>',
    ''
  ].join('\n');
}

function injectSiteUrl(html, siteUrl) {
  const base = stripTrailingSlash(siteUrl) || DEFAULT_SITE_URL;
  if (base === DEFAULT_SITE_URL) return html;
  return String(html).split(DEFAULT_SITE_URL).join(base);
}

module.exports = {
  DEFAULT_SITE_URL,
  resolveSiteUrl,
  buildRobotsTxt,
  buildSitemapXml,
  injectSiteUrl
};
