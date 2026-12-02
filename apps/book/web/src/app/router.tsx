import { createBrowserRouter } from 'react-router';
import { RequireAuth, RedirectIfAuthed } from './guards';
import { AuthLayout } from './layouts/AuthLayout';
import { WorkspaceRoute } from './layouts/AppShell';
import { RouteError } from './RouteError';
import { ModuleGate } from './ModuleRoute';
import { MODULES } from './moduleRegistry';
import { LoginPage } from '@/modules/core/auth/LoginPage';
import { SignupPage } from '@/modules/core/auth/SignupPage';
import { CheckEmailPage } from '@/modules/core/auth/CheckEmailPage';
import { ForgotPage } from '@/modules/core/auth/ForgotPage';
import { ResetPage } from '@/modules/core/auth/ResetPage';
import { AuthCallbackPage } from '@/modules/core/auth/AuthCallbackPage';
import { RootRedirect } from '@/modules/core/home/RootRedirect';
import { NotFoundPage } from '@/modules/core/home/WorkspaceNotFound';
import { CreateWorkspacePage } from '@/modules/core/onboarding/CreateWorkspacePage';
import { CompanyStepPage } from '@/modules/core/onboarding/CompanyStepPage';
import { TeamStepPage } from '@/modules/core/onboarding/TeamStepPage';
import { BusinessStepPage } from '@/modules/core/onboarding/BusinessStepPage';
import { BusinessSettings } from '@/modules/core/settings/BusinessSettings';
import { AcceptInvitePage } from '@/modules/core/invite/AcceptInvitePage';
import { OverviewPage } from '@/modules/core/overview/OverviewPage';
import { TeamPage } from '@/modules/core/team/TeamPage';
import { HelpPage } from '@/modules/core/help/HelpPage';
import { SettingsLayout } from '@/modules/core/settings/SettingsLayout';
import { OrganizationSettings } from '@/modules/core/settings/OrganizationSettings';
import { BillingDefaultsSettings } from '@/modules/core/settings/BillingDefaultsSettings';
import { SubscriptionSettings } from '@/modules/core/settings/SubscriptionSettings';
import { ProfileSettings } from '@/modules/core/settings/ProfileSettings';
import { SecuritySettings } from '@/modules/core/settings/SecuritySettings';

export const router = createBrowserRouter([
  {
    errorElement: <RouteError />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          {
            element: <RedirectIfAuthed />,
            children: [
              { path: 'login', element: <LoginPage /> },
              { path: 'signup', element: <SignupPage /> },
              { path: 'forgot', element: <ForgotPage /> },
            ],
          },
          { path: 'check-email', element: <CheckEmailPage /> },
          { path: 'reset', element: <ResetPage /> },
          { path: 'auth/callback', element: <AuthCallbackPage /> },
        ],
      },
      { path: 'invite/:token', element: <AcceptInvitePage /> },
      { path: 'd/:token', lazy: async () => ({ Component: (await import('@/modules/billing/SharePage')).SharePage }) }, // public customer link
      {
        element: <RequireAuth />,
        children: [
          { index: true, element: <RootRedirect /> },
          { path: 'onboarding', element: <CreateWorkspacePage /> },
          { path: 'onboarding/:orgSlug/business', element: <BusinessStepPage /> },
          { path: 'onboarding/:orgSlug/company', element: <CompanyStepPage /> },
          { path: 'onboarding/:orgSlug/team', element: <TeamStepPage /> },
          {
            path: ':orgSlug',
            element: <WorkspaceRoute />,
            children: [
              { index: true, element: <OverviewPage /> },
              { path: 'team', element: <TeamPage /> },
              { path: 'help', element: <HelpPage /> },
              {
                path: 'settings',
                element: <SettingsLayout />,
                children: [
                  { index: true, element: <OrganizationSettings /> },
                  { path: 'business', element: <BusinessSettings /> },
                  { path: 'billing-defaults', element: <BillingDefaultsSettings /> },
                  { path: 'subscription', element: <SubscriptionSettings /> },
                  { path: 'profile', element: <ProfileSettings /> },
                  { path: 'security', element: <SecuritySettings /> },
                ],
              },
              ...MODULES.map((m) => ({
                path: m.basePath,
                element: <ModuleGate module={m} />,
                children: [...m.routes, { path: '*', element: <NotFoundPage /> }],
              })),
              { path: '*', element: <NotFoundPage /> },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
