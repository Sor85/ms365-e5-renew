import { useState } from "react"
import {
  IconAlertTriangle,
  IconAppWindow,
  IconCheck,
  IconCircleCheck,
  IconClock,
  IconFingerprint,
  IconPencil,
  IconPlayerPause,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import { Link, useLocation } from "react-router"
import { toast } from "sonner"

import {
  ConfirmButton,
  CopyText,
  ViewSwitch,
  type View,
} from "@/components/common"
import {
  BACKGROUND,
  callSegments,
  Hint,
  Meter,
  percent,
  SegmentBar,
  type Segment,
  type Tone,
} from "@/components/graphics"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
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
  type Renewals,
  type Storage,
  type Subscription,
} from "@/lib/api"
import { useNow } from "@/lib/clock"
import {
  formatBytes,
  formatCountdown,
  formatDay,
  formatRange,
  formatTime,
} from "@/lib/format"
import { groupByService, serviceIcon } from "@/lib/services"
import { cn } from "@/lib/utils"

const STATUS = {
  running: { label: "正在运行", color: "text-success", Icon: IconCircleCheck },
  pending: { label: "等待同步", color: "text-warning", Icon: IconClock },
  paused: {
    label: "已暂停",
    color: "text-destructive",
    Icon: IconPlayerPause,
  },
} as const

function Status({ status }: { status: AccountStatus }) {
  const { label, color, Icon } = STATUS[status]
  return (
    <span className={cn("flex items-center gap-1 whitespace-nowrap", color)}>
      <Icon className="size-4" />
      {label}
    </span>
  )
}

export const modeName = (isLogin: boolean) =>
  isLogin ? "登录调用" : "非登录调用"

const SUBSCRIPTION_STATUS: Record<string, string> = {
  Enabled: "正常",
  Warning: "已到期，处于宽限期",
  Suspended: "已停用",
  LockedOut: "已锁定",
  Deleted: "已删除",
}

/** 与到期提醒的时间点一致。 */
const daysTone = (days: number): Tone =>
  days <= 7 ? "danger" : days <= 30 ? "attention" : "normal"

/** 上次与下次调用之间的进度，暂停或尚无计划时返回 null。 */
function useCadence({ status, lastRunAt, nextRunAt }: Account) {
  const now = useNow()
  if (status !== "running" || !nextRunAt) return null
  const next = Date.parse(nextRunAt)
  const left = Math.max(0, (next - now) / 1000)
  // 尚未运行过的账号在保存后 5 分钟首次调用
  const start = lastRunAt ? Date.parse(lastRunAt) : next - 300_000
  return {
    progress: percent(now - start, next - start),
    text: left > 0 ? formatCountdown(left) : "即将开始",
  }
}

/** 域名用次要颜色，突出用于区分账号的部分。 */
function AccountName({ name }: { name: string }) {
  const at = name.indexOf("@")
  if (at < 0) return name
  return (
    <>
      {name.slice(0, at)}
      <span className="font-normal text-muted-foreground">
        {name.slice(at)}
      </span>
    </>
  )
}

/** 数值越小越靠前：先是状态异常的订阅，再按剩余天数，未查询到的在最后。 */
function urgency({ subscription: x }: Account) {
  if (!x?.checkedAt) return Infinity
  if (x.status !== "Enabled") return -1
  return x.daysLeft ?? 1e6
}

const LANES = "md:grid-cols-[14rem_minmax(0,1fr)_6rem] md:gap-x-6"

const DAY = 86_400_000

