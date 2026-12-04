import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, ChevronDown, ChevronRight, FileText, KeyRound, RefreshCw, Search, XCircle } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { LinhaDoTempo } from '@/components/LinhaDoTempo';
import { MOTIVOS, ambienteDaUrl, emojiDoSetor, periodo, telefone, type Atalho } from '@/lib/sayuri';
import type { AmbienteSayuri, ItemConversa, SayuriResposta, SessaoSayuri } from '@/types/api';

const ATALHOS: { id: Atalho; rotulo: string }[] = [
  { id: 'hoje', rotulo: 'Hoje' },
  { id: 'ontem', rotulo: 'Ontem' },
  { id: '7d', rotulo: '7 dias' },
  { id: '30d', rotulo: '30 dias' },
  { id: 'livre', rotulo: 'Período' },
];

const SEM_SETOR = 'Sem identificação';
const horaCurta = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const diaCurto = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const chave = (s: SessaoSayuri) => `${s.celular}|${s.inicio}`;

function Selos({ s }: { s: SessaoSayuri }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {s.login_recusado && (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
          <KeyRound className="h-3 w-3" />
          login recusado: {MOTIVOS[s.ultimo_motivo ?? 'nao_registrado'] ?? s.ultimo_motivo}
        </span>
      )}
      {s.falha_entrega && (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-700">
          <XCircle className="h-3 w-3" />
          falha de entrega
        </span>
      )}
      {s.holerites > 0 && (
        <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-medium text-green-700">
          <FileText className="h-3 w-3" />
          {s.holerites > 1 ? `${s.holerites} holerites` : 'holerite'}
        </span>
      )}
    </span>
  );
}

