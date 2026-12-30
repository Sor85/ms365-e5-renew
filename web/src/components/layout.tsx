import type { ReactNode } from "react"
import {
  IconActivity,
  IconApps,
  IconBell,
  IconBrandAzure,
  IconBrandOffice,
  IconBrandOnedrive,
  IconCalendarDue,
  IconDeviceDesktop,
  IconExternalLink,
  IconHelpCircle,
  IconInfoCircle,
  IconLogout,
  IconMoon,
  IconSettings,
  IconShieldLock,
  IconSun,
  IconUserCircle,
  IconUserShield,
  IconUsers,
  IconVersions,
  type Icon,
} from "@tabler/icons-react"
import { Link, useLocation } from "react-router"
import { toast } from "sonner"

import { APP_NAME } from "@/components/common"
import { Identicon } from "@/components/graphics"
import { useTheme, type Theme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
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
import { useSend, type Session } from "@/lib/api"
import { useIdentityAction } from "@/lib/queries"
import { cn } from "@/lib/utils"

type SessionUser = NonNullable<Session["user"]>

const QUICK_LINKS: [string, string, Icon][] = [
  [
    "E5 订阅剩余天数",
    "https://developer.microsoft.com/zh-cn/microsoft-365/profile",
    IconCalendarDue,
  ],
  ["Office 365 主页", "https://www.office.com/?auth=2", IconBrandOffice],
  ["E5 管理员中心", "https://admin.microsoft.com", IconUserShield],
  ["Azure 主页", "https://portal.azure.com/#home", IconBrandAzure],
  [
    "Azure 应用注册",
    "https://portal.azure.com/#blade/Microsoft_AAD_RegisteredApps/ApplicationsListBlade",
    IconApps,
  ],
  ["双重验证设置", "https://entra.microsoft.com", IconShieldLock],
  [
    "OneDrive 存储设置",
    "https://admin.onedrive.com/?v=StorageSettings",
    IconBrandOnedrive,
  ],
]

export const Brand = () => (
  <Link
    to="/"
    className="flex items-center gap-2.5 rounded-md p-1 font-semibold tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
  >
    <img src="/favicon.svg" alt="" className="size-7" />
    <span className="truncate">{APP_NAME}</span>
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
  const active =
    to === "/"
      ? pathname === "/" || pathname.startsWith("/accounts")
      : pathname.startsWith(to)
  return (
    <Link
      to={to}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex flex-1 flex-col items-center gap-1 rounded-lg py-1.5 text-[0.6875rem] leading-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:flex-none md:flex-row md:gap-2.5 md:px-2.5 md:py-0 md:text-sm",
        active
          ? "font-medium text-primary md:bg-card md:text-foreground md:shadow-xs md:ring-1 md:ring-border"
          : "text-muted-foreground transition-colors hover:text-foreground"
      )}
    >
      <Icon
        className={cn("size-5.5 md:size-4.5", active && "text-primary")}
        stroke={1.75}
      />
      {label}
    </Link>
  )
}

function QuickLinks({ compact = false }: { compact?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size={compact ? "icon-lg" : "lg"}
          aria-label="快速链接"
          className={cn(
            !compact &&
              "justify-start gap-2.5 font-normal text-muted-foreground [&_svg]:size-4.5"
          )}
        >
          <IconExternalLink data-icon="inline-start" />
          {!compact && "快速链接"}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuGroup>
          {QUICK_LINKS.map(([label, url, Icon]) => (
            <DropdownMenuItem key={url} asChild>
              <a href={url} target="_blank" rel="noopener noreferrer">
                <Icon />
                {label}
              </a>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const HelpLink = ({ compact = false }: { compact?: boolean }) => (
  <Button
    variant="ghost"
    size={compact ? "icon-lg" : "lg"}
    className={cn(
      !compact &&
        "justify-start gap-2.5 font-normal text-muted-foreground [&_svg]:size-4.5"
    )}
    asChild
  >
    <Link to="/help" aria-label="使用帮助">
      <IconHelpCircle data-icon="inline-start" />
      {!compact && "使用帮助"}
    </Link>
  </Button>
)

function UserMenu({
  user,
  compact = false,
}: {
  user: SessionUser
  compact?: boolean
}) {
  const send = useSend()
  const { theme, setTheme } = useTheme()
  const logout = useIdentityAction(() => send("POST", "logout"))
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size={compact ? "icon-lg" : "lg"}
          aria-label={`账户菜单：${user.name}`}
          className={cn(!compact && "-ml-0.5 justify-start gap-2")}
        >
          <Identicon id={user.id} className="size-6" />
          {!compact && <span className="truncate">{user.name}</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuGroup>
          <DropdownMenuItem asChild>
            <Link to="/profile">
              <IconUserCircle />
              账户设置
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/about">
              <IconInfoCircle />
              关于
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

/** 内容面，切换页面时重建滚动区，回到顶部。 */
function Page({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return (
    <ScrollArea
      key={pathname}
      className="min-h-0 min-w-0 flex-1 bg-card md:mr-3 md:mb-3 md:rounded-2xl md:shadow-xs md:ring-1 md:ring-border"
    >
      <main className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-6 md:px-10 md:py-9">
        {children}
      </main>
    </ScrollArea>
  )
}

/** 宽屏时导航在左侧，窄屏时在底部。 */
export function AppLayout({
  user,
  children,
}: {
  user: SessionUser
  children: ReactNode
}) {
  return (
    <div className="flex h-svh flex-col text-sm leading-5 md:flex-row md:pt-3">
      <header className="flex h-13 shrink-0 items-center px-3 md:hidden">
        <div className="mr-auto min-w-0">
          <Brand />
        </div>
        <QuickLinks compact />
        <HelpLink compact />
        <UserMenu user={user} compact />
      </header>
      <aside className="order-last flex shrink-0 flex-col md:order-none md:w-54 md:px-3 md:pb-3">
        <div className="mb-5 hidden px-1.5 pt-1.5 md:block">
          <Brand />
        </div>
        <nav
          aria-label="主导航"
          className="flex border-t px-1 pb-[env(safe-area-inset-bottom)] md:flex-col md:gap-1 md:border-t-0 md:px-0"
        >
          <NavItem to="/" label="运行账号" icon={IconVersions} />
          <NavItem to="/notifications" label="通知渠道" icon={IconBell} />
          {user.isAdmin && (
            <>
              <span className="mt-5 mb-1 hidden px-2.5 text-xs text-muted-foreground md:block">
                管理
              </span>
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
            </>
          )}
        </nav>
        <div className="mt-auto hidden flex-col gap-1 md:flex">
          <QuickLinks />
          <HelpLink />
          <UserMenu user={user} />
        </div>
      </aside>
      <Page>{children}</Page>
    </div>
  )
}

/** 未登录时可查看的说明页面。 */
export const PublicLayout = ({ children }: { children: ReactNode }) => (
  <div className="flex h-svh flex-col text-sm leading-5 md:pl-3">
    <header className="flex h-14 shrink-0 items-center justify-between px-3">
      <Brand />
      <Button variant="outline" asChild>
        <Link to="/">登录</Link>
      </Button>
    </header>
    <Page>{children}</Page>
  </div>
)
