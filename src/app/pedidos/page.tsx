'use client'

import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import './pedidos.css'

type OrderStatus = 'em_producao' | 'concluido' | 'cancelado'
type StatusFilter = 'todos' | OrderStatus
type ModalityType = 'retirada' | 'entrega'
type PaymentMethodType = 'pix' | 'dinheiro' | 'cartao' | 'fiado'
type CardType = 'credito' | 'debito'

interface CustomerRow {
  id: string
  full_name: string
  phone: string | null
  address: string | null
}

interface MenuItemRow {
  id: string
  name: string
  category: string
  type: 'produzido' | 'revenda'
  recipe_id: string | null
  product_id: string | null
  cost_price: number
  sale_price: number
  active: boolean
}

interface OrderRow {
  id: string
  order_number: number
  customer_id: string | null
  order_date: string
  modality: ModalityType
  delivery_address: string | null
  delivery_distance_km: number | null
  delivery_fee: number
  payment_method: PaymentMethodType
  card_type: CardType | null
  card_fee_percent: number | null
  card_fee_value: number | null
  subtotal_products: number
  total_amount: number
  production_cost: number
  profit: number
  status: OrderStatus
  observations: string | null
  customer?: CustomerRow | null
}

interface OrderItemRow {
  id: string
  order_id: string
  menu_item_id: string
  quantity: number
  unit_price: number
  unit_cost: number
  subtotal: number
  total_cost: number
  profit: number
  menu_item?: MenuItemRow
}

interface DraftCartItem {
  menuItem: MenuItemRow
  quantity: number
}

interface DeliveryFeeRule {
  min_km: number
  max_km: number
  fee: number
}
const MAX_DELIVERY_KM = 8 // Limite máximo para entregas

const DEFAULT_DELIVERY_RULES: DeliveryFeeRule[] = [
  { min_km: 0, max_km: 1, fee: 5 },
  { min_km: 1, max_km: 2, fee: 6 },
  { min_km: 2, max_km: 3, fee: 7 },
  { min_km: 3, max_km: 4, fee: 8 },
  { min_km: 4, max_km: 5, fee: 9 },
  { min_km: 5, max_km: 6, fee: 10 },
  { min_km: 6, max_km: 7, fee: 11 },
  { min_km: 7, max_km: 8, fee: 12 },
]

function parsePtNumber(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '')
  if (!cleaned) return 0
  if (cleaned.includes(',') && cleaned.includes('.')) {
    return parseFloat(cleaned.replace(/\./g, '').replace(',', '.')) || 0
  }
  return parseFloat(cleaned.replace(',', '.')) || 0
}

/** Retorna a taxa ou null se estiver fora da área de entrega */
function getFeeByDistance(km: number, rules: DeliveryFeeRule[]): number | null {
  if (km <= 0) return 0
  if (km > MAX_DELIVERY_KM) return null

  const match = rules.find((r) => km > r.min_km && km <= r.max_km)
  if (match) return Number(match.fee)

  // fallback seguro dentro do limite
  if (km <= 1) return Number(rules[0]?.fee) || 5
  return Number(rules[rules.length - 1]?.fee) || 12
}

// Helper de Comparação de dia local
function isSameLocalDay(iso: string, ref = new Date()): boolean {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return false
  return (
    d.getFullYear() === ref.getFullYear() &&
    d.getMonth() === ref.getMonth() &&
    d.getDate() === ref.getDate()
  )
}

