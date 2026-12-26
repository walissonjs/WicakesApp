'use client'

import { useCallback, useEffect, useMemo, useRef, useState, } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Product } from '@/lib/types'
import './cardapio.css'

type MenuCategory = 'pizza' | 'salgado' | 'bebida' | 'sobremesa' | 'outro'
type MenuItemType = 'produzido' | 'revenda'
type CategoryFilter = 'todos' | MenuCategory

interface RecipeRow {
  id: string
  name: string
  yield_quantity: number
  yield_unit: string
  active: boolean
}

interface RecipeIngredientRow {
  id: string
  recipe_id: string
  product_id: string
  quantity: number
  unit: string
}

interface MenuItemRow {
  id: string
  name: string
  category: MenuCategory
  type: MenuItemType
  recipe_id: string | null
  product_id: string | null
  cost_price: number
  suggested_price: number | null
  sale_price: number
  profit?: number
  active: boolean
  sort_order: number | null
}

function parsePtNumber(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '')
  if (!cleaned) return 0
  if (cleaned.includes(',') && cleaned.includes('.')) {
    return parseFloat(cleaned.replace(/\./g, '').replace(',', '.')) || 0
  }
  return parseFloat(cleaned.replace(',', '.')) || 0
}

export default function CardapioPage() {
  const supabase = useMemo(() => createClient(), [])

  const [menuItems, setMenuItems] = useState<MenuItemRow[]>([])
  const [recipes, setRecipes] = useState<RecipeRow[]>([])
  const [ingredients, setIngredients] = useState<RecipeIngredientRow[]>([])
  const [products, setProducts] = useState<Product[]>([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [syncingCosts, setSyncingCosts] = useState(false)

  // Filtros
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('todos')

  // Modal Novo / Editar Item do Cardápio
  const [showModal, setShowModal] = useState(false)
  const [editingItem, setEditingItem] = useState<MenuItemRow | null>(null)
  const [savingItem, setSavingItem] = useState(false)

  const [itemName, setItemName] = useState('')
  const [itemCategory, setItemCategory] = useState<MenuCategory>('pizza')
  const [itemType, setItemType] = useState<MenuItemType>('produzido')
  const [selectedRecipeId, setSelectedRecipeId] = useState('')
  const [selectedProductId, setSelectedProductId] = useState('')
  const [markupInput, setMarkupInput] = useState('2')
  const [suggestedPriceInput, setSuggestedPriceInput] = useState('')
  const [salePriceInput, setSalePriceInput] = useState('')
  const [sortOrderInput, setSortOrderInput] = useState('0')

  const formatBRL = (value: number) =>
    new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value || 0)

  const formatNumber = (value: number) =>
    new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 1,
    }).format(value || 0)

  function notifySuccess(msg: string) {
    setSuccessMsg(msg)
    setTimeout(() => setSuccessMsg(null), 4000)
  }

  const selectedRecipeIdRef = useRef(selectedRecipeId)
  const selectedProductIdRef = useRef(selectedProductId)

  useEffect(() => {
    selectedRecipeIdRef.current = selectedRecipeId
  }, [selectedRecipeId])

  useEffect(() => {
    selectedProductIdRef.current = selectedProductId
  }, [selectedProductId])

  const loadAllData = useCallback(async () => {
    setLoading(true)
    setError(null)

    const [menuRes, recipesRes, ingRes, productsRes] = await Promise.all([
      supabase
        .from('menu_items')
        .select('*')
        .eq('active', true)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('recipes')
        .select('id, name, yield_quantity, yield_unit, active')
        .eq('active', true)
        .order('name', { ascending: true }),
      supabase.from('recipe_ingredients').select('id, recipe_id, product_id, quantity, unit'),
      supabase
        .from('products')
        .select('*')
        .eq('active', true)
        .order('name', { ascending: true }),
    ])

    if (menuRes.error || recipesRes.error || ingRes.error || productsRes.error) {
      const msg =
        menuRes.error?.message ||
        recipesRes.error?.message ||
        ingRes.error?.message ||
        productsRes.error?.message ||
        'Erro ao carregar dados do cardápio'
      console.error(menuRes.error || recipesRes.error || ingRes.error || productsRes.error)
      setError(`Erro ao carregar cardápio: ${msg}`)
      setLoading(false)
      return
    }

    const loadedMenu = (menuRes.data as MenuItemRow[]) || []
    const loadedRecipes = (recipesRes.data as RecipeRow[]) || []
    const loadedIng = (ingRes.data as RecipeIngredientRow[]) || []
    const loadedProducts = (productsRes.data as Product[]) || []

    setMenuItems(loadedMenu)
    setRecipes(loadedRecipes)
    setIngredients(loadedIng)
    setProducts(loadedProducts)

    if (loadedRecipes.length > 0 && !selectedRecipeIdRef.current) {
      setSelectedRecipeId(loadedRecipes[0].id)
    }
    if (loadedProducts.length > 0 && !selectedProductIdRef.current) {
      setSelectedProductId(loadedProducts[0].id)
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

  const productMap = useMemo(() => {
    const map = new Map<string, Product>()
    products.forEach((p) => map.set(p.id, p))
    return map
  }, [products])

  const recipeMap = useMemo(() => {
    const map = new Map<string, RecipeRow>()
    recipes.forEach((r) => map.set(r.id, r))
    return map
  }, [recipes])

  // Filtragem de Itens apenas REVENDA
  const resaleProducts = useMemo(
    () => products.filter((p) => p.type === 'revenda'), [products]
  )

  // Custo unitário calculado de cada receita com base no custo médio dos insumos
  const recipeUnitCostMap = useMemo(() => {
    const totalByRecipe = new Map<string, number>()
    recipes.forEach((r) => totalByRecipe.set(r.id, 0))

    ingredients.forEach((ing) => {
      const prod = productMap.get(ing.product_id)
      const avgCost = prod ? Number(prod.average_cost) || 0 : 0
      const partial = Number(ing.quantity) * avgCost
      totalByRecipe.set(ing.recipe_id, (totalByRecipe.get(ing.recipe_id) || 0) + partial)
    })

    const unitByRecipe = new Map<string, number>()
    recipes.forEach((r) => {
      const totalCost = totalByRecipe.get(r.id) || 0
      const y = Number(r.yield_quantity) || 1
      unitByRecipe.set(r.id, y > 0 ? totalCost / y : totalCost)
    })

    return unitByRecipe
  }, [recipes, ingredients, productMap])

  const liveCostPrice = useMemo(() => {
    if (itemType === 'produzido') {
      return Number((recipeUnitCostMap.get(selectedRecipeId) || 0).toFixed(2))
    }
    const prod = productMap.get(selectedProductId)
    return Number((prod ? Number(prod.average_cost) || 0 : 0).toFixed(2))
  }, [itemType, selectedRecipeId, selectedProductId, recipeUnitCostMap, productMap])

  function openNewModal() {
    setEditingItem(null)
    setItemName('')
    setItemCategory('pizza')
    setItemType('produzido')
    const defaultRecId = recipes[0]?.id || ''
    const defaultProdId = resaleProducts[0]?.id || ''
    setSelectedRecipeId(defaultRecId)
    setSelectedProductId(defaultProdId)
    setMarkupInput('2')

    const initialCost =
      recipes[0]
        ? Number((recipeUnitCostMap.get(recipes[0].id) || 0).toFixed(2))
        : Number((products[0] ? Number(products[0].average_cost) || 0 : 0).toFixed(2))

    const suggested = Number((initialCost * 2).toFixed(2))
    setSuggestedPriceInput(suggested > 0 ? suggested.toFixed(2).replace('.', ',') : '')
    setSalePriceInput(suggested > 0 ? suggested.toFixed(2).replace('.', ',') : '')
    setSortOrderInput(String((menuItems.length + 1) * 10))
    setShowModal(true)
  }

  function openEditModal(item: MenuItemRow) {
    setEditingItem(item)
    setItemName(item.name)
    setItemCategory(item.category)
    setItemType(item.type)
    setSelectedRecipeId(item.recipe_id || recipes[0]?.id || '')
    setSelectedProductId(item.product_id || resaleProducts[0]?.id || '')
    setMarkupInput('2')
    setSuggestedPriceInput(
      item.suggested_price != null
        ? Number(item.suggested_price).toFixed(2).replace('.', ',')
        : ''
    )
    setSalePriceInput(Number(item.sale_price || 0).toFixed(2).replace('.', ','))
    setSortOrderInput(String(item.sort_order ?? 0))
    setShowModal(true)
  }

  function handleApplyMarkup() {
    const mult = Math.max(0.1, parsePtNumber(markupInput) || 2)
    const calculated = Number((liveCostPrice * mult).toFixed(2))
    const formatted = calculated.toFixed(2).replace('.', ',')
    setSuggestedPriceInput(formatted)
    if (!editingItem || !salePriceInput.trim()) {
      setSalePriceInput(formatted)
    }
  }

  async function handleSaveItem(e: React.FormEvent) {
    e.preventDefault()
    if (!itemName.trim()) return

    setSavingItem(true)
    setError(null)

    const costPrice = Number(liveCostPrice.toFixed(2))
    const parsedSuggested = parsePtNumber(suggestedPriceInput)
    const suggestedPrice =
      suggestedPriceInput.trim() !== ''
        ? Number(Math.max(0, parsedSuggested).toFixed(2))
        : Number((costPrice * 2).toFixed(2))
    const salePrice = Number(Math.max(0, parsePtNumber(salePriceInput)).toFixed(2))
    const sortOrder = parseInt(sortOrderInput, 10) || 0

    const payload = {
      name: itemName.trim(),
      category: itemCategory,
      type: itemType,
      recipe_id: itemType === 'produzido' ? selectedRecipeId || null : null,
      product_id: itemType === 'revenda' ? selectedProductId || null : null,
      cost_price: costPrice,
      suggested_price: suggestedPrice,
      sale_price: salePrice,
      sort_order: sortOrder,
      active: true,
    }

    if (editingItem) {
      const { error: updateError } = await supabase
        .from('menu_items')
        .update(payload)
        .eq('id', editingItem.id)

      if (updateError) {
        console.error(updateError)
        setError(`Erro ao atualizar item do cardápio: ${updateError.message}`)
        setSavingItem(false)
        return
      }
      notifySuccess('Item do cardápio atualizado!')
    } else {
      const { error: insertError } = await supabase.from('menu_items').insert(payload)

      if (insertError) {
        console.error(insertError)
        setError(`Erro ao adicionar item ao cardápio: ${insertError.message}`)
        setSavingItem(false)
        return
      }
      notifySuccess('Item adicionado ao cardápio!')
    }

    setSavingItem(false)
    setShowModal(false)
    loadAllData()
  }

  async function handleRemoveItem(item: MenuItemRow) {
    const confirmed = window.confirm(
      `Deseja remover "${item.name}" do cardápio ativo?`
    )
    if (!confirmed) return

    const { error: updateError } = await supabase
      .from('menu_items')
      .update({ active: false })
      .eq('id', item.id)

    if (updateError) {
      console.error(updateError)
      setError(`Erro ao remover item: ${updateError.message}`)
      return
    }

    notifySuccess('Item removido do cardápio.')
    loadAllData()
  }

  async function handleSyncCostsFromSource() {
    if (menuItems.length === 0) return

    setSyncingCosts(true)
    setError(null)

    try {
      for (const item of menuItems) {
        const updatedCost =
          item.type === 'produzido' && item.recipe_id
            ? Number((recipeUnitCostMap.get(item.recipe_id) ?? item.cost_price).toFixed(2))
            : item.type === 'revenda' && item.product_id
              ? Number(
                (productMap.get(item.product_id)?.average_cost ?? item.cost_price).toFixed(2)
              )
              : Number(item.cost_price || 0)

        if (Number(item.cost_price) !== updatedCost) {
          const { error: upErr } = await supabase
            .from('menu_items')
            .update({ cost_price: updatedCost })
            .eq('id', item.id)

          if (upErr) throw upErr
        }
      }

      notifySuccess('Custos do cardápio sincronizados com receitas e estoque!')
      await loadAllData()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao sincronizar custos'
      console.error(err)
      setError(`Erro ao sincronizar custos: ${msg}`)
    } finally {
      setSyncingCosts(false)
    }
  }

  const filteredItems = useMemo(() => {
    const term = search.toLowerCase().trim()
    return menuItems.filter((item) => {
      if (categoryFilter !== 'todos' && item.category !== categoryFilter) {
        return false
      }
      if (!term) return true
      const linkedName =
        item.type === 'produzido' && item.recipe_id
          ? recipeMap.get(item.recipe_id)?.name || ''
          : item.type === 'revenda' && item.product_id
            ? productMap.get(item.product_id)?.name || ''
            : ''
      return (
        item.name.toLowerCase().includes(term) ||
        linkedName.toLowerCase().includes(term)
      )
    })
  }, [menuItems, search, categoryFilter, recipeMap, productMap])

  const summary = useMemo(() => {
    const totalItems = menuItems.length
    const avgMargin =
      totalItems > 0
        ? menuItems.reduce((acc, item) => {
          const sale = Number(item.sale_price) || 0
          const cost = Number(item.cost_price) || 0
          if (sale <= 0) return acc
          return acc + ((sale - cost) / sale) * 100
        }, 0) / totalItems
        : 0

    const avgProfit =
      totalItems > 0
        ? menuItems.reduce((acc, item) => {
          const sale = Number(item.sale_price) || 0
          const cost = Number(item.cost_price) || 0
          return acc + (sale - cost)
        }, 0) / totalItems
        : 0

    return { totalItems, avgMargin, avgProfit }
  }, [menuItems])

  const previewSale = Math.max(0, parsePtNumber(salePriceInput))
  const previewProfit = previewSale - liveCostPrice
  const previewMargin = previewSale > 0 ? (previewProfit / previewSale) * 100 : 0

  return (
    <div className="cardapio-page">
      <div className="cardapio-container">

        {/* Cabeçalho */}
        <div className="cardapio-header">
          <div>
            <h1 className="cardapio-title">Cardápio & Precificação</h1>
            <p className="cardapio-subtitle">
              Vincule itens produzidos às receitas ou itens de revenda ao estoque e acompanhe custo, preço e margem.
            </p>
          </div>

          <div className="cardapio-actions">
            <button
              onClick={handleSyncCostsFromSource}
              disabled={syncingCosts || menuItems.length === 0}
              className="cp-btn cp-btn-gold"
            >
              {syncingCosts ? 'Sincronizando...' : 'Atualizar Custos'}
            </button>

            <button onClick={openNewModal} className="cp-btn cp-btn-primary">
              + Novo Item no Cardápio
            </button>
          </div>
        </div>

        {/* Alertas */}
        {error && <div className="cp-alert cp-alert--error">{error}</div>}
        {successMsg && <div className="cp-alert cp-alert--success">{successMsg}</div>}

        {/* Resumo */}
        <div className="cardapio-summary-grid">
          <div className="cp-summary-card">
            <p className="cp-summary-label">Itens Ativos no Cardápio</p>
            <p className="cp-summary-value">{summary.totalItems}</p>
            <p className="cp-summary-helper">Produzidos e revenda</p>
          </div>

          <div className="cp-summary-card cp-summary-card--gold">
            <p className="cp-summary-label">Margem Média</p>
            <p className="cp-summary-value cp-summary-value--gold">
              {formatNumber(summary.avgMargin)}%
            </p>
            <p className="cp-summary-helper">Sobre o preço de venda cadastrado</p>
          </div>

          <div className="cp-summary-card">
            <p className="cp-summary-label">Lucro Médio por Item</p>
            <p className="cp-summary-value">{formatBRL(summary.avgProfit)}</p>
            <p className="cp-summary-helper">Preço de venda menos custo</p>
          </div>
        </div>

        {/* Busca e Filtros por Categoria */}
        <div className="cardapio-toolbar">
          <input
            type="text"
            placeholder="Buscar Item no Cardápio"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="cardapio-search"
          />

          <div className="cardapio-filters">
            {(
              [
                { id: 'todos', label: 'Todos' },
                { id: 'pizza', label: 'Pizza' },
                { id: 'salgado', label: 'Salgado' },
                { id: 'bebida', label: 'Bebida' },
                { id: 'sobremesa', label: 'Sobremesa' },
                { id: 'outro', label: 'Outro' },
              ] as { id: CategoryFilter; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setCategoryFilter(tab.id)}
                className={`cp-filter-btn ${categoryFilter === tab.id ? 'cp-filter-btn--active' : ''
                  }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tabela */}
        <div className="cardapio-table-card">
          {loading ? (
            <div className="cp-empty">
              <p className="cp-empty-sub">Carregando cardápio...</p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="cp-empty">
              <p className="cp-empty-title">Nenhum item encontrado no cardápio</p>
              <p className="cp-empty-sub">
                Clique em &ldquo;+ Novo Item no Cardápio&rdquo; para vincular uma receita ou produto de revenda.
              </p>
            </div>
          ) : (
            <div className="cardapio-table-wrap">
              <table className="cardapio-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Categoria</th>
                    <th>Origem</th>
                    <th>Custo</th>
                    <th>Sugerido</th>
                    <th>Venda</th>
                    <th>Lucro / Margem</th>
                    <th className="cp-col-actions">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((item) => {
                    const cost = Number(item.cost_price) || 0
                    const sale = Number(item.sale_price) || 0
                    const suggested =
                      item.suggested_price != null ? Number(item.suggested_price) : null
                    const profit = item.profit != null ? Number(item.profit) : sale - cost
                    const margin = sale > 0 ? (profit / sale) * 100 : 0

                    const originLabel =
                      item.type === 'produzido' && item.recipe_id
                        ? `Receita: ${recipeMap.get(item.recipe_id)?.name || 'Vinculada'}`
                        : item.type === 'revenda' && item.product_id
                          ? `Estoque: ${productMap.get(item.product_id)?.name || 'Vinculado'}`
                          : 'Sem vínculo direto'

                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="cp-item-name">{item.name}</div>
                          <div className="cp-item-link">{originLabel}</div>
                        </td>

                        <td>
                          <span className="cp-badge cp-badge--category">{item.category}</span>
                        </td>

                        <td>
                          <span
                            className={`cp-badge ${item.type === 'produzido'
                              ? 'cp-badge--produzido'
                              : 'cp-badge--revenda'
                              }`}
                          >
                            {item.type === 'produzido' ? 'Produzido' : 'Revenda'}
                          </span>
                        </td>

                        <td>{formatBRL(cost)}</td>

                        <td>{suggested != null ? formatBRL(suggested) : '—'}</td>

                        <td className="cp-price-sale">{formatBRL(sale)}</td>

                        <td>
                          <div
                            className={
                              profit >= 0 ? 'cp-profit--positive' : 'cp-profit--negative'
                            }
                          >
                            {formatBRL(profit)}
                          </div>
                          <div className="cp-item-link">{formatNumber(margin)}%</div>
                        </td>

                        <td className="cp-col-actions">
                          <button
                            onClick={() => openEditModal(item)}
                            className="cp-btn cp-btn-sm-gold"
                          >
                            Editar
                          </button>
                          <button
                            onClick={() => handleRemoveItem(item)}
                            className="cp-btn cp-btn-sm-danger"
                          >
                            Remover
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

      {/* MODAL NOVO / EDITAR ITEM */}
      {showModal && (
        <div className="cp-modal-backdrop">
          <div className="cp-modal-card">
            <div className="cp-modal-header">
              <h2 className="cp-modal-title">
                {editingItem ? 'Editar Item do Cardápio' : 'Novo Item no Cardápio'}
              </h2>
              <button onClick={() => setShowModal(false)} className="cp-modal-close">
                Fechar
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="cp-modal-form">
              <div>
                <label className="cp-label">Nome no Cardápio:</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Pizza Calabresa, Bolo Vulcão, Coca-Cola Lata"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  className="cp-control"
                />
              </div>

              <div className="cp-grid-2">
                <div>
                  <label className="cp-label">Categoria:</label>
                  <select
                    value={itemCategory}
                    onChange={(e) => setItemCategory(e.target.value as MenuCategory)}
                    className="cp-control"
                  >
                    <option value="pizza">Pizza</option>
                    <option value="salgado">Salgado</option>
                    <option value="bebida">Bebida</option>
                    <option value="sobremesa">Sobremesa</option>
                    <option value="outro">Outro</option>
                  </select>
                </div>

                <div>
                  <label className="cp-label">Tipo de Item:</label>
                  <select
                    value={itemType}
                    onChange={(e) => {
                      const nextType = e.target.value as MenuItemType
                      setItemType(nextType)
                      if (nextType === 'revenda') {
                        setSelectedProductId((prev) => resaleProducts.some((p) => p.id === prev)
                          ? prev
                          : resaleProducts[0]?.id || '')
                      }
                    }}
                    className="cp-control"
                  >
                    <option value="produzido">Produção Própria</option>
                    <option value="revenda">Revenda Produtos</option>
                  </select>
                </div>
              </div>

              {itemType === 'produzido' ? (
                <div>
                  <label className="cp-label">Receita Vinculada:</label>
                  <select
                    value={selectedRecipeId}
                    onChange={(e) => setSelectedRecipeId(e.target.value)}
                    className="cp-control"
                  >
                    {recipes.length === 0 ? (
                      <option value="">Nenhuma receita ativa cadastrada</option>
                    ) : (
                      recipes.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} (Rende {r.yield_quantity} {r.yield_unit})
                        </option>
                      ))
                    )}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="cp-label">Produto do Estoque (Revenda):</label>
                  <select
                    value={selectedProductId}
                    onChange={(e) => setSelectedProductId(e.target.value)}
                    className="cp-control"
                  >
                    {resaleProducts.length === 0 ? (
                      <option value="">Nenhum produto ativo no estoque</option>
                    ) : (
                      resaleProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.unit})
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}

              <div className="cp-preview-box">
                <div>
                  • Custo unitário calculado: <strong>{formatBRL(liveCostPrice)}</strong>
                </div>
                <div>
                  • Lucro estimado com a venda atual:{' '}
                  <strong>{formatBRL(previewProfit)}</strong> ({formatNumber(previewMargin)}% de
                  margem)
                </div>
              </div>

              <div className="cp-grid-2">
                <div>
                  <label className="cp-label">Multiplicador (Markup):</label>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={markupInput}
                      onChange={(e) => setMarkupInput(e.target.value)}
                      className="cp-control"
                    />
                    <button
                      type="button"
                      onClick={handleApplyMarkup}
                      className="cp-btn cp-btn-sm-gold"
                    >
                      Calcular
                    </button>
                  </div>
                </div>

                <div>
                  <label className="cp-label">Ordem de Exibição:</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={sortOrderInput}
                    onChange={(e) => setSortOrderInput(e.target.value)}
                    className="cp-control"
                  />
                </div>
              </div>

              <div className="cp-grid-2">
                <div>
                  <label className="cp-label">Preço Sugerido (R$):
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Ex: 30,00"
                    value={suggestedPriceInput}
                    onChange={(e) => setSuggestedPriceInput(e.target.value)}
                    className="cp-control"
                  />
                </div>

                <div>
                  <label className="cp-label">Preço de Venda (R$):</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="Ex: 32,00"
                    value={salePriceInput}
                    onChange={(e) => setSalePriceInput(e.target.value)}
                    className="cp-control"
                  />
                </div>
              </div>

              <div className="cp-modal-footer">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="cp-btn cp-btn-secondary"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingItem}
                  className="cp-btn cp-btn-primary"
                >
                  {savingItem ? 'Salvando...' : 'Salvar Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}