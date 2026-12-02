import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { formatINR } from '@/lib/format';
import { Badge, Card, CardHeader } from '@/components/ui';
import { useMyPayslips } from '../api';

/** An employee's own payslips on the Today page (shown once there is at least one). */
export function MyPayslips({ employeeId }: { employeeId: string }) {
  const { t, i18n } = useTranslation();
  const { org } = useOrg();
  const q = useMyPayslips(employeeId);
  if (!q.data?.length) return null;
  const label = (month: string) => {
    const [y, m] = month.split('-').map(Number) as [number, number];
    return new Intl.DateTimeFormat(i18n.language === 'ta' ? 'ta-IN' : 'en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
  };
  return (
    <Card>
      <CardHeader title={t('hr.my_payslips')} />
      <ul className="divide-y divide-border">
        {q.data.map((s) => (
          <li key={s.id}>
            <Link to={`/${org.slug}/hr/payroll/${s.id}`} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-surface-2">
              <span className="flex-1 font-medium text-text">{label(s.month)}</span>
              <span className="tabular-nums text-text">{formatINR(Number(s.net_pay), 0)}</span>
              <Badge tone={s.status === 'paid' ? 'success' : 'neutral'}>{t(`hr.status_${s.status}`)}</Badge>
              <ChevronRight className="size-4 text-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
