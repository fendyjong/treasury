import { openFile } from '@/modules/files/files'

/** The name in the form of RFC 8187, which leaves nothing that could end the header or start another. */
const encodedName = (name: string) =>
  encodeURIComponent(name).replace(/['()*]/g, (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`)

/** Sends one stored file. Every refusal is the same empty 404, so it does not tell whether there is such a file. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const file = await openFile((await params).id)
  if (!file) return new Response(null, { status: 404 })
  const disposition = new URL(request.url).searchParams.has('download') ? 'attachment' : 'inline'
  return new Response(file.content as BodyInit, {
    headers: {
      'Content-Type': file.type,
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `${disposition}; filename*=UTF-8''${encodedName(file.name)}`,
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'self'",
    },
  })
}
