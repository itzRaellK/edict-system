export function normalizeCpf(value: string): string | null {
  const digits = value.trim().replace(/[.-]/g, '');
  return /^\d{11}$/.test(digits) ? digits : null;
}

export function formatCpf(value: string): string | null {
  const digits = normalizeCpf(value);
  if (!digits) return null;
  return digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
}

export function findCpfs(messages:readonly string[]){
  const cpfs=new Set<string>();
  for(const message of messages){
    for(const match of message.matchAll(/(?<!\d)\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?!\d)/g)){
      const cpf=normalizeCpf(match[0]);
      if(cpf)cpfs.add(cpf);
    }
  }
  return [...cpfs];
}
