import { RefreshCw, CheckCircle2, XCircle, AlertTriangle, HelpCircle } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import clsx from 'clsx';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { useMetaSaude } from '@/hooks/useMetaSaude';
import type { MetaAmbiente, PodeEnviar } from '@/types/api';

type Tom = 'verde' | 'ambar' | 'vermelho' | 'cinza';

const TONS: Record<Tom, { texto: string; ponto: string; borda: string }> = {
  verde: { texto: 'text-green-700', ponto: 'bg-green-500', borda: 'border-slate-200' },
  ambar: { texto: 'text-amber-700', ponto: 'bg-amber-500', borda: 'border-amber-300' },
  vermelho: { texto: 'text-rose-700', ponto: 'bg-rose-500', borda: 'border-rose-300' },
  cinza: { texto: 'text-slate-500', ponto: 'bg-slate-400', borda: 'border-slate-200' },
};

const ENVIO: Record<PodeEnviar, { tom: Tom; rotulo: string; Icone: LucideIcon }> = {
  sim: { tom: 'verde', rotulo: 'Pode enviar', Icone: CheckCircle2 },
  limitado: { tom: 'ambar', rotulo: 'Envio limitado', Icone: AlertTriangle },
  bloqueado: { tom: 'vermelho', rotulo: 'BLOQUEADO para envio', Icone: XCircle },
  desconhecido: { tom: 'cinza', rotulo: 'Não foi possível conferir', Icone: HelpCircle },
};

const NOMES: Record<string, string> = { producao: 'Produção', homolog: 'Homologação' };
const CONEXAO: Record<string, string> = { CONNECTED: 'conectado', DISCONNECTED: 'desconectado', PENDING: 'pendente' };
const QUALIDADE: Record<string, string> = { GREEN: 'alta', YELLOW: 'média', RED: 'baixa' };
const NOME: Record<string, string> = { APPROVED: 'aprovado', PENDING_REVIEW: 'em análise', DECLINED: 'recusado' };

const rotulo = (mapa: Record<string, string>, valor?: string | null) => (valor ? mapa[valor] ?? valor.toLowerCase() : '—');
const hora = (ms: number) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dataHora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function Linha({ titulo, tom, children }: { titulo: string; tom: Tom; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="w-36 shrink-0 font-medium text-ink">{titulo}</span>
      <span className={clsx('h-2.5 w-2.5 shrink-0 rounded-full', TONS[tom].ponto)} />
      <span className={TONS[tom].texto}>{children}</span>
    </div>
  );
}

function Campo({ nome, children }: { nome: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2 text-sm">
      <dt className="w-24 shrink-0 text-ink-muted">{nome}</dt>
      <dd className="min-w-0 break-words text-ink">{children}</dd>
    </div>
  );
}

