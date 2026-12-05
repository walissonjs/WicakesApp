'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import { createClient } from '@/lib/supabase/client'

export default function RedefinirSenhaPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])

  const [checkingSession, setCheckingSession] = useState(true)
  const [hasRecoverySession, setHasRecoverySession] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  useEffect(() => {
    let mounted = true

    async function initRecovery() {
      const params = new URLSearchParams(window.location.search)
      const code = params.get('code')

      if (code) {
        const { data, error: exchangeError } =
          await supabase.auth.exchangeCodeForSession(code)

        if (!mounted) return

        if (!exchangeError && data.session) {
          setHasRecoverySession(true)
          setCheckingSession(false)
          // Limpa o ?code= da barra de endereço sem recarregar a página
          window.history.replaceState({}, '', '/redefinir-senha')
          return
        }
      }

      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (!mounted) return
      setHasRecoverySession(Boolean(session))
      setCheckingSession(false)
    }

    initRecovery()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return
      if (event === 'PASSWORD_RECOVERY' || Boolean(session)) {
        setHasRecoverySession(true)
        setCheckingSession(false)
      }
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [supabase])

  async function handleUpdatePassword(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSuccessMessage(null)

    if (password.length < 6) {
      setError('A nova senha deve ter pelo menos 6 caracteres.')
      return
    }

    if (password !== confirmPassword) {
      setError('A confirmação de senha não confere.')
      return
    }

    setLoading(true)

    const { error: updateError } = await supabase.auth.updateUser({
      password,
    })

    setLoading(false)

    if (updateError) {
      setError(
        'Não foi possível redefinir a senha. Solicite um novo link na tela de login.'
      )
      return
    }

    setSuccessMessage('Senha redefinida com sucesso! Redirecionando para o login...')

    // Encerra a sessão de recuperação para o usuário entrar normalmente com a nova senha
    await supabase.auth.signOut()

    setTimeout(() => {
      router.replace('/login')
      router.refresh()
    }, 1500)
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
          <p>Criar nova senha</p>
        </div>

        {checkingSession ? (
          <div className="login-form">
            <p style={{ textAlign: 'center', fontSize: '0.9rem' }}>
              Validando link de recuperação...
            </p>
          </div>
        ) : !hasRecoverySession ? (
          <div className="login-form">
            <div className="login-error">
              Link inválido ou expirado. Solicite uma nova recuperação de senha na tela de login.
            </div>
            <button
              type="button"
              className="login-button"
              onClick={() => router.replace('/login')}
            >
              Voltar para o login
            </button>
          </div>
        ) : (
          <form onSubmit={handleUpdatePassword} className="login-form">
            <div className="login-field">
              <label htmlFor="new-password">Nova senha</label>
              <input
                id="new-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                required
                minLength={6}
                autoComplete="new-password"
              />
            </div>

            <div className="login-field">
              <label htmlFor="confirm-password">Confirmar nova senha</label>
              <input
                id="confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repita a nova senha"
                required
                minLength={6}
                autoComplete="new-password"
              />
            </div>

            {error && <div className="login-error">{error}</div>}
            {successMessage && <div className="login-info">{successMessage}</div>}

            <button type="submit" className="login-button" disabled={loading}>
              {loading ? 'Salvando...' : 'Salvar nova senha'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}