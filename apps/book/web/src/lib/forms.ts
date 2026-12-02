import { useForm, type UseFormProps } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import type { z } from 'zod';

/** react-hook-form + Zod, typed from the schema (input vs parsed output). */
export function useZodForm<S extends z.ZodType<Record<string, unknown>, Record<string, unknown>>>(
  schema: S,
  options?: Omit<UseFormProps<z.input<S>, unknown, z.output<S>>, 'resolver'>,
) {
  return useForm<z.input<S>, unknown, z.output<S>>({
    resolver: zodResolver(schema as never) as never,
    mode: 'onTouched',
    ...options,
  });
}

/** Zod messages are i18n keys — translate them for display. */
export function useFieldError() {
  const { t } = useTranslation();
  return (e: { message?: string | undefined } | undefined): string | undefined => (e?.message ? t(e.message) : undefined);
}
