import help from "@docs/help.md?raw"
import Markdown from "react-markdown"
import remarkGfm from "remark-gfm"

import { PageTitle } from "@/components/common"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

/** 内容来自 docs/help.md，修改文档后重新构建即可更新。 */
export default function HelpPage() {
  return (
    <article className="flex max-w-3xl flex-col gap-4 text-sm leading-relaxed">
      <PageTitle>使用帮助</PageTitle>
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="text-xl leading-7 font-semibold">{children}</h1>
          ),
          h2: ({ children }) => (
            <h2 className="mt-4 border-b pb-2 text-lg font-semibold">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mt-2 text-base font-medium">{children}</h3>
          ),
          ul: ({ children }) => (
            <ul className="flex list-disc flex-col gap-1.5 pl-5">{children}</ul>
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
  )
}