export default function PedidosPage() {
  const supabase = useMemo(() => createClient(), [])

  const [orders, setOrders] = useState<OrderRow[]>([])
  const [customers, setCustomers] = useState<CustomerRow[]>([])
  const [menuItems, setMenuItems] = useState<MenuItemRow[]>([])
  const [allOrderItems, setAllOrderItems] = useState<OrderItemRow[]>([])
  const [deliveryRules, setDeliveryRules] = useState<DeliveryFeeRule[]>(DEFAULT_DELIVERY_RULES)
  const [creditFeePercent, setCreditFeePercent] = useState<number>(3.5)
  const [debitFeePercent, setDebitFeePercent] = useState<number>(1.8)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null)

  // Filtros
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('todos')
  const [showAllHistory, setShowAllHistory] = useState(false)

  // Pop-up: Novo Pedido
  const [showNewModal, setShowNewModal] = useState(false)
  const [savingOrder, setSavingOrder] = useState(false)

  const [customerMode, setCustomerMode] = useState<'existing' | 'new'>('new')
  const [selectedCustomerId, setSelectedCustomerId] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')

  const [modality, setModality] = useState<ModalityType>('retirada')
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const [distanceKmInput, setDistanceKmInput] = useState('')
  const [customFeeInput, setCustomFeeInput] = useState('')
  const [calculatingFee, setCalculatingFee] = useState(false)
  const [feeInfoMsg, setFeeInfoMsg] = useState<string | null>(null)

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType>('pix')
  const [cardType, setCardType] = useState<CardType>('credito')
  const [observations, setObservations] = useState('')

  const [selectedMenuId, setSelectedMenuId] = useState('')
  const [draftQtyInput, setDraftQtyInput] = useState('1')
  const [cart, setCart] = useState<DraftCartItem[]>([])
  
  const selectedMenuIdRef = useRef(selectedMenuId)
  useEffect(() => {
    selectedMenuIdRef.current = selectedMenuId
  }, [selectedMenuId])
  

  // Pop-up: Detalhes do Pedido
  const [detailOrder, setDetailOrder] = useState<OrderRow | null>(null)

  const formatBRL = (value: number) =>
    new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value || 0)

  const formatDateTime = (iso: string) => {
    try {
      return new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso))
    } catch {
      return iso
    }
  }

  function notifySuccess(msg: string) {
    setSuccessMsg(msg)
    setTimeout(() => setSuccessMsg(null), 4000)
  }

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setShowNewModal(false)
        setDetailOrder(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const loadAllData = useCallback(async () => {
      setLoading(true)
      setError(null)

      const [ordersRes, customersRes, menuRes, itemsRes, settingsRes] = await Promise.all([
        supabase.from('orders').select('*').order('order_number', { ascending: false }),
        supabase.from('customers').select('*').order('full_name', { ascending: true }),
        supabase
          .from('menu_items')
          .select('*')
          .eq('active', true)
          .order('sort_order', { ascending: true })
          .order('name', { ascending: true }),
        supabase.from('order_items').select('*'),
        supabase.from('settings').select('key, value'),
      ])

      if (ordersRes.error || customersRes.error || menuRes.error || itemsRes.error) {
        const msg =
          ordersRes.error?.message ||
          customersRes.error?.message ||
          menuRes.error?.message ||
          itemsRes.error?.message ||
          'Erro ao carregar pedidos'
        console.error(ordersRes.error || customersRes.error || menuRes.error || itemsRes.error)
        setError(`Erro ao carregar pedidos: ${msg}`)
        setLoading(false)
        return
      }

      const loadedCustomers = (customersRes.data as CustomerRow[]) || []
      const loadedMenu = (menuRes.data as MenuItemRow[]) || []
      const loadedItems = (itemsRes.data as OrderItemRow[]) || []

      const customerById = new Map<string, CustomerRow>()
      loadedCustomers.forEach((c) => customerById.set(c.id, c))

      const loadedOrders = ((ordersRes.data as OrderRow[]) || []).map((ord) => ({
        ...ord,
        customer: ord.customer_id ? customerById.get(ord.customer_id) || null : null,
      }))

      setCustomers(loadedCustomers)
      setMenuItems(loadedMenu)
      setAllOrderItems(loadedItems)
      setOrders(loadedOrders)

      if (loadedMenu.length > 0 && !selectedMenuIdRef.current) {
        setSelectedMenuId(loadedMenu[0].id)
      }

      if (!settingsRes.error && settingsRes.data) {
        for (const row of settingsRes.data as { key: string; value: unknown }[]) {
          if (row.key === 'delivery_fee_rules') {
            if (Array.isArray(row.value)) {
              setDeliveryRules(row.value as DeliveryFeeRule[])
            } else if (typeof row.value === 'string') {
              try {
                const parsedRules = JSON.parse(row.value) as DeliveryFeeRule[]
                if (Array.isArray(parsedRules) && parsedRules.length > 0) {
                  setDeliveryRules(parsedRules)
                }
              } catch {
                // mantém DEFAULT_DELIVERY_RULES
              }
            }
          }
          if (row.key === 'card_fee_credit') {
            const n = Number(String(row.value).replace(/"/g, ''))
            if (!Number.isNaN(n)) setCreditFeePercent(n)
          }
          if (row.key === 'card_fee_debit') {
            const n = Number(String(row.value).replace(/"/g, ''))
            if (!Number.isNaN(n)) setDebitFeePercent(n)
          }
        }
      }

      setLoading(false)
  }, [supabase])

  useEffect(() => {
    let cancelled = false

    async function run() {
      await loadAllData()
    }

    if (!cancelled) {
      void run()
    }

    return () => {
      cancelled = true
    }
  }, [loadAllData])

  const menuById = useMemo(() => {
    const map = new Map<string, MenuItemRow>()
    menuItems.forEach((m) => map.set(m.id, m))
    return map
  }, [menuItems])

  const itemsByOrderId = useMemo(() => {
    const map = new Map<string, OrderItemRow[]>()
    allOrderItems.forEach((item) => {
      const list = map.get(item.order_id) || []
      list.push({
        ...item,
        menu_item: menuById.get(item.menu_item_id),
      })
      map.set(item.order_id, list)
    })
    return map
  }, [allOrderItems, menuById])

  const summary = useMemo(() => {
    const activeOrders = orders.filter((o) => o.status !== 'cancelado')
    const inProductionCount = orders.filter((o) => o.status === 'em_producao').length
    const revenue = activeOrders.reduce((acc, o) => acc + Number(o.total_amount || 0), 0)
    const netProfit = activeOrders.reduce((acc, o) => acc + Number(o.profit || 0), 0)

    return {
      totalOrders: orders.length,
      inProductionCount,
      revenue,
      netProfit,
    }
  }, [orders])

  const filteredOrders = useMemo(() => {
    const term = search.toLowerCase().trim()
    return orders.filter((ord) => {
      if (statusFilter !== 'todos' && ord.status !== statusFilter) return false

      if (statusFilter === 'todos' && !showAllHistory) {
        if (!isSameLocalDay(ord.order_date)) return false
      }

      if (!term) return true
      const numStr = `#${ord.order_number}`
      const custName = ord.customer?.full_name || ''
      const custPhone = ord.customer?.phone || ''
      return (
        numStr.toLowerCase().includes(term) ||
        String(ord.order_number).includes(term) ||
        custName.toLowerCase().includes(term) ||
        custPhone.toLowerCase().includes(term)
      )
    })
  }, [orders, search, statusFilter, showAllHistory])

  function openNewOrderModal() {
    setCustomerMode(customers.length > 0 ? 'existing' : 'new')
    setSelectedCustomerId(customers[0]?.id || '')
    setCustomerName('')
    setCustomerPhone('')
    setModality('retirada')
    setDeliveryAddress('')
    setDistanceKmInput('')
    setCustomFeeInput('')
    setFeeInfoMsg(null)
    setPaymentMethod('pix')
    setCardType('credito')
    setObservations('')
    setSelectedMenuId(menuItems[0]?.id || '')
    setDraftQtyInput('1')
    setCart([])
    setShowNewModal(true)
  }

  function handleAddToCart() {
    const prod = menuById.get(selectedMenuId)
    if (!prod) return
    const qty = Math.max(0.5, parsePtNumber(draftQtyInput) || 1)

    setCart((prev) => {
      const idx = prev.findIndex((c) => c.menuItem.id === prod.id)
      if (idx >= 0) {
        const copy = [...prev]
        copy[idx] = { ...copy[idx], quantity: Number((copy[idx].quantity + qty).toFixed(2)) }
        return copy
      }
      return [...prev, { menuItem: prod, quantity: Number(qty.toFixed(2)) }]
    })
    setDraftQtyInput('1')
  }

  function handleRemoveFromCart(menuItemId: string) {
    setCart((prev) => prev.filter((c) => c.menuItem.id !== menuItemId))
  }

  async function handleCalculateDeliveryFee() {
    if (!deliveryAddress.trim()) {
      setError('Informe o endereço de entrega.')
      return
    }

    setCalculatingFee(true)
    setError(null)
    setFeeInfoMsg(null)

    try {
      const res = await fetch('/api/delivery-distance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: deliveryAddress.trim() }),
        redirect: 'manual', // evita seguir redirect 307 sem perceber
      })

      // Redirect inesperado (ex.: middleware mandando para /login)
      if (res.status === 307 || res.status === 308 || res.type === 'opaqueredirect') {
        setError(
          'A API de distância foi redirecionada (verifique o middleware / login).'
        )
        return
      }

      let data: {
        distanceKm?: number
        matchedDestination?: string
        error?: string
      } = {}

      try {
        data = await res.json()
      } catch {
        setError(
          `Resposta inválida da API (status ${res.status}). Tente de novo ou informe o km manualmente.`
        )
        return
      }

      if (!res.ok || typeof data.distanceKm !== 'number') {
        setError(
          data.error ||
          'Não foi possível calcular. Confira o endereço ou digite o km manualmente.'
        )
        return
      }

      const km = data.distanceKm

      if (km > MAX_DELIVERY_KM) {
        setDistanceKmInput(String(km).replace('.', '.'))
        setCustomFeeInput('')
        setFeeInfoMsg(null)
        setError(`Distância estimada: ${String(km).replace('.', '.')} km. `
          + `Não realizamos entrega acima de ${MAX_DELIVERY_KM} KM. `
          + `Trate diretamente com o proprietário a possibilidade de envio.`)
        return
      }

      const calculatedFee = getFeeByDistance(km, deliveryRules)
      if (calculatedFee === null) {
        setError(`Distância fora da área de entrega (máx. ${MAX_DELIVERY_KM} km).`)
        return
      }

      setDistanceKmInput(String(km).replace('.', ','))
      setCustomFeeInput(calculatedFee.toFixed(2).replace('.', ','))
      setFeeInfoMsg(
        `Distância estimada: ${String(km).replace('.', ',')} km → Taxa: ${formatBRL(
          calculatedFee
        )}`
      )

    } catch {
      setError(
        'Falha ao consultar o cálculo de distância. Você pode digitar o km manualmente.'
      )
    } finally {
      setCalculatingFee(false)
    }
  }

  const orderDraftTotals = useMemo(() => {
    const subtotalProducts = cart.reduce(
      (acc, c) => acc + Number(c.menuItem.sale_price || 0) * Number(c.quantity || 0),
      0
    )
    const productionCost = cart.reduce(
      (acc, c) => acc + Number(c.menuItem.cost_price || 0) * Number(c.quantity || 0),
      0
    )

    const km = Math.max(0, parsePtNumber(distanceKmInput))

    const outOfRange = modality === 'entrega' && km > MAX_DELIVERY_KM

    const deliveryFee =
      modality === 'entrega' && !outOfRange
        ? customFeeInput.trim() !== ''
          ? Math.max(0, parsePtNumber(customFeeInput))
          : km > 0
            ? getFeeByDistance(km, deliveryRules) ?? 0
            : 0
        : 0

    const baseTotal = subtotalProducts + deliveryFee

    const cardFeePercent =
      paymentMethod === 'cartao'
        ? cardType === 'credito'
          ? creditFeePercent
          : debitFeePercent
        : 0

    const cardFeeValue = Number(((baseTotal * cardFeePercent) / 100).toFixed(2))
    const totalAmount = Number((baseTotal + cardFeeValue).toFixed(2))
    const estimatedProfit = Number((baseTotal - productionCost).toFixed(2))

    return {
      subtotalProducts: Number(subtotalProducts.toFixed(2)),
      productionCost: Number(productionCost.toFixed(2)),
      km,
      deliveryFee: Number(deliveryFee.toFixed(2)),
      totalAmount,
      cardFeePercent,
      cardFeeValue,
      estimatedProfit,
      outOfRange,
    }

  }, [
    cart,
    modality,
    distanceKmInput,
    customFeeInput,
    deliveryRules,
    paymentMethod,
    cardType,
    creditFeePercent,
    debitFeePercent,
  ])

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault()
    if (modality === 'entrega') {
      const km = Math.max(0, parsePtNumber(distanceKmInput))
      if (km > MAX_DELIVERY_KM) {
        setError(
          `Não é possível confirmar: distância acima de ${MAX_DELIVERY_KM} km. ` +
          `Combine com o proprietário antes de registrar o pedido.`
        )
        return
      }
      if (km <= 0 && !customFeeInput.trim()) {
        setError('Informe a distância ou calcule a taxa de entrega.')
        return
      }
    }
    if (cart.length === 0) {
      setError('Adicione pelo menos um item do cardápio ao pedido.')
      return
    }

    setSavingOrder(true)
    setError(null)

    let resolvedCustomerId: string | null = null

    if (customerMode === 'existing') {
      resolvedCustomerId = selectedCustomerId || null
    } else if (customerName.trim()) {
      const { data: createdCust, error: custErr } = await supabase
        .from('customers')
        .insert({
          full_name: customerName.trim(),
          phone: customerPhone.trim() || null,
          address: modality === 'entrega' ? deliveryAddress.trim() || null : null,
        })
        .select()
        .single()

      if (custErr) {
        console.error(custErr)
        setError(`Erro ao cadastrar cliente: ${custErr.message}`)
        setSavingOrder(false)
        return
      }
      resolvedCustomerId = createdCust?.id || null
    }

    const {
      subtotalProducts,
      productionCost,
      km,
      deliveryFee,
      totalAmount,
      cardFeePercent,
      cardFeeValue,
      estimatedProfit,
    } = orderDraftTotals

    const { data: createdOrder, error: orderErr } = await supabase
      .from('orders')
      .insert({
        customer_id: resolvedCustomerId,
        modality,
        delivery_address: modality === 'entrega' ? deliveryAddress.trim() || null : null,
        delivery_distance_km: modality === 'entrega' ? km : 0,
        delivery_fee: deliveryFee,
        payment_method: paymentMethod,
        card_type: paymentMethod === 'cartao' ? cardType : null,
        card_fee_percent: paymentMethod === 'cartao' ? cardFeePercent : 0,
        card_fee_value: paymentMethod === 'cartao' ? cardFeeValue : 0,
        subtotal_products: subtotalProducts,
        total_amount: totalAmount,
        production_cost: productionCost,
        profit: estimatedProfit,
        status: 'em_producao',
        observations: observations.trim() || null,
      })
      .select()
      .single()

    if (orderErr || !createdOrder) {
      console.error(orderErr)
      setError(`Erro ao salvar pedido: ${orderErr?.message || 'Erro desconhecido'}`)
      setSavingOrder(false)
      return
    }

    const itemsPayload = cart.map((c) => {
      const unitPrice = Number(c.menuItem.sale_price || 0)
      const unitCost = Number(c.menuItem.cost_price || 0)
      const qty = Number(c.quantity || 1)
      const subtotal = Number((unitPrice * qty).toFixed(2))
      const totalCost = Number((unitCost * qty).toFixed(2))
      const itemProfit = Number((subtotal - totalCost).toFixed(2))

      return {
        order_id: createdOrder.id,
        menu_item_id: c.menuItem.id,
        quantity: qty,
        unit_price: unitPrice,
        unit_cost: unitCost,
        subtotal,
        total_cost: totalCost,
        profit: itemProfit,
      }
    })

    const { error: itemsErr } = await supabase.from('order_items').insert(itemsPayload)
    if (itemsErr) {
      console.error(itemsErr)
      setError(`Pedido salvo, mas houve erro nos itens: ${itemsErr.message}`)
    } else {
      notifySuccess(`Pedido #${createdOrder.order_number} criado em produção!`)
    }

    setSavingOrder(false)
    setShowNewModal(false)
    loadAllData()
  }

  async function deductStockForCompletedOrder(order: OrderRow) {
    const orderLines = allOrderItems.filter((i) => i.order_id === order.id)
    if (orderLines.length === 0) return

    const { data: recIngData } = await supabase
      .from('recipe_ingredients')
      .select('recipe_id, product_id, quantity')

    const recIngs =
      (recIngData as { recipe_id: string; product_id: string; quantity: number }[]) || []

    const consumptionByProduct = new Map<string, number>()

    for (const line of orderLines) {
      const mItem = menuById.get(line.menu_item_id)
      if (!mItem) continue

      const qtySold = Number(line.quantity || 0)

      if (mItem.type === 'revenda' && mItem.product_id) {
        consumptionByProduct.set(
          mItem.product_id,
          (consumptionByProduct.get(mItem.product_id) || 0) + qtySold
        )
      } else if (mItem.type === 'produzido' && mItem.recipe_id) {
        const matching = recIngs.filter((ri) => ri.recipe_id === mItem.recipe_id)
        for (const ri of matching) {
          consumptionByProduct.set(
            ri.product_id,
            (consumptionByProduct.get(ri.product_id) || 0) + Number(ri.quantity || 0) * qtySold
          )
        }
      }
    }

    for (const [productId, usedQty] of consumptionByProduct.entries()) {
      if (usedQty <= 0) continue

      const { data: prodRow } = await supabase
        .from('products')
        .select('id, current_stock, average_cost')
        .eq('id', productId)
        .single()

      if (prodRow) {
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
          notes: `Baixa automática — Pedido #${order.order_number}`,
        })
      }
    }
  }

  async function handleChangeStatus(order: OrderRow, nextStatus: OrderStatus) {
    if (order.status === nextStatus) return
    setUpdatingOrderId(order.id)
    setError(null)

    const { error: upErr } = await supabase
      .from('orders')
      .update({ status: nextStatus })
      .eq('id', order.id)

    if (upErr) {
      console.error(upErr)
      setError(`Erro ao atualizar status do pedido: ${upErr.message}`)
      setUpdatingOrderId(null)
      return
    }

    if (nextStatus === 'concluido') {
      await deductStockForCompletedOrder(order)
      notifySuccess(`Pedido #${order.order_number} concluído e estoque atualizado!`)
    } else {
      notifySuccess(`Status do pedido #${order.order_number} atualizado.`)
    }

    setUpdatingOrderId(null)
    if (detailOrder?.id === order.id) {
      setDetailOrder({ ...order, status: nextStatus })
    }
    loadAllData()
  }

  async function handleCopyWhatsAppMessage(
    order: OrderRow,
    kind: 'confirmado' | 'pronto' | 'saiu_entrega'
  ) {
    const text = buildWhatsAppMessage(order, kind, itemsByOrderId, formatBRL)
    const ok = await copyTextToClipboard(text)

    if (ok) {
      notifySuccess('Mensagem copiada! É só colar no WhatsApp.')
    } else {
      setError('Não foi possível copiar automaticamente. Selecione e copie manualmente.')
    }
  }

  function renderStatusBadge(status: OrderStatus) {
    if (status === 'concluido') {
      return <span className="pd-badge pd-badge--concluido">Concluído</span>
    }
    if (status === 'cancelado') {
      return <span className="pd-badge pd-badge--cancelado">Cancelado</span>
    }
    return <span className="pd-badge pd-badge--producao">Em Produção</span>
  }

  // Funções Auxiliares (Textos prontos)

  function buildOrderItemsText(
    order: OrderRow,
    itemsByOrderId: Map<string, OrderItemRow[]>
  ): string {
    const lines = itemsByOrderId.get(order.id) || []
    if (lines.length === 0) return '• (itens não encontrados)'

    return lines
      .map((line) => {
        const name = line.menu_item?.name || 'Item'
        const qty = Number(line.quantity || 0)
        const unit = Number(line.unit_price || 0)
        const sub = Number(line.subtotal || qty * unit)
        return `• ${qty}x ${name} — ${new Intl.NumberFormat('pt-BR', {
          style: 'currency',
          currency: 'BRL',
        }).format(sub)}`
      })
      .join('\n')
  }

  function buildPaymentText(order: OrderRow): string {
    if (order.payment_method === 'pix') return 'Pix'
    if (order.payment_method === 'dinheiro') return 'Dinheiro'
    if (order.payment_method === 'fiado') return 'Fiado'
    if (order.payment_method === 'cartao') {
      const tipo = order.card_type === 'debito' ? 'Débito' : 'Crédito'
      return `Cartão (${tipo})`
    }
    return order.payment_method
  }

  function buildWhatsAppMessage(
    order: OrderRow,
    kind: 'confirmado' | 'pronto' | 'saiu_entrega',
    itemsByOrderId: Map<string, OrderItemRow[]>,
    formatBRL: (v: number) => string
  ): string {
    const customerName = order.customer?.full_name || 'cliente'
    const itemsText = buildOrderItemsText(order, itemsByOrderId)

    const deliveryFee = Number(order.delivery_fee || 0)
    const cardFee = Number(order.card_fee_value || 0)
    const subtotal = Number(order.subtotal_products || 0)
    const total = Number(order.total_amount || 0)

    let header = ''
    if (kind === 'confirmado') {
      header = `Olá, ${customerName}! 🍕\nRecebemos o seu pedido *#${order.order_number}*.`
    } else if (kind === 'pronto') {
      header = `Olá, ${customerName}! ✅\nSeu pedido *#${order.order_number}* está *pronto para retirada*.`
    } else {
      header = `Olá, ${customerName}! 🛵\nSeu pedido *#${order.order_number}* *saiu para entrega*.`
    }

    const modalityText =
      order.modality === 'entrega' ? 'Entrega' : 'Retirada no local'

    let details = `
*Itens:*
${itemsText}

Subtotal: ${formatBRL(subtotal)}`.trim()

    if (order.modality === 'entrega' && deliveryFee > 0) {
      details += `\nTaxa de entrega: ${formatBRL(deliveryFee)}`
    }

    if (order.payment_method === 'cartao' && cardFee > 0) {
      const pct = Number(order.card_fee_percent || 0)
      details += `\nTaxa da maquineta${pct ? ` (${pct}%)` : ''}: ${formatBRL(cardFee)}`
    }

    details += `\n*Total: ${formatBRL(total)}*`
    details += `\nPagamento: ${buildPaymentText(order)}`
    details += `\nModalidade: ${modalityText}`

    if (order.modality === 'entrega' && order.delivery_address) {
      details += `\nEndereço: ${order.delivery_address}`
    }

    if (order.observations?.trim()) {
      details += `\nObs.: ${order.observations.trim()}`
    }

    const footer =
      kind === 'confirmado'
        ? '\n\nAssim que ficar pronto, avisamos por aqui.\nObrigado pela preferência — *WI CAKES* 🍰'
        : '\n\nObrigado pela preferência — *WI CAKES* 🍰'

    return `${header}\n\n${details}${footer}`
  }

  async function copyTextToClipboard(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // fallback antigo
      try {
        const el = document.createElement('textarea')
        el.value = text
        el.style.position = 'fixed'
        el.style.left = '-9999px'
        document.body.appendChild(el)
        el.select()
        const ok = document.execCommand('copy')
        document.body.removeChild(el)
        return ok
      } catch {
        return false
      }
    }
  }


  return (
    <div className="wicakes-pedidos">
      <div className="pedidos-shell">
        {/* Cabeçalho */}
        <div className="pedidos-head">
          <div>
            <h1 className="pedidos-heading">Pedidos & Vendas</h1>
            <p className="pedidos-desc">
              Registre pedidos com itens do cardápio, taxa de entrega, taxa de cartão e baixa automática de estoque na conclusão.
            </p>
          </div>

          <button type="button" onClick={openNewOrderModal} className="pd-btn pd-btn--primary">
            + Novo Pedido
          </button>
        </div>

        {/* Alertas */}
        {error && <div className="pd-banner pd-banner--error">{error}</div>}
        {successMsg && <div className="pd-banner pd-banner--success">{successMsg}</div>}

        {/* KPIs */}
        <div className="pedidos-kpis">
          <div className="pd-kpi-card">
            <p className="pd-kpi-label">Total de Pedidos</p>
            <p className="pd-kpi-value">{summary.totalOrders}</p>
            <p className="pd-kpi-sub">Histórico geral registrado</p>
          </div>

          <div className="pd-kpi-card pd-kpi-card--gold">
            <p className="pd-kpi-label">Em Produção</p>
            <p className="pd-kpi-value pd-kpi-value--gold">{summary.inProductionCount}</p>
            <p className="pd-kpi-sub">Aguardando preparo ou entrega</p>
          </div>

          <div className="pd-kpi-card">
            <p className="pd-kpi-label">Faturamento (Não Cancelados)</p>
            <p className="pd-kpi-value">{formatBRL(summary.revenue)}</p>
            <p className="pd-kpi-sub">Inclui taxa de entrega</p>
          </div>

          <div className="pd-kpi-card pd-kpi-card--gold">
            <p className="pd-kpi-label">Lucro Líquido Estimado</p>
            <p className="pd-kpi-value pd-kpi-value--profit">{formatBRL(summary.netProfit)}</p>
            <p className="pd-kpi-sub">Após custo e taxa de cartão</p>
          </div>
        </div>

        {/* Filtros */}
        <div className="pedidos-filter-bar">
          <input
            type="text"
            placeholder="Buscar por #número, cliente ou telefone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pedidos-search"
          />

          <div className="pedidos-status-tabs">
            {(
              [
                { id: 'todos', label: 'Todos' },
                { id: 'em_producao', label: 'Em Produção' },
                { id: 'concluido', label: 'Concluídos' },
                { id: 'cancelado', label: 'Cancelados' },
              ] as { id: StatusFilter; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`pd-tab ${statusFilter === tab.id ? 'pd-tab--active' : ''}`}
              >
                {tab.label}
              </button>
            ))}

            {/* Aplicando Botão de Alternância para exibição de histórico completo ou do dia*/}
            {statusFilter === 'todos' && (
              <button
                type="button"
                onClick={() => setShowAllHistory((prev) => !prev)}
                className={`pd-tab ${showAllHistory ? 'pd-tab--active' : ''}`}
              >
                {showAllHistory ? 'Somente Hoje' : 'Histórico Completo'}
              </button>
            )}
          </div>
        </div>

        {/* Tabela */}
        <div className="pedidos-panel">
          {loading ? (
            <div className="pedidos-empty">
              <p className="pedidos-empty-copy">Carregando pedidos...</p>
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="pedidos-empty">
              <p className="pedidos-empty-title">Nenhum pedido encontrado ou registrado hoje!</p>
              <p className="pedidos-empty-copy">
                {statusFilter === 'todos' && !showAllHistory
                  ? 'Nenhum pedido registrado hoje. Clique em “Histórico Completo” ou em “Novo Pedido”.'
                  : 'Clique em “Novo Pedido” para lançar o primeiro pedido.'}
              </p>
            </div>
          ) : (
            <div className="pedidos-scroll">
              <table className="pd-table">
                <thead>
                  <tr>
                    <th>Pedido</th>
                    <th>Cliente</th>
                    <th>Modalidade</th>
                    <th>Pagamento</th>
                    <th>Total</th>
                    <th>Lucro</th>
                    <th>Status</th>
                    <th className="pd-th-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOrders.map((ord) => {
                    const profit = Number(ord.profit || 0)
                    const isBusy = updatingOrderId === ord.id

                    return (
                      <tr key={ord.id}>
                        <td>
                          <div className="pd-order-num">#{ord.order_number}</div>
                          <div className="pd-order-date">{formatDateTime(ord.order_date)}</div>
                        </td>

                        <td>
                          <div className="pd-customer-name">
                            {ord.customer?.full_name || 'Cliente Balcão / Não informado'}
                          </div>
                          {ord.customer?.phone && (
                            <div className="pd-customer-meta">{ord.customer.phone}</div>
                          )}
                        </td>

                        <td>
                          <span className="pd-badge pd-badge--modality">{ord.modality}</span>
                          {ord.modality === 'entrega' && Number(ord.delivery_fee) > 0 && (
                            <div className="pd-order-date">
                              Taxa: {formatBRL(Number(ord.delivery_fee))}
                            </div>
                          )}
                        </td>

                        <td>
                          <div className="pd-customer-name" style={{ textTransform: 'capitalize' }}>
                            {ord.payment_method}
                            {ord.payment_method === 'cartao' && ord.card_type
                              ? ` (${ord.card_type})`
                              : ''}
                          </div>
                        </td>

                        <td className="pd-total-val">{formatBRL(Number(ord.total_amount))}</td>

                        <td>
                          <span
                            className={`pd-profit-val ${profit < 0 ? 'pd-profit-val--neg' : ''
                              }`}
                          >
                            {formatBRL(profit)}
                          </span>
                        </td>

                        <td>{renderStatusBadge(ord.status)}</td>

                        <td className="pd-td-right">
                          <button
                            type="button"
                            onClick={() => setDetailOrder(ord)}
                            className="pd-btn pd-btn--gold-sm"
                          >
                            Detalhes
                          </button>
                          <button
                            type="button"
                            className="pd-btn pd-btn--gold-sm2"
                            title="Copiar mensagem de pedido confirmado"
                            onClick={() => handleCopyWhatsAppMessage(ord, 'confirmado')}
                          >
                            WhatsApp
                          </button>
                          {ord.status === 'em_producao' && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleChangeStatus(ord, 'concluido')}
                                className="pd-btn pd-btn--wine-sm"
                              >
                                Concluir
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleChangeStatus(ord, 'cancelado')}
                                className="pd-btn pd-btn--danger-sm"
                              >
                                Cancelar
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* JANELA EXTERNA 1: NOVO PEDIDO */}
      {showNewModal && (
        <div
          className="pd-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowNewModal(false)
          }}
        >
          <div className="pd-modal" role="dialog" aria-modal="true" aria-labelledby="novo-pedido-title">
            <div className="pd-modal-head">
              <div>
                <h2 id="novo-pedido-title" className="pd-modal-title">
                  Novo Pedido
                </h2>
                <p className="pd-modal-sub">
                  Selecione itens do cardápio, modalidade, pagamento e confirme para iniciar a produção.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="pd-close-btn"
                aria-label="Fechar janela"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleCreateOrder} className="pd-form">
              {/* Cliente */}
              <div className="pd-section-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 className="pd-section-title">1. Cliente</h3>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    {customers.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setCustomerMode('existing')}
                        className={`pd-tab ${customerMode === 'existing' ? 'pd-tab--active' : ''}`}
                      >
                        Cadastrado
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setCustomerMode('new')}
                      className={`pd-tab ${customerMode === 'new' ? 'pd-tab--active' : ''}`}
                    >
                      Novo / Rápido
                    </button>
                  </div>
                </div>

                {customerMode === 'existing' && customers.length > 0 ? (
                  <div>
                    <label className="pd-label">Selecionar Cliente</label>
                    <select
                      value={selectedCustomerId}
                      onChange={(e) => setSelectedCustomerId(e.target.value)}
                      className="pd-field"
                    >
                      <option value="">Sem cliente vinculado (Balcão)</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.full_name} {c.phone ? `— ${c.phone}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="pd-grid-2">
                    <div>
                      <label className="pd-label">Nome do Cliente</label>
                      <input
                        type="text"
                        placeholder="Ex: Maria Souza (ou deixe vazio)"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        className="pd-field"
                      />
                    </div>
                    <div>
                      <label className="pd-label">Telefone / WhatsApp</label>
                      <input
                        type="text"
                        placeholder="Ex: (85) 99999-9999"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        className="pd-field"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Itens do Cardápio */}
              <div className="pd-section-box">
                <h3 className="pd-section-title">2. Itens do Pedido</h3>

                {menuItems.length === 0 ? (
                  <p className="pedidos-empty-copy">
                    Cadastre itens em <strong>Cardápio</strong> antes de lançar pedidos.
                  </p>
                ) : (
                  <div className="pd-cart-add-row">
                    <div>
                      <label className="pd-label">Item do Cardápio</label>
                      <select
                        value={selectedMenuId}
                        onChange={(e) => setSelectedMenuId(e.target.value)}
                        className="pd-field"
                      >
                        {menuItems.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} — {formatBRL(Number(m.sale_price))}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div style={{ width: '90px' }}>
                      <label className="pd-label">Qtd.</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={draftQtyInput}
                        onChange={(e) => setDraftQtyInput(e.target.value)}
                        className="pd-field"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleAddToCart}
                      className="pd-btn pd-btn--primary"
                    >
                      + Adicionar
                    </button>
                  </div>
                )}

                {cart.length > 0 && (
                  <div className="pd-cart-list">
                    {cart.map((c) => (
                      <div key={c.menuItem.id} className="pd-cart-item">
                        <div>
                          <strong>{c.menuItem.name}</strong>{' '}
                          <span className="pd-customer-meta">
                            ({c.quantity} × {formatBRL(Number(c.menuItem.sale_price))})
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <strong>
                            {formatBRL(Number(c.menuItem.sale_price) * Number(c.quantity))}
                          </strong>
                          <button
                            type="button"
                            onClick={() => handleRemoveFromCart(c.menuItem.id)}
                            className="pd-btn pd-btn--danger-sm"
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Modalidade e Pagamento */}
              <div className="pd-section-box">
                <h3 className="pd-section-title">3. Entrega e Pagamento</h3>

                <div className="pd-grid-3">
                  <div>
                    <label className="pd-label">Modalidade</label>
                    <select
                      value={modality}
                      onChange={(e) => {
                        const nextMod = e.target.value as ModalityType
                        setModality(nextMod)
                        setFeeInfoMsg(null)
                      }}
                      className="pd-field"
                    >
                      <option value="retirada">Retirada no Local</option>
                      <option value="entrega">Entrega</option>
                    </select>
                  </div>

                  <div>
                    <label className="pd-label">Pagamento</label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as PaymentMethodType)}
                      className="pd-field"
                    >
                      <option value="pix">Pix</option>
                      <option value="dinheiro">Dinheiro</option>
                      <option value="cartao">Cartão</option>
                      <option value="fiado">Fiado</option>
                    </select>
                  </div>

                  {paymentMethod === 'cartao' ? (
                    <div>
                      <label className="pd-label">Tipo de Cartão</label>
                      <select
                        value={cardType}
                        onChange={(e) => setCardType(e.target.value as CardType)}
                        className="pd-field"
                      >
                        <option value="credito">Crédito ({creditFeePercent}%)</option>
                        <option value="debito">Débito ({debitFeePercent}%)</option>
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="pd-label">Observações</label>
                      <input
                        type="text"
                        placeholder="Ex: Sem cebola, troco p/ 50..."
                        value={observations}
                        onChange={(e) => setObservations(e.target.value)}
                        className="pd-field"
                      />
                    </div>
                  )}
                </div>

                {modality === 'entrega' && (
                  <>
                    <div>
                      <label className="pd-label">Endereço de Entrega</label>
                      <div className="pd-address-calc-row">
                        <input
                          type="text"
                          placeholder="Ex: Av. Godofredo Maciel, 1200 - Maraponga, Fortaleza/CE"
                          value={deliveryAddress}
                          onChange={(e) => {
                            setDeliveryAddress(e.target.value)
                            setFeeInfoMsg(null)
                          }}
                          className="pd-field"
                        />

                        <button
                          type="button"
                          onClick={handleCalculateDeliveryFee}
                          disabled={calculatingFee || !deliveryAddress.trim()}
                          className="pd-btn pd-btn--gold-sm"
                          style={{ whiteSpace: 'nowrap', padding: '8px 12px' }}
                        >
                          {calculatingFee ? 'Calculando...' : 'Calcular Taxa'}
                        </button>

                      </div>
                      {feeInfoMsg && (
                        <p className="pd-customer-meta" style={{ color: '#065f46', fontWeight: 600 }}>
                          {feeInfoMsg}
                        </p>
                      )}
                    </div>

                    <div className="pd-grid-2">
                      <div>
                        <label className="pd-label">Distância (km)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="Ex: 2,4"
                          value={distanceKmInput}
                          onChange={(e) => {
                            const nextKmStr = e.target.value
                            setDistanceKmInput(nextKmStr)

                            const kmNum = Math.max(0, parsePtNumber(nextKmStr))

                            if (kmNum > MAX_DELIVERY_KM) {
                              setCustomFeeInput('')
                              setFeeInfoMsg(null)
                              setError(
                                `Distância acima de ${MAX_DELIVERY_KM} km.`
                                + `Não realizamos entrega para este local!`
                                + `Trate com o proprietário se houver exceção.`
                              )
                              return
                            }

                            setError(null)

                            const autoFee = kmNum > 0
                              ? getFeeByDistance(kmNum, deliveryRules)
                              : 0

                            setCustomFeeInput(
                              autoFee && autoFee > 0
                                ? autoFee.toFixed(2).replace('.', ',')
                                : ''
                            )
                          }}
                          className="pd-field"
                        />
                      </div>

                      <div>
                        <label className="pd-label">Taxa Entrega (R$)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="Calculada pela distância"
                          value={customFeeInput}
                          onChange={(e) => setCustomFeeInput(e.target.value)}
                          className="pd-field"
                        />
                      </div>
                    </div>
                  </>
                )}

                {/* MENU POP-UP PARA AVISO AO USUÁRIO (TAXA DE ENTREGA) */}
                {modality === 'entrega' && orderDraftTotals.outOfRange && (
                  <div
                    className="pd-alert pd-alert--error"
                    style={{
                      marginTop: '0.75rem',
                      padding: '0.75rem 1rem',
                      borderRadius: '10px',
                      background: '#fef2f2',
                      color: '#b91c1c',
                      fontSize: '0.9rem',
                      fontWeight: 600,
                    }}
                  >
                    Distância acima de {MAX_DELIVERY_KM} km. Não realizamos entrega para este
                    local. Trate diretamente com o proprietário a possibilidade de envio.
                  </div>
                )}


                {paymentMethod === 'cartao' && (
                  <div>
                    <label className="pd-label">Observações</label>
                    <input
                      type="text"
                      placeholder="Ex: Sem cebola, caprichar no recheio..."
                      value={observations}
                      onChange={(e) => setObservations(e.target.value)}
                      className="pd-field"
                    />
                  </div>
                )}
              </div>

              {/* Resumo financeiro do pedido */}
              <div className="pd-totals-box">
                <div className="pd-totals-line">
                  <span>Subtotal dos itens:</span>
                  <strong>{formatBRL(orderDraftTotals.subtotalProducts)}</strong>
                </div>
                <div className="pd-totals-line">
                  <span>Taxa de entrega:</span>
                  <strong>{formatBRL(orderDraftTotals.deliveryFee)}</strong>
                </div>
                {paymentMethod === 'cartao' && (
                  <div className="pd-totals-line">
                    <span>Taxa da maquineta ({orderDraftTotals.cardFeePercent}% — cliente):</span>
                    <strong>+ {formatBRL(orderDraftTotals.cardFeeValue)}</strong>
                  </div>
                )}
                <div className="pd-totals-line">
                  <span>Custo de produção estimado:</span>
                  <strong>- {formatBRL(orderDraftTotals.productionCost)}</strong>
                </div>
                <div className="pd-totals-line">
                  <span>Lucro líquido estimado:</span>
                  <strong>{formatBRL(orderDraftTotals.estimatedProfit)}</strong>
                </div>
                <div className="pd-totals-line pd-totals-line--strong">
                  <span>Total do Pedido:</span>
                  <span>{formatBRL(orderDraftTotals.totalAmount)}</span>
                </div>
              </div>

              <div className="pd-modal-foot">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="pd-btn pd-btn--ghost"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={
                    savingOrder ||
                    cart.length === 0 ||
                    (modality === 'entrega' && orderDraftTotals.outOfRange)
                  }
                  className="pd-btn pd-btn--primary"
                >
                  {savingOrder ? 'Salvando...' : 'Confirmar Pedido'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* JANELA EXTERNA 2: DETALHES DO PEDIDO */}
      {detailOrder && (
        <div
          className="pd-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailOrder(null)
          }}
        >
          <div
            className="pd-modal pd-modal--detail"
            role="dialog"
            aria-modal="true"
            aria-labelledby="detalhe-pedido-title"
          >
            <div className="pd-modal-head">
              <div>
                <h2 id="detalhe-pedido-title" className="pd-modal-title">
                  Pedido #{detailOrder.order_number}
                </h2>
                <p className="pd-modal-sub">
                  {formatDateTime(detailOrder.order_date)} ·{' '}
                  {detailOrder.customer?.full_name || 'Cliente Balcão'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailOrder(null)}
                className="pd-close-btn"
                aria-label="Fechar janela"
              >
                ×
              </button>
            </div>

            <div className="pd-section-box">
              <h3 className="pd-section-title">Itens do Pedido</h3>
              {(itemsByOrderId.get(detailOrder.id) || []).length === 0 ? (
                <p className="pedidos-empty-copy">Itens não encontrados para este pedido.</p>
              ) : (
                <div className="pd-cart-list">
                  {(itemsByOrderId.get(detailOrder.id) || []).map((line) => (
                    <div key={line.id} className="pd-cart-item">
                      <div>
                        <strong>{line.menu_item?.name || 'Item do cardápio'}</strong>{' '}
                        <span className="pd-customer-meta">
                          ({line.quantity} × {formatBRL(Number(line.unit_price))})
                        </span>
                      </div>
                      <strong>{formatBRL(Number(line.subtotal))}</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {detailOrder.delivery_address && (
              <div className="pd-section-box">
                <h3 className="pd-section-title">Endereço de Entrega</h3>
                <p style={{ margin: 0, fontSize: '13px' }}>{detailOrder.delivery_address}</p>
              </div>
            )}

            {detailOrder.observations && (
              <div className="pd-section-box">
                <h3 className="pd-section-title">Observações</h3>
                <p style={{ margin: 0, fontSize: '13px' }}>{detailOrder.observations}</p>
              </div>
            )}

            <div className="pd-totals-box">
              <div className="pd-totals-line">
                <span>Subtotal itens:</span>
                <strong>{formatBRL(Number(detailOrder.subtotal_products))}</strong>
              </div>
              <div className="pd-totals-line">
                <span>Taxa de entrega:</span>
                <strong>{formatBRL(Number(detailOrder.delivery_fee))}</strong>
              </div>
              <div className="pd-totals-line">
                <span>Custo de produção:</span>
                <strong>{formatBRL(Number(detailOrder.production_cost))}</strong>
              </div>
              <div className="pd-totals-line">
                <span>Lucro:</span>
                <strong>{formatBRL(Number(detailOrder.profit))}</strong>
              </div>
              <div className="pd-totals-line pd-totals-line--strong">
                <span>Total:</span>
                <span>{formatBRL(Number(detailOrder.total_amount))}</span>
              </div>
            </div>

            <div className="pd-modal-foot">
              {detailOrder.status === 'em_producao' && (
                <>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '8px',
                      width: '100%',
                      marginBottom: '10px',
                    }}
                  >
                    <button
                      type="button"
                      className="pd-btn pd-btn--gold-sm"
                      onClick={() => handleCopyWhatsAppMessage(detailOrder, 'confirmado')}
                    >
                      Copiar: Confirmado
                    </button>

                    <button
                      type="button"
                      className="pd-btn pd-btn--gold-sm"
                      onClick={() => handleCopyWhatsAppMessage(detailOrder, 'pronto')}
                    >
                      Copiar: Pronto p/ retirada
                    </button>

                    {detailOrder.modality === 'entrega' && (
                      <button
                        type="button"
                        className="pd-btn pd-btn--gold-sm"
                        onClick={() => handleCopyWhatsAppMessage(detailOrder, 'saiu_entrega')}
                      >
                        Copiar: Saiu p/ entrega
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleChangeStatus(detailOrder, 'concluido')}
                    className="pd-btn pd-btn--primary"
                  >
                    Concluir Pedido
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeStatus(detailOrder, 'cancelado')}
                    className="pd-btn pd-btn--danger-sm"
                  >
                    Cancelar Pedido
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setDetailOrder(null)}
                className="pd-btn pd-btn--ghost"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}