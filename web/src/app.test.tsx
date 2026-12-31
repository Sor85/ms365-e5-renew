import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router"
import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { App } from "@/app"
import type { Account, Session } from "@/lib/api"
import { createQueryClient } from "@/lib/queries"

const admin = { id: 1, name: "Admin", status: 1, isAdmin: true }

const session: Session = {
  token: "token",
  setupRequired: false,
  minPasswordLength: 8,
  allowRegister: false,
  user: admin,
}

const stats = { request: 3, success: 2, fail: 1 }

const account: Account = {
  id: "acc",
  ownerId: 1,
  userName: "demo@contoso.onmicrosoft.com",
  clientId: "11111111-2222-3333-4444-555555555555",
  isLogin: false,
  createdAt: null,
  status: "paused",
  pausedReason: "客户端密码错误",
  lastRunAt: null,
  nextRunAt: null,
  last: stats,
  today: stats,
  logs: [
    { api: "用户.用户.列出用户", result: "403 Forbidden", success: false },
  ],
  subscription: null,
  storage: null,
}

const field = {
  required: true,
  secret: false,
  placeholder: null,
  description: null,
  options: null,
}

const platforms = [
  {
    type: "telegram",
    name: "Telegram",
    detectHint: "提示",
    fields: [{ ...field, key: "token", label: "Bot Token", secret: true }],
  },
  {
    type: "qq",
    name: "QQ 官方机器人",
    detectHint: "提示",
    fields: [
      { ...field, key: "secret", label: "AppSecret", secret: true },
      {
        ...field,
        key: "scope",
        label: "会话类型",
        options: [
          { value: "private", label: "私聊" },
          { value: "group", label: "群聊" },
        ],
      },
      { ...field, key: "target", label: "会话 ID" },
    ],
  },
]

let routes: Record<string, { status?: number; body?: unknown }>
let calls: { method: string; path: string; init: RequestInit }[]

beforeEach(() => {
  calls = []
  routes = { "GET session": { body: session } }
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = url.replace("/api/", "")
    calls.push({ method: init.method!, path, init })
    const { status = 200, body } = routes[`${init.method} ${path}`] ?? {
      status: 404,
    }
    return body === undefined
      ? new Response(null, { status })
      : Response.json(body, { status })
  })
})

afterEach(cleanup)

const open = (path: string) =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>
  )

test("未设置密码时任何地址都显示设置页", async () => {
  routes["GET session"].body = { ...session, setupRequired: true, user: null }
  open("/admin/users")
  await screen.findByRole("heading", { name: "设置管理员密码" })
})

test("登录失败时在密码框下显示原因，请求带防伪令牌", async () => {
  routes["GET session"].body = { ...session, user: null }
  routes["POST login"] = {
    status: 400,
    body: { errors: { password: ["密码错误"] } },
  }
  open("/admin/login")
  await userEvent.type(await screen.findByLabelText("管理员密码"), "wrong")
  await userEvent.click(screen.getByRole("button", { name: "登录" }))
  await screen.findByText("密码错误")
  const login = calls.find((x) => x.path === "login")!
  expect(login.init.headers).toMatchObject({
    RequestVerificationToken: "token",
  })
})

test("主页显示暂停原因和调用记录，菜单不含已移除的入口", async () => {
  routes["GET accounts"] = {
    body: { quota: 5, notice: null, accounts: [account] },
  }
  open("/")
  await screen.findByText("1 个账号已被暂停运行")
  // 宽屏和窄屏各有一个入口，由样式决定显示哪个
  expect(screen.getAllByRole("link", { name: "使用帮助" })).toHaveLength(2)
  await userEvent.click(screen.getByRole("button", { name: /demo@contoso/ }))
  await screen.findByText("暂停原因：客户端密码错误")
  // 聚焦内容中部的按钮会使窗口较矮时自动滚动
  expect(document.activeElement).toBe(screen.getByRole("dialog"))
  screen.getByText("403 Forbidden")
  expect(screen.queryByText(/桌面版|捐助/)).toBeNull()
})

