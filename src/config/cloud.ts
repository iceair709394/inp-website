/**
 * 业务 Worker 配置（唯一出口）。
 *
 * 现状：默认连生产业务 Worker（`inp-cloud-py`，https://inp-cloud-py.iceair709394.workers.dev）。
 * 本地联调与 staging 用构建期环境变量 `PUBLIC_CLOUD_API_BASE` 覆盖，页面与服务层都不许写死地址。
 */

const DEFAULT_CLOUD_API_BASE = 'https://inp-cloud-py.iceair709394.workers.dev';

function resolveCloudApiBase(): string {
  const override = import.meta.env.PUBLIC_CLOUD_API_BASE;
  const raw = typeof override === 'string' ? override.trim() : '';
  const base = raw === '' ? DEFAULT_CLOUD_API_BASE : raw;
  // 去尾斜杠：拼接时统一由 requestJson 补 '/'
  return base.replace(/\/+$/, '');
}

/** 当前业务 API 基础地址（默认生产，可被 PUBLIC_CLOUD_API_BASE 覆盖） */
export const CLOUD_API_BASE = resolveCloudApiBase();

/** 业务只读接口超时：需要跨 Worker 查 D1，比默认 8s 略放宽 */
export const CLOUD_TIMEOUT_MS = 15000;