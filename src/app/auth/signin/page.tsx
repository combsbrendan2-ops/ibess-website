'use client';
import { signIn, getSession } from 'next-auth/react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useEffect, useState, Suspense } from 'react';
import { FaGoogle } from 'react-icons/fa';

function SignInContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const callbackUrl = searchParams?.get('callbackUrl') || '/';
  const [devLoadingRole, setDevLoadingRole] = useState<string | null>(null);

  useEffect(() => {
    getSession().then((session) => {
      const roles = Array.isArray(session?.user?.roles) ? session.user.roles : [];
      if (
        roles.includes('ADMIN') ||
        roles.includes('PROJECT_TEAM_MEMBER') ||
        (session?.user as any)?.role === 'ADMIN' ||
        (session?.user as any)?.role === 'SUPER_ADMIN'
      ) {
        router.push(callbackUrl);
      }
    });
  }, [router, callbackUrl]);

  const handleSignIn = () => {
    signIn('google', {
      callbackUrl,
      redirect: false,
    }).then((result) => {
      if (result?.error) {
        console.error('Sign in error:', result.error);
        window.open(`/api/auth/signin/google?callbackUrl=${encodeURIComponent(callbackUrl)}`, '_blank');
      } else if (result?.url) {
        window.location.href = result.url;
      }
    });
  };

  const handleDevSignIn = async (role: string) => {
    try {
      setDevLoadingRole(role);
      const result = await signIn('dev-login', {
        role,
        callbackUrl,
        redirect: false,
      });

      if (result?.error) {
        console.error('Dev sign in error:', result.error);
        setDevLoadingRole(null);
      } else if (result?.url) {
        window.location.href = result.url;
      }
    } catch (err) {
      console.error('Dev sign in exception:', err);
      setDevLoadingRole(null);
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-white px-4">
      <div className="w-full max-w-sm">
        <h1 className="mb-2 text-center text-3xl font-bold text-black">Member Login</h1>
        <p className="mb-8 text-center text-sm text-neutral-600">Must use an @umich.edu email</p>

        <button
          type="button"
          onClick={handleSignIn}
          className="flex w-full items-center justify-center gap-3 rounded-md bg-black px-6 py-3 font-medium text-white transition-colors hover:bg-neutral-800"
        >
          <FaGoogle className="text-lg" />
          Sign in with Google
        </button>

        {/* Dev fast-login (only rendered in local development) */}
        {process.env.NODE_ENV === 'development' && (
          <div className="mt-6 space-y-2 border-t border-neutral-200 pt-6">
            <p className="mb-2 text-center text-xs text-neutral-500">Local development only</p>
            {[
              { role: 'PROJECT_TEAM_MEMBER', label: 'Sign in as Project Team Member' },
              { role: 'ADMIN', label: 'Sign in as Admin' },
              { role: 'USER', label: 'Sign in as Regular User' },
            ].map(({ role, label }) => (
              <button
                key={role}
                type="button"
                disabled={devLoadingRole !== null}
                onClick={() => handleDevSignIn(role)}
                className="w-full rounded-md border border-neutral-300 px-4 py-2 text-sm text-black transition-colors hover:bg-neutral-100 disabled:opacity-50"
              >
                {devLoadingRole === role ? 'Connecting...' : label}
              </button>
            ))}
          </div>
        )}

        <div className="mt-8 text-center">
          <a href="/" className="text-sm text-neutral-600 underline hover:text-black">
            ← Back to home
          </a>
        </div>
      </div>
    </div>
  );
}

export default function SignIn() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-white">
          <div className="text-black">Loading...</div>
        </div>
      }
    >
      <SignInContent />
    </Suspense>
  );
}