export function ConversasPage() {
  const [params] = useSearchParams();
  const dataDaUrl = (nome: string) => (/^\d{4}-\d{2}-\d{2}$/.test(params.get(nome) ?? '') ? params.get(nome)! : '');
  const [ambiente, setAmbiente] = useState<AmbienteSayuri>(() => ambienteDaUrl(params));
  const [atalho, setAtalho] = useState<Atalho>(() => (dataDaUrl('de') && dataDaUrl('ate') ? 'livre' : 'hoje'));
  const [deLivre, setDeLivre] = useState(() => dataDaUrl('de'));
  const [ateLivre, setAteLivre] = useState(() => dataDaUrl('ate'));
  const [busca, setBusca] = useState('');
  const [soProblema, setSoProblema] = useState(() => params.get('problema') === '1');
  const [chaveAberta, setChaveAberta] = useState<string | null>(null);
  const [setoresAbertos, setSetoresAbertos] = useState<Set<string>>(new Set());

  const faixa = periodo(atalho, deLivre, ateLivre);
  const de = faixa?.de.toISOString();
  const ate = faixa?.ate.toISOString();
  const incluiHoje = !!faixa && faixa.ate.getTime() > Date.now();

  const conversas = useQuery({
    queryKey: ['sayuri-conversas', ambiente, de, ate],
    enabled: !!faixa,
    refetchInterval: incluiHoje ? 30_000 : false,
    queryFn: async () => (await api.get<SayuriResposta<SessaoSayuri[]>>('/sayuri/conversas', { params: { ambiente, de, ate } })).data,
  });

  const aberta = useMemo(
    () => (chaveAberta ? (conversas.data?.dados ?? []).find((s) => chave(s) === chaveAberta) ?? null : null),
    [conversas.data, chaveAberta],
  );

  const mensagens = useQuery({
    queryKey: ['sayuri-mensagens', ambiente, aberta?.celular, aberta?.inicio, aberta?.fim],
    enabled: !!aberta,
    refetchInterval: incluiHoje ? 30_000 : false,
    queryFn: async () =>
      (
        await api.get<SayuriResposta<ItemConversa[]>>('/sayuri/mensagens', {
          params: {
            ambiente,
            celular: aberta!.celular,
            de: new Date(new Date(aberta!.inicio).getTime() - 60_000).toISOString(),
            ate: new Date(new Date(aberta!.fim).getTime() + 60_000).toISOString(),
          },
        })
      ).data,
  });

  const grupos = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const digitos = termo.replace(/\D/g, '');
    const lista = (conversas.data?.dados ?? []).filter((s) => {
      if (soProblema && !s.login_recusado && !s.falha_entrega) return false;
      if (!termo) return true;
      return (
        (s.nome ?? '').toLowerCase().includes(termo) ||
        (s.matricula ?? '').includes(termo) ||
        (digitos.length >= 3 && s.celular.includes(digitos))
      );
    });
    const mapa = new Map<string, SessaoSayuri[]>();
    for (const s of lista) mapa.set(s.setor, [...(mapa.get(s.setor) ?? []), s]);
    return [...mapa.entries()].sort(([a], [b]) => (a === SEM_SETOR ? 1 : b === SEM_SETOR ? -1 : a.localeCompare(b, 'pt-BR')));
  }, [conversas.data, busca, soProblema]);

  const total = grupos.reduce((n, [, l]) => n + l.length, 0);
  const indisponivel = conversas.isError || conversas.data?.disponivel === false;
  const variosDias = atalho !== 'hoje' && atalho !== 'ontem';

  const filtrando = busca.trim() !== '' || soProblema;
  const alternarSetor = (setor: string) =>
    setSetoresAbertos((antes) => {
      const depois = new Set(antes);
      if (!depois.delete(setor)) depois.add(setor);
      return depois;
    });

  const trocar = (acao: () => void) => {
    setChaveAberta(null);
    acao();
  };

  return (
    <div>
      <PageHeader title="Conversas" description="Tudo o que os colaboradores escreveram para a Sayuri e o que ela respondeu, com login, entrega e motivo de recusa." />

      <Card className="mb-5">
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Ambiente"
            value={ambiente}
            onChange={(e) => trocar(() => setAmbiente(e.target.value as AmbienteSayuri))}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
          >
            <option value="producao">Produção</option>
            <option value="homolog">Homologação</option>
          </select>

          <div className="flex overflow-hidden rounded-lg border border-slate-200">
            {ATALHOS.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => trocar(() => setAtalho(a.id))}
                className={clsx('px-3 py-1.5 text-sm', atalho === a.id ? 'bg-brand-600 text-white' : 'bg-white text-ink hover:bg-slate-50')}
              >
                {a.rotulo}
              </button>
            ))}
          </div>

          {atalho === 'livre' && (
            <span className="flex items-center gap-2 text-sm">
              <input type="date" aria-label="De" value={deLivre} onChange={(e) => trocar(() => setDeLivre(e.target.value))} className="rounded-lg border border-slate-200 px-2 py-1" />
              a
              <input type="date" aria-label="Até" value={ateLivre} onChange={(e) => trocar(() => setAteLivre(e.target.value))} className="rounded-lg border border-slate-200 px-2 py-1" />
            </span>
          )}

          <label className="relative min-w-[14rem] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-ink-muted" />
            <input
              type="search"
              placeholder="Nome, matrícula ou celular"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="w-full rounded-lg border border-slate-200 py-1.5 pl-8 pr-3 text-sm"
            />
          </label>

          <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={soProblema} onChange={(e) => setSoProblema(e.target.checked)} className="h-4 w-4 rounded border-gray-300" />
            Só com problema
          </label>

          <button
            type="button"
            onClick={() => {
              conversas.refetch();
              if (aberta) mensagens.refetch();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-ink hover:bg-slate-50"
          >
            <RefreshCw className={clsx('h-3.5 w-3.5', conversas.isFetching && 'animate-spin')} />
            Atualizar
          </button>
        </div>
        {atalho === 'livre' && !faixa && (
          <p role="alert" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            {deLivre && ateLivre ? 'Período inválido: a data inicial precisa vir antes da final, com no máximo 366 dias entre elas.' : 'Escolha as duas datas para ver as conversas.'}
          </p>
        )}
      </Card>

      {indisponivel && (
        <div role="alert" className="mb-5 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <span>{conversas.data?.mensagem ?? 'Não foi possível consultar as conversas agora.'}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
        <div className="space-y-2 xl:col-span-2">
          {conversas.isLoading && <p className="text-sm text-ink-muted">Carregando…</p>}
          {!conversas.isLoading && !indisponivel && faixa && total === 0 && (
            <Card>
              <p className="text-sm text-ink-muted">{busca || soProblema ? 'Nenhuma conversa com esse filtro.' : 'Nenhuma conversa no período.'}</p>
            </Card>
          )}
          {grupos.map(([setor, lista]) => {
            const aberto = filtrando || setoresAbertos.has(setor) || lista.some((s) => chave(s) === chaveAberta);
            const problemas = lista.filter((s) => s.login_recusado || s.falha_entrega).length;
            return (
              <div key={setor} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                <button
                  type="button"
                  aria-expanded={aberto}
                  onClick={() => alternarSetor(setor)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-slate-50"
                >
                  <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-ink">
                    {aberto ? <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted" /> : <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" />}
                    <span aria-hidden="true">{emojiDoSetor(setor)}</span>
                    <span className="truncate">{setor}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-xs text-ink-muted">
                    {problemas > 0 && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">{problemas} com problema</span>
                    )}
                    {lista.length === 1 ? '1 conversa' : `${lista.length} conversas`}
                  </span>
                </button>
                {aberto && (
                  <ul className="divide-y divide-slate-100 border-t border-slate-100">
                    {lista.map((s) => (
                      <li key={chave(s)}>
                        <button
                          type="button"
                          onClick={() => setChaveAberta(chave(s))}
                          className={clsx('w-full px-4 py-2.5 text-left hover:bg-slate-50', chaveAberta === chave(s) && 'bg-brand-50')}
                        >
                          <span className="flex items-baseline justify-between gap-3">
                            <span className="truncate text-sm font-medium text-ink">{s.nome ?? telefone(s.celular)}</span>
                            <span className="shrink-0 text-xs text-ink-muted">
                              {variosDias ? `${diaCurto(s.inicio)} ` : ''}
                              {horaCurta(s.inicio)}–{horaCurta(s.fim)}
                            </span>
                          </span>
                          <span className="mt-0.5 block text-xs text-ink-muted">
                            {s.matricula ? `mat. ${s.matricula} · ` : ''}
                            {telefone(s.celular)} · {s.mensagens} {s.mensagens === 1 ? 'mensagem' : 'mensagens'}
                          </span>
                          <span className="mt-1.5 block">
                            <Selos s={s} />
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>

        <div className="xl:col-span-3">
          <Card className="xl:sticky xl:top-4">
            {!aberta && <p className="text-sm text-ink-muted">Escolha uma conversa para ver as mensagens.</p>}
            {aberta && (
              <>
                <div className="mb-4 border-b border-slate-100 pb-3">
                  <p className="text-sm font-semibold text-ink">{aberta.nome ?? telefone(aberta.celular)}</p>
                  <p className="text-xs text-ink-muted">
                    {aberta.matricula ? `mat. ${aberta.matricula} · ` : ''}
                    {telefone(aberta.celular)} · {aberta.setor} · {new Date(aberta.inicio).toLocaleDateString('pt-BR')}
                  </p>
                </div>
                {mensagens.isLoading && <p className="text-sm text-ink-muted">Carregando…</p>}
                {(mensagens.isError || mensagens.data?.disponivel === false) && (
                  <p role="alert" className="text-sm text-amber-800">
                    {mensagens.data?.mensagem ?? 'Não foi possível consultar as mensagens agora.'}
                  </p>
                )}
                {mensagens.data?.disponivel && <LinhaDoTempo itens={mensagens.data.dados ?? []} />}
              </>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
