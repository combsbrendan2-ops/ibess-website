import { redirect } from 'next/navigation';

/** The calendar moved into the hub; keep old links (and their ?date=&event=) working. */
export default async function OldCalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === 'string') params.set(key, value);
  }
  const query = params.toString();
  redirect(`/hub/calendar${query ? `?${query}` : ''}`);
}
