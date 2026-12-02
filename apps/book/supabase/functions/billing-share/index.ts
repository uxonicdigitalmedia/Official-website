// GET /functions/v1/billing-share?t=<share_token> — public link a customer can open without an account.
// Only issued (non-draft, non-void invoice) documents resolve. Uses the service role after the token lookup.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { SECRET_KEY, SUPABASE_URL } from '../_shared/keys.ts';
import { buildDocumentPdf } from '../_shared/document-pdf.ts';
import { fileName, loadDocument } from '../_shared/load-document.ts';

Deno.serve(async (req) => {
  const token = new URL(req.url).searchParams.get('t') ?? '';
  if (!/^[0-9a-f]{36}$/.test(token)) return new Response('Not found', { status: 404 });
  const db = createClient(SUPABASE_URL(), SECRET_KEY(), { auth: { persistSession: false } });
  const { data: ref } = await db.rpc('document_by_share_token', { p_token: token });
  if (!ref) return new Response('Not found', { status: 404 });
  const doc = await loadDocument(db, ref.kind, ref.id);
  if (!doc) return new Response('Not found', { status: 404 });
  const pdf = await buildDocumentPdf(doc);
  return new Response(pdf.slice(), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${fileName(doc)}"`,
      'Cache-Control': 'private, max-age=60',
      'X-Robots-Tag': 'noindex',
      'Access-Control-Allow-Origin': '*',
    },
  });
});
