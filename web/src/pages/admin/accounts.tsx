import { Link } from "react-router"

import { ModeBadge, StatusBadge } from "@/components/account"
import { Loaded, PageHeader, StatTile } from "@/components/common"
import { Button } from "@/components/ui/button"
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
import type { Account, CallStats } from "@/lib/api"
import { useApi } from "@/lib/queries"

const ORDER = { paused: 0, pending: 1, running: 2 }

const Stats = ({ value }: { value: CallStats }) => (
  <>
    {value.success} / {value.fail}
  </>
)

export function AllAccountsPage() {
  const query = useApi<Account[]>("admin/accounts", 10_000)
  return (
    <>
      <PageHeader
        title="全站账号"
        description="本站所有用户的运行账号，暂停的排在前面。"
      />
      <Loaded query={query}>
        {(accounts) => {
          const count = (status: Account["status"]) =>
            accounts.filter((x) => x.status === status).length
          return (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <StatTile label="总数" value={accounts.length} />
                <StatTile label="正在运行" value={count("running")} />
                <StatTile label="等待同步" value={count("pending")} />
                <StatTile label="已暂停" value={count("paused")} />
              </div>
              {accounts.length === 0 ? (
                <Empty className="border">
                  <EmptyHeader>
                    <EmptyTitle>暂无运行账号</EmptyTitle>
                  </EmptyHeader>
                </Empty>
              ) : (
                <Card className="px-2 py-2">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>账号</TableHead>
                        <TableHead>状态</TableHead>
                        <TableHead>调用方式</TableHead>
                        <TableHead className="text-right">
                          上次成功 / 失败
                        </TableHead>
                        <TableHead className="text-right">
                          今日成功 / 失败
                        </TableHead>
                        <TableHead>操作</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {accounts
                        .toSorted((a, b) => ORDER[a.status] - ORDER[b.status])
                        .map((account) => (
                          <TableRow key={account.id}>
                            <TableCell className="font-medium">
                              {account.userName}
                            </TableCell>
                            <TableCell>
                              <StatusBadge status={account.status} />
                            </TableCell>
                            <TableCell>
                              <ModeBadge isLogin={account.isLogin} />
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              <Stats value={account.last} />
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              <Stats value={account.today} />
                            </TableCell>
                            <TableCell>
                              <div className="flex gap-1">
                                <Button variant="outline" size="sm" asChild>
                                  <Link
                                    to={`/accounts/${account.id}`}
                                    state={{ from: "/admin/accounts" }}
                                  >
                                    编辑
                                  </Link>
                                </Button>
                                <Button variant="ghost" size="sm" asChild>
                                  <Link to={`/admin/users/${account.ownerId}`}>
                                    用户
                                  </Link>
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                    </TableBody>
                  </Table>
                </Card>
              )}
            </>
          )
        }}
      </Loaded>
    </>
  )
}
