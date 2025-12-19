#!/usr/bin/env node
// bin/hreflang-sitemap.js
const fs = require('fs');
const path = require('path');
const {
  generateHreflangSitemapsFromCsvText,
} = require('../lib/hreflangSitemaps.js');

function printHelp() {
  console.log(`
Usage:
  node bin/hreflang-sitemap.js --input <file.csv> [options]

Required:
  --input <path>        CSV file path

Base URLs (optional – defaults match the web UI):
  --uk-base <url>       UK base URL (default: https://patioblackspotremoval.com)
  --us-base <url>       US base URL (default: https://patioblackspotremovers.com)
  --au-base <url>       AU base URL (default: https://patioblackspotremoval.com.au)

Options:
  --output <dir>        Output directory (default: ./web)
  --delimiter <char>    CSV delimiter (default: ,)
  --header              Force: CSV has header row
  --no-header           Force: CSV has no header row
  --append-slash        Append trailing slash to URLs
  --no-xml-prolog       Do not include XML prolog
  --uk-lang <code>      UK hreflang (default: en-GB)
  --us-lang <code>      US hreflang (default: en-US)
  --au-lang <code>      AU hreflang (default: en-AU)
  --x-default <url>     Include x-default hreflang pointing to this URL

Example:
  node bin/hreflang-sitemap.js --input urls.csv
`);
}

// super-lightweight arg parser
function parseArgs(argv) {
  const args = argv.slice(2);
  const out = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith('--')) continue;
    const key = a.replace(/^--/, '');
    const next = args[i + 1];
    if (!next || next.startsWith('--')) {
      // boolean flag
      out[key] = true;
    } else {
      out[key] = next;
      i++;
    }
  }
  return out;
}

(function main() {
  const args = parseArgs(process.argv);

  if (args.help || args.h) {
    printHelp();
    process.exit(0);
  }

  const inputPath = args.input || args.i;
  if (!inputPath) {
    console.error('Error: --input <file.csv> is required.\n');
    printHelp();
    process.exit(1);
  }

  const ukBase =
    args['uk-base'] || 'https://patioblackspotremoval.com';
  const usBase =
    args['us-base'] || 'https://patioblackspotremovers.com';
  const auBase =
    args['au-base'] || 'https://patioblackspotremoval.com.au';

  const outputDir = args.output || './web';
  const delimiter = args.delimiter || ',';

  let hasHeader;
  if (args['no-header']) hasHeader = false;
  if (args.header) hasHeader = true;

  const includeXmlProlog = !args['no-xml-prolog'];
  const appendSlash = !!args['append-slash'];

  let includeXDefault = false;
  let xDefaultUrl = '';
  if (Object.prototype.hasOwnProperty.call(args, 'x-default')) {
    includeXDefault = true;
    if (typeof args['x-default'] === 'string' && args['x-default'] !== 'true') {
      xDefaultUrl = args['x-default'];
    }
  }

  let csvText;
  try {
    csvText = fs.readFileSync(inputPath, 'utf8');
  } catch (err) {
    console.error(`Error reading CSV file: ${err.message}`);
    process.exit(1);
  }

  let result;
  try {
    result = generateHreflangSitemapsFromCsvText(csvText, {
      ukBase,
      usBase,
      auBase,
      ukLang: args['uk-lang'] || 'en-GB',
      usLang: args['us-lang'] || 'en-US',
      auLang: args['au-lang'] || 'en-AU',
      appendSlash,
      includeXmlProlog,
      includeXDefault,
      xDefaultUrl,
      delimiter,
      hasHeader,
    });
  } catch (err) {
    console.error(`Error generating sitemaps: ${err.message}`);
    process.exit(1);
  }

  // Ensure ./web (or custom output dir) exists
  try {
    fs.mkdirSync(outputDir, { recursive: true });
  } catch (err) {
    console.error(`Error creating output directory: ${err.message}`);
    process.exit(1);
  }

  const auPath = path.join(outputDir, 'au-sitemap.xml');
  const ukPath = path.join(outputDir, 'uk-sitemap.xml');
  const usPath = path.join(outputDir, 'us-sitemap.xml');

  try {
    fs.writeFileSync(auPath, result.auXml, 'utf8');
    fs.writeFileSync(ukPath, result.ukXml, 'utf8');
    fs.writeFileSync(usPath, result.usXml, 'utf8');
  } catch (err) {
    console.error(`Error writing sitemap files: ${err.message}`);
    process.exit(1);
  }

  console.log(`Generated sitemaps in ${outputDir}:`);
  console.log(`  AU: ${auPath} (${result.counts.au} URLs)`);
  console.log(`  UK: ${ukPath} (${result.counts.uk} URLs)`);
  console.log(`  US: ${usPath} (${result.counts.us} URLs)`);

  if (result.warnings && result.warnings.length) {
    console.log('\nWarnings:');
    for (const w of result.warnings) {
      console.log(`  - ${w}`);
    }
  }
})();
