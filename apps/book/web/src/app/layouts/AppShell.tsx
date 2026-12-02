import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import {
  Check, ChevronsUpDown, CircleHelp, House, LayoutGrid, LogOut, Menu, Monitor, Moon, Plus, Settings, Sun, UserRound, Users,
  type LucideIcon,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { singleApp } from '@/lib/modules';
import { useAuth } from '@/lib/auth';
import { requestWelcomeEmail } from '@/lib/accountEmail';
import { useOrgBusiness } from '@/lib/business';
import { OrgProvider, useOrg, useOrgQuery } from '@/lib/org';
import { rememberWorkspace, useWorkspaces } from '@/lib/workspaces';
import { applyTheme, getThemePref, type ThemePref } from '@/lib/theme';
import { daysUntil, formatDate } from '@/lib/format';
import { Avatar, Button, Dialog, DropdownMenu, ErrorState, PageSkeleton, cn } from '@/components/ui';
import { MODULES } from '../moduleRegistry';
import { Logo } from './Logo';
import { NotificationBell } from '@/modules/core/notifications/NotificationBell';
import { WorkspaceBlocked, WorkspaceNotFound } from '@/modules/core/home/WorkspaceNotFound';
import { BusinessPrompt } from '@/modules/core/business/BusinessPrompt';
import { useMyProfile } from '@/modules/core/settings/api';

/** /:orgSlug — loads the workspace (RLS decides whether it exists for this user) then renders the shell. */
export function WorkspaceRoute() {
  const { orgSlug } = useParams();
  const q = useOrgQuery(orgSlug);
  const { user } = useAuth();

  useEffect(() => {
    if (q.data && orgSlug) rememberWorkspace(orgSlug);
  }, [q.data, orgSlug]);
  useEffect(() => {
    if (q.data) requestWelcomeEmail(user?.id); // once per user, first time they're inside a workspace
  }, [q.data, user?.id]);

  if (q.isPending) return <ShellFrame><PageSkeleton /></ShellFrame>;
  if (q.isError) return <ShellFrame><ErrorState error={q.error} onRetry={() => q.refetch()} /></ShellFrame>;
  if (!q.data) return <MissingWorkspace slug={orgSlug ?? ''} />;
  return (
    <OrgProvider org={q.data.org} access={q.data.access} refresh={q.refetch}>
      <AppShell />
    </OrgProvider>
  );
}

/** Not found — or one of mine that UXONIC has blocked. */
function MissingWorkspace({ slug }: { slug: string }) {
  const blocked = useQuery({
    queryKey: ['workspace-blocked', slug],
    queryFn: async () => (await supabase.rpc('workspace_blocked', { p_slug: slug })).data === true,
  });
  if (blocked.isPending) return <ShellFrame><PageSkeleton /></ShellFrame>;
  return blocked.data ? <WorkspaceBlocked /> : <WorkspaceNotFound />;
}

function ShellFrame({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-6xl px-4 py-10 sm:px-8">{children}</div>;
}

/** "Books" for UXONIC Books, or the app's short name ("CRM") on a single-app plan. */
function useProductLabel() {
  const { t } = useTranslation();
  const { access } = useOrg();
  const app = singleApp(access);
  return app ? t(`modules.${app}.short`) : 'Books';
}

function AppShell() {
  const loc = useLocation();
  const { t } = useTranslation();
  const product = useProductLabel();
  // The drawer belongs to the page it was opened on, so navigating closes it.
  const [drawerPath, setDrawerPath] = useState<string | null>(null);
  const drawer = drawerPath === loc.pathname;
  const setDrawer = (open: boolean) => setDrawerPath(open ? loc.pathname : null);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[256px_1fr] print:block">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2">
        {t('shell.skip_to_content')}
      </a>
      <aside className="sticky top-0 hidden h-dvh border-r border-border bg-surface lg:block print:hidden">
        <Sidebar />
      </aside>
      <Dialog open={drawer} onClose={() => setDrawer(false)} side="left" title={<Logo product={product} />} className="lg:hidden">
        <Sidebar inDrawer />
      </Dialog>
      <div className="min-w-0">
        <Topbar onMenu={() => setDrawer(true)} />
        <Banners />
        <main id="main" className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-8 print:max-w-none print:p-0">
          <Outlet />
        </main>
      </div>
      <BusinessPrompt />
    </div>
  );
}

function SideLink({ to, icon: Icon, label, end, badge }: { to: string; icon: LucideIcon; label: string; end?: boolean; badge?: React.ReactNode }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn('flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors',
          isActive ? 'bg-brand-soft font-semibold text-text' : 'text-body hover:bg-surface-2 hover:text-text')
      }
    >
      {({ isActive }) => (
        <>
          <Icon className={cn('size-4 shrink-0', isActive ? 'text-brand' : 'text-muted')} aria-hidden />
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {badge}
        </>
      )}
    </NavLink>
  );
}

