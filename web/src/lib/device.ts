import { ApiError, get } from "./api"

export function pollDevice(
  ticket: string,
  finish: (state: "ready" | "failed") => void
) {
  let stopped = false
  let delay = 3000
  const deadline = Date.now() + 15 * 60_000
  let timer = setTimeout(check, delay)
  async function check() {
    if (stopped) return
    if (Date.now() >= deadline) return finish("failed")
    try {
      const state = await get<{
        ticket: string
        status: "pending" | "failed" | "ready"
      }>("accounts/device")
      if (stopped) return
      if (state.ticket !== ticket) return finish("failed")
      if (state.status !== "pending") return finish(state.status)
      delay = 3000
    } catch (error) {
      if (stopped) return
      if (
        error instanceof ApiError &&
        error.status >= 400 &&
        error.status < 500 &&
        ![408, 429].includes(error.status)
      )
        return finish("failed")
      delay = Math.min(delay * 2, 30000)
    }
    timer = setTimeout(check, delay)
  }
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}
