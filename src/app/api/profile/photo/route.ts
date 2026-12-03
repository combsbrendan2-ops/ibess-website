import { NextResponse } from 'next/server';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { deletePhoto, loadProfile, savePhoto } from '@/lib/members-db';
import { onRoster, readPhotoUpload } from '@/lib/photo-upload';

const NOT_ON_ROSTER = 'Your email isn’t on the roster yet. Ask a board member to add it.';

/** Upload the signed-in member's headshot (multipart field `photo`). Replaces the previous one. */
export async function POST(request: Request) {
  const guard = await requireUser('hub.access');
  if (guard.response) return guard.response;
  const { email } = guard.user;

  const upload = await readPhotoUpload(request);
  if ('error' in upload) return badRequest(upload.error);

  try {
    if (!(await onRoster(email))) return NextResponse.json({ error: NOT_ON_ROSTER }, { status: 404 });
    const photo_url = await savePhoto(email, upload.bytes, upload.contentType);
    return NextResponse.json({ photo_url });
  } catch (error) {
    return serverError(error);
  }
}

/** Remove the signed-in member's headshot. Returns the photo shown instead (their Google image, if any). */
export async function DELETE() {
  const guard = await requireUser('hub.access');
  if (guard.response) return guard.response;
  const { email } = guard.user;

  try {
    await deletePhoto(email);
    const person = await loadProfile(email);
    return NextResponse.json({ photo_url: person?.photo_url ?? null });
  } catch (error) {
    return serverError(error);
  }
}