/** 所有账号共用一条时间轴：今天左侧是上次续订至今，右侧延伸到订阅到期日。 */
export function AccountTimeline({ accounts }: { accounts: Account[] }) {
  const now = useNow()
  const rows = accounts
    .map((account) => ({ account, order: urgency(account) }))
    .sort((a, b) => a.order - b.order)
  const bars = accounts.flatMap(({ subscription: x }) =>
    x?.checkedAt && x.status === "Enabled" && x.daysLeft ? [x] : []
  )
  const longest = Math.max(60, ...bars.map((x) => x.daysLeft ?? 0))
  const step = longest > 150 ? 90 : 30
  const renewed = bars.flatMap(({ renewals: { last } }) =>
    last ? [(now - Date.parse(last.at)) / DAY] : []
  )
  // 最多向前显示 90 天，更早的续订从左边缘开始
  const back = renewed.length
    ? Math.min(90, Math.ceil(Math.max(1, ...renewed) / step) * step)
    : 0
  // 末尾留出剩余天数的位置
  const ahead = Math.ceil((longest + (longest + back) / 6) / step) * step
  const ticks = Array.from(
    { length: (back + ahead) / step + 1 },
    (_, i) => i * step - back
  )
  const position = (days: number) => ({
    left: `${percent(days + back, back + ahead)}%`,
  })
  return (
    <div className="flex flex-col">
      {back > 0 && (
        <div className={cn("mb-5 grid", LANES)}>
          <div className="text-xs text-muted-foreground md:col-start-2">
            <Legend forecast={bars.some((x) => x.renewals.next)} />
          </div>
        </div>
      )}
      <div className={cn("grid text-xs text-muted-foreground", LANES)}>
        <div aria-hidden className="relative h-7 tabular-nums md:col-start-2">
          {ticks.map((day) => (
            <span
              key={day}
              className={cn(
                "absolute whitespace-nowrap",
                day === 0 && "font-medium text-foreground",
                back > 0
                  ? [
                      "-translate-x-1/2",
                      // 两端只画刻度线，窄屏隔一个显示日期
                      (day === -back || day === ahead) && "hidden",
                      (day / step) % 2 !== 0 && "max-md:hidden",
                    ]
                  : day === ahead
                    ? "-translate-x-full"
                    : day > 0 && "-translate-x-1/2"
              )}
              style={position(day)}
            >
              {day === 0 ? "今天" : monthDay.format(now + day * DAY)}
            </span>
          ))}
        </div>
        <span className="hidden text-right md:block">今日调用</span>
      </div>
      {rows.map(({ account }, index) => (
        <Sheet key={account.id}>
          <SheetTrigger asChild>
            <button
              type="button"
              style={{ "--i": Math.min(index, 8) } as React.CSSProperties}
              className={cn(
                "group/row -mx-3 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 rounded-lg px-3 text-left transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                LANES
              )}
            >
              <span className="flex min-w-0 flex-col gap-0.5 pt-3 md:py-5">
                <span className="font-medium wrap-anywhere">
                  <AccountName name={account.userName} />
                </span>
                <span className="flex gap-2 text-xs text-muted-foreground">
                  <Status status={account.status} />
                  <span className="flex items-center">
                    {modeName(account.isLogin)}
                  </span>
                </span>
              </span>
              <span className="relative order-last col-span-2 flex h-16 items-center md:order-none md:col-span-1 md:h-auto">
                {ticks.map((day) => (
                  <span
                    key={day}
                    aria-hidden
                    className={cn(
                      "absolute inset-y-0 w-px",
                      day === 0 && back > 0 ? "bg-foreground/30" : "bg-border"
                    )}
                    style={position(day)}
                  />
                ))}
                <Lane
                  subscription={account.subscription}
                  from={now - back * DAY}
                  to={now + ahead * DAY}
                />
              </span>
              <span className="flex flex-col items-end gap-0.5 pt-3 text-right tabular-nums md:py-5">
                <span>
                  <span className="text-xs text-muted-foreground md:sr-only">
                    今日调用{" "}
                  </span>
                  {account.today.request} 次
                </span>
                <span
                  className={cn(
                    "text-xs",
                    account.today.fail > 0
                      ? "text-destructive"
                      : "text-muted-foreground"
                  )}
                >
                  {account.today.fail > 0
                    ? `失败 ${account.today.fail}`
                    : "无失败"}
                </span>
              </span>
            </button>
          </SheetTrigger>
          <SheetContent
            tabIndex={-1}
            // 默认聚焦的第一个按钮在内容中部，窗口较矮时会滚动过去
            onOpenAutoFocus={(event) => {
              event.preventDefault()
              ;(event.currentTarget as HTMLElement).focus()
            }}
            className="gap-0 outline-none data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
          >
            <AccountDetails account={account} />
          </SheetContent>
        </Sheet>
      ))}
    </div>
  )
}

const monthDay = new Intl.DateTimeFormat("zh-CN", {
  month: "long",
  day: "numeric",
})

/**
 * 从上次续订到到期，按时间先后分段，数值为天数。
 * 预计时间已过而未续订时，预计续订的一段在今天之前。早于 since 的部分不计。
 */
