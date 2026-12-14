/** 前后端共享的常量 */

export const APP_NAME = 'CardVault'

/** 会话 Cookie 名：由 @homurajs/auth SessionManager 签发与轮换 */
export const AUTH_ACCESS_COOKIE = 'cv_access'
export const AUTH_REFRESH_COOKIE = 'cv_refresh'

/** 单张卡面图片的体积上限（服务端与前端预检共用） */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024
