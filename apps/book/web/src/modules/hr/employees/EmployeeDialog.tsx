import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Controller } from 'react-hook-form';
import { EMPLOYMENT_TYPES, WEEKDAYS, employeeSchema } from '@uxonic/shared';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { useFieldError, useZodForm } from '@/lib/forms';
import type { EmployeeRow } from '@/lib/database.types';
import { Button, Dialog, Field, Input, Select, Textarea, cn, useToast } from '@/components/ui';
import { usePeople } from '@/modules/crm/api';
import { useDepartments, useEmployeeOptions, useSaveEmployee, useShifts } from '../api';

export function EmployeeDialog({ employee, onClose, onSaved }: { employee: EmployeeRow | null; onClose: () => void; onSaved?: (e: EmployeeRow) => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const fe = useFieldError();
  const { can, writable } = useOrg();
  const people = usePeople();
  const depts = useDepartments();
  const shifts = useShifts();
  const others = useEmployeeOptions();
  const save = useSaveEmployee();
  const [err, setErr] = useState<string | null>(null);
  const editable = writable && can('hr.employees.manage');
  const linked = new Set((others.data ?? []).filter((e) => e.user_id && e.id !== employee?.id).map((e) => e.user_id));
  const { register, handleSubmit, control, setValue, getValues, formState } = useZodForm(employeeSchema, {
    defaultValues: {
      fullName: employee?.full_name ?? '', employeeCode: employee?.employee_code ?? '', userId: employee?.user_id ?? '', email: employee?.email ?? '',
      phone: employee?.phone ?? '', departmentId: employee?.department_id ?? '', designation: employee?.designation ?? '', shiftId: employee?.shift_id ?? '',
      managerId: employee?.manager_id ?? '', employmentType: employee?.employment_type ?? 'full_time', dateOfJoining: employee?.date_of_joining ?? '',
      dateOfBirth: employee?.date_of_birth ?? '', weeklyOffs: employee?.weekly_offs ?? [0], emergencyContact: employee?.emergency_contact ?? '', notes: employee?.notes ?? '',
    },
  });

  const onSubmit = handleSubmit(async (v) => {
    setErr(null);
    try {
      const e = await save.mutateAsync({
        id: employee?.id,
        values: {
          full_name: v.fullName, employee_code: v.employeeCode ?? null, user_id: v.userId ?? null, email: v.email ?? null, phone: v.phone ?? null,
          department_id: v.departmentId ?? null, designation: v.designation ?? null, shift_id: v.shiftId ?? null, manager_id: v.managerId ?? null,
          employment_type: v.employmentType, date_of_joining: v.dateOfJoining ?? null, date_of_birth: v.dateOfBirth ?? null,
          weekly_offs: v.weeklyOffs, emergency_contact: v.emergencyContact ?? null, notes: v.notes ?? null,
        },
      });
      toast.success(employee ? t('common.saved') : t('hr.employee_added'));
      onSaved?.(e);
      onClose();
    } catch (e) { setErr(errorMessage(e, t)); }
  });

  return (
    <Dialog open onClose={onClose} size="lg" title={employee ? employee.full_name : t('hr.new_employee')}>
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <fieldset disabled={!editable} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t('hr.f.full_name')} error={fe(formState.errors.fullName)}><Input autoFocus {...register('fullName')} /></Field>
          <Field label={t('hr.f.code')} optional={t('common.optional')} error={fe(formState.errors.employeeCode)}><Input placeholder="EMP-001" {...register('employeeCode')} /></Field>
          <Field label={t('hr.f.login')} optional={t('common.optional')} hint={t('hr.login_hint')} className="sm:col-span-2">
            <Select {...register('userId', {
              onChange: (e) => {
                const p = people.data?.find((x) => x.user_id === e.target.value);
                if (p && !getValues('fullName')) setValue('fullName', p.name);
              },
            })}>
              <option value="">{t('hr.no_login')}</option>
              {(people.data ?? []).filter((p) => p.status === 'active' && !linked.has(p.user_id)).map((p) => <option key={p.user_id} value={p.user_id}>{p.name}</option>)}
            </Select>
          </Field>
          <Field label={t('fields.phone')} optional={t('common.optional')} error={fe(formState.errors.phone)}><Input type="tel" {...register('phone')} /></Field>
          <Field label={t('fields.email')} optional={t('common.optional')} error={fe(formState.errors.email)}><Input type="email" {...register('email')} /></Field>
          <Field label={t('hr.f.department')} optional={t('common.optional')}>
            <Select {...register('departmentId')}><option value="">{t('hr.no_department')}</option>{(depts.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
          </Field>
          <Field label={t('hr.f.designation')} optional={t('common.optional')}><Input {...register('designation')} /></Field>
          <Field label={t('hr.f.type')}><Select {...register('employmentType')}>{EMPLOYMENT_TYPES.map((x) => <option key={x} value={x}>{t(`hr.types.${x}`)}</option>)}</Select></Field>
          <Field label={t('hr.f.shift')}>
            <Select {...register('shiftId')}><option value="">{t('hr.default_shift')}</option>{(shifts.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)})</option>)}</Select>
          </Field>
          <Field label={t('hr.f.manager')} optional={t('common.optional')}>
            <Select {...register('managerId')}><option value="">—</option>{(others.data ?? []).filter((e) => e.id !== employee?.id).map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}</Select>
          </Field>
          <Field label={t('hr.f.doj')} optional={t('common.optional')} error={fe(formState.errors.dateOfJoining)}><Input type="date" {...register('dateOfJoining')} /></Field>
          <Field label={t('hr.f.dob')} optional={t('common.optional')} error={fe(formState.errors.dateOfBirth)}><Input type="date" {...register('dateOfBirth')} /></Field>
          <Field label={t('hr.f.weekly_off')} error={fe(formState.errors.weeklyOffs as { message?: string } | undefined)} className="sm:col-span-2">
            <Controller control={control} name="weeklyOffs" render={({ field }) => {
              const val = (field.value ?? []).map(Number);
              return (
                <div role="group" aria-label={t('hr.f.weekly_off')} className="flex flex-wrap gap-2">
                  {WEEKDAYS.map((d) => {
                    const on = val.includes(d);
                    return (
                      <button key={d} type="button" aria-pressed={on} onClick={() => field.onChange(on ? val.filter((x) => x !== d) : [...val, d].sort())}
                        className={cn('h-9 min-w-12 rounded-full border px-3 text-sm font-medium transition-colors', on ? 'border-brand bg-brand-soft text-brand' : 'border-border text-body hover:border-border-strong')}>
                        {t(`hr.days.${d}`)}
                      </button>
                    );
                  })}
                </div>
              );
            }} />
          </Field>
          <Field label={t('hr.f.emergency')} optional={t('common.optional')} className="sm:col-span-2"><Input placeholder={t('hr.emergency_placeholder')} {...register('emergencyContact')} /></Field>
          <Field label={t('crm.f.notes')} optional={t('common.optional')} className="sm:col-span-2"><Textarea rows={2} {...register('notes')} /></Field>
        </fieldset>
        {err && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{editable ? t('common.cancel') : t('common.close')}</Button>
          {editable && <Button type="submit" loading={formState.isSubmitting}>{employee ? t('common.save') : t('hr.add_employee')}</Button>}
        </div>
      </form>
    </Dialog>
  );
}
