import { useState } from "react"
import { IconBan, IconLockOpen, IconTrash } from "@tabler/icons-react"
import { useNavigate, useParams } from "react-router"
import { toast } from "sonner"

import { AccountTimeline } from "@/components/account"
import {
  ConfirmButton,
  FormError,
  Loaded,
  PageHeader,
  Panel,
  SubmitButton,
  TextField,
} from "@/components/common"
import { ChangePasswordCard, PasswordForm } from "@/components/password-form"
import { FieldGroup } from "@/components/ui/field"
import { UserSummary } from "@/components/user-status"
import { useSend, type Account, type Profile, type User } from "@/lib/api"
import { toInteger } from "@/lib/format"
import { fieldErrors, formError, useAction, useApi } from "@/lib/queries"

export function UserPage() {
  const send = useSend()
  const { id } = useParams()
  const navigate = useNavigate()
  const query = useApi<{ user: User; accounts: Account[] }>(`admin/users/${id}`)
  const user = query.data?.user
  return (
    <>
      <PageHeader title="用户详情" description={user?.name} back="/admin/users">
        {user && !user.isAdmin && (
          <>
            {user.status === -1 ? (
              <ConfirmButton
                variant="outline"
                title="解封账户"
                description="解封后该用户可以重新登录，需要再次激活账户。"
                confirm="解封"
                action={() => send("POST", `admin/users/${id}/unblock`)}
                onDone={() => toast.success("账户已解封")}
              >
                <IconLockOpen data-icon="inline-start" />
                解封账户
              </ConfirmButton>
            ) : (
              <ConfirmButton
                variant="outline"
                title="封禁账户"
                description="该用户将无法登录，其在本站的所有运行账号和通知渠道会被删除。"
                confirm="封禁"
                action={() => send("POST", `admin/users/${id}/block`)}
                onDone={() => toast.success("账户已封禁")}
              >
                <IconBan data-icon="inline-start" />
                封禁账户
              </ConfirmButton>
            )}
            <ConfirmButton
              variant="destructive"
              title="删除用户数据"
              description="该用户在本站的所有关联信息会被删除，但不能阻止其再次注册。拉黑用户需使用封禁操作。"
              confirm="删除"
              action={() => send("DELETE", `admin/users/${id}`)}
              onDone={() => {
                toast.success("用户数据已删除")
                navigate("/admin/users", { replace: true })
              }}
            >
              <IconTrash data-icon="inline-start" />
              删除数据
            </ConfirmButton>
          </>
        )}
      </PageHeader>
      <Loaded query={query}>
        {({ user, accounts }) => (
          <>
            <UserSummary user={user} used={accounts.length} />
            {accounts.length > 0 && (
              <section aria-label="运行账号" className="flex flex-col gap-5">
                <h2 className="text-base leading-6 font-semibold">运行账号</h2>
                <AccountTimeline accounts={accounts} />
              </section>
            )}
            <div className="grid items-start gap-x-14 gap-y-10 lg:grid-cols-2">
              <Panel title="用户名和配额">
                <UserForm key={user.id} user={user} />
              </Panel>
              {user.isAdmin ? (
                <OwnPassword />
              ) : (
                <Panel
                  title="重置密码"
                  description="为该用户设置新密码，该用户在所有设备上的登录会失效。"
                >
                  <PasswordForm
                    key={user.id}
                    path={`admin/users/${user.id}/password`}
                    submit="重置密码"
                    done="密码已重置"
                  />
                </Panel>
              )}
            </div>
          </>
        )}
      </Loaded>
    </>
  )
}

/** 站点只有一个管理员，管理员的详情页就是当前登录账户。 */
function OwnPassword() {
  const query = useApi<Profile>("profile")
  return (
    <Loaded query={query}>
      {(profile) => <ChangePasswordCard managed={profile.passwordManaged} />}
    </Loaded>
  )
}

function UserForm({ user }: { user: User }) {
  const send = useSend()
  const [name, setName] = useState(user.name)
  const [quota, setQuota] = useState(String(user.quota))
  const save = useAction(
    () =>
      send("PUT", `admin/users/${user.id}`, {
        name,
        quota: toInteger(quota),
      }),
    () => toast.success("用户信息已保存")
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
        <TextField
          label="账户配额"
          type="number"
          min={1}
          max={999}
          required
          value={quota}
          onChange={(event) => setQuota(event.target.value)}
          error={errors.quota}
        />
        <FormError message={formError(save.error)} />
        <SubmitButton className="self-start" pending={save.isPending}>
          保存修改
        </SubmitButton>
      </FieldGroup>
    </form>
  )
}