function periods(
  subscription: Subscription,
  now: number,
  since = 0
): Segment[] {
  const { expiresAt, daysLeft, renewals } = subscription
  const { last, next } = renewals
  const end = Date.parse(expiresAt!)
  const planned = next ? Date.parse(next.at) : end
  const days = (from: number, to: number) =>
    Math.max(0, (to - Math.max(from, since)) / DAY)
  const forecast = {
    label: "预计续订",
    className: "forecast-hatch",
    text: next
      ? `预计 ${formatDay(next.at)} 续订，可能范围 ${formatRange(next.from, next.to)}`
      : "",
  }
  const segments: Segment[] = [
    {
      label: "上次续订",
      value: last ? days(Date.parse(last.at), Math.min(now, planned)) : 0,
      className: "bg-renewed",
      text: last ? `${renewedOn(last)} 续订成功，${daysBefore(last)}` : "",
    },
    {
      ...forecast,
      label: "已过预计续订时间",
      value: days(planned, now),
      text: next ? `预计 ${formatDay(next.at)} 续订，尚未检测到` : "",
    },
    {
      label: "剩余天数",
      value: days(now, planned > now ? Math.min(planned, end) : end),
      className: BACKGROUND[daysTone(daysLeft ?? 0)],
      text: `E5 订阅剩余 ${daysLeft} 天，${formatDay(expiresAt)} 到期`,
    },
    { ...forecast, value: planned > now ? days(planned, end) : 0 },
  ]
  return segments.filter((x) => x.value > 0)
}

/** 时间轴上的一条，没有剩余天数时以文字说明原因。 */
function Lane({
  subscription,
  from,
  to,
}: {
  subscription: Subscription | null
  from: number
  to: number
}) {
  const now = useNow()
  const at = (time: number) => percent(time - from, to - from)
  const label =
    "absolute bg-card px-1.5 whitespace-nowrap transition-colors group-hover/row:bg-muted"
  const note = (text: string, className: string) => (
    <span
      className={cn(label, "ml-1", className)}
      style={{ left: `${at(now)}%` }}
    >
      {text}
    </span>
  )
  if (!subscription?.checkedAt)
    return note(
      subscription?.error ? "订阅查询失败" : "尚未查询到订阅",
      "text-muted-foreground"
    )
  const { status, daysLeft, expiresAt, renewals } = subscription
  if (status !== "Enabled")
    return note(
      `订阅${SUBSCRIPTION_STATUS[status] ?? status}`,
      "text-destructive"
    )
  if (daysLeft === null) return note("订阅正常", "text-muted-foreground")
  if (daysLeft === 0) return note("已过到期时间，等待更新", "text-warning")
  const { last } = renewals
  const start = at(last ? Date.parse(last.at) : now)
  const end = at(Date.parse(expiresAt!))
  return (
    <>
      <span
        className="absolute flex"
        style={{ left: `${start}%`, width: `${end - start}%` }}
      >
        <SegmentBar
          segments={periods(subscription, now, from)}
          className={cn(
            "runway-bar h-7 min-w-1.5 rounded-md",
            !last && "rounded-l-none"
          )}
        />
      </span>
      <span
        aria-hidden
        className={cn(label, "ml-1.5 font-medium tabular-nums")}
        style={{ left: `${end}%` }}
      >
        {daysLeft} 天
      </span>
    </>
  )
}

const Swatch = ({ className }: { className: string }) => (
  <span
    aria-hidden
    className={cn("size-2.5 shrink-0 rounded-[3px]", className)}
  />
)

const Legend = ({ forecast }: { forecast: boolean }) => (
  <ul className="flex flex-wrap gap-x-5 gap-y-1">
    {[
      ["上次续订至今", "bg-renewed"],
      ["剩余天数", "bg-primary"],
      ...(forecast ? [["预计续订", "forecast-hatch"]] : []),
    ].map(([label, color]) => (
      <li key={label} className="flex items-center gap-1.5">
        <Swatch className={color} />
        {label}
      </li>
    ))}
  </ul>
)

const daysUntil = (end: string, start: string) =>
  Math.max(0, Math.ceil((Date.parse(end) - Date.parse(start)) / DAY))

const renewedOn = ({ at, since }: Renewals["last"] & {}) =>
  since ? formatRange(since, at) : formatDay(at)

/** 续订时距原到期时间的天数，日期不确定时为范围。 */
function daysBefore({ at, since, previousExpiresAt }: Renewals["last"] & {}) {
  if (!previousExpiresAt) return "到期后续订"
  const least = daysUntil(previousExpiresAt, at)
  if (since)
    return `当时剩余 ${least}–${daysUntil(previousExpiresAt, since)} 天`
  return least > 0 ? `当时剩余 ${least} 天` : "到期后续订"
}

