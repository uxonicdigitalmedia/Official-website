import { forwardRef, type SelectHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { INDIAN_STATES } from '@uxonic/shared';
import { Select } from '@/components/ui';

export const StateSelect = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function StateSelect(props, ref) {
  const { t } = useTranslation();
  return (
    <Select ref={ref} {...props}>
      <option value="">{t('fields.select_state')}</option>
      {INDIAN_STATES.map(([code, name]) => (
        <option key={code} value={code}>{name}</option>
      ))}
    </Select>
  );
});
