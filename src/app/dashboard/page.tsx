'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import type { Product } from '@/lib/types'
import './dashboard.css'

type PeriodFilter = 'hoje' | '7d' | 'mes' | 'tudo'

type GroupKey =
  | 'resumo_financeiro'
  | 'vendas_e_estoque'
  | 'pagamento_e_modalidade'
  | 'fiado_e_ranking'

interface OrderRow {
  id: string
  order_number: number
  customer_id: string | null
  order_date: string
  modality: 'retirada' | 'entrega'
  payment_method: string
  subtotal_products: number
  delivery_fee: number
  total_amount: number
  production_cost: number
  profit: number
  status: string
  observations?: string | null
}

interface OrderItemRow {
  id: string
  order_id: string
  menu_item_id: string
  quantity: number
  subtotal: number
}

interface MenuItemRow {
  id: string
  name: string
  category: string
}

interface CustomerRow {
  id: string
  full_name: string
  phone: string | null
}

export default function DashboardPage() {
  const supabase = useMemo(() => createClient(), [])

  const [orders, setOrders] = useState<OrderRow[]>([])
  const [orderItems, setOrderItems] = useState<OrderItemRow[]>([])
  const [menuItems, setMenuItems] = useState<MenuItemRow[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [customers, setCustomers] = useState<CustomerRow[]>([])

  const [period, setPeriod] = useState<PeriodFilter>('mes')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [openGroups, setOpenGroups] = useState<Record<GroupKey, boolean>>({
    resumo_financeiro: true,
    vendas_e_estoque: true,
    pagamento_e_modalidade: true,
    fiado_e_ranking: true,
  })

  // Verificação de Tempo em produção
  const LATE_AFTER_MINUTES = 30

  const [nowMs, setNowMs] = useState<number>(0)

useEffect(() => {
  const updateNow = () => setNowMs(Date.now())
  const timeoutId = setTimeout(updateNow, 0)
  const intervalId = setInterval(updateNow, 30000)

  return () => {
    clearTimeout(timeoutId)
    clearInterval(intervalId)
  }
}, [])

  function minutesSince(iso: string, refMs: number): number {
    if (!refMs) return 0
    const diff = refMs - new Date(iso).getTime()
    return Math.max(0, Math.floor(diff / 60000))
  }

  function isSameDay(iso: string, refMs: number): boolean {
    if (!refMs) return false

    const d = new Date(iso)
    const ref = new Date(refMs)
    
    return (
      d.getFullYear() === ref.getFullYear() &&
      d.getMonth() === ref.getMonth() &&
      d.getDate() === ref.getDate()
    )
  }


const opsMetrics = useMemo(() => {
  const inProduction = orders.filter((o) => o.status === 'em_producao')

  const lateOrders = inProduction
    .map((o) => ({
      ...o,
      minutes: minutesSince(o.order_date, nowMs),
    }))
    .filter((o) => o.minutes >= LATE_AFTER_MINUTES)
    .sort((a, b) => b.minutes - a.minutes)

  const avgQueueMinutes =
    inProduction.length > 0
      ? Math.round(
          inProduction.reduce(
            (acc, o) => acc + minutesSince(o.order_date, nowMs),
            0
          ) / inProduction.length
        )
      : 0

  const todayOrders = orders.filter(
    (o) => o.status !== 'cancelado' && isSameDay(o.order_date, nowMs)
  )

  const todayRevenue = todayOrders.reduce(
    (acc, o) => acc + Number(o.total_amount || 0),
    0
  )

  const todayProfit = todayOrders.reduce(
    (acc, o) => acc + Number(o.profit || 0),
    0
  )

  return {
    inProductionCount: inProduction.length,
    lateCount: lateOrders.length,
    lateOrders,
    avgQueueMinutes,
    todayCount: todayOrders.length,
    todayRevenue,
    todayProfit,
    minutesSince: (iso: string) => minutesSince(iso, nowMs),
  }
}, [orders, nowMs])


  const allExpanded = Object.values(openGroups).every(Boolean)

  function toggleGroup(key: GroupKey) {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  function toggleAllGroups() {
    const next = !allExpanded
    setOpenGroups({
      resumo_financeiro: next,
      vendas_e_estoque: next,
      pagamento_e_modalidade: next,
      fiado_e_ranking: next,
    })
  }

  const formatBRL = (value: number) =>
    new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value || 0)

  const formatNum = (value: number) =>
    new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 1,
    }).format(value || 0)

  useEffect(() => {
    let mounted = true

    async function loadData() {
      setLoading(true)
      setError(null)

      const [ordersRes, itemsRes, menuRes, productsRes, customersRes] = await Promise.all([
        supabase.from('orders').select('*').order('order_date', { ascending: false }),
        supabase.from('order_items').select('id, order_id, menu_item_id, quantity, subtotal'),
        supabase.from('menu_items').select('id, name, category').eq('active', true),
        supabase.from('products').select('*').eq('active', true),
        supabase.from('customers').select('id, full_name, phone'),
      ])

      if (!mounted) return

      if (ordersRes.error || itemsRes.error || menuRes.error || productsRes.error) {
        const msg =
          ordersRes.error?.message ||
          itemsRes.error?.message ||
          menuRes.error?.message ||
          productsRes.error?.message ||
          'Erro ao carregar dados do dashboard'
        setError(`Erro ao carregar dashboard: ${msg}`)
        setLoading(false)
        return
      }

      setOrders((ordersRes.data as OrderRow[]) || [])
      setOrderItems((itemsRes.data as OrderItemRow[]) || [])
      setMenuItems((menuRes.data as MenuItemRow[]) || [])
      setProducts((productsRes.data as Product[]) || [])
      setCustomers((customersRes.data as CustomerRow[]) || [])
      setLoading(false)
    }

    loadData()

    return () => {
      mounted = false
    }
  }, [supabase])

  const filteredOrders = useMemo(() => {
    if (period === 'tudo') return orders

    const now = new Date()
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())

    let cutoff: Date | null = null
    if (period === 'hoje') {
      cutoff = startOfToday
    } else if (period === '7d') {
      cutoff = new Date(startOfToday)
      cutoff.setDate(cutoff.getDate() - 6)
    } else if (period === 'mes') {
      cutoff = new Date(now.getFullYear(), now.getMonth(), 1)
    }

    if (!cutoff) return orders

    return orders.filter((o) => {
      const dt = new Date(o.order_date)
      return !Number.isNaN(dt.getTime()) && dt >= cutoff!
    })
  }, [orders, period])

  const summary = useMemo(() => {
    const validOrders = filteredOrders.filter((o) => o.status !== 'cancelado')
    const grossRevenue = validOrders.reduce((acc, o) => acc + Number(o.total_amount || 0), 0)
    const netProfit = validOrders.reduce((acc, o) => acc + Number(o.profit || 0), 0)
    const avgTicket = validOrders.length > 0 ? grossRevenue / validOrders.length : 0
    const netMargin = grossRevenue > 0 ? (netProfit / grossRevenue) * 100 : 0

    const stockValue = products.reduce(
      (acc, p) => acc + Number(p.current_stock || 0) * Number(p.average_cost || 0),
      0
    )
    const criticalStock = products
      .filter((p) => Number(p.current_stock || 0) <= Number(p.min_stock || 0))
      .sort((a, b) => Number(a.current_stock || 0) - Number(b.current_stock || 0))

    const payments = { pix: 0, dinheiro: 0, cartao: 0, fiado: 0 }
    validOrders.forEach((o) => {
      const pm = String(o.payment_method || '').toLowerCase()
      const val = Number(o.total_amount || 0)
      if (pm === 'pix') payments.pix += val
      else if (pm === 'dinheiro') payments.dinheiro += val
      else if (pm === 'cartao') payments.cartao += val
      else if (pm === 'fiado') payments.fiado += val
    })

    const modalities = {
      retirada: { count: 0, value: 0 },
      entrega: { count: 0, value: 0 },
    }
    validOrders.forEach((o) => {
      if (o.modality === 'retirada') {
        modalities.retirada.count += 1
        modalities.retirada.value += Number(o.total_amount || 0)
      }
      if (o.modality === 'entrega') {
        modalities.entrega.count += 1
        modalities.entrega.value += Number(o.total_amount || 0)
      }
    })

    const validOrderIds = new Set(validOrders.map((o) => o.id))
    const menuNames = new Map<string, string>()
    menuItems.forEach((m) => menuNames.set(m.id, m.name))

    const itemMap = new Map<string, { name: string; qty: number; revenue: number }>()
    orderItems.forEach((line) => {
      if (!validOrderIds.has(line.order_id)) return
      const cur = itemMap.get(line.menu_item_id) || {
        name: menuNames.get(line.menu_item_id) || 'Item do Cardápio',
        qty: 0,
        revenue: 0,
      }
      cur.qty += Number(line.quantity || 0)
      cur.revenue += Number(line.subtotal || 0)
      itemMap.set(line.menu_item_id, cur)
    })

    const topItems = Array.from(itemMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6)

    const customerMap = new Map<string, CustomerRow>()
    customers.forEach((c) => customerMap.set(c.id, c))

    // Pedidos marcados como "Fiado" (Top 6 por valor decrescente)
    const fiadoOrders = orders
      .filter((o) => {
        if (o.status === 'cancelado') return false
        const pm = String(o.payment_method || '').toLowerCase()
        const obs = String(o.observations || '').toLowerCase()
        return pm === 'fiado' || obs.includes('fiado')
      })
      .map((o) => {
        const cust = o.customer_id ? customerMap.get(o.customer_id) : undefined
        return {
          id: o.id,
          orderNumber: o.order_number,
          customerName: cust?.full_name || 'Cliente não identificado',
          customerPhone: cust?.phone || 'Sem contato',
          debtValue: Number(o.total_amount || 0),
        }
      })
      .sort((a, b) => b.debtValue - a.debtValue)
      .slice(0, 6)

    const totalFiadoDebt = fiadoOrders.reduce((acc, f) => acc + f.debtValue, 0)

    // Top 10 clientes que mais compram na WI CAKES (com base no valor total investido em produtos)
    const spendByCustomer = new Map<
      string,
      { name: string; phone: string; totalSpent: number; ordersCount: number }
    >()

    validOrders.forEach((o) => {
      const cust = o.customer_id ? customerMap.get(o.customer_id) : undefined
      const key = o.customer_id || `anon-${o.order_number}`
      const name = cust?.full_name || `Cliente Pedido #${o.order_number}`
      const phone = cust?.phone || 'Sem contato'
      const invested = Number(o.subtotal_products || o.total_amount || 0)

      const cur = spendByCustomer.get(key) || {
        name,
        phone,
        totalSpent: 0,
        ordersCount: 0,
      }
      cur.totalSpent += invested
      cur.ordersCount += 1
      spendByCustomer.set(key, cur)
    })

    const topCustomers = Array.from(spendByCustomer.values())
      .sort((a, b) => b.totalSpent - a.totalSpent)
      .slice(0, 10)

    return {
      ordersCount: validOrders.length,
      grossRevenue,
      netProfit,
      avgTicket,
      netMargin,
      stockValue,
      criticalStock,
      payments,
      modalities,
      topItems,
      fiadoOrders,
      totalFiadoDebt,
      topCustomers,
    }
  }, [filteredOrders, orders, orderItems, menuItems, products, customers])

  return (
    <div className="wicakes-dashboard">
      <div className="dash-wrap">
        {/* Cabeçalho */}
        <div className="dash-header">
          <div>
            <h1 className="dash-title">Dashboard WI CAKES</h1>
            <p className="dash-subtitle">
              Visão agrupada de finanças, vendas, estoque, fiado e clientes VIP
            </p>
          </div>

          <div className="dash-header-actions">
            <div className="dash-filters" role="group" aria-label="Período">
              {(
                [
                  { id: 'hoje', label: 'Hoje' },
                  { id: '7d', label: '7 dias' },
                  { id: 'mes', label: 'Este mês' },
                  { id: 'tudo', label: 'Tudo' },
                ] as { id: PeriodFilter; label: string }[]
              ).map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setPeriod(btn.id)}
                  className={`dash-filter-btn ${period === btn.id ? 'dash-filter-btn--active' : ''
                    }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={toggleAllGroups}
              className="dash-toggle-all-btn"
              title={allExpanded ? 'Ocultar todos os grupos' : 'Mostrar todos os grupos'}
            >
              {allExpanded ? 'Ocultar tudo' : 'Mostrar tudo'}
            </button>
          </div>
        </div>

        {error && <div className="dash-alert">{error}</div>}

        {loading ? (
          <div className="dash-section">
            <div className="dash-empty">Carregando indicadores...</div>
          </div>
        ) : (
          <>

            {/* CARDS DE VERIFICAÇÃO DA EQUIPE DE PRODUÇÃO */}
            <section className="dash-ops-grid">
              <div className="dash-ops-card">
                <span className="dash-ops-label">Em produção</span>
                <strong className="dash-ops-value">{opsMetrics.inProductionCount}</strong>
              </div>

              <div className={`dash-ops-card ${opsMetrics.lateCount > 0 ? 'dash-ops-card--alert' : ''}`}>
                <span className="dash-ops-label">Atrasados (≥ {LATE_AFTER_MINUTES} min)</span>
                <strong className="dash-ops-value">{opsMetrics.lateCount}</strong>
              </div>

              <div className="dash-ops-card">
                <span className="dash-ops-label">Tempo médio na fila</span>
                <strong className="dash-ops-value">{opsMetrics.avgQueueMinutes} min</strong>
              </div>

              <div className="dash-ops-card">
                <span className="dash-ops-label">Pedidos hoje</span>
                <strong className="dash-ops-value">{opsMetrics.todayCount}</strong>
              </div>

              <div className="dash-ops-card">
                <span className="dash-ops-label">Faturamento hoje</span>
                <strong className="dash-ops-value">
                  {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
                    opsMetrics.todayRevenue
                  )}
                </strong>
              </div>

              <div className="dash-ops-card">
                <span className="dash-ops-label">Lucro hoje</span>
                <strong className="dash-ops-value">
                  {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
                    opsMetrics.todayProfit
                  )}
                </strong>
              </div>
            </section>

            {/* INCLUSO DASHBOARD DA EQUIPE DE PRODUÇÃO PARA VERIFICAÇÃO DOS ATRASADOS */}
            <section className="dash-late-box">
              <div className="dash-late-head">
                <h2>Pedidos atrasados</h2>
                <a href="/producao" className="dash-late-link">
                  Abrir Produção
                </a>
              </div>

              {opsMetrics.lateOrders.length === 0 ? (
                <p className="dash-late-empty">Nenhum pedido atrasado no momento.</p>
              ) : (
                <ul className="dash-late-list">
                  {opsMetrics.lateOrders.map((o) => (
                    <li key={o.id}>
                      <div>
                        <strong>#{o.order_number}</strong>
                        <span>
                          {' '}
                          · {(o as { customer?: { full_name?: string } }).customer?.full_name ||
                            'Cliente balcão'}
                        </span>
                      </div>
                      <span className="dash-late-minutes">{o.minutes} min</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>



            {/* GRUPO 1: Resumo Financeiro (Faturamento, Ticket Médio, Lucro Líquido, Estoque em Valor) */}
            <section className="dash-section">
              <div className="dash-section-head">
                <div className="dash-section-title-wrap">
                  <h2 className="dash-section-title">Resumo Financeiro</h2>
                  <span className="dash-badge">{summary.ordersCount} pedidos</span>
                </div>

                <div className="dash-section-controls">
                  <button
                    type="button"
                    className="dash-accordion-btn"
                    onClick={() => toggleGroup('resumo_financeiro')}
                    aria-expanded={openGroups.resumo_financeiro}
                    title={
                      openGroups.resumo_financeiro
                        ? 'Ocultar resumo financeiro'
                        : 'Mostrar resumo financeiro'
                    }
                  >
                    <span
                      className={`dash-chevron ${!openGroups.resumo_financeiro ? 'dash-chevron--closed' : ''
                        }`}
                    >
                      ▾
                    </span>
                  </button>
                </div>
              </div>

              {openGroups.resumo_financeiro && (
                <div className="dash-section-body">
                  <div className="dash-kpis">
                    <div className="dash-kpi">
                      <div className="dash-kpi-top">
                        <p className="dash-kpi-label">Faturamento</p>
                        <span className="dash-kpi-pill">Bruto</span>
                      </div>
                      <p className="dash-kpi-num">{formatBRL(summary.grossRevenue)}</p>
                      <p className="dash-kpi-foot">Total em pedidos válidos</p>
                    </div>

                    <div className="dash-kpi">
                      <div className="dash-kpi-top">
                        <p className="dash-kpi-label">Ticket Médio</p>
                        <span className="dash-kpi-pill dash-kpi-pill--gold">Média</span>
                      </div>
                      <p className="dash-kpi-num">{formatBRL(summary.avgTicket)}</p>
                      <p className="dash-kpi-foot">Valor médio por pedido</p>
                    </div>

                    <div className="dash-kpi">
                      <div className="dash-kpi-top">
                        <p className="dash-kpi-label">Lucro Líquido</p>
                        <span className="dash-kpi-pill dash-kpi-pill--profit">
                          {formatNum(summary.netMargin)}%
                        </span>
                      </div>
                      <p className="dash-kpi-num dash-kpi-num--profit">
                        {formatBRL(summary.netProfit)}
                      </p>
                      <p className="dash-kpi-foot">Margem líquida sobre vendas</p>
                    </div>

                    <div className="dash-kpi">
                      <div className="dash-kpi-top">
                        <p className="dash-kpi-label">Estoque em Valor</p>
                        <span
                          className={`dash-kpi-pill ${summary.criticalStock.length > 0
                            ? 'dash-kpi-pill--alert'
                            : 'dash-kpi-pill--gold'
                            }`}
                        >
                          {summary.criticalStock.length} crítico(s)
                        </span>
                      </div>
                      <p className="dash-kpi-num">{formatBRL(summary.stockValue)}</p>
                      <p className="dash-kpi-foot">Custo médio × estoque atual</p>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* GRUPO 2: Itens Mais Vendidos + Estoque Crítico (lado a lado, acordeão conjunto) */}
            <section className="dash-section">
              <div className="dash-section-head">
                <div className="dash-section-title-wrap">
                  <h2 className="dash-section-title">Itens Mais Vendidos & Estoque Crítico</h2>
                  <span
                    className={`dash-badge ${summary.criticalStock.length > 0 ? 'dash-badge--alert' : ''
                      }`}
                  >
                    {summary.criticalStock.length} alerta(s) de estoque
                  </span>
                </div>

                <div className="dash-section-controls">
                  <button
                    type="button"
                    className="dash-accordion-btn"
                    onClick={() => toggleGroup('vendas_e_estoque')}
                    aria-expanded={openGroups.vendas_e_estoque}
                    title={
                      openGroups.vendas_e_estoque
                        ? 'Ocultar itens mais vendidos e estoque crítico'
                        : 'Mostrar itens mais vendidos e estoque crítico'
                    }
                  >
                    <span
                      className={`dash-chevron ${!openGroups.vendas_e_estoque ? 'dash-chevron--closed' : ''
                        }`}
                    >
                      ▾
                    </span>
                  </button>
                </div>
              </div>

              {openGroups.vendas_e_estoque && (
                <div className="dash-section-body">
                  <div className="dash-pair-grid">
                    {/* Itens Mais Vendidos */}
                    <div className="dash-subcard">
                      <div className="dash-subcard-head">
                        <h3 className="dash-subcard-title">Itens Mais Vendidos</h3>
                        <Link href="/cardapio" className="dash-inline-link">
                          Cardápio →
                        </Link>
                      </div>

                      {summary.topItems.length === 0 ? (
                        <div className="dash-empty">Sem vendas no período selecionado.</div>
                      ) : (
                        <div className="dash-table-wrap">
                          <table className="dash-table">
                            <thead>
                              <tr>
                                <th>Item</th>
                                <th className="dash-right">Qtd.</th>
                                <th className="dash-right">Receita</th>
                              </tr>
                            </thead>
                            <tbody>
                              {summary.topItems.map((it) => (
                                <tr key={it.name}>
                                  <td>
                                    <strong>{it.name}</strong>
                                  </td>
                                  <td className="dash-right">{formatNum(it.qty)}</td>
                                  <td className="dash-right">
                                    <strong>{formatBRL(it.revenue)}</strong>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    {/* Estoque Crítico */}
                    <div className="dash-subcard">
                      <div className="dash-subcard-head">
                        <h3 className="dash-subcard-title">Estoque Crítico</h3>
                        <Link href="/estoque" className="dash-inline-link">
                          Estoque →
                        </Link>
                      </div>

                      {summary.criticalStock.length === 0 ? (
                        <div className="dash-empty">
                          Todos os itens estão acima do estoque mínimo.
                        </div>
                      ) : (
                        <div className="dash-list">
                          {summary.criticalStock.map((p) => (
                            <div key={p.id} className="dash-list-item dash-list-item--alert">
                              <div>
                                <p className="dash-item-main">{p.name}</p>
                                <p className="dash-item-sub">
                                  Mínimo: {formatNum(Number(p.min_stock))} {p.unit}
                                </p>
                              </div>
                              <span className="dash-item-right dash-item-right--alert">
                                Atual: {formatNum(Number(p.current_stock))} {p.unit}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* GRUPO 3: Formas de Pagamento + Retirada / Entrega (lado a lado, acordeão conjunto) */}
            <section className="dash-section">
              <div className="dash-section-head">
                <div className="dash-section-title-wrap">
                  <h2 className="dash-section-title">Formas de Pagamento & Retirada / Entrega</h2>
                </div>

                <div className="dash-section-controls">
                  <Link href="/pedidos" className="dash-section-link">
                    Pedidos →
                  </Link>
                  <button
                    type="button"
                    className="dash-accordion-btn"
                    onClick={() => toggleGroup('pagamento_e_modalidade')}
                    aria-expanded={openGroups.pagamento_e_modalidade}
                    title={
                      openGroups.pagamento_e_modalidade
                        ? 'Ocultar formas de pagamento e retirada/entrega'
                        : 'Mostrar formas de pagamento e retirada/entrega'
                    }
                  >
                    <span
                      className={`dash-chevron ${!openGroups.pagamento_e_modalidade ? 'dash-chevron--closed' : ''
                        }`}
                    >
                      ▾
                    </span>
                  </button>
                </div>
              </div>

              {openGroups.pagamento_e_modalidade && (
                <div className="dash-section-body">
                  <div className="dash-pair-grid">
                    {/* Formas de Pagamento */}
                    <div className="dash-subcard">
                      <div className="dash-subcard-head">
                        <h3 className="dash-subcard-title">Formas de Pagamento</h3>
                        <Link href="/pedidos" className="dash-inline-link">
                          Pedidos →
                        </Link>
                      </div>

                      <div className="dash-meters">
                        {(
                          [
                            { label: 'Pix', val: summary.payments.pix, cls: '' },
                            {
                              label: 'Dinheiro',
                              val: summary.payments.dinheiro,
                              cls: 'dash-fill--gold',
                            },
                            {
                              label: 'Cartão',
                              val: summary.payments.cartao,
                              cls: 'dash-fill--soft',
                            },
                            { label: 'Fiado', val: summary.payments.fiado, cls: 'dash-fill--fiado' },
                          ] as const
                        ).map((m) => {
                          const pct =
                            summary.grossRevenue > 0 ? (m.val / summary.grossRevenue) * 100 : 0
                          return (
                            <div key={m.label} className="dash-meter-row">
                              <div className="dash-meter-info">
                                <span className="dash-meter-name">{m.label}</span>
                                <span className="dash-meter-val">
                                  {formatBRL(m.val)} · {formatNum(pct)}%
                                </span>
                              </div>
                              <div className="dash-track">
                                <div
                                  className={`dash-fill ${m.cls}`}
                                  style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                                />
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>

                    {/* Retirada vs Entrega */}
                    <div className="dash-subcard">
                      <div className="dash-subcard-head">
                        <h3 className="dash-subcard-title">Retirada vs. Entrega</h3>
                      </div>

                      <div className="dash-meters">
                        {(
                          [
                            {
                              label: `Retirada (${summary.modalities.retirada.count})`,
                              val: summary.modalities.retirada.value,
                              cls: 'dash-fill--gold',
                            },
                            {
                              label: `Entrega (${summary.modalities.entrega.count})`,
                              val: summary.modalities.entrega.value,
                              cls: '',
                            },
                          ] as const
                        ).map((mod) => {
                          const pct =
                            summary.grossRevenue > 0 ? (mod.val / summary.grossRevenue) * 100 : 0
                          return (
                            <div key={mod.label} className="dash-meter-row">
                              <div className="dash-meter-info">
                                <span className="dash-meter-name">{mod.label}</span>
                                <span className="dash-meter-val">
                                  {formatBRL(mod.val)} · {formatNum(pct)}%
                                </span>
                              </div>
                              <div className="dash-track">
                                <div
                                  className={`dash-fill ${mod.cls}`}
                                  style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                                />
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* GRUPO 4: Pedidos Fiado + Top 10 Clientes que Mais Compram (lado a lado, acordeão conjunto) */}
            <section className="dash-section">
              <div className="dash-section-head">
                <div className="dash-section-title-wrap">
                  <h2 className="dash-section-title">Pedidos &ldquo;Fiado&rdquo; & Top 10 Clientes</h2>
                  <span className="dash-badge dash-badge--gold">
                    Fiado: {formatBRL(summary.totalFiadoDebt)}
                  </span>
                </div>

                <div className="dash-section-controls">
                  <button
                    type="button"
                    className="dash-accordion-btn"
                    onClick={() => toggleGroup('fiado_e_ranking')}
                    aria-expanded={openGroups.fiado_e_ranking}
                    title={
                      openGroups.fiado_e_ranking
                        ? 'Ocultar pedidos fiado e ranking de clientes'
                        : 'Mostrar pedidos fiado e ranking de clientes'
                    }
                  >
                    <span
                      className={`dash-chevron ${!openGroups.fiado_e_ranking ? 'dash-chevron--closed' : ''
                        }`}
                    >
                      ▾
                    </span>
                  </button>
                </div>
              </div>

              {openGroups.fiado_e_ranking && (
                <div className="dash-section-body">
                  <div className="dash-pair-grid">
                    {/* Pedidos Fiado (Top 6 decrescente) */}
                    <div className="dash-subcard">
                      <div className="dash-subcard-head">
                        <h3 className="dash-subcard-title">Pedidos &ldquo;Fiado&rdquo; (Top 6)</h3>
                        <Link href="/pedidos" className="dash-inline-link">
                          Ver pedidos →
                        </Link>
                      </div>

                      {summary.fiadoOrders.length === 0 ? (
                        <div className="dash-empty">Nenhum pedido marcado como fiado.</div>
                      ) : (
                        <div className="dash-list">
                          {summary.fiadoOrders.map((item) => (
                            <div key={item.id} className="dash-list-item dash-list-item--fiado">
                              <div>
                                <p className="dash-item-main">
                                  {item.customerName}{' '}
                                  <span style={{ fontWeight: 500, color: '#7a5448' }}>
                                    · Pedido #{item.orderNumber}
                                  </span>
                                </p>
                                <p className="dash-item-sub">Contato: {item.customerPhone}</p>
                              </div>
                              <span className="dash-item-right dash-item-right--fiado">
                                {formatBRL(item.debtValue)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Top 10 Clientes que Mais Compram */}
                    <div className="dash-subcard">
                      <div className="dash-subcard-head">
                        <h3 className="dash-subcard-title">Top 10 Clientes (Maior Investimento)</h3>
                      </div>

                      {summary.topCustomers.length === 0 ? (
                        <div className="dash-empty">Nenhuma compra registrada no período.</div>
                      ) : (
                        <div className="dash-table-wrap">
                          <table className="dash-table">
                            <thead>
                              <tr>
                                <th>#</th>
                                <th>Cliente</th>
                                <th>Contato</th>
                                <th className="dash-right">Investido</th>
                              </tr>
                            </thead>
                            <tbody>
                              {summary.topCustomers.map((cust, index) => (
                                <tr key={`${cust.name}-${index}`}>
                                  <td>
                                    <span
                                      className={`dash-rank-pos ${index < 3 ? 'dash-rank-pos--top3' : ''
                                        }`}
                                    >
                                      {index + 1}
                                    </span>
                                  </td>
                                  <td>
                                    <strong>{cust.name}</strong>
                                    <div className="dash-item-sub">
                                      {cust.ordersCount} pedido(s)
                                    </div>
                                  </td>
                                  <td>{cust.phone}</td>
                                  <td className="dash-right">
                                    <strong>{formatBRL(cust.totalSpent)}</strong>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  )
}