import type { MetaSaude } from '@/types/api';

export interface Aviso {
  tom: 'vermelho' | 'amarelo';
  titulo: string;
  detalhe?: string | null;
}

export function avisoDaSayuri(saude: MetaSaude): Aviso | null {
  const producao = saude.ambientes.find((a) => a.ambiente === 'producao');
  if (!saude.configurado) return { tom: 'amarelo', titulo: 'Integração com a Meta não configurada' };
  if (!saude.api.respondeu) return { tom: 'vermelho', titulo: 'A Meta não respondeu', detalhe: saude.api.mensagem };
  if (producao?.podeEnviar === 'bloqueado') {
    const problema = producao.problemas[0];
    return {
      tom: 'vermelho',
      titulo: 'A Sayuri está bloqueada para envio',
      detalhe: problema ? [problema.mensagem, problema.oQueFazer].filter(Boolean).join(' ') : null,
    };
  }
  if (producao?.appInscrito === false)
    return {
      tom: 'vermelho',
      titulo: 'A Sayuri não está recebendo mensagens',
      detalhe: 'O app não está inscrito na conta de produção na Meta.',
    };
  if (saude.operacao.fluxoAtivo === false) return { tom: 'vermelho', titulo: 'O fluxo da Sayuri está desativado no n8n' };
  if (!producao || producao.podeEnviar === 'desconhecido')
    return { tom: 'amarelo', titulo: 'Não foi possível conferir a Sayuri na Meta', detalhe: producao?.erroConsulta };
  return null;
}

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

export type AtalhoRelatorio = 'mes' | 'mes_passado' | '3m' | 'ano' | 'livre';

export function periodoRelatorio(atalho: AtalhoRelatorio, deLivre: string, ateLivre: string): { de: Date; ate: Date } | null {
  const agora = new Date();
  const amanha = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1);
  if (atalho === 'mes') return { de: new Date(agora.getFullYear(), agora.getMonth(), 1), ate: amanha };
  if (atalho === 'mes_passado') return { de: new Date(agora.getFullYear(), agora.getMonth() - 1, 1), ate: new Date(agora.getFullYear(), agora.getMonth(), 1) };
  if (atalho === '3m') return { de: new Date(agora.getFullYear(), agora.getMonth() - 2, 1), ate: amanha };
  if (atalho === 'ano') return { de: new Date(agora.getFullYear(), 0, 1), ate: amanha };
  if (!deLivre || !ateLivre) return null;
  const de = new Date(`${deLivre}T00:00:00`);
  const fim = new Date(`${ateLivre}T00:00:00`);
  const ate = new Date(fim.getFullYear(), fim.getMonth(), fim.getDate() + 1);
  if (Number.isNaN(de.getTime()) || Number.isNaN(ate.getTime()) || de >= ate) return null;
  if (ate.getTime() - de.getTime() > 366 * 86_400_000) return null;
  return { de, ate };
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
  if (ate.getTime() - de.getTime() > 366 * 86_400_000) return null;
  return { de, ate };
}

