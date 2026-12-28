import { useState } from "react"
import { toast } from "sonner"

import { FormError, SubmitButton, TextField } from "@/components/common"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { FieldGroup } from "@/components/ui/field"
import { useSend } from "@/lib/api"
import { formError, useAction, useSession } from "@/lib/queries"

const EMPTY = { currentPassword: "", password: "", confirmPassword: "" }

/** 修改自己的密码需要当前密码，管理员重置其他用户的密码时不需要。 */
export function PasswordForm({
  path,
  requireCurrent = false,
  submit,
  done,
}: {
  path: string
  requireCurrent?: boolean
  submit: string
  done: string
}) {
  const send = useSend()
  const min = useSession().data?.minPasswordLength ?? 8
  const [values, setValues] = useState(EMPTY)
  const { currentPassword, password, confirmPassword } = values
  const save = useAction(
    () =>
      send("PUT", path, {
        ...(requireCurrent && { currentPassword }),
        password,
        confirmPassword,
      }),
    () => {
      setValues(EMPTY)
      toast.success(done)
    }
  )
  const mismatch = confirmPassword !== "" && confirmPassword !== password
  const field = (key: keyof typeof EMPTY) => ({
    type: "password",
    required: true,
    value: values[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
      setValues((old) => ({ ...old, [key]: event.target.value })),
  })
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
    >
      <FieldGroup>
        {requireCurrent && (
          <TextField
            label="当前密码"
            autoComplete="current-password"
            {...field("currentPassword")}
          />
        )}
        <TextField
          label="新密码"
          autoComplete="new-password"
          minLength={min}
          description={`长度至少 ${min} 个字符。`}
          {...field("password")}
        />
        <TextField
          label="确认新密码"
          autoComplete="new-password"
          minLength={min}
          error={mismatch ? "两次输入的密码不一致" : undefined}
          {...field("confirmPassword")}
        />
        <FormError message={formError(save.error)} />
        <SubmitButton
          className="self-start"
          pending={save.isPending}
          disabled={mismatch}
        >
          {submit}
        </SubmitButton>
      </FieldGroup>
    </form>
  )
}

/** 修改当前登录账户的密码，用于账户设置和管理员自己的用户详情。 */
export function ChangePasswordCard({ managed }: { managed: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>修改密码</h2>
        </CardTitle>
        <CardDescription>
          {managed
            ? "管理员密码由环境变量 ADMIN_PASSWORD 管理，修改该变量并重启服务后生效。"
            : "修改后，本账户在其他设备上的登录会失效。"}
        </CardDescription>
      </CardHeader>
      {!managed && (
        <CardContent>
          <PasswordForm
            path="profile/password"
            requireCurrent
            submit="修改密码"
            done="密码已修改"
          />
        </CardContent>
      )}
    </Card>
  )
}
