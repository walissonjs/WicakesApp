'use client'

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Product } from '@/lib/types'
import './estoque.css'

type FilterType = 'todos' | 'insumo' | 'revenda' | 'critico'
type InputUnit = 'g' | 'kg' | 'ml' | 'l' | 'un'
type PriceMode = 'total' | 'per_kilo_or_liter' | 'per_base_unit'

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
  } else if (priceMode === 'per_kilo_or_liter' && (baseUnit === 'g' || baseUnit === 'ml')) {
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

  function closeAllPopups() {
    setShowNewModal(false)
    setShowDeleteModal(false)
    setShowRestoreModal(false)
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

  async function loadProducts() {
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
  }

  useEffect(() => {
    loadProducts()
  }, [])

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

  const allFilteredSelected =
    filteredProducts.length > 0 &&
    filteredProducts.every((p) => selectedIds.includes(p.id))

  function toggleSelectAllFiltered() {
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredProducts.map((p) => p.id))
      setSelectedIds((prev) => prev.filter((id) => !filteredSet.has(id)))
    } else {
      const merged = new Set([...selectedIds, ...filteredProducts.map((p) => p.id)])
      setSelectedIds(Array.from(merged))
    }
  }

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
    if (!purchaseProduct || !purchasePreview) return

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
    if (rawQty === 0) return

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
            className={`kpi-box kpi-box--interactive ${
              summary.criticalItems > 0 ? 'kpi-box--critical' : ''
            }`}
          >
            <p className="kpi-title">Abaixo / No Mínimo</p>
            <p
              className={`kpi-num ${
                summary.criticalItems > 0 ? 'kpi-num--danger' : 'kpi-num--gold'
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
                className={`estoque-pill ${
                  filterType === tab.id ? 'estoque-pill--active' : ''
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tabela */}
        <div className="estoque-panel">
          {loading ? (
            <div className="estoque-empty-state">
              <p className="estoque-empty-copy">Carregando estoque...</p>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="estoque-empty-state">
              <p className="estoque-empty-heading">Nenhum produto encontrado</p>
              <p className="estoque-empty-copy">
                Cadastre um novo insumo/produto, resgate um item oculto ou ajuste os filtros.
              </p>
            </div>
          ) : (
            <div className="estoque-scroll">
              <table className="eq-table">
                <thead>
                  <tr>
                    <th className="th-check">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllFiltered}
                        title="Selecionar todos"
                        className="eq-check"
                      />
                    </th>
                    <th>Produto / Insumo</th>
                    <th>Tipo</th>
                    <th>Estoque Atual</th>
                    <th>Mínimo</th>
                    <th>Custo Médio</th>
                    <th>Valor em Estoque</th>
                    <th className="th-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProducts.map((product) => {
                    const current = Number(product.current_stock)
                    const min = Number(product.min_stock)
                    const avgCost = Number(product.average_cost)
                    const isCritical = current <= min
                    const isSelected = selectedIds.includes(product.id)

                    const rowClass = isSelected
                      ? 'tr--selected'
                      : isCritical
                      ? 'tr--critical'
                      : ''

                    return (
                      <tr key={product.id} className={rowClass}>
                        <td className="td-check">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectProduct(product.id)}
                            className="eq-check"
                          />
                        </td>

                        <td>
                          <div className="item-title">{product.name}</div>
                          {product.notes && <div className="item-sub">{product.notes}</div>}
                        </td>

                        <td>
                          <span
                            className={`type-tag ${
                              product.type === 'insumo'
                                ? 'type-tag--insumo'
                                : 'type-tag--revenda'
                            }`}
                          >
                            {product.type === 'insumo' ? 'Insumo' : 'Revenda'}
                          </span>
                        </td>

                        <td>
                          <div
                            className={`qty-main ${isCritical ? 'qty-main--danger' : ''}`}
                          >
                            {formatFriendlyStock(current, product.unit)}
                          </div>
                          {isCritical && <span className="qty-warn">Repor estoque</span>}
                        </td>

                        <td>{formatFriendlyStock(min, product.unit)}</td>
                        <td>{formatFriendlyCost(avgCost, product.unit)}</td>
                        <td className="total-col">{formatBRL(current * avgCost)}</td>

                        <td className="td-right">
                          <button
                            type="button"
                            onClick={() => {
                              const base = product.unit as 'g' | 'ml' | 'un'
                              setPurchaseProduct(product)
                              setPurchaseInputUnit(defaultInputUnit(base))
                              setPurchasePriceMode('total')
                              setPurchaseQtyInput('')
                              setPurchasePriceInput('')
                              setPurchaseNotes('')
                            }}
                            className="eq-btn eq-btn--sm-wine"
                          >
                            + Compra
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const base = product.unit as 'g' | 'ml' | 'un'
                              setAdjustProduct(product)
                              setAdjustType('perda')
                              setAdjustInputUnit(defaultInputUnit(base))
                              setAdjustQtyInput('')
                              setAdjustNotes('')
                            }}
                            className="eq-btn eq-btn--sm-gold"
                          >
                            Ajuste / Perda
                          </button>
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

      {/* JANELA EXTERNA 1: CADASTRO DE NOVO PRODUTO / INSUMO */}
      {showNewModal && (
        <div
          className="popup-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowNewModal(false)
          }}
        >
          <div className="popup-window" role="dialog" aria-modal="true" aria-labelledby="modal-novo-titulo">
            <div className="popup-head">
              <div>
                <h2 id="modal-novo-titulo" className="popup-title">
                  Cadastrar Novo Produto / Insumo
                </h2>
                <p className="popup-subtitle">
                  Preencha os dados iniciais e a forma de cobrança para calcular o custo médio.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="popup-close-btn"
                aria-label="Fechar janela"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleCreateProduct} className="popup-form">
              <div>
                <label className="popup-label">Nome do Produto / Insumo *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Farinha de Trigo, Mussarela, Coca-Cola Lata"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="popup-field"
                />
              </div>

              <div className="popup-row-3">
                <div>
                  <label className="popup-label">Tipo *</label>
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as 'insumo' | 'revenda')}
                    className="popup-field"
                  >
                    <option value="insumo">Insumo</option>
                    <option value="revenda">Revenda</option>
                  </select>
                </div>

                <div>
                  <label className="popup-label">Unidade Base *</label>
                  <select
                    value={newBaseUnit}
                    onChange={(e) => {
                      const nextBase = e.target.value as 'g' | 'ml' | 'un'
                      setNewBaseUnit(nextBase)
                      setNewInputUnit(defaultInputUnit(nextBase))
                      if (nextBase === 'un' && newPriceMode === 'per_kilo_or_liter') {
                        setNewPriceMode('total')
                      }
                    }}
                    className="popup-field"
                  >
                    <option value="g">Peso (g / kg)</option>
                    <option value="ml">Volume (ml / L)</option>
                    <option value="un">Unidade (un)</option>
                  </select>
                </div>

                <div>
                  <label className="popup-label">Digitar Qtd em *</label>
                  <select
                    value={newInputUnit}
                    onChange={(e) => setNewInputUnit(e.target.value as InputUnit)}
                    className="popup-field"
                  >
                    {getAllowedInputUnits(newBaseUnit).map((u) => (
                      <option key={u} value={u}>
                        {u === 'kg'
                          ? 'kg (Quilos)'
                          : u === 'g'
                          ? 'g (Gramas)'
                          : u === 'l'
                          ? 'L (Litros)'
                          : u === 'ml'
                          ? 'ml (Mililitros)'
                          : 'un (Unidades)'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="popup-row-2">
                <div>
                  <label className="popup-label">Quantidade Inicial ({newInputUnit})</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder={
                      newInputUnit === 'kg' ? 'Ex: 2,7 ou 8,7' : newInputUnit === 'g' ? 'Ex: 2700' : 'Ex: 12'
                    }
                    value={newStockInput}
                    onChange={(e) => setNewStockInput(e.target.value)}
                    className="popup-field"
                  />
                </div>

                <div>
                  <label className="popup-label">Estoque Mínimo ({newInputUnit})</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder={newInputUnit === 'kg' ? 'Ex: 1,5' : 'Ex: 5'}
                    value={newMinStockInput}
                    onChange={(e) => setNewMinStockInput(e.target.value)}
                    className="popup-field"
                  />
                </div>
              </div>

              <div className="popup-row-2">
                <div>
                  <label className="popup-label">Como informar o valor? *</label>
                  <select
                    value={newPriceMode}
                    onChange={(e) => setNewPriceMode(e.target.value as PriceMode)}
                    className="popup-field"
                  >
                    <option value="total">Valor total pago (R$)</option>
                    {(newBaseUnit === 'g' || newBaseUnit === 'ml') && (
                      <option value="per_kilo_or_liter">
                        Preço por {newBaseUnit === 'g' ? 'kg' : 'L'} (R$)
                      </option>
                    )}
                    <option value="per_base_unit">Preço por {newBaseUnit} (R$)</option>
                  </select>
                </div>

                <div>
                  <label className="popup-label">
                    {newPriceMode === 'total'
                      ? 'Valor Total Pago (R$)'
                      : newPriceMode === 'per_kilo_or_liter'
                      ? `Preço por ${newBaseUnit === 'g' ? 'kg' : 'L'} (R$)`
                      : `Preço por ${newBaseUnit} (R$)`}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder={
                      newPriceMode === 'per_kilo_or_liter' ? 'Ex: 36,90' : 'Ex: 40,00'
                    }
                    value={newPriceInput}
                    onChange={(e) => setNewPriceInput(e.target.value)}
                    className="popup-field"
                  />
                </div>
              </div>

              {newProductPreview.initialStockBase > 0 && (
                <div className="popup-summary-card">
                  <strong>Cálculo automático do cadastro:</strong>
                  <div>
                    • Estoque inicial:{' '}
                    <strong>
                      {formatFriendlyStock(newProductPreview.initialStockBase, newBaseUnit)}
                    </strong>
                  </div>
                  <div>
                    • Valor total calculado:{' '}
                    <strong>{formatBRL(newProductPreview.totalCost)}</strong>
                  </div>
                  <div>
                    • Custo médio:{' '}
                    <strong>
                      {formatFriendlyCost(newProductPreview.unitCostBase, newBaseUnit)}
                    </strong>
                  </div>
                </div>
              )}

              <div>
                <label className="popup-label">Observações (opcional)</label>
                <input
                  type="text"
                  placeholder="Ex: Peças fracionadas, pacote fechado..."
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  className="popup-field"
                />
              </div>

              <div className="popup-footer">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="eq-btn eq-btn--ghost"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingNew}
                  className="eq-btn eq-btn--primary"
                >
                  {savingNew ? 'Salvando...' : 'Salvar Produto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* JANELA EXTERNA 2: REMOVER PRODUTO(S) */}
      {showDeleteModal && (
        <div
          className="popup-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowDeleteModal(false)
          }}
        >
          <div className="popup-window" role="dialog" aria-modal="true" aria-labelledby="modal-remover-titulo">
            <div className="popup-head">
              <div>
                <h2 id="modal-remover-titulo" className="popup-title">
                  Remover Produto(s) / Insumo(s)
                </h2>
                <p className="popup-subtitle">
                  Oculte para preservar o histórico e resgatar depois ou exclua definitivamente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="popup-close-btn"
                aria-label="Fechar janela"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleRemoveProducts} className="popup-form">
              <div>
                <div className="popup-select-all-row">
                  <label className="popup-label" style={{ marginBottom: 0 }}>
                    Itens selecionados ({deleteTargetIds.length}) *
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setDeleteTargetIds(
                        deleteTargetIds.length === products.length
                          ? []
                          : products.map((p) => p.id)
                      )
                    }
                    className="popup-link-action"
                  >
                    {deleteTargetIds.length === products.length
                      ? 'Desmarcar todos'
                      : 'Selecionar todos'}
                  </button>
                </div>

                <div className="popup-checklist">
                  {products.map((p) => {
                    const checked = deleteTargetIds.includes(p.id)
                    return (
                      <label key={p.id} className="popup-check-row">
                        <div className="popup-check-left">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setDeleteTargetIds((prev) =>
                                prev.includes(p.id)
                                  ? prev.filter((item) => item !== p.id)
                                  : [...prev, p.id]
                              )
                            }
                            className="eq-check"
                          />
                          <span className="item-title">{p.name}</span>
                        </div>
                        <span className="item-sub">
                          {formatFriendlyStock(Number(p.current_stock), p.unit)}
                        </span>
                      </label>
                    )
                  })}
                </div>
              </div>

              <div>
                <label className="popup-label">Forma de Remoção</label>
                <select
                  value={deleteMode}
                  onChange={(e) => setDeleteMode(e.target.value as 'inativar' | 'excluir')}
                  className="popup-field"
                >
                  <option value="inativar">
                    Ocultar / Preservar histórico (pode ser resgatado depois)
                  </option>
                  <option value="excluir">Excluir permanentemente do banco</option>
                </select>
              </div>

              <div className="popup-footer">
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(false)}
                  className="eq-btn eq-btn--ghost"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={deletingProduct || deleteTargetIds.length === 0}
                  className="eq-btn eq-btn--danger-solid"
                >
                  {deletingProduct
                    ? 'Removendo...'
                    : `Confirmar (${deleteTargetIds.length})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* JANELA EXTERNA 3: RESGATAR PRODUTOS OCULTOS */}
      {showRestoreModal && (
        <div
          className="popup-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowRestoreModal(false)
          }}
        >
          <div className="popup-window" role="dialog" aria-modal="true" aria-labelledby="modal-resgatar-titulo">
            <div className="popup-head">
              <div>
                <h2 id="modal-resgatar-titulo" className="popup-title">
                  Resgatar Itens Ocultos
                </h2>
                <p className="popup-subtitle">
                  Itens ocultos mantêm seu saldo de estoque e histórico de movimentações.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRestoreModal(false)}
                className="popup-close-btn"
                aria-label="Fechar janela"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleRestoreProducts} className="popup-form">
              {hiddenProducts.length === 0 ? (
                <p className="estoque-empty-copy">Não há itens ocultos no momento.</p>
              ) : (
                <div className="popup-checklist">
                  {hiddenProducts.map((p) => {
                    const checked = restoreSelectedIds.includes(p.id)
                    return (
                      <label key={p.id} className="popup-check-row">
                        <div className="popup-check-left">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelectRestore(p.id)}
                            className="eq-check"
                          />
                          <div>
                            <div className="item-title">{p.name}</div>
                            <div className="item-sub">
                              Custo: {formatFriendlyCost(Number(p.average_cost), p.unit)}
                            </div>
                          </div>
                        </div>
                        <span className="item-sub">
                          {formatFriendlyStock(Number(p.current_stock), p.unit)}
                        </span>
                      </label>
                    )
                  })}
                </div>
              )}

              <div className="popup-footer">
                <button
                  type="button"
                  onClick={() => setShowRestoreModal(false)}
                  className="eq-btn eq-btn--ghost"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={restoringProducts || restoreSelectedIds.length === 0}
                  className="eq-btn eq-btn--primary"
                >
                  {restoringProducts
                    ? 'Resgatando...'
                    : `Resgatar (${restoreSelectedIds.length})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* JANELA EXTERNA 4: REGISTRAR COMPRA */}
      {purchaseProduct && (
        <div
          className="popup-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPurchaseProduct(null)
          }}
        >
          <div className="popup-window" role="dialog" aria-modal="true" aria-labelledby="modal-compra-titulo">
            <div className="popup-head">
              <div>
                <h2 id="modal-compra-titulo" className="popup-title">
                  Registrar Compra
                </h2>
                <p className="popup-subtitle">{purchaseProduct.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setPurchaseProduct(null)}
                className="popup-close-btn"
                aria-label="Fechar janela"
              >
                ×
              </button>
            </div>

            <div className="popup-summary-card popup-summary-card--wine">
              <div>
                Estoque atual:{' '}
                <strong>
                  {formatFriendlyStock(
                    Number(purchaseProduct.current_stock),
                    purchaseProduct.unit
                  )}
                </strong>
              </div>
              <div>
                Custo médio atual:{' '}
                <strong>
                  {formatFriendlyCost(Number(purchaseProduct.average_cost), purchaseProduct.unit)}
                </strong>
              </div>
            </div>

            <form onSubmit={handleSavePurchase} className="popup-form">
              <div className="popup-row-2">
                <div>
                  <label className="popup-label">Quantidade Comprada *</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder={
                      purchaseInputUnit === 'kg'
                        ? 'Ex: 2,7 ou 8,7'
                        : purchaseInputUnit === 'g'
                        ? 'Ex: 2700'
                        : 'Ex: 24'
                    }
                    value={purchaseQtyInput}
                    onChange={(e) => setPurchaseQtyInput(e.target.value)}
                    className="popup-field"
                  />
                </div>

                <div>
                  <label className="popup-label">Unidade Digitada *</label>
                  <select
                    value={purchaseInputUnit}
                    onChange={(e) => setPurchaseInputUnit(e.target.value as InputUnit)}
                    className="popup-field"
                  >
                    {getAllowedInputUnits(purchaseProduct.unit as 'g' | 'ml' | 'un').map((u) => (
                      <option key={u} value={u}>
                        {u === 'kg'
                          ? 'kg (Quilos)'
                          : u === 'g'
                          ? 'g (Gramas)'
                          : u === 'l'
                          ? 'L (Litros)'
                          : u === 'ml'
                          ? 'ml (Mililitros)'
                          : 'un (Unidades)'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="popup-row-2">
                <div>
                  <label className="popup-label">Como informar o valor? *</label>
                  <select
                    value={purchasePriceMode}
                    onChange={(e) => setPurchasePriceMode(e.target.value as PriceMode)}
                    className="popup-field"
                  >
                    <option value="total">Valor total da compra (R$)</option>
                    {(purchaseProduct.unit === 'g' || purchaseProduct.unit === 'ml') && (
                      <option value="per_kilo_or_liter">
                        Preço por {purchaseProduct.unit === 'g' ? 'kg' : 'L'} (R$)
                      </option>
                    )}
                    <option value="per_base_unit">
                      Preço por {purchaseProduct.unit} (R$)
                    </option>
                  </select>
                </div>

                <div>
                  <label className="popup-label">
                    {purchasePriceMode === 'total'
                      ? 'Valor Total Pago (R$) *'
                      : purchasePriceMode === 'per_kilo_or_liter'
                      ? `Preço por ${purchaseProduct.unit === 'g' ? 'kg' : 'L'} (R$) *`
                      : `Preço por ${purchaseProduct.unit} (R$) *`}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder={
                      purchasePriceMode === 'per_kilo_or_liter' ? 'Ex: 36,90' : 'Ex: 40,00'
                    }
                    value={purchasePriceInput}
                    onChange={(e) => setPurchasePriceInput(e.target.value)}
                    className="popup-field"
                  />
                </div>
              </div>

              {purchasePreview && (
                <div className="popup-summary-card">
                  <strong>Prévia após salvar:</strong>
                  <div>
                    • Entrada no estoque:{' '}
                    <strong>
                      {formatFriendlyStock(purchasePreview.baseQty, purchaseProduct.unit)}
                    </strong>
                  </div>
                  <div>
                    • Valor total pago nesta compra:{' '}
                    <strong>{formatBRL(purchasePreview.totalCost)}</strong>
                  </div>
                  <div>
                    • Novo estoque total:{' '}
                    <strong>
                      {formatFriendlyStock(purchasePreview.nextStock, purchaseProduct.unit)}
                    </strong>
                  </div>
                  <div>
                    • Novo custo médio ponderado:{' '}
                    <strong>
                      {formatFriendlyCost(purchasePreview.nextAvgCost, purchaseProduct.unit)}
                    </strong>
                  </div>
                </div>
              )}

              <div>
                <label className="popup-label">Observação / Fornecedor (opcional)</label>
                <input
                  type="text"
                  placeholder="Ex: Peças 4,5kg + 4,2kg, Atacadão..."
                  value={purchaseNotes}
                  onChange={(e) => setPurchaseNotes(e.target.value)}
                  className="popup-field"
                />
              </div>

              <div className="popup-footer">
                <button
                  type="button"
                  onClick={() => setPurchaseProduct(null)}
                  className="eq-btn eq-btn--ghost"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingPurchase || !purchasePreview}
                  className="eq-btn eq-btn--primary"
                >
                  {savingPurchase ? 'Registrando...' : 'Confirmar Entrada'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* JANELA EXTERNA 5: AJUSTE OU PERDA */}
      {adjustProduct && (
        <div
          className="popup-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAdjustProduct(null)
          }}
        >
          <div className="popup-window popup-window--compact" role="dialog" aria-modal="true" aria-labelledby="modal-ajuste-titulo">
            <div className="popup-head">
              <div>
                <h2 id="modal-ajuste-titulo" className="popup-title">
                  Ajuste / Perda de Estoque
                </h2>
                <p className="popup-subtitle">{adjustProduct.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustProduct(null)}
                className="popup-close-btn"
                aria-label="Fechar janela"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSaveAdjust} className="popup-form">
              <div className="popup-row-2">
                <div>
                  <label className="popup-label">Tipo de Movimentação</label>
                  <select
                    value={adjustType}
                    onChange={(e) => setAdjustType(e.target.value as 'ajuste' | 'perda')}
                    className="popup-field"
                  >
                    <option value="perda">Perda / Descarte</option>
                    <option value="ajuste">Ajuste (+ ou -)</option>
                  </select>
                </div>

                <div>
                  <label className="popup-label">Unidade Digitada</label>
                  <select
                    value={adjustInputUnit}
                    onChange={(e) => setAdjustInputUnit(e.target.value as InputUnit)}
                    className="popup-field"
                  >
                    {getAllowedInputUnits(adjustProduct.unit as 'g' | 'ml' | 'un').map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="popup-label">Quantidade ({adjustInputUnit}) *</label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  placeholder={
                    adjustType === 'perda'
                      ? 'Ex: 0,250 ou 250'
                      : 'Ex: -0,150 para diminuir ou 0,150 para somar'
                  }
                  value={adjustQtyInput}
                  onChange={(e) => setAdjustQtyInput(e.target.value)}
                  className="popup-field"
                />
              </div>

              <div>
                <label className="popup-label">Motivo</label>
                <input
                  type="text"
                  placeholder="Ex: Apara/sobra, contagem física..."
                  value={adjustNotes}
                  onChange={(e) => setAdjustNotes(e.target.value)}
                  className="popup-field"
                />
              </div>

              <div className="popup-footer">
                <button
                  type="button"
                  onClick={() => setAdjustProduct(null)}
                  className="eq-btn eq-btn--ghost"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingAdjust}
                  className="eq-btn eq-btn--primary"
                >
                  {savingAdjust ? 'Salvando...' : 'Registrar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}