import { expect, test } from '@playwright/test'
import {
  addCard,
  choosePhoto,
  loginDev,
  makeCardPhoto,
  openCards,
  openSettings,
  openUpload,
  resetCards,
  resetPacks,
} from './helpers.ts'

test.describe('卡包与底部导航', () => {
  test('底部 tabbar 切换卡包，并在不同卡包中分别收录卡片', async ({ page }) => {
    await loginDev(page)
    await resetCards(page)
    await resetPacks(page)
    await page.reload()
    await expect(page.locator('.vault')).toBeVisible()

    const tabbar = page.locator('.bottom-tabbar')
    await expect(tabbar).toBeVisible()
    await expect(page.getByRole('radio', { name: '卡片' })).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByRole('button', { name: '收录新卡' })).toBeVisible()

    await page.getByRole('button', { name: '切换卡包' }).click()
    const packSheet = page.getByRole('dialog', { name: '卡包' })
    await expect(packSheet).toBeVisible()
    await expect(page.getByRole('button', { name: '切换到卡包 默认卡包' })).toBeVisible()
    await expect(page.getByRole('button', { name: '删除卡包 默认卡包' })).toBeDisabled()

    await page.getByLabel('新卡包名称').fill('游戏王')
    await page.getByRole('button', { name: '新建卡包' }).click()
    await expect(page.locator('.toast')).toContainText('游戏王')
    await expect(packSheet).toHaveCount(0)
    await expect(page.locator('.ring-pack-chip')).toContainText('游戏王')

    const photo = await makeCardPhoto(page)
    await openUpload(page)
    await choosePhoto(page, 'front', photo)
    await page.getByRole('button', { name: /开始裁切/ }).click()
    await expect(page.locator('.crop-line')).toBeVisible()
    await page.getByRole('button', { name: /下一步/ }).click()
    await page.locator('#card-title').fill('青眼白龙')
    await page.getByRole('button', { name: /收入匣中/ }).click()
    await expect(page.locator('.toast')).toContainText('青眼白龙')
    await expect(page.locator('.ring-card')).toHaveCount(1)

    const stored = await page.evaluate(() => fetch('/api/packs').then((response) => response.json()))
    const packs = stored.packs as Array<{ id: string; name: string; cardCount: number }>
    const gamePack = packs.find((pack) => pack.name === '游戏王')
    const defaultPack = packs.find((pack) => pack.name === '默认卡包')
    expect(gamePack?.cardCount).toBe(1)
    expect(defaultPack?.cardCount).toBe(0)
    const inPack = await page.evaluate(
      (id) => fetch(`/api/cards?packId=${id}`).then((response) => response.json()),
      gamePack!.id,
    )
    expect(inPack.cards).toHaveLength(1)
    expect(inPack.cards[0].title).toBe('青眼白龙')

    // 切回默认卡包：看不到「游戏王」里的卡片
    await page.getByRole('button', { name: '切换卡包' }).click()
    await page.getByRole('button', { name: '切换到卡包 默认卡包' }).click()
    await expect(page.locator('.ring-pack-chip')).toContainText('默认卡包')
    await expect(page.locator('.ring-card')).toHaveCount(0)
    await expect(page.getByText('匣中尚无藏品')).toBeVisible()

    // 切回「游戏王」，刷新后仍停留在上次选择的卡包
    await page.getByRole('button', { name: '切换卡包' }).click()
    await page.getByRole('button', { name: '切换到卡包 游戏王' }).click()
    await expect(page.locator('.ring-card')).toHaveCount(1)
    await page.reload()
    await expect(page.locator('.ring-pack-chip')).toContainText('游戏王')
    await expect(page.locator('.ring-card')).toHaveCount(1)
  })

  test('卡包可重命名与删除，删除会一并移除包内卡片', async ({ page }) => {
    await loginDev(page)
    await resetCards(page)
    await resetPacks(page)
    await page.reload()
    await expect(page.locator('.vault')).toBeVisible()

    const created = await page.request.post('/api/packs', { data: { name: '临时卡包' } })
    expect(created.status()).toBe(201)
    const pack = ((await created.json()) as { pack: { id: string } }).pack
    await addCard(page, '临时卡片', { packId: pack.id })
    await page.reload()
    await expect(page.locator('.vault')).toBeVisible()

    await page.getByRole('button', { name: '切换卡包' }).click()
    await expect(page.getByRole('button', { name: '切换到卡包 临时卡包' })).toContainText('1 张卡片')

    await page.getByRole('button', { name: '重命名卡包 临时卡包' }).click()
    await expect(page.getByRole('dialog', { name: '重命名卡包' })).toBeVisible()
    await page.locator('#pack-rename-name').fill('改名的卡包')
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await expect(page.locator('.toast')).toContainText('改名的卡包')
    await expect(page.getByRole('button', { name: '切换到卡包 改名的卡包' })).toBeVisible()

    await page.getByRole('button', { name: '删除卡包 改名的卡包' }).click()
    const confirm = page.getByRole('alertdialog')
    await expect(confirm).toContainText('1 张卡片')
    await confirm.getByRole('button', { name: '确认删除' }).click()
    await expect(page.locator('.toast')).toContainText('已删除卡包')
    await expect(page.getByRole('button', { name: '切换到卡包 改名的卡包' })).toHaveCount(0)

    await page.getByRole('dialog', { name: '卡包' }).getByRole('button', { name: '关闭' }).click()
    await page.reload()
    await expect(page.locator('.ring-card')).toHaveCount(0)
    const stored = await page.evaluate(() => fetch('/api/cards').then((response) => response.json()))
    expect(stored.cards).toEqual([])

    // 校验：空名称 / 超长名称 / 删除最后一个卡包
    expect((await page.request.post('/api/packs', { data: { name: '   ' } })).status()).toBe(400)
    expect(
      (await page.request.post('/api/packs', { data: { name: '超'.repeat(25) } })).status(),
    ).toBe(400)
    const packs = await page.request.get('/api/packs')
    const list = ((await packs.json()) as { packs: Array<{ id: string }> }).packs
    expect(list).toHaveLength(1)
    expect((await page.request.delete(`/api/packs/${list[0]!.id}`)).status()).toBe(400)
  })

  test('设置页承接头像、昵称与收藏匣入口', async ({ page }) => {
    await loginDev(page)
    await openSettings(page)
    await expect(page.locator('.settings-profile')).toContainText('人')
    await expect(page.locator('.settings-screen')).not.toContainText('CardVault')
    await expect(page.locator('.settings-screen')).not.toContainText('收藏匣')
    await expect(page.getByRole('button', { name: /自定义裁切模式/ })).toBeVisible()
    const security = page.locator('.settings-section').filter({ hasText: '登录与安全' })
    await expect(security.getByRole('button', { name: '退出登录', exact: true })).toBeVisible()
    await expect(page.locator('.vault')).toHaveCount(0)
    await expect(page.locator('.bottom-tabbar')).toBeVisible()

    await openCards(page)
    await expect(page.locator('.vault')).toBeVisible()
  })

  test('端详编辑可以把卡片移动到其他卡包', async ({ page }) => {
    await loginDev(page)
    await resetCards(page)
    await resetPacks(page)
    await page.reload()
    await expect(page.locator('.vault')).toBeVisible()

    const created = await page.request.post('/api/packs', { data: { name: '目标卡包' } })
    expect(created.status()).toBe(201)
    const target = ((await created.json()) as { pack: { id: string } }).pack
    await addCard(page, '搬家测试卡')
    await page.reload()
    await expect(page.locator('.ring-card')).toHaveCount(1)

    await page.locator('.ring-card').first().click()
    await expect(page.locator('.examine')).toBeVisible()
    await page.getByRole('button', { name: '卡片菜单' }).click()
    await page.getByRole('menuitem', { name: '编辑' }).click()
    const dialog = page.getByRole('dialog', { name: '编辑卡片' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('combobox', { name: '卡包' }).click()
    await page.getByRole('option', { name: '目标卡包' }).click()
    await dialog.getByRole('button', { name: '保存', exact: true }).click()

    await expect(page.locator('.toast')).toContainText('已移到「目标卡包」')
    await expect(page.locator('.examine')).toHaveCount(0)
    await expect(page.locator('.ring-card')).toHaveCount(0)

    const stored = await page.evaluate(() =>
      fetch('/api/cards').then((response) => response.json()),
    )
    expect(stored.cards).toHaveLength(1)
    expect(stored.cards[0].packId).toBe(target.id)

    await page.getByRole('button', { name: '切换卡包' }).click()
    await page.getByRole('button', { name: '切换到卡包 目标卡包' }).click()
    await expect(page.locator('.ring-card')).toHaveCount(1)
  })
})
