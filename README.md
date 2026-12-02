# UXONIC — Folder guide

Everything dedicated to UXONIC Books lives in **`apps/book/`**. Company website and internal company tools live in **`apps/website/`**.

```text
apps/
├── book/                          All UXONIC Books source
│   ├── web/src/modules/
│   │   ├── crm/                   CRM application
│   │   ├── billing/               Billing application
│   │   ├── erp/                   Inventory / ERP application
│   │   ├── hr/                    HR application
│   │   └── core/                  Shared application features
│   ├── marketing/                 Public Books sales pages
│   │   ├── crm/ billing/ erp/ hr/  Sales page for each module
│   │   └── assets/                Marketing CSS, JS, public connection config
│   ├── integrations/website/
│   │   ├── admin/                 Books management screen, JS and CSS
│   │   └── api/books.js           Books platform API implementation
│   ├── packages/shared/           Shared schemas and helpers
│   ├── supabase/                  Books database, Edge Functions and tests
│   ├── scripts/                   Books operations scripts
│   ├── docs/marketing/            Marketing generator and original plan
│   ├── admin/                     Reserved future admin app
│   └── README.md                  Books setup instructions
└── website/                       Company website, admin and internal ERP
    ├── index.html                 Company homepage
    ├── admin/                     Jobs, applicants, enquiries and website settings
    ├── erp/                       UXONIC's own internal company ERP
    ├── api/admin/books.js         Small route adapter to apps/book implementation
    └── README.md                  Website instructions
```

Books ERP and the company's internal ERP are separate applications. The Books product's modules, data and integrations are all under `apps/book/`. Website navigation links and the small API adapter remain in the website because they connect it to Books.

## Run from this parent folder

Use Node.js 22.12 or newer. Existing dependencies and private env files were preserved with their applications.

```bash
npm run dev:website       # website: http://127.0.0.1:5501
npm run dev:books         # Books: http://localhost:5173 (second terminal)
```

If dependencies need installation:

```bash
npm run install:website
npm run install:books
```

```bash
npm run generate:book-pages  # regenerate Books marketing HTML
npm run typecheck:books
npm run test:books
npm run build:books          # Books frontend build
npm run build:website        # assemble deployable website into .build/website
```

## Website URLs and deployment

Public URLs remain `/books/`, `/books/crm/`, `/books/billing/`, `/books/erp/`, `/books/hr/`, `/admin/books.html` and `/api/admin/books`. The local website server mounts the public files from `apps/book/` and uses the Books API implementation through its adapter. Use `npm run dev:website`; a plain static Live Server cannot resolve these mounts or APIs.

For a future website deployment, run `npm run build:website` from this parent and use **`.build/website` as the deployment project directory**. It contains website public files, API functions, package files and Vercel config, with the Books files included at their existing URL paths. It excludes private env files, uploads, Git data, Books app source and database files. Set production env values on the hosting service. Do not edit generated files or deploy the parent folder directly.

**Deployment change:** the combined repository includes both applications and the root build script. Website CI must build from this root and deploy `.build/website` as its project directory, or publish the prepared artifact locally. Update the old website-only hosting configuration before merging this structure into a deployment branch. Current live deployments and hosting settings have not been changed. Books frontend deployment keeps its existing app build configuration.

## Git and configuration

The combined project is versioned in `https://github.com/uxonicdigitalmedia/Official-website` from this parent folder. Run Git commands here:

```bash
git status
```

The original website history is preserved in this repository. The prior Books repository metadata was retained locally under the ignored `.repo-history/book.git` directory; it is not uploaded. Books application source is now included as regular files in `apps/book/`.

Website/server integration env stays at `apps/website/.env.local`; Books browser env stays at `apps/book/web/.env.local` when present. Copy the corresponding `.env.example` on a new checkout and configure values privately. Books operations scripts read the sibling website env via `../website/.env.local`.

Open `UXONIC.code-workspace` for the full folder tree. Old `apps/books/` paths are now `apps/book/`.

### Vercel Git deployments

Set the Vercel project Root Directory to `apps/website`, with **Include files outside the root directory in the Build Step** enabled. Keep Framework Preset as Other and dashboard command overrides off. `apps/website/vercel.json` supplies the build command and `dist` output directory.

The build copies the website and Books marketing/admin pages into `apps/website/dist`. Only public files go into this directory; Vercel builds `apps/website/api` as server functions separately, including the imported Books handler. Keep existing environment variables in Vercel. Redeploy the feature branch and verify `/`, `/books/`, `/admin/`, and `/api/admin/settings?cms=public` before merging to `main`. The CMS migration must also be applied for publishing.

`npm run build:website` still creates the standalone `.build/website` deployment source for CLI deployments; it is not the Git project's Root Directory.
