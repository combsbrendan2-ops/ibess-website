import { redirect } from 'next/navigation';

/** The Permissions page became the Roles page. */
export default function PermissionsPage() {
  redirect('/hub/admin/roles');
}
