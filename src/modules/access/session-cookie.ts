export const sessionCookie = 'session'

/** 400 days is the most a browser keeps. The 30 days a device stays signed in are kept in the table `sessions`. */
const LONGEST = 400 * 24 * 60 * 60

export function sessionCookieOptions(headers: Pick<Headers, 'get'>) {
  const secure = headers.get('x-forwarded-proto') === 'https'
  return { httpOnly: true, sameSite: 'lax', path: '/', maxAge: LONGEST, secure } as const
}
