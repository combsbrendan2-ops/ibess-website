import { NextResponse } from 'next/server';
import { loadElections } from '@/lib/elections';
import { can } from '@/lib/roles';
import { requireUser, serverError } from '@/lib/session';

/** Published elections for members, with the viewer's own votes and candidacies. */
export async function GET() {
  const guard = await requireUser('elections.participate');
  if (guard.response) return guard.response;

  try {
    const elections = await loadElections({
      viewerEmail: guard.user.email,
      liveResults: can(guard.user.permissions, 'elections.results'),
    });
    return NextResponse.json({ elections });
  } catch (error) {
    return serverError(error);
  }
}
