import { Link } from 'react-router-dom';
import { AlertOctagon, AlertTriangle } from 'lucide-react';
import clsx from 'clsx';
import { useMetaSaude } from '@/hooks/useMetaSaude';
import type { MetaSaude } from '@/types/api';

interface Aviso {
  tom: 'vermelho' | 'amarelo';
  titulo: string;
  detalhe?: string | null;
}

function avisoDaSayuri(saude: MetaSaude): Aviso | null {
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

export function AvisoSayuri() {
  const { data, isError } = useMetaSaude();
  const aviso: Aviso | null = isError
    ? {
        tom: 'amarelo',
        titulo: 'Não foi possível conferir a Sayuri na Meta',
        detalhe: 'O painel não conseguiu consultar a saúde agora.',
      }
    : data
      ? avisoDaSayuri(data)
      : null;
  if (!aviso) return null;
  const vermelho = aviso.tom === 'vermelho';
  const Icone = vermelho ? AlertOctagon : AlertTriangle;
  return (
    <div
      role="alert"
      className={clsx(
        'mb-5 flex items-start gap-3 rounded-xl border-2 p-4 shadow-sm',
        vermelho ? 'border-rose-400 bg-rose-50 text-rose-800' : 'border-amber-300 bg-amber-50 text-amber-800',
      )}
    >
      <Icone className="mt-0.5 h-6 w-6 shrink-0" />
      <div className="min-w-0">
        <p className="text-sm font-bold">{aviso.titulo}</p>
        {aviso.detalhe && <p className="mt-1 text-sm">{aviso.detalhe}</p>}
        <Link to="/meta" className="mt-1 inline-block text-sm font-medium underline">
          Ver detalhes
        </Link>
      </div>
    </div>
  );
}
