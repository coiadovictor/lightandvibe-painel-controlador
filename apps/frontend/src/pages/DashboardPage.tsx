import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  FileText,
  HeartPulse,
  KeyRound,
  MessagesSquare,
  PhoneForwarded,
  Send,
  TriangleAlert,
  UserPlus,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import clsx from 'clsx';
import { useState } from 'react';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui/PageHeader';
import { TrocasNumeroCard } from '@/components/TrocasNumeroCard';
import { AvisoSayuri } from '@/components/AvisoSayuri';
import { useMetaSaude } from '@/hooks/useMetaSaude';
import { MOTIVOS, avisoDaSayuri, emojiDoSetor, telefone } from '@/lib/sayuri';
import type { AcessoSayuri, AmbienteSayuri, RelatorioSayuri, SayuriResposta, SessaoSayuri, TrocaNumero } from '@/types/api';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

type Tom = 'brand' | 'verde' | 'azul' | 'ambar' | 'vermelho' | 'neutro';
const TONS: Record<Tom, string> = {
  brand: 'bg-brand-50 text-brand-600',
  verde: 'bg-emerald-50 text-emerald-600',
  azul: 'bg-sky-50 text-sky-600',
  ambar: 'bg-amber-50 text-amber-600',
  vermelho: 'bg-rose-50 text-rose-600',
  neutro: 'bg-slate-100 text-slate-500',
};

