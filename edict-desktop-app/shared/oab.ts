/** OAB registration: state and number, kept as MG221911. Accepts what people type, such as "OAB/MG 221.911". */
export function oabValue(text: string): string | null {
  const value = text.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^OAB/, '');
  return /^[A-Z]{2}[0-9]{1,6}[A-Z]?$/.test(value) ? value : null;
}

export function formatOab(value: string | null): string {
  if (!value) return '';
  return `${value.slice(0, 2)} ${value.slice(2).replace(/^\d+/, digits => digits.replace(/\B(?=(\d{3})+$)/g, '.'))}`;
}
