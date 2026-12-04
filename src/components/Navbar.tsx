'use client';
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import { playHubEntrance } from "./landing/hub-entrance";
import ThemeToggle from "./ThemeToggle";

const quiet =
  "rounded-md px-3 py-2 text-sm font-medium text-white/75 transition-colors hover:bg-white/10 hover:text-white";
const solid =
  "rounded-md bg-white px-4 py-2 text-sm font-semibold text-night transition-colors hover:bg-white/85";

export default function Navbar() {
  const { data: session, status } = useSession();
  const pathname = usePathname();
  const inHub = pathname?.startsWith("/hub");

  return (
    <header className="sticky top-0 z-50 bg-night text-white">
      <div className="mx-auto flex h-16 items-center justify-between gap-4 px-5 sm:px-8 lg:px-12">
        <Link href="/" className="font-wide text-xl font-extrabold tracking-tight" aria-label="IBESS home">
          IBESS
        </Link>

        <nav aria-label="Main" className="flex items-center gap-1 sm:gap-2">
          <ThemeToggle className="grid size-10 place-items-center rounded-md text-white/75 transition-colors hover:bg-white/10 hover:text-white" />
          {status === "loading" ? (
            <span className="block h-9 w-28" aria-hidden />
          ) : session ? (
            <>
              {!inHub && (
                <Link href="/hub" onClick={playHubEntrance} className={solid}>
                  Member Hub
                </Link>
              )}
              <button type="button" onClick={() => signOut({ callbackUrl: "/" })} className={quiet}>
                Sign out
              </button>
            </>
          ) : (
            <Link href="/auth/signin?callbackUrl=/hub" className={solid}>
              Member login
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