test("显示 E5 订阅剩余天数，查询失败时保留上次结果", async () => {
  const subscription = {
    sku: "DEVELOPERPACK_E5",
    status: "Enabled",
    createdAt: "2026-01-01T00:00:00Z",
    expiresAt: "2027-02-01T00:00:00Z",
    daysLeft: 23,
    licenses: 25,
    assigned: 14,
    licenseError: null,
    checkedAt: "2027-01-09T00:00:00Z",
    error: "HTTP 403",
    renewals: {
      count: 4,
      last: {
        at: "2026-11-03T04:00:00Z",
        since: null,
        previousExpiresAt: "2026-12-01T00:00:00Z",
      },
      next: {
        at: "2099-01-04T04:00:00Z",
        from: "2099-01-01T04:00:00Z",
        to: "2099-01-06T04:00:00Z",
      },
      missing: 0,
    },
  }
  routes["GET accounts"] = {
    body: {
      quota: 5,
      notice: null,
      accounts: [
        {
          ...account,
          subscription,
          storage: {
            total: 10 * 1024 ** 3,
            remaining: 8.5 * 1024 ** 3,
            error: null,
          },
        },
        {
          ...account,
          id: "expired",
          subscription: {
            ...subscription,
            status: "Suspended",
            renewals: { count: 0, last: null, next: null, missing: 3 },
          },
        },
        {
          ...account,
          id: "unknown",
          subscription: { ...subscription, checkedAt: null },
        },
      ],
    },
  }
  open("/")
  const first = await screen.findByRole("button", { name: /剩余 23 天/ })
  screen.getByLabelText(
    /^2026\/11\/03 续订成功，当时剩余 28 天，E5 订阅剩余 23 天/
  )
  expect(screen.getAllByLabelText(/E5 订阅剩余 23 天/)).toHaveLength(1)
  screen.getByText("订阅已停用")
  await userEvent.click(first)
  await screen.findByText("DEVELOPERPACK_E5")
  screen.getByText("到期时间")
  screen.getByText("已分配 14 个，共 25 个")
  screen.getByText("剩余 8.5 GB，共 10 GB")
  screen.getByText("最近一次查询 E5 订阅失败，当前显示上次的结果：HTTP 403")
  screen.getByText("次续订成功")
  screen.getByText("2026/11/03")
  screen.getByText("当时剩余 28 天")
  screen.getByText("2099/01/04")
  screen.getByText("2099/01/01 至 01/06")
  await userEvent.keyboard("{Escape}")
  await userEvent.click(screen.getByRole("button", { name: /订阅已停用/ }))
  await screen.findByText("尚未记录到续订")
  screen.getByText("还需 3 次续订记录")
})

test("切换调用方式后必须重新填写凭据", async () => {
  routes["GET accounts/acc"] = { body: account }
  routes["GET accounts/permissions"] = {
    body: { login: ["People.Read.All"], noLogin: ["Mail.Read"] },
  }
  open("/accounts/acc")
  const secret = await screen.findByLabelText<HTMLInputElement>("客户端机密")
  expect(secret.required).toBe(false)
  await screen.findByText("Mail.Read")
  await userEvent.click(screen.getByRole("radio", { name: "登录调用" }))
  expect(screen.queryByLabelText("账号密码")).toBeNull()
  screen.getByRole("button", { name: "授权运行账号" })
  screen.getByText("People.Read.All")
})

test("获取会话 ID 后填入表单并保存", async () => {
  routes["GET notifications/platforms"] = { body: platforms }
  routes["GET notifications"] = { body: [] }
  routes["POST notifications/detect"] = {
    body: { settings: { target: "OPENID", scope: "group" }, name: null },
  }
  routes["POST notifications"] = { status: 201, body: {} }
  open("/notifications")
  await screen.findByText("没有通知渠道")
  await userEvent.click(screen.getByRole("button", { name: "添加渠道" }))
  await userEvent.click(screen.getByRole("radio", { name: "QQ 官方机器人" }))
  await userEvent.type(screen.getByLabelText("AppSecret"), "abc")
  await userEvent.click(screen.getByRole("button", { name: "获取会话 ID" }))
  await screen.findByDisplayValue("OPENID")
  await userEvent.click(
    screen.getAllByRole("button", { name: "添加渠道" }).at(-1)!
  )
  await screen.findByText("没有通知渠道")
  const body = (path: string) =>
    JSON.parse(
      calls.find((x) => x.path === path && x.init.body)!.init.body as string
    )
  expect(body("notifications/detect").settings.scope).toBe("private")
  expect(body("notifications")).toEqual({
    type: "qq",
    settings: { secret: "abc", target: "OPENID", scope: "group" },
  })
})

test("通知渠道显示失败原因，编辑时不要求重填已保存的凭据", async () => {
  routes["GET notifications/platforms"] = { body: platforms }
  routes["GET notifications"] = {
    body: [
      {
        id: "ch",
        type: "telegram",
        settings: { note: "值班群" },
        savedSecrets: ["token"],
        lastSentAt: "2026-01-01T00:00:00Z",
        lastError: "平台返回错误：chat not found",
      },
    ],
  }
  open("/notifications")
  await screen.findByText("平台返回错误：chat not found")
  screen.getByText("Telegram · 值班群")
  await userEvent.click(screen.getByRole("button", { name: "编辑" }))
  expect(screen.getByLabelText<HTMLInputElement>("Bot Token").required).toBe(
    false
  )
})

