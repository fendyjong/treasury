import { NextResponse, type NextRequest } from 'next/server'
import { sessionCookie, sessionCookieOptions } from './modules/access/session-cookie'

/**
 * Sends the session cookie again with every page, so a device in use is never signed out by the cookie's own end date. It
 * decides nothing. A POST is left alone, so a sign-out keeps the cookie deleted; so are the sign-in pages, where a late
 * answer could put an old token over the new one.
 */
export function proxy(request: NextRequest) {
  const response = NextResponse.next()
  const token = request.cookies.get(sessionCookie)?.value
  if (token && request.method === 'GET' && !/^\/sign-in(\/|$)/.test(request.nextUrl.pathname)) {
    response.cookies.set(sessionCookie, token, sessionCookieOptions(request.headers))
  }
  return response
}

export const config = { matcher: '/((?!_next/).*)' }
