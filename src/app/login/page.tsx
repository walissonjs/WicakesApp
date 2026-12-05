'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import Image from 'next/image'

export default function LoginPage() {
  const router = useRouter()
  const supabase = createClient()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)

    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })

    if (signInError) {
      setError('E-mail ou senha incorretos.')
      setLoading(false)
      return
    }

    // Busca o perfil para saber o role
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('role, active, full_name')
      .eq('id', data.user.id)
      .maybeSingle()

    if (profileError) {
      console.error('Erro ao buscar perfil:', profileError)
      await supabase.auth.signOut()
      setError('Erro ao carregar perfil. Tente novamente.')
      setLoading(false)
      return
    }

    if (!profile) {
      await supabase.auth.signOut()
      setError('Perfil não encontrado. Contate o administrador.')
      setLoading(false)
      return
    }

    if (profile.active === false) {
      await supabase.auth.signOut()
      setError('Usuário inativo. Contate o administrador.')
      setLoading(false)
      return
    }

    // Redireciona conforme o perfil
    if (profile.role === 'admin') {
      router.push('/estoque')
    } else if (profile.role === 'cozinha') {
      router.push('/pedidos')
    } else {
      router.push('/pedidos') // atendente
    }

    router.refresh()
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-header">
          <Image
            src="/Wicakes_logo.webp"
            alt="Wicakes Delícias"
            width={120}
            height={100}
            className="login-logo"
            priority
          />
          <h1>Wicakes</h1>
          <p>Acesso ao sistema de gestão</p>
        </div>

        <form onSubmit={handleLogin} className="login-form">
          <div className="login-field">
            <label htmlFor="email">E-mail</label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seu@email.com"
              required
              autoComplete="email"
            />
          </div>

          <div className="login-field">
            <label htmlFor="password">Senha</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              autoComplete="current-password"
            />
          </div>

          {error && <div className="login-error">{error}</div>}

          <button type="submit" className="login-button" disabled={loading}>
            {loading ? 'Entrando...' : 'Entrar'}
          </button>
        </form>
      </div>
    </div>
  )
}