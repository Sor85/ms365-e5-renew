import { useEffect, useState } from "react"
import { Link, useLocation, useNavigate, useParams } from "react-router"
import { toast } from "sonner"

import { DeleteAccountButton, modeName } from "@/components/account"
import {
  FormError,
  Loaded,
  PageHeader,
  SubmitButton,
  TextField,
} from "@/components/common"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { pollDevice } from "@/lib/device"
import { useSend, type AccountForm, type Permissions } from "@/lib/api"
import {
  fieldErrors,
  formError,
  useAction,
  useApi,
  useSession,
} from "@/lib/queries"

/** 返回打开表单之前的页面。 */
function useBack() {
  const { state } = useLocation()
  return (state as { from?: string } | null)?.from ?? "/"
}

export function NewAccountPage() {
  return (
    <>
      <PageHeader title="添加运行账号" back="/" />
      <AccountEditor back="/" />
    </>
  )
}

export function AccountPage() {
  const { id } = useParams()
  const back = useBack()
  const navigate = useNavigate()
  const session = useSession()
  const query = useApi<AccountForm>(`accounts/${id}`)
  const account = query.data
  const owned = account?.ownerId === session.data?.user?.id
  return (
    <>
      <PageHeader
        title="编辑运行账号"
        description={account?.userName}
        back={back}
      >
        {account && !owned && (
          <Button variant="outline" asChild>
            <Link to={`/admin/users/${account.ownerId}`}>查看所属用户</Link>
          </Button>
        )}
        {account && (
          <DeleteAccountButton
            id={account.id}
            userName={account.userName}
            onDone={() => navigate(back, { replace: true })}
          />
        )}
      </PageHeader>
      <Loaded query={query}>
        {(data) => <AccountEditor key={data.id} account={data} back={back} />}
      </Loaded>
    </>
  )
}

