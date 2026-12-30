import { IconApi } from "@tabler/icons-react"

import { Loaded, PageHeader, Figures } from "@/components/common"
import { Meter } from "@/components/graphics"
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { PeriodStats } from "@/lib/api"
import { formatDuration } from "@/lib/format"
import { useApi } from "@/lib/queries"

export function MonitorPage() {
  const query = useApi<{ today: PeriodStats; yesterday: PeriodStats }>(
    "admin/monitor",
    5_000
  )
  return (
    <Tabs defaultValue="today" className="gap-8">
      <PageHeader
        title="系统监视"
        description="每 5 秒刷新，按服务器本地日期统计，删除运行账号时同步删除对应记录。"
      >
        <TabsList>
          <TabsTrigger value="today" className="px-3">
            今日
          </TabsTrigger>
          <TabsTrigger value="yesterday" className="px-3">
            昨日
          </TabsTrigger>
        </TabsList>
      </PageHeader>
      <Loaded query={query}>
        {(data) => (
          <>
            <TabsContent value="today">
              <Period stats={data.today} />
            </TabsContent>
            <TabsContent value="yesterday">
              <Period stats={data.yesterday} />
            </TabsContent>
          </>
        )}
      </Loaded>
    </Tabs>
  )
}

const seconds = (value: number) =>
  value < 1 ? `${Math.round(value * 1000)} 毫秒` : `${value.toFixed(2)} 秒`

const numeric = "text-right tabular-nums"

function Period({ stats }: { stats: PeriodStats }) {
  const { total, login, noLogin, apis } = stats
  const busiest = Math.max(0, ...apis.map((x) => x.request))
  return (
    <div className="flex flex-col gap-9">
      <Figures
        items={[
          {
            label: "调用次数",
            value: total.request.toLocaleString("zh-CN"),
            detail: `登录 ${login.request}，非登录 ${noLogin.request}`,
          },
          {
            label: "失败次数",
            value: total.fail.toLocaleString("zh-CN"),
            detail: `登录 ${login.fail}，非登录 ${noLogin.fail}`,
          },
          {
            label: "单个 API 平均耗时",
            value: seconds(stats.secondsPerApi),
            detail: `调用 ${formatDuration(stats.requestSeconds)}，同步 ${formatDuration(stats.syncSeconds)}`,
          },
          {
            label: "系统负载",
            value: `${stats.load.toFixed(2)}%`,
            detail: `空闲 ${formatDuration(stats.idleSeconds)}`,
          },
        ]}
      />
      {apis.length === 0 ? (
        <Empty className="py-14">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <IconApi />
            </EmptyMedia>
            <EmptyTitle>暂无 API 调用数据</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="-mx-2">
          <Table aria-label="按 API 统计">
            <TableHeader>
              <TableRow>
                <TableHead>API 名称</TableHead>
                <TableHead className="sm:w-56">次数</TableHead>
                <TableHead className={numeric}>失败</TableHead>
                <TableHead className={numeric}>失败率</TableHead>
                <TableHead className={numeric}>平均耗时</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {apis.map((api) => (
                <TableRow key={api.name}>
                  <TableCell>{api.name}</TableCell>
                  <TableCell>
                    <span className="flex items-center gap-3 tabular-nums">
                      <span className="w-8 text-right">{api.request}</span>
                      <Meter
                        value={api.request}
                        max={busiest}
                        label={`调用 ${api.request} 次`}
                        className="hidden w-36 sm:block"
                      />
                    </span>
                  </TableCell>
                  <TableCell className={numeric}>{api.fail || "—"}</TableCell>
                  <TableCell className={numeric}>
                    {api.fail ? `${Math.round(api.failPercent)}%` : "—"}
                  </TableCell>
                  <TableCell className={numeric}>
                    {seconds(api.averageSeconds)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}
