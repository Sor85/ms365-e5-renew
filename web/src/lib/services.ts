import {
  IconAddressBook,
  IconApi,
  IconBrandTeams,
  IconBulb,
  IconCalendarDollar,
  IconCalendarEvent,
  IconChecklist,
  IconFolder,
  IconLayoutKanban,
  IconMail,
  IconMailCog,
  IconMessageCircle,
  IconSitemap,
  IconUser,
  IconUsers,
  IconUsersGroup,
  IconWorld,
  type Icon,
} from "@tabler/icons-react"

const OTHER = "其他"

const SERVICES: Record<string, Icon> = {
  用户: IconUser,
  组: IconUsersGroup,
  日历: IconCalendarEvent,
  云通信: IconMessageCircle,
  "客户预订(预览版)": IconCalendarDollar,
  文件: IconFolder,
  邮件: IconMail,
  人员和工作场所智能: IconBulb,
  个人联系人: IconAddressBook,
  网站和列表: IconWorld,
  任务和计划: IconLayoutKanban,
  团队合作: IconBrandTeams,
  "预览版上(办事)": IconChecklist,
}

/** 权限名按第一段归类，如 Mail.Read 属于 Mail。 */
const PERMISSIONS: Record<string, Icon> = {
  BookingsAppointment: IconCalendarDollar,
  Calendars: IconCalendarEvent,
  Contacts: IconAddressBook,
  Directory: IconSitemap,
  Files: IconFolder,
  Group: IconUsersGroup,
  Mail: IconMail,
  MailboxSettings: IconMailCog,
  People: IconUsers,
  Presence: IconMessageCircle,
  Sites: IconWorld,
  Tasks: IconChecklist,
  User: IconUser,
}

export const serviceIcon = (name: string) => SERVICES[name] ?? IconApi

export const permissionIcon = (name: string) =>
  PERMISSIONS[name.split(".")[0]] ?? IconApi

/** 接口名形如“邮件.邮件.列出邮件”，第一段是所属服务，其余是接口。 */
export function splitApi(name: string) {
  const [service, ...rest] = name.split(".")
  return rest.length > 0 && service in SERVICES
    ? { service, label: rest.join(" · ") }
    : { service: OTHER, label: name }
}

/** 按服务归类，保持首次出现的顺序。 */
export function groupByService<T>(items: T[], name: (item: T) => string) {
  const groups = new Map<string, { label: string; item: T }[]>()
  for (const item of items) {
    const { service, label } = splitApi(name(item))
    const group = groups.get(service)
    if (group) group.push({ label, item })
    else groups.set(service, [{ label, item }])
  }
  return [...groups].map(([service, entries]) => ({ service, entries }))
}
