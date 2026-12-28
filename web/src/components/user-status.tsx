import { Badge } from "@/components/ui/badge"

export function UserStatusBadge({ status }: { status: number }) {
  if (status === 1) return <Badge variant="success">正常</Badge>
  if (status === 0) return <Badge variant="warning">待激活</Badge>
  return <Badge variant="destructive">已封禁</Badge>
}
