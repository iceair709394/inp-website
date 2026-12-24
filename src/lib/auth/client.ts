/**
 * 认证 API 调用与错误文案映射。
 *
 * 约束：
 *   1. 页面不得直接 fetch，一律走本层的函数，本层统一走 requestJson；
 *   2. token 只进 localStorage 与 Authorization 头，不进 URL、不进 console、不渲染到可见文字；
 *   3. 后端 `{ ok: false, code, message }` 的 code 由 requestJson 保留在 AppError.code，
 *      本层按 code 映射成可读中英文，不把裸 `HTTP_<status>` 或异常栈抛给页面。
 */

import { AUTH_API_BASE, AUTH_TIMEOUT_MS, AUTH_TOKEN_KEY } from '@/config/auth';
import { CLOUD_API_BASE, CLOUD_TIMEOUT_MS } from '@/config/cloud';
import { requestJson } from '@/lib/http/client';
import { AppError, isAppError } from '@/lib/http/errors';
import type { Locale } from '@/i18n/locales';

export type AuthMode = 'login' | 'register';

export interface AuthUser {
  id: string;
  email: string;
}

export interface AuthSessionInfo {
  id: string;
  expires_at: number;
}

export interface VerifyResult {
  ok: true;
  token: string;
  user: AuthUser;
  session: AuthSessionInfo;
}

export interface SessionResult {
  ok: true;
  user: AuthUser;
  session: AuthSessionInfo;
}

export interface OkResult {
  ok: true;
}

export interface AccountSession {
  id: string;
  created_at: number;
  expires_at: number;
  current: boolean;
  user_agent: string;
}

export interface SessionsResult {
  ok: true;
  sessions: AccountSession[];
}

export interface RevokeResult extends OkResult {
  revoked?: number;
}

export interface EmailChangeConfirmResult extends OkResult {
  changed?: boolean;
}

export interface AccountDeleteConfirmResult extends OkResult {
  deleted?: boolean;
}

export interface SubscriptionInfo {
  plan: { id: string; name: string; source: string } | null;
  status: 'active' | 'expired' | 'used_up' | 'none';
  started_ms: number;
  expires_ms: number;
  quota_tokens: number;
  used_tokens: number;
  remaining_tokens: number;
}

export type SubscriptionResult = { ok: true; info: SubscriptionInfo } | { ok: false; error: unknown };

type Bilingual = Record<Locale, string>;

/** 后端错误码 → 可读文案（覆盖工单 §二.6 的 12 个码 + 服务端兜底码） */
const MESSAGES: Record<string, Bilingual> = {
  invalid_request: {
    zh: '提交的内容不完整或不合法，请检查后重试',
    en: 'Some fields are missing or invalid. Please check and try again.',
  },
  invite_invalid: {
    zh: '邀请码无效或已失效',
    en: 'That invite code is invalid or no longer active.',
  },
  invite_used: {
    zh: '这个邀请码已经被使用',
    en: 'That invite code has already been used.',
  },
  invite_required: {
    zh: '该邮箱还没有有效的邀请码，请先在注册模式完成邀请码校验',
    en: 'This email has no valid invite yet. Validate your invite code in register mode first.',
  },
  email_exists: {
    zh: '该邮箱已注册，请直接登录',
    en: 'This email is already registered. Please sign in instead.',
  },
  account_not_found: {
    zh: '该邮箱还没有账号，请先注册',
    en: 'No account exists for this email yet. Please register first.',
  },
  invalid_code: {
    zh: '验证码不正确或已过期',
    en: 'The verification code is incorrect or has expired.',
  },
  rate_limited: {
    zh: '请求过于频繁，请稍后再试',
    en: 'Too many requests. Please wait a moment and try again.',
  },
  mail_unavailable: {
    zh: '邮件服务暂时不可用，请稍后再试',
    en: 'The email service is temporarily unavailable. Please try again later.',
  },
  invalid_session: {
    zh: '登录已失效，请重新登录',
    en: 'Your session is no longer valid. Please sign in again.',
  },
  invalid_email: {
    zh: '请输入合法的新邮箱地址',
    en: 'Enter a valid new email address.',
  },
  same_email: {
    zh: '新邮箱不能与当前邮箱相同',
    en: 'The new email must be different from your current email.',
  },
  email_taken: {
    zh: '该邮箱已被其他账号使用',
    en: 'That email is already in use by another account.',
  },
  session_not_found: {
    zh: '该设备会话已不存在，列表已刷新',
    en: 'That device session no longer exists. The list has been refreshed.',
  },
  forbidden: {
    zh: '没有权限执行这个操作',
    en: 'You are not allowed to do that.',
  },
  auth_error: {
    zh: '认证失败，请重试',
    en: 'Authentication failed. Please try again.',
  },
  auth_misconfigured: {
    zh: '认证服务暂不可用，请稍后再试',
    en: 'The authentication service is temporarily unavailable.',
  },
  internal_error: {
    zh: '服务端出错，请稍后再试',
    en: 'The server had a problem. Please try again later.',
  },
  not_found: {
    zh: '接口不存在，请稍后再试',
    en: 'The endpoint was not found. Please try again later.',
  },
};

