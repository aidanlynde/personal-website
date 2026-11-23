import { NextResponse, type NextRequest } from 'next/server'

// Scoped to the private training app only — the public site is untouched.
// This is a fast first gate (cookie presence) plus no-index/no-store headers; the real
// authentication check runs server-side on every page and API request.
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl
  const isApi = pathname.startsWith('/api/training')
  const isPublic = pathname === '/training/login' || pathname.startsWith('/api/training/auth/login')
  const hasCookie = req.cookies.has('training_session')

  let res: NextResponse
  if (!hasCookie && !isPublic) {
    res = isApi
      ? NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      : NextResponse.redirect(new URL('/training/login', req.url))
  } else {
    res = NextResponse.next()
  }
  res.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive')
  res.headers.set('Cache-Control', 'private, no-store')
  res.headers.set('Referrer-Policy', 'same-origin')
  return res
}

export const config = {
  matcher: ['/training', '/training/:path*', '/api/training/:path*'],
}
