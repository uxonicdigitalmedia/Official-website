# UXONIC company website and internal tools

This folder contains the company homepage, careers and internship forms, contact/legal pages, website admin, API functions and UXONIC's internal ERP.

All dedicated **UXONIC Books** files now live in the sibling **`../book/`** folder:

- Marketing pages: `../book/marketing/`
- Books admin screen/assets: `../book/integrations/website/admin/`
- Books API implementation: `../book/integrations/website/api/books.js`
- Books React app: `../book/web/`
- Marketing page generator: `../book/docs/marketing/build-suite.mjs`

`api/admin/books.js` is only a routing adapter supplying website authentication, CORS and email helpers. The local server mounts Books public assets at the same `/books/` and `/admin/books...` URLs.

## Local development

Run `npm run dev` here, or `npm run dev:website` from the parent workspace. Website server configuration remains in this folder's `.env.local`. Live Server does not support the sibling Books mounts or API functions.

## Deployment

From the parent workspace run `npm run build:website`, then use the generated `.build/website` directory as the website deployment project. It contains Vercel configuration and the combined public/API files; private files and application/database source are excluded. Production environment values remain configured on the hosting service.

Website-only Git deployments must be updated to build from the combined repository with the root build script. See the parent README for the required layout. No hosting settings were changed by this reorganization.

The internal `/erp/` application is for UXONIC's own staff and clients. The Books product ERP is in `../book/web/src/modules/erp/`.

## Admin-managed website and portfolio

Use **Admin → Website Content** for public page copy/images/links and **Admin → Our Work** for projects, categories, draft/publish and featured cards. The one-time database setup and operational details are in [docs/WEBSITE-CMS.md](docs/WEBSITE-CMS.md). Run `database/website_cms.sql` in the website Supabase project before publishing content.
