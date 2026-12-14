import { expect, test, type Page } from '@playwright/test'
import { loginDev, openSettings } from './helpers.ts'

async function logoutViaSettings(page: Page): Promise<void> {
  await openSettings(page)
  await page.getByRole('button', { name: '退出登录', exact: true }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '退出登录' }).click()
  await expect(page.getByText('使用 QQ 登录 CardVault')).toBeVisible()
}

test.describe('用户名与通行密钥', () => {
  test('设置页可设置用户名并显示在头像右侧，退出登录位于账号卡右侧', async ({ page }) => {
    await loginDev(page)
    await openSettings(page)

    const profile = page.locator('.settings-profile')
    await expect(profile.locator('.settings-avatar')).toBeVisible()
    await expect(profile.getByRole('button', { name: '退出登录', exact: true })).toBeVisible()

    await page.getByRole('button', { name: /设置用户名|修改用户名/ }).click()
    const usernameDialog = page.getByRole('dialog', { name: '设置用户名' })
    await expect(usernameDialog).toBeVisible()
    await usernameDialog.locator('#account-username').fill('realname')
    await usernameDialog.getByRole('button', { name: '保存', exact: true }).click()
    await expect(page.locator('.toast')).toContainText('用户名已保存')
    await expect(profile.locator('.settings-profile-text strong')).toHaveText('realname')

    // 退出登录在账号卡内部右侧
    await expect(profile.getByRole('button', { name: '退出登录', exact: true })).toBeVisible()
  })

  test('一个账号可以绑定多枚通行密钥并用于免密登录', async ({ page }) => {
    const client = await page.context().newCDPSession(page)
    await client.send('WebAuthn.enable')
    const { authenticatorId: first } = await client.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: false,
      },
    })
    const { authenticatorId: second } = await client.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'usb',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: false,
      },
    })
    const activate = async (authenticatorId: string, enabled: boolean) => {
      await client.send('WebAuthn.setAutomaticPresenceSimulation', {
        authenticatorId,
        enabled,
      })
    }

    await page.goto('http://localhost:4318/')
    await page.getByRole('button', { name: '开发模式直接进入' }).click()
    await expect(page.locator('.vault')).toBeVisible()
    await openSettings(page)

    await activate(first, true)
    await page.getByRole('button', { name: '添加通行密钥' }).click()
    await expect(page.locator('.toast')).toContainText('已添加通行密钥')
    await expect(page.locator('.passkey-item')).toHaveCount(1)
    await expect(page.locator('.passkey-item').first()).toContainText('通行密钥 1')

    await activate(first, false)
    await activate(second, true)
    await page.getByRole('button', { name: '添加通行密钥' }).click()
    await expect(page.locator('.passkey-item')).toHaveCount(2)
    await expect(page.getByText('已添加 2 枚，可继续添加')).toBeVisible()

    await logoutViaSettings(page)
    await page.getByRole('radio', { name: '通行密钥' }).click()
    await expect(page.getByText('使用通行密钥登录 CardVault')).toBeVisible()
    await page.getByRole('button', { name: '使用通行密钥登录' }).click()
    await expect(page.locator('.vault')).toBeVisible()
    const status = await page.evaluate(async () => (await fetch('/api/me')).status)
    expect(status).toBe(200)
    await client.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId: first })
    await client.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId: second })
  })
})
