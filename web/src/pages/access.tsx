import { useState, type ReactNode } from "react"
import { Link, useLocation } from "react-router"

import {
  FormError,
  PageTitle,
  SubmitButton,
  TextField,
} from "@/components/common"
import { Brand } from "@/components/layout"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { ScrollArea } from "@/components/ui/scroll-area"
import { useSend, type Session } from "@/lib/api"
import { fieldErrors, formError, useIdentityAction } from "@/lib/queries"

function AccessPage({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children?: ReactNode
}) {
  return (
    <div className="grid h-svh bg-card text-sm leading-5 lg:grid-cols-2">
      <div
        aria-hidden
        className="relative hidden overflow-hidden bg-background lg:block"
      >
        <img
          src="/favicon.svg"
          alt=""
          className="absolute top-1/2 right-[18%] h-[118%] max-w-none -translate-y-1/2"
        />
      </div>
      <ScrollArea className="h-svh">
        <main className="mx-auto flex min-h-svh max-w-sm flex-col justify-center gap-8 p-6">
          <PageTitle>{title}</PageTitle>
          <Brand />
          <div className="flex flex-col gap-1.5">
            <h1 className="text-3xl leading-10 font-semibold tracking-tight">
              {title}
            </h1>
            <p className="text-muted-foreground">{description}</p>
          </div>
          {children}
        </main>
      </ScrollArea>
    </div>
  )
}

export function SetupPage({ session }: { session: Session }) {
  const send = useSend()
  const min = session.minPasswordLength
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const save = useIdentityAction(() =>
    send("POST", "setup", { password, confirmPassword })
  )
  const errors = fieldErrors(save.error)
  return (
    <AccessPage
      title="设置管理员密码"
      description={`首次使用需要设置管理员密码，长度至少 ${min} 个字符。设置完成后此页面关闭。`}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate()
        }}
      >
        <FieldGroup>
          <TextField
            label="管理员密码"
            type="password"
            autoComplete="new-password"
            minLength={min}
            required
            autoFocus
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={errors.password}
          />
          <TextField
            label="确认密码"
            type="password"
            autoComplete="new-password"
            minLength={min}
            required
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            error={errors.confirmPassword}
          />
          <FormError message={formError(save.error)} />
          <SubmitButton size="lg" pending={save.isPending}>
            保存并登录
          </SubmitButton>
        </FieldGroup>
      </form>
    </AccessPage>
  )
}

const helpLink = (
  <Button variant="link" size="sm" asChild>
    <Link to="/help">使用帮助</Link>
  </Button>
)

export function LoginPage({ session }: { session: Session }) {
  const { pathname } = useLocation()
  if (pathname.toLowerCase() === "/admin/login") return <AdminLogin />
  const register = pathname === "/register" && session.allowRegister
  return (
    <LocalLogin key={String(register)} register={register} session={session} />
  )
}

function AdminLogin() {
  const send = useSend()
  const [password, setPassword] = useState("")
  const login = useIdentityAction(() => send("POST", "login", { password }))
  return (
    <AccessPage title="管理员登录" description="使用管理员密码登录。">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          login.mutate()
        }}
      >
        <FieldGroup>
          <TextField
            label="管理员密码"
            type="password"
            autoComplete="current-password"
            required
            autoFocus
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={fieldErrors(login.error).password}
          />
          <FormError message={formError(login.error)} />
          <SubmitButton size="lg" pending={login.isPending}>
            登录
          </SubmitButton>
          <div className="flex justify-center">
            <Button variant="link" size="sm" asChild>
              <Link to="/">用户登录</Link>
            </Button>
            {helpLink}
          </div>
        </FieldGroup>
      </form>
    </AccessPage>
  )
}

