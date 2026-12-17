/**
 * Refreshes the Supabase auth session cookie on every navigable request.
 * Standard @supabase/ssr pattern — see src/lib/auth/middleware.ts. No route
 * protection here: the only auth-gated page (/my/companies) checks the
 * session itself and shows a sign-in prompt rather than redirecting.
 */
import { type NextRequest } from 'next/server'
import { updateSession } from '@/lib/auth/middleware'

export async function middleware(request: NextRequest) {
  return updateSession(request)
}

/*
 * Every PAGE stays matched: the masthead shows the visitor's sign-in state on
 * every page, so the session cookie is refreshed on every navigation.
 * Left out — none of them reads or refreshes a session, so running the
 * middleware there only spent CPU (Vercel bills each run):
 *   - static assets (/_next/static, /_next/image, files by extension)
 *   - /api/*  — no route handler reads the visitor's session (they use the
 *     session-less anon client). A FUTURE API that needs the signed-in user
 *     must create its own client with src/lib/auth/server.ts (a route handler
 *     can write refreshed cookies itself), or be added back here.
 *   - generated metadata files: opengraph-image, robots.txt, sitemap.xml
 *   - the ICS feed (/calendar/feed.ics), fetched by calendar apps
 * /auth/callback is an auth route and stays matched.
 */
export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|api/|robots\\.txt$|sitemap\\.xml$|calendar/feed\\.ics$|(?:.*/)?opengraph-image(?:-[^/]*)?$|.*\\.(?:svg|png|jpg|jpeg|webp|avif|ico|woff|woff2)$).*)',
  ],
}
