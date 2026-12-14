import { eq } from 'drizzle-orm'
import type { Context } from 'hono'
import type { AccountSecurity, User } from '@cardvault/shared/types'
import { createSessionForUser, getAuth, publicUser, requireUser } from './auth.ts'
import { config } from './config.ts'
import { db } from './db.ts'
import { HttpError } from './http.ts'
import { users } from './schema.ts'

function requirePasswordAuth(): void {
  if (!config.passwordAuthEnabled) {
    throw new HttpError(403, '账密登录已关闭', 'password_disabled')
  }
}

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
  const auth = getAuth()
  const hasPassword = Boolean(await auth.passwordStore.findByUserId(me.id))
  return { username: me.username, hasPassword }
}

export async function updateUsername(c: Context, body: Record<string, unknown>): Promise<User> {
  requirePasswordAuth()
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

export async function updatePassword(
  c: Context,
  body: Record<string, unknown>,
): Promise<{ user: User }> {
  requirePasswordAuth()
  const me = await requireUser(c)
  const auth = getAuth()
  const local = await auth.userStore.findById(me.id)
  if (!local) throw new HttpError(401, '尚未登录', 'unauthorized')
  if (!local.username) {
    throw new HttpError(400, '请先设置用户名，再设置密码', 'username_required')
  }
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : ''
  if (newPassword.length < 8) throw new HttpError(400, '密码至少 8 位', 'weak_password')
  if (newPassword.length > 200) throw new HttpError(400, '密码过长', 'weak_password')

  const existing = await auth.passwordStore.findByUserId(me.id)
  if (existing) {
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : ''
    if (!currentPassword) {
      throw new HttpError(400, '请填写当前密码', 'current_password_required')
    }
    try {
      await auth.passwordProvider.changePassword(me.id, currentPassword, newPassword)
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      if (message.includes('旧密码') || message.includes('密码记录')) {
        throw new HttpError(400, '当前密码不正确', 'invalid_current_password')
      }
      throw error
    }
  } else {
    await auth.passwordProvider.setPassword(me.id, newPassword)
  }

  // 改密后吊销全部 refresh token，再为当前请求换发新会话：其他设备需重新登录，当前设备保持在线
  await auth.sessions.revokeUser(me.id)
  await createSessionForUser(c, local)
  return { user: publicUser(local) }
}
