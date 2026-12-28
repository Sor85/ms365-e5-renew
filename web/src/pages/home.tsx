import {
  IconAlertTriangle,
  IconCircleCheck,
  IconClock,
  IconPlus,
  IconServer2,
  IconSpeakerphone,
} from "@tabler/icons-react"
import { Link } from "react-router"

import { AccountCard } from "@/components/account"
import { Loaded, PageHeader } from "@/components/common"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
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

const addLink = (
  <Button asChild>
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
              <Alert>
                <IconSpeakerphone />
                <AlertTitle>公告</AlertTitle>
                <AlertDescription className="whitespace-pre-line">
                  {notice}
                </AlertDescription>
              </Alert>
            )}
            {accounts.length === 0 ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <IconServer2 />
                  </EmptyMedia>
                  <EmptyTitle>尚未添加运行账号</EmptyTitle>
                  <EmptyDescription>
                    添加前需要在 Azure 注册应用并授予权限，步骤见
                    <Link to="/help">使用帮助</Link>。
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>{addLink}</EmptyContent>
              </Empty>
            ) : (
              <>
                <Overview accounts={accounts} />
                <div className="flex flex-col gap-3">
                  {accounts.map((account) => (
                    <AccountCard key={account.id} account={account} />
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </Loaded>
    </>
  )
}

function Overview({ accounts }: { accounts: Account[] }) {
  const paused = accounts.filter((x) => x.status === "paused").length
  const pending = accounts.filter((x) => x.status === "pending").length
  const message = [
    paused > 0 && `${paused} 个账号已被暂停运行`,
    pending > 0 && `${pending} 个账号正在等待后台同步`,
  ]
    .filter(Boolean)
    .join("，")
  const Icon = paused
    ? IconAlertTriangle
    : pending
      ? IconClock
      : IconCircleCheck
  return (
    <Alert variant={paused ? "destructive" : pending ? "warning" : "success"}>
      <Icon />
      <AlertTitle>{message || "全部账号运行正常"}</AlertTitle>
    </Alert>
  )
}
