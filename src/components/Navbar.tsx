'use client';
import Link from "next/link";
import { useSession, signOut } from "next-auth/react";

const buttonClass =
  "rounded-md border border-white/40 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-white hover:text-black";

export default function Navbar() {
  const { data: session } = useSession();

  return (
    <header className="sticky top-0 z-50 w-full bg-black text-white">
      <nav className="flex items-center justify-end gap-3 px-6 py-4">
        <Link href="/" className={buttonClass}>
          Home
        </Link>
        {session ? (
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: "/" })}
            className={buttonClass}
          >
            Sign Out
          </button>
        ) : (
          <Link href="/auth/signin" className={buttonClass}>
            Member Login
          </Link>
        )}
      </nav>
    </header>
  );
}
