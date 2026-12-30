import * as React from "react"
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconCopy,
  IconEye,
  IconEyeOff,
  IconLayoutGrid,
  IconList,
} from "@tabler/icons-react"
import type { UseQueryResult } from "@tanstack/react-query"
import { Link } from "react-router"
import { toast } from "sonner"

import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useAction } from "@/lib/queries"
import { cn } from "@/lib/utils"

export const APP_NAME = "MS365 E5 Renew"

export const PageTitle = ({ children }: { children: string }) => (
  <title>{`${children} · ${APP_NAME}`}</title>
)

export function PageHeader({
  title,
  description,
  back,
  children,
}: {
  title: string
  description?: React.ReactNode
  back?: string
  children?: React.ReactNode
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <PageTitle>{title}</PageTitle>
      <div className="flex min-w-0 items-center gap-2">
        {back && (
          <Button variant="ghost" size="icon-sm" asChild>
            <Link to={back} aria-label="返回">
              <IconArrowLeft />
            </Link>
          </Button>
        )}
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl leading-8 font-semibold tracking-tight">
            {title}
          </h1>
          {description && (
            <p className="text-sm text-muted-foreground">{description}</p>
          )}
        </div>
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </header>
  )
}

/** 统一处理加载中和加载失败，成功后渲染内容。 */
export function Loaded<T>({
  query,
  children,
}: {
  query: UseQueryResult<T>
  children: (data: T) => React.ReactNode
}) {
  if (query.data !== undefined) return children(query.data)
  if (query.error) {
    return (
      <Alert variant="destructive">
        <IconAlertTriangle />
        <AlertTitle>加载失败</AlertTitle>
        <AlertDescription>{query.error.message}</AlertDescription>
        <AlertAction>
          <Button variant="outline" size="xs" onClick={() => query.refetch()}>
            重试
          </Button>
        </AlertAction>
      </Alert>
    )
  }
  return (
    <div className="flex flex-col gap-3" role="status" aria-label="加载中">
      <Skeleton className="h-44 w-full rounded-2xl" />
      <Skeleton className="h-28 w-full rounded-2xl" />
    </div>
  )
}

/** 可切换明文显示的密码输入框。Edge 自带的显示按钮会与此重复，需要隐藏。 */
function PasswordInput({
  label,
  ...props
}: React.ComponentProps<typeof Input> & { label: string }) {
  const [visible, setVisible] = React.useState(false)
  return (
    <InputGroup>
      <InputGroupInput
        className="[&::-ms-reveal]:hidden"
        {...props}
        type={visible ? "text" : "password"}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          size="icon-xs"
          aria-label={(visible ? "隐藏" : "显示") + label}
          disabled={props.disabled}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <IconEyeOff /> : <IconEye />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  )
}

export function TextField({
  label,
  error,
  description,
  id,
  ...props
}: React.ComponentProps<typeof Input> & {
  label: string
  error?: string
  description?: React.ReactNode
}) {
  const generated = React.useId()
  const inputId = id ?? generated
  const input = { id: inputId, "aria-invalid": !!error, ...props }
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
      {props.type === "password" ? (
        <PasswordInput label={label} {...input} />
      ) : (
        <Input {...input} />
      )}
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldError>{error}</FieldError>
    </Field>
  )
}

export function SubmitButton({
  pending,
  children,
  ...props
}: React.ComponentProps<typeof Button> & { pending: boolean }) {
  return (
    <Button type="submit" {...props} disabled={pending || props.disabled}>
      {pending && <Spinner data-icon="inline-start" />}
      {children}
    </Button>
  )
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <Alert variant="destructive">
      <IconAlertTriangle />
      <AlertTitle>{message}</AlertTitle>
    </Alert>
  )
}

