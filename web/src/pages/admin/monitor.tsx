import { useState } from "react"
import { IconApi } from "@tabler/icons-react"

import {
  Figures,
  Loaded,
  PageHeader,
  Panel,
  ViewSwitch,
  type View,
} from "@/components/common"
import {
  callSegments,
  Hint,
  Meter,
  percent,
  SegmentBar,
} from "@/components/graphics"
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
import { groupByService, serviceIcon } from "@/lib/services"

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

function Period({ stats }: { stats: PeriodStats }) {
  const { total, login, noLogin } = stats
  return (
    <div className="flex flex-col gap-10">
      <Figures
        items={[
          {
            label: "调用次数",
            value: total.request.toLocaleString("zh-CN"),
            graphic: (
              <SegmentBar segments={callSegments(total)} className="h-1.5" />
            ),
            detail: `成功 ${total.success}，失败 ${total.fail}`,
          },
          {
            label: "调用方式",
            value: `${login.request} / ${noLogin.request}`,
            graphic: (
              <SegmentBar
                className="h-1.5"
                segments={[
                  {
                    label: "登录调用",
                    value: login.request,
                    className: "bg-primary",
                  },
                  {
                    label: "非登录调用",
                    value: noLogin.request,
                    className: "bg-primary/40",
                  },
                ]}
              />
            ),
            detail: `登录失败 ${login.fail}，非登录失败 ${noLogin.fail}`,
          },
          {
            label: "单个 API 平均耗时",
            value: seconds(stats.secondsPerApi),
            detail: `调用累计 ${formatDuration(stats.requestSeconds)}`,
          },
          {
            label: "系统负载",
            value: `${stats.load.toFixed(2)}%`,
            graphic: (
              <Meter
                value={stats.load}
                max={100}
                tone={
                  stats.load >= 90
                    ? "danger"
                    : stats.load >= 70
                      ? "attention"
                      : "normal"
                }
                label={`系统负载 ${stats.load.toFixed(2)}%`}
              />
            ),
            detail: `同步 ${formatDuration(stats.syncSeconds)}，空闲 ${formatDuration(stats.idleSeconds)}`,
          },
        ]}
      />
      <Apis apis={stats.apis} />
    </div>
  )
}

type Api = PeriodStats["apis"][number]

const summary = (x: Api) =>
  `调用 ${x.request} 次，失败 ${x.fail} 次，失败率 ${Math.round(x.failPercent)}%，平均耗时 ${seconds(x.averageSeconds)}`

const numeric = "text-right tabular-nums"

function Apis({ apis }: { apis: Api[] }) {
  const [view, setView] = useState<View>("chart")
  if (apis.length === 0)
    return (
      <Empty className="py-14">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <IconApi />
          </EmptyMedia>
          <EmptyTitle>暂无 API 调用数据</EmptyTitle>
        </EmptyHeader>
      </Empty>
    )
  const services = groupByService(apis, (x) => x.name)
    .map(({ service, entries }) => ({
      service,
      entries,
      request: entries.reduce((sum, x) => sum + x.item.request, 0),
      fail: entries.reduce((sum, x) => sum + x.item.fail, 0),
    }))
    .sort((a, b) => b.request - a.request)
  const busiest = services[0].request
  return (
    <Panel
      title="各服务调用次数"
      description={
        view === "chart" &&
        "一段代表一个 API，悬停显示详情，表格中列出全部数据。"
      }
      action={<ViewSwitch value={view} onChange={setView} />}
    >
      {view === "chart" ? (
        <div className="flex flex-col gap-3">
          {services.map(({ service, entries, request, fail }) => {
            const Icon = serviceIcon(service)
            return (
              <section
                key={service}
                aria-label={service}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 md:grid-cols-[11rem_minmax(0,1fr)_8rem]"
              >
                <h3 className="flex min-w-0 items-center gap-2">
                  <Icon
                    className="size-4.5 shrink-0 text-muted-foreground"
                    stroke={1.75}
                  />
                  <span className="truncate">{service}</span>
                </h3>
                <div className="order-last col-span-2 md:order-none md:col-span-1">
                  <div
                    className="flex h-6 gap-0.5"
                    style={{ width: `${percent(request, busiest)}%` }}
                  >
                    {entries.map(({ label, item }) => (
                      <Hint key={item.name} text={`${label}：${summary(item)}`}>
                        <span
                          role="img"
                          aria-label={`${label}：${summary(item)}`}
                          className="min-w-1 rounded-sm bg-primary/80 transition-colors hover:bg-primary"
                          style={{ flex: `${item.request} 0 0` }}
                        />
                      </Hint>
                    ))}
                  </div>
                </div>
                <span className="text-right tabular-nums">
                  {fail > 0 && (
                    <span className="mr-3 text-xs text-destructive">
                      失败 {fail}
                    </span>
                  )}
                  <span className="font-medium">{request}</span>
                </span>
              </section>
            )
          })}
        </div>
      ) : (
        <Table aria-label="按 API 统计">
          <TableHeader>
            <TableRow>
              <TableHead>API 名称</TableHead>
              <TableHead className={numeric}>次数</TableHead>
              <TableHead className={numeric}>失败</TableHead>
              <TableHead className={numeric}>失败率</TableHead>
              <TableHead className={numeric}>平均耗时</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {apis.map((api) => (
              <TableRow key={api.name}>
                <TableCell>{api.name}</TableCell>
                <TableCell className={numeric}>{api.request}</TableCell>
                <TableCell className={numeric}>{api.fail}</TableCell>
                <TableCell className={numeric}>
                  {api.request ? `${Math.round(api.failPercent)}%` : "—"}
                </TableCell>
                <TableCell className={numeric}>
                  {api.request ? `${api.averageSeconds.toFixed(3)} 秒` : "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  )
}
