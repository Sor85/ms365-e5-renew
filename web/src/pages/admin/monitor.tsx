import { Loaded, PageHeader, StatTile } from "@/components/common"
import { Card } from "@/components/ui/card"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { CallStats, PeriodStats } from "@/lib/api"
import { formatDuration } from "@/lib/format"
import { useApi } from "@/lib/queries"

export function MonitorPage() {
  const query = useApi<{ today: PeriodStats; yesterday: PeriodStats }>(
    "admin/monitor",
    5_000
  )
  return (
    <>
      <PageHeader
        title="系统监视"
        description="实时数据每 5 秒刷新，统计按服务器本地日期保存，删除运行账号时同步删除对应记录。"
      />
      <Loaded query={query}>
        {(data) => (
          <Tabs defaultValue="today" className="gap-4">
            <TabsList>
              <TabsTrigger value="today">实时数据</TabsTrigger>
              <TabsTrigger value="yesterday">昨日数据</TabsTrigger>
            </TabsList>
            <TabsContent value="today">
              <Period stats={data.today} />
            </TabsContent>
            <TabsContent value="yesterday">
              <Period stats={data.yesterday} />
            </TabsContent>
          </Tabs>
        )}
      </Loaded>
    </>
  )
}

const numeric = "text-right tabular-nums"

function Period({ stats }: { stats: PeriodStats }) {
  const calls: [string, CallStats][] = [
    ["登录调用", stats.login],
    ["非登录调用", stats.noLogin],
    ["合计", stats.total],
  ]
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile
          label="系统负载"
          value={`${stats.load.toFixed(2)}%`}
          detail={`同步 ${formatDuration(stats.syncSeconds)}，调用 ${formatDuration(stats.requestSeconds)}，空闲 ${formatDuration(stats.idleSeconds)}`}
        />
        <StatTile
          label="调用次数"
          value={stats.total.request}
          detail={`成功 ${stats.total.success}，失败 ${stats.total.fail}`}
        />
        <StatTile
          label="单个 API 平均耗时"
          value={`${stats.secondsPerApi.toFixed(3)} 秒`}
        />
      </div>
      <Card className="px-2 py-2">
        <Table aria-label="按调用方式统计">
          <TableHeader>
            <TableRow>
              <TableHead>调用方式</TableHead>
              <TableHead className={numeric}>次数</TableHead>
              <TableHead className={numeric}>成功</TableHead>
              <TableHead className={numeric}>失败</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {calls.map(([label, x]) => (
              <TableRow key={label}>
                <TableCell>{label}</TableCell>
                <TableCell className={numeric}>{x.request}</TableCell>
                <TableCell className={numeric}>{x.success}</TableCell>
                <TableCell className={numeric}>{x.fail}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      {stats.apis.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>暂无 API 调用数据</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <Card className="px-2 py-2">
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
              {stats.apis.map((api) => (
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
        </Card>
      )}
    </div>
  )
}
