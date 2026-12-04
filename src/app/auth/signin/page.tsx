'use client';
import Link from 'next/link';
import { signIn, useSession } from 'next-auth/react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useEffect, useState, Suspense } from 'react';
import { FaGoogle } from 'react-icons/fa';

/** Only follow same-site paths after sign-in. */
function safeCallback(raw: string | null | undefined) {
  return raw && raw.startsWith('/') && !raw.startsWith('//') ? raw : '/hub';
}

function SignInContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { status } = useSession();
  const callbackUrl = safeCallback(searchParams?.get('callbackUrl'));
  const [pending, setPending] = useState<string | null>(null);

  useEffect(() => {
    if (status === 'authenticated') router.replace(callbackUrl);
  }, [status, router, callbackUrl]);

  const handleGoogle = () => {
    setPending('google');
    signIn('google', { callbackUrl });
  };

  const handleDev = (role: string) => {
    setPending(role);
    signIn('dev-login', { role, callbackUrl });
  };

  return (
    <main className="grid min-h-[calc(100vh-4rem)] place-items-center px-5 py-16">
      <div className="w-full max-w-md">
        <div className="rounded-xl border border-rule bg-panel p-8 sm:p-10">
          <h1 className="font-wide text-3xl font-bold tracking-tight text-ink">Member login</h1>
          <p className="mt-3 leading-relaxed text-slate">
            For the IBE cohort. Sign in with the umich.edu Google account that’s on the cohort roster.
          </p>

          <button
            type="button"
            onClick={handleGoogle}
            disabled={pending !== null}
            className="mt-8 flex w-full items-center justify-center gap-3 rounded-md bg-ink px-6 py-3.5 font-semibold text-on-ink transition-colors hover:bg-graphite disabled:opacity-60"
          >
            <FaGoogle aria-hidden />
            {pending === 'google' ? 'Opening Google…' : 'Continue with Google'}
          </button>

          <p className="mt-4 text-center text-xs leading-relaxed text-slate">
            By signing in, you agree to our{' '}
            <Link href="/terms" className="underline underline-offset-4 hover:text-ink">Terms of use</Link> and{' '}
            <Link href="/privacy" className="underline underline-offset-4 hover:text-ink">Privacy policy</Link>.
          </p>

          {process.env.NODE_ENV === 'development' && (
            <div className="mt-8 border-t border-rule pt-6">
              <p className="text-sm font-medium text-graphite">Local development sign-in</p>
              <p className="mt-1 text-sm text-slate">Skips Google. Only available on your machine.</p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                {[
                  ['MEMBER', 'Cohort member'],
                  ['ALUMNI', 'Alumni'],
                  ['EXEC', 'Executive board'],
                  ['ADMIN', 'Admin'],
                  ['USER', 'Not on roster'],
                ].map(([role, label]) => (
                  <button
                    key={role}
                    type="button"
                    disabled={pending !== null}
                    onClick={() => handleDev(role)}
                    className="rounded-md border border-rule px-3 py-2 text-sm font-medium text-graphite transition-colors hover:border-graphite disabled:opacity-60"
                  >
                    {pending === role ? 'Signing in…' : label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <p className="mt-6 text-center text-sm text-slate">
          Not on the roster yet?{' '}
          <Link href="/apply" className="font-medium text-ink underline underline-offset-4">
            Apply to join
          </Link>
        </p>
      </div>
    </main>
  );
}

export default function SignIn() {
  return (
    <Suspense fallback={<main className="min-h-[calc(100vh-4rem)]" />}>
      <SignInContent />
    </Suspense>
  );
}
