// src/componentes/Footer.tsx
import './Footer.css'

export function Footer() {
    return (
        <footer className="wicakes-footer">
            <div className="footer-shell">
                <p>Aplicação desenvolvida para Gestão interna de Lanchonetes e Delivery</p>
                <p>© {new Date().getFullYear()} WICAKES DELÍCIAS — Todos os direitos reservados.</p>
            </div>
        </footer>
    )
}