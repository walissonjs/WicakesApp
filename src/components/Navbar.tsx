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
  { href: '/estoque', label: 'Estoque', ready: true },
  { href: '/receitas', label: 'Receitas', ready: true },
  { href: '/cardapio', label: 'Cardápio', ready: true },
  { href: '/pedidos', label: 'Pedidos', ready: false },
  { href: '/dashboard', label: 'Dashboard', ready: false },
]

export default function Navbar() {
  const pathname = usePathname()

  return (
    <header className="wicakes-navbar">
      <div className="wicakes-navbar-inner">
        <Link href="/estoque" className="wicakes-navbar-brand">
          <span className="wicakes-navbar-dot" />
          <div className="wicakes-navbar-title-wrap">
            <span className="wicakes-navbar-name">WI CAKES</span>
            <span className="wicakes-navbar-sub">
              Bolos · Doces · Salgados · Pizzas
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