/** 确认后执行，成功才关闭，失败时在对话框内显示原因。 */
export function ConfirmButton({
  title,
  description,
  confirm,
  action,
  onDone,
  children,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "title" | "action"> & {
  title: string
  description: React.ReactNode
  confirm: string
  action: () => Promise<unknown>
  onDone?: () => void
}) {
  const [open, setOpen] = React.useState(false)
  const run = useAction(action, () => {
    setOpen(false)
    onDone?.()
  })
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (run.isPending) return
        run.reset()
        setOpen(next)
      }}
    >
      <AlertDialogTrigger asChild>
        <Button {...props}>{children}</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <FormError message={run.error?.message ?? null} />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={run.isPending}>取消</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={run.isPending}
            onClick={(event) => {
              event.preventDefault()
              run.mutate()
            }}
          >
            {run.isPending && <Spinner data-icon="inline-start" />}
            {confirm}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** 页面中的一个分区，直接画在内容面上，不加边框。 */
export function Panel({
  title,
  description,
  action,
  className,
  children,
}: {
  title: string
  description?: React.ReactNode
  action?: React.ReactNode
  className?: string
  children?: React.ReactNode
}) {
  return (
    <section
      aria-label={title}
      className={cn("flex min-w-0 flex-col gap-4", className)}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-base leading-6 font-semibold">{title}</h2>
          {description && (
            <p className="text-muted-foreground">{description}</p>
          )}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

/** 一行关键数字，图形放在数字下方。 */
export const Figures = ({
  items,
}: {
  items: {
    label: string
    value: React.ReactNode
    detail?: React.ReactNode
    graphic?: React.ReactNode
  }[]
}) => (
  <dl className="grid grid-cols-2 gap-x-6 gap-y-6 md:auto-cols-fr md:grid-flow-col md:grid-cols-none md:gap-x-10">
    {items.map((x) => (
      <div key={x.label} className="flex min-w-0 flex-col gap-2">
        <dt className="text-muted-foreground">{x.label}</dt>
        <dd className="text-3xl leading-9 font-semibold tracking-tight">
          {x.value}
        </dd>
        {x.graphic && <dd>{x.graphic}</dd>}
        {x.detail && (
          <dd className="text-xs text-muted-foreground tabular-nums">
            {x.detail}
          </dd>
        )}
      </div>
    ))}
  </dl>
)

export type View = "chart" | "table"

/** 在图形和表格之间切换，两者显示同一份数据。 */
export const ViewSwitch = ({
  value,
  onChange,
}: {
  value: View
  onChange: (value: View) => void
}) => (
  <ToggleGroup
    type="single"
    variant="outline"
    size="sm"
    spacing={0}
    aria-label="显示方式"
    value={value}
    onValueChange={(next) => next && onChange(next as View)}
  >
    <ToggleGroupItem value="chart" aria-label="图形">
      <IconLayoutGrid />
    </ToggleGroupItem>
    <ToggleGroupItem value="table" aria-label="表格">
      <IconList />
    </ToggleGroupItem>
  </ToggleGroup>
)

/** 剪贴板接口只在 HTTPS 下可用，局域网 HTTP 访问时改为选中文本后复制。 */
export function CopyText({
  text,
  label,
  className,
}: {
  text: string
  label: string
  className?: string
}) {
  const ref = React.useRef<HTMLElement>(null)
  const copy = async () => {
    let done = false
    try {
      await navigator.clipboard.writeText(text)
      done = true
    } catch {
      const selection = window.getSelection()
      if (selection && ref.current) {
        selection.selectAllChildren(ref.current)
        done = document.execCommand("copy")
        selection.removeAllRanges()
      }
    }
    if (done) toast.success(`${label}已复制`)
    else toast.error("复制失败，需手动选择文本")
  }
  return (
    <span className="flex items-center gap-1.5">
      <code ref={ref} className={cn("font-mono wrap-anywhere", className)}>
        {text}
      </code>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`复制${label}`}
        onClick={copy}
      >
        <IconCopy />
      </Button>
    </span>
  )
}
