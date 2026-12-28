import * as React from "react"
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconEye,
  IconEyeOff,
} from "@tabler/icons-react"
import type { UseQueryResult } from "@tanstack/react-query"
import { Link } from "react-router"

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
import { Card, CardContent } from "@/components/ui/card"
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
import { useAction } from "@/lib/queries"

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
    <header className="flex flex-wrap items-start justify-between gap-3">
      <PageTitle>{title}</PageTitle>
      <div className="flex min-w-0 items-start gap-2">
        {back && (
          <Button variant="ghost" size="icon-sm" asChild>
            <Link to={back} aria-label="返回">
              <IconArrowLeft />
            </Link>
          </Button>
        )}
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-xl leading-7 font-semibold">{title}</h1>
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
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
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

export function StatTile({
  label,
  value,
  detail,
}: {
  label: string
  value: React.ReactNode
  detail?: React.ReactNode
}) {
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-1">
        <span className="text-muted-foreground">{label}</span>
        <span className="text-2xl font-semibold tabular-nums">{value}</span>
        {detail && (
          <span className="text-xs text-muted-foreground tabular-nums">
            {detail}
          </span>
        )}
      </CardContent>
    </Card>
  )
}

export function Details({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label} className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-sm wrap-anywhere tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
