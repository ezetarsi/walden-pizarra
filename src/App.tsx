import { lazy, Suspense, type CSSProperties } from 'react'
import { MotionConfig } from 'motion/react'
import { Toaster } from 'sonner'
import { Redirect, Route, Switch, useLocation, useRoute } from 'wouter'
import { AuthProvider, useAuth } from '@/lib/auth'
import { readNextParam } from '@/lib/nav'
import { useTheme } from '@/lib/theme'
import { TooltipProvider } from '@/ui'
import { BoardLoading } from '@/components/BoardLoading'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { RequireAuth } from '@/components/RequireAuth'
import { SplashScreen } from '@/components/SplashScreen'
import { DashboardPage } from '@/pages/DashboardPage'
import { LoginPage } from '@/pages/LoginPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import '@/pages/pages.css'

/** El lienzo (React Flow + Yjs) se carga aparte: login y dashboard no lo necesitan. */
const BoardPage = lazy(() => import('@/board/BoardPage'))
/** El plan (zod + timeline) también va aparte. */
const PlanPage = lazy(() => import('@/pages/PlanPage'))

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <TooltipProvider>
          <AppRoutes />
          <AppToaster />
        </TooltipProvider>
      </AuthProvider>
    </MotionConfig>
  )
}

function AppRoutes() {
  const [location] = useLocation()
  return (
    <ErrorBoundary resetKey={location}>
      <Switch>
        <Route path="/login">
          <LoginRoute />
        </Route>
        <Route path="/">
          <RequireAuth>
            <DashboardPage />
          </RequireAuth>
        </Route>
        <Route path="/plan/:tab?">
          <RequireAuth>
            <Suspense fallback={<SplashScreen />}>
              <PlanPage />
            </Suspense>
          </RequireAuth>
        </Route>
        <Route path="/b/:boardId">
          {(params) => (
            <RequireAuth>
              <Suspense fallback={<BoardLoading />}>
                <BoardPage key={params.boardId} boardId={params.boardId} />
              </Suspense>
            </RequireAuth>
          )}
        </Route>
        <Route>
          <NotFoundPage />
        </Route>
      </Switch>
    </ErrorBoundary>
  )
}

/** /login: si ya hay sesión, vuelve a `next` (o al inicio). */
function LoginRoute() {
  const { status } = useAuth()
  if (status === 'loading') return <SplashScreen />
  if (status === 'authed') return <Redirect to={readNextParam()} replace />
  return <LoginPage />
}

/**
 * Márgenes de los toasts. En la pizarra suben por encima del dock (bottom 16px, ~54px de alto)
 * y de la barra de presentación, para no taparlos ni robarles el click mientras están en hover
 * (sonner pausa el timer). En celular también libran los controles de zoom (bottom 76px).
 * Arriba no van: chocarían con los banners de conexión/presencia.
 */
const TOAST_OFFSET = { top: 20, right: 20, bottom: 20, left: 20 }
const TOAST_OFFSET_MOBILE = { top: 16, right: 16, bottom: 16, left: 16 }
const BOARD_TOAST_OFFSET = { ...TOAST_OFFSET, bottom: 92 }
const BOARD_TOAST_OFFSET_MOBILE = { ...TOAST_OFFSET_MOBILE, bottom: 124 }

/** Toasts con los tokens del tema (vidrio, bordes y tipografía de la app). */
function AppToaster() {
  const { theme } = useTheme()
  const [onBoard] = useRoute('/b/:boardId')
  return (
    <Toaster
      theme={theme}
      position="bottom-center"
      gap={10}
      offset={onBoard ? BOARD_TOAST_OFFSET : TOAST_OFFSET}
      mobileOffset={onBoard ? BOARD_TOAST_OFFSET_MOBILE : TOAST_OFFSET_MOBILE}
      visibleToasts={4}
      toastOptions={{ className: 'wp-toast', duration: 4000 }}
      style={
        {
          '--normal-bg': 'color-mix(in oklab, var(--surface-solid) 92%, transparent)',
          '--normal-border': 'var(--line-strong)',
          '--normal-text': 'var(--fg)',
          '--border-radius': '14px',
          fontFamily: 'inherit',
        } as CSSProperties
      }
    />
  )
}