test("普通用户看不到管理页面", async () => {
  routes["GET session"].body = {
    ...session,
    user: { ...admin, isAdmin: false },
  }
  open("/admin/users")
  await screen.findByRole("heading", { name: "页面不存在" })
  expect(screen.queryByText("系统设置")).toBeNull()
})

test("未登录时可查看使用帮助", async () => {
  routes["GET session"].body = { ...session, user: null }
  open("/help")
  await screen.findByRole("heading", { name: "使用帮助" })
  await screen.findByRole("heading", { name: /注册 Azure 应用/ })
})

test("关闭注册后仍可使用本站用户名登录", async () => {
  routes["GET session"].body = { ...session, user: null }
  open("/register")
  await screen.findByLabelText("用户名")
  expect(screen.queryByRole("link", { name: "注册账户" })).toBeNull()
  expect(screen.queryByText(/GitHub 账户|Microsoft 个人账户/)).toBeNull()
})
test("注册表单提交本站凭据", async () => {
  routes["GET session"].body = { ...session, user: null, allowRegister: true }
  routes["POST register"] = { status: 409, body: { detail: "用户名已存在" } }
  open("/register")
  await userEvent.type(await screen.findByLabelText("用户名"), "local_user")
  await userEvent.type(screen.getByLabelText("密码"), "example-1234")
  await userEvent.type(screen.getByLabelText("确认密码"), "example-1234")
  await userEvent.click(screen.getByRole("button", { name: "注册" }))
  await screen.findByText("用户名已存在")
  expect(
    JSON.parse(String(calls.find((x) => x.path === "register")!.init.body))
  ).toEqual({
    name: "local_user",
    password: "example-1234",
    confirmPassword: "example-1234",
  })
})

test("旧标签页写入绑定原会话并在身份变化后清空表单", async () => {
  routes["GET profile"] = { body: { ...admin, quota: 1 } }
  routes["PUT profile"] = { status: 403 }
  open("/profile")
  const name = await screen.findByLabelText("用户名")
  await userEvent.type(name, "old")
  routes["GET session"].body = {
    ...session,
    token: "next",
    user: { ...admin, id: 2, name: "second" },
  }
  routes["GET profile"] = {
    body: { ...admin, id: 2, name: "second", quota: 1 },
  }
  await userEvent.click(screen.getByRole("button", { name: "保存修改" }))
  await screen.findByDisplayValue("second")
  expect(calls.find((c) => c.method === "PUT")?.init.headers).toMatchObject({
    RequestVerificationToken: "token",
  })
})

test("可选通知密钥支持取消清除及明确删除", async () => {
  routes["GET notifications/platforms"] = {
    body: [
      {
        type: "onebot",
        name: "OneBot",
        fields: [
          {
            ...field,
            key: "token",
            label: "Token",
            required: false,
            secret: true,
          },
        ],
      },
    ],
  }
  routes["GET notifications"] = {
    body: [
      { id: "demo", type: "onebot", settings: {}, savedSecrets: ["token"] },
    ],
  }
  routes["PUT notifications/demo"] = { status: 204 }
  open("/notifications")
  await userEvent.click(await screen.findByRole("button", { name: "编辑" }))
  const clear = () =>
    userEvent.click(screen.getByRole("button", { name: "清除Token" }))
  await clear()
  await userEvent.click(screen.getByRole("button", { name: "取消清除" }))
  await clear()
  await userEvent.click(screen.getByRole("button", { name: "保存修改" }))
  expect(
    JSON.parse(calls.find((c) => c.method === "PUT")!.init.body as string)
      .clearSecrets
  ).toEqual(["token"])
})

