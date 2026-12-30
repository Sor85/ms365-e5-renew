import {
  IconAlertTriangle,
  IconCircleCheck,
  IconClock,
  IconPlus,
  IconSpeakerphone,
} from "@tabler/icons-react"
import { Link } from "react-router"

import { AccountTimeline } from "@/components/account"
import { Loaded, PageHeader } from "@/components/common"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import type { Account, AccountHome } from "@/lib/api"
import { useApi } from "@/lib/queries"
import { cn } from "@/lib/utils"

const addLink = (
  <Button size="lg" asChild>
    <Link to="/accounts/new">
      <IconPlus data-icon="inline-start" />
      添加运行账号
    </Link>
  </Button>
)

export function HomePage() {
  const query = useApi<AccountHome>("accounts", 10_000)
  const data = query.data
  const full = !!data && data.accounts.length >= data.quota
  return (
    <>
      <PageHeader
        title="运行账号"
        description={
          data &&
          `账号额度已使用 ${data.accounts.length} / ${data.quota}${full ? "，提高配额需联系站点管理员" : ""}`
        }
      >
        {data && data.accounts.length > 0 && !full && addLink}
      </PageHeader>
      <Loaded query={query}>
        {({ notice, accounts }) => (
          <>
            {notice && (
              <Alert className="border-0 bg-muted px-4 py-3">
                <IconSpeakerphone aria-label="公告" />
                <AlertDescription className="whitespace-pre-line">
                  {notice}
                </AlertDescription>
              </Alert>
            )}
            {accounts.length === 0 ? (
              <Empty className="py-16">
                <EmptyMedia>
                  <img src="/favicon.svg" alt="" className="size-20" />
                </EmptyMedia>
                <EmptyHeader>
                  <EmptyTitle className="text-base">
                    尚未添加运行账号
                  </EmptyTitle>
                  <EmptyDescription>
                    添加前需要在 Azure 注册应用并授予权限，步骤见
                    <Link to="/help">使用帮助</Link>。
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>{addLink}</EmptyContent>
              </Empty>
            ) : (
              <>
                <Summary accounts={accounts} />
                <section
                  aria-label="订阅到期时间"
                  className="flex flex-col gap-5"
                >
                  <h2 className="text-base leading-6 font-semibold">
                    订阅到期时间
                  </h2>
                  <AccountTimeline accounts={accounts} />
                </section>
              </>
            )}
          </>
        )}
      </Loaded>
    </>
  )
}

function Summary({ accounts }: { accounts: Account[] }) {
  const paused = accounts.filter((x) => x.status === "paused").length
  const pending = accounts.filter((x) => x.status === "pending").length
  const message = [
    paused > 0 && `${paused} 个账号已被暂停运行`,
    pending > 0 && `${pending} 个账号正在等待后台同步`,
  ]
    .filter(Boolean)
    .join("，")
  const [Icon, color] = paused
    ? [IconAlertTriangle, "text-destructive"]
    : pending
      ? [IconClock, "text-warning"]
      : [IconCircleCheck, "text-success"]
  const total = (key: "request" | "fail") =>
    accounts.reduce((sum, x) => sum + x.today[key], 0)
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-4">
      <span className="flex items-center gap-2.5 text-lg leading-7 font-medium">
        <Icon className={cn("size-6", color)} stroke={1.75} />
        <span>{message || "全部账号运行正常"}</span>
      </span>
      <dl className="flex gap-10">
        {(
          [
            ["今日调用", total("request")],
            ["失败", total("fail")],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex items-baseline gap-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-2xl leading-8 font-semibold tracking-tight">
              {value.toLocaleString("zh-CN")}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
