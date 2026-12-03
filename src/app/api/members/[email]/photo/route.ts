import { NextResponse } from 'next/server';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { deletePhoto, loadProfile, savePhoto } from '@/lib/members-db';
import { onRoster, readPhotoUpload } from '@/lib/photo-upload';
import { audit } from '@/lib/audit';

const NOT_ON_ROSTER = 'That person isn’t on the roster.';

async function targetEmail(params: Promise<{ email: string }>): Promise<string | null> {
  try {
    return decodeURIComponent((await params).email).trim().toLowerCase() || null;
  } catch {
    return null;
  }
}

/** Upload someone's headshot (multipart field `photo`). Needs roster.edit. Audited. */
export async function POST(request: Request, { params }: { params: Promise<{ email: string }> }) {
  const guard = await requireUser('roster.edit');
  if (guard.response) return guard.response;
  const email = await targetEmail(params);
  if (!email) return badRequest('That email link isn’t valid.');

  const upload = await readPhotoUpload(request);
  if ('error' in upload) return badRequest(upload.error);

  try {
    if (!(await onRoster(email))) return NextResponse.json({ error: NOT_ON_ROSTER }, { status: 404 });
    const photo_url = await savePhoto(email, upload.bytes, upload.contentType);
    await audit(guard.user.email, 'member.photo_upload', 'member', email, { bytes: upload.bytes.length });
    return NextResponse.json({ photo_url });
  } catch (error) {
    return serverError(error);
  }
}

/** Remove someone's headshot. Needs roster.edit. Audited. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ email: string }> }) {
  const guard = await requireUser('roster.edit');
  if (guard.response) return guard.response;
  const email = await targetEmail(params);
  if (!email) return badRequest('That email link isn’t valid.');

  try {
    if (!(await onRoster(email))) return NextResponse.json({ error: NOT_ON_ROSTER }, { status: 404 });
    await deletePhoto(email);
    await audit(guard.user.email, 'member.photo_remove', 'member', email);
    const person = await loadProfile(email);
    return NextResponse.json({ photo_url: person?.photo_url ?? null });
  } catch (error) {
    return serverError(error);
  }
}
