import type { ReactNode } from "react"
import {
  IconBrandGolang,
  IconBrandReact,
  IconDatabase,
  IconPalette,
  type Icon,
} from "@tabler/icons-react"

import { Loaded, PageHeader, Panel } from "@/components/common"
import type { About } from "@/lib/api"
import { useNow } from "@/lib/clock"
import { formatDuration, formatTime } from "@/lib/format"
import { useApi } from "@/lib/queries"

export function AboutPage() {
  const query = useApi<About>("about")
  return (
    <>
      <PageHeader
        title="关于"
        description="MS365 E5 Renew 用于管理 E5 运行账号、定时调用 Microsoft Graph API 并发送暂停通知，不保证订阅续订。"
      />
      <Loaded query={query}>
        {(data) => <Runtime data={data} loadedAt={query.dataUpdatedAt} />}
      </Loaded>
      <Panel title="开发语言与项目架构">
        <div className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
          <Node icon={IconBrandReact} title="前端">
            TypeScript · React · Vite
          </Node>
          <Node icon={IconPalette} title="界面组件与样式">
            shadcn/ui · Tailwind CSS
          </Node>
          <Node icon={IconBrandGolang} title="后端">
            Go · net/http · chi
          </Node>
          <Node icon={IconDatabase} title="数据存储">
            SQLite · sqlc · Goose
          </Node>
        </div>
      </Panel>
    </>
  )
}

const Node = ({
  icon: Icon,
  title,
  children,
}: {
  icon: Icon
  title: string
  children: ReactNode
}) => (
  <div className="flex items-center gap-3.5">
    <Icon className="size-7 shrink-0 text-primary" stroke={1.4} />
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="font-medium">{title}</span>
      <span className="text-muted-foreground">{children}</span>
    </span>
  </div>
)

/** 以服务器时间为基准，加上页面打开后经过的时间。 */
function Runtime({ data, loadedAt }: { data: About; loadedAt: number }) {
  const elapsed = Math.max(0, useNow() - loadedAt)
  const server = Date.parse(data.serverTime) + elapsed
  const items: [string, string][] = [
    ["程序版本", data.version],
    [
      "持续运行",
      data.startedAt
        ? formatDuration((server - Date.parse(data.startedAt)) / 1000)
        : "—",
    ],
    ["服务启动时间", formatTime(data.startedAt)],
    ["服务器系统时间", formatTime(new Date(server).toISOString())],
  ]
  return (
    <dl className="flex flex-wrap gap-x-12 gap-y-5">
      {items.map(([label, value]) => (
        <div key={label} className="flex flex-col gap-1">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="text-lg leading-6 font-semibold tabular-nums">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