function CartaoAmbiente({ a, desatualizado }: { a: MetaAmbiente; desatualizado: boolean }) {
  const envio = ENVIO[desatualizado ? 'desconhecido' : a.podeEnviar] ?? ENVIO.desconhecido;
  const tom = TONS[envio.tom];
  return (
    <Card className={tom.borda}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-muted">{NOMES[a.ambiente] ?? a.ambiente}</h2>
        <span className={clsx('inline-flex items-center gap-1.5 text-sm font-semibold', tom.texto)}>
          <envio.Icone className="h-4 w-4" />
          {envio.rotulo}
        </span>
      </div>

      {a.erroConsulta && (
        <p className="mt-3 rounded-md bg-slate-100 px-3 py-2 text-sm text-slate-700">{a.erroConsulta}</p>
      )}

      {a.problemas.map((p) => (
        <div key={`${p.entidade}-${p.codigo}`} className="mt-3 rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-800">
          <p className="font-medium">
            {p.entidade}: {p.mensagem}
          </p>
          {p.oQueFazer && <p className="mt-0.5">O que fazer: {p.oQueFazer}</p>}
        </div>
      ))}

      {(a.numero || a.conta || a.appInscrito != null) && (
        <dl className="mt-4 space-y-1.5">
          {a.numero && (
            <>
              <Campo nome="Número">{a.numero.telefone ?? '—'}</Campo>
              <Campo nome="Nome">
                {a.numero.nomeExibicao ?? '—'} ({rotulo(NOME, a.numero.situacaoNome)})
              </Campo>
              <Campo nome="Conexão">{rotulo(CONEXAO, a.numero.conexao)}</Campo>
              <Campo nome="Qualidade">{rotulo(QUALIDADE, a.numero.qualidade)}</Campo>
              {a.numero.limite && <Campo nome="Limite">{a.numero.limite}</Campo>}
            </>
          )}
          {a.conta && (
            <>
              <Campo nome="Conta">{a.conta.nome ?? '—'}</Campo>
              <Campo nome="Empresa">
                {a.conta.verificacaoEmpresa === 'verified' ? 'verificada' : rotulo({}, a.conta.verificacaoEmpresa)}
              </Campo>
              <Campo nome="Revisão">
                {a.conta.revisaoConta === 'APPROVED' ? 'conta aprovada' : rotulo({}, a.conta.revisaoConta)}
              </Campo>
            </>
          )}
          <Campo nome="App inscrito">{a.appInscrito == null ? '—' : a.appInscrito ? 'sim' : 'NÃO: a Meta não chama o webhook'}</Campo>
          {a.webhook && <Campo nome="Webhook">{a.webhook.numero ?? a.webhook.app ?? '—'}</Campo>}
        </dl>
      )}
    </Card>
  );
}

export function MetaSaudePage() {
  const { data, isError, isFetching, refetch, dataUpdatedAt } = useMetaSaude();
  const op = data?.operacao;

  return (
    <div>
      <PageHeader
        title="Saúde da Meta"
        description="Se a Sayuri consegue receber e responder agora, em produção e em homologação, e o que fazer quando não consegue."
      />

      <div className="mb-5 flex flex-wrap items-center justify-end gap-3 text-xs text-ink-muted">
        {dataUpdatedAt > 0 && <span>Atualizado às {hora(dataUpdatedAt)}</span>}
        <button
          type="button"
          onClick={() => refetch()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-ink hover:bg-slate-50"
        >
          <RefreshCw className={clsx('h-3.5 w-3.5', isFetching && 'animate-spin')} />
          Atualizar
        </button>
      </div>

      {isError && (
        <div role="alert" className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800">
          Não foi possível atualizar agora.
          {dataUpdatedAt > 0 ? ` Os dados abaixo são das ${hora(dataUpdatedAt)}.` : ' Confira se o painel está no ar.'}
        </div>
      )}

      {data && (
        <>
          <Card className="mb-5 space-y-2">
            {!data.configurado ? (
              <Linha titulo="API da Meta" tom="cinza">
                Integração com a Meta não configurada no painel.
              </Linha>
            ) : isError ? (
              <Linha titulo="API da Meta" tom="cinza">
                sem conferência recente
              </Linha>
            ) : data.api.respondeu ? (
              <Linha titulo="API da Meta" tom="verde">
                respondendo ({data.api.duracaoMs} ms)
              </Linha>
            ) : (
              <Linha titulo="API da Meta" tom="vermelho">
                {data.api.mensagem ?? 'sem resposta'}
              </Linha>
            )}

            {!op || op.erroConsulta || isError ? (
              <Linha titulo="Operação no n8n" tom="cinza">
                {op?.erroConsulta ?? 'sem conferência recente'}
              </Linha>
            ) : (
              <Linha titulo="Operação no n8n" tom={op.fluxoAtivo ? 'verde' : 'vermelho'}>
                {op.fluxoAtivo ? 'fluxo ativo' : 'FLUXO DESATIVADO'}
                {op.ultimaExecucao ? ` · última execução ${dataHora(op.ultimaExecucao)}` : ' · sem execuções'}
                {` · ${op.errosUltimas24h ?? 0} erro(s) em 24 h`}
              </Linha>
            )}
          </Card>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {data.ambientes.map((a) => (
              <CartaoAmbiente key={a.ambiente} a={a} desatualizado={isError} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
