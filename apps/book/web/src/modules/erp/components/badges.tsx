import { useTranslation } from 'react-i18next';
import { Badge, type Tone } from '@/components/ui';
import type { MovementType, PoStatus } from '@/lib/database.types';
import { INBOUND } from '@uxonic/shared';

const PO_TONES: Record<PoStatus, Tone> = { draft: 'neutral', ordered: 'brand', partially_received: 'warning', received: 'success', cancelled: 'neutral' };

export function PoStatusBadge({ status }: { status: PoStatus }) {
  const { t } = useTranslation();
  return <Badge tone={PO_TONES[status]} dot className={status === 'cancelled' ? 'line-through' : undefined}>{t(`erp.po_status.${status}`)}</Badge>;
}

export function MovementBadge({ type }: { type: MovementType }) {
  const { t } = useTranslation();
  return <Badge tone={INBOUND.has(type) ? 'success' : 'warning'}>{t(`erp.movement.${type}`)}</Badge>;
}

export function StockBadge({ qty, reorder, track }: { qty: number; reorder: number; track: boolean }) {
  const { t } = useTranslation();
  if (!track) return <Badge>{t('erp.not_tracked')}</Badge>;
  if (qty <= 0) return <Badge tone="danger" dot>{t('erp.out_of_stock')}</Badge>;
  if (reorder > 0 && qty <= reorder) return <Badge tone="warning" dot>{t('erp.low_stock')}</Badge>;
  return <Badge tone="success" dot>{t('erp.in_stock')}</Badge>;
}

/** Quantities: up to 3 decimals, no trailing zeros (kg, litre…). */
export const qty = (n: number | string) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 3 });
