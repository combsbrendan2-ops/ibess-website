import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { badRequest, requireUser, serverError } from '@/lib/session';
import { audit } from '@/lib/audit';

/** Approve (adds the email to the roster) or deny a join request. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireUser('applications.review');
  if (guard.response) return guard.response;
  const { user } = guard;
  const { id } = await params;

  const body = await request.json().catch(() => ({}));
  const decision = body.decision;
  if (decision !== 'approve' && decision !== 'deny') return badRequest('Choose approve or deny.');

  try {
    const supabase = getSupabase();
    const { data: req, error: findError } = await supabase.from('join_requests').select('*').eq('id', id).maybeSingle();
    if (findError) throw findError;
    if (!req) return NextResponse.json({ error: 'That request no longer exists.' }, { status: 404 });

    if (decision === 'approve') {
      const { error: rosterError } = await supabase.from('roster').upsert(
        { email: req.email, name: `${req.first_name} ${req.last_name}`.trim(), added_by: user.email },
        { onConflict: 'email' }
      );
      if (rosterError) throw rosterError;
    }

    const { data: updated, error } = await supabase
      .from('join_requests')
      .update({
        status: decision === 'approve' ? 'approved' : 'denied',
        reviewed_by: user.email,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;

    await audit(user.email, `join_request.${decision === 'approve' ? 'approved' : 'denied'}`, 'join_request', req.email);
    return NextResponse.json({ request: updated });
  } catch (error) {
    return serverError(error);
  }
}
