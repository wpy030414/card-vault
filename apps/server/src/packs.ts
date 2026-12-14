import { randomUUID } from 'node:crypto'
import { and, asc, count, eq, isNull } from 'drizzle-orm'
import { db } from './db.ts'
import { HttpError } from './http.ts'
import { cards, packs, type PackRow } from './schema.ts'

export interface PackMeta {
  id: string
  name: string
  createdAt: number
  cardCount: number
}

const MAX_PACKS = 60
/** 旧数据与新建用户默认落脚的卡包 */
const DEFAULT_PACK_NAME = '默认卡包'

function validName(raw: unknown): string {
  const name = typeof raw === 'string' ? raw.trim() : ''
  if (!name) throw new HttpError(400, '请填写卡包名称', 'invalid_pack_name')
  if (Array.from(name).length > 24)
    throw new HttpError(400, '卡包名称最多 24 个字符', 'invalid_pack_name')
  return name
}

function publicPack(row: Pick<PackRow, 'id' | 'name' | 'createdAt'>, cardCount: number): PackMeta {
  return { id: row.id, name: row.name, createdAt: row.createdAt, cardCount }
}

// 同一用户的首次建档可能被并发请求触发，复用同一个进行中的任务避免建出两个默认卡包
const ensuring = new Map<string, Promise<PackRow>>()

async function ensureDefaultPackUnlocked(userId: string): Promise<PackRow> {
  const rows = await db()
    .select()
    .from(packs)
    .where(eq(packs.userId, userId))
    .orderBy(asc(packs.createdAt), asc(packs.id))
    .limit(1)
  let pack = rows[0]
  if (!pack) {
    const row = { id: randomUUID(), userId, name: DEFAULT_PACK_NAME, createdAt: Date.now() }
    await db().insert(packs).values(row)
    pack = row
  }
  // 引入卡包概念前入库的卡片没有归属，统一收进默认卡包
  await db()
    .update(cards)
    .set({ packId: pack.id })
    .where(and(eq(cards.userId, userId), isNull(cards.packId)))
  return pack
}

/** 每个用户至少拥有一个卡包；没有卡包时创建默认卡包，并把无归属卡片迁入 */
export function ensureDefaultPack(userId: string): Promise<PackRow> {
  const inflight = ensuring.get(userId)
  if (inflight) return inflight
  const task = ensureDefaultPackUnlocked(userId).finally(() => ensuring.delete(userId))
  ensuring.set(userId, task)
  return task
}

export async function requireOwnedPack(userId: string, packId: string): Promise<void> {
  const rows = await db()
    .select({ id: packs.id })
    .from(packs)
    .where(and(eq(packs.id, packId), eq(packs.userId, userId)))
    .limit(1)
  if (!rows[0]) throw new HttpError(404, '卡包不存在', 'not_found')
}

async function countCardsInPack(userId: string, packId: string): Promise<number> {
  const rows = await db()
    .select({ total: count() })
    .from(cards)
    .where(and(eq(cards.userId, userId), eq(cards.packId, packId)))
  return Number(rows[0]?.total ?? 0)
}

export async function listPacks(userId: string): Promise<PackMeta[]> {
  await ensureDefaultPack(userId)
  const rows = await db()
    .select({ id: packs.id, name: packs.name, createdAt: packs.createdAt })
    .from(packs)
    .where(eq(packs.userId, userId))
    .orderBy(asc(packs.createdAt), asc(packs.id))
  const totals = await db()
    .select({ packId: cards.packId, total: count() })
    .from(cards)
    .where(eq(cards.userId, userId))
    .groupBy(cards.packId)
  const counts = new Map(totals.map((row) => [row.packId, Number(row.total)]))
  return rows.map((row) => publicPack(row, counts.get(row.id) ?? 0))
}

export async function createPack(userId: string, body: Record<string, unknown>): Promise<PackMeta> {
  await ensureDefaultPack(userId)
  const name = validName(body.name)
  const existing = await db().select({ id: packs.id }).from(packs).where(eq(packs.userId, userId))
  if (existing.length >= MAX_PACKS) {
    throw new HttpError(400, `最多保存 ${MAX_PACKS} 个卡包`, 'too_many_packs')
  }
  const row = { id: randomUUID(), userId, name, createdAt: Date.now() }
  await db().insert(packs).values(row)
  return publicPack(row, 0)
}

export async function renamePack(
  userId: string,
  packId: string,
  body: Record<string, unknown>,
): Promise<PackMeta> {
  const name = validName(body.name)
  const rows = await db()
    .update(packs)
    .set({ name })
    .where(and(eq(packs.id, packId), eq(packs.userId, userId)))
    .returning({ id: packs.id, name: packs.name, createdAt: packs.createdAt })
  const row = rows[0]
  if (!row) throw new HttpError(404, '卡包不存在', 'not_found')
  return publicPack(row, await countCardsInPack(userId, row.id))
}

export async function deletePack(userId: string, packId: string): Promise<void> {
  await requireOwnedPack(userId, packId)
  const all = await db().select({ id: packs.id }).from(packs).where(eq(packs.userId, userId))
  if (all.length <= 1) throw new HttpError(400, '至少保留一个卡包', 'last_pack')
  // 删除卡包会连同包内卡片一起删除；显式清掉卡片，不依赖连接级外键开关
  await db()
    .delete(cards)
    .where(and(eq(cards.userId, userId), eq(cards.packId, packId)))
  await db()
    .delete(packs)
    .where(and(eq(packs.id, packId), eq(packs.userId, userId)))
}
