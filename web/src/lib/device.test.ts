import { test, expect, vi } from "vitest"
import { pollDevice } from "./device"
test("设备授权轮询在断网和临时错误后恢复", async () => {
  vi.useFakeTimers()
  const finish = vi.fn()
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockRejectedValueOnce(new Error())
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ ticket: "same", status: "ready" }))
  )
  const stop = pollDevice("same", finish)
  try {
    await vi.advanceTimersByTimeAsync(21000)
    expect(finish).toHaveBeenCalledExactlyOnceWith("ready")
  } finally {
    stop()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})