const NETWORK_MESSAGE: Bilingual = {
  zh: '网络连接失败，请检查网络后重试',
  en: 'Network error. Check your connection and try again.',
};

const TIMEOUT_MESSAGE: Bilingual = {
  zh: '请求超时，请稍后再试',
  en: 'The request timed out. Please try again.',
};

const GENERIC_MESSAGE: Bilingual = {
  zh: '操作失败，请稍后重试',
  en: 'Something went wrong. Please try again.',
};

/** 把任意异常翻译成当前语言的可读提示 */
export function authErrorMessage(locale: Locale, error: unknown): string {
  if (!isAppError(error)) return GENERIC_MESSAGE[locale];
  if (error.kind === 'network') return NETWORK_MESSAGE[locale];
  if (error.kind === 'timeout') return TIMEOUT_MESSAGE[locale];
  const code = error.code ?? '';
  const mapped = MESSAGES[code];
  return mapped ? mapped[locale] : GENERIC_MESSAGE[locale];
}

/** 会话类错误：401 表示 token 不可用，需要清本地 token */
export function isSessionInvalid(error: unknown): boolean {
  return isAppError(error) && error.kind === 'http' && error.status === 401;
}

/**
 * 账号管理类接口的“会话失效”判定：只看后端错误码 invalid_session。
 * 注意：验证码错误（invalid_code）同样返回 HTTP 401，不能按状态码一刀切清 token。
 */
export function isInvalidSessionError(error: unknown): boolean {
  return isAppError(error) && error.kind === 'http' && error.code === 'invalid_session';
}

/** 撤销会话时目标已不存在（404 session_not_found） */
export function isSessionNotFoundError(error: unknown): boolean {
  return isAppError(error) && error.kind === 'http' && error.code === 'session_not_found';
}

/** 网络/超时类错误：此时不能判断 token 是否还有效，保留本地 token */
export function isTransportFailure(error: unknown): boolean {
  return isAppError(error) && (error.kind === 'network' || error.kind === 'timeout');
}