function LocalLogin({
  register,
  session,
}: {
  register: boolean
  session: Session
}) {
  const send = useSend()
  const [name, setName] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const submit = useIdentityAction(() =>
    register
      ? send("POST", "register", { name, password, confirmPassword })
      : send("POST", "login", { name, password })
  )
  const title = register ? "注册账户" : "用户登录"
  return (
    <AccessPage
      title={title}
      description={
        register
          ? "注册后需同意使用条款并激活账户。"
          : "使用本站用户名和密码登录。"
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          submit.mutate()
        }}
      >
        <FieldGroup>
          <TextField
            label="用户名"
            required
            autoFocus
            autoComplete="username"
            maxLength={32}
            value={name}
            onChange={(e) => setName(e.target.value)}
            description={
              register
                ? "4–32 位，可使用字母、数字、_ 和 -，不区分大小写。"
                : undefined
            }
          />
          <TextField
            label="密码"
            required
            type="password"
            autoComplete={register ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            description={
              register
                ? `至少 ${session.minPasswordLength} 个字符。`
                : undefined
            }
          />
          {register && (
            <TextField
              label="确认密码"
              required
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          )}
          <FormError message={submit.error?.message ?? null} />
          <SubmitButton size="lg" pending={submit.isPending}>
            {register ? "注册" : "登录"}
          </SubmitButton>
          <div className="flex flex-wrap justify-center">
            {session.allowRegister && (
              <Button variant="link" size="sm" asChild>
                <Link to={register ? "/login" : "/register"}>
                  {register ? "用户登录" : "注册账户"}
                </Link>
              </Button>
            )}
            <Button variant="link" size="sm" asChild>
              <Link to="/admin/login">管理员登录</Link>
            </Button>
            {helpLink}
          </div>
        </FieldGroup>
      </form>
    </AccessPage>
  )
}

const Terms = ({ title, items }: { title: string; items: string[] }) => (
  <section className="flex flex-col gap-2">
    <h2 className="font-medium">{title}</h2>
    <ul className="flex list-disc flex-col gap-1 pl-5 text-muted-foreground">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  </section>
)

export function ActivatePage({ isAdmin }: { isAdmin: boolean }) {
  const send = useSend()
  const [accepted, setAccepted] = useState(false)
  const activate = useIdentityAction(() => send("POST", "activate"))
  return (
    <AccessPage
      title="激活账户"
      description="账户尚未激活，同意使用条款后可使用全部功能。"
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault()
          activate.mutate()
        }}
      >
        <Terms
          title="使用条款"
          items={[
            "定时调用 API 不代表订阅符合续订条件，不能保证续订成功",
            "部分调用会在运行账号的 OneDrive 中写入随机文本文件",
            "续订操作有一定技术门槛，需要具备自学能力",
            "注意保护账号隐私，尽量不使用管理员账号",
            "各运营者的服务质量存在差异，尽量使用优质的运营站点",
            "由个人错误操作触发微软欺诈检测而导致的封号，本服务概不负责",
          ]}
        />
        {isAdmin && (
          <Terms
            title="运营者职责"
            items={[
              "设置安全强度足够高的管理员密码，有义务和责任保护用户数据不被泄露",
              "站点的服务周期及各项维护工作通过系统公告及时告知用户",
              "时刻关注系统的运行负载，必要时关闭注册通道，保证站点稳定运行",
            ]}
          />
        )}
        <Field orientation="horizontal">
          <Checkbox
            id="accept"
            checked={accepted}
            onCheckedChange={(value) => setAccepted(value === true)}
          />
          <FieldLabel htmlFor="accept">已阅读并同意上述使用条款</FieldLabel>
        </Field>
        <FormError message={activate.error?.message ?? null} />
        <SubmitButton
          pending={activate.isPending}
          disabled={!accepted || activate.isPending}
        >
          激活账户
        </SubmitButton>
      </form>
    </AccessPage>
  )
}

export const BlockedPage = () => (
  <AccessPage
    title="账户已封禁"
    description="账户已被永久封禁，解封需联系管理员。"
  />
)
