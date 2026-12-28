import type { ReactNode } from "react"
import {
  IconActivity,
  IconBell,
  IconChevronDown,
  IconDeviceDesktop,
  IconExternalLink,
  IconHelpCircle,
  IconInfoCircle,
  IconLink,
  IconLogout,
  IconMoon,
  IconSelector,
  IconServer2,
  IconSettings,
  IconSun,
  IconUserCircle,
  IconUsers,
  IconWorld,
  type Icon,
} from "@tabler/icons-react"
import { Link, useLocation } from "react-router"
import { toast } from "sonner"

import { APP_NAME } from "@/components/common"
import { useTheme, type Theme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"
import { TooltipProvider } from "@/components/ui/tooltip"
import { useSend, type Session } from "@/lib/api"
import { useIdentityAction } from "@/lib/queries"

type SessionUser = NonNullable<Session["user"]>

const QUICK_LINKS = [
  [
    "E5 订阅剩余天数",
    "https://developer.microsoft.com/zh-cn/microsoft-365/profile",
  ],
  ["Office 365 主页", "https://www.office.com/?auth=2"],
  ["E5 管理员中心", "https://admin.microsoft.com"],
  ["Azure 主页", "https://portal.azure.com/#home"],
  [
    "Azure 应用注册",
    "https://portal.azure.com/#blade/Microsoft_AAD_RegisteredApps/ApplicationsListBlade",
  ],
  ["双重验证设置", "https://entra.microsoft.com"],
  ["OneDrive 存储设置", "https://admin.onedrive.com/?v=StorageSettings"],
] as const

export const Brand = () => (
  <Link
    to="/"
    className="flex items-center gap-2 rounded-md p-1 font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
  >
    <img src="/favicon.svg" alt="" className="size-6" />
    {APP_NAME}
  </Link>
)

function NavItem({
  to,
  label,
  icon: Icon,
}: {
  to: string
  label: string
  icon: Icon
}) {
  const { pathname } = useLocation()
  const { setOpenMobile } = useSidebar()
  const active =
    to === "/"
      ? pathname === "/" || pathname.startsWith("/accounts")
      : pathname.startsWith(to)
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={active}>
        <Link
          to={to}
          aria-current={active ? "page" : undefined}
          onClick={() => setOpenMobile(false)}
        >
          <Icon />
          <span>{label}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

const QuickLinks = () => (
  <Collapsible asChild>
    <SidebarMenuItem>
      <CollapsibleTrigger asChild>
        <SidebarMenuButton className="group/links">
          <IconLink />
          <span>快速链接</span>
          <IconChevronDown className="ml-auto transition-transform duration-200 group-data-open/links:rotate-180 motion-reduce:transition-none" />
        </SidebarMenuButton>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <SidebarMenuSub>
          {QUICK_LINKS.map(([label, url]) => (
            <SidebarMenuSubItem key={url}>
              <SidebarMenuSubButton asChild>
                <a href={url} target="_blank" rel="noopener noreferrer">
                  <span>{label}</span>
                  <IconExternalLink className="ml-auto" />
                </a>
              </SidebarMenuSubButton>
            </SidebarMenuSubItem>
          ))}
        </SidebarMenuSub>
      </CollapsibleContent>
    </SidebarMenuItem>
  </Collapsible>
)

function UserMenu({ user }: { user: SessionUser }) {
  const send = useSend()
  const { theme, setTheme } = useTheme()
  const { setOpenMobile } = useSidebar()
  const logout = useIdentityAction(() => send("POST", "logout"))
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton>
          <IconUserCircle />
          <span className="truncate">{user.name}</span>
          <IconSelector className="ml-auto" />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top">
        <DropdownMenuGroup>
          <DropdownMenuItem asChild>
            <Link to="/profile" onClick={() => setOpenMobile(false)}>
              <IconUserCircle />
              账户设置
            </Link>
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>外观</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={theme}
          onValueChange={(value) => setTheme(value as Theme)}
        >
          <DropdownMenuRadioItem value="light">
            <IconSun />
            浅色
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">
            <IconMoon />
            深色
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">
            <IconDeviceDesktop />
            跟随系统
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem
            onSelect={() =>
              logout.mutate(undefined, {
                onError: (error) => toast.error(error.message),
              })
            }
          >
            <IconLogout />
            退出登录
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AppLayout({
  user,
  children,
}: {
  user: SessionUser
  children: ReactNode
}) {
  const { pathname } = useLocation()
  return (
    <TooltipProvider>
      <SidebarProvider className="h-svh">
        <Sidebar>
          <SidebarHeader>
            <Brand />
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  <NavItem to="/" label="运行账号" icon={IconServer2} />
                  <NavItem
                    to="/notifications"
                    label="通知渠道"
                    icon={IconBell}
                  />
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
            {user.isAdmin && (
              <SidebarGroup>
                <SidebarGroupLabel>管理</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    <NavItem
                      to="/admin/accounts"
                      label="全站账号"
                      icon={IconWorld}
                    />
                    <NavItem to="/admin/users" label="用户" icon={IconUsers} />
                    <NavItem
                      to="/admin/monitor"
                      label="系统监视"
                      icon={IconActivity}
                    />
                    <NavItem
                      to="/admin/system"
                      label="系统设置"
                      icon={IconSettings}
                    />
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            )}
            <SidebarGroup>
              <SidebarGroupLabel>其他</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  <QuickLinks />
                  <NavItem to="/help" label="使用帮助" icon={IconHelpCircle} />
                  <NavItem to="/about" label="关于" icon={IconInfoCircle} />
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter>
            <SidebarMenu>
              <SidebarMenuItem>
                <UserMenu user={user} />
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarFooter>
        </Sidebar>
        <SidebarInset className="h-svh min-w-0">
          <div className="flex h-12 shrink-0 items-center border-b px-3">
            <SidebarTrigger />
          </div>
          {/* 切换页面时重建滚动区，回到顶部 */}
          <ScrollArea key={pathname} className="min-h-0 flex-1">
            <div className="mx-auto flex max-w-5xl flex-col gap-6 p-4 md:p-6">
              {children}
            </div>
          </ScrollArea>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  )
}

/** 未登录时可查看的说明页面。 */
export const PublicLayout = ({ children }: { children: ReactNode }) => (
  <div className="flex h-svh flex-col">
    <div className="flex h-12 shrink-0 items-center justify-between border-b px-3">
      <Brand />
      <Button variant="outline" size="sm" asChild>
        <Link to="/">登录</Link>
      </Button>
    </div>
    <ScrollArea className="min-h-0 flex-1">
      <div className="mx-auto flex max-w-5xl flex-col gap-6 p-4 md:p-6">
        {children}
      </div>
    </ScrollArea>
  </div>
)
