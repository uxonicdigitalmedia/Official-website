import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pencil, Wallet } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { formatINR } from '@/lib/format';
import { Button, Card, CardHeader, Dialog, Field, Input, Skeleton, useToast } from '@/components/ui';
import { useEmployeePay, useSetPay } from '../api';

/** Salary and the fixed absent deduction. HR admins edit; an employee sees only their own (RLS). */
export function SalaryCard({ employeeId }: { employeeId: string }) {
  const { t } = useTranslation();
  const { can, writable } = useOrg();
  const q = useEmployeePay(employeeId);
  const [edit, setEdit] = useState(false);
  const manage = writable && can('hr.employees.manage');
  if (q.isPending) return <Skeleton className="h-28" />;
  if (!q.data && !manage) return null;
  const p = q.data;
  return (
    <Card>
      <CardHeader title={t('hr.salary')} actions={manage && <Button variant="ghost" size="sm" onClick={() => setEdit(true)}><Pencil className="size-3.5" aria-hidden />{p ? t('common.edit') : t('hr.set_salary')}</Button>} />
      <div className="grid gap-2 px-5 pb-5 text-sm">
        {p ? (
          <>
            <div className="flex items-baseline justify-between gap-3"><span className="text-muted">{t('hr.monthly_salary')}</span><b className="font-display text-xl text-text tabular-nums">{formatINR(Number(p.monthly_salary), 0)}</b></div>
            <div className="flex justify-between gap-3"><span className="text-muted">{t('hr.absent_deduction')}</span><span className="text-right text-text">{p.absent_deduction === null ? t('hr.absent_auto') : formatINR(Number(p.absent_deduction), 0)}</span></div>
          </>
        ) : <p className="flex items-center gap-2 text-muted"><Wallet className="size-4" aria-hidden />{t('hr.salary_not_set')}</p>}
      </div>
      {edit && <SalaryDialog employeeId={employeeId} salary={p ? Number(p.monthly_salary) : null} rate={p?.absent_deduction ?? null} onClose={() => setEdit(false)} />}
    </Card>
  );
}

function SalaryDialog({ employeeId, salary, rate, onClose }: { employeeId: string; salary: number | null; rate: number | null; onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const save = useSetPay();
  const [s, setS] = useState(salary === null ? '' : String(salary));
  const [r, setR] = useState(rate === null ? '' : String(rate));
  const sal = Number(s), rt = r.trim() === '' ? null : Number(r);
  const valid = s.trim() !== '' && Number.isFinite(sal) && sal >= 0 && (rt === null || (Number.isFinite(rt) && rt >= 0));
  return (
    <Dialog open onClose={onClose} size="sm" title={t('hr.salary')}>
      <form className="grid gap-4" onSubmit={async (e) => {
        e.preventDefault();
        if (!valid) return;
        try { await save.mutateAsync({ employeeId, salary: sal, absentDeduction: rt }); toast.success(t('hr.salary_saved')); onClose(); }
        catch (err) { toast.error(errorMessage(err, t)); }
      }}>
        <Field label={t('hr.monthly_salary')}><Input type="number" min={0} step="1" inputMode="decimal" value={s} onChange={(e) => setS(e.target.value)} autoFocus required /></Field>
        <Field label={t('hr.absent_deduction')} optional={t('common.optional')} hint={t('hr.absent_deduction_hint')}>
          <Input type="number" min={0} step="1" inputMode="decimal" value={r} onChange={(e) => setR(e.target.value)} placeholder={sal > 0 ? `≈ ${formatINR(sal / 26, 0)}` : ''} />
        </Field>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button type="submit" loading={save.isPending} disabled={!valid}>{t('common.save')}</Button></div>
      </form>
    </Dialog>
  );
}
