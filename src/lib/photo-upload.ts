import { getSupabase } from './supabase';
import { checkPhotoUpload, sniffImageType } from './profile';

/** Multipart overhead allowed on top of the 2 MB photo limit before we bother parsing. */
const MAX_REQUEST_BYTES = 2 * 1024 * 1024 + 64 * 1024;

/**
 * Read the `photo` field of a multipart upload. Checks the declared type and size,
 * then the bytes themselves, and returns the type the bytes really are.
 */
export async function readPhotoUpload(
  request: Request,
): Promise<{ bytes: Buffer; contentType: string } | { error: string }> {
  const length = Number(request.headers.get('content-length') ?? 0);
  if (length > MAX_REQUEST_BYTES) return { error: 'Choose an image under 2 MB.' };

  const form = await request.formData().catch(() => null);
  const file = form?.get('photo');
  if (!file || typeof file === 'string') return { error: 'Choose a photo to upload.' };
  const problem = checkPhotoUpload(file.type, file.size);
  if (problem) return { error: problem };

  const bytes = Buffer.from(await file.arrayBuffer());
  const contentType = sniffImageType(bytes);
  if (!contentType) return { error: 'That file doesn’t look like a JPEG, PNG or WebP image. Choose another photo.' };
  return { bytes, contentType };
}

/** True when the email has a roster row. */
export async function onRoster(email: string): Promise<boolean> {
  const { data, error } = await getSupabase().from('roster').select('email').eq('email', email).maybeSingle();
  if (error) throw error;
  return !!data;
}
