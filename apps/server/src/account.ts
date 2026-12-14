import { eq } from 'drizzle-orm'
import type { Context } from 'hono'
import type { AccountSecurity, User } from '@cardvault/shared/types'
import { getAuth, publicUser, requireUser } from './auth.ts'
import { db } from './db.ts'
import { HttpError } from './http.ts'
import { users } from './schema.ts'

function validUsername(raw: unknown): string {
  const username = typeof raw === 'string' ? raw.trim() : ''
  if (!username) throw new HttpError(400, '请填写用户名', 'invalid_username')
  if (/\s/.test(username)) throw new HttpError(400, '用户名不能包含空格', 'invalid_username')
  if (Array.from(username).length > 40)
    throw new HttpError(400, '用户名最多 40 个字符', 'invalid_username')
  return username
}

export async function getAccountSecurity(c: Context): Promise<AccountSecurity> {
  const me = await requireUser(c)
  return { username: me.username }
}

export async function updateUsername(c: Context, body: Record<string, unknown>): Promise<User> {
  const me = await requireUser(c)
  const username = validUsername(body.username)
  const auth = getAuth()
  if (me.username === username) return me
  const existing = await auth.userStore.findByUsername(username)
  if (existing && existing.id !== me.id) {
    throw new HttpError(409, '用户名已被占用', 'username_taken')
  }
  try {
    await db().update(users).set({ username, updatedAt: Date.now() }).where(eq(users.id, me.id))
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (/unique constraint|UNIQUE/i.test(message)) {
      throw new HttpError(409, '用户名已被占用', 'username_taken')
    }
    throw error
  }
  const updated = await auth.userStore.findById(me.id)
  if (!updated) throw new HttpError(401, '尚未登录', 'unauthorized')
  return publicUser(updated)
}
