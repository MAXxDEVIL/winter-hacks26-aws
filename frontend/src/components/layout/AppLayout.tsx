import { useEffect, useRef, useState, Suspense } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { BrutalButton } from '../ui/BrutalButton'
import { LoadingSkeleton } from '../ui/LoadingSkeleton'

function Navigation() {
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)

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
          <BrutalButton
            ref={toggle}
            variant="secondary"
            className="menu-toggle"
            aria-expanded={open}
            aria-controls="primary-navigation"
            onClick={() => setOpen(!open)}
          >
            {open ? 'Close' : 'Menu'}
          </BrutalButton>
          <nav
            id="primary-navigation"
            className={`primary-navigation${open ? ' is-open' : ''}`}
            aria-label="Main navigation"
          >
            <NavLink to="/" end onClick={() => setOpen(false)}>
              Home
            </NavLink>
            <NavLink
              to="/upload"
              className="brutal-button brutal-button--primary"
              onClick={() => setOpen(false)}
            >
              Upload video
            </NavLink>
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
      <Navigation key={pathname} />
      <main
        id="main-content"
        ref={main}
        tabIndex={-1}
        className="page-width page-content"
      >
        <Suspense fallback={<LoadingSkeleton />}>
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