export function readStoredToken(): string | null {
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function storeToken(token: string): void {
  try {
    window.localStorage.setItem(AUTH_TOKEN_KEY, token);
  } catch {
    // 存不进去（隐私模式等）不阻断本次登录，仅影响刷新后恢复
  }
}

export function clearStoredToken(): void {
  try {
    window.localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // 清不掉也不抛：页面会回到未登录态
  }
}

function authHeaders(token?: string): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** 注册第一步：校验邀请码（200 才继续发码） */
export function claimInvite(email: string, inviteCode: string): Promise<OkResult> {
  return requestJson<OkResult>('/v1/invite/claim', {
    method: 'POST',
    body: { email, invite_code: inviteCode },
    baseUrl: AUTH_API_BASE,
    timeoutMs: AUTH_TIMEOUT_MS,
  });
}

/** 发邮箱验证码（mode: login | register） */
export function sendOtp(email: string, mode: AuthMode): Promise<OkResult & { sent?: boolean }> {
  return requestJson<OkResult & { sent?: boolean }>('/v1/auth/otp/send', {
    method: 'POST',
    body: { email, mode },
    baseUrl: AUTH_API_BASE,
    timeoutMs: AUTH_TIMEOUT_MS,
  });
}

/** 验证码换会话 token */
export function verifyOtp(email: string, code: string): Promise<VerifyResult> {
  return requestJson<VerifyResult>('/v1/auth/otp/verify', {
    method: 'POST',
    body: { email, code },
    baseUrl: AUTH_API_BASE,
    timeoutMs: AUTH_TIMEOUT_MS,
  });
}

/** 用 Bearer 取当前会话（刷新后恢复登录态） */
export function fetchSession(token: string): Promise<SessionResult> {
  return requestJson<SessionResult>('/v1/auth/session', {
    method: 'GET',
    headers: authHeaders(token),
    baseUrl: AUTH_API_BASE,
    timeoutMs: AUTH_TIMEOUT_MS,
  });
}

function isSubscriptionInfo(value: unknown): value is SubscriptionInfo {
  if (!value || typeof value !== 'object') return false;
  const raw = value as Record<string, unknown>;
  if (raw.ok === false) return false;
  if (raw.status !== 'active' && raw.status !== 'expired' && raw.status !== 'used_up' && raw.status !== 'none') {
    return false;
  }
  for (const key of ['started_ms', 'expires_ms', 'quota_tokens', 'used_tokens', 'remaining_tokens']) {
    const numeric = raw[key];
    if (typeof numeric !== 'number' || !Number.isFinite(numeric)) return false;
  }
  if (raw.plan === null) return true;
  if (!raw.plan || typeof raw.plan !== 'object') return false;
  const plan = raw.plan as Record<string, unknown>;
  return typeof plan.id === 'string' && typeof plan.name === 'string' && typeof plan.source === 'string';
}

/**
 * 取当前订阅 / 试用状态（业务 Worker，只读；首次调用由服务端懒开通试用）。
 * 网络/超时/HTTP/字段不合法统一返回 `{ ok: false, error }`，401 保留 AppError 原样给页面按会话失效处理。
 */
export async function fetchSubscription(token: string): Promise<SubscriptionResult> {
  try {
    const raw = await requestJson<unknown>('/v1/subscription/me', {
      method: 'GET',
      headers: authHeaders(token),
      baseUrl: CLOUD_API_BASE,
      timeoutMs: CLOUD_TIMEOUT_MS,
    });
    if (!isSubscriptionInfo(raw)) {
      return {
        ok: false,
        error: new AppError({
          kind: 'parse',
          message: '订阅接口返回字段缺失或不合法',
          code: 'SUBSCRIPTION_INVALID',
        }),
      };
    }
    const info: SubscriptionInfo = {
      plan: raw.plan ? { id: raw.plan.id, name: raw.plan.name, source: raw.plan.source } : null,
      status: raw.status,
      started_ms: raw.started_ms,
      expires_ms: raw.expires_ms,
      quota_tokens: raw.quota_tokens,
      used_tokens: raw.used_tokens,
      remaining_tokens: raw.remaining_tokens,
    };
    return { ok: true, info };
  } catch (error) {
    return { ok: false, error };
  }
}

/** 退出登录（服务端删除会话，幂等） */
export function logout(token: string): Promise<OkResult & { revoked?: number }> {
  return requestJson<OkResult & { revoked?: number }>('/v1/auth/logout', {
    method: 'POST',
    headers: authHeaders(token),
    baseUrl: AUTH_API_BASE,
    timeoutMs: AUTH_TIMEOUT_MS,
  });
}

/** 当前账号的全部有效登录设备会话（当前设备 current:true） */
export function listAccountSessions(token: string): Promise<SessionsResult> {
  return requestJson<SessionsResult>('/v1/auth/sessions', {
    method: 'GET',
    headers: authHeaders(token),
    baseUrl: AUTH_API_BASE,
    timeoutMs: AUTH_TIMEOUT_MS,
  });
}

/** 退出指定的另一台设备会话 */
export function revokeSession(token: string, sessionId: string): Promise<RevokeResult> {
  return requestJson<RevokeResult>('/v1/auth/sessions/revoke', {
    method: 'POST',
    headers: authHeaders(token),
    body: { session_id: sessionId },
    baseUrl: AUTH_API_BASE,
    timeoutMs: AUTH_TIMEOUT_MS,
  });
}

/** 退出除当前设备外的所有会话（当前设备保留） */
export function revokeOtherSessions(token: string): Promise<RevokeResult> {
  return requestJson<RevokeResult>('/v1/auth/sessions/revoke', {
    method: 'POST',
    headers: authHeaders(token),
    body: { all_except_current: true },
    baseUrl: AUTH_API_BASE,
    timeoutMs: AUTH_TIMEOUT_MS,
  });
}

/** 改邮箱第一步：向当前邮箱与新邮箱各发 6 位验证码 */
export function sendEmailChangeCode(token: string, newEmail: string): Promise<OkResult & { sent?: boolean }> {
  return requestJson<OkResult & { sent?: boolean }>('/v1/auth/email/change/code', {
    method: 'POST',
    headers: authHeaders(token),
    body: { new_email: newEmail.trim().toLowerCase() },
    baseUrl: AUTH_API_BASE,
    timeoutMs: AUTH_TIMEOUT_MS,
  });
}

/** 改邮箱第二步：原邮箱码 + 新邮箱码同时正确才生效 */
export function confirmEmailChange(token: string, oldCode: string, newCode: string): Promise<EmailChangeConfirmResult> {
  return requestJson<EmailChangeConfirmResult>('/v1/auth/email/change/confirm', {
    method: 'POST',
    headers: authHeaders(token),
    body: { old_code: oldCode.trim(), new_code: newCode.trim() },
    baseUrl: AUTH_API_BASE,
    timeoutMs: AUTH_TIMEOUT_MS,
  });
}

/** 注销第一步：向当前邮箱发 6 位注销验证码（无请求体） */
export function sendAccountDeleteCode(token: string): Promise<OkResult & { sent?: boolean }> {
  return requestJson<OkResult & { sent?: boolean }>('/v1/auth/account/delete/code', {
    method: 'POST',
    headers: authHeaders(token),
    baseUrl: AUTH_API_BASE,
    timeoutMs: AUTH_TIMEOUT_MS,
  });
}

/** 注销第二步：验证码正确后删除账号（不可恢复） */
export function confirmAccountDelete(token: string, code: string): Promise<AccountDeleteConfirmResult> {
  return requestJson<AccountDeleteConfirmResult>('/v1/auth/account/delete/confirm', {
    method: 'POST',
    headers: authHeaders(token),
    body: { code: code.trim() },
    baseUrl: AUTH_API_BASE,
    timeoutMs: AUTH_TIMEOUT_MS,
  });
}

/** 客户端邮箱校验：与服务端同一条规则，避免白跑一次请求 */
export function isValidEmail(value: string): boolean {
  const email = value.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

/** 客户端验证码校验：必须 6 位数字 */
export function isValidOtpCode(value: string): boolean {
  return /^\d{6}$/.test(value.trim());
}
