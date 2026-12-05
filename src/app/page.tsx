import Link from 'next/link'
import Image from 'next/image'

const modules = [
  {
    href: '/estoque',
    title: 'Estoque',
    description: 'Controle de insumos, produtos de revenda e alertas de estoque crítico.',
    icon: '📦',
    ready: true,
  },
  {
    href: '/receitas',
    title: 'Receitas',
    description: 'Ficha técnica completa com cálculo automático de custo de produção.',
    icon: '📝',
    ready: true,
  },
  {
    href: '/cardapio',
    title: 'Cardápio',
    description: 'Produtos disponíveis para venda com preço, custo e margem de lucro.',
    icon: '🍕',
    ready: true,
  },
  {
    href: '/pedidos',
    title: 'Pedidos',
    description: 'Lançamento de pedidos, cálculo de entrega e controle de produção.',
    icon: '🛒',
    ready: true,
  },
]

export default function HomePage() {
  return (
    <div className="home-page">
      {/* Hero */}
      <section className="home-hero">
        <div className="home-hero-content">
          <div className="home-logo-wrap">
            <Image
              src="/Wicakes_logo.webp"
              alt="Wicakes Delícias"
              width={150}
              height={120}              
              priority
              className="home-logo"
            />
          </div>
          <h1 className="home-title">WI CAKES</h1>
          <p className="home-subtitle">Sistema de Gestão Interno</p>
          <p className="home-description">
            Controle de estoque, receitas, cardápio e pedidos em um só lugar.
          </p>
        </div>
      </section>

      {/* Modules Grid */}
      <section className="home-modules">
        <h2 className="home-section-title">Módulos do Sistema</h2>
        <div className="home-grid">
          {modules.map((mod) => (
            <Link
              key={mod.href}
              href={mod.href}
              className={`home-card ${mod.ready ? 'home-card--ready' : 'home-card--soon'}`}
            >
              <div className="home-card-icon">{mod.icon}</div>
              <h3 className="home-card-title">{mod.title}</h3>
              <p className="home-card-desc">{mod.description}</p>
              <span className="home-card-action">
                {mod.ready ? 'Acessar →' : 'Em breve'}
              </span>
            </Link>
          ))}
        </div>
      </section>

      <footer className="home-footer">
        <p>Wicakes Delícias - Aplicação para Gestão interna</p>
        <p>© WICAKES DELÍCIAS 2026 | Todos os direitos reservados.</p>

      </footer>
    </div>
  )
}