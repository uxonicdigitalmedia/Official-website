# Website Content and Our Work

## Activate once

1. Run `database/website_cms.sql` in the **website** Supabase project's SQL editor. It creates the private CMS document and a public image bucket. It does not overwrite existing website data.
2. Deploy the updated website using the parent workspace's `npm run build:website` output, with the existing website Supabase service-role key and admin JWT secret configured on the server.
3. Sign in to `/admin/`. Open **Website Content** or **Our Work**. Each page also has **First-time content storage setup → Get setup SQL**, including a link to the correct Supabase project's SQL editor.

No ongoing code changes or redeploys are needed for content edits, uploads or new project posts. The SQL migration has been prepared locally; it is not automatically applied to a remote database.

## Our Work

- Add a client/project name, industry, short description and image.
- Upload JPEG, PNG or WebP (up to 2 MB), or use an existing image URL.
- Assign one or more categories. Filters and category counts are calculated from published projects only.
- Save as **Draft** to keep a project private, then **Publish** when ready.
- Use display order to arrange projects; the lowest number comes first.
- **Featured** projects appear on Home and Services (first four in display order).
- Edit, unpublish or delete projects from the same admin screen.
- Manage category names in the category editor. Update projects using a category before removing that category.

The initial three projects come from the existing website. The reference screenshot is used for layout only; its client names/logos have not been presented as UXONIC clients.

## Website Content

Choose a page and section, or search for the text/image/contact detail you want to change. Edit copy, image URLs/uploads, links, counters, form hints, page metadata and section visibility. **Use original** removes an override. **Publish changes** saves only the edited fields.

Covered public HTML: the main Home/Services/Our Work/About/Contact experience, Careers, Internship, standalone Contact and all legal/policy pages. Job listings retain their existing Jobs admin workflow. Books plans/customer data retain the Books admin workflow; Books product marketing HTML remains in `apps/book/marketing/`.

HTML is deliberately not accepted in content text: it is rendered as text, preserving the surrounding layout. Links accept safe web URLs, site paths, mail and telephone links. Uploads reject SVG and mismatched MIME/signatures.

Page metadata edits are applied in the browser. Social preview crawlers that do not execute JavaScript still see the static fallback metadata in the generated HTML; changing those crawler snapshots requires updating the static build.

## Publishing and resilience

- Public pages fetch published content without caching, on load/focus and every 60 seconds.
- Database/API failures retain the site's original page copy. The portfolio shows an availability message until it can load verified published projects; already-loaded projects are retained on a refresh failure. This prevents unpublished defaults from reappearing during an outage.
- An intentionally empty published portfolio stays empty and shows the call to action.
- The admin disables publishing if it cannot load the database, rather than overwriting unknown content with defaults.
- Saves use a version check. If another admin/tab saved first, reload before applying your edits.
- Draft projects are never returned by the public API. `website_cms` has RLS enabled and no anon/authenticated table access. Only the service-role backend accesses it.
- Uploaded media is public. Unreferenced uploads are retained so other content is not accidentally broken; manage unused images through the website-media bucket when needed.

## Development

`assets/js/cms-schema.js` is the field registry; `data-cms-*` markers bind public HTML to it. After intentionally adding static website content, run the root `scripts/register-website-content.py`, review the diff and keep existing IDs stable. Do not regenerate legal HTML using the old static generator after CMS editing without restoring the existing markers/IDs: overrides depend on them.

The website API reuses `/api/admin/settings?cms=...`, adding no extra Vercel entrypoint. The old plain site-settings endpoint remains available for compatibility, but content editing now uses the versioned CMS document. The obsolete duplicate Join Our Team editor in Settings links to the new editor.

```bash
npm run test:cms                 # from apps/website
npm run test:cms:browser         # optional, local server on port 5508
```

Browser tests use an in-memory API fixture and do not write production data. They use the Books workspace's existing `playwright-core`; override `CHROME_PATH` and `CMS_TEST_URL` when needed. Live Supabase migration, image storage and email are separate integration checks.

Home moving logo strip: upload a separate **Home moving-strip logo** for each published, featured project in Admin → Our Work. The project image continues to appear on the full Our Work page. Projects without a logo are omitted from the home strip.
