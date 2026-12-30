/** What may be added: read by the browser before it sends a file and by the server when it arrives. */
export const fileTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const
export type FileType = (typeof fileTypes)[number]

export const maxFileSize = 20 * 1024 * 1024
