import { useState } from "react"
import { toast } from "sonner"

import {
  FormError,
  Loaded,
  PageHeader,
  SubmitButton,
  TextField,
} from "@/components/common"
import { Card, CardContent } from "@/components/ui/card"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useSend, type SystemSettings } from "@/lib/api"
import { toInteger } from "@/lib/format"
import { fieldErrors, formError, useAction, useApi } from "@/lib/queries"

export function SystemPage() {
  const query = useApi<SystemSettings>("admin/system", 5_000)
  return (
    <>
      <PageHeader
        title="系统设置"
        description="设置保存至数据库，服务重启后仍然生效。"
      />
      <Loaded query={query}>
        {(settings) => (
          <Card>
            <CardContent>
              <SettingsForm settings={settings} />
            </CardContent>
          </Card>
        )}
      </Loaded>
    </>
  )
}

function SettingsForm({ settings }: { settings: SystemSettings }) {
  const send = useSend()
  const [allowRegister, setAllowRegister] = useState(settings.allowRegister)
  const [notice, setNotice] = useState(settings.notice ?? "")
  const [defaultQuota, setDefaultQuota] = useState(
    String(settings.defaultQuota)
  )
  const [interval, setInterval] = useState(String(settings.autoResumeInterval))
  const save = useAction(
    () =>
      send("PUT", "admin/system", {
        allowRegister,
        notice,
        defaultQuota: toInteger(defaultQuota),
        autoResumeInterval: toInteger(interval),
      }),
    () => toast.success("系统设置已保存")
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
        <Field orientation="horizontal">
          <Switch
            id="allow-register"
            checked={allowRegister}
            onCheckedChange={setAllowRegister}
          />
          <FieldLabel htmlFor="allow-register">开启站点注册通道</FieldLabel>
        </Field>
        <Field>
          <FieldLabel htmlFor="notice">公告</FieldLabel>
          <Textarea
            id="notice"
            value={notice}
            onChange={(event) => setNotice(event.target.value)}
          />
        </Field>
        <TextField
          label="新用户默认配额"
          type="number"
          min={1}
          max={999}
          required
          value={defaultQuota}
          onChange={(event) => setDefaultQuota(event.target.value)}
          error={errors.defaultQuota}
        />
        <TextField
          label="暂停账号自动恢复间隔（天）"
          description="到达间隔后，已运行过的暂停账号自动恢复调用，最短 30 天。"
          type="number"
          min={30}
          max={999}
          required
          value={interval}
          onChange={(event) => setInterval(event.target.value)}
          error={errors.autoResumeInterval}
        />
        <FormError message={formError(save.error)} />
        <SubmitButton className="self-start" pending={save.isPending}>
          保存设置
        </SubmitButton>
      </FieldGroup>
    </form>
  )
}
