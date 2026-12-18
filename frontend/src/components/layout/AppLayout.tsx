import { useEffect, useRef, useState, Suspense } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

function Navigation() {
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const { pathname } = useLocation()

  return (
    <header className="site-header">
      <div className="page-width header-content">
        <Link className="wordmark" to="/" aria-label="CHOPFRAME home">
          CHOP<span>FRAME</span>
        </Link>
        <div
          className="navigation"
          onKeyDown={(event) => {
            if (event.key === 'Escape' && open) {
              setOpen(false)
              toggle.current?.focus()
            }
          }}
        >
          <Button
            ref={toggle}
            variant="neutral"
            className="menu-toggle md:hidden"
            aria-expanded={open}
            aria-controls="primary-navigation"
            onClick={() => setOpen(!open)}
          >
            {open ? 'Close' : 'Menu'}
          </Button>
          <nav
            id="primary-navigation"
            className={`primary-navigation${open ? ' is-open' : ''}`}
            aria-label="Main navigation"
          >
            <Button
              render={
                <NavLink
                  to="/"
                  end
                  onClick={() => {
                    setOpen(false)
                    toggle.current?.focus()
                  }}
                />
              }
              nativeButton={false}
              variant={pathname === '/' ? 'default' : 'neutral'}
            >
              Home
            </Button>
            <Button
              render={
                <NavLink
                  to="/upload"
                  onClick={() => {
                    setOpen(false)
                    toggle.current?.focus()
                  }}
                />
              }
              nativeButton={false}
              variant={pathname.startsWith('/upload') ? 'default' : 'neutral'}
            >
              Upload video
            </Button>
          </nav>
        </div>
      </div>
    </header>
  )
}

export default function AppLayout() {
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  const previousPath = useRef(pathname)

  useEffect(() => {
    if (previousPath.current !== pathname) {
      main.current?.focus()
      window.scrollTo(0, 0)
      previousPath.current = pathname
    }
  }, [pathname])

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <Navigation />
      <main
        id="main-content"
        ref={main}
        tabIndex={-1}
        className="page-width page-content"
      >
        <Suspense
          fallback={
            <div className="page-width py-10 space-y-3">
              <Skeleton className="h-10 w-2/3" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          }
        >
          <Outlet />
        </Suspense>
      </main>
      <footer className="site-footer">
        <div className="page-width footer-content">
          <Link to="/" className="footer-brand">
            CHOPFRAME
          </Link>
          <p>From footage to flavour.</p>
        </div>
      </footer>
    </div>
  )
}
