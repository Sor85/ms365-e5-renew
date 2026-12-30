import { useState } from "react"
import {
  IconBell,
  IconBrandDiscord,
  IconBrandQq,
  IconBrandSlack,
  IconBrandTeams,
  IconBrandTelegram,
  IconBrandWechat,
  IconMail,
  IconPencil,
  IconPlus,
  IconRobot,
  IconSend,
  IconTrash,
  IconWebhook,
  type Icon,
} from "@tabler/icons-react"
import { useQueryClient } from "@tanstack/react-query"
import { Link } from "react-router"
import { toast } from "sonner"

import {
  ConfirmButton,
  FormError,
  Loaded,
  PageHeader,
  SubmitButton,
  TextField,
} from "@/components/common"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  useSend,
  type Channel,
  type ChannelTarget,
  type Platform,
} from "@/lib/api"
import { formatTime } from "@/lib/format"
import { fieldErrors, formError, useAction, useApi } from "@/lib/queries"

// 图标库没有收录的平台使用通用图标
const ICONS: Record<string, Icon> = {
  email: IconMail,
  telegram: IconBrandTelegram,
  qq: IconBrandQq,
  onebot: IconRobot,
  wecom: IconBrandWechat,
  wecomapp: IconBrandWechat,
  discord: IconBrandDiscord,
  slack: IconBrandSlack,
  teams: IconBrandTeams,
  webhook: IconWebhook,
}

function PlatformIcon({ type }: { type: string }) {
  const Icon = ICONS[type] ?? IconBell
  return <Icon data-icon="inline-start" className="size-4 shrink-0" />
}

export function NotificationsPage() {
  const platforms = useApi<Platform[]>("notifications/platforms")
  const query = useApi<Channel[]>("notifications")
  // 正在编辑的渠道 ID，new 表示添加
  const [editing, setEditing] = useState<string | null>(null)
  const close = () => setEditing(null)
  return (
    <>
      <PageHeader
        title="通知渠道"
        description={
          <>
            运行账号暂停、E5 订阅即将到期或续订时，系统向以下渠道发送通知。配置步骤见
            <Link to="/help" className="underline underline-offset-4">
              使用帮助
            </Link>
            。
          </>
        }
      >
        <Button disabled={editing === "new"} onClick={() => setEditing("new")}>
          <IconPlus data-icon="inline-start" />
          添加渠道
        </Button>
      </PageHeader>
      <Loaded query={platforms}>
        {(available) => (
          <Loaded query={query}>
            {(channels) => (
              <>
                {editing === "new" && (
                  <Card>
                    <CardContent>
                      <ChannelEditor platforms={available} onClose={close} />
                    </CardContent>
                  </Card>
                )}
                {channels.map((channel) => (
                  <Card key={channel.id}>
                    <CardContent>
                      {editing === channel.id ? (
                        <ChannelEditor
                          platforms={available}
                          channel={channel}
                          onClose={close}
                        />
                      ) : (
                        <ChannelRow
                          channel={channel}
                          platform={available.find(
                            (x) => x.type === channel.type
                          )}
                          onEdit={() => setEditing(channel.id)}
                        />
                      )}
                    </CardContent>
                  </Card>
                ))}
                {channels.length === 0 && editing !== "new" && (
                  <Empty>
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <IconBell />
                      </EmptyMedia>
                      <EmptyTitle>没有通知渠道</EmptyTitle>
                      <EmptyDescription>
                        支持 {available.map((x) => x.name).join("、")}。
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                )}
              </>
            )}
          </Loaded>
        )}
      </Loaded>
    </>
  )
}

function ChannelRow({
  channel,
  platform,
  onEdit,
}: {
  channel: Channel
  platform?: Platform
  onEdit: () => void
}) {
  const send = useSend()
  const client = useQueryClient()
  const { note, target, scope } = channel.settings
  const scopeName = platform?.fields
    .find((x) => x.key === "scope")
    ?.options?.find((x) => x.value === scope)?.label
  const test = useAction(
    () => send("POST", `notifications/${channel.id}/test`),
    () => toast.success("测试通知已发送")
  )
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="flex flex-wrap items-center gap-1.5 font-medium">
          <PlatformIcon type={channel.type} />
          <span className="wrap-anywhere">
            {platform?.name ?? channel.type}
            {note && ` · ${note}`}
          </span>
          {scopeName && <Badge variant="outline">{scopeName}</Badge>}
          {channel.lastSentAt && (
            <Badge variant={channel.lastError ? "destructive" : "success"}>
              {channel.lastError ? "发送失败" : "发送成功"}
            </Badge>
          )}
        </span>
        {target && (
          <span className="text-sm wrap-anywhere text-muted-foreground">
            发送至 {target}
          </span>
        )}
        <span className="text-sm text-muted-foreground tabular-nums">
          {channel.lastSentAt
            ? `最近一次发送：${formatTime(channel.lastSentAt)}`
            : "尚未发送过通知"}
        </span>
        {channel.lastError && (
          <p className="text-sm wrap-anywhere text-destructive">
            {channel.lastError}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={test.isPending}
          onClick={() =>
            test.mutate(undefined, {
              onError: (error) => {
                toast.error(error.message)
                // 失败原因已写入渠道
                client.invalidateQueries({ queryKey: ["notifications"] })
              },
            })
          }
        >
          {test.isPending ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <IconSend data-icon="inline-start" />
          )}
          发送测试
        </Button>
        <Button variant="outline" size="sm" onClick={onEdit}>
          <IconPencil data-icon="inline-start" />
          编辑
        </Button>
        <ConfirmButton
          variant="destructive"
          size="sm"
          title="删除通知渠道"
          description="保存的凭据会一并删除，此渠道不再收到通知。"
          confirm="删除"
          action={() => send("DELETE", `notifications/${channel.id}`)}
          onDone={() => toast.success("通知渠道已删除")}
        >
          <IconTrash data-icon="inline-start" />
          删除
        </ConfirmButton>
      </div>
    </div>
  )
}

