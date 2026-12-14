import type {
  AccountSecurity,
  AuthConfig,
  CardMeta,
  CropPreset,
  CropQuad,
  CropResult,
  PackMeta,
  PasskeyCredential,
  QrStatus,
  User,
} from '@cardvault/shared/types'

export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, message: string, code = 'error') {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const res = await fetch(path, { credentials: 'same-origin', ...init, headers })
  if (res.status === 204) return undefined as T
  let payload: unknown = null
  const text = await res.text()
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = null
    }
  }
  if (!res.ok) {
    const obj = (payload ?? {}) as { error?: string; message?: string; code?: string }
    throw new ApiError(
      res.status,
      obj.message ?? obj.error ?? `请求失败（HTTP ${res.status}）`,
      obj.code ?? (obj.message ? obj.error : undefined),
    )
  }
  return payload as T
}

export interface SdkAuthUser {
  id: string
  username: string | null
  nickname: string | null
}

export const api = {
  me: () => request<{ user: User }>('/api/me'),
  authConfig: () => request<AuthConfig>('/api/auth/config'),
  createQqQr: () =>
    request<{ token: string; image: string; expiresAt: number }>('/api/auth/qq/qr', {
      method: 'POST',
    }),
  pollQqQr: (token: string) =>
    request<{ status: QrStatus; user?: User }>(`/api/auth/qq/qr/${encodeURIComponent(token)}`),
  devLogin: () => request<{ user: User }>('/api/auth/dev/login', { method: 'POST' }),
  directLoginUrl: () => request<{ url: string }>('/api/auth/direct', { method: 'POST' }),
  passwordLogin: (input: { username: string; password: string }) =>
    request<{ ok: boolean; user: SdkAuthUser }>('/api/auth/password/login', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  passwordRegister: (input: { username: string; password: string; nickname?: string }) =>
    request<{ ok: boolean; user: SdkAuthUser }>('/api/auth/password/register', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  passwordChange: (input: { oldPassword: string; newPassword: string }) =>
    request<{ ok: boolean; reloginRequired?: boolean }>('/api/auth/password/change', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  passwordDelete: () =>
    request<{ ok: boolean }>('/api/auth/password/delete', { method: 'POST', body: '{}' }),
  accountSecurity: () => request<AccountSecurity>('/api/account/security'),
  updateUsername: (username: string) =>
    request<{ user: User }>('/api/account/username', {
      method: 'PUT',
      body: JSON.stringify({ username }),
    }),
  setPassword: (input: { currentPassword?: string; newPassword: string }) =>
    request<{ user: User }>('/api/account/password', {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  webauthnAuthOptions: () =>
    request<Record<string, unknown> & { challengeKey: string }>('/api/auth/webauthn/auth/options', {
      method: 'POST',
      body: '{}',
    }),
  webauthnAuthVerify: (input: { response: unknown; challengeKey: string; userId?: string }) =>
    request<{ ok: boolean; user: SdkAuthUser }>('/api/auth/webauthn/auth/verify', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  webauthnRegisterOptions: () =>
    request<Record<string, unknown> & { challengeKey: string }>(
      '/api/auth/webauthn/register/options',
      { method: 'POST', body: '{}' },
    ),
  webauthnRegisterVerify: (input: {
    response: unknown
    challengeKey: string
    displayName?: string
  }) =>
    request<{ ok: boolean; credentialId: string }>('/api/auth/webauthn/register/verify', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  webauthnCredentials: () =>
    request<{ credentials: PasskeyCredential[] }>('/api/auth/webauthn/credentials'),
  webauthnRename: (credentialId: string, displayName: string) =>
    request<{ ok: boolean }>('/api/auth/webauthn/credentials/rename', {
      method: 'POST',
      body: JSON.stringify({ credentialId, displayName }),
    }),
  webauthnDelete: (credentialId: string) =>
    request<{ ok: boolean }>('/api/auth/webauthn/credentials/delete', {
      method: 'POST',
      body: JSON.stringify({ credentialId }),
    }),
  logout: () => request<void>('/api/auth/logout', { method: 'POST' }),
  cards: (packId?: string | null) =>
    request<{ cards: CardMeta[] }>(
      packId ? `/api/cards?packId=${encodeURIComponent(packId)}` : '/api/cards',
    ),
  createCard: (input: {
    packId?: string
    title: string
    cardDate: string
    holo: boolean
    front: CropResult
    back: CropResult | null
  }) => request<{ card: CardMeta }>('/api/cards', { method: 'POST', body: JSON.stringify(input) }),
  updateCard: (
    id: string,
    input: { title: string; cardDate: string; holo: boolean; packId?: string },
  ) =>
    request<{ card: CardMeta }>(`/api/cards/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  deleteCard: (id: string) =>
    request<void>(`/api/cards/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  packs: () => request<{ packs: PackMeta[] }>('/api/packs'),
  createPack: (name: string) =>
    request<{ pack: PackMeta }>('/api/packs', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  renamePack: (id: string, name: string) =>
    request<{ pack: PackMeta }>(`/api/packs/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  deletePack: (id: string) =>
    request<void>(`/api/packs/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  cropPresets: () => request<{ presets: CropPreset[] }>('/api/crop-presets'),
  createCropPreset: (input: { name: string; quad: CropQuad }) =>
    request<{ preset: CropPreset }>('/api/crop-presets', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  deleteCropPreset: (id: string) =>
    request<void>(`/api/crop-presets/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}