test("点击表头按该列排序，再次点击切换方向", async () => {
  const user = (id: number, name: string, quota: number, day: number) => ({
    ...admin,
    id,
    name,
    quota,
    registeredAt: `2026-01-0${day}T00:00:00Z`,
    lastLoginAt: null,
  })
  routes["GET admin/users"] = {
    body: [
      user(1, "beta", 5, 1),
      user(2, "alpha", 9, 2),
      user(3, "gamma", 5, 3),
    ],
  }
  routes["GET admin/accounts"] = {
    body: [
      { ...account, id: "a1", ownerId: 2, status: "running" },
      { ...account, id: "a2", ownerId: 2, status: "running" },
      { ...account, id: "a3", ownerId: 3, userName: "lab@fabrikam.com" },
    ],
  }
  open("/admin/users")
  await screen.findByText("gamma")
  const names = () =>
    screen
      .getAllByRole("row")
      .slice(1)
      .map((row) => row.querySelector("td")!.textContent)
  const click = (name: string) =>
    userEvent.click(screen.getByRole("button", { name }))
  const direction = (name: string) =>
    screen.getByRole("columnheader", { name }).getAttribute("aria-sort")
  expect(screen.queryByRole("combobox")).toBeNull()
  expect(direction("注册时间")).toBe("descending")
  expect(names()).toEqual(["gamma", "alpha", "beta"])
  await click("注册时间")
  expect(direction("注册时间")).toBe("ascending")
  expect(names()).toEqual(["beta", "alpha", "gamma"])
  await click("用户名")
  expect(direction("注册时间")).toBe("none")
  expect(names()).toEqual(["alpha", "beta", "gamma"])
  await click("运行账号")
  expect(names()).toEqual(["gamma", "alpha", "beta"])
  screen.getByText("1 个暂停")
  screen.getByText("正在运行 2，已暂停 1")
  expect(screen.queryByRole("link", { name: "全站账号" })).toBeNull()
  await userEvent.type(screen.getByLabelText("搜索用户"), "fabrikam")
  expect(names()).toEqual(["gamma"])
})

test("修改密码需要当前密码，两次输入不一致时不能提交", async () => {
  routes["GET profile"] = {
    body: { ...admin, quota: 1, passwordManaged: false },
  }
  routes["PUT profile/password"] = { status: 204 }
  open("/profile")
  await userEvent.type(await screen.findByLabelText("当前密码"), "old-pass-1")
  await userEvent.type(screen.getByLabelText("新密码"), "new-pass-1")
  const confirm = screen.getByLabelText<HTMLInputElement>("确认新密码")
  const submit = screen.getByRole<HTMLButtonElement>("button", {
    name: "修改密码",
  })
  await userEvent.type(confirm, "new-pass")
  screen.getByText("两次输入的密码不一致")
  expect(submit.disabled).toBe(true)
  await userEvent.type(confirm, "-1")
  await userEvent.click(submit)
  await vi.waitFor(() => expect(confirm.value).toBe(""))
  const call = calls.find((x) => x.path === "profile/password")!
  expect(JSON.parse(call.init.body as string)).toEqual({
    currentPassword: "old-pass-1",
    password: "new-pass-1",
    confirmPassword: "new-pass-1",
  })
})

test("管理员密码由环境变量管理时不显示修改表单", async () => {
  routes["GET profile"] = {
    body: { ...admin, quota: 1, passwordManaged: true },
  }
  open("/profile")
  await screen.findByText(/ADMIN_PASSWORD/)
  expect(screen.queryByLabelText("新密码")).toBeNull()
})

test("用户详情中管理员修改自己的密码，普通用户的密码可重置", async () => {
  routes["GET profile"] = {
    body: { ...admin, quota: 1, passwordManaged: false },
  }
  routes["GET admin/users/1"] = {
    body: { user: { ...admin, quota: 1 }, accounts: [] },
  }
  routes["GET admin/users/2"] = {
    body: {
      user: { ...admin, id: 2, name: "member", isAdmin: false, quota: 1 },
      accounts: [],
    },
  }
  open("/admin/users/1")
  await screen.findByLabelText("当前密码")
  screen.getByRole("button", { name: "修改密码" })
  cleanup()
  open("/admin/users/2")
  await screen.findByRole("button", { name: "重置密码" })
  expect(screen.queryByLabelText("当前密码")).toBeNull()
})

test("密码框可以单独切换明文显示", async () => {
  routes["GET profile"] = {
    body: { ...admin, quota: 1, passwordManaged: false },
  }
  open("/profile")
  const current = await screen.findByLabelText<HTMLInputElement>("当前密码")
  const next = screen.getByLabelText<HTMLInputElement>("新密码")
  await userEvent.type(current, "old-pass-1")
  await userEvent.click(screen.getByRole("button", { name: "显示当前密码" }))
  expect([current.type, next.type]).toEqual(["text", "password"])
  expect(current.value).toBe("old-pass-1")
  await userEvent.click(screen.getByRole("button", { name: "隐藏当前密码" }))
  expect(current.type).toBe("password")
  expect(calls.some((x) => x.method === "PUT")).toBe(false)
})
