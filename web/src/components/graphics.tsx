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

export type Segment = { label: string; value: number; className: string }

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
      aria-label={segments.map((x) => `${x.label} ${x.value}`).join("，")}
      className={cn(
        "flex h-2 w-full gap-0.5 overflow-hidden rounded-full",
        visible.length === 0 && "bg-muted-foreground/15",
        className
      )}
    >
      {visible.map((x) => (
        <Hint key={x.label} text={`${x.label} ${x.value}`}>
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

const HUES = [264, 300, 200, 165, 340, 45]

/** 由 ID 生成的对称图案，同一用户始终相同。 */
export function Identicon({
  id,
  className,
}: {
  id: number
  className?: string
}) {
  let seed = Math.imul(id + 7, 2654435761) >>> 0
  const cells: ReactNode[] = []
  const hue = HUES[id % HUES.length]
  for (let y = 0; y < 5; y++)
    for (let x = 0; x < 3; x++) {
      seed = (Math.imul(seed ^ (seed >>> 13), 1597334677) + 91) >>> 0
      if (seed % 100 < 45 && !(x === 2 && y === 2)) continue
      for (const column of x === 2 ? [2] : [x, 4 - x])
        cells.push(
          <rect
            key={`${column}-${y}`}
            x={column + 1.5}
            y={y + 1.5}
            width={1.04}
            height={1.04}
          />
        )
    }
  return (
    <svg
      viewBox="0 0 8 8"
      aria-hidden
      className={cn("size-8 shrink-0 rounded-full", className)}
      style={{ color: `oklch(0.6 0.15 ${hue})` }}
    >
      <rect width="8" height="8" fill="currentColor" opacity="0.16" />
      <g fill="currentColor">{cells}</g>
    </svg>
  )
}
