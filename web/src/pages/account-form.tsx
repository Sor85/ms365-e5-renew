import { useEffect, useState } from "react"
import {
  IconAppWindow,
  IconArrowNarrowRight,
  IconBrandWindows,
  IconCloud,
  IconExternalLink,
  IconFolderPlus,
  IconKey,
  IconShieldCheck,
  IconUserCheck,
  type Icon,
} from "@tabler/icons-react"
import { Link, useLocation, useNavigate, useParams } from "react-router"
import { toast } from "sonner"

import { DeleteAccountButton, modeName } from "@/components/account"
import {
  CopyText,
  FormError,
  Loaded,
  PageHeader,
  Panel,
  SubmitButton,
  TextField,
} from "@/components/common"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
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
import { permissionIcon } from "@/lib/services"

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
    <form
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
      className="flex flex-col gap-10"
    >
      <Panel title="调用方式">
        <ToggleGroup
          type="single"
          variant="outline"
          aria-label="调用方式"
          className="grid w-full items-stretch gap-3 md:grid-cols-2"
          value={isLogin ? "login" : "noLogin"}
          onValueChange={(value) => {
            if (value) {
              setDevice(null)
              setSecret("")
              setIsLogin(value === "login")
            }
          }}
        >
          {MODES.map((x) => (
            <ToggleGroupItem
              key={x.value}
              value={x.value}
              aria-label={modeName(x.value === "login")}
              className="group/mode h-auto flex-col items-stretch gap-3 rounded-xl p-4 text-left whitespace-normal data-[state=on]:border-primary data-[state=on]:bg-primary/6 data-[state=on]:ring-1 data-[state=on]:ring-primary"
            >
              <span
                aria-hidden
                className="flex items-center gap-2 text-muted-foreground group-data-[state=on]/mode:text-primary"
              >
                {x.icons.map((Icon, index) => (
                  <span key={index} className="contents">
                    {index > 0 && (
                      <IconArrowNarrowRight className="size-4 opacity-50" />
                    )}
                    <Icon className="size-6" stroke={1.5} />
                  </span>
                ))}
              </span>
              <span className="flex flex-col gap-1">
                <span className="font-medium">
                  {modeName(x.value === "login")}
                </span>
                <span className="font-normal text-muted-foreground">
                  {x.description}
                </span>
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Panel>
      <div className="grid items-start gap-x-14 gap-y-10 lg:grid-cols-2">
        <Panel title="账号与凭据">
          <FieldGroup>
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
                  size="lg"
                  disabled={!userName || !clientId || authorize.isPending}
                  onClick={() => {
                    setDevice(null)
                    authorize.mutate()
                  }}
                >
                  {authorize.isPending ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <IconBrandWindows data-icon="inline-start" />
                  )}
                  {keepSecret ? "重新授权运行账号" : "授权运行账号"}
                </Button>
                {device?.status === "pending" && (
                  <DeviceCode code={device.code} />
                )}
                {device?.status === "ready" && (
                  <Alert variant="success">
                    <IconShieldCheck />
                    <AlertTitle>授权成功，保存后生效。</AlertTitle>
                  </Alert>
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
                size="lg"
                pending={save.isPending}
                disabled={
                  isLogin &&
                  (authorize.isPending ||
                    (device ? device.status !== "ready" : !keepSecret))
                }
              >
                {account ? "保存修改" : "添加运行账号"}
              </SubmitButton>
              <Button variant="outline" size="lg" asChild>
                <Link to={back}>取消</Link>
              </Button>
            </div>
          </FieldGroup>
        </Panel>
        <Panel
          title={`${modeName(isLogin)}需要的权限`}
          description={
            <>
              在 Azure 应用注册的“API 权限”中，以“
              {isLogin ? "委托的权限" : "应用程序权限"}
              ”类型添加以下 Microsoft Graph 权限，并授予管理员同意。详细步骤见
              <Link to="/help" className="underline underline-offset-4">
                使用帮助
              </Link>
              。
            </>
          }
        >
          <ul className="flex flex-col gap-2.5">
            {scopes?.map((scope) => {
              const Icon = permissionIcon(scope)
              return (
                <li key={scope} className="flex min-w-0 items-center gap-2">
                  <Icon className="size-4.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 wrap-anywhere">{scope}</span>
                </li>
              )
            })}
          </ul>
          <Alert className="border-0 bg-muted px-3.5 py-3">
            <IconFolderPlus />
            <AlertDescription>
              部分调用会在 OneDrive 的“程序自动创建的文件夹”中写入随机文本文件。
            </AlertDescription>
          </Alert>
        </Panel>
      </div>
    </form>
  )
}

/** 图标依次为凭据、应用和 Microsoft Graph。 */
const MODES: { value: string; description: string; icons: Icon[] }[] = [
  {
    value: "noLogin",
    description: "以应用身份调用，需要客户端机密，不需要关闭双重验证。",
    icons: [IconKey, IconAppWindow, IconCloud],
  },
  {
    value: "login",
    description: "以用户身份调用，在微软页面完成设备授权，支持双重验证。",
    icons: [IconUserCheck, IconAppWindow, IconCloud],
  },
]

const DeviceCode = ({ code }: { code: string }) => (
  <div className="flex flex-col items-center gap-4 rounded-xl bg-muted p-5 text-center">
    <span className="text-xs text-muted-foreground">设备代码</span>
    <CopyText
      text={code}
      label="设备代码"
      className="text-3xl leading-9 font-semibold tracking-widest"
    />
    <Button asChild>
      <a
        href="https://microsoft.com/devicelogin"
        target="_blank"
        rel="noreferrer"
      >
        <IconExternalLink data-icon="inline-start" />
        微软设备授权页
      </a>
    </Button>
    <span className="flex items-center gap-2 text-xs text-muted-foreground">
      <Spinner />
      仅限本人发起的授权。授权完成后此处自动更新。
    </span>
  </div>
)
