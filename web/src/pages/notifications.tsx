import { useState } from "react"
import {
  IconCheck,
  IconPencil,
  IconPlus,
  IconSend,
  IconTrash,
  IconX,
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
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Spinner } from "@/components/ui/spinner"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  useSend,
  type Channel,
  type ChannelTarget,
  type Platform,
} from "@/lib/api"
import { formatTime } from "@/lib/format"
import { platformIcon, platformLogo } from "@/lib/platforms"
import { fieldErrors, formError, useAction, useApi } from "@/lib/queries"
import { cn } from "@/lib/utils"

function PlatformIcon({
  type,
  className,
}: {
  type: string
  className?: string
}) {
  const logo = platformLogo(type)
  if (logo)
    return (
      <img
        src={logo.src}
        alt=""
        className={cn(
          "size-11 shrink-0 object-contain",
          logo.className,
          className
        )}
      />
    )
  const [Icon, color] = platformIcon(type)
  return (
    <Icon
      aria-hidden
      color={color}
      stroke={1.5}
      className={cn("size-11 shrink-0 scale-115", className)}
    />
  )
}

export function NotificationsPage() {
  const platforms = useApi<Platform[]>("notifications/platforms")
  const query = useApi<Channel[]>("notifications")
  const [open, setOpen] = useState(false)
  // 正在编辑的渠道，未定义表示添加
  const [editing, setEditing] = useState<Channel>()
  const edit = (channel?: Channel) => {
    setEditing(channel)
    setOpen(true)
  }
  const ready = !!platforms.data && !!query.data
  return (
    <>
      <PageHeader
        title="通知渠道"
        description={
          <>
            运行账号暂停、E5 订阅即将到期或续订时发送通知。配置步骤见
            <Link to="/help" className="underline underline-offset-4">
              使用帮助
            </Link>
            。
          </>
        }
      >
        <Button size="lg" disabled={!ready} onClick={() => edit()}>
          <IconPlus data-icon="inline-start" />
          添加渠道
        </Button>
      </PageHeader>
      <Loaded query={platforms}>
        {(available) => (
          <Loaded query={query}>
            {(channels) => (
              <>
                {channels.length === 0 ? (
                  <Empty className="gap-6 py-12">
                    <div
                      aria-hidden
                      className="flex max-w-md flex-wrap justify-center gap-2.5"
                    >
                      {available.map((x) => (
                        <PlatformIcon key={x.type} type={x.type} />
                      ))}
                    </div>
                    <EmptyHeader>
                      <EmptyTitle className="text-base">
                        没有通知渠道
                      </EmptyTitle>
                      <EmptyDescription>
                        支持 {available.map((x) => x.name).join("、")}。
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {channels.map((channel) => (
                      <ChannelCard
                        key={channel.id}
                        channel={channel}
                        platform={available.find(
                          (x) => x.type === channel.type
                        )}
                        onEdit={() => edit(channel)}
                      />
                    ))}
                  </div>
                )}
                <Sheet open={open} onOpenChange={setOpen}>
                  <SheetContent
                    aria-describedby={undefined}
                    className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
                  >
                    <SheetHeader className="border-b p-5">
                      <SheetTitle className="text-lg leading-6">
                        {editing ? "编辑通知渠道" : "添加通知渠道"}
                      </SheetTitle>
                    </SheetHeader>
                    <ScrollArea className="min-h-0 flex-1">
                      <div className="p-5">
                        <ChannelEditor
                          key={editing?.id ?? "new"}
                          platforms={available}
                          channel={editing}
                          onClose={() => setOpen(false)}
                        />
                      </div>
                    </ScrollArea>
                  </SheetContent>
                </Sheet>
              </>
            )}
          </Loaded>
        )}
      </Loaded>
    </>
  )
}

function ChannelCard({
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
    <Card>
      <CardContent className="flex flex-1 flex-col gap-4">
        <div className="flex items-start gap-3.5">
          <PlatformIcon type={channel.type} className="size-11" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-base font-semibold wrap-anywhere">
              {platform?.name ?? channel.type}
              {note && ` · ${note}`}
            </span>
            {(target || scopeName) && (
              <span className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
                {scopeName && <Badge variant="outline">{scopeName}</Badge>}
                {target && (
                  <span className="wrap-anywhere">发送至 {target}</span>
                )}
              </span>
            )}
          </div>
          {channel.lastSentAt && (
            <Badge variant={channel.lastError ? "destructive" : "success"}>
              {channel.lastError ? (
                <IconX data-icon="inline-start" />
              ) : (
                <IconCheck data-icon="inline-start" />
              )}
              {channel.lastError ? "发送失败" : "发送成功"}
            </Badge>
          )}
        </div>
        {channel.lastError && (
          <p className="rounded-lg bg-destructive/8 p-3 text-xs wrap-anywhere text-destructive">
            {channel.lastError}
          </p>
        )}
        <span className="text-xs text-muted-foreground tabular-nums">
          {channel.lastSentAt
            ? `最近一次发送：${formatTime(channel.lastSentAt)}`
            : "尚未发送过通知"}
        </span>
        <div className="mt-auto -ml-2.5 flex flex-wrap gap-1">
          <Button
            variant="ghost"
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
          <Button variant="ghost" onClick={onEdit}>
            <IconPencil data-icon="inline-start" />
            编辑
          </Button>
          <ConfirmButton
            variant="ghost"
            className="text-destructive hover:text-destructive"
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
      </CardContent>
    </Card>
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
              className="grid w-full grid-cols-3 items-stretch sm:grid-cols-4"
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
                <ToggleGroupItem
                  key={x.type}
                  value={x.type}
                  className="h-auto flex-col gap-2 rounded-xl px-1.5 py-3 text-xs font-normal whitespace-normal data-[state=on]:border-primary data-[state=on]:bg-primary/6 data-[state=on]:ring-1 data-[state=on]:ring-primary"
                >
                  <PlatformIcon type={x.type} className="size-9" />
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
