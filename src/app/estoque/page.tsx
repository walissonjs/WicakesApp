'use client'

import { useEffect, useCallback, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Product } from '@/lib/types'
import './estoque.css'

type FilterType = 'todos' | 'insumo' | 'revenda' | 'critico'
type InputUnit = 'g' | 'kg' | 'ml' | 'l' | 'un'
type PriceMode = 'total' | 'por kg ou ltrs' | 'per_base_unit'

function parsePtNumber(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '')
  if (!cleaned) return 0
  if (cleaned.includes(',') && cleaned.includes('.')) {
    return parseFloat(cleaned.replace(/\./g, '').replace(',', '.')) || 0
  }
  return parseFloat(cleaned.replace(',', '.')) || 0
}

function getAllowedInputUnits(baseUnit: 'g' | 'ml' | 'un'): InputUnit[] {
  if (baseUnit === 'g') return ['kg', 'g']
  if (baseUnit === 'ml') return ['l', 'ml']
  return ['un']
}

function defaultInputUnit(baseUnit: 'g' | 'ml' | 'un'): InputUnit {
  if (baseUnit === 'g') return 'kg'
  if (baseUnit === 'ml') return 'l'
  return 'un'
}

function toBaseQuantity(qty: number, inputUnit: InputUnit, baseUnit: 'g' | 'ml' | 'un'): number {
  if (baseUnit === 'g') {
    return inputUnit === 'kg' ? qty * 1000 : qty
  }
  if (baseUnit === 'ml') {
    return inputUnit === 'l' ? qty * 1000 : qty
  }
  return qty
}

function calculateEntryMetrics(params: {
  baseUnit: 'g' | 'ml' | 'un'
  rawQty: number
  inputUnit: InputUnit
  priceMode: PriceMode
  rawPrice: number
  currentStock: number
  currentAvgCost: number
}) {
  const {
    baseUnit,
    rawQty,
    inputUnit,
    priceMode,
    rawPrice,
    currentStock,
    currentAvgCost,
  } = params

  const baseQty = Math.max(0, toBaseQuantity(rawQty, inputUnit, baseUnit))
  if (baseQty <= 0 || rawPrice < 0) return null

  let totalCost = 0
  if (priceMode === 'total') {
    totalCost = rawPrice
  } else if (priceMode === 'por kg ou ltrs' && (baseUnit === 'g' || baseUnit === 'ml')) {
    const qtyInKiloOrLiter = baseQty / 1000
    totalCost = qtyInKiloOrLiter * rawPrice
  } else {
    totalCost = baseQty * rawPrice
  }

  const unitCostBase = totalCost / baseQty
  const nextStock = currentStock + baseQty
  const nextAvgCost =
    nextStock > 0
      ? (currentStock * currentAvgCost + baseQty * unitCostBase) / nextStock
      : unitCostBase

  return {
    baseQty,
    totalCost,
    unitCostBase,
    nextStock,
    nextAvgCost,
  }
}

