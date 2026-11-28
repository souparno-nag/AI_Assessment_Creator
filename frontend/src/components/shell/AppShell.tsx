import { StoreSync } from "./StoreSync";
import { Toaster } from "./Toaster";
import { TopBar } from "./TopBar";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a
        href="#main-content"
        className="sr-only z-50 rounded-full bg-ink px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>
      <StoreSync />
      <TopBar />
      <main id="main-content" className="mx-auto w-full max-w-[860px] px-4 pb-24 pt-7 sm:px-6 sm:pt-11">
        {children}
      </main>
      <Toaster />
    </>
  );
}
