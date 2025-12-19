# Patio Sitemaps

## Purpose

To provide a semi-automated approach to serve and maintain custom sitemaps for the patio blackspot removal company. 

Where they operate in three different countries a problem exists where we need to provide google information on the locale of each page within the site.

## How it works

Three columns exist in `urls.csv` for each of the three websites, and each show the slug and their counterparts.

When `./bin/hreflang-sitemap.js --input urls.csv` (or `npm run build`) is run, it will take those url slugs and produce appropriate hreflang entries for the sitemap. It will save these to `./web/[country]-sitemap.xml`

This should then be picked up by google so that it may recognise the appropriate country for each article.
