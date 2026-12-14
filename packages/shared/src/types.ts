export interface User {
  id: string
  username: string | null
  nickname: string
  avatarUrl: string | null
}

export interface CardImageMeta {
  width: number
  height: number
  url: string
}

export interface CardMeta {
  id: string
  /** 所属卡包 */
  packId: string
  title: string
  cardDate: string
  createdAt: number
  /** 是否带镀层：开启后端详卡面才有镭射彩光 */
  holo: boolean
  front: CardImageMeta
  back: CardImageMeta | null
}

/** 卡包：相当于相册，用户在不同卡包中收纳卡片 */
export interface PackMeta {
  id: string
  name: string
  createdAt: number
  cardCount: number
}

export interface CropResult {
  dataUrl: string
  width: number
  height: number
}

export interface AuthConfig {
  qqEnabled: boolean
  qqDirectEnabled: boolean
  passwordEnabled: boolean
  allowRegister: boolean
  passkeyEnabled: boolean
  devAuth: boolean
  publicUrl: string
}

/** 账号安全状态：用户名与是否已设置密码；通行密钥列表由 /api/auth/webauthn/credentials 返回 */
export interface AccountSecurity {
  username: string | null
  hasPassword: boolean
}

export interface PasskeyCredential {
  id: string
  displayName: string | null
  deviceType: string
  backedUp: boolean
  createdAt: number
  lastUsedAt: number | null
}

export type QrStatus = 'pending' | 'scanned' | 'authorized' | 'expired'

export interface CardOrigin {
  centerX: number
  centerY: number
  width: number
  height: number
  angle: number
}

/** 归一化坐标（0..1），与图片像素尺寸无关 */
export interface CropPoint {
  x: number
  y: number
}

/** 四角落点，顺序固定：左上、右上、右下、左下 */
export type CropQuad = [CropPoint, CropPoint, CropPoint, CropPoint]

/** 用户保存的自定义裁切模式：同一拍摄位置下复用四角的相对落点 */
export interface CropPreset {
  id: string
  name: string
  quad: CropQuad
  createdAt: number
}
