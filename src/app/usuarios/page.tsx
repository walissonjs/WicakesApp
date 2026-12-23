'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import './usuarios.css'

type AppRole = 'admin' | 'producao' | 'vendas'

interface UserRow {
  id: string
  email: string
  full_name: string
  role: AppRole
  active: boolean
  created_at: string
}

const ROLE_LABEL: Record<AppRole, string> = {
  admin: 'Admin',
  producao: 'Produção',
  vendas: 'Vendas',
}

export default function UsuariosPage() {
  const supabase = useMemo(() => createClient(), [])

  const [users, setUsers] = useState<UserRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  // formulário novo usuário
  const [showForm, setShowForm] = useState(false)
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<AppRole>('vendas')
  const [saving, setSaving] = useState(false)

  // edição
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editRole, setEditRole] = useState<AppRole>('vendas')
  const [editActive, setEditActive] = useState(true)

  const loadUsers = useCallback(async () => {
    setLoading(true)
    setError(null)

    const { data, error: rpcError } = await supabase.rpc('admin_list_users')

    if (rpcError) {
      setError(rpcError.message)
      setUsers([])
    } else {
      setUsers((data as UserRow[]) ?? [])
    }

    setLoading(false)
  }, [supabase])

  useEffect(() => {
    loadUsers()
  }, [loadUsers])

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    setSuccess(null)

    const { error: rpcError } = await supabase.rpc('admin_create_user', {
      p_email: email.trim(),
      p_password: password,
      p_full_name: fullName.trim(),
      p_role: role,
    })

    setSaving(false)

    if (rpcError) {
      setError(rpcError.message)
      return
    }

    setSuccess('Usuário criado com sucesso.')
    setShowForm(false)
    setFullName('')
    setEmail('')
    setPassword('')
    setRole('vendas')
    loadUsers()
  }

  function startEdit(user: UserRow) {
    setEditingId(user.id)
    setEditName(user.full_name)
    setEditRole(user.role)
    setEditActive(user.active)
    setError(null)
    setSuccess(null)
  }

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault()
    if (!editingId) return

    setSaving(true)
    setError(null)
    setSuccess(null)

    const { error: rpcError } = await supabase.rpc('admin_update_user', {
      p_user_id: editingId,
      p_full_name: editName.trim(),
      p_role: editRole,
      p_active: editActive,
    })

    setSaving(false)

    if (rpcError) {
      setError(rpcError.message)
      return
    }

    setSuccess('Usuário atualizado.')
    setEditingId(null)
    loadUsers()
  }

  return (
    <main className="usuarios-page">
      <div className="usuarios-header">
        <div>
          <h1>Usuários</h1>
          <p>Gerencie acessos do sistema (somente Admin)</p>
        </div>
        <button
          type="button"
          className="usuarios-btn-primary"
          onClick={() => {
            setShowForm((v) => !v)
            setError(null)
            setSuccess(null)
          }}
        >
          {showForm ? 'Fechar' : 'Novo usuário'}
        </button>
      </div>

      {error && <div className="usuarios-alert usuarios-alert--error">{error}</div>}
      {success && <div className="usuarios-alert usuarios-alert--ok">{success}</div>}

      {showForm && (
        <form className="usuarios-card" onSubmit={handleCreate}>
          <h2>Criar usuário</h2>
          <div className="usuarios-grid">
            <label>
              Nome
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </label>
            <label>
              E-mail
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>
            <label>
              Senha
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={6}
                required
              />
            </label>
            <label>
              Perfil
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as AppRole)}
              >
                <option value="admin">Admin</option>
                <option value="producao">Produção</option>
                <option value="vendas">Vendas</option>
              </select>
            </label>
          </div>
          <button type="submit" className="usuarios-btn-primary" disabled={saving}>
            {saving ? 'Salvando...' : 'Criar'}
          </button>
        </form>
      )}

      <div className="usuarios-card">
        <h2>Lista de usuários</h2>

        {loading ? (
          <p>Carregando...</p>
        ) : users.length === 0 ? (
          <p>Nenhum usuário encontrado.</p>
        ) : (
          <div className="usuarios-table-wrap">
            <table className="usuarios-table">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>E-mail</th>
                  <th>Perfil</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>{u.full_name}</td>
                    <td>{u.email}</td>
                    <td>
                      <span className={`usuarios-badge usuarios-badge--${u.role}`}>
                        {ROLE_LABEL[u.role] ?? u.role}
                      </span>
                    </td>
                    <td>{u.active ? 'Ativo' : 'Inativo'}</td>
                    <td>
                      <button
                        type="button"
                        className="usuarios-btn-secondary"
                        onClick={() => startEdit(u)}
                      >
                        Editar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editingId && (
        <form className="usuarios-card" onSubmit={handleUpdate}>
          <h2>Editar usuário</h2>
          <div className="usuarios-grid">
            <label>
              Nome
              <input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
              />
            </label>
            <label>
              Perfil
              <select
                value={editRole}
                onChange={(e) => setEditRole(e.target.value as AppRole)}
              >
                <option value="admin">Admin</option>
                <option value="producao">Produção</option>
                <option value="vendas">Vendas</option>
              </select>
            </label>
            <label className="usuarios-check">
              <input
                type="checkbox"
                checked={editActive}
                onChange={(e) => setEditActive(e.target.checked)}
              />
              Usuário ativo
            </label>
          </div>
          <div className="usuarios-actions">
            <button type="submit" className="usuarios-btn-primary" disabled={saving}>
              {saving ? 'Salvando...' : 'Salvar'}
            </button>
            <button
              type="button"
              className="usuarios-btn-secondary"
              onClick={() => setEditingId(null)}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
    </main>
  )
}