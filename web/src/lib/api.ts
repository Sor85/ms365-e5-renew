import { createContext, useContext } from "react"
export type CallStats = { request: number; success: number; fail: number }

export type AccountStatus = "running" | "paused" | "pending"

/** 从查询结果中检测到的续订。 */
export type Renewals = {
  count: number
  last: {
    at: string
    /** 不为 null 时，续订发生在 since 与 at 之间，具体日期不确定。 */
    since: string | null
    /** 续订前的到期时间，为 null 表示到期后才续订。 */
    previousExpiresAt: string | null
  } | null
  /** 预计的下次续订时间，from 与 to 为可能的最早和最晚时间。 */
  next: { at: string; from: string; to: string } | null
  /** 预测还缺少的续订次数。 */
  missing: number
}

/** 最近一次查询到的 E5 订阅，checkedAt 为空表示尚未查询成功。 */
export type Subscription = {
  sku: string
  status: string
  createdAt: string | null
  /** 未续订时进入下一状态的时间，状态正常时即到期时间。 */
  expiresAt: string | null
  daysLeft: number | null
  licenses: number
  /** 已分配的许可证数，未查询到时为 null。 */
  assigned: number | null
  licenseError: string | null
  checkedAt: string | null
  error: string | null
  renewals: Renewals
}

/** 最近一次查询到的 OneDrive 容量，单位为字节。 */
export type Storage = {
  total: number | null
  remaining: number | null
  error: string | null
}

export type Account = {
  id: string
  ownerId: number
  userName: string
  clientId: string
  needsCredential?: boolean
  isLogin: boolean
  createdAt: string | null
  status: AccountStatus
  pausedReason: string | null
  lastRunAt: string | null
  nextRunAt: string | null
  last: CallStats
  today: CallStats
  logs: { api: string; result: string; success: boolean }[]
  subscription: Subscription | null
  storage: Storage | null
}

export type AccountForm = Pick<
  Account,
  "id" | "ownerId" | "userName" | "clientId" | "isLogin" | "needsCredential"
>

export type Permissions = { login: string[]; noLogin: string[] }

export type AccountHome = {
  quota: number
  notice: string | null
  accounts: Account[]
}

export type User = {
  id: number
  name: string
  status: number
  quota: number
  isAdmin: boolean
  registeredAt: string | null
  lastLoginAt: string | null
}

/** passwordManaged 为 true 时，密码由服务器环境变量管理。 */
export type Profile = User & { passwordManaged: boolean }

export type PlatformField = {
  key: string
  label: string
  required: boolean
  secret: boolean
  placeholder: string | null
  description: string | null
  options: { value: string; label: string }[] | null
}

export type Platform = {
  type: string
  name: string
  /** 为 null 时不支持自动获取会话 ID。 */
  detectHint: string | null
  fields: PlatformField[]
}

export type Channel = {
  id: string
  type: string
  settings: Record<string, string>
  savedSecrets: string[]
  lastSentAt: string | null
  lastError: string | null
}

export type ChannelTarget = {
  settings: Record<string, string>
  name: string | null
}

export type Session = {
  token: string
  setupRequired: boolean
  minPasswordLength: number
  allowRegister: boolean
  user: { id: number; name: string; status: number; isAdmin: boolean } | null
}

export type About = {
  version: string
  startedAt: string | null
  serverTime: string
}

export type PeriodStats = {
  load: number
  syncSeconds: number
  requestSeconds: number
  idleSeconds: number
  login: CallStats
  noLogin: CallStats
  total: CallStats
  secondsPerApi: number
  apis: {
    name: string
    request: number
    fail: number
    failPercent: number
    averageSeconds: number
  }[]
}

export type SystemSettings = {
  allowRegister: boolean
  notice: string | null
  defaultQuota: number
  autoResumeInterval: number
}

export class ApiError extends Error {
  status: number
  /** 按字段名索引的校验错误。 */
  fields: Record<string, string>

  constructor(
    status: number,
    message: string,
    fields: Record<string, string> = {}
  ) {
    super(message)
    this.status = status
    this.fields = fields
  }
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  token?: string
): Promise<T> {
  let response: Response
  try {
    response = await fetch("/api/" + path, {
      method,
      headers: {
        ...(body !== undefined && { "Content-Type": "application/json" }),
        ...(token && { RequestVerificationToken: token }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, "无法连接到服务器")
  }
  const data = response.headers.get("Content-Type")?.includes("json")
    ? await response.json()
    : undefined
  if (response.ok) return data as T
  const fields = Object.fromEntries(
    Object.entries((data?.errors ?? {}) as Record<string, string[]>).map(
      ([name, messages]) => [name, messages[0]]
    )
  )
  const message =
    data?.detail ??
    (response.status === 401
      ? "登录已失效"
      : response.status === 403
        ? "没有访问权限"
        : Object.keys(fields).length > 0
          ? "填写内容有误"
          : `请求失败（${response.status}）`)
  throw new ApiError(response.status, message, fields)
}

export const get = <T>(path: string) => request<T>("GET", path)

// Use the token of the rendered form, never a fresh token from another tab.
export const SessionToken = createContext("")
export function useSend() {
  const token = useContext(SessionToken)
  return <T = void>(
    method: "POST" | "PUT" | "DELETE",
    path: string,
    body?: unknown
  ) => request<T>(method, path, body, token)
}
