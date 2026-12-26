'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import './producao.css'

type OrderStatus = 'em_producao' | 'concluido' | 'cancelado'
type ModalityType = 'retirada' | 'entrega'

interface CustomerRow {
  id: string
  full_name: string
  phone: string | null
}

interface MenuItemRow {
  id: string
  name: string
}

interface OrderRow {
  id: string
  order_number: number
  customer_id: string | null
  order_date: string
  modality: ModalityType
  observations: string | null
  status: OrderStatus
  customer?: CustomerRow | null
}

interface OrderItemRow {
  id: string
  order_id: string
  menu_item_id: string
  quantity: number
  menu_item?: MenuItemRow
}

function formatTime(iso: string) {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso))
  } catch {
    return '--:--'
  }
}

function minutesSince(iso: string) {
  const diff = Date.now() - new Date(iso).getTime()
  return Math.max(0, Math.floor(diff / 60000))
}

export default function ProducaoPage() {
  const supabase = useMemo(() => createClient(), [])

  const [orders, setOrders] = useState<OrderRow[]>([])
  const [items, setItems] = useState<OrderItemRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [nowTick, setNowTick] = useState<number>(0)

  // Atualiza o “tempo na fila” a cada 30s
  useEffect(() => {
    setNowTick(Date.now())
    const id = setInterval(() => setNowTick(Date.now()), 30000)
    return () => clearInterval(id)
  }, [])

  const loadQueue = useCallback(async () => {
    setLoading(true)
    setError(null)

    const [ordersRes, customersRes, itemsRes, menuRes] = await Promise.all([
      supabase
        .from('orders')
        .select('*')
        .eq('status', 'em_producao')
        .order('order_number', { ascending: true }),
      supabase.from('customers').select('id, full_name, phone'),
      supabase.from('order_items').select('*'),
      supabase.from('menu_items').select('id, name'),
    ])

    if (ordersRes.error || customersRes.error || itemsRes.error || menuRes.error) {
      setError(
        ordersRes.error?.message ||
          customersRes.error?.message ||
          itemsRes.error?.message ||
          menuRes.error?.message ||
          'Erro ao carregar a fila'
      )
      setLoading(false)
      return
    }

    const customers = (customersRes.data as CustomerRow[]) || []
    const customerMap = new Map(customers.map((c) => [c.id, c]))

    const menu = (menuRes.data as MenuItemRow[]) || []
    const menuMap = new Map(menu.map((m) => [m.id, m]))

    const orderList = ((ordersRes.data as OrderRow[]) || []).map((o) => ({
      ...o,
      customer: o.customer_id ? customerMap.get(o.customer_id) || null : null,
    }))

    const itemList = ((itemsRes.data as OrderItemRow[]) || []).map((i) => ({
      ...i,
      menu_item: menuMap.get(i.menu_item_id),
    }))

    setOrders(orderList)
    setItems(itemList)
    setLoading(false)
  }, [supabase])

  useEffect(() => {
    loadQueue()
    // Atualiza a fila a cada 20s
    const id = window.setInterval(() => {
      loadQueue()
    }, 20000)
    return () => window.clearInterval(id)
  }, [loadQueue])

  const itemsByOrder = useMemo(() => {
    const map = new Map<string, OrderItemRow[]>()
    for (const item of items) {
      const list = map.get(item.order_id) || []
      list.push(item)
      map.set(item.order_id, list)
    }
    return map
  }, [items])

  function notifySuccess(msg: string) {
    setSuccessMsg(msg)
    window.setTimeout(() => setSuccessMsg(null), 3500)
  }

  async function markDone(order: OrderRow) {
    setBusyId(order.id)
    setError(null)

    const { error: upErr } = await supabase
      .from('orders')
      .update({ status: 'concluido' })
      .eq('id', order.id)

    if (upErr) {
      setError(`Erro ao concluir pedido: ${upErr.message}`)
      setBusyId(null)
      return
    }

    // Baixa de estoque (mesma lógica simplificada da tela de pedidos)
    try {
      const orderLines = items.filter((i) => i.order_id === order.id)
      const { data: menuFull } = await supabase
        .from('menu_items')
        .select('id, type, recipe_id, product_id')
      const { data: recIngData } = await supabase
        .from('recipe_ingredients')
        .select('recipe_id, product_id, quantity')

      const menuMap = new Map(
        ((menuFull as { id: string; type: string; recipe_id: string | null; product_id: string | null }[]) || []).map(
          (m) => [m.id, m]
        )
      )
      const recIngs =
        (recIngData as { recipe_id: string; product_id: string; quantity: number }[]) || []

      const consumption = new Map<string, number>()

      for (const line of orderLines) {
        const mItem = menuMap.get(line.menu_item_id)
        if (!mItem) continue
        const qtySold = Number(line.quantity || 0)

        if (mItem.type === 'revenda' && mItem.product_id) {
          consumption.set(
            mItem.product_id,
            (consumption.get(mItem.product_id) || 0) + qtySold
          )
        } else if (mItem.type === 'produzido' && mItem.recipe_id) {
          for (const ri of recIngs.filter((r) => r.recipe_id === mItem.recipe_id)) {
            consumption.set(
              ri.product_id,
              (consumption.get(ri.product_id) || 0) + Number(ri.quantity || 0) * qtySold
            )
          }
        }
      }

      for (const [productId, usedQty] of consumption.entries()) {
        if (usedQty <= 0) continue
        const { data: prodRow } = await supabase
          .from('products')
          .select('id, current_stock, average_cost')
          .eq('id', productId)
          .single()

        if (!prodRow) continue

        const currentStock = Number(prodRow.current_stock || 0)
        const avgCost = Number(prodRow.average_cost || 0)
        const nextStock = Math.max(0, currentStock - usedQty)

        await supabase
          .from('products')
          .update({ current_stock: Number(nextStock.toFixed(3)) })
          .eq('id', productId)

        await supabase.from('stock_movements').insert({
          product_id: productId,
          type: 'venda',
          quantity: Number((-usedQty).toFixed(3)),
          unit_cost: Number(avgCost.toFixed(4)),
          total_cost: Number((usedQty * avgCost).toFixed(4)),
          reference_type: 'order',
          reference_id: order.id,
          notes: `Baixa automática — Produção Pedido #${order.order_number}`,
        })
      }
    } catch (e) {
      console.error(e)
      // não bloqueia a conclusão visual se a baixa falhar
    }

    notifySuccess(`Pedido #${order.order_number} concluído!`)
    setBusyId(null)
    loadQueue()
  }

  // nowTick força recálculo visual do tempo
  const queue = useMemo(() => {
    void nowTick
    return orders
  }, [orders, nowTick])

  return (
    <div className="producao-page">
      <header className="producao-header">
        <div>
          <h1>Fila de Produção</h1>
          <p>Pedidos em preparo — atualização automática</p>
        </div>
        <div className="producao-header-actions">
          <span className="producao-count">
            {queue.length} na fila
          </span>
          <button type="button" className="prod-btn prod-btn--ghost" onClick={() => loadQueue()}>
            Atualizar
          </button>
        </div>
      </header>

      {error && <div className="prod-alert prod-alert--error">{error}</div>}
      {successMsg && <div className="prod-alert prod-alert--ok">{successMsg}</div>}

      {loading ? (
        <div className="prod-empty">Carregando fila...</div>
      ) : queue.length === 0 ? (
        <div className="prod-empty">Nenhum pedido em produção no momento.</div>
      ) : (
        <div className="producao-grid">
          {queue.map((order) => {
            const mins = minutesSince(order.order_date)
            const late = mins >= 40
            const lines = itemsByOrder.get(order.id) || []

            return (
              <article
                key={order.id}
                className={`prod-card ${late ? 'prod-card--late' : ''}`}
              >
                <div className="prod-card-top">
                  <div>
                    <div className="prod-number">#{order.order_number}</div>
                    <div className="prod-meta">
                      {formatTime(order.order_date)} · {mins} min
                    </div>
                  </div>
                  <span
                    className={`prod-modality ${
                      order.modality === 'entrega'
                        ? 'prod-modality--entrega'
                        : 'prod-modality--retirada'
                    }`}
                  >
                    {order.modality === 'entrega' ? 'ENTREGA' : 'RETIRADA'}
                  </span>
                </div>

                <div className="prod-customer">
                  {order.customer?.full_name || 'Cliente balcão'}
                </div>

                <ul className="prod-items">
                  {lines.length === 0 ? (
                    <li>Itens não encontrados</li>
                  ) : (
                    lines.map((line) => (
                      <li key={line.id}>
                        <strong>{line.quantity}x</strong>{' '}
                        {line.menu_item?.name || 'Item'}
                      </li>
                    ))
                  )}
                </ul>

                {order.observations?.trim() && (
                  <div className="prod-obs">
                    <strong>Obs:</strong> {order.observations}
                  </div>
                )}

                <button
                  type="button"
                  className="prod-btn prod-btn--done"
                  disabled={busyId === order.id}
                  onClick={() => markDone(order)}
                >
                  {busyId === order.id ? 'Concluindo...' : 'PEDIDO PRONTO'}
                </button>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}