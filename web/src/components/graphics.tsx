import type { ReactNode } from "react"

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import type { CallStats } from "@/lib/api"
import { cn } from "@/lib/utils"

/** 图形的状态色：正常、需要留意、异常、没有数据。 */
export type Tone = "normal" | "attention" | "danger" | "idle"

export const BACKGROUND: Record<Tone, string> = {
  normal: "bg-primary",
  attention: "bg-attention",
  danger: "bg-destructive",
  idle: "bg-muted-foreground",
}
const TRACK: Record<Tone, string> = {
  normal: "bg-primary/15",
  attention: "bg-attention/20",
  danger: "bg-destructive/15",
  idle: "bg-muted-foreground/15",
}

export const percent = (part: number, whole: number) =>
  whole > 0 ? Math.min(100, Math.max(0, (part / whole) * 100)) : 0

/** 给图形中的一个标记加上说明，悬停时显示。 */
export function Hint({
  text,
  children,
}: {
  text: ReactNode
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent sideOffset={6}>{text}</TooltipContent>
    </Tooltip>
  )
}

/** 细条量表，value 为 null 表示没有数据。 */
export function Meter({
  value,
  max,
  tone = "normal",
  label,
  className,
}: {
  value: number | null
  max: number
  tone?: Tone
  label: string
  className?: string
}) {
  const shown = value === null ? "idle" : tone
  return (
    <div
      role="img"
      aria-label={label}
      className={cn(
        "h-1.5 w-full overflow-hidden rounded-full",
        TRACK[shown],
        className
      )}
    >
      {value !== null && value > 0 && (
        <div
          className={cn(
            "h-full min-w-1.5 rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none",
            BACKGROUND[shown]
          )}
          style={{ width: `${percent(value, max)}%` }}
        />
      )}
    </div>
  )
}

export type Segment = {
  label: string
  value: number
  className: string
  /** 悬停和读屏的说明，默认为名称和数值。 */
  text?: string
}

const describe = (x: Segment) => x.text ?? `${x.label} ${x.value}`

/** 整体按比例分段，值为 0 的部分不画。 */
export function SegmentBar({
  segments,
  className,
}: {
  segments: Segment[]
  className?: string
}) {
  const visible = segments.filter((x) => x.value > 0)
  return (
    <div
      role="img"
      aria-label={segments.map(describe).join("，")}
      className={cn(
        "flex h-2 w-full gap-0.5 overflow-hidden rounded-full",
        visible.length === 0 && "bg-muted-foreground/15",
        className
      )}
    >
      {visible.map((x) => (
        <Hint key={x.label} text={describe(x)}>
          <span
            className={cn("h-full min-w-1.5", x.className)}
            style={{ flex: `${x.value} 0 0` }}
          />
        </Hint>
      ))}
    </div>
  )
}

export const callSegments = (stats: CallStats): Segment[] => [
  { label: "成功", value: stats.success, className: "bg-primary" },
  { label: "失败", value: stats.fail, className: "bg-destructive" },
]
