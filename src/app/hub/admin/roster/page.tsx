import { redirect } from 'next/navigation';

/** The roster moved into the Members directory. */
export default function RosterPage() {
  redirect('/hub/members');
}
