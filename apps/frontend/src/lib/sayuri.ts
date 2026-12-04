export const MOTIVOS: Record<string, string> = {
  matricula_inexistente: 'matrícula não existe no cadastro',
  funcionario_inativo: 'funcionário inativo',
  cpf_nao_confere: 'CPF não confere',
  sem_senha_cadastrada: 'sem senha cadastrada',
  senha_incorreta: 'senha incorreta',
  bloqueado: 'bloqueado por excesso de tentativas',
  nao_registrado: 'motivo não registrado',
};

export function telefone(celular: string) {
  let d = celular.split('@')[0].replace(/\D/g, '');
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}

export type Atalho = 'hoje' | 'ontem' | '7d' | '30d' | 'livre';

const inicioDoDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const somaDias = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export function periodo(atalho: Atalho, deLivre: string, ateLivre: string): { de: Date; ate: Date } | null {
  const hoje = inicioDoDia(new Date());
  if (atalho === 'hoje') return { de: hoje, ate: somaDias(hoje, 1) };
  if (atalho === 'ontem') return { de: somaDias(hoje, -1), ate: hoje };
  if (atalho === '7d') return { de: somaDias(hoje, -6), ate: somaDias(hoje, 1) };
  if (atalho === '30d') return { de: somaDias(hoje, -29), ate: somaDias(hoje, 1) };
  if (!deLivre || !ateLivre) return null;
  const de = new Date(`${deLivre}T00:00:00`);
  const ate = somaDias(new Date(`${ateLivre}T00:00:00`), 1);
  if (Number.isNaN(de.getTime()) || Number.isNaN(ate.getTime()) || de >= ate) return null;
  if (ate.getTime() - de.getTime() > 92 * 86_400_000) return null;
  return { de, ate };
}
