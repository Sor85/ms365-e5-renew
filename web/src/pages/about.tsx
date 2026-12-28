import { Details, Loaded, PageHeader } from "@/components/common"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { About } from "@/lib/api"
import { formatDuration, formatTime } from "@/lib/format"
import { useApi } from "@/lib/queries"

export function AboutPage() {
  const query = useApi<About>("about")
  return (
    <>
      <PageHeader
        title="关于"
        description="MS365 E5 Renew 用于管理 E5 运行账号、定时检查 Microsoft Graph 授权状态并发送暂停通知，不保证订阅续订。"
      />
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>运行信息</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Loaded query={query}>
            {(data) => (
              <Details
                items={[
                  ["程序版本", data.version],
                  ["服务启动时间", formatTime(data.startedAt)],
                  [
                    "持续运行",
                    data.startedAt
                      ? formatDuration(
                          (Date.parse(data.serverTime) -
                            Date.parse(data.startedAt)) /
                            1000
                        )
                      : "—",
                  ],
                  ["服务器系统时间", formatTime(data.serverTime)],
                ]}
              />
            )}
          </Loaded>
        </CardContent>
      </Card>
      <Card className="text-sm leading-5">
        <CardHeader>
          <CardTitle>
            <h2>开发语言与项目架构</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Details
            items={[
              ["后端", "Go · net/http · chi"],
              ["前端", "TypeScript · React · Vite"],
              ["界面组件与样式", "shadcn/ui · Tailwind CSS"],
              ["数据存储", "SQLite · sqlc · Goose"],
            ]}
          />
        </CardContent>
      </Card>
    </>
  )
}
