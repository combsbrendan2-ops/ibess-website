/**
 * Emails in ADMIN_EMAILS (comma-separated, optionally quoted) always hold the
 * Admin role, even before they are on the roster.
 */
function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((email) => email.trim().replace(/^["']|["']$/g, '').trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string): boolean {
  return adminEmails().includes(email.toLowerCase());
}