function AccountEditor({
  account,
  back,
}: {
  account?: AccountForm
  back: string
}) {
  const send = useSend()
  const navigate = useNavigate()
  const permissions = useApi<Permissions>("accounts/permissions")
  const [userName, setUserName] = useState(account?.userName ?? "")
  const [clientId, setClientId] = useState(account?.clientId ?? "")
  const [secret, setSecret] = useState("")
  const [isLogin, setIsLogin] = useState(account?.isLogin ?? false)
  const [device, setDevice] = useState<{
    code: string
    ticket: string
    status: string
  } | null>(null)
  const authorize = useAction(
    () =>
      send<{ code: string; ticket: string }>("POST", "accounts/device", {
        userName,
        clientId,
      }),
    (data) => setDevice({ ...data, status: "pending" })
  )
  useEffect(() => {
    if (device?.status !== "pending") return
    return pollDevice(device.ticket, (status) =>
      setDevice({ ...device, status })
    )
  }, [device])
  const save = useAction(
    () => {
      const body = {
        userName,
        clientId,
        secret: isLogin ? "" : secret,
        isLogin,
        ticket: isLogin ? device?.ticket : undefined,
      }
      return account
        ? send("PUT", `accounts/${account.id}`, body)
        : send("POST", "accounts", body)
    },
    () => {
      toast.success(account ? "修改已保存" : "运行账号已添加")
      navigate(back)
    }
  )
  const errors = fieldErrors(save.error)
  // 两种方式使用的凭据不同，切换后已保存的凭据不再适用
  const keepSecret =
    !!account &&
    !account.needsCredential &&
    account.isLogin === isLogin &&
    account.clientId === clientId &&
    account.userName === userName
  const scopes = permissions.data?.[isLogin ? "login" : "noLogin"]
  return (
    <>
      <Card>
        <CardContent>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              save.mutate()
            }}
          >
            <FieldGroup>
              <Field>
                <FieldLabel id="mode">调用方式</FieldLabel>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  aria-labelledby="mode"
                  className="w-fit!"
                  value={isLogin ? "login" : "noLogin"}
                  onValueChange={(value) => {
                    if (value) {
                      setDevice(null)
                      setSecret("")
                      setIsLogin(value === "login")
                    }
                  }}
                >
                  <ToggleGroupItem value="noLogin">
                    {modeName(false)}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="login">
                    {modeName(true)}
                  </ToggleGroupItem>
                </ToggleGroup>
                <FieldDescription>
                  {isLogin
                    ? "以用户身份调用，在微软页面完成设备授权，支持双重验证。"
                    : "以应用身份调用，需要客户端机密，不需要关闭双重验证。"}
                </FieldDescription>
              </Field>
              <TextField
                label="MS365 E5 账号"
                placeholder="X@Y.onmicrosoft.com"
                maxLength={64}
                required
                autoComplete="off"
                value={userName}
                onChange={(event) => {
                  setDevice(null)
                  setUserName(event.target.value)
                }}
                error={errors.userName}
              />
              <TextField
                label="应用程序（客户端）ID"
                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                required
                autoComplete="off"
                value={clientId}
                onChange={(event) => {
                  setDevice(null)
                  setClientId(event.target.value)
                }}
                error={errors.clientId}
              />
              {isLogin ? (
                <Field>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!userName || !clientId || authorize.isPending}
                    onClick={() => {
                      setDevice(null)
                      authorize.mutate()
                    }}
                  >
                    {keepSecret ? "重新授权运行账号" : "授权运行账号"}
                  </Button>
                  {device?.status === "pending" && (
                    <FieldDescription>
                      仅限本人发起的授权。
                      <a
                        href="https://microsoft.com/devicelogin"
                        target="_blank"
                        rel="noreferrer"
                        className="underline"
                      >
                        微软设备授权页
                      </a>{" "}
                      的设备代码：<strong>{device.code}</strong>
                      。授权完成后此处自动更新。
                    </FieldDescription>
                  )}
                  {device?.status === "ready" && (
                    <FieldDescription>授权成功，保存后生效。</FieldDescription>
                  )}
                  {keepSecret && !device && (
                    <FieldDescription>
                      未重新授权时沿用已保存的授权。
                    </FieldDescription>
                  )}
                  <FormError
                    message={
                      device?.status === "failed"
                        ? "授权已失效或登录账号不匹配。"
                        : (authorize.error?.message ?? null)
                    }
                  />
                </Field>
              ) : (
                <TextField
                  label="客户端机密"
                  type="password"
                  autoComplete="new-password"
                  required={!keepSecret}
                  value={secret}
                  onChange={(event) => setSecret(event.target.value)}
                  description={
                    keepSecret
                      ? "已保存，留空则不修改。"
                      : "使用“值”列的内容，不是“机密 ID”。"
                  }
                  error={errors.secret}
                />
              )}
              <FormError message={formError(save.error)} />
              <div className="flex gap-2">
                <SubmitButton
                  pending={save.isPending}
                  disabled={
                    isLogin &&
                    (authorize.isPending ||
                      (device ? device.status !== "ready" : !keepSecret))
                  }
                >
                  {account ? "保存修改" : "添加运行账号"}
                </SubmitButton>
                <Button variant="outline" asChild>
                  <Link to={back}>取消</Link>
                </Button>
              </div>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{modeName(isLogin)}需要的权限</h2>
          </CardTitle>
          <CardDescription>
            在 Azure 应用注册的“API 权限”中，以“
            {isLogin ? "委托的权限" : "应用程序权限"}
            ”类型添加以下 Microsoft Graph 权限，并授予管理员同意。详细步骤见
            <Link to="/help" className="underline underline-offset-4">
              使用帮助
            </Link>
            。部分调用会在 OneDrive 的“程序自动创建的文件夹”中写入随机文本文件。
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-1.5">
          {scopes?.map((scope) => (
            <Badge key={scope} variant="secondary">
              {scope}
            </Badge>
          ))}
        </CardContent>
      </Card>
    </>
  )
}
