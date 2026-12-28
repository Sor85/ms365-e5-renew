import { useState } from "react"
import { IconArrowDown, IconArrowUp, IconSelector } from "@tabler/icons-react"
import { Link } from "react-router"

import { Loaded, PageHeader, StatTile } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { UserStatusBadge } from "@/components/user-status"
import type { User } from "@/lib/api"
import { formatTime } from "@/lib/format"
import { useApi } from "@/lib/queries"
import { cn } from "@/lib/utils"

const time = (value: string | null) => (value ? Date.parse(value) : 0)

type SortKey = "name" | "status" | "registeredAt" | "lastLoginAt" | "quota"

/** compare 为升序，descFirst 表示首次点击时按降序排列。 */
const COLUMNS: {
  key: SortKey
  label: string
  descFirst?: boolean
  alignRight?: boolean
  compare: (a: User, b: User) => number
}[] = [
  {
    key: "name",
    label: "用户名",
    compare: (a, b) => a.name.localeCompare(b.name),
  },
  {
    key: "status",
    label: "状态",
    descFirst: true,
    compare: (a, b) => a.status - b.status,
  },
  {
    key: "registeredAt",
    label: "注册时间",
    descFirst: true,
    compare: (a, b) => time(a.registeredAt) - time(b.registeredAt),
  },
  {
    key: "lastLoginAt",
    label: "最近登录",
    descFirst: true,
    compare: (a, b) => time(a.lastLoginAt) - time(b.lastLoginAt),
  },
  {
    key: "quota",
    label: "配额",
    descFirst: true,
    alignRight: true,
    compare: (a, b) => a.quota - b.quota,
  },
]

/** 最近若干个自然日内登录过的用户数，含今天。 */
function activeUsers(users: User[], days: number) {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - days + 1)
  return users.filter((x) => time(x.lastLoginAt) >= start.getTime()).length
}

export function UsersPage() {
  const query = useApi<User[]>("admin/users")
  const [keyword, setKeyword] = useState("")
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({
    key: "registeredAt",
    desc: true,
  })
  const { compare } = COLUMNS.find((x) => x.key === sort.key)!
  return (
    <>
      <PageHeader title="用户" />
      <Loaded query={query}>
        {(users) => {
          const text = keyword.trim().toLowerCase()
          const shown = users
            .filter((x) =>
              [String(x.id), x.name].some((value) =>
                value.toLowerCase().includes(text)
              )
            )
            // 排序值相同时，后注册的用户在前
            .sort((a, b) => (sort.desc ? -1 : 1) * compare(a, b) || b.id - a.id)
          const count = (status: number) =>
            users.filter((x) => x.status === status).length
          return (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <StatTile
                  label="用户总数"
                  value={users.length}
                  detail={`正常 ${count(1)}，待激活 ${count(0)}，已封禁 ${count(-1)}`}
                />
                <StatTile
                  label="今日活跃"
                  value={activeUsers(users, 1)}
                  detail={`7 天 ${activeUsers(users, 7)}，30 天 ${activeUsers(users, 30)}，90 天 ${activeUsers(users, 90)}`}
                />
              </div>
              <Input
                type="search"
                aria-label="搜索用户"
                placeholder="搜索 UID 或用户名"
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
              />
              {shown.length === 0 ? (
                <Empty className="border">
                  <EmptyHeader>
                    <EmptyTitle>没有匹配的用户</EmptyTitle>
                  </EmptyHeader>
                </Empty>
              ) : (
                <Card className="px-2 py-2">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        {COLUMNS.map((column) => {
                          const active = sort.key === column.key
                          const SortIcon = !active
                            ? IconSelector
                            : sort.desc
                              ? IconArrowDown
                              : IconArrowUp
                          return (
                            <TableHead
                              key={column.key}
                              className={cn(column.alignRight && "text-right")}
                              aria-sort={
                                !active
                                  ? "none"
                                  : sort.desc
                                    ? "descending"
                                    : "ascending"
                              }
                            >
                              <Button
                                variant="ghost"
                                className={cn(
                                  "-mx-2 px-2",
                                  column.alignRight && "flex-row-reverse"
                                )}
                                onClick={() =>
                                  setSort({
                                    key: column.key,
                                    desc: active
                                      ? !sort.desc
                                      : !!column.descFirst,
                                  })
                                }
                              >
                                {column.label}
                                <SortIcon
                                  className={cn(
                                    !active && "text-muted-foreground"
                                  )}
                                />
                              </Button>
                            </TableHead>
                          )
                        })}
                        <TableHead>操作</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {shown.map((user) => (
                        <TableRow key={user.id}>
                          <TableCell className="font-medium">
                            {user.name}
                          </TableCell>
                          <TableCell>
                            <UserStatusBadge status={user.status} />
                          </TableCell>
                          <TableCell className="tabular-nums">
                            {formatTime(user.registeredAt)}
                          </TableCell>
                          <TableCell className="tabular-nums">
                            {formatTime(user.lastLoginAt)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {user.quota}
                          </TableCell>
                          <TableCell>
                            <Button variant="outline" size="sm" asChild>
                              <Link to={`/admin/users/${user.id}`}>查看</Link>
                            </Button>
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