function ChannelEditor({
  platforms,
  channel,
  onClose,
}: {
  platforms: Platform[]
  channel?: Channel
  onClose: () => void
}) {
  const send = useSend()
  const [type, setType] = useState(channel?.type ?? platforms[0].type)
  const [clearSecrets, setClearSecrets] = useState<string[]>([])
  const [settings, setSettings] = useState(channel?.settings ?? {})
  const platform = platforms.find((x) => x.type === type)
  const set = (values: Record<string, string>) =>
    setSettings((old) => ({ ...old, ...values }))
  // 单选项未操作时使用第一项
  const body = {
    ...(clearSecrets.length ? { clearSecrets } : {}),
    type,
    settings: {
      ...Object.fromEntries(
        (platform?.fields ?? [])
          .filter((x) => x.options)
          .map((x) => [x.key, x.options![0].value])
      ),
      ...settings,
    } as Record<string, string>,
  }

  const save = useAction(
    () =>
      channel
        ? send("PUT", `notifications/${channel.id}`, body)
        : send("POST", "notifications", body),
    () => {
      toast.success(channel ? "修改已保存" : "通知渠道已添加")
      onClose()
    }
  )
  const detect = useAction(
    () =>
      send<ChannelTarget>("POST", "notifications/detect", {
        ...body,
        id: channel?.id,
      }),
    (found) => {
      set(found.settings)
      toast.success(found.name ? `已获取：${found.name}` : "已获取会话 ID")
    }
  )
  const busy = save.isPending || detect.isPending
  const error = save.error ?? detect.error
  const errors = fieldErrors(error)

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        detect.reset()
        save.mutate()
      }}
    >
      <FieldGroup>
        {!channel && (
          <Field data-invalid={!!errors.type}>
            <FieldLabel id="platform">通知平台</FieldLabel>
            <ToggleGroup
              type="single"
              variant="outline"
              aria-labelledby="platform"
              className="w-full flex-wrap"
              disabled={busy}
              value={type}
              onValueChange={(value) => {
                if (!value) return
                // 各平台的凭据和会话 ID 互不通用
                setType(value)
                setSettings({})
                save.reset()
                detect.reset()
              }}
            >
              {platforms.map((x) => (
                <ToggleGroupItem key={x.type} value={x.type}>
                  <PlatformIcon type={x.type} />
                  {x.name}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <FieldError>{errors.type}</FieldError>
          </Field>
        )}
        {platform?.fields.map((field) => {
          const value = body.settings[field.key] ?? ""
          if (field.options) {
            const id = `field-${field.key}`
            return (
              <Field key={field.key} data-invalid={!!errors[field.key]}>
                <FieldLabel id={id}>{field.label}</FieldLabel>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  aria-labelledby={id}
                  className="w-fit!"
                  disabled={busy}
                  value={value}
                  onValueChange={(next) => next && set({ [field.key]: next })}
                >
                  {field.options.map((x) => (
                    <ToggleGroupItem key={x.value} value={x.value}>
                      {x.label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <FieldError>{errors[field.key]}</FieldError>
              </Field>
            )
          }
          const clearing = clearSecrets.includes(field.key)
          const saved = !!channel?.savedSecrets.includes(field.key)
          return (
            <TextField
              key={`${type}-${field.key}`}
              label={field.label}
              type={field.secret ? "password" : "text"}
              autoComplete={field.secret ? "new-password" : "off"}
              disabled={clearing}
              required={field.required && !saved}
              placeholder={field.placeholder ?? undefined}
              value={value}
              onChange={(event) => set({ [field.key]: event.target.value })}
              description={
                saved ? (
                  <>
                    {clearing
                      ? "保存后将清除此密钥。"
                      : "已保存，留空沿用。服务地址或身份变更后需重新填写或清除。"}
                    {field.description}
                    {!field.required && (
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          set({ [field.key]: "" })
                          setClearSecrets((old) =>
                            clearing
                              ? old.filter((k) => k !== field.key)
                              : [...old, field.key]
                          )
                        }}
                      >
                        {clearing ? "取消清除" : `清除${field.label}`}
                      </Button>
                    )}
                  </>
                ) : (
                  (field.description ?? undefined)
                )
              }
              error={errors[field.key]}
            />
          )
        })}
        {platform?.detectHint && (
          <Field>
            <Button
              type="button"
              variant="outline"
              className="w-fit! self-start"
              disabled={busy}
              onClick={() => {
                save.reset()
                detect.mutate()
              }}
            >
              {detect.isPending && <Spinner data-icon="inline-start" />}
              {detect.isPending ? "正在等待消息" : "获取会话 ID"}
            </Button>
            <FieldDescription>
              填写凭据后点击，并在 60 秒内向机器人发送任意消息，会话 ID
              会自动填入。
              {platform.detectHint}
            </FieldDescription>
          </Field>
        )}
        <FormError message={formError(error)} />
        <div className="flex gap-2">
          <SubmitButton pending={save.isPending} disabled={busy}>
            {channel ? "保存修改" : "添加渠道"}
          </SubmitButton>
          <Button type="button" variant="outline" onClick={onClose}>
            取消
          </Button>
        </div>
      </FieldGroup>
    </form>
  )
}
