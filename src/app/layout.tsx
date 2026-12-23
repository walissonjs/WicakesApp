import type { Metadata } from 'next'
import Navbar from '@/components/Navbar'
import './globals.css'
import {Footer} from '@/app/Footer'

export const metadata: Metadata = {
  title: 'Wicakes: App de Gestão Interna',
  description:
    'Sistema de gestão para controle de estoque, ficha técnica de receitas, cardápio, pedidos e financeiro.',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="pt-BR">
      <link rel="shortcut icon" href="favicon.png" type="image/x-icon" />
      <body>
        <Navbar />
        <main>{children}</main>
          <div><Footer/></div>
      </body>
    </html>
  )
}