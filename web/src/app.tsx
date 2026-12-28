import { lazy, Suspense, type ReactNode } from "react"
import { Link, Navigate, Route, Routes, useLocation } from "react-router"

import { AppLayout, PublicLayout } from "@/components/layout"
import { Loaded, PageHeader } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { SessionToken, type Session } from "@/lib/api"
import { useSession } from "@/lib/queries"
import { AboutPage } from "@/pages/about"
import { AccountPage, NewAccountPage } from "@/pages/account-form"
import { ActivatePage, BlockedPage, LoginPage, SetupPage } from "@/pages/access"
import { AllAccountsPage } from "@/pages/admin/accounts"
import { MonitorPage } from "@/pages/admin/monitor"
import { SystemPage } from "@/pages/admin/system"
import { UserPage } from "@/pages/admin/user"
import { UsersPage } from "@/pages/admin/users"
import { HomePage } from "@/pages/home"
import { NotificationsPage } from "@/pages/notifications"
import { ProfilePage } from "@/pages/profile"

const HelpPage = lazy(() => import("@/pages/help"))

const help = (
  <Suspense fallback={<Spinner aria-label="加载中" />}>
    <HelpPage />
  </Suspense>
)

/** 由会话状态决定显示哪个页面，地址保持不变，登录后直接停留在原来要访问的页面。 */
export function App() {
  const session = useSession()

  if (!session.data) {
    return (
      <Centered>
        <Loaded query={session}>{() => null}</Loaded>
      </Centered>
    )
  }
  return (
    <SessionToken.Provider value={session.data.token}>
      <SessionRoutes key={session.data.token} session={session.data} />
    </SessionToken.Provider>
  )
}
function SessionRoutes({ session }: { session: Session }) {
  const { pathname } = useLocation()
  const { setupRequired, user } = session
  if (setupRequired) return <SetupPage session={session} />
  if (!user) {
    const page = pathname.toLowerCase()
    if (page === "/help") return <PublicLayout>{help}</PublicLayout>
    if (page === "/about") {
      return (
        <PublicLayout>
          <AboutPage />
        </PublicLayout>
      )
    }
    return <LoginPage session={session} />
  }
  if (user.status === 0) return <ActivatePage isAdmin={user.isAdmin} />
  if (user.status !== 1) return <BlockedPage />
  return (
    <AppLayout user={user}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/accounts/new" element={<NewAccountPage />} />
        <Route path="/accounts/:id" element={<AccountPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/help" element={help} />
        <Route path="/about" element={<AboutPage />} />
        {user.isAdmin && (
          <>
            <Route path="/admin/accounts" element={<AllAccountsPage />} />
            <Route path="/admin/users" element={<UsersPage />} />
            <Route path="/admin/users/:id" element={<UserPage />} />
            <Route path="/admin/monitor" element={<MonitorPage />} />
            <Route path="/admin/system" element={<SystemPage />} />
          </>
        )}
        <Route path="/register" element={<Navigate to="/" replace />} />
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="/admin/login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </AppLayout>
  )
}

const Centered = ({ children }: { children: ReactNode }) => (
  <div className="mx-auto flex min-h-svh max-w-sm flex-col justify-center p-6">
    {children}
  </div>
)

const NotFound = () => (
  <>
    <PageHeader
      title="页面不存在"
      description="地址有误，或当前账户没有访问权限。"
    />
    <Button className="self-start" asChild>
      <Link to="/">返回主页</Link>
    </Button>
  </>
)
