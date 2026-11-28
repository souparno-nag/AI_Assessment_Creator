import { MobileBottomNav } from "./MobileBottomNav";
import { MobileTopBar } from "./MobileTopBar";
import { SidebarContent } from "./Sidebar";
import { TopBar } from "./TopBar";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen w-full lg:gap-3 lg:p-3">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-full bg-ink px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>

      <aside className="sticky top-3 hidden h-[calc(100vh-1.5rem)] w-[304px] shrink-0 lg:block">
        <SidebarContent />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <MobileTopBar />
        <div className="sticky top-3 z-20 hidden lg:block">
          <TopBar />
        </div>
        <main id="main-content" className="flex-1 px-4 pb-32 pt-5 sm:px-6 lg:px-4 lg:pb-12 lg:pt-6">
          {children}
        </main>
      </div>

      <MobileBottomNav />
    </div>
  );
}