function AccountDetails({ account }: { account: Account }) {
  const { pathname } = useLocation()
  return (
    <>
      <SheetHeader className="gap-2 border-b p-5 pr-14">
        <SheetTitle className="text-lg leading-6 wrap-anywhere">
          <AccountName name={account.userName} />
        </SheetTitle>
        <SheetDescription asChild>
          <div className="flex gap-3">
            <Status status={account.status} />
            {modeName(account.isLogin)}
          </div>
        </SheetDescription>
      </SheetHeader>
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-8 p-5">
          {account.status === "paused" && (
            <Alert variant="destructive">
              <IconPlayerPause />
              <AlertTitle className="wrap-anywhere">
                暂停原因：{account.pausedReason || "未记录"}
              </AlertTitle>
            </Alert>
          )}
          {account.status === "pending" && (
            <Alert variant="warning">
              <IconClock />
              <AlertTitle>等待后台同步配置信息</AlertTitle>
            </Alert>
          )}
          <SubscriptionDetails
            subscription={account.subscription}
            storage={account.storage}
          />
          <Cadence account={account} />
          {account.logs.length > 0 && <Logs logs={account.logs} />}
          <section
            aria-label="应用信息"
            className="flex flex-col gap-4 border-t pt-6"
          >
            <Fact icon={IconAppWindow} label="应用程序（客户端）ID">
              <CopyText
                text={account.clientId}
                label="应用程序（客户端）ID"
                className="text-xs"
              />
            </Fact>
            <Fact icon={IconFingerprint} label="创建时间">
              {formatTime(account.createdAt)}
            </Fact>
          </section>
        </div>
      </ScrollArea>
      <SheetFooter className="flex-row border-t">
        <Button variant="outline" asChild>
          <Link to={`/accounts/${account.id}`} state={{ from: pathname }}>
            <IconPencil data-icon="inline-start" />
            编辑
          </Link>
        </Button>
        <DeleteAccountButton id={account.id} userName={account.userName} />
      </SheetFooter>
    </>
  )
}

function Fact({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof IconClock
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="flex min-w-0 gap-2.5">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className="wrap-anywhere tabular-nums">{children}</span>
      </div>
    </div>
  )
}

function SubscriptionDetails({
  subscription,
  storage,
}: {
  subscription: Subscription | null
  storage: Storage | null
}) {
  const checked = subscription?.checkedAt ? subscription : null
  const used =
    storage && storage.total !== null && storage.remaining !== null
      ? { total: storage.total, remaining: storage.remaining }
      : null
  const fill = used ? percent(used.total - used.remaining, used.total) : 0
  const failures = [
    ["E5 订阅", subscription?.error, !!checked],
    [
      "许可证用量",
      subscription?.licenseError,
      !!subscription && subscription.assigned !== null,
    ],
    ["OneDrive 容量", storage?.error, !!used],
  ] as const
  return (
    <section aria-label="E5 订阅" className="flex flex-col gap-6">
      {checked ? (
        <div className="flex flex-col gap-5">
          <Headline subscription={checked} />
          <Lifespan subscription={checked} />
        </div>
      ) : (
        <p className="text-muted-foreground">
          E5 订阅随首次调用查询，每天更新一次。
        </p>
      )}
      {(checked || used) && (
        <div className="grid gap-6 sm:grid-cols-2">
          {checked && (
            <Usage
              label="许可证用量"
              value={checked.assigned}
              max={checked.licenses}
              detail={
                checked.assigned === null
                  ? `共 ${checked.licenses} 个`
                  : `已分配 ${checked.assigned} 个，共 ${checked.licenses} 个`
              }
            />
          )}
          {used && (
            <Usage
              label="OneDrive 容量"
              value={fill}
              max={100}
              tone={fill >= 95 ? "danger" : fill >= 80 ? "attention" : "normal"}
              detail={`剩余 ${formatBytes(used.remaining)}，共 ${formatBytes(used.total)}`}
            />
          )}
        </div>
      )}
      {failures.map(
        ([name, error, saved]) =>
          error && (
            <Alert key={name} variant="warning">
              <IconAlertTriangle />
              <AlertTitle className="font-normal wrap-anywhere">
                {`最近一次查询 ${name}失败${saved ? "，当前显示上次的结果" : ""}：${error}`}
              </AlertTitle>
            </Alert>
          )
      )}
      {checked && (
        <p className="text-xs text-muted-foreground tabular-nums">
          {checked.renewals.last &&
            `开通时间 ${formatDay(checked.createdAt)}，`}
          订阅信息更新时间 {formatTime(checked.checkedAt)}
        </p>
      )}
    </section>
  )
}

