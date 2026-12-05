'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import './Navbar.css'

interface NavLinkItem {
  href: string
  label: string
  ready: boolean
}

const NAV_ITEMS: NavLinkItem[] = [
  { href: '/login', label: 'INÍCIO', ready: true},
  { href: '/estoque', label: 'ESTOQUE', ready: true },
  { href: '/receitas', label: 'RECEITAS', ready: true },
  { href: '/cardapio', label: 'CARDÁPIO', ready: true },
  { href: '/pedidos', label: 'PEDIDOS', ready: true },
  { href: '/dashboard', label: 'DASHBOARD', ready: false },
]

export default function Navbar() {
  const pathname = usePathname()

  return (
    <header className="wicakes-navbar">
      <div className="wicakes-navbar-inner">
        <Link href="/" className="wicakes-navbar-brand">
          <img src="Wicakes_logo.webp" className="wicakes-navbar-logo" />
          <div className="wicakes-navbar-title-wrap">
            <span className="wicakes-navbar-name">WI CAKES</span>
            <span className="wicakes-navbar-sub">
              Delícias
            </span>
          </div>
        </Link>

        <nav className="wicakes-navbar-links" aria-label="Navegação principal">
          {NAV_ITEMS.map((item) => {
            const isActive =
              pathname === item.href ||
              (item.href !== '/' && pathname?.startsWith(`${item.href}/`))

            const className = isActive
              ? 'wicakes-nav-item wicakes-nav-item--active'
              : item.ready
              ? 'wicakes-nav-item'
              : 'wicakes-nav-item wicakes-nav-item--upcoming'

            return (
              <Link
                key={item.href}
                href={item.href}
                className={className}
                title={
                  item.ready
                    ? `Ir para ${item.label}`
                    : `${item.label} (próxima etapa)`
                }
              >
                {item.label}
              </Link>
            )
          })}
        </nav>
      </div>
    </header>
  )
}