export function emojiDoSetor(setor: string): string {
  const s = setor.toUpperCase().trim();

  if (s.startsWith('VEND/') || s.startsWith('VEND /') || s.startsWith('VEND.')) return '🛒';
  if (s.startsWith('V./') || s.startsWith('V/') || s.startsWith('V.DIVISAO/')) return '🛒';
  if (s.startsWith('DIR/VEND') || s.startsWith('VEND./')) return '🛒';

  const map: Record<string, string> = {
    'ADMINIST-SERVICOS': '🏢',
    'ADMINIST.SERVICOS': '🏢',
    'AMBULATORIO MÉDICO': '🩺',
    'AMBULATORIO MEDICO': '🩺',
    'CONTAS A RECEBER': '💰',
    'FINANCEIRO': '💰',
    'COM./FATURAMENTO': '💰',
    'HONORARIOS': '💰',
    'MATRIZ DIV./CAIXA': '💰',
    'RECURSOS HUMANOS': '👥',
    'SEGURANCA TRABALHO': '🦺',
    'TECNOLOGIA DA INFORMAÇÃO': '💻',
    'TECNOLOGIA DA INFORMACAO': '💻',
    'SUPORTE TECNICO': '🖥️',
    'SEM SETOR': '⚠️',
    'SEM IDENTIFICAÇÃO': '⚠️',
    'MANUTENCAO GERAL': '🔧',
    'MANUTENCAO ELETRICA': '⚡',
    'MANUTENCAO MAQUINAS': '🔧',
    'MANUT./MAQUINAS': '🔧',
    'OFICINA/MANUTENCAO': '🔧',
    'ADMINISTR. E MANUT.': '🔧',
    'MARKETING': '📢',
    'RELACOES PUBLICAS': '📣',
    'CONTABILIDADE': '📊',
    'CONTROLADORIA': '📊',
    'CPM - CONTR.PROD.MAT.': '📊',
    'MANUT./CONSTRUCOES': '🏗️',
    'MANUTENCAO CONSTRUC.': '🏗️',
    'CAM.LAGES/CONSTRUCAO': '🏗️',
    'PROJETOS': '🏗️',
    'PROJETOS ESPECIAIS': '🏗️',
    'ADMINISTRAÇÃO LOGISTICA': '🚚',
    'ADMINISTRACAO LOGISTICA': '🚚',
    'DIVISAO TRANSPORTES': '🚚',
    'DIVISAO/TRANSPORTE': '🚚',
    'V.DIVISAO/TRANSPORTE': '🚚',
    'CONTROLE LOGISTICO DE PEDIDOS': '🚚',
    'CONTROLE LOGIST PEDIDOS': '🚚',
    'CENTRO DE DISTRIB.40': '🚚',
    'CONSELHO DE ADMINIST': '👔',
    'DIRETORIA COMERCIAL': '👔',
    'DIRETORIA': '👔',
    'GERENTES/COORDENAD.': '👔',
    'TAFFMAN E': '👔',
    'TAFFMAN-E': '👔',
    'ADM.GERAL/STA ISABEL': '🏢',
    'ADMINISTRACAO GERAL': '🏢',
    'ADMINISTRAÇÃO GERAL': '🏢',
    'ADMINISTRACAO': '🏢',
    'ADMINISTRAÇÃO CA': '🏢',
    'ADMINISTRAÇÃO AG/COM': '🏢',
    'CENT/INS/ESCRITORIO': '🏢',
    'ESCRIT.ADM.ORIENTAL': '🏢',
    'ADMINIST./FRUTICASA': '🏢',
    'ADM.GERAL/FRUTICASA': '🏢',
    'ADM.GERAL-FABRICA': '🏢',
    'ADM.GERAL - LORENA': '🏢',
    'C.I.A.': '🏢',
    'CENTRO GERAL-LAGOINHA': '🏢',
    'REFEITORIO': '🍽️',
    'REFEITORIO/FRUTICASA': '🍽️',
    'AGROPECUARIA': '🌱',
    'ADM.GERAL FAZENDA': '🌱',
    'AGROPEC.FUNRURAL': '🌱',
    'MANUT.REFRIGERACAO': '❄️',
    'CAMARA-LAGES': '❄️',
    'LABORATORIO ANALISE': '🧪',
    'LABORAT./FRUTICASA': '🧪',
    'LAB.PESQ/DESENVOLV.': '🧪',
    'LAB.INS.ART.FUNRURAL': '🧪',
    'GARANTIA DE QUALIDADE': '🧪',
    'CONTROLE QUALIDADE': '🧪',
    'CIENCIAS E PESQUISA': '🧪',
    'CIDV/MICRO': '🔬',
    'INJETORA': '🏭',
    'PRODUCAO/ESSENCIAS': '🏭',
    'PRODUCAO-SUCOS': '🏭',
    'PRODUCAO/SUCOS': '🏭',
    'PRODUCAO DE SUCO': '🏭',
    'FABRICA/LORENA': '🏭',
    'ENVASE-SOFYL': '🏭',
    'ENVASE SOFYL': '🏭',
    'ADIDOS FABRICA': '🏭',
    'ADIDOS/LORENA': '🏭',
    'PRODUCAO FABR 3': '🏭',
    'ANDES DO SUL': '🌎',
    'IMPORT./EXPORTACAO': '🌎',
    'DIVISAO/FARMACEUTICA': '💊',
    'DIVISÃO FARMACEUTICA': '💊',
    'SUPLEMENTO': '💊',
    'CADASTRO ASSIST.R.A.': '📋',
    'LYNX': '💻',
    'SIST. GESTÃO INTEGRADA': '💻',
    'SIST.GESTÃO INTEGRADA': '💻',
    'SIST. GESTAO INTEGRADA': '💻',
    'SIST.GESTAO INTEGRADA': '💻',
    'JABOTICABAL': '📍',
    'CACY': '📍',
    'ARARAQUARA': '📍',
    'SAO CARLOS-C.A': '📍',
    'CEARA-CA': '📍',
    'AUTÔNOMOS': '👷',
    'AUTONOMOS': '👷',
    'ULTRA SONOGRAFIA': '🩺',
    'TREINAMENTO E DIVULGAÇÃO': '🎓',
    'TREINAMENTO E DIVULGACAO': '🎓',
    'FERMENTACAO': '🧫',
    'PRODUCAO VAPOR': '♨️',
    'SEDE-COLONIA DE FERIAS': '🏖️',
    'PROCESSO-SOFYL': '⚙️',
    'PROCESSO SOFYL': '⚙️',
    'ADM.VEICULOS': '🚗',
    'LEGALIZACAO/VEICULOS': '🚗',
    'PRESIDENCIA': '👑',
    'PRESIDENCIA DE HONRA': '👑',
    'AUDITORIA': '🔎',
    'EVERESTE': '🏔️',
    'PLAN.PESQ.ESPECIAIS': '📈',
    'PLANEJAMENTO': '📈',
    'DIVISAO/COSMETICOS': '💄',
    'COSMETICOS-TECNICO': '💄',
    'DEPTO JURIDICO': '⚖️',
    'DEPTO FISCAL': '⚖️',
    'SEMEN PARANA': '🐄',
    'SEMEN B.H.': '🐄',
    'WAGYU': '🐂',
    'VILA MARIANA/ESTOQUE': '📦',
    'ARMAZENAG./FRUTICASA': '📦',
    'SUPRIMENTOS': '📦',
    'ADM/COMPRAS/ALMOXARIFADO': '📦',
    'ENGARRAFAMENTO I': '🍾',
    'ENGARRAFAMENTO II': '🍾',
    'ENGARRAFAMENTO': '🍾',
    'SISTEMA TRATAM.AGUA': '💧',
    'LATICINIOS': '🥛',
    'ADIDOS': '🤝',
    'ASSIST ADMINIST CREDITO': '💳',
    'COMPRAS': '🛒',
    'CAMARA/COMPRAS': '🛒',
  };

  if (map[s]) return map[s];

  if (s.includes('MANUTENCAO') || s.includes('MANUT.') || s.includes('OFICINA')) return '🔧';
  if (s.includes('PRODUCAO') || s.includes('FABRICA') || s.includes('ENVASE') || s.includes('ADIDOS')) return '🏭';
  if (s.includes('REFEITORIO')) return '🍽️';
  if (s.includes('LABORAT') || s.includes('LAB.') || s.includes('QUALIDADE') || s.includes('PESQUISA')) return '🧪';
  if (s.includes('TRANSPORT') || s.includes('LOGIST') || s.includes('DISTRIB')) return '🚚';
  if (s.includes('FINANC') || s.includes('FATURAMENTO') || s.includes('CAIXA')) return '💰';
  if (s.includes('CONTAB') || s.includes('CONTROLA') || s.includes('CPM')) return '📊';
  if (s.includes('INFORM') || s.includes('SIST.') || s.includes('SISTEMA') || s.includes('TECNOL')) return '💻';
  if (s.includes('DIRETORIA') || s.includes('GERENTE') || s.includes('COORDENAD')) return '👔';
  if (s.includes('AGROPEC') || s.includes('FAZENDA') || s.includes('FUNRURAL')) return '🌱';
  if (s.includes('ADM') || s.includes('ADMINIST')) return '🏢';

  return '📍';
}

export function ambienteDaUrl(params: URLSearchParams): 'producao' | 'homolog' {
  return params.get('ambiente') === 'homolog' ? 'homolog' : 'producao';
}
