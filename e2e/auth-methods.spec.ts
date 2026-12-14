import { expect, test, type Page } from '@playwright/test'
import { loginDev, openSettings } from './helpers.ts'

async function logoutViaSettings(page: Page): Promise<void> {
  await openSettings(page)
  await page.getByRole('button', { name: '退出登录', exact: true }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '退出登录' }).click()
  await expect(page.getByText('使用 QQ 登录 CardVault')).toBeVisible()
}

async function openPasswordLogin(page: Page): Promise<void> {
  await expect(page.getByRole('radio', { name: '账密' })).toBeVisible()
  await page.getByRole('radio', { name: '账密' }).click()
  await expect(page.getByText('使用账密登录 CardVault')).toBeVisible()
}

test.describe('账密与通行密钥', () => {
  test('配置的账密账号与自助注册都可以登录', async ({ page }) => {
    await page.goto('/')
    await openPasswordLogin(page)
    await page.getByLabel('用户名').fill('envadmin')
    await page.getByLabel('密码').fill('envadmin-pass')
    await page.getByRole('button', { name: '登录', exact: true }).click()
    await expect(page.locator('.vault')).toBeVisible()
    const me = await page.evaluate(() => fetch('/api/me').then((response) => response.json()))
    expect(me.user.username).toBe('envadmin')

    await logoutViaSettings(page)
    await openPasswordLogin(page)
    await page.getByLabel('用户名').fill('envadmin')
    await page.getByLabel('密码').fill('wrong-password')
    await page.getByRole('button', { name: '登录', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('用户名或密码错误')

    // AUTH_ALLOW_REGISTER=1 时登录页提供自助注册
    await page.getByRole('button', { name: '还没有账号？注册新账号' }).click()
    await page.getByLabel('用户名').fill('newbie-e2e')
    await page.getByLabel('密码').fill('newbie-pass-1')
    await page.getByRole('button', { name: '注册并进入' }).click()
    await expect(page.locator('.vault')).toBeVisible()
    const created = await page.evaluate(() =>
      fetch('/api/me').then((response) => response.json()),
    )
    expect(created.user.username).toBe('newbie-e2e')
    expect(created.user.nickname).toBe('newbie-e2e')
  })

  test('设置页可配置用户名与密码，并用于同一账号登录', async ({ page }) => {
    await loginDev(page)
    const before = await page.evaluate(() =>
      fetch('/api/me').then((response) => response.json()),
    )
    await openSettings(page)

    await page.getByRole('button', { name: '设置用户名' }).click()
    const usernameDialog = page.getByRole('dialog', { name: '设置用户名' })
    await expect(usernameDialog).toBeVisible()
    await usernameDialog.locator('#account-username').fill('devuser')
    await usernameDialog.getByRole('button', { name: '保存', exact: true }).click()
    await expect(page.locator('.toast')).toContainText('用户名已保存')
    await expect(page.locator('.settings-profile')).toContainText('账号 · devuser')

    await page.getByRole('button', { name: '设置密码' }).click()
    const passwordDialog = page.getByRole('dialog', { name: '设置密码' })
    await expect(passwordDialog).toBeVisible()
    await passwordDialog.locator('#account-password-new').fill('devuser-pass')
    await passwordDialog.locator('#account-password-confirm').fill('devuser-pass')
    await passwordDialog.getByRole('button', { name: '保存', exact: true }).click()
    await expect(page.locator('.toast')).toContainText('密码已设置')
    await expect(page.getByRole('button', { name: '修改密码' })).toBeVisible()

    await logoutViaSettings(page)
    await openPasswordLogin(page)
    await page.getByLabel('用户名').fill('devuser')
    await page.getByLabel('密码').fill('devuser-pass')
    await page.getByRole('button', { name: '登录', exact: true }).click()
    await expect(page.locator('.vault')).toBeVisible()
    const after = await page.evaluate(() =>
      fetch('/api/me').then((response) => response.json()),
    )
    expect(after.user.id).toBe(before.user.id)
    expect(after.user.username).toBe('devuser')
  })

  test('通行密钥可在设置页注册并用于免密登录', async ({ page }) => {
    const client = await page.context().newCDPSession(page)
    await client.send('WebAuthn.enable')
    const { authenticatorId } = await client.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    })

    await page.goto('http://localhost:4318/')
    await page.getByRole('button', { name: '开发模式直接进入' }).click()
    await expect(page.locator('.vault')).toBeVisible()
    await openSettings(page)
    await page.getByRole('button', { name: '添加通行密钥' }).click()
    await expect(page.locator('.toast')).toContainText('已添加通行密钥')
    await expect(page.locator('.passkey-item')).toHaveCount(1)
    await expect(page.locator('.passkey-item')).toContainText('通行密钥 1')

    await logoutViaSettings(page)
    await page.getByRole('radio', { name: '通行密钥' }).click()
    await expect(page.getByText('使用通行密钥登录 CardVault')).toBeVisible()
    await page.getByRole('button', { name: '使用通行密钥登录' }).click()
    await expect(page.locator('.vault')).toBeVisible()
    const status = await page.evaluate(async () => (await fetch('/api/me')).status)
    expect(status).toBe(200)
    await client.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId })
  })
})
