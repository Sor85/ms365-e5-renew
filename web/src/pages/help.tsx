import help from "@docs/help.md?raw"
import {
  IconAppWindow,
  IconArrowsSplit2,
  IconClock,
  IconHelpCircle,
  IconKey,
  IconVersions,
  type Icon,
} from "@tabler/icons-react"
import Markdown from "react-markdown"
import remarkGfm from "remark-gfm"

import { PageTitle } from "@/components/common"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

const ICONS: [string, Icon][] = [
  ["调用方式", IconArrowsSplit2],
  ["注册", IconAppWindow],
  ["权限", IconKey],
  ["运行账号", IconVersions],
  ["调度", IconClock],
]

/** 目录取自文档的二级标题。 */
const SECTIONS = [...help.matchAll(/^## (.+)$/gm)].map(
  ([, title]): [string, Icon] => [
    title,
    ICONS.find(([word]) => title.includes(word))?.[1] ?? IconHelpCircle,
  ]
)

/** 内容来自 docs/help.md，修改文档后重新构建即可更新。 */
export default function HelpPage() {
  return (
    <div className="flex items-start gap-12">
      <PageTitle>使用帮助</PageTitle>
      <article className="flex max-w-3xl min-w-0 flex-1 flex-col gap-4 leading-relaxed">
        <Markdown
          remarkPlugins={[remarkGfm]}
          components={{
            h1: ({ children }) => (
              <h1 className="text-2xl leading-8 font-semibold tracking-tight">
                {children}
              </h1>
            ),
            h2: ({ children }) => (
              <h2
                id={String(children)}
                className="mt-4 scroll-mt-6 border-b pb-2 text-lg font-semibold"
              >
                {children}
              </h2>
            ),
            h3: ({ children }) => (
              <h3 className="mt-2 text-base font-medium">{children}</h3>
            ),
            ul: ({ children }) => (
              <ul className="flex list-disc flex-col gap-1.5 pl-5">
                {children}
              </ul>
            ),
            ol: ({ children }) => (
              <ol className="flex list-decimal flex-col gap-1.5 pl-5">
                {children}
              </ol>
            ),
            a: ({ href, children }) => (
              <a
                className="text-primary underline underline-offset-4"
                href={href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {children}
              </a>
            ),
            code: ({ children }) => (
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em] wrap-anywhere">
                {children}
              </code>
            ),
            table: ({ children }) => <Table>{children}</Table>,
            thead: ({ children }) => <TableHeader>{children}</TableHeader>,
            tbody: ({ children }) => <TableBody>{children}</TableBody>,
            tr: ({ children }) => <TableRow>{children}</TableRow>,
            th: ({ children }) => <TableHead>{children}</TableHead>,
            td: ({ children }) => (
              <TableCell className="whitespace-normal">{children}</TableCell>
            ),
          }}
        >
          {help}
        </Markdown>
      </article>
      <nav
        aria-label="目录"
        className="sticky top-4 hidden w-56 shrink-0 flex-col items-start gap-1 lg:flex"
      >
        {SECTIONS.map(([title, Icon]) => (
          <Button
            key={title}
            variant="ghost"
            className="max-w-full"
            onClick={() =>
              document.getElementById(title)?.scrollIntoView({ block: "start" })
            }
          >
            <Icon data-icon="inline-start" />
            <span className="truncate">{title}</span>
          </Button>
        ))}
      </nav>
    </div>
  )
}
