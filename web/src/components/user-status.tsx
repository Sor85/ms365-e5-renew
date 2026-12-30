import type { ReactNode } from "react"
import {
  IconBan,
  IconCircleCheck,
  IconHourglass,
  IconUserShield,
} from "@tabler/icons-react"

import { Identicon, Meter } from "@/components/graphics"
import { Badge } from "@/components/ui/badge"
import type { User } from "@/lib/api"
import { formatTime } from "@/lib/format"

export function UserStatusBadge({ status }: { status: number }) {
  if (status === 1)
    return (
      <Badge variant="success">
        <IconCircleCheck data-icon="inline-start" />
        正常
      </Badge>
    )
  if (status === 0)
    return (
      <Badge variant="warning">
        <IconHourglass data-icon="inline-start" />
        待激活
      </Badge>
    )
  return (
    <Badge variant="destructive">
      <IconBan data-icon="inline-start" />
      已封禁
    </Badge>
  )
}

/** 用户名片，used 为已添加的运行账号数，未提供时只显示配额。 */
export function UserSummary({ user, used }: { user: User; used?: number }) {
  const facts: [string, ReactNode][] = [
    ["注册时间", formatTime(user.registeredAt)],
    ["最近一次登录时间", formatTime(user.lastLoginAt)],
  ]
  return (
    <div className="flex flex-col gap-6 border-b pb-8 md:flex-row md:items-center md:gap-10">
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <Identicon id={user.id} className="size-16" />
        <div className="flex min-w-0 flex-col items-start gap-1.5">
          <span className="text-xl leading-7 font-semibold tracking-tight wrap-anywhere">
            {user.name}
          </span>
          <span className="flex flex-wrap gap-1.5">
            <Badge variant="outline">UID {user.id}</Badge>
            <UserStatusBadge status={user.status} />
            {user.isAdmin && (
              <Badge variant="outline">
                <IconUserShield data-icon="inline-start" />
                管理员
              </Badge>
            )}
          </span>
        </div>
      </div>
      <dl className="flex flex-wrap gap-x-10 gap-y-3">
        {facts.map(([label, value]) => (
          <div key={label} className="flex items-center gap-2.5">
            <div>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="tabular-nums">{value}</dd>
            </div>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-2 md:w-40">
        <span className="flex items-baseline justify-between">
          <span className="text-xs text-muted-foreground">账户配额</span>
          <span className="font-semibold tabular-nums">
            {used === undefined ? user.quota : `${used} / ${user.quota}`}
          </span>
        </span>
        {used !== undefined && (
          <Meter
            value={used}
            max={user.quota}
            label={`配额已使用 ${used} / ${user.quota}`}
          />
        )}
      </div>
    </div>
  )
}
