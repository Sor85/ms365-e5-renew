import { useState } from "react"
import { toast } from "sonner"

import {
  FormError,
  Loaded,
  PageHeader,
  Panel,
  SubmitButton,
  TextField,
} from "@/components/common"
import { Badge } from "@/components/ui/badge"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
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
        {(settings) => <SettingsForm settings={settings} />}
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
      <div className="grid gap-x-14 gap-y-10 lg:grid-cols-2">
        <Panel
          title="注册"
          action={
            <Badge variant={allowRegister ? "success" : "outline"}>
              {allowRegister ? "已开启" : "已关闭"}
            </Badge>
          }
        >
          <Field orientation="horizontal">
            <Switch
              id="allow-register"
              checked={allowRegister}
              onCheckedChange={setAllowRegister}
            />
            <FieldLabel htmlFor="allow-register">开启站点注册通道</FieldLabel>
          </Field>
        </Panel>
        <Panel title="配额">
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
        </Panel>
        <Panel title="自动恢复">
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
        </Panel>
        <Panel title="公告">
          <Field className="flex-1">
            <FieldLabel htmlFor="notice">公告内容</FieldLabel>
            <Textarea
              id="notice"
              className="min-h-28 flex-1"
              value={notice}
              onChange={(event) => setNotice(event.target.value)}
            />
            <FieldDescription>
              显示在所有用户的运行账号页面，留空则不显示。
            </FieldDescription>
          </Field>
        </Panel>
        <div className="flex flex-col gap-4 lg:col-span-2">
          <FormError message={formError(save.error)} />
          <SubmitButton
            size="lg"
            className="self-start"
            pending={save.isPending}
          >
            保存设置
          </SubmitButton>
        </div>
      </div>
    </form>
  )
}
