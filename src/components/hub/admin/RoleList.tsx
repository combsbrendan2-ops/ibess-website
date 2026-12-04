'use client';
import { useState } from 'react';
import type { RoleWithCount } from '@/lib/roles';
import { ALUMNI_ROLE_ID, MEMBER_ROLE_ID } from '@/lib/roles';
import { teamRoleLabel } from '@/lib/teams';
import { MAX_TEAM_NAME } from '@/lib/teams';
import { buttonClass, inputClass } from '../ui';

function holdersLabel(role: RoleWithCount) {
  if (role.id === MEMBER_ROLE_ID) return `Everyone on the roster (${role.holders})`;
  if (role.id === ALUMNI_ROLE_ID) return `Alumni on the roster (${role.holders})`;
  return `${role.holders} ${role.holders === 1 ? 'person' : 'people'}`;
}

type Group = { teamId: string; name: string; base: RoleWithCount | undefined; roles: RoleWithCount[] };

/** Roles on the left: general roles, then one group per team with its team roles. */
export default function RoleList({
  roles,
  selectedId,
  onPick,
  onNewRole,
  canManageTeams,
  onCreateTeam,
  onRenameTeam,
  onDeleteTeam,
}: {
  roles: RoleWithCount[];
  selectedId: string | null;
  onPick: (id: string) => void;
  /** A team id for a role inside that team, null for a general role. */
  onNewRole: (teamId: string | null) => void;
  canManageTeams: boolean;
  onCreateTeam: (name: string) => Promise<void>;
  onRenameTeam: (teamId: string, name: string) => Promise<void>;
  onDeleteTeam: (teamId: string, name: string) => Promise<void>;
}) {
  const general = roles.filter((r) => !r.team_id);
  const groups: Group[] = [];
  for (const role of roles.filter((r) => r.team_id)) {
    let group = groups.find((g) => g.teamId === role.team_id);
    if (!group) {
      group = { teamId: role.team_id as string, name: role.team_name ?? 'Team', base: undefined, roles: [] };
      groups.push(group);
    }
    if (role.team_base) group.base = role;
    else group.roles.push(role);
  }
  groups.sort((a, b) => a.name.localeCompare(b.name));

  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);

  async function guarded(task: () => Promise<void>) {
    setBusy(true);
    try {
      await task();
    } finally {
      setBusy(false);
    }
  }

  const item = (role: RoleWithCount, label: string, sub: string) => (
    <li key={role.id}>
      <button
        type="button"
        onClick={() => onPick(role.id)}
        aria-current={role.id === selectedId ? 'true' : undefined}
        className={`block w-full px-4 py-2.5 text-left transition-colors ${role.id === selectedId ? 'bg-mist' : 'hover:bg-mist/60'}`}
      >
        <span className="block font-medium text-ink">{label}</span>
        <span className="block text-sm text-slate">{sub}</span>
      </button>
    </li>
  );

  return (
    <nav aria-label="Roles" className="space-y-4">
      <div className="overflow-hidden rounded-xl border border-rule bg-panel">
        <ul className="divide-y divide-rule">{general.map((r) => item(r, r.name, holdersLabel(r)))}</ul>
        <div className="border-t border-rule p-2">
          <button type="button" className={`${buttonClass.quiet} w-full justify-start`} onClick={() => onNewRole(null)}>
            + New role
          </button>
        </div>
      </div>

      {groups.map((group) => {
        const open = !collapsed.includes(group.teamId);
        return (
          <div key={group.teamId} className="overflow-hidden rounded-xl border border-rule bg-panel">
            <div className="flex items-center justify-between gap-2 bg-mist/50 px-4 py-2">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setCollapsed((c) => (open ? [...c, group.teamId] : c.filter((x) => x !== group.teamId)))}
                className="flex min-w-0 items-center gap-2 text-left text-sm font-semibold text-graphite"
              >
                <span aria-hidden className={`inline-block transition-transform ${open ? 'rotate-90' : ''}`}>›</span>
                <span className="truncate">{group.name}</span>
              </button>
              {canManageTeams && (
                <button
                  type="button"
                  className="text-sm text-slate underline-offset-2 hover:text-ink hover:underline"
                  onClick={() => {
                    setEditing(editing === group.teamId ? null : group.teamId);
                    setDraft(group.name);
                  }}
                >
                  Edit team
                </button>
              )}
            </div>
            {editing === group.teamId && (
              <form
                className="space-y-2 border-t border-rule bg-paper/60 px-4 py-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  guarded(async () => {
                    await onRenameTeam(group.teamId, draft);
                    setEditing(null);
                  });
                }}
              >
                <label htmlFor={`team-rename-${group.teamId}`} className="sr-only">Team name</label>
                <input id={`team-rename-${group.teamId}`} className={inputClass} value={draft} maxLength={MAX_TEAM_NAME} onChange={(e) => setDraft(e.target.value)} />
                <div className="flex gap-2">
                  <button type="submit" className={buttonClass.secondary} disabled={busy || !draft.trim() || draft.trim() === group.name}>Rename</button>
                  <button type="button" className={buttonClass.danger} disabled={busy}
                    onClick={() => guarded(async () => { await onDeleteTeam(group.teamId, group.name); setEditing(null); })}>
                    Delete team
                  </button>
                </div>
              </form>
            )}
            {open && (
              <>
                <ul className="divide-y divide-rule border-t border-rule">
                  {group.base && item(group.base, 'Team members', holdersLabel(group.base))}
                  {group.roles.map((r) => item(r, teamRoleLabel(group.name, r.name), holdersLabel(r)))}
                </ul>
                <div className="border-t border-rule p-2">
                  <button type="button" className={`${buttonClass.quiet} w-full justify-start`} onClick={() => onNewRole(group.teamId)}>
                    + New role in {group.name}
                  </button>
                </div>
              </>
            )}
          </div>
        );
      })}

      {canManageTeams &&
        (creating ? (
          <form
            className="space-y-2 rounded-xl border border-rule bg-panel p-3"
            onSubmit={(e) => {
              e.preventDefault();
              guarded(async () => {
                await onCreateTeam(newName);
                setCreating(false);
                setNewName('');
              });
            }}
          >
            <label htmlFor="new-team-name" className="sr-only">New team name</label>
            <input id="new-team-name" className={inputClass} placeholder="Team name" autoFocus value={newName} maxLength={MAX_TEAM_NAME} onChange={(e) => setNewName(e.target.value)} />
            <div className="flex gap-2">
              <button type="submit" className={buttonClass.primary} disabled={busy || !newName.trim()}>Create team</button>
              <button type="button" className={buttonClass.quiet} onClick={() => setCreating(false)}>Cancel</button>
            </div>
          </form>
        ) : (
          <button type="button" className={`${buttonClass.secondary} w-full`} onClick={() => { setCreating(true); setNewName(''); }}>
            New team
          </button>
        ))}
    </nav>
  );
}
