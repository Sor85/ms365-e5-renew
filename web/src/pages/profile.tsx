import { useState } from "react"
import { toast } from "sonner"

import {
  ConfirmButton,
  Details,
  FormError,
  Loaded,
  PageHeader,
  SubmitButton,
  TextField,
} from "@/components/common"
import { ChangePasswordCard } from "@/components/password-form"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { FieldGroup } from "@/components/ui/field"
import { useSend, type Profile, type User } from "@/lib/api"
import { formatTime } from "@/lib/format"
import { fieldErrors, formError, useAction, useApi } from "@/lib/queries"

export function ProfilePage() {
  const send = useSend()
  const query = useApi<Profile>("profile")
  return (
    <>
      <PageHeader title="账户设置" />
      <Loaded query={query}>
        {(user) => (
          <>
            <Card>
              <CardContent className="flex flex-col gap-6">
                <Details
                  items={[
                    ["本站 UID", user.id],
                    ["账户配额", user.quota],
                    ["注册时间", formatTime(user.registeredAt)],
                    ["最近一次登录时间", formatTime(user.lastLoginAt)],
                  ]}
                />
                <ProfileForm user={user} />
              </CardContent>
            </Card>
            <ChangePasswordCard managed={user.passwordManaged} />
            {!user.isAdmin && (
              <Card>
                <CardHeader>
                  <CardTitle>
                    <h2>注销账户</h2>
                  </CardTitle>
                  <CardDescription>
                    永久删除本站账户、运行账号和通知渠道。
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ConfirmButton
                    variant="destructive"
                    title="注销账户"
                    description="本站账户、运行账号和通知渠道将被永久删除，所有登录会话立即失效。"
                    confirm="注销"
                    action={() => send("DELETE", "profile")}
                  >
                    注销账户
                  </ConfirmButton>
                </CardContent>
              </Card>
            )}
          </>
        )}
      </Loaded>
    </>
  )
}

function ProfileForm({ user }: { user: User }) {
  const send = useSend()
  const [name, setName] = useState(user.name)
  const save = useAction(
    () => send("PUT", "profile", { name }),
    () => toast.success("账户设置已保存")
  )
  const errors = fieldErrors(save.error)
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
    >
      <FieldGroup>
        <TextField
          label="用户名"
          maxLength={32}
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
          description="4-32 位，可使用字母、数字、_ 和 -。"
          error={errors.name}
        />
        <FormError message={formError(save.error)} />
        <SubmitButton className="self-start" pending={save.isPending}>
          保存修改
        </SubmitButton>
      </FieldGroup>
    </form>
  )
}
