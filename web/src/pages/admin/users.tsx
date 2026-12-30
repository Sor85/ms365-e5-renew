import { useState } from "react"
import {
  IconArrowDown,
  IconArrowUp,
  IconSearch,
  IconSelector,
} from "@tabler/icons-react"
import { Link } from "react-router"

import { Loaded, Figures, PageHeader } from "@/components/common"
import {
  Identicon,
  Meter,
  SegmentBar,
  type Segment,
} from "@/components/graphics"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { UserStatusBadge } from "@/components/user-status"
import type { Account, User } from "@/lib/api"
import { formatTime } from "@/lib/format"
import { useApi } from "@/lib/queries"
import { cn } from "@/lib/utils"

const time = (value: string | null) => (value ? Date.parse(value) : 0)

type Row = User & { accounts: Account[]; paused: number }

type SortKey = "name" | "status" | "registeredAt" | "lastLoginAt" | "accounts"

/** compare 为升序，descFirst 表示首次点击时按降序排列。 */
const COLUMNS: {
  key: SortKey
  label: string
  descFirst?: boolean
  compare: (a: Row, b: Row) => number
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
    // 有暂停账号的用户排在前面，其次按账号数量
    key: "accounts",
    label: "运行账号",
    descFirst: true,
    compare: (a, b) =>
      a.paused - b.paused || a.accounts.length - b.accounts.length,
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
  const accountQuery = useApi<Account[]>("admin/accounts", 10_000)
  const [keyword, setKeyword] = useState("")
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({
    key: "registeredAt",
    desc: true,
  })
  const { compare } = COLUMNS.find((x) => x.key === sort.key)!
  return (
    <>
      <PageHeader
        title="用户"
        description="本站用户及其运行账号，在用户详情中管理。"
      />
      <Loaded query={query}>
        {(users) => (
          <Loaded query={accountQuery}>
            {(accounts) => {
              const text = keyword.trim().toLowerCase()
              const paused = accounts.filter(
                (x) => x.status === "paused"
              ).length
              const shown = users
                .map((user): Row => {
                  const owned = accounts.filter((x) => x.ownerId === user.id)
                  return {
                    ...user,
                    accounts: owned,
                    paused: owned.filter((x) => x.status === "paused").length,
                  }
                })
                .filter((x) =>
                  [
                    String(x.id),
                    x.name,
                    ...x.accounts.map((account) => account.userName),
                  ].some((value) => value.toLowerCase().includes(text))
                )
                // 排序值相同时，后注册的用户在前
                .sort(
                  (a, b) => (sort.desc ? -1 : 1) * compare(a, b) || b.id - a.id
                )
              const count = (status: number) =>
                users.filter((x) => x.status === status).length
              const states: Segment[] = [
                { label: "正常", value: count(1), className: "bg-primary" },
                {
                  label: "待激活",
                  value: count(0),
                  className: "bg-attention",
                },
                {
                  label: "已封禁",
                  value: count(-1),
                  className: "bg-destructive",
                },
              ]
              const running: Segment[] = [
                {
                  label: "正在运行",
                  value: accounts.length - paused,
                  className: "bg-primary",
                },
                {
                  label: "已暂停",
                  value: paused,
                  className: "bg-destructive",
                },
              ]
              return (
                <>
                  <Figures
                    items={[
                      {
                        label: "用户总数",
                        value: users.length,
                        graphic: (
                          <SegmentBar segments={states} className="h-1.5" />
                        ),
                        detail: `正常 ${count(1)}，待激活 ${count(0)}，已封禁 ${count(-1)}`,
                      },
                      {
                        label: "今日活跃",
                        value: activeUsers(users, 1),
                        graphic: (
                          <Meter
                            value={activeUsers(users, 1)}
                            max={users.length}
                            label="今日活跃用户占比"
                          />
                        ),
                        detail: `7 天 ${activeUsers(users, 7)}，30 天 ${activeUsers(users, 30)}，90 天 ${activeUsers(users, 90)}`,
                      },
                      {
                        label: "运行账号",
                        value: accounts.length,
                        graphic: (
                          <SegmentBar segments={running} className="h-1.5" />
                        ),
                        detail: `正在运行 ${accounts.length - paused}，已暂停 ${paused}`,
                      },
                    ]}
                  />
                  <InputGroup className="h-9">
                    <InputGroupAddon>
                      <IconSearch />
                    </InputGroupAddon>
                    <InputGroupInput
                      type="search"
                      aria-label="搜索用户"
                      placeholder="搜索 UID、用户名或运行账号"
                      value={keyword}
                      onChange={(event) => setKeyword(event.target.value)}
                    />
                  </InputGroup>
                  {shown.length === 0 ? (
                    <Empty className="py-14">
                      <EmptyHeader>
                        <EmptyTitle>没有匹配的用户</EmptyTitle>
                      </EmptyHeader>
                    </Empty>
                  ) : (
                    <div className="-mx-2">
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
                                    className="-mx-2 px-2"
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
                                <span className="flex items-center gap-2.5">
                                  <Identicon id={user.id} />
                                  {user.name}
                                </span>
                              </TableCell>
                              <TableCell>
                                <UserStatusBadge status={user.status} />
                              </TableCell>
                              <TableCell className="tabular-nums">
                                <span className="flex items-center gap-2">
                                  {user.accounts.length} / {user.quota}
                                  {user.paused > 0 && (
                                    <Badge variant="destructive">
                                      {user.paused} 个暂停
                                    </Badge>
                                  )}
                                </span>
                              </TableCell>
                              <TableCell className="tabular-nums">
                                {formatTime(user.registeredAt)}
                              </TableCell>
                              <TableCell className="tabular-nums">
                                {formatTime(user.lastLoginAt)}
                              </TableCell>
                              <TableCell>
                                <Button variant="outline" size="sm" asChild>
                                  <Link to={`/admin/users/${user.id}`}>
                                    查看
                                  </Link>
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </>
              )
            }}
          </Loaded>
        )}
      </Loaded>
    </>
  )
}
