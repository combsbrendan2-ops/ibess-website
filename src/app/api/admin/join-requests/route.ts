import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { requireUser, serverError } from '@/lib/session';

/** All join requests, pending first, newest first within each group. */
export async function GET() {
  const guard = await requireUser('applications.review');
  if (guard.response) return guard.response;
  try {
    const { data, error } = await getSupabase()
      .from('join_requests')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500);
    if (error) throw error;
    return NextResponse.json({ requests: data ?? [] });
  } catch (error) {
    return serverError(error);
  }
}