function Headline({ subscription }: { subscription: Subscription }) {
  const { status, daysLeft, sku, renewals } = subscription
  const text = SUBSCRIPTION_STATUS[status] ?? status
  const figure = (value: number, unit: string) => (
    <span className="flex items-baseline gap-2">
      <span className="text-5xl leading-none font-semibold tracking-tight">
        {value}
      </span>
      <span className="whitespace-nowrap text-muted-foreground">{unit}</span>
    </span>
  )
  return (
    <div className="flex flex-col gap-3">
      <span className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
        <span className="wrap-anywhere">{sku}</span>
        <span>{text}</span>
      </span>
      <div className="flex items-end justify-between gap-4">
        {status === "Enabled" && daysLeft !== null ? (
          figure(daysLeft, daysLeft === 0 ? "天，等待更新" : "天后到期")
        ) : (
          <span className="text-2xl leading-8 font-semibold">订阅{text}</span>
        )}
        {figure(renewals.count, "次续订成功")}
      </div>
    </div>
  )
}

const Usage = ({
  label,
  value,
  max,
  tone,
  detail,
}: {
  label: string
  value: number | null
  max: number
  tone?: Tone
  detail: string
}) => (
  <div className="flex flex-col gap-2">
    <span className="font-medium">{label}</span>
    <Meter value={value} max={max} tone={tone} label={`${label}：${detail}`} />
    <span className="text-xs text-muted-foreground tabular-nums">{detail}</span>
  </div>
)

/** 本期横条：从上次续订（尚无记录时为开通）到到期，标出预计的续订时间。 */
function Lifespan({ subscription }: { subscription: Subscription }) {
  const { createdAt, expiresAt, status, daysLeft, renewals } = subscription
  const { last, next, missing } = renewals
  const now = useNow()
  const enabled = status === "Enabled"
  const [start, end] = [createdAt, expiresAt].map((x) =>
    x ? Date.parse(x) : null
  )
  return (
    <div className="flex flex-col gap-3">
      {enabled && daysLeft ? (
        <SegmentBar
          segments={[
            {
              label: "开通至今",
              value: !last && start !== null ? (now - start) / DAY : 0,
              className: "bg-muted-foreground/20",
              text: `${formatDay(createdAt)} 开通`,
            },
            ...periods(subscription, now),
          ].filter((x) => x.value > 0)}
          className="h-7 rounded-md"
        />
      ) : (
        start !== null &&
        end !== null && (
          <Meter
            value={now - start}
            max={end - start}
            tone="danger"
            label={`订阅周期已过 ${Math.round(percent(now - start, end - start))}%`}
          />
        )
      )}
      <dl className="grid grid-cols-3 gap-3 text-xs">
        {last ? (
          <Moment
            label="上次续订"
            color="bg-renewed"
            value={renewedOn(last)}
            detail={daysBefore(last)}
          />
        ) : (
          <Moment
            label="开通时间"
            value={formatDay(createdAt)}
            detail="尚未记录到续订"
          />
        )}
        {next ? (
          <Moment
            className="items-center text-center"
            label="预计下次续订"
            color="forecast-hatch"
            value={formatDay(next.at)}
            detail={
              now > Date.parse(next.to)
                ? "已过预计时间"
                : formatRange(next.from, next.to)
            }
          />
        ) : (
          <Moment
            className="items-center text-center"
            label="预计下次续订"
            detail={
              missing > 0 ? `还需 ${missing} 次续订记录` : "订阅正常时显示"
            }
          />
        )}
        <Moment
          className="items-end text-right"
          color={
            enabled && daysLeft ? BACKGROUND[daysTone(daysLeft)] : undefined
          }
          label={enabled ? "到期时间" : "进入下一状态的时间"}
          value={formatDay(expiresAt)}
          detail={formatTime(expiresAt).split(" ")[1]}
        />
      </dl>
    </div>
  )
}

const Moment = ({
  label,
  color,
  value,
  detail,
  className,
}: {
  label: string
  /** 横条中对应分段的颜色。 */
  color?: string
  value?: string
  detail?: string
  className?: string
}) => (
  <div className={cn("flex flex-col gap-0.5 tabular-nums", className)}>
    <dt className="flex items-center gap-1.5 text-muted-foreground">
      {color && <Swatch className={color} />}
      {label}
    </dt>
    {value && <dd className="text-sm font-medium">{value}</dd>}
    {detail && <dd className="text-muted-foreground">{detail}</dd>}
  </div>
)

