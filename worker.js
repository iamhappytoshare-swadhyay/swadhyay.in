const API_ORIGIN = 'https://swadhyay-api.iamhappytoshare.workers.dev'

const BOT_UA_REGEX =
  /googlebot|google-extended|googleother|bingbot|yandex|duckduckbot|baiduspider|slurp|facebookexternalhit|twitterbot|whatsapp|telegrambot|linkedinbot|applebot|petalbot|semrushbot|ahrefsbot|mj12bot|gptbot|oai-searchbot|chatgpt-user|chatgpt|perplexitybot|perplexity-user|claudebot|claude-web|anthropic-ai|meta-externalagent|bytespider|ccbot|cohere-ai|youbot|amazonbot/i

function isAssetPath(pathname) {
  return (
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/fonts/') ||
    pathname.startsWith('/vendor/') ||
    /\.(?:js|css|png|jpg|jpeg|gif|svg|webp|ico|woff|woff2|ttf|json|pdf|map)$/i.test(pathname)
  )
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const host = url.hostname.toLowerCase()
    const pathname = url.pathname

    // Force canonical https://swadhyay.in (301 redirect from http:// or www.swadhyay.in)
    if (
      (host === 'swadhyay.in' && url.protocol === 'http:') ||
      host === 'www.swadhyay.in'
    ) {
      return Response.redirect(`https://swadhyay.in${pathname}${url.search}`, 301)
    }

    if (
      request.method === 'GET' &&
      (pathname === '/sitemap.xml' ||
        pathname === '/sitemap.xml/' ||
        pathname === '/robots.txt' ||
        pathname === '/llms.txt')
    ) {
      const targetPath = pathname === '/sitemap.xml/' ? '/sitemap.xml' : pathname
      try {
        const upstream = await fetch(`${API_ORIGIN}${targetPath}`, {
          headers: { Accept: request.headers.get('Accept') || '*/*' },
        })
        if (upstream.ok) {
          const headers = new Headers(upstream.headers)
          if (targetPath === '/sitemap.xml') {
            headers.set('Content-Type', 'application/xml; charset=utf-8')
          } else {
            headers.set('Content-Type', 'text/plain; charset=utf-8')
          }
          return new Response(upstream.body, {
            status: 200,
            headers,
          })
        }
      } catch {}
      return env.ASSETS.fetch(request)
    }

    if (
      request.method === 'GET' &&
      !isAssetPath(pathname) &&
      !pathname.startsWith('/admin')
    ) {
      const ua = request.headers.get('User-Agent') || ''
      if (BOT_UA_REGEX.test(ua)) {
        const upstream = await fetch(
          `${API_ORIGIN}/api/public/seo-render?path=${encodeURIComponent(pathname)}`,
          { headers: { Accept: 'text/html' } },
        )
        if (upstream.ok) {
          return new Response(upstream.body, {
            status: upstream.status,
            headers: upstream.headers,
          })
        }
      }
    }

    return env.ASSETS.fetch(request)
  },
}
