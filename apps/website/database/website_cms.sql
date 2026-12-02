-- Run once in the WEBSITE Supabase SQL editor (not the Books database).
-- Drafts are private. All reads/writes go through the website's authenticated API.
BEGIN;
CREATE TABLE IF NOT EXISTS public.website_cms (
  id integer PRIMARY KEY CHECK (id = 1),
  document jsonb NOT NULL DEFAULT '{}'::jsonb,
  version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.website_cms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.website_cms FROM anon, authenticated;
GRANT ALL ON public.website_cms TO service_role;
INSERT INTO public.website_cms (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Dedicated public image bucket. Uploads use the authenticated server service key.
INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES ('website-media','website-media',true,2097152,ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET public=true,file_size_limit=2097152,
  allowed_mime_types=ARRAY['image/jpeg','image/png','image/webp'];
COMMIT;
