import { forwardRef, type SelectHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { Select } from '@/components/ui';
import { usePeople } from '../api';

/** Active members of the workspace. `allowAll` adds an "Everyone" option for filters. */
export const OwnerSelect = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { allowAll?: string; includeId?: string }>(
  function OwnerSelect({ allowAll, includeId, ...props }, ref) {
    const { t } = useTranslation();
    const people = usePeople();
    const list = (people.data ?? []).filter((p) => p.status === 'active' || p.user_id === includeId);
    return (
      <Select ref={ref} {...props}>
        {allowAll !== undefined ? <option value="">{allowAll}</option> : <option value="" disabled>{t('crm.select_person')}</option>}
        {list.map((p) => <option key={p.user_id} value={p.user_id}>{p.name}{p.status !== 'active' ? ` (${t('team.status_deactivated')})` : ''}</option>)}
      </Select>
    );
  },
);
