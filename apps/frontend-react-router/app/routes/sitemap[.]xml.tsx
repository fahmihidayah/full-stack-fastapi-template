import { env } from '~/env'

export async function loader({ request }: { request: Request }) {
  const baseUrl = new URL(request.url).origin

  if (!env.ALLOW_INDEXING) {
    const emptySitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
</urlset>`

    return new Response(emptySitemap, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml',
        'Cache-Control': 'public, max-age=3600',
      },
    })
  }

  const staticPages = [
    { url: '', changefreq: 'daily', priority: '1.0' },
    { url: 'about', changefreq: 'monthly', priority: '0.8' },
    { url: 'contact', changefreq: 'monthly', priority: '0.8' },
    { url: 'posts', changefreq: 'daily', priority: '0.9' },
    { url: 'privacy', changefreq: 'yearly', priority: '0.5' },
    { url: 'terms', changefreq: 'yearly', priority: '0.5' },
  ]

  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${staticPages
  .map(
    (page) => `  <url>
    <loc>${baseUrl}${page.url ? `/${page.url}` : ''}</loc>
    <changefreq>${page.changefreq}</changefreq>
    <priority>${page.priority}</priority>
  </url>`,
  )
  .join('\n')}
</urlset>`

  return new Response(sitemap, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml',
      'Cache-Control': 'public, max-age=3600',
    },
  })
}
