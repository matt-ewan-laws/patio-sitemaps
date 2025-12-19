// lib/hreflangSitemaps.js
const fs = require('fs');

/**
 * Escape XML special chars.
 */
function xmlEscape(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeBase(u) {
  if (!u) return '';
  return String(u).replace(/\/$/, '');
}

/**
 * Build a URL from a base + slug, handling slashes + optional trailing slash.
 */
function buildUrl(base, slug, appendSlash) {
  if (!slug) return null;
  slug = String(slug).trim();
  if (!slug) return null;
  slug = slug.replace(/^\/+/, '');
  let url = normalizeBase(base) + '/' + slug;
  if (appendSlash && !url.endsWith('/')) url += '/';
  return url;
}

/**
 * CSV parser, ported from browser version.
 * Supports quotes, escaped quotes, CRLF, custom delimiter.
 */
function parseCSV(text, delim) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];

    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else {
      if (c === '"') {
        inQuotes = true;
      } else if (c === delim) {
        row.push(field);
        field = '';
      } else if (c === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else if (c === '\r') {
        // ignore
      } else {
        field += c;
      }
    }
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }

  // Drop trailing completely empty lines
  return rows.filter(r => r.some(cell => String(cell).trim() !== ''));
}

/**
 * Auto-detect the recommended header row.
 * Returns true if row looks like slug_uk, slug_us, slug_au (2+ matches).
 */
function detectHeader(row) {
  if (!row || !row.length) return false;
  const lower = row.map(c => String(c || '').trim().toLowerCase());
  const expect = ['slug_uk', 'slug_us', 'slug_au'];
  let found = 0;
  expect.forEach(h => {
    if (lower.includes(h)) found++;
  });
  return found >= 2;
}

/**
 * Collect warnings similar to browser version.
 */
function collectWarnings(rows, colIdx) {
  const issues = [];
  const seenByMarket = {
    uk: new Set(),
    us: new Set(),
    au: new Set(),
  };

  rows.forEach((r, i) => {
    const [uk, us, au] = ['uk', 'us', 'au'].map(m => {
      const idx = colIdx[m];
      return idx != null ? String(r[idx] || '').trim() : '';
    });

    if (!uk && !us && !au) {
      issues.push(`Row ${i + 1}: all three slugs are empty`);
    }
    if (uk) {
      if (seenByMarket.uk.has(uk)) {
        issues.push(`Row ${i + 1}: duplicate UK slug "${uk}"`);
      }
      seenByMarket.uk.add(uk);
    }
    if (us) {
      if (seenByMarket.us.has(us)) {
        issues.push(`Row ${i + 1}: duplicate US slug "${us}"`);
      }
      seenByMarket.us.add(us);
    }
    if (au) {
      if (seenByMarket.au.has(au)) {
        issues.push(`Row ${i + 1}: duplicate AU slug "${au}"`);
      }
      seenByMarket.au.add(au);
    }
  });

  return issues;
}

/**
 * Wrap URL entries in a <urlset>.
 */
function wrapXml(entries, includeXmlProlog) {
  const open =
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n' +
    '        xmlns:xhtml="http://www.w3.org/1999/xhtml">';
  const close = '</urlset>';
  const head = includeXmlProlog
    ? '<?xml version="1.0" encoding="UTF-8"?>\n'
    : '';
  const body = entries.length ? entries.join('\n') + '\n' : '';
  return head + open + '\n' + body + close + '\n';
}

/**
 * Build a single <url> entry block.
 */
function urlEntry(loc, selfLang, alternates, includeXDef, xDefUrl) {
  const bits = [];
  bits.push('  <url>');
  bits.push(`    <loc>${xmlEscape(loc)}</loc>`);
  bits.push(
    `    <xhtml:link rel="alternate" hreflang="${xmlEscape(
      selfLang
    )}" href="${xmlEscape(loc)}"/>`
  );
  alternates.forEach(a => {
    bits.push(
      `    <xhtml:link rel="alternate" hreflang="${xmlEscape(
        a.lang
      )}" href="${xmlEscape(a.href)}"/>`
    );
  });
  if (includeXDef && xDefUrl) {
    bits.push(
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${xmlEscape(
        xDefUrl
      )}"/>`
    );
  }
  bits.push('  </url>');
  return bits.join('\n');
}

/**
 * Core library function: generate sitemaps from CSV text.
 *
 * @param {string} csvText
 * @param {object} options
 * @param {string} options.ukBase - required
 * @param {string} options.usBase - required
 * @param {string} options.auBase - required
 * @param {string} [options.ukLang='en-GB']
 * @param {string} [options.usLang='en-US']
 * @param {string} [options.auLang='en-AU']
 * @param {boolean} [options.appendSlash=false]
 * @param {boolean} [options.includeXmlProlog=true]
 * @param {boolean} [options.includeXDefault=false]
 * @param {string}  [options.xDefaultUrl='']
 * @param {string}  [options.delimiter=',']
 * @param {boolean} [options.hasHeader] - if undefined, auto-detect
 *
 * @returns {{ukXml:string, usXml:string, auXml:string, counts:{uk:number,us:number,au:number}, warnings:string[]}}
 */
