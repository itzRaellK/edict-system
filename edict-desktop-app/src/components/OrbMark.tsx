/** Marca monocromática que preserva a rede nas dimensões da barra da janela. */
export function OrbMark() {
  return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="8.6" stroke="currentColor" strokeWidth="1.4" />
    <path d="m8 14 3-6 5 4-8 2Z" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" />
    <path d="M8 14h.01m2.99-6h.01m4.99 4h.01" stroke="currentColor" strokeWidth="2.9" strokeLinecap="round" />
  </svg>;
}
