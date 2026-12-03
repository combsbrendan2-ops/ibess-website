import { getSupabase } from './supabase';

/** Record an admin action. Never throws: auditing must not break the action itself. */
export async function audit(
  actorEmail: string,
  action: string,
  targetType: string,
  targetId: string,
  meta: Record<string, unknown> = {}
) {
  try {
    const { error } = await getSupabase().from('audit_log').insert({
      actor_email: actorEmail,
      action,
      target_type: targetType,
      target_id: targetId,
      meta,
    });
    if (error) console.error('Audit log insert failed:', error);
  } catch (error) {
    console.error('Audit log insert failed:', error);
  }
}
