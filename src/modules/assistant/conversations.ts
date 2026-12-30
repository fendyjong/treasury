import { db } from '@/db/client'
import { requireUser } from '@/modules/access/check'
import { seal } from '@/modules/access/secret-box'
import { isId } from '@/modules/books/visible'
import 'server-only'
import type { Proposal } from './proposals'
import { opened } from './settings'
import type { Read } from './tools'

// A conversation is its user's alone. Every function here takes the signed-in user, and none takes a user from its caller.

export type Message =
  /** `file` is the name of the file that went with the question. */
  | { role: 'user'; content: string; file?: string }
  /** `proposals` is absent when there are none. */
  | { role: 'assistant'; content: string; read: Read[]; proposals?: Proposal[] }

const TITLE_LENGTH = 60

const sealText = (text: string) => seal(Buffer.from(text))

/** The signed-in user's conversations, newest first. The title is null when it cannot be opened. */
export async function conversationsOf() {
  const { id: user } = await requireUser()
  const rows = await db
    .selectFrom('assistant_conversations')
    .select(['id', 'title_sealed', 'created_at as at'])
    .where('user_id', '=', user)
    .orderBy('created_at', 'desc')
    .execute()
  return rows.map(({ id, title_sealed, at }) => ({ id, title: opened(title_sealed), at }))
}

/** A conversation of the signed-in user with all that was said; null when there is none with this id. */
export async function conversationOf(
  id: string
): Promise<{ id: string; title: string; messages: Message[] } | { id: string; unreadable: true } | null> {
  const { id: user } = await requireUser()
  if (!isId(id)) return null
  const own = await db
    .selectFrom('assistant_conversations')
    .select('title_sealed')
    .where('id', '=', id)
    .where('user_id', '=', user)
    .executeTakeFirst()
  if (!own) return null
  const rows = await db
    .selectFrom('assistant_messages')
    .select('content_sealed')
    .where('conversation_id', '=', id)
    .orderBy('position')
    .execute()
  const title = opened(own.title_sealed)
  const texts = rows.map(({ content_sealed }) => opened(content_sealed))
  if (title === null || !texts.every((text) => text !== null)) return { id, unreadable: true }
  return { id, title, messages: texts.map((text): Message => JSON.parse(text)) }
}

/**
 * Stores what was said, at the end of a conversation of the signed-in user or, without an id, in a new one that is named
 * after the question. Gives its id, or null when it no longer has the `expected` number of messages or is gone.
 */
export async function append(id: string | null, question: string, messages: Message[], expected: number) {
  const { id: user_id } = await requireUser()
  return db.transaction().execute(async (trx) => {
    let conversation_id = id
    if (conversation_id === null) {
      const title_sealed = sealText([...question].slice(0, TITLE_LENGTH).join(''))
      const made = trx.insertInto('assistant_conversations').values({ user_id, title_sealed }).returning('id')
      conversation_id = (await made.executeTakeFirstOrThrow()).id
    } else {
      const own = await trx
        .selectFrom('assistant_conversations')
        .select('id')
        .where('id', '=', conversation_id)
        .where('user_id', '=', user_id)
        .forUpdate()
        .executeTakeFirst()
      if (!own) return null
      const stored = await trx
        .selectFrom('assistant_messages')
        .select('position')
        .where('conversation_id', '=', conversation_id)
        .execute()
      if (stored.length !== expected) return null
    }
    const rows = messages.map((message, index) => ({
      conversation_id,
      position: expected + index,
      content_sealed: sealText(JSON.stringify(message)),
    }))
    await trx.insertInto('assistant_messages').values(rows).execute()
    return conversation_id
  })
}

/** Deletes a conversation of the signed-in user; false when there is none with this id. */
export async function remove(id: string) {
  const { id: user } = await requireUser()
  if (!isId(id)) return false
  const { numDeletedRows } = await db
    .deleteFrom('assistant_conversations')
    .where('id', '=', id)
    .where('user_id', '=', user)
    .executeTakeFirst()
  return numDeletedRows > BigInt(0)
}
