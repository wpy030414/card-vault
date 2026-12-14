import { createSqliteDb, runMigrations, type SqliteDatabase } from '@homurajs/db'
import { config } from './config.ts'

let database: SqliteDatabase | null = null

/** 打开 SQLite、执行 drizzle 迁移（幂等），再开启外键约束 */
export async function initDb(): Promise<SqliteDatabase> {
  if (database) return database
  const db = createSqliteDb({ dialect: 'sqlite', path: config.dbPath })
  db.$client.exec('PRAGMA journal_mode = WAL;')
  // 迁移期间关闭外键：SQLite 重建表（DROP/RENAME users）时不会触发级联删除子表数据；
  // 迁移在事务中完成后再开启，运行时继续强制外键与级联。
  db.$client.exec('PRAGMA foreign_keys = OFF;')
  db.$client.exec('PRAGMA busy_timeout = 5000;')
  await runMigrations(db, config.migrationsDir)
  db.$client.exec('PRAGMA foreign_keys = ON;')
  database = db
  return db
}

export function db(): SqliteDatabase {
  if (!database) throw new Error('数据库尚未初始化')
  return database
}

export function closeDb(): void {
  database?.$client.close()
  database = null
}
