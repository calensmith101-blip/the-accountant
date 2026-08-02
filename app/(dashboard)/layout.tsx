import Sidebar from '@/components/layout/Sidebar'
import MobileNav from '@/components/layout/MobileNav'
import AuthGate from '@/components/auth/AuthGate'
import BusinessHeader from '@/components/workspace/BusinessHeader'

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGate>
      <div className="wj-shell flex">
        <Sidebar />
        <main className="min-w-0 flex-1 pb-28 lg:pb-0">
          <BusinessHeader />
          <div className="wj-page">{children}</div>
        </main>
        <MobileNav />
      </div>
    </AuthGate>
  )
}
