import {
  IconChevronDown,
  IconCircleCheck,
  IconClock,
  IconPencil,
  IconPlayerPause,
  IconTrash,
} from "@tabler/icons-react"
import { Link, useLocation } from "react-router"
import { toast } from "sonner"

import { ConfirmButton, Details } from "@/components/common"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  useSend,
  type Account,
  type AccountStatus,
  type CallStats,
  type Storage,
  type Subscription,
} from "@/lib/api"
import { formatBytes, formatTime } from "@/lib/format"

const STATUS = {
  running: { label: "正在运行", variant: "success", Icon: IconCircleCheck },
  pending: { label: "等待同步", variant: "warning", Icon: IconClock },
  paused: { label: "已暂停", variant: "destructive", Icon: IconPlayerPause },
} as const

export function StatusBadge({ status }: { status: AccountStatus }) {
  const { label, variant, Icon } = STATUS[status]
  return (
    <Badge variant={variant}>
      <Icon data-icon="inline-start" />
      {label}
    </Badge>
  )
}

export const modeName = (isLogin: boolean) =>
  isLogin ? "登录调用" : "非登录调用"

export const ModeBadge = ({ isLogin }: { isLogin: boolean }) => (
  <Badge variant="outline">{modeName(isLogin)}</Badge>
)

const statsText = (x: CallStats) =>
  `共 ${x.request} 次，成功 ${x.success}，失败 ${x.fail}`

export function AccountCard({ account }: { account: Account }) {
  const { pathname } = useLocation()
  return (
    <Card className="py-0">
      <Collapsible>
        <CollapsibleTrigger className="group/trigger flex w-full items-center gap-3 p-4 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset">
          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className="font-medium wrap-anywhere">
              {account.userName}
            </span>
            <span className="flex flex-wrap items-center gap-1.5">
              <StatusBadge status={account.status} />
              <ModeBadge isLogin={account.isLogin} />
              {account.subscription?.checkedAt && (
                <SubscriptionBadge subscription={account.subscription} />
              )}
            </span>
          </span>
          <span className="hidden text-xs text-muted-foreground tabular-nums sm:block">
            今日{statsText(account.today)}
          </span>
          <IconChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-open/trigger:rotate-180 motion-reduce:transition-none" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent className="flex flex-col gap-4 border-t py-4">
            {account.status === "paused" && (
              <p className="text-destructive">
                暂停原因：{account.pausedReason || "未记录"}
              </p>
            )}
            {account.status === "pending" && (
              <p className="text-warning">等待后台同步配置信息</p>
            )}
            <Details
              items={[
                ["应用程序（客户端）ID", account.clientId],
                ["创建时间", formatTime(account.createdAt)],
                ["上次调用时间", formatTime(account.lastRunAt)],
                ["下次调用时间", formatTime(account.nextRunAt)],
                ["上次调用统计", statsText(account.last)],
                ["今日调用统计", statsText(account.today)],
              ]}
            />
            {account.subscription && (
              <SubscriptionDetails
                subscription={account.subscription}
                storage={account.storage}
              />
            )}
            <div className="flex gap-2">
              <Button variant="outline" size="sm" asChild>
                <Link to={`/accounts/${account.id}`} state={{ from: pathname }}>
                  <IconPencil data-icon="inline-start" />
                  编辑
                </Link>
              </Button>
              <DeleteAccountButton
                id={account.id}
                userName={account.userName}
                size="sm"
              />
            </div>
            {account.logs.length > 0 && <Logs logs={account.logs} />}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  )
}

const SUBSCRIPTION_STATUS: Record<string, string> = {
  Enabled: "正常",
  Warning: "已到期，处于宽限期",
  Suspended: "已停用",
  LockedOut: "已锁定",
  Deleted: "已删除",
}

function SubscriptionBadge({ subscription }: { subscription: Subscription }) {
  const { status, daysLeft } = subscription
  if (status !== "Enabled")
    return (
      <Badge variant="destructive">
        E5 订阅{SUBSCRIPTION_STATUS[status] ?? status}
      </Badge>
    )
  if (daysLeft === null) return <Badge variant="outline">E5 订阅正常</Badge>
  if (daysLeft === 0)
    return <Badge variant="warning">E5 订阅已过到期时间，等待更新</Badge>
  return (
    <Badge
      variant={
        daysLeft <= 7 ? "destructive" : daysLeft <= 30 ? "warning" : "outline"
      }
    >
      E5 订阅剩余 {daysLeft} 天
    </Badge>
  )
}

function SubscriptionDetails({
  subscription,
  storage,
}: {
  subscription: Subscription
  storage: Storage | null
}) {
  const { status, checkedAt, assigned, licenses } = subscription
  const items: React.ComponentProps<typeof Details>["items"] = []
  if (checkedAt)
    items.push(
      ["E5 订阅", subscription.sku],
      ["订阅状态", SUBSCRIPTION_STATUS[status] ?? status],
      [
        status === "Enabled" ? "到期时间" : "进入下一状态的时间",
        formatTime(subscription.expiresAt),
      ],
      ["开通时间", formatTime(subscription.createdAt)],
      [
        "许可证用量",
        assigned === null
          ? `共 ${licenses} 个`
          : `已分配 ${assigned} 个，共 ${licenses} 个`,
      ]
    )
  if (storage && storage.total !== null && storage.remaining !== null)
    items.push([
      "OneDrive 容量",
      `剩余 ${formatBytes(storage.remaining)}，共 ${formatBytes(storage.total)}`,
    ])
  if (checkedAt) items.push(["订阅信息更新时间", formatTime(checkedAt)])
  const failures = [
    ["E5 订阅", subscription.error, checkedAt !== null],
    ["许可证用量", subscription.licenseError, assigned !== null],
    ["OneDrive 容量", storage?.error, storage?.total !== null],
  ] as const
  return (
    <section aria-label="E5 订阅" className="flex flex-col gap-3 border-t pt-4">
      {items.length > 0 && <Details items={items} />}
      {failures.map(
        ([name, error, saved]) =>
          error && (
            <p key={name} className="text-xs wrap-anywhere text-warning">
              {`最近一次查询 ${name}失败${saved ? "，当前显示上次的结果" : ""}：${error}`}
            </p>
          )
      )}
    </section>
  )
}

function Logs({ logs }: Pick<Account, "logs">) {
  return (
    <Table aria-label="上次调用记录">
      <TableHeader>
        <TableRow>
          <TableHead>API 名称</TableHead>
          <TableHead>结果</TableHead>
          <TableHead>响应</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {logs.map((log, index) => (
          <TableRow key={index}>
            <TableCell>{log.api}</TableCell>
            <TableCell>
              <Badge variant={log.success ? "success" : "destructive"}>
                {log.success ? "成功" : "失败"}
              </Badge>
            </TableCell>
            <TableCell className="min-w-56 wrap-anywhere whitespace-normal">
              {log.result}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export function DeleteAccountButton({
  id,
  userName,
  onDone,
  ...props
}: Pick<Account, "id" | "userName"> & {
  onDone?: () => void
  size?: "sm"
}) {
  const send = useSend()
  return (
    <ConfirmButton
      variant="destructive"
      title="删除运行账号"
      description={`${userName} 将停止调用，保存的凭据和调用记录会一并删除，无法恢复。`}
      confirm="删除"
      action={() => send("DELETE", `accounts/${id}`)}
      onDone={() => {
        toast.success("运行账号已删除")
        onDone?.()
      }}
      {...props}
    >
      <IconTrash data-icon="inline-start" />
      删除
    </ConfirmButton>
  )
}
