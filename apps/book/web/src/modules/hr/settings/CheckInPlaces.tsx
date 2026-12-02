import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Crosshair, ExternalLink, MapPin, Plus, Trash2 } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import type { GeofenceMode } from '@/lib/database.types';
import { Button, Card, CardHeader, ErrorState, Field, Input, Select, Skeleton, useToast } from '@/components/ui';
import { useGeofence, useSaveGeofence } from '../api';

const MODES: GeofenceMode[] = ['off', 'warn', 'block'];

/** HR → Settings: where staff may check in (offices on the map) and what happens elsewhere. */
export function CheckInPlaces() {
  const { t } = useTranslation();
  const { writable } = useOrg();
  const toast = useToast();
  const q = useGeofence();
  const save = useSaveGeofence();
  const [n, setN] = useState({ name: '', lat: '', lng: '', radius: '150' });
  const [locating, setLocating] = useState(false);
  const run = async (v: Parameters<typeof save.mutateAsync>[0], ok: string) => {
    try { await save.mutateAsync(v); toast.success(ok); return true; } catch (e) { toast.error(errorMessage(e, t)); return false; }
  };
  const here = () => {
    if (!('geolocation' in navigator)) { toast.error(t('hr.geo_no_gps')); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setLocating(false); setN((x) => ({ ...x, lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6) })); },
      () => { setLocating(false); toast.error(t('hr.geo_no_gps')); },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
    );
  };
  const lat = Number(n.lat), lng = Number(n.lng), radius = Number(n.radius);
  const valid = n.name.trim() && n.lat !== '' && n.lng !== '' && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && radius >= 25 && radius <= 5000;

  return (
    <Card className="lg:col-span-2">
      <CardHeader title={t('hr.geo_title')} description={t('hr.geo_hint')} />
      {q.isPending ? <div className="p-5"><Skeleton className="h-24" /></div> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <div className="grid gap-5 p-5">
          <Field label={t('hr.geo_mode')}>
            <Select value={q.data.mode} disabled={!writable || save.isPending} onChange={(e) => void run({ mode: e.target.value as GeofenceMode }, t('hr.geo_saved'))} className="max-w-md">
              {MODES.map((m) => <option key={m} value={m}>{t(`hr.geo_${m}`)}</option>)}
            </Select>
          </Field>
          <div>
            <div className="mb-2 text-[13px] font-medium text-text">{t('hr.geo_offices')}</div>
            {q.data.locations.length === 0 ? <p className="text-sm text-muted">{t('hr.geo_no_offices')}</p> : (
              <ul className="divide-y divide-border rounded-md border border-border">
                {q.data.locations.map((l) => (
                  <li key={l.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                    <MapPin className="size-4 shrink-0 text-brand" aria-hidden />
                    <span className="min-w-0 flex-1"><span className="font-medium text-text">{l.name}</span>
                      <span className="block text-xs text-muted">{t('hr.geo_radius_note', { radius: l.radius_m })} {l.lat.toFixed(5)}, {l.lng.toFixed(5)}</span></span>
                    <a href={`https://www.google.com/maps?q=${l.lat},${l.lng}`} target="_blank" rel="noopener noreferrer" className="text-muted hover:text-brand" aria-label={t('hr.geo_view_map')} title={t('hr.geo_view_map')}><ExternalLink className="size-4" aria-hidden /></a>
                    {writable && <Button variant="ghost" size="icon" className="size-8" aria-label={t('hr.delete_named', { name: l.name })} onClick={() => void run({ remove: l.id }, t('crm.deleted'))}><Trash2 className="size-4" aria-hidden /></Button>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {writable && (
            <form className="grid gap-3 rounded-md border border-dashed border-border-strong p-4 sm:grid-cols-[1.4fr_1fr_1fr_110px]"
              onSubmit={(e) => { e.preventDefault(); if (!valid) return; void run({ add: { name: n.name.trim(), lat, lng, radius_m: Math.round(radius) } }, t('hr.geo_added')).then((ok) => ok && setN({ name: '', lat: '', lng: '', radius: '150' })); }}>
              <Field label={t('hr.geo_name')}><Input value={n.name} maxLength={80} placeholder={t('hr.geo_name_placeholder')} onChange={(e) => setN({ ...n, name: e.target.value })} /></Field>
              <Field label={t('hr.geo_lat')}><Input inputMode="decimal" value={n.lat} onChange={(e) => setN({ ...n, lat: e.target.value })} placeholder="10.8050" /></Field>
              <Field label={t('hr.geo_lng')}><Input inputMode="decimal" value={n.lng} onChange={(e) => setN({ ...n, lng: e.target.value })} placeholder="78.6856" /></Field>
              <Field label={t('hr.geo_radius')}><Input type="number" min={25} max={5000} value={n.radius} onChange={(e) => setN({ ...n, radius: e.target.value })} /></Field>
              <div className="flex flex-wrap gap-2 sm:col-span-4">
                <Button variant="secondary" loading={locating} onClick={here}><Crosshair className="size-4" aria-hidden />{locating ? t('hr.geo_locating') : t('hr.geo_use_here')}</Button>
                <Button type="submit" disabled={!valid} loading={save.isPending}><Plus className="size-4" aria-hidden />{t('common.add')}</Button>
              </div>
            </form>
          )}
        </div>
      )}
    </Card>
  );
}
