'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import type { User } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import './Navbar.css'

interface NavLinkItem {
  href: string
  label: string
  ready: boolean
}

interface UserProfileInfo {
  name: string
  roleLabel: string
  roleKey: 'admin' | 'vendas' | 'producao'
}

const NAV_ITEMS: NavLinkItem[] = [
  { href: '/login', label: 'INÍCIO', ready: true },
  { href: '/estoque', label: 'ESTOQUE', ready: true },
  { href: '/receitas', label: 'RECEITAS', ready: true },
  { href: '/cardapio', label: 'CARDÁPIO', ready: true },
  { href: '/pedidos', label: 'PEDIDOS', ready: true },
  { href: '/dashboard', label: 'DASHBOARD', ready: false },
]

function mapRoleDisplay(rawRole: unknown): {
  roleLabel: string
  roleKey: 'admin' | 'vendas' | 'producao'
} {
  const normalized = String(rawRole ?? '').trim().toLowerCase()
  if (normalized === 'admin' || normalized === 'administrador') {
    return { roleLabel: 'Admin', roleKey: 'admin' }
  }
  if (
    normalized === 'producao' ||
    normalized === 'produção' ||
    normalized === 'cozinha'
  ) {
    return { roleLabel: 'Produção', roleKey: 'producao' }
  }
  return { roleLabel: 'Vendas', roleKey: 'vendas' }
}

export default function Navbar() {
  const pathname = usePathname()
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])

  const [user, setUser] = useState<User | null>(null)
  const [profileInfo, setProfileInfo] = useState<UserProfileInfo | null>(null)
  const [loggingOut, setLoggingOut] = useState(false)

  useEffect(() => {
    let activeMount = true

    async function loadUserAndProfile(currentUser: User | null) {
      if (!activeMount) return

      if (!currentUser) {
        setUser(null)
        setProfileInfo(null)
        return
      }

      setUser(currentUser)

      const fallbackName =
        (currentUser.user_metadata?.full_name as string | undefined)?.trim() ||
        currentUser.email?.split('@')[0] ||
        'Usuário'

      const fallbackRole = mapRoleDisplay(currentUser.user_metadata?.role)

      const { data: profileRow } = await supabase
        .from('profiles')
        .select('full_name, role, active')
        .eq('id', currentUser.id)
        .maybeSingle()

      if (!activeMount) return

      if (profileRow && profileRow.active === false) {
        await supabase.auth.signOut()
        setUser(null)
        setProfileInfo(null)
        router.replace('/login')
        router.refresh()
        return
      }

      const resolvedRole = mapRoleDisplay(profileRow?.role ?? fallbackRole.roleKey)
      setProfileInfo({
        name: (profileRow?.full_name as string | null)?.trim() || fallbackName,
        roleLabel: resolvedRole.roleLabel,
        roleKey: resolvedRole.roleKey,
      })
    }

    supabase.auth.getUser().then(({ data }) => {
      loadUserAndProfile(data.user ?? null)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      loadUserAndProfile(session?.user ?? null)
    })

    return () => {
      activeMount = false
      subscription.unsubscribe()
    }
  }, [supabase, router])

  useEffect(() => {
    if (!user && 
        pathname && 
        pathname !== '/login'&&
        pathname !== '/redefinir-senha'
       ) {
      router.replace('/login')
    }
  }, [user, pathname, router])

  async function handleLogout() {
    if (loggingOut) return
    setLoggingOut(true)
    await supabase.auth.signOut()
    setUser(null)
    setProfileInfo(null)
    setLoggingOut(false)
    router.replace('/login')
    router.refresh()
  }

  const showNavigationLinks = Boolean(user) && pathname !== '/login'

  return (
    <header className="wicakes-navbar">
      <div className="wicakes-navbar-inner">
        <Link href={user ? '/' : '/login'} className="wicakes-navbar-brand">
          <img src="/Wicakes_logo.webp" alt="Logo WI CAKES" className="wicakes-navbar-logo" />
          <div className="wicakes-navbar-title-wrap">
            <span className="wicakes-navbar-name">WI CAKES</span>
            <span className="wicakes-navbar-sub">Delícias</span>
          </div>
        </Link>

        {showNavigationLinks && (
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
        )}

        {showNavigationLinks && profileInfo && (
          <div className="wicakes-session-box">
            <div className="wicakes-session-meta" title={user?.email || ''}>
              <span className="wicakes-session-name">{profileInfo.name}</span>
              <span
                className={`wicakes-session-badge wicakes-session-badge--${profileInfo.roleKey}`}
              >
                {profileInfo.roleLabel}
              </span>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="wicakes-logout-btn"
              title="Sair do sistema e bloquear páginas internas"
            >
              {loggingOut ? 'Saindo...' : 'Sair'}
            </button>
          </div>
        )}
      </div>
    </header>
  )
}