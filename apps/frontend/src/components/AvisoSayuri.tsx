import { Link } from 'react-router-dom';
import { AlertOctagon, AlertTriangle } from 'lucide-react';
import clsx from 'clsx';
import { useMetaSaude } from '@/hooks/useMetaSaude';
import { avisoDaSayuri, type Aviso } from '@/lib/sayuri';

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
