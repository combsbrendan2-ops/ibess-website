'use client';
import { useState } from 'react';
import type { RoleWithCount } from '@/lib/roles';
import { buttonClass, inputClass } from '@/components/hub/ui';

const control = `${inputClass.replace('py-2.5', 'py-0')} h-10 text-sm`;

/**
 * Give or take away one role for everyone selected. Shown in select mode (roles.assign).
 * `roles` should already be only the roles this person can assign.
 */
export default function BulkRoleBar({
  selectedCount,
  shownCount,
  allShownSelected,
  roles,
  busy,
  onToggleAll,
  onClear,
  onApply,
}: {
  selectedCount: number;
  shownCount: number;
  allShownSelected: boolean;
  roles: RoleWithCount[];
  busy: boolean;
  onToggleAll: () => void;
  onClear: () => void;
  onApply: (roleId: string, action: 'add' | 'remove') => Promise<boolean>;
}) {
  const [roleId, setRoleId] = useState('');
  const ready = !!roleId && selectedCount > 0 && !busy;

  const apply = async (action: 'add' | 'remove') => {
    if (await onApply(roleId, action)) setRoleId('');
  };

  return (
    <div
      role="region"
      aria-label="Change roles for selected people"
      className="sticky bottom-4 z-10 flex flex-col gap-3 rounded-xl border border-rule bg-panel px-4 py-3 shadow-[0_8px_30px_rgba(0,0,0,0.12)] sm:flex-row sm:items-center"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm sm:mr-auto">
        <p className="font-medium text-ink" aria-live="polite">
          {selectedCount} selected
        </p>
        <button
          type="button"
          onClick={onToggleAll}
          disabled={shownCount === 0}
          className="text-slate underline underline-offset-4 hover:text-ink disabled:opacity-50"
        >
          {allShownSelected ? `Unselect all ${shownCount} shown` : `Select all ${shownCount} shown`}
        </button>
        {selectedCount > 0 && (
          <button type="button" onClick={onClear} className="text-slate underline underline-offset-4 hover:text-ink">
            Clear
          </button>
        )}
      </div>
      <div className="flex items-center gap-2">
        <label htmlFor="bulk-role" className="text-sm font-semibold text-graphite">
          Role
        </label>
        <select
          id="bulk-role"
          value={roleId}
          onChange={(e) => setRoleId(e.target.value)}
          className={`${control} min-w-0 flex-1 sm:w-48`}
        >
          <option value="">Choose a role</option>
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => apply('add')} disabled={!ready} className={`${buttonClass.primary} h-10 flex-1 whitespace-nowrap py-0`}>
          Give role
        </button>
        <button
          type="button"
          onClick={() => apply('remove')}
          disabled={!ready}
          className={`${buttonClass.secondary} h-10 flex-1 whitespace-nowrap py-0`}
        >
          Take away
        </button>
      </div>
    </div>
  );
}
