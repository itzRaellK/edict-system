/** Marca monocromática: um "<" dentro do círculo, com um ponto no centro que completa a leitura de um E. */
export function OrbMark() {
  return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="8.6" stroke="currentColor" strokeWidth="1.4" />
    <path d="M15 7.8 9 12l6 4.2" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" />
    <path d="M13 12h.01" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
  </svg>;
}