export default function EstoquePage() {
  const supabase = useMemo(() => createClient(), [])

  const [products, setProducts] = useState<Product[]>([])
  const [hiddenProducts, setHiddenProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  // Seleção múltipla na tabela
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  // Filtros
  const [search, setSearch] = useState('')
  const [filterType, setFilterType] = useState<FilterType>('todos')

  // Botão Editar Produto
  const [editProduct, setEditProduct] = useState<Product | null>(null)
  const [editName, setEditName] = useState('')
  const [editType, setEditType] = useState<'insumo' | 'revenda'>('insumo')
  const [editUnit, setEditUnit] = useState<'g' | 'ml' | 'un'>('g')
  const [editMinStock, setEditMinStock] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)

  // Pop-up: Novo Produto / Insumo
  const [showNewModal, setShowNewModal] = useState(false)
  const [savingNew, setSavingNew] = useState(false)
  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState<'insumo' | 'revenda'>('insumo')
  const [newBaseUnit, setNewBaseUnit] = useState<'g' | 'ml' | 'un'>('g')
  const [newInputUnit, setNewInputUnit] = useState<InputUnit>('kg')
  const [newStockInput, setNewStockInput] = useState('')
  const [newMinStockInput, setNewMinStockInput] = useState('')
  const [newPriceMode, setNewPriceMode] = useState<PriceMode>('total')
  const [newPriceInput, setNewPriceInput] = useState('')
  const [newNotes, setNewNotes] = useState('')

  // Pop-up: Remover Produto (1 ou vários)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [deleteTargetIds, setDeleteTargetIds] = useState<string[]>([])
  const [deleteMode, setDeleteMode] = useState<'inativar' | 'excluir'>('inativar')
  const [deletingProduct, setDeletingProduct] = useState(false)

  // Pop-up: Resgatar Produtos Ocultos
  const [showRestoreModal, setShowRestoreModal] = useState(false)
  const [restoreSelectedIds, setRestoreSelectedIds] = useState<string[]>([])
  const [restoringProducts, setRestoringProducts] = useState(false)

  // Pop-up: Registrar Compra (Entrada)
  const [purchaseProduct, setPurchaseProduct] = useState<Product | null>(null)
  const [savingPurchase, setSavingPurchase] = useState(false)
  const [purchaseInputUnit, setPurchaseInputUnit] = useState<InputUnit>('kg')
  const [purchaseQtyInput, setPurchaseQtyInput] = useState('')
  const [purchasePriceMode, setPurchasePriceMode] = useState<PriceMode>('total')
  const [purchasePriceInput, setPurchasePriceInput] = useState('')
  const [purchaseNotes, setPurchaseNotes] = useState('')

  // Pop-up: Ajuste / Perda
  const [adjustProduct, setAdjustProduct] = useState<Product | null>(null)
  const [savingAdjust, setSavingAdjust] = useState(false)
  const [adjustType, setAdjustType] = useState<'ajuste' | 'perda'>('perda')
  const [adjustInputUnit, setAdjustInputUnit] = useState<InputUnit>('kg')
  const [adjustQtyInput, setAdjustQtyInput] = useState('')
  const [adjustNotes, setAdjustNotes] = useState('')

  // Estado de Visualização da tabela
  const [openGroups, setOpenGroups] = useState<{ insumo: boolean; revenda: boolean }>({
    insumo: true,
    revenda: true,
  })

  function closeAllPopups() {
    setShowNewModal(false)
    setShowDeleteModal(false)
    setShowRestoreModal(false)
    setEditProduct(null)
    setPurchaseProduct(null)
    setAdjustProduct(null)
  }

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        closeAllPopups()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const loadProducts = useCallback(async () => {
      setLoading(true)
      setError(null)

      const { data: activeData, error: activeError } = await supabase
        .from('products')
        .select('*')
        .eq('active', true)
        .order('name', { ascending: true })

      const { data: inactiveData, error: inactiveError } = await supabase
        .from('products')
        .select('*')
        .eq('active', false)
        .order('name', { ascending: true })

      if (activeError || inactiveError) {
        const msg = activeError?.message || inactiveError?.message || 'Erro desconhecido'
        console.error(activeError || inactiveError)
        setError(`Erro ao carregar produtos: ${msg}`)
      } else {
        const list = (activeData as Product[]) || []
        const hiddenList = (inactiveData as Product[]) || []
        setProducts(list)
        setHiddenProducts(hiddenList)
        setSelectedIds((prev) => prev.filter((id) => list.some((p) => p.id === id)))
        setRestoreSelectedIds((prev) => prev.filter((id) => hiddenList.some((p) => p.id === id)))
      }
      setLoading(false)
  }, [supabase])

  useEffect(() => {
    let cancelled = false

    async function run() {
      await loadProducts()
    }

    if (!cancelled) {
      void run()
    }

    return () => {
      cancelled = true
    }
  }, [loadProducts])

  function notifySuccess(msg: string) {
    setSuccessMsg(msg)
    setTimeout(() => setSuccessMsg(null), 4000)
  }

  const formatBRL = (value: number, decimals = 2) =>
    new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(value || 0)

  const formatNumber = (value: number) =>
    new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 3,
    }).format(value || 0)

  function formatFriendlyStock(qty: number, unit: string) {
    const base = `${formatNumber(qty)} ${unit}`
    if (unit === 'g' && qty >= 1000) {
      return `${base} (${formatNumber(qty / 1000)} kg)`
    }
    if (unit === 'ml' && qty >= 1000) {
      return `${base} (${formatNumber(qty / 1000)} L)`
    }
    return base
  }

  function formatFriendlyCost(cost: number, unit: string) {
    if (unit === 'g') {
      return `${formatBRL(cost * 1000, 2)}/kg (${formatBRL(cost, 4)}/g)`
    }
    if (unit === 'ml') {
      return `${formatBRL(cost * 1000, 2)}/L (${formatBRL(cost, 4)}/ml)`
    }
    return `${formatBRL(cost, 2)}/un`
  }

  const summary = useMemo(() => {
    const totalItems = products.length
    const criticalItems = products.filter(
      (p) => Number(p.current_stock) <= Number(p.min_stock)
    ).length
    const totalValue = products.reduce(
      (acc, p) => acc + Number(p.current_stock) * Number(p.average_cost),
      0
    )
    return { totalItems, criticalItems, totalValue }
  }, [products])

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchesSearch = p.name.toLowerCase().includes(search.toLowerCase().trim())
      if (!matchesSearch) return false

      if (filterType === 'insumo') return p.type === 'insumo'
      if (filterType === 'revenda') return p.type === 'revenda'
      if (filterType === 'critico') {
        return Number(p.current_stock) <= Number(p.min_stock)
      }
      return true
    })
  }, [products, search, filterType])

  // const allFilteredSelected =
  //   filteredProducts.length > 0 &&
  //   filteredProducts.every((p) => selectedIds.includes(p.id))

  const groupedProducts = useMemo(() => {
    const insumos = filteredProducts.filter((p) => p.type === 'insumo')
    const revenda = filteredProducts.filter((p) => p.type === 'revenda')
    return { insumos, revenda }
  }, [filteredProducts])


  // Esta função deixou de ser utilizada, pois foi feito o agrupamento de insumos e Revenda
  // function toggleSelectAllFiltered() {
  //   if (allFilteredSelected) {
  //     const filteredSet = new Set(filteredProducts.map((p) => p.id))
  //     setSelectedIds((prev) => prev.filter((id) => !filteredSet.has(id)))
  //   } else {
  //     const merged = new Set([...selectedIds, ...filteredProducts.map((p) => p.id)])
  //     setSelectedIds(Array.from(merged))
  //   }
  // }

  function toggleSelectProduct(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  function toggleSelectRestore(id: string) {
    setRestoreSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  // Modal do Botão de Edição
  function openEditProduct(product: Product) {
    setEditProduct(product)
    setEditName(product.name)
    setEditType(product.type)
    setEditUnit(product.unit)
    setEditMinStock(String(product.min_stock ?? 0))
    setEditNotes(product.notes || '')
    setError(null)
  }

  async function handleSaveEditProduct(e: React.FormEvent) {
    e.preventDefault()
    if (!editProduct) return

    const name = editName.trim()
    if (!name) {
      setError('O nome do produto é obrigatório.')
      return
    }

    const minStock = Math.max(0, parsePtNumber(editMinStock))

    setSavingEdit(true)
    setError(null)

    const { error: updateError } = await supabase
      .from('products')
      .update({
        name,
        type: editType,
        unit: editUnit,
        min_stock: minStock,
        notes: editNotes.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', editProduct.id)

    setSavingEdit(false)

    if (updateError) {
      setError(`Erro ao atualizar produto: ${updateError.message}`)
      return
    }

    setEditProduct(null)
    notifySuccess('Produto atualizado com sucesso.')
    await loadProducts()
  }

  const newProductPreview = useMemo(() => {
    const rawStock = parsePtNumber(newStockInput)
    const rawMin = parsePtNumber(newMinStockInput)
    const rawPrice = parsePtNumber(newPriceInput)

    const minStockBase = toBaseQuantity(Math.max(0, rawMin), newInputUnit, newBaseUnit)
    const calc = calculateEntryMetrics({
      baseUnit: newBaseUnit,
      rawQty: rawStock,
      inputUnit: newInputUnit,
      priceMode: newPriceMode,
      rawPrice,
      currentStock: 0,
      currentAvgCost: 0,
    })

    return {
      minStockBase,
      initialStockBase: calc?.baseQty || 0,
      totalCost: calc?.totalCost || 0,
      unitCostBase: calc?.unitCostBase || 0,
    }
  }, [newStockInput, newMinStockInput, newInputUnit, newBaseUnit, newPriceMode, newPriceInput])

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault()
    if (!newName.trim()) return

    setSavingNew(true)
    setError(null)

    const { initialStockBase, minStockBase, totalCost, unitCostBase } = newProductPreview

    const { data: created, error: insertError } = await supabase
      .from('products')
      .insert({
        name: newName.trim(),
        type: newType,
        unit: newBaseUnit,
        current_stock: Number(initialStockBase.toFixed(3)),
        min_stock: Number(minStockBase.toFixed(3)),
        average_cost: Number(unitCostBase.toFixed(6)),
        last_purchase_cost: Number(unitCostBase.toFixed(6)),
        notes: newNotes.trim() || null,
      })
      .select()
      .single()

    if (insertError) {
      console.error(insertError)
      setError(`Erro ao cadastrar produto: ${insertError.message}`)
      setSavingNew(false)
      return
    }

    if (created && initialStockBase > 0) {
      const { error: movError } = await supabase.from('stock_movements').insert({
        product_id: created.id,
        type: 'compra',
        quantity: Number(initialStockBase.toFixed(3)),
        unit_cost: Number(unitCostBase.toFixed(4)),
        total_cost: Number(totalCost.toFixed(4)),
        reference_type: 'manual',
        notes: 'Estoque inicial cadastrado',
      })
      if (movError) {
        console.error(movError)
      }
    }

    setSavingNew(false)
    setShowNewModal(false)
    setNewName('')
    setNewStockInput('')
    setNewMinStockInput('')
    setNewPriceInput('')
    setNewPriceMode('total')
    setNewNotes('')
    notifySuccess('Produto/insumo cadastrado com sucesso!')
    loadProducts()
  }

  function openDeleteModal() {
    if (selectedIds.length > 0) {
      setDeleteTargetIds(selectedIds)
    } else if (products.length > 0) {
      setDeleteTargetIds([products[0].id])
    } else {
      setDeleteTargetIds([])
    }
    setDeleteMode('inativar')
    setShowDeleteModal(true)
  }

  async function handleRemoveProducts(e: React.FormEvent) {
    e.preventDefault()
    if (deleteTargetIds.length === 0) return

    setDeletingProduct(true)
    setError(null)

    if (deleteMode === 'inativar') {
      const { error: updateError } = await supabase
        .from('products')
        .update({ active: false })
        .in('id', deleteTargetIds)

      if (updateError) {
        console.error(updateError)
        setError(`Erro ao ocultar produto(s): ${updateError.message}`)
        setDeletingProduct(false)
        return
      }
      notifySuccess(
        deleteTargetIds.length === 1
          ? 'Produto ocultado (histórico preservado)!'
          : `${deleteTargetIds.length} produtos ocultados (histórico preservado)!`
      )
    } else {
      await supabase.from('stock_movements').delete().in('product_id', deleteTargetIds)
      const { error: deleteError } = await supabase
        .from('products')
        .delete()
        .in('id', deleteTargetIds)

      if (deleteError) {
        console.error(deleteError)
        setError(
          `Não foi possível excluir permanentemente (${deleteError.message}). Tente "Ocultar / Preservar histórico".`
        )
        setDeletingProduct(false)
        return
      }
      notifySuccess(
        deleteTargetIds.length === 1
          ? 'Produto excluído permanentemente!'
          : `${deleteTargetIds.length} produtos excluídos permanentemente!`
      )
    }

    setDeletingProduct(false)
    setShowDeleteModal(false)
    setSelectedIds((prev) => prev.filter((id) => !deleteTargetIds.includes(id)))
    setDeleteTargetIds([])
    loadProducts()
  }

  async function handleRestoreProducts(e: React.FormEvent) {
    e.preventDefault()
    if (restoreSelectedIds.length === 0) return

    setRestoringProducts(true)
    setError(null)

    const { error: updateError } = await supabase
      .from('products')
      .update({ active: true })
      .in('id', restoreSelectedIds)

    if (updateError) {
      console.error(updateError)
      setError(`Erro ao resgatar produto(s): ${updateError.message}`)
      setRestoringProducts(false)
      return
    }

    setRestoringProducts(false)
    setShowRestoreModal(false)
    setRestoreSelectedIds([])
    notifySuccess('Produto(s) resgatado(s) para o estoque ativo!')
    loadProducts()
  }

  const purchasePreview = useMemo(() => {
    if (!purchaseProduct) return null
    const baseUnit = purchaseProduct.unit as 'g' | 'ml' | 'un'
    const rawQty = parsePtNumber(purchaseQtyInput)
    const rawPrice = parsePtNumber(purchasePriceInput)

    return calculateEntryMetrics({
      baseUnit,
      rawQty,
      inputUnit: purchaseInputUnit,
      priceMode: purchasePriceMode,
      rawPrice,
      currentStock: Number(purchaseProduct.current_stock) || 0,
      currentAvgCost: Number(purchaseProduct.average_cost) || 0,
    })
  }, [
    purchaseProduct,
    purchaseQtyInput,
    purchaseInputUnit,
    purchasePriceMode,
    purchasePriceInput,
  ])

  async function handleSavePurchase(e: React.FormEvent) {
    e.preventDefault()

    const rawQty = parsePtNumber(purchaseQtyInput)
    const rawPrice = parsePtNumber(purchasePriceInput)

    if (!purchaseProduct) {
      setError('Selecione um produto para repor.')
      return
    }

    if (rawQty <= 0) {
      setError('Informe a quantidade comprada (maior que zero).')
      return
    }

    if (rawPrice <= 0) {
      setError('Informe o valor da compra (maior que zero).')
      return
    }

    if (!purchasePreview) {
      setError('Não foi possível calcular a reposição. Revise quantidade e valor.')
      return
    }

    setSavingPurchase(true)
    setError(null)

    const { baseQty, totalCost, unitCostBase, nextStock, nextAvgCost } = purchasePreview

    const { error: updateError } = await supabase
      .from('products')
      .update({
        current_stock: Number(nextStock.toFixed(3)),
        average_cost: Number(nextAvgCost.toFixed(6)),
        last_purchase_cost: Number(unitCostBase.toFixed(6)),
      })
      .eq('id', purchaseProduct.id)

    if (updateError) {
      console.error(updateError)
      setError(`Erro ao atualizar estoque: ${updateError.message}`)
      setSavingPurchase(false)
      return
    }

    const { error: movError } = await supabase.from('stock_movements').insert({
      product_id: purchaseProduct.id,
      type: 'compra',
      quantity: Number(baseQty.toFixed(3)),
      unit_cost: Number(unitCostBase.toFixed(4)),
      total_cost: Number(totalCost.toFixed(4)),
      reference_type: 'manual',
      notes: purchaseNotes.trim() || 'Entrada de compra registrada pela tela de estoque',
    })

    if (movError) {
      console.error(movError)
    }

    setSavingPurchase(false)
    setPurchaseProduct(null)
    setPurchaseQtyInput('')
    setPurchasePriceInput('')
    setPurchasePriceMode('total')
    setPurchaseNotes('')
    notifySuccess('Compra registrada e custo médio atualizado!')
    loadProducts()
  }

  async function handleSaveAdjust(e: React.FormEvent) {
    e.preventDefault()
    if (!adjustProduct) return

    const baseUnit = adjustProduct.unit as 'g' | 'ml' | 'un'
    const rawQty = parsePtNumber(adjustQtyInput)
    if (rawQty === 0) {
      setError('Informe uma quantidade diferente de zero.')
      return
    }

    setSavingAdjust(true)
    setError(null)

    const baseQty = toBaseQuantity(rawQty, adjustInputUnit, baseUnit)
    const currentStock = Number(adjustProduct.current_stock) || 0
    const avgCost = Number(adjustProduct.average_cost) || 0

    const delta = adjustType === 'perda' ? -Math.abs(baseQty) : baseQty
    const nextStock = Math.max(0, currentStock + delta)

    const { error: updateError } = await supabase
      .from('products')
      .update({
        current_stock: Number(nextStock.toFixed(3)),
      })
      .eq('id', adjustProduct.id)

    if (updateError) {
      console.error(updateError)
      setError(`Erro ao registrar movimentação: ${updateError.message}`)
      setSavingAdjust(false)
      return
    }

    const { error: movError } = await supabase.from('stock_movements').insert({
      product_id: adjustProduct.id,
      type: adjustType,
      quantity: Number(delta.toFixed(3)),
      unit_cost: Number(avgCost.toFixed(4)),
      total_cost: Number((Math.abs(delta) * avgCost).toFixed(4)),
      reference_type: 'manual',
      notes:
        adjustNotes.trim() ||
        (adjustType === 'perda' ? 'Perda / descarte registrado' : 'Ajuste manual de inventário'),
    })

    if (movError) {
      console.error(movError)
    }

    setSavingAdjust(false)
    setAdjustProduct(null)
    setAdjustQtyInput('')
    setAdjustNotes('')
    notifySuccess('Movimentação registrada com sucesso!')
    loadProducts()
  }

  // Helper de Custos Compacto:
  function getCompactCost(cost: number, unit: string) {
    if (unit === 'g') {
      return { main: `${formatBRL(cost * 1000, 2)}/kg`, sub: `${formatBRL(cost, 4)}/g` }
    }
    if (unit === 'ml') {
      return { main: `${formatBRL(cost * 1000, 2)}/L`, sub: `${formatBRL(cost, 4)}/ml` }
    }
    return { main: `${formatBRL(cost, 2)}/un`, sub: null }
  }

  // RENDERIZAÇÃO DA TABELA COM AS FUNÇÕES DOS BOTÕES DE AGRUPAR OU LISTA FUNCIONAL
  function renderProductRows(list: Product[]) {
    return list.map((p) => {
      const isCritical = Number(p.current_stock) <= Number(p.min_stock)
      const costInfo = getCompactCost(Number(p.average_cost), p.unit)

      return (
        <tr key={p.id} className={isCritical ? 'eq-row--critical' : ''}>
          <td className="eq-col-check">
            <input
              type="checkbox"
              checked={selectedIds.includes(p.id)}
              onChange={() => toggleSelectProduct(p.id)}
              aria-label={`Selecionar ${p.name}`}
            />
          </td>
          <td>
            <div className="eq-prod-name">{p.name}</div>
            {p.notes && <div className="eq-notes">{p.notes}</div>}
          </td>
          <td>
            <span className={`eq-status-pill ${isCritical ? 'eq-status-pill--critical' : ''}`}>
              {isCritical ? 'Crítico' : 'OK'}
            </span>
          </td>
          <td className="eq-right">{formatFriendlyStock(Number(p.current_stock), p.unit)}</td>
          <td className="eq-right">{formatFriendlyStock(Number(p.min_stock), p.unit)}</td>
          <td className="eq-right" title={costInfo.sub || undefined}>
            <div>{costInfo.main}</div>
            {costInfo.sub && <div className="eq-cost-sub">{costInfo.sub}</div>}
          </td>
          <td className="eq-right">
            <div className="eq-row-actions">
              <button
                type="button"
                className="eq-btn eq-btn--sm eq-btn--gold-outline"
                onClick={() => {
                  setPurchaseProduct(p)
                  setPurchaseInputUnit(defaultInputUnit(p.unit))
                  setPurchaseQtyInput('')
                  setPurchasePriceMode('total')
                  setPurchasePriceInput('')
                  setPurchaseNotes('')
                  setError(null)
                }}
              >
                Repor
              </button>
              <button
                type="button"
                className="eq-btn eq-btn--sm eq-btn--secondary"
                onClick={() => openEditProduct(p)}
              >
                Editar
              </button>
              <button
                type="button"
                className="eq-btn eq-btn--sm eq-btn--outline"
                onClick={() => {
                  setAdjustProduct(p)
                  setAdjustInputUnit(defaultInputUnit(p.unit))
                  setAdjustType('perda')
                  setAdjustQtyInput('')
                  setAdjustNotes('')
                  setError(null)
                }}
              >
                Ajuste
              </button>
            </div>
          </td>
        </tr>
      )
    })
  }

  return (
    <div className="wicakes-estoque">
      <div className="estoque-shell">
        {/* Cabeçalho */}
        <div className="estoque-head">
          <div>
            <h1 className="estoque-heading">Controle de Estoque</h1>
            <p className="estoque-desc">
              Gerencie insumos e revenda com cálculo automático de custo médio e alertas de estoque mínimo.
            </p>
          </div>

          <div className="estoque-toolbar-actions">
            <button
              type="button"
              onClick={() => {
                setNewBaseUnit('g')
                setNewInputUnit('kg')
                setNewPriceMode('total')
                setShowNewModal(true)
              }}
              className="eq-btn eq-btn--primary"
            >
              + Novo Produto / Insumo
            </button>

            <button
              type="button"
              onClick={openDeleteModal}
              disabled={products.length === 0}
              className="eq-btn eq-btn--danger-outline"
            >
              {selectedIds.length > 0
                ? `Remover (${selectedIds.length})`
                : 'Remover Produto'}
            </button>

            <button
              type="button"
              onClick={() => {
                setRestoreSelectedIds(hiddenProducts.map((p) => p.id))
                setShowRestoreModal(true)
              }}
              disabled={hiddenProducts.length === 0}
              className="eq-btn eq-btn--gold-outline"
            >
              Resgatar Ocultos ({hiddenProducts.length})
            </button>
          </div>
        </div>

        {/* Alertas */}
        {error && <div className="eq-banner eq-banner--error">{error}</div>}
        {successMsg && <div className="eq-banner eq-banner--success">{successMsg}</div>}

        {/* KPIs */}
        <div className="estoque-kpis">
          <div className="kpi-box">
            <p className="kpi-title">Itens Ativos</p>
            <p className="kpi-num">{summary.totalItems}</p>
            <p className="kpi-caption">Insumos e produtos de revenda</p>
          </div>

          <div
            onClick={() => setFilterType(filterType === 'critico' ? 'todos' : 'critico')}
            className={`kpi-box kpi-box--interactive ${summary.criticalItems > 0 ? 'kpi-box--critical' : ''
              }`}
          >
            <p className="kpi-title">Abaixo / No Mínimo</p>
            <p
              className={`kpi-num ${summary.criticalItems > 0 ? 'kpi-num--danger' : 'kpi-num--gold'
                }`}
            >
              {summary.criticalItems}
            </p>
            <p className="kpi-caption">
              {summary.criticalItems > 0
                ? 'Clique para filtrar itens críticos'
                : 'Nenhum item em alerta no momento'}
            </p>
          </div>

          <div className="kpi-box kpi-box--gold">
            <p className="kpi-title">Valor Total em Estoque</p>
            <p className="kpi-num kpi-num--gold">{formatBRL(summary.totalValue)}</p>
            <p className="kpi-caption">Baseado no custo médio atual</p>
          </div>
        </div>

        {/* Busca e Filtros */}
        <div className="estoque-filter-bar">
          <input
            type="text"
            placeholder="Buscar produto ou insumo por nome..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="estoque-search-input"
          />


          <div className="estoque-pill-group">
            {(
              [
                { id: 'todos', label: 'Todos' },
                { id: 'insumo', label: 'Insumos' },
                { id: 'revenda', label: 'Revenda' },
                { id: 'critico', label: 'Estoque Crítico' },
              ] as { id: FilterType; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterType(tab.id)}
                className={`estoque-pill ${filterType === tab.id ? 'estoque-pill--active' : ''
                  }`}
              >
                {tab.label}
              </button>
            ))}

          </div>
        </div>

        {/* Tabela */}
        {/* Estoque Agrupado por Tipo */}
        {loading ? (
          <div className="estoque-table-card">
            <div className="eq-empty">Carregando estoque...</div>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="estoque-table-card">
            <div className="eq-empty">Nenhum produto encontrado para o filtro atual.</div>
          </div>
        ) : (
          <div className="estoque-groups">
            {(
              [
                { key: 'insumo' as const, title: 'Insumos', items: groupedProducts.insumos },
                { key: 'revenda' as const, title: 'Revenda', items: groupedProducts.revenda },
              ]
            )
              .filter((group) => group.items.length > 0)
              .map((group) => {
                const isOpen = openGroups[group.key]
                const criticalCount = group.items.filter(
                  (p) => Number(p.current_stock) <= Number(p.min_stock)
                ).length

                return (
                  <section key={group.key} className="estoque-group-card">
                    <button
                      type="button"
                      className="estoque-group-head"
                      aria-expanded={isOpen}
                      onClick={() =>
                        setOpenGroups((prev) => ({
                          ...prev,
                          [group.key]: !prev[group.key],
                        }))
                      }
                    >
                      <span className="estoque-group-title">
                        {isOpen ? '▾' : '▸'} {group.title}
                      </span>
                      <span className="estoque-group-meta">
                        {group.items.length} {group.items.length === 1 ? 'item' : 'itens'}
                        {criticalCount > 0 ? ` · ${criticalCount} crítico(s)` : ''}
                      </span>
                    </button>

                    {isOpen && (
                      <div className="estoque-table-wrap">
                        <table className="estoque-table">
                          <thead>
                            <tr>
                              <th className="eq-col-check">
                                <input
                                  type="checkbox"
                                  checked={group.items.every((p) => selectedIds.includes(p.id))}
                                  onChange={() => {
                                    const ids = group.items.map((p) => p.id)
                                    const allChecked = ids.every((id) => selectedIds.includes(id))
                                    setSelectedIds((prev) =>
                                      allChecked
                                        ? prev.filter((id) => !ids.includes(id))
                                        : Array.from(new Set([...prev, ...ids]))
                                    )
                                  }}
                                  aria-label={`Selecionar todos de ${group.title}`}
                                />
                              </th>
                              <th>Produto / Insumo</th>
                              <th>Status</th>
                              <th className="eq-right">Estoque Atual</th>
                              <th className="eq-right">Mínimo</th>
                              <th className="eq-right">Custo Médio</th>
                              <th className="eq-right">Ações</th>
                            </tr>
                          </thead>
                          <tbody>{renderProductRows(group.items)}</tbody>
                        </table>
                      </div>
                    )}
                  </section>
                )
              })}
          </div>
        )}
      </div>

      {/* Pop-up: Editar Produto */}
      {editProduct && (
        <div className="popup-backdrop" onClick={() => setEditProduct(null)}>
          <div className="popup-card" onClick={(e) => e.stopPropagation()}>
            <div className="popup-header">
              <div>
                <h2>Editar produto</h2>
                <p className="popup-subtitle">{editProduct.name}</p>
              </div>
              <button type="button" onClick={() => setEditProduct(null)}>
                Fechar
              </button>
            </div>

            <form onSubmit={handleSaveEditProduct} className="popup-form">
              <label>
                Nome *
                <input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                />
              </label>

              <label>
                Tipo *
                <select
                  value={editType}
                  onChange={(e) => setEditType(e.target.value as 'insumo' | 'revenda')}
                >
                  <option value="insumo">Insumo</option>
                  <option value="revenda">Revenda</option>
                </select>
              </label>

              <label>
                Unidade *
                <select
                  value={editUnit}
                  onChange={(e) => setEditUnit(e.target.value as 'g' | 'ml' | 'un')}
                >
                  <option value="g">Gramas (g)</option>
                  <option value="ml">Mililitros (ml)</option>
                  <option value="un">Unidade (un)</option>
                </select>
              </label>

              <label>
                Estoque mínimo *
                <input
                  type="text"
                  inputMode="decimal"
                  value={editMinStock}
                  onChange={(e) => setEditMinStock(e.target.value)}
                  required
                />
              </label>

              <label>
                Observações
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                />
              </label>

              <div className="popup-actions">
                <button type="button" onClick={() => setEditProduct(null)}>
                  Cancelar
                </button>
                <button type="submit" disabled={savingEdit}>
                  {savingEdit ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pop-up: Repor Estoque */}
      {purchaseProduct && (
        <div className="popup-backdrop" onClick={() => setPurchaseProduct(null)}>
          <div className="popup-card" onClick={(e) => e.stopPropagation()}>
            <div className="popup-header">
              <div>
                <h2>Repor Estoque</h2>
                <p className="popup-subtitle">{purchaseProduct.name}</p>
              </div>
              <button type="button" onClick={() => setPurchaseProduct(null)}>
                Fechar
              </button>
            </div>

            <form onSubmit={handleSavePurchase} className="popup-form">
              <label>
                Unidade de entrada
                <select
                  value={purchaseInputUnit}
                  onChange={(e) => setPurchaseInputUnit(e.target.value as InputUnit)}
                >
                  {getAllowedInputUnits(purchaseProduct.unit).map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Quantidade comprada *
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={purchaseQtyInput}
                  onChange={(e) => setPurchaseQtyInput(e.target.value)}
                />
              </label>

              <label>
                Tipo de preço
                <select
                  value={purchasePriceMode}
                  onChange={(e) => setPurchasePriceMode(e.target.value as PriceMode)}
                >
                  <option value="total">Valor total da compra</option>
                  {(purchaseProduct.unit === 'g' || purchaseProduct.unit === 'ml') && (
                    <option value="por kg ou ltrs">Por kg ou litro</option>
                  )}
                  <option value="per_base_unit">Por unidade base ({purchaseProduct.unit})</option>
                </select>
              </label>

              <label>
                Valor da compra (R$) *
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={purchasePriceInput}
                  onChange={(e) => setPurchasePriceInput(e.target.value)}
                />
              </label>

              <label>
                Observações
                <textarea
                  rows={2}
                  value={purchaseNotes}
                  onChange={(e) => setPurchaseNotes(e.target.value)}
                />
              </label>

              {purchasePreview && (
                <div className="popup-preview">
                  <div>Novo estoque: {formatFriendlyStock(purchasePreview.nextStock, purchaseProduct.unit)}</div>
                  <div>Novo custo médio: {formatFriendlyCost(purchasePreview.nextAvgCost, purchaseProduct.unit)}</div>
                </div>
              )}

              <div className="popup-actions">
                <button type="button" onClick={() => setPurchaseProduct(null)}>
                  Cancelar
                </button>
                <button type="submit" disabled={savingPurchase}>
                  {savingPurchase ? 'Salvando...' : 'Registrar Compra'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pop-up: Ajuste / Perda */}
      {adjustProduct && (
        <div className="popup-backdrop" onClick={() => setAdjustProduct(null)}>
          <div className="popup-card" onClick={(e) => e.stopPropagation()}>
            <div className="popup-header">
              <div>
                <h2>Ajuste / Perda</h2>
                <p className="popup-subtitle">{adjustProduct.name}</p>
              </div>
              <button type="button" onClick={() => setAdjustProduct(null)}>
                Fechar
              </button>
            </div>

            <form onSubmit={handleSaveAdjust} className="popup-form">
              <label>
                Tipo de movimentação
                <select
                  value={adjustType}
                  onChange={(e) => setAdjustType(e.target.value as 'ajuste' | 'perda')}
                >
                  <option value="perda">Perda / Descarte</option>
                  <option value="ajuste">Ajuste manual</option>
                </select>
              </label>

              <label>
                Unidade
                <select
                  value={adjustInputUnit}
                  onChange={(e) => setAdjustInputUnit(e.target.value as InputUnit)}
                >
                  {getAllowedInputUnits(adjustProduct.unit).map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Quantidade *
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={adjustQtyInput}
                  onChange={(e) => setAdjustQtyInput(e.target.value)}
                />
              </label>

              <label>
                Observações
                <textarea
                  rows={2}
                  value={adjustNotes}
                  onChange={(e) => setAdjustNotes(e.target.value)}
                />
              </label>

              <div className="popup-actions">
                <button type="button" onClick={() => setAdjustProduct(null)}>
                  Cancelar
                </button>
                <button type="submit" disabled={savingAdjust}>
                  {savingAdjust ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pop-up: Novo Produto */}
      {showNewModal && (
        <div className="popup-backdrop" onClick={() => setShowNewModal(false)}>
          <div className="popup-card" onClick={(e) => e.stopPropagation()}>
            <div className="popup-header">
              <div>
                <h2>Novo Produto / Insumo</h2>
              </div>
              <button type="button" onClick={() => setShowNewModal(false)}>
                Fechar
              </button>
            </div>

            <form onSubmit={handleCreateProduct} className="popup-form">
              <label>
                Nome *
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                />
              </label>

              <label>
                Tipo *
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as 'insumo' | 'revenda')}
                >
                  <option value="insumo">Insumo</option>
                  <option value="revenda">Revenda</option>
                </select>
              </label>

              <label>
                Unidade base *
                <select
                  value={newBaseUnit}
                  onChange={(e) => {
                    const nextUnit = e.target.value as 'g' | 'ml' | 'un'
                    setNewBaseUnit(nextUnit)
                    setNewInputUnit(defaultInputUnit(nextUnit))
                  }}
                >
                  <option value="g">Gramas (g)</option>
                  <option value="ml">Mililitros (ml)</option>
                  <option value="un">Unidade (un)</option>
                </select>
              </label>

              <label>
                Unidade de entrada
                <select
                  value={newInputUnit}
                  onChange={(e) => setNewInputUnit(e.target.value as InputUnit)}
                >
                  {getAllowedInputUnits(newBaseUnit).map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Estoque inicial
                <input
                  type="text"
                  inputMode="decimal"
                  value={newStockInput}
                  onChange={(e) => setNewStockInput(e.target.value)}
                />
              </label>

              <label>
                Estoque mínimo
                <input
                  type="text"
                  inputMode="decimal"
                  value={newMinStockInput}
                  onChange={(e) => setNewMinStockInput(e.target.value)}
                />
              </label>

              <label>
                Tipo de preço
                <select
                  value={newPriceMode}
                  onChange={(e) => setNewPriceMode(e.target.value as PriceMode)}
                >
                  <option value="total">Valor total</option>
                  {(newBaseUnit === 'g' || newBaseUnit === 'ml') && (
                    <option value="por kg ou ltrs">Por kg ou litro</option>
                  )}
                  <option value="per_base_unit">Por unidade base ({newBaseUnit})</option>
                </select>
              </label>

              <label>
                Valor inicial (R$)
                <input
                  type="text"
                  inputMode="decimal"
                  value={newPriceInput}
                  onChange={(e) => setNewPriceInput(e.target.value)}
                />
              </label>

              <label>
                Observações
                <textarea
                  rows={2}
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                />
              </label>

              <div className="popup-actions">
                <button type="button" onClick={() => setShowNewModal(false)}>
                  Cancelar
                </button>
                <button type="submit" disabled={savingNew}>
                  {savingNew ? 'Salvando...' : 'Cadastrar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pop-up: Remover Produto */}
      {showDeleteModal && (
        <div className="popup-backdrop" onClick={() => setShowDeleteModal(false)}>
          <div className="popup-card" onClick={(e) => e.stopPropagation()}>
            <div className="popup-header">
              <div>
                <h2>Remover Produto(s)</h2>
                <p className="popup-subtitle">{deleteTargetIds.length} selecionado(s)</p>
              </div>
              <button type="button" onClick={() => setShowDeleteModal(false)}>
                Fechar
              </button>
            </div>

            <form onSubmit={handleRemoveProducts} className="popup-form">
              <label>
                Modo de remoção
                <select
                  value={deleteMode}
                  onChange={(e) => setDeleteMode(e.target.value as 'inativar' | 'excluir')}
                >
                  <option value="inativar">Ocultar / Preservar histórico</option>
                  <option value="excluir">Excluir permanentemente</option>
                </select>
              </label>

              <div className="popup-actions">
                <button type="button" onClick={() => setShowDeleteModal(false)}>
                  Cancelar
                </button>
                <button type="submit" disabled={deletingProduct}>
                  {deletingProduct ? 'Removendo...' : 'Confirmar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pop-up: Resgatar Ocultos */}
      {showRestoreModal && (
        <div className="popup-backdrop" onClick={() => setShowRestoreModal(false)}>
          <div className="popup-card" onClick={(e) => e.stopPropagation()}>
            <div className="popup-header">
              <div>
                <h2>Resgatar Produtos Ocultos</h2>
              </div>
              <button type="button" onClick={() => setShowRestoreModal(false)}>
                Fechar
              </button>
            </div>

            <form onSubmit={handleRestoreProducts} className="popup-form">
              <div className="popup-list">
                {hiddenProducts.map((p) => (
                  <label key={p.id}>
                    <input
                      type="checkbox"
                      checked={restoreSelectedIds.includes(p.id)}
                      onChange={() => toggleSelectRestore(p.id)}
                    />
                    {p.name} ({p.unit})
                  </label>
                ))}
              </div>

              <div className="popup-actions">
                <button type="button" onClick={() => setShowRestoreModal(false)}>
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={restoringProducts || restoreSelectedIds.length === 0}
                >
                  {restoringProducts ? 'Resgatando...' : 'Resgatar selecionados'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}