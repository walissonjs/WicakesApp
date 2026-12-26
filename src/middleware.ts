import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

type AppRole = 'admin' | 'vendas' | 'producao'

function mapDbRoleToAppRole(rawRole: unknown): AppRole {
  const normalized = String(rawRole ?? '').trim().toLowerCase()

  if (normalized === 'admin' || normalized === 'administrador') return 'admin'
  if (
    normalized === 'cozinha' ||
    normalized === 'producao' ||
    normalized === 'produção'
  ) {
    return 'producao' // Cozinha / Produção
  }
  return 'vendas' // atendente e demais
}

// Rotas permitidas por perfil
const ROLE_ROUTES: Record<AppRole, string[]> = {
  admin: ['/',
    '/estoque',
    '/receitas',
    '/cardapio',
    '/pedidos',
    '/dashboard',
    '/usuarios',
    '/producao'],

  producao: ['/',
    '/estoque',
    '/pedidos',
    '/producao'],

  vendas: ['/',
    '/cardapio',
    '/pedidos'],
}

function canAccessRoute(role: AppRole, pathname: string): boolean {
  const allowed = ROLE_ROUTES[role]

  return allowed.some((route) => {
    if (route === '/') return pathname === '/'
    return pathname === route || pathname.startsWith(`${route}/`)
  })
}

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const pathname = request.nextUrl.pathname

  const isPublicRoute =
    pathname === '/login' || pathname === '/redefinir-senha' ||
    pathname.startsWith('/api/')

  // Não logado → só rotas públicas
  if (!user && !isPublicRoute) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }

  // Logado tentando acessar /login → home
  if (user && pathname === '/login') {
    const url = request.nextUrl.clone()
    url.pathname = '/'
    return NextResponse.redirect(url)
  }

  // Logado em rota protegida → valida role
  if (user && !isPublicRoute) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role, active')
      .eq('id', user.id)
      .maybeSingle()

    // Sem perfil ou inativo → força login
    if (!profile || profile.active === false) {
      await supabase.auth.signOut()
      const url = request.nextUrl.clone()
      url.pathname = '/login'
      return NextResponse.redirect(url)
    }

    const appRole = mapDbRoleToAppRole(profile.role)

    if (!canAccessRoute(appRole, pathname)) {
      // Sem permissão → manda para a home (ou pedidos, se preferir)
      const url = request.nextUrl.clone()
      url.pathname = '/'
      return NextResponse.redirect(url)
    }
  }

  return response
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|api/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}