function Sidebar({ inDrawer = false }: { inDrawer?: boolean }) {
  const { t } = useTranslation();
  const { org, access, hasModule, can } = useOrg();
  const features = useOrgBusiness(org.id).data?.features ?? {};
  const product = useProductLabel();
  const app = singleApp(access);
  const base = `/${org.slug}`;

  return (
    <nav aria-label={t('shell.main_nav')} className="flex h-full flex-col gap-1 overflow-y-auto p-3">
      {!inDrawer && <Link to={base} className="mb-3 px-2 py-2"><Logo product={product} /></Link>}
      <WorkspaceSwitcher />
      <div className="mt-3 grid gap-0.5">
        <SideLink to={base} end icon={House} label={t('shell.overview')} />
      </div>

      {MODULES.filter((m) => hasModule(m.key) && m.nav.length > 0).map((m) => (
        <div key={m.key} className="mt-4">
          <div className="px-3 pb-1 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">{t(m.nameKey)}</div>
          {m.nav.filter((n) => (!n.permission || can(n.permission)) && !(n.unless && hasModule(n.unless)) && (!n.feature || features[n.feature] === true)).map((n) => (
            <SideLink key={n.path} to={`${base}/${n.under ?? m.basePath}/${n.path}`} icon={n.icon} label={t(n.labelKey)} />
          ))}
        </div>
      ))}

      {/* Single-app plans see only their app. Admins get one quiet way to the full suite. */}
      {app && can('org.billing.manage') && (
        <Link to={`${base}/settings/subscription`} className="mt-5 rounded-lg border border-dashed border-border-strong p-3 text-sm hover:border-brand hover:bg-brand-soft/40">
          <span className="flex items-center gap-2 font-semibold text-text"><LayoutGrid className="size-4 text-brand" aria-hidden />{t('shell.upsell_title')}</span>
          <span className="mt-1 block text-xs text-muted">{t('shell.upsell_body')}</span>
        </Link>
      )}

      <div className="mt-4 grid gap-0.5 border-t border-border pt-4">
        <SideLink to={`${base}/team`} icon={Users} label={t('shell.team')} />
        <SideLink to={`${base}/settings`} icon={Settings} label={t('shell.settings')} />
        <SideLink to={`${base}/help`} icon={CircleHelp} label={t('shell.help')} />
      </div>
    </nav>
  );
}

function WorkspaceSwitcher() {
  const { t } = useTranslation();
  const { org, access } = useOrg();
  const ws = useWorkspaces();
  const nav = useNavigate();
  return (
    <DropdownMenu
      label={t('shell.switch_workspace')}
      align="start"
      trigger={({ props }) => (
        <button type="button" {...props} className="flex w-full items-center gap-3 rounded-lg border border-border bg-bg px-3 py-2.5 text-left hover:border-border-strong">
          <span className="grid size-8 shrink-0 place-items-center rounded-md bg-surface-ink font-display text-sm font-bold text-on-surface-ink">{org.name.charAt(0).toUpperCase()}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-text">{org.name}</span>
            <span className="block text-xs text-muted capitalize">{t(`roles.${access.role}`)}</span>
          </span>
          <ChevronsUpDown className="size-4 text-muted" aria-hidden />
        </button>
      )}
      items={[
        ...(ws.data ?? []).map((w) => ({
          label: <span className="flex-1 truncate">{w.name}</span>,
          icon: w.id === org.id ? <Check className="size-4 text-brand" aria-hidden /> : <span className="size-4" />,
          onSelect: () => nav(`/${w.slug}`),
        })),
        'separator' as const,
        { label: t('shell.new_workspace'), icon: <Plus className="size-4" aria-hidden />, onSelect: () => nav('/onboarding') },
      ]}
    />
  );
}

const THEME_ICON: Record<ThemePref, LucideIcon> = { light: Sun, dark: Moon, system: Monitor };

function ThemeToggle() {
  const { t } = useTranslation();
  const [pref, setPref] = useState<ThemePref>(getThemePref());
  const next: ThemePref = pref === 'light' ? 'dark' : pref === 'dark' ? 'system' : 'light';
  const Icon = THEME_ICON[pref];
  return (
    <Button variant="ghost" size="icon" onClick={() => { applyTheme(next); setPref(next); }} aria-label={t('shell.theme', { mode: t(`shell.theme_${pref}`) })} title={t('shell.theme', { mode: t(`shell.theme_${pref}`) })}>
      <Icon className="size-4" aria-hidden />
    </Button>
  );
}

