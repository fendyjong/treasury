import { createReadStream } from 'node:fs'
import { access, mkdir, open as openHandle, rename, rm } from 'node:fs/promises'
import path from 'node:path'
import { ReadableStream } from 'node:stream/web'
import 'server-only'

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

export const isId = (text: string) => UUID.test(text)

/** Where the file with this id lies. Only an id becomes a path, never a name that a user gave. */
function pathOf(id: string) {
  const root = process.env.FILES_DIR
  if (!root || !path.isAbsolute(root)) throw new Error('FILES_DIR is not set')
  if (!isId(id)) throw new Error('a file is stored under a UUID only')
  const name = id.toLowerCase()
  return path.join(/* turbopackIgnore: true */ root, name.slice(0, 2), name)
}

/** Makes the names in a folder survive a power cut. */
async function flushFolder(folder: string) {
  const handle = await openHandle(folder, 'r')
  try {
    await handle.sync()
  } finally {
    await handle.close()
  }
}

/** Stores a file whole or not at all. When it returns, the file survives a power cut. */
export async function put(id: string, bytes: Uint8Array): Promise<void> {
  const file = pathOf(id)
  const folder = path.dirname(file)
  const unfinished = `${file}.new`
  await mkdir(folder, { recursive: true })
  try {
    const handle = await openHandle(unfinished, 'w')
    try {
      await handle.writeFile(bytes)
      await handle.sync()
    } finally {
      await handle.close()
    }
    await rename(unfinished, file)
    await flushFolder(folder)
    // The two-letter folder may be new.
    await flushFolder(path.dirname(folder))
  } catch (error) {
    await rm(unfinished, { force: true })
    await rm(file, { force: true })
    throw error
  }
}

async function* chunksOf(file: string) {
  yield* createReadStream(file)
}

/** The file as a stream, which opens it when it is first read. Rejects with `ENOENT` when the file is not there. */
export async function open(id: string): Promise<ReadableStream<Uint8Array>> {
  const file = pathOf(id)
  await access(file)
  return ReadableStream.from(chunksOf(file))
}

/** Does nothing when the file is gone already. */
export async function remove(id: string): Promise<void> {
  await rm(pathOf(id), { force: true })
}
