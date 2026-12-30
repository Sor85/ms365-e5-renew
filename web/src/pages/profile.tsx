import { useState } from "react"
import { toast } from "sonner"

import {
  ConfirmButton,
  FormError,
  Loaded,
  PageHeader,
  Panel,
  SubmitButton,
  TextField,
} from "@/components/common"
import { ChangePasswordCard } from "@/components/password-form"
import { FieldGroup } from "@/components/ui/field"
import { UserSummary } from "@/components/user-status"
import { useSend, type Profile, type User } from "@/lib/api"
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
            <UserSummary user={user} />
            <div className="grid items-start gap-x-14 gap-y-10 lg:grid-cols-2">
              <Panel title="基本信息">
                <ProfileForm user={user} />
              </Panel>
              <ChangePasswordCard managed={user.passwordManaged} />
              {!user.isAdmin && (
                <Panel
                  title="注销账户"
                  description="永久删除本站账户、运行账号和通知渠道。"
                >
                  <ConfirmButton
                    className="self-start"
                    variant="destructive"
                    title="注销账户"
                    description="本站账户、运行账号和通知渠道将被永久删除，所有登录会话立即失效。"
                    confirm="注销"
                    action={() => send("DELETE", "profile")}
                  >
                    注销账户
                  </ConfirmButton>
                </Panel>
              )}
            </div>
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