const n = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString('pt-BR'));
const pct = (parte: number, todo: number) => (todo > 0 ? `${((parte / todo) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : '—');
const hora = (v: string) => new Date(v).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const diaHora = (v?: string | null) => (v ? new Date(v).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const chaveMes = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

function Indicador({ para, rotulo, valor, detalhe, icone: Icone, tom = 'brand', destino }: { para: string; rotulo: string; valor: string; detalhe?: string; icone: LucideIcon; tom?: Tom; destino: string }) {
  return (
    <Link
      to={para}
      className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-ink-muted">{rotulo}</span>
        <span className={clsx('flex h-9 w-9 items-center justify-center rounded-xl', TONS[tom])}>
          <Icone className="h-5 w-5" />
        </span>
      </div>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-ink">{valor}</p>
      <p className="mt-1 min-h-[1rem] text-xs text-ink-muted">{detalhe}</p>
      <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-brand-700">
        {destino}
        <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}

function Painel({ titulo, para, destino, children }: { titulo: string; para: string; destino: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
        <h2 className="text-sm font-semibold text-ink">{titulo}</h2>
        <Link to={para} className="inline-flex items-center gap-1 rounded text-xs font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
          {destino}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <div className="flex-1 p-5">{children}</div>
    </section>
  );
}

const Vazio = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-ink-muted">{children}</p>;

export function DashboardPage() {
  const [ambiente, setAmbiente] = useState<AmbienteSayuri>('producao');
  const agora = new Date();
  const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);
  const inicioAnterior = new Date(agora.getFullYear(), agora.getMonth() - 1, 1);
  const inicioSeis = new Date(agora.getFullYear(), agora.getMonth() - 5, 1);
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const amanha = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1);
  const mesAnterior = CURTOS[inicioAnterior.getMonth()];

  const relatorio = (chave: string, de: Date, ate: Date) => ({
    queryKey: ['visao-geral', chave, ambiente, de.toISOString(), ate.toISOString()],
    staleTime: 60_000,
    queryFn: async () => (await api.get<SayuriResposta<RelatorioSayuri>>('/sayuri/relatorio', { params: { ambiente, de: de.toISOString(), ate: ate.toISOString() } })).data,
  });
  const qMes = useQuery(relatorio('mes', inicioMes, amanha));
  const qAnterior = useQuery(relatorio('anterior', inicioAnterior, inicioMes));
  const qSeis = useQuery(relatorio('seis', inicioSeis, amanha));
  const qHoje = useQuery({
    queryKey: ['visao-geral', 'hoje', ambiente, hoje.toISOString()],
    refetchInterval: 60_000,
    queryFn: async () => (await api.get<SayuriResposta<SessaoSayuri[]>>('/sayuri/conversas', { params: { ambiente, de: hoje.toISOString(), ate: amanha.toISOString() } })).data,
  });
  const qAcessos = useQuery({
    queryKey: ['sayuri-acessos', ambiente],
    staleTime: 60_000,
    queryFn: async () => (await api.get<SayuriResposta<AcessoSayuri[]>>('/sayuri/acessos', { params: { ambiente } })).data,
  });
  const qTrocas = useQuery({
    queryKey: ['trocas-numero'],
    queryFn: () => api.get<TrocaNumero[]>('/trocas-numero').then((r) => r.data),
    refetchInterval: 60_000,
  });
  const saude = useMetaSaude();

  const dados = <T,>(q: { data?: SayuriResposta<T> }) => (q.data?.disponivel ? q.data.dados ?? null : null);
  const mes = dados(qMes);
  const anterior = dados(qAnterior);
  const seis = dados(qSeis);
  const conversasHoje = dados(qHoje);
  const acessos = dados(qAcessos);

  const aviso = saude.data ? avisoDaSayuri(saude.data) : null;
  const situacao = saude.isError
    ? { valor: 'Sem resposta', detalhe: 'o painel não conseguiu conferir', tom: 'ambar' as Tom, icone: TriangleAlert }
    : !saude.data
      ? { valor: '—', detalhe: 'conferindo…', tom: 'neutro' as Tom, icone: HeartPulse }
      : aviso
        ? { valor: aviso.tom === 'vermelho' ? 'Com problema' : 'Atenção', detalhe: aviso.titulo, tom: (aviso.tom === 'vermelho' ? 'vermelho' : 'ambar') as Tom, icone: TriangleAlert }
        : { valor: 'Operando', detalhe: 'Meta e fluxo respondendo', tom: 'verde' as Tom, icone: CheckCircle2 };

  const doMesAnterior = (campo: 'atendidos' | 'holerites') => seis?.mensal.find((m) => m.mes === chaveMes(inicioAnterior))?.[campo];
  const comparado = (v: number | null | undefined) => (v == null ? undefined : `em ${mesAnterior}: ${n(v)}`);

  const meses = Array.from({ length: 6 }, (_, i) => new Date(agora.getFullYear(), agora.getMonth() - 5 + i, 1)).map((d) => ({
    rotulo: `${CURTOS[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`,
    atendidos: seis?.mensal.find((m) => m.mes === chaveMes(d))?.atendidos ?? 0,
  }));
  const maximo = Math.max(1, ...meses.map((m) => m.atendidos));

  const setores = [...(mes?.por_setor ?? [])].filter((s) => s.atendidos > 0).sort((a, b) => b.atendidos - a.atendidos || a.setor.localeCompare(b.setor, 'pt-BR')).slice(0, 5);
  const maiorSetor = Math.max(1, ...setores.map((s) => s.atendidos));
  const problemas = (conversasHoje ?? []).filter((s) => s.login_recusado || s.falha_entrega);
  const recentes = (acessos ?? []).slice(0, 5);
  const trocas = qTrocas.data?.length;
  const dia = (d: Date) => d.toLocaleDateString('sv-SE');
  const sufixo = ambiente === 'homolog' ? '?ambiente=homolog' : '';
  const conversasDoMes = (problema: boolean) => `/logs?de=${dia(inicioMes)}&ate=${dia(hoje)}${problema ? '&problema=1' : ''}${ambiente === 'homolog' ? '&ambiente=homolog' : ''}`;
  const conversasDeHoje = `/logs?problema=1${ambiente === 'homolog' ? '&ambiente=homolog' : ''}`;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="Visão geral" description={`A Sayuri em ${MESES[agora.getMonth()]} de ${agora.getFullYear()}. Clique em um indicador para ver o detalhe.`} />
        <select aria-label="Ambiente" value={ambiente} onChange={(e) => setAmbiente(e.target.value as AmbienteSayuri)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm">
          <option value="producao">Produção</option>
          <option value="homolog">Homologação</option>
        </select>
      </div>

      <AvisoSayuri />

      {!mes && !qMes.isLoading && (
        <div role="alert" className="mb-5 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800">
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <span>Não foi possível carregar os indicadores agora. Os cartões mostram "—" até a consulta voltar.</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Indicador para="/meta" rotulo="Sayuri" valor={situacao.valor} detalhe={situacao.detalhe} icone={situacao.icone} tom={situacao.tom} destino="Saúde da Meta" />
        <Indicador
          para={`/relatorio${sufixo}`}
          rotulo="Colaboradores atendidos"
          valor={n(mes?.adocao.atendidos)}
          detalhe={mes ? [`${pct(mes.adocao.atendidos, mes.adocao.ativos_folha)} do quadro`, comparado(doMesAnterior('atendidos'))].filter(Boolean).join(' · ') : undefined}
          icone={Users}
          destino="Relatório"
        />
        <Indicador para={conversasDoMes(false)} rotulo="Conversas" valor={n(mes?.uso.sessoes)} detalhe={mes ? [`${n(mes.uso.mensagens)} mensagens`, comparado(anterior?.uso.sessoes)].filter(Boolean).join(' · ') : undefined} icone={MessagesSquare} tom="azul" destino="Conversas" />
        <Indicador para={`/relatorio${sufixo}`} rotulo="Holerites entregues" valor={n(mes?.uso.holerites)} detalhe={mes ? (doMesAnterior('holerites') ? comparado(doMesAnterior('holerites')) : 'em PDF, pelo WhatsApp') : undefined} icone={FileText} tom="verde" destino="Relatório" />
        <Indicador para={`/employees${sufixo}`} rotulo="Novos no mês" valor={n(mes?.adocao.novos)} detalhe={mes ? `${n(mes.adocao.acumulado)} já usaram desde o início` : undefined} icone={UserPlus} tom="verde" destino="Funcionários" />
        <Indicador
          para={conversasDoMes(true)}
          rotulo="Login com sucesso"
          valor={mes ? pct(mes.login.sucesso, mes.login.tentativas) : '—'}
          detalhe={mes ? `${n(mes.login.tentativas)} tentativas · ${n(mes.login.nao_conseguiram)} ${mes.login.nao_conseguiram === 1 ? 'pessoa não entrou' : 'pessoas não entraram'}` : undefined}
          icone={KeyRound}
          tom={mes && mes.login.nao_conseguiram > 0 ? 'ambar' : 'brand'}
          destino="Conversas"
        />
        <Indicador
          para={conversasDoMes(true)}
          rotulo="Falhas de entrega"
          valor={n(mes?.entrega.falhas)}
          detalhe={mes ? `de ${n(mes.entrega.enviadas)} mensagens enviadas` : undefined}
          icone={Send}
          tom={!mes ? 'neutro' : mes.entrega.falhas > 0 ? 'vermelho' : 'verde'}
          destino="Conversas"
        />
        <a
          href="#trocas"
          className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-ink-muted">Trocas de celular</span>
            <span className={clsx('flex h-9 w-9 items-center justify-center rounded-xl', TONS[trocas ? 'ambar' : 'neutro'])}>
              <PhoneForwarded className="h-5 w-5" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-ink">{qTrocas.isError ? '—' : n(trocas)}</p>
          <p className="mt-1 min-h-[1rem] text-xs text-ink-muted">{trocas == null ? '' : trocas === 1 ? 'pedido aguardando decisão' : 'pedidos aguardando decisão'}</p>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-brand-700">
            Ver pedidos
            <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
          </span>
        </a>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Painel titulo="Colaboradores atendidos por mês" para={`/relatorio${sufixo}`} destino="Relatório">
          {!seis ? (
            <Vazio>{qSeis.isLoading ? 'Carregando…' : 'Sem dados agora.'}</Vazio>
          ) : (
            <div className="flex h-44 items-end gap-3" role="img" aria-label={`Atendidos por mês: ${meses.map((m) => `${m.rotulo} ${m.atendidos}`).join(', ')}`}>
              {meses.map((m, i) => (
                <div key={m.rotulo} className="flex flex-1 flex-col items-center gap-1.5">
                  <span className="text-xs font-medium text-ink">{n(m.atendidos)}</span>
                  <div className={clsx('w-full rounded-t-lg', i === meses.length - 1 ? 'bg-brand-600' : 'bg-brand-200')} style={{ height: `${Math.max(3, (m.atendidos / maximo) * 120)}px` }} />
                  <span className="text-[11px] text-ink-muted">{m.rotulo}</span>
                </div>
              ))}
            </div>
          )}
        </Painel>

        <Painel titulo="Precisa de atenção hoje" para={conversasDeHoje} destino="Conversas">
          {!conversasHoje ? (
            <Vazio>{qHoje.isLoading ? 'Carregando…' : 'Sem dados agora.'}</Vazio>
          ) : problemas.length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-emerald-700">
              <CheckCircle2 className="h-5 w-5" />
              {conversasHoje.length === 0 ? 'Nenhuma conversa hoje ainda.' : `${n(conversasHoje.length)} ${conversasHoje.length === 1 ? 'conversa' : 'conversas'} hoje, nenhuma com problema.`}
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {problemas.slice(0, 5).map((s) => (
                <li key={`${s.celular}-${s.inicio}`}>
                  <Link to={conversasDeHoje} className="flex items-center justify-between gap-3 rounded py-2.5 text-sm hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-ink">{s.nome ?? telefone(s.celular)}</span>
                      <span className="block truncate text-xs text-rose-700">
                        {[s.login_recusado ? `login recusado: ${MOTIVOS[s.ultimo_motivo ?? 'nao_registrado'] ?? 'motivo não registrado'}` : null, s.falha_entrega ? 'falha na entrega' : null].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-ink-muted">{hora(s.fim)}</span>
                  </Link>
                </li>
              ))}
              {problemas.length > 5 && <li className="pt-2 text-xs text-ink-muted">e mais {n(problemas.length - 5)} na tela de Conversas</li>}
            </ul>
          )}
        </Painel>

        <Painel titulo="Setores que mais usam no mês" para={`/relatorio${sufixo}`} destino="Relatório">
          {!mes ? (
            <Vazio>{qMes.isLoading ? 'Carregando…' : 'Sem dados agora.'}</Vazio>
          ) : setores.length === 0 ? (
            <Vazio>Nenhum atendimento no mês ainda.</Vazio>
          ) : (
            <ul className="space-y-3">
              {setores.map((s) => (
                <li key={s.setor}>
                  <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                    <span className="truncate text-ink">
                      {emojiDoSetor(s.setor)} {s.setor}
                    </span>
                    <span className="shrink-0 font-medium text-ink">{n(s.atendidos)}</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100">
                    <div className="h-2 rounded-full bg-brand-500" style={{ width: `${(s.atendidos / maiorSetor) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Painel>

        <Painel titulo="Últimos acessos" para={`/employees${sufixo}`} destino="Funcionários">
          {!acessos ? (
            <Vazio>{qAcessos.isLoading ? 'Carregando…' : 'Sem dados agora.'}</Vazio>
          ) : recentes.length === 0 ? (
            <Vazio>Nenhum acesso registrado ainda.</Vazio>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentes.map((a) => (
                <li key={a.matricula} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-ink">{a.nome ?? `Matrícula ${a.matricula}`}</span>
                    <span className="block truncate text-xs text-ink-muted">
                      {emojiDoSetor(a.setor)} {a.setor}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-ink-muted">{diaHora(a.ultimo_acesso)}</span>
                </li>
              ))}
            </ul>
          )}
        </Painel>
      </div>

      <div id="trocas" className="mt-6 scroll-mt-6">
        <TrocasNumeroCard />
      </div>

      <p className="mt-4 flex items-center gap-1.5 text-xs text-ink-muted">
        <BarChart3 className="h-3.5 w-3.5" />
        Os números do mês vão até agora; a comparação mostra o mês anterior inteiro.
      </p>
    </div>
  );
}
