'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import Image from 'next/image'

export default function LoginPage() {
  const router = useRouter()
  const supabase = createClient()

  const [mode, setMode] = useState<'login' | 'recover'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [infoMessage, setInfoMessage] = useState<string | null>(null)

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setInfoMessage(null)

    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })

    if (signInError) {
      setError('E-mail ou senha incorretos.')
      setLoading(false)
      return
    }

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

    if (profile.role === 'admin') {
      router.push('/estoque')
    } else if (profile.role === 'cozinha') {
      router.push('/pedidos')
    } else {
      router.push('/pedidos')
    }

    router.refresh()
  }

  async function handleRecoverPassword(e: React.FormEvent) {
    e.preventDefault()
    const trimmedEmail = email.trim()
    if (!trimmedEmail) {
      setError('Informe o e-mail cadastrado para recuperar a senha.')
      return
    }

    setLoading(true)
    setError(null)
    setInfoMessage(null)

    const redirectTo =
      typeof window !== 'undefined'
        ? `${window.location.origin}/login`
        : undefined

    const { error: resetError } = await supabase.auth.resetPasswordForEmail(
      trimmedEmail,
      redirectTo ? { redirectTo } : undefined
    )

    setLoading(false)

    if (resetError) {
      setError('Não foi possível enviar o e-mail de recuperação. Verifique o endereço e tente novamente.')
      return
    }

    setInfoMessage(
      'Se o e-mail estiver cadastrado, enviamos um link para redefinição de senha. Verifique sua caixa de entrada e spam.'
    )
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
          <p>
            {mode === 'login'
              ? 'Acesso ao sistema de gestão'
              : 'Recuperação de senha'}
          </p>
        </div>

        {mode === 'login' ? (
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

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '8px' }}>
              <button
                type="button"
                onClick={() => {
                  setMode('recover')
                  setError(null)
                  setInfoMessage(null)
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  color: 'inherit',
                }}
              >
                Esqueci minha senha
              </button>
            </div>

            {error && <div className="login-error">{error}</div>}
            {infoMessage && <div className="login-info">{infoMessage}</div>}

            <button type="submit" className="login-button" disabled={loading}>
              {loading ? 'Entrando...' : 'Entrar'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRecoverPassword} className="login-form">
            <div className="login-field">
              <label htmlFor="recover-email">E-mail cadastrado</label>
              <input
                id="recover-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seu@email.com"
                required
                autoComplete="email"
              />
            </div>

            {error && <div className="login-error">{error}</div>}
            {infoMessage && <div className="login-info">{infoMessage}</div>}

            <button type="submit" className="login-button" disabled={loading}>
              {loading ? 'Enviando...' : 'Enviar link de recuperação'}
            </button>

            <div style={{ display: 'flex', justifyContent: 'center', marginTop: '10px' }}>
              <button
                type="button"
                onClick={() => {
                  setMode('login')
                  setError(null)
                  setInfoMessage(null)
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  color: 'inherit',
                }}
              >
                Voltar para o login
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}