function Topbar({ onMenu }: { onMenu: () => void }) {
  const { t } = useTranslation();
  const { org, hasModule } = useOrg();
  const { user } = useAuth();
  const profile = useMyProfile();
  const nav = useNavigate();
  const name = profile.data?.full_name ?? user?.email ?? '';

  const signOut = async () => {
    await supabase.auth.signOut();
    nav('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-border bg-bg/85 px-4 backdrop-blur sm:px-8 print:hidden">
      <Button variant="ghost" size="icon" className="-ml-2 lg:hidden" onClick={onMenu} aria-label={t('shell.open_menu')}>
        <Menu className="size-5" aria-hidden />
      </Button>
      <span className="truncate font-display text-[15px] font-semibold text-text lg:hidden">{org.name}</span>
      <div className="flex min-w-0 flex-1 justify-center px-2">
        <Suspense fallback={null}>
          {MODULES.filter((m) => m.TopbarSearch && hasModule(m.key)).slice(0, 1).map((m) => {
            const S = m.TopbarSearch!;
            return <div key={m.key} className="hidden w-full max-w-md md:block"><S /></div>;
          })}
        </Suspense>
      </div>
      <NotificationBell />
      <ThemeToggle />
      <DropdownMenu
        label={t('shell.account_menu')}
        trigger={({ props }) => (
          <button type="button" {...props} className="ml-1 rounded-full focus-visible:outline-2" aria-label={t('shell.account_menu')}>
            <Avatar name={name} src={profile.data?.avatar_url} />
          </button>
        )}
        items={[
          { label: <span className="min-w-0"><span className="block truncate font-semibold">{name}</span><span className="block truncate text-xs text-muted">{user?.email}</span></span>, onSelect: () => nav(`/${org.slug}/settings/profile`) },
          'separator',
          { label: t('shell.profile'), icon: <UserRound className="size-4" aria-hidden />, onSelect: () => nav(`/${org.slug}/settings/profile`) },
          { label: t('shell.settings'), icon: <Settings className="size-4" aria-hidden />, onSelect: () => nav(`/${org.slug}/settings`) },
          { label: t('shell.help'), icon: <CircleHelp className="size-4" aria-hidden />, onSelect: () => nav(`/${org.slug}/help`) },
          'separator',
          { label: t('shell.sign_out'), icon: <LogOut className="size-4" aria-hidden />, onSelect: signOut, danger: true },
        ]}
      />
    </header>
  );
}

function Banners() {
  const { t } = useTranslation();
  const { org, access, writable, can } = useOrg();
  const sub = access.subscription;
  const subLink = `/${org.slug}/settings/subscription`;

  if (access.org_status === 'suspended') {
    return <Banner tone="danger">{t('banners.suspended')}</Banner>;
  }
  if (!writable) {
    return (
      <Banner tone="danger" action={can('org.billing.manage') ? <Link to={subLink} className="font-semibold underline">{t('banners.renew_cta')}</Link> : undefined}>
        {t('banners.read_only')}
      </Banner>
    );
  }
  if (sub.status === 'active' && sub.manual && sub.current_period_end && daysUntil(sub.current_period_end) <= 7) {
    return (
      <Banner tone="warning" action={can('org.billing.manage') ? <Link to={subLink} className="font-semibold underline">{t('banners.renew_cta')}</Link> : undefined}>
        {t('banners.renew_soon', { count: daysUntil(sub.current_period_end), date: formatDate(sub.current_period_end, org.timezone), plan: sub.plan_name })}
      </Banner>
    );
  }
  if (sub.status === 'past_due') {
    return <Banner tone="warning" action={can('org.billing.manage') ? <Link to={subLink} className="font-semibold underline">{t('banners.update_payment')}</Link> : undefined}>{t('banners.past_due')}</Banner>;
  }
  if (sub.status === 'trialing') {
    const days = daysUntil(sub.trial_ends_at);
    return (
      <Banner tone="brand" action={can('org.billing.manage') ? <Link to={subLink} className="font-semibold underline">{t('banners.see_plans')}</Link> : undefined}>
        {t('banners.trial', { count: days, date: formatDate(sub.trial_ends_at, org.timezone), plan: sub.plan_name })}
      </Banner>
    );
  }
  return null;
}

function Banner({ tone, children, action }: { tone: 'brand' | 'warning' | 'danger'; children: React.ReactNode; action?: React.ReactNode }) {
  const cls = tone === 'danger' ? 'bg-danger-soft text-danger' : tone === 'warning' ? 'bg-warning-soft text-warning' : 'bg-brand-soft text-brand';
  return (
    <div role={tone === 'brand' ? 'status' : 'alert'} className={cn('flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-2 text-center text-[13px] print:hidden', cls)}>
      <span>{children}</span>
      {action}
    </div>
  );
}
