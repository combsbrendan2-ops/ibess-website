'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api-client';
import { inputClass, labelClass } from '@/components/hub/ui';
import { isUmichEmail } from '@/lib/roster';

type Result = 'pending' | 'on_roster';

export default function ApplyForm() {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!isUmichEmail(email.trim())) {
      setError('Use your @umich.edu email address to apply.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      const data = await api<{ status: Result }>('/api/join-requests', {
        method: 'POST',
        body: JSON.stringify({ firstName, lastName, email, website }),
      });
      setResult(data.status);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="grid min-h-[calc(100vh-4rem)] place-items-center px-5 py-16">
      <div className="w-full max-w-md">
        <div className="rounded-xl border border-rule bg-panel p-8 sm:p-10">
          {result === 'on_roster' ? (
            <>
              <h1 className="font-wide text-2xl font-bold tracking-tight text-ink">You’re already on the roster</h1>
              <p className="mt-3 leading-relaxed text-graphite">
                {email.trim().toLowerCase()} can sign in now. Use Google with that account.
              </p>
              <Link
                href="/auth/signin?callbackUrl=/hub"
                className="mt-8 inline-flex rounded-md bg-ink px-5 py-3 font-semibold text-on-ink transition-colors hover:bg-graphite"
              >
                Go to member login
              </Link>
            </>
          ) : result === 'pending' ? (
            <>
              <h1 className="font-wide text-2xl font-bold tracking-tight text-ink">Application sent</h1>
              <p className="mt-3 leading-relaxed text-graphite">
                The executive board will review it. Once you’re approved, sign in with Google as{' '}
                <span className="font-medium text-ink">{email.trim().toLowerCase()}</span>.
              </p>
              <Link href="/" className="mt-8 inline-flex rounded-md px-5 py-3 font-medium text-graphite hover:bg-mist">
                Back to the home page
              </Link>
            </>
          ) : (
            <form onSubmit={handleSubmit} noValidate={false}>
              <h1 className="font-wide text-3xl font-bold tracking-tight text-ink">Apply to join</h1>
              <p className="mt-3 leading-relaxed text-slate">
                For students in the IBE cohort. Use the Google email you’ll sign in with, usually your umich.edu
                address.
              </p>

              <div className="mt-8 grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="first-name" className={labelClass}>First name</label>
                  <input
                    id="first-name"
                    required
                    maxLength={80}
                    autoComplete="given-name"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className={`${inputClass} mt-1.5`}
                  />
                </div>
                <div>
                  <label htmlFor="last-name" className={labelClass}>Last name</label>
                  <input
                    id="last-name"
                    required
                    maxLength={80}
                    autoComplete="family-name"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className={`${inputClass} mt-1.5`}
                  />
                </div>
              </div>

              <div className="mt-4">
                <label htmlFor="email" className={labelClass}>Email</label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="uniqname@umich.edu"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError(null);
                  }}
                  className={`${inputClass} mt-1.5`}
                />
              </div>

              {/* Hidden from people; catches form-filling bots */}
              <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
                <label>
                  Website
                  <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
                </label>
              </div>

              <p role="alert" className="mt-4 text-sm text-alert empty:hidden">{error}</p>

              <button
                type="submit"
                disabled={sending}
                className="mt-6 w-full rounded-md bg-ink px-6 py-3.5 font-semibold text-on-ink transition-colors hover:bg-graphite disabled:opacity-60"
              >
                {sending ? 'Sending…' : 'Send application'}
              </button>

              <p className="mt-4 text-center text-xs leading-relaxed text-slate">
                Your name and email are used only to review your application. See our{' '}
                <Link href="/privacy" className="underline underline-offset-4 hover:text-ink">Privacy policy</Link> and{' '}
                <Link href="/terms" className="underline underline-offset-4 hover:text-ink">Terms&nbsp;of&nbsp;use</Link>.
              </p>
            </form>
          )}
        </div>

        <p className="mt-6 text-center text-sm text-slate">
          Already approved?{' '}
          <Link href="/auth/signin?callbackUrl=/hub" className="underline underline-offset-4 hover:text-ink">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
