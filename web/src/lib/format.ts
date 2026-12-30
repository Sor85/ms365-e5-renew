const dateTime = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
})

export const formatTime = (value: string | null) =>
  value ? dateTime.format(new Date(value)) : "—"

const day = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
})

export const formatDay = (value: string | null) =>
  value ? day.format(new Date(value)) : "—"

/** 日期范围，同一年时后一个日期省略年份。 */
export function formatRange(from: string, to: string) {
  const [a, b] = [formatDay(from), formatDay(to)]
  if (a === b) return a
  return `${a} 至 ${a.slice(0, 4) === b.slice(0, 4) ? b.slice(5) : b}`
}

export function formatDuration(seconds: number) {
  const total = Math.max(0, Math.floor(seconds))
  const days = Math.floor(total / 86400)
  const clock = [
    Math.floor(total / 3600) % 24,
    Math.floor(total / 60) % 60,
    total % 60,
  ]
    .map((x) => String(x).padStart(2, "0"))
    .join(":")
  return days > 0 ? `${days} 天 ${clock}` : clock
}

/** 倒计时，不足一小时时只显示分和秒。 */
export function formatCountdown(seconds: number) {
  if (seconds >= 86400) return `${Math.floor(seconds / 86400)} 天`
  const text = formatDuration(seconds)
  return text.startsWith("00:") ? text.slice(3) : text
}

const number = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1 })

export function formatBytes(bytes: number) {
  const units = ["B", "KB", "MB", "GB", "TB", "PB"]
  let value = Math.max(0, bytes)
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${number.format(value)} ${units[unit]}`
}

/** 供数字输入框使用，非整数交给服务端返回校验错误。 */
export const toInteger = (value: string) =>
  /^\d+$/.test(value) ? Number(value) : 0
