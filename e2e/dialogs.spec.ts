import { expect, test } from '@playwright/test'
import { loginDev, resetCards, resetPacks } from './helpers.ts'

test.describe('对话框行为', () => {
  test('点击外部与 Esc 不关闭对话框，取消按钮为实色', async ({ page }) => {
    await loginDev(page)
    await resetCards(page)
    await resetPacks(page)
    await page.reload()
    await expect(page.locator('.vault')).toBeVisible()

    await page.getByRole('button', { name: '切换卡包' }).click()
    const packSheet = page.getByRole('dialog', { name: '卡包' })
    await expect(packSheet).toBeVisible()
    await page.mouse.click(24, 24)
    await page.keyboard.press('Escape')
    await expect(packSheet).toBeVisible()
    await packSheet.getByRole('button', { name: '关闭' }).click()
    await expect(packSheet).toHaveCount(0)

    await page.getByRole('button', { name: '切换卡包' }).click()
    await page.getByRole('button', { name: /重命名卡包/ }).first().click()
    const renameDialog = page.getByRole('dialog', { name: '重命名卡包' })
    await expect(renameDialog).toBeVisible()
    await page.mouse.click(24, 24)
    await page.keyboard.press('Escape')
    await expect(renameDialog).toBeVisible()

    const cancel = renameDialog.getByRole('button', { name: '取消' })
    const style = await cancel.evaluate((el) => {
      const computed = getComputedStyle(el)
      return { background: computed.backgroundColor, backdropFilter: computed.backdropFilter }
    })
    expect(style.background).toMatch(/^rgb\(/)
    expect(style.backdropFilter).toBe('none')
    await cancel.click()
    await expect(renameDialog).toHaveCount(0)
  })
})