function Cadence({ account }: { account: Account }) {
  const cadence = useCadence(account)
  return (
    <section
      aria-label="调用情况"
      className="flex flex-col gap-4 border-t pt-6"
    >
      <div className="flex items-baseline justify-between">
        <h3 className="font-medium">下次调用</h3>
        <span className="text-lg leading-6 font-semibold tabular-nums">
          {cadence?.text ?? "—"}
        </span>
      </div>
      <div className="flex flex-col gap-2">
        <Meter
          value={cadence?.progress ?? null}
          max={100}
          label={cadence ? `距下次调用 ${cadence.text}` : "没有调用计划"}
        />
        <div className="flex justify-between gap-4 text-xs tabular-nums">
          <span className="flex flex-col gap-0.5">
            <span className="text-muted-foreground">上次调用时间</span>
            {formatTime(account.lastRunAt)}
          </span>
          <span className="flex flex-col gap-0.5 text-right">
            <span className="text-muted-foreground">下次调用时间</span>
            {formatTime(account.nextRunAt)}
          </span>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-6">
        <Calls label="上次调用" stats={account.last} />
        <Calls label="今日调用" stats={account.today} />
      </div>
    </section>
  )
}

const Calls = ({ label, stats }: { label: string; stats: CallStats }) => (
  <div className="flex flex-col gap-2">
    <span className="flex items-baseline justify-between">
      <span className="font-medium">{label}</span>
      <span className="tabular-nums">{stats.request} 次</span>
    </span>
    <SegmentBar segments={callSegments(stats)} className="h-1.5" />
    <span className="text-xs text-muted-foreground tabular-nums">
      成功 {stats.success}，失败 {stats.fail}
    </span>
  </div>
)

function Logs({ logs }: Pick<Account, "logs">) {
  const [view, setView] = useState<View>("chart")
  const failed = logs.filter((x) => !x.success)
  return (
    <section
      aria-label="上次调用记录"
      className="flex flex-col gap-4 border-t pt-6"
    >
      <div className="flex items-center justify-between">
        <h3 className="font-medium">上次调用记录</h3>
        <ViewSwitch value={view} onChange={setView} />
      </div>
      {view === "chart" ? (
        <>
          <div className="flex flex-col gap-2.5">
            {groupByService(logs, (x) => x.api).map(({ service, entries }) => {
              const Icon = serviceIcon(service)
              return (
                <div
                  key={service}
                  className="flex items-center justify-between gap-4"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Icon className="size-4 shrink-0 text-muted-foreground" />
                    <span className="truncate">{service}</span>
                  </span>
                  <span className="flex flex-wrap justify-end gap-1">
                    {entries.map(({ label, item }, index) => (
                      <Hint
                        key={index}
                        text={
                          <span className="wrap-anywhere">
                            {label}：{item.result}
                          </span>
                        }
                      >
                        <span
                          role="img"
                          aria-label={`${label}${item.success ? "成功" : "失败"}`}
                          className={cn(
                            "flex size-5 items-center justify-center rounded-md",
                            item.success
                              ? "bg-primary/12 text-primary"
                              : "bg-destructive text-card"
                          )}
                        >
                          {item.success ? (
                            <IconCheck className="size-3" stroke={3} />
                          ) : (
                            <IconX className="size-3" stroke={3} />
                          )}
                        </span>
                      </Hint>
                    ))}
                  </span>
                </div>
              )
            })}
          </div>
          {failed.length > 0 && (
            <ul className="flex flex-col gap-2">
              {failed.map((log, index) => (
                <li
                  key={index}
                  className="flex gap-2 rounded-lg bg-destructive/8 p-3 text-xs"
                >
                  <IconX className="size-4 shrink-0 text-destructive" />
                  <span className="flex min-w-0 flex-col gap-0.5 wrap-anywhere">
                    <span className="font-medium">{log.api}</span>
                    <span className="text-muted-foreground">{log.result}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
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
      )}
    </section>
  )
}

export function DeleteAccountButton({
  id,
  userName,
  onDone,
}: Pick<Account, "id" | "userName"> & {
  onDone?: () => void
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
    >
      <IconTrash data-icon="inline-start" />
      删除
    </ConfirmButton>
  )
}
