import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Combobox } from '@/components/ui';
import { useCompanyOptions, useContactOptions } from '../api';

type PickerProps = { value: string | undefined; label?: string | undefined; onChange: (id: string | undefined, label?: string) => void; id?: string; disabled?: boolean };

export function ContactPicker({ value, label, onChange, ...rest }: PickerProps) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const opts = useContactOptions(q);
  return (
    <Combobox value={value} selectedLabel={label} onSearch={setQ} loading={opts.isFetching} placeholder={t('crm.search_contacts')}
      options={(opts.data ?? []).map((c) => ({ value: c.id, label: c.name, hint: c.email }))}
      onChange={(v, o) => onChange(v, o?.label)} {...rest} />
  );
}

export function CompanyPicker({ value, label, onChange, ...rest }: PickerProps) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const opts = useCompanyOptions(q);
  return (
    <Combobox value={value} selectedLabel={label} onSearch={setQ} loading={opts.isFetching} placeholder={t('crm.search_companies')}
      options={(opts.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
      onChange={(v, o) => onChange(v, o?.label)} {...rest} />
  );
}
