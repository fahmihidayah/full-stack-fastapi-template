import { env } from '~/env'

export async function loader({ request }: { request: Request }) {
  const origin = new URL(request.url).origin
  const robotsTxt = env.ALLOW_INDEXING
    ? `# Allow all robots
User-agent: *
Allow: /

# Sitemap
Sitemap: ${origin}/sitemap.xml
`
    : `# Disallow all robots
User-agent: *
Disallow: /
`

  return new Response(robotsTxt, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain',
      'Cache-Control': 'public, max-age=3600',
    },
  })
}
