'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import type { User } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import './Navbar.css'

type RoleKey = 'admin' | 'vendas' | 'producao'

interface NavLinkItem {
  href: string
  label: string
  roles: RoleKey[] // quem pode ver este item
}

interface UserProfileInfo {
  name: string
  roleLabel: string
  roleKey: RoleKey
}

const NAV_ITEMS: NavLinkItem[] = [
  { href: '/', label: 'INÍCIO', roles: ['admin', 'vendas', 'producao'] },
  { href: '/estoque', label: 'ESTOQUE', roles: ['admin', 'producao'] },
  { href: '/receitas', label: 'RECEITAS', roles: ['admin'] },
  { href: '/cardapio', label: 'CARDÁPIO', roles: ['admin', 'vendas'] },
  { href: '/pedidos', label: 'PEDIDOS', roles: ['admin', 'vendas'] },
  { href: '/dashboard', label: 'DASHBOARD', roles: ['admin'] },
  { href: '/usuarios', label: 'USUÁRIOS', roles: ['admin'] },
  { href: '/producao', label: 'PRODUÇÃO', roles: ['admin', 'producao']},
]

function mapRoleDisplay(rawRole: unknown): {
  roleLabel: string
  roleKey: RoleKey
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

  // atendente e qualquer outro → Vendas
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

  const showNavigationLinks = Boolean(user) && pathname !== '/login' && pathname !== '/redefinir-senha'

  const visibleItems = useMemo(() => {
    if (!profileInfo) return []
    return NAV_ITEMS.filter((item) => item.roles.includes(profileInfo.roleKey))
  }, [profileInfo])

  return (
    <header className="wicakes-navbar">
      <div className="wicakes-navbar-inner">
        <Link href={user ? '/' : '/login'} className="wicakes-navbar-brand">
          <Image   
            src="/Wicakes_logo.webp"
            alt="Logo WI CAKES"
            width={140}
            height={40}
            priority
            className="wicakes-navbar-logo"
          />
          <div className="wicakes-navbar-title-wrap">
            <span className="wicakes-navbar-name">WI CAKES</span>
            <span className="wicakes-navbar-sub">Delícias</span>
          </div>
        </Link>

        {showNavigationLinks && (
          <nav className="wicakes-navbar-links" aria-label="Navegação principal">
            {visibleItems.map((item) => {
              const isActive =
                pathname === item.href ||
                (item.href !== '/' && pathname?.startsWith(`${item.href}/`))

              const className = isActive
                ? 'wicakes-nav-item wicakes-nav-item--active'
                : 'wicakes-nav-item'

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={className}
                  title={`Ir para ${item.label}`}
                >
                  {item.label}
                </Link>
              )
            })}
          </nav>
        )}

        {showNavigationLinks && profileInfo && (
          <div className="wicakes-session">
            <div className="wicakes-session-text">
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
              title="Sair do sistema"
            >
              {loggingOut ? 'Saindo...' : 'Sair'}
            </button>
          </div>
        )}
      </div>
    </header>
  )
}