function generateHreflangSitemapsFromCsvText(csvText, options = {}) {
  const {
    ukBase,
    usBase,
    auBase,
    ukLang = 'en-GB',
    usLang = 'en-US',
    auLang = 'en-AU',
    appendSlash = false,
    includeXmlProlog = true,
    includeXDefault = false,
    xDefaultUrl = '',
    delimiter = ',',
    hasHeader,
  } = options;

  if (!ukBase || !usBase || !auBase) {
    throw new Error(
      'ukBase, usBase, and auBase are required (base URLs for each market).'
    );
  }

  const text = String(csvText || '').trim();
  if (!text) {
    throw new Error('CSV text is empty.');
  }

  const rows = parseCSV(text, delimiter[0] || ',');
  if (!rows.length) {
    throw new Error('No rows found in CSV.');
  }

  // Header handling
  let header = null;
  let dataRows = rows;
  let useHeader = hasHeader;

  if (typeof useHeader !== 'boolean') {
    // auto-detect if not explicitly forced
    useHeader = detectHeader(rows[0]);
  }

  if (useHeader) {
    header = rows[0];
    dataRows = rows.slice(1);
  }

  const colsTotal = header
    ? header.length
    : Math.max(...rows.map(r => r.length));

  const colIdx = {
    uk: 0,
    us: 1,
    au: 2,
  };

  if (header && header.length) {
    const lower = header.map(h => String(h || '').trim().toLowerCase());
    const map = new Map(lower.map((v, i) => [v, i]));
    if (map.has('slug_uk')) colIdx.uk = map.get('slug_uk');
    if (map.has('slug_us')) colIdx.us = map.get('slug_us');
    if (map.has('slug_au')) colIdx.au = map.get('slug_au');
  } else {
    if (colsTotal < 3) {
      throw new Error(
        'CSV has fewer than 3 columns and no header; expected at least UK, US, AU.'
      );
    }
  }

  const langs = { uk: ukLang, us: usLang, au: auLang };
  const bases = { uk: ukBase, us: usBase, au: auBase };

  const warnings = collectWarnings(dataRows, colIdx);

  const seenLoc = { uk: new Set(), us: new Set(), au: new Set() };
  const entries = { uk: [], us: [], au: [] };

  dataRows.forEach(r => {
    const slugs = {
      uk: String(r[colIdx.uk] || '').trim(),
      us: String(r[colIdx.us] || '').trim(),
      au: String(r[colIdx.au] || '').trim(),
    };

    const urls = {
      uk: slugs.uk ? buildUrl(bases.uk, slugs.uk, appendSlash) : null,
      us: slugs.us ? buildUrl(bases.us, slugs.us, appendSlash) : null,
      au: slugs.au ? buildUrl(bases.au, slugs.au, appendSlash) : null,
    };

    const present = Object.entries(urls).filter(([, v]) => !!v);
    if (!present.length) return;

    // Alternates per market (exclude self, include others present in same row)
    const altsByMarket = {
      uk: present
        .filter(([k]) => k !== 'uk')
        .map(([k, href]) => ({ lang: langs[k], href })),
      us: present
        .filter(([k]) => k !== 'us')
        .map(([k, href]) => ({ lang: langs[k], href })),
      au: present
        .filter(([k]) => k !== 'au')
        .map(([k, href]) => ({ lang: langs[k], href })),
    };

    for (const [market, href] of present) {
      if (!seenLoc[market].has(href)) {
        entries[market].push(
          urlEntry(
            href,
            langs[market],
            altsByMarket[market],
            includeXDefault,
            xDefaultUrl
          )
        );
        seenLoc[market].add(href);
      }
    }
  });

  const ukXml = wrapXml(entries.uk, includeXmlProlog);
  const usXml = wrapXml(entries.us, includeXmlProlog);
  const auXml = wrapXml(entries.au, includeXmlProlog);

  return {
    ukXml,
    usXml,
    auXml,
    counts: {
      uk: entries.uk.length,
      us: entries.us.length,
      au: entries.au.length,
    },
    warnings,
  };
}

/**
 * Convenience helper: read from a file path and return sitemap strings.
 */
function generateHreflangSitemapsFromCsvFile(filePath, options) {
  const csvText = fs.readFileSync(filePath, 'utf8');
  return generateHreflangSitemapsFromCsvText(csvText, options);
}

module.exports = {
  generateHreflangSitemapsFromCsvText,
  generateHreflangSitemapsFromCsvFile,
};
