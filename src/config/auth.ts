/**
 * 认证服务配置（唯一出口）。
 *
 * 现状：只连 staging 认证 Worker（`inp-auth-staging`）。
 * 本地联调（mock）用构建期环境变量 `PUBLIC_AUTH_API_BASE` 覆盖，页面与服务层都不许写死地址。
 * 生产地址不预置在这里：上线前由项目负责人单独授权后再改这一处。
 */

const DEFAULT_AUTH_API_BASE = 'https://inp-auth-staging.iceair709394.workers.dev';

function resolveAuthApiBase(): string {
  const override = import.meta.env.PUBLIC_AUTH_API_BASE;
  const raw = typeof override === 'string' ? override.trim() : '';
  const base = raw === '' ? DEFAULT_AUTH_API_BASE : raw;
  // 去尾斜杠：拼接时统一由 requestJson 补 '/'
  return base.replace(/\/+$/, '');
}

/** 当前认证 API 基础地址（默认 staging，可被 PUBLIC_AUTH_API_BASE 覆盖） */
export const AUTH_API_BASE = resolveAuthApiBase();

/** 登录态 token 在 localStorage 的键名（不写进 URL、不打日志） */
export const AUTH_TOKEN_KEY = 'inp_auth_token';

/** 认证请求超时：比统一默认 8s 放宽，发码要走一次外部邮件服务 */
export const AUTH_TIMEOUT_MS = 20000;
