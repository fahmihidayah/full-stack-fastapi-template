import { prefix, type RouteConfig, route } from '@react-router/dev/routes'
import { flatRoutes } from '@react-router/fs-routes'

export default [
  // Dedicated logout action (outside :locale? so POST /logout never collides with :locale?)
  route('logout', './routes/logout.tsx'),

  // api no locale
  ...prefix(
    'api',
    await flatRoutes({
      rootDirectory: './routes/api',
      ignoredRouteFiles: ['**/*.test.ts', '**/*.test.tsx'],
    }),
  ),

  // admin no locale
  {
    id: 'admin-layout',
    file: './routes/admin.tsx',
    children: [
      ...prefix(
        'admin',
        await flatRoutes({
          rootDirectory: './routes/admin',
        }),
      ),
    ],
  },

  // authenticated user account area, no locale
  {
    id: 'account-layout',
    file: './routes/account.tsx',
    children: [
      ...prefix(
        'account',
        await flatRoutes({
          rootDirectory: './routes/account',
        }),
      ),
    ],
  },

  // public pages with locale support (placed last so explicit routes above match first)
  ...prefix(
    ':locale?',
    await flatRoutes({
      rootDirectory: './routes',
      ignoredRouteFiles: [
        '**/api/**',
        '**/admin/**',
        '**/admin.tsx',
        '**/account/**',
        '**/account.tsx',
        '**/logout.tsx',
        '**/*.test.ts',
        '**/*.test.tsx',
      ],
    }),
  ),
] satisfies RouteConfig
