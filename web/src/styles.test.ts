import { expect, test } from "vitest"

const sources = import.meta.glob<string>(
  ["./**/*.{ts,tsx,css}", "!./**/*.test.*"],
  {
    query: "?raw",
    import: "default",
    eager: true,
  }
)
const all = Object.values(sources).join("\n")

test("滚动条样式只有一处定义", () => {
  expect(all).not.toContain("::-webkit-scrollbar")
  expect(all.match(/scrollbar-color:/g)).toHaveLength(1)
})
