import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CameraOff } from 'lucide-react';
import { Dialog } from '@/components/ui';

type Detector = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (o: { formats: string[] }) => Detector;

/**
 * Phone / laptop camera barcode reader. Uses the browser's BarcodeDetector where it exists
 * (Chrome on Android), else ZXing (loaded only when the camera opens — iPhone Safari, Firefox).
 */
export function CameraScanner({ onDetected, onClose }: { onDetected: (code: string) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const done = useRef(false);
  const cb = useRef(onDetected);
  useEffect(() => { cb.current = onDetected; }, [onDetected]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopZxing: (() => void) | null = null;
    let raf = 0;
    const hit = (code: string) => {
      if (done.current || !code) return;
      done.current = true;
      try { navigator.vibrate?.(60); } catch { /* ignore */ }
      cb.current(code.trim());
    };
    (async () => {
      try {
        const Native = (window as unknown as { BarcodeDetector?: DetectorCtor & { getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector;
        const formats = Native?.getSupportedFormats ? await Native.getSupportedFormats() : [];
        if (Native && formats.includes('ean_13')) {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
          const v = video.current!;
          v.srcObject = stream;
          await v.play();
          const det = new Native({ formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'qr_code'].filter((f) => formats.includes(f)) });
          const tick = async () => {
            if (done.current) return;
            try { const r = await det.detect(v); if (r[0]?.rawValue) { hit(r[0].rawValue); return; } } catch { /* frame not ready */ }
            raf = requestAnimationFrame(() => void tick());
          };
          void tick();
        } else {
          const { BrowserMultiFormatReader } = await import('@zxing/browser');
          const reader = new BrowserMultiFormatReader();
          const controls = await reader.decodeFromConstraints({ video: { facingMode: 'environment' }, audio: false }, video.current!, (res) => { if (res) hit(res.getText()); });
          stopZxing = () => controls.stop();
        }
      } catch (e) {
        const name = (e as { name?: string }).name;
        setError(name === 'NotAllowedError' ? t('erp.cam.denied') : name === 'NotFoundError' ? t('erp.cam.none') : t('erp.cam.failed'));
      }
    })();
    return () => {
      done.current = true;
      cancelAnimationFrame(raf);
      stopZxing?.();
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, [t]);

  return (
    <Dialog open onClose={onClose} size="md" title={t('erp.cam.title')} description={t('erp.cam.subtitle')}>
      {error ? (
        <p className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-3 text-sm text-danger"><CameraOff className="mt-0.5 size-4 shrink-0" aria-hidden />{error}</p>
      ) : (
        <div className="relative overflow-hidden rounded-lg bg-black">
          <video ref={video} className="aspect-[4/3] w-full object-cover" muted playsInline />
          <div aria-hidden className="pointer-events-none absolute inset-x-[12%] top-1/2 h-24 -translate-y-1/2 rounded-md border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
        </div>
      )}
    </Dialog>
  );
}
