import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Download, FileText, UserCheck, UserPlus, Users } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { StatCard } from '@/components/ui/StatCard';
import { DataTable } from '@/components/ui/DataTable';
import { FichaModal } from '@/components/FichaModal';
import { ambienteDaUrl, emojiDoSetor, periodoRelatorio, telefone, type AtalhoRelatorio } from '@/lib/sayuri';
import type { AcessoSayuri, AmbienteSayuri, FichaRegistro, SayuriResposta } from '@/types/api';

type Atalho = AtalhoRelatorio | 'tudo';
type Ordem = 'ultimo' | 'primeiro' | 'nome' | 'conversas';

const ATALHOS: { id: Atalho; rotulo: string }[] = [
  { id: 'tudo', rotulo: 'Tudo' },
  { id: 'mes', rotulo: 'Mês atual' },
  { id: 'mes_passado', rotulo: 'Mês passado' },
  { id: '3m', rotulo: '3 meses' },
  { id: 'ano', rotulo: 'Ano' },
  { id: 'livre', rotulo: 'Período' },
];

const campo = 'rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm';
const n = (v: number) => v.toLocaleString('pt-BR');
const quando = (v?: string | null) => (v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const semAcento = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const tempo = (v?: string | null) => (v ? new Date(v).getTime() : 0);
const tempoOuFim = (v?: string | null) => (v ? new Date(v).getTime() : Number.MAX_SAFE_INTEGER);

function baixarCsv(linhas: AcessoSayuri[]) {
  const aspas = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const celula = (v: string | number) => aspas(typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v));
  const comoTexto = (v: string) => aspas(`="${v.replace(/"/g, '""')}"`);
  const corpo = [
    ['Matrícula', 'Nome', 'Setor', 'Situação', 'Celular', 'Primeiro acesso', 'Último acesso', 'Conversas', 'Holerites'].map(celula).join(';'),
    ...linhas.map((l) =>
      [
        comoTexto(l.matricula),
        celula(l.nome ?? ''),
        celula(l.setor),
        celula(l.ativo ? 'Ativo' : 'Inativo'),
        celula(l.celular ? telefone(l.celular) : ''),
        celula(l.primeiro_acesso ? quando(l.primeiro_acesso) : ''),
        celula(l.ultimo_acesso ? quando(l.ultimo_acesso) : ''),
        celula(l.conversas),
        celula(l.holerites),
      ].join(';'),
    ),
  ].join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\ufeff' + corpo], { type: 'text/csv;charset=utf-8' }));
  link.download = `acessos-sayuri-${new Date().toLocaleDateString('sv-SE')}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

export function EmployeesPage() {
  const [params] = useSearchParams();
  const [ambiente, setAmbiente] = useState<AmbienteSayuri>(() => ambienteDaUrl(params));
  const [busca, setBusca] = useState('');
  const [setor, setSetor] = useState('');
  const [atalho, setAtalho] = useState<Atalho>('tudo');
  const [deLivre, setDeLivre] = useState('');
  const [ateLivre, setAteLivre] = useState('');
  const [criterio, setCriterio] = useState<'primeiro' | 'ultimo'>('primeiro');
  const [ordem, setOrdem] = useState<Ordem>('ultimo');
  const [fichaMatricula, setFichaMatricula] = useState<string | null>(null);

  const consulta = useQuery({
    queryKey: ['sayuri-acessos', ambiente],
    staleTime: 60_000,
    queryFn: async () => (await api.get<SayuriResposta<AcessoSayuri[]>>('/sayuri/acessos', { params: { ambiente } })).data,
  });

  const { data: fichaData, isFetching: loadingFicha } = useQuery<FichaRegistro>({
    queryKey: ['ficha', fichaMatricula],
    queryFn: async () => (await api.get<FichaRegistro>(`/employees/${fichaMatricula}/ficha`)).data,
    enabled: !!fichaMatricula,
    staleTime: 5 * 60_000,
  });

  const todos = useMemo(() => (consulta.data?.disponivel ? consulta.data.dados ?? [] : []), [consulta.data]);
  const indisponivel = consulta.isError || consulta.data?.disponivel === false;
  const faixa = atalho === 'tudo' ? null : periodoRelatorio(atalho, deLivre, ateLivre);
  const semFaixa = atalho !== 'tudo' && !faixa;
  const de = faixa?.de.getTime() ?? 0;
  const ate = faixa?.ate.getTime() ?? Number.MAX_SAFE_INTEGER;
  const dentro = (v?: string | null) => !!v && tempo(v) >= de && tempo(v) < ate;
  const ateHoje = !faixa || faixa.ate.getTime() > Date.now();

  const setores = useMemo(() => [...new Set(todos.map((t) => t.setor))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [todos]);

  const noRecorte = useMemo(() => {
    const termo = semAcento(busca.trim());
    const digitos = busca.replace(/\D/g, '');
    return todos.filter(
      (t) =>
        (!setor || t.setor === setor) &&
        (!termo ||
          semAcento(t.nome ?? '').includes(termo) ||
          t.matricula.includes(termo) ||
          (digitos.length >= 4 && (t.celular ?? '').replace(/\D/g, '').includes(digitos))),
    );
  }, [todos, busca, setor]);

  const linhas = useMemo(() => {
    const filtradas = semFaixa
      ? []
      : atalho === 'tudo'
        ? noRecorte
        : noRecorte.filter((t) => {
            const v = criterio === 'primeiro' ? t.primeiro_acesso : t.ultimo_acesso;
            return !!v && tempo(v) >= de && tempo(v) < ate;
          });
    return [...filtradas].sort((a, b) =>
      ordem === 'nome'
        ? (a.nome ?? '\uffff').localeCompare(b.nome ?? '\uffff', 'pt-BR') || a.matricula.localeCompare(b.matricula)
        : ordem === 'conversas'
          ? b.conversas - a.conversas
          : ordem === 'primeiro'
            ? tempoOuFim(a.primeiro_acesso) - tempoOuFim(b.primeiro_acesso)
            : tempo(b.ultimo_acesso) - tempo(a.ultimo_acesso),
    );
  }, [noRecorte, atalho, criterio, ordem, de, ate, semFaixa]);

  const novos = semFaixa ? 0 : noRecorte.filter((t) => dentro(t.primeiro_acesso)).length;
  const comUltimo = semFaixa ? 0 : noRecorte.filter((t) => dentro(t.ultimo_acesso)).length;
  const semNumero = indisponivel || semFaixa || atalho === 'tudo';
  const recorte = setor || busca.trim() ? 'no filtro aplicado' : 'desde o início';

  return (
    <div>
      <PageHeader title="Funcionários" description="Quem já acessou a Sayuri pelo WhatsApp: primeiro e último acesso, conversas e holerites de cada colaborador." />

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Já acessaram" value={indisponivel ? '—' : n(noRecorte.length)} icon={Users} loading={consulta.isLoading} hint={`colaboradores, ${recorte}`} />
        <StatCard
          label="Novos no período"
          value={semNumero ? '—' : n(novos)}
          icon={UserPlus}
          tone="green"
          loading={consulta.isLoading}
          hint={atalho === 'tudo' ? 'escolha um período para ver os novos' : 'fizeram o primeiro acesso no período'}
        />
        <StatCard
          label={ateHoje ? 'Ativos no período' : 'Último acesso no período'}
          value={semNumero ? '—' : n(comUltimo)}
          icon={UserCheck}
          tone="blue"
          loading={consulta.isLoading}
          hint={
            atalho === 'tudo'
              ? 'escolha um período para ver os ativos'
              : ateHoje
                ? 'acessaram pelo menos uma vez no período'
                : 'quem voltou a acessar depois do período não entra aqui'
          }
        />
      </div>

      <Card className="mb-5">
        <div className="flex flex-wrap items-center gap-3">
          <select aria-label="Ambiente" value={ambiente} onChange={(e) => { setAmbiente(e.target.value as AmbienteSayuri); setSetor(''); }} className={campo}>
            <option value="producao">Produção</option>
            <option value="homolog">Homologação</option>
          </select>
          <input
            type="search"
            aria-label="Buscar"
            placeholder="Nome, matrícula ou celular"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className={clsx(campo, 'w-64')}
          />
          <select aria-label="Setor" value={setor} onChange={(e) => setSetor(e.target.value)} className={clsx(campo, 'max-w-xs')}>
            <option value="">Todos os setores</option>
            {setores.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select aria-label="Ordenar por" value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)} className={campo}>
            <option value="ultimo">Último acesso mais recente</option>
            <option value="primeiro">Primeiro acesso mais antigo</option>
            <option value="nome">Nome</option>
            <option value="conversas">Mais conversas</option>
          </select>
          <span className="flex-1" />
          <button
            type="button"
            disabled={linhas.length === 0}
            onClick={() => baixarCsv(linhas)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Exportar lista
          </button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <div className="flex overflow-hidden rounded-lg border border-slate-200">
            {ATALHOS.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setAtalho(a.id)}
                className={clsx('px-3 py-1.5 text-sm', atalho === a.id ? 'bg-brand-600 text-white' : 'bg-white text-ink hover:bg-slate-50')}
              >
                {a.rotulo}
              </button>
            ))}
          </div>
          {atalho === 'livre' && (
            <span className="flex items-center gap-2 text-sm">
              <input type="date" aria-label="De" value={deLivre} onChange={(e) => setDeLivre(e.target.value)} className="rounded-lg border border-slate-200 px-2 py-1" />
              a
              <input type="date" aria-label="Até" value={ateLivre} onChange={(e) => setAteLivre(e.target.value)} className="rounded-lg border border-slate-200 px-2 py-1" />
            </span>
          )}
          {atalho !== 'tudo' && (
            <select aria-label="Listar por" value={criterio} onChange={(e) => setCriterio(e.target.value as 'primeiro' | 'ultimo')} className={campo}>
              <option value="primeiro">Listar quem fez o primeiro acesso no período</option>
              <option value="ultimo">Listar quem teve o último acesso no período</option>
            </select>
          )}
        </div>
        {semFaixa && <p className="mt-3 text-sm text-ink-muted">Escolha as duas datas, com no máximo 366 dias entre elas.</p>}
      </Card>

      {indisponivel && (
        <div role="alert" className="mb-5 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <span>Não foi possível carregar os acessos agora.</span>
        </div>
      )}

      {!indisponivel && (
        <>
          <p className="mb-2 text-sm text-ink-muted">
            {n(linhas.length)} {linhas.length === 1 ? 'colaborador' : 'colaboradores'} na lista
          </p>
          <div className="overflow-x-auto">
            <DataTable
              loading={consulta.isLoading}
              rows={linhas}
              rowKey={(r) => r.matricula}
              empty="Nenhum colaborador com esses filtros."
              columns={[
                {
                  key: 'nome',
                  header: 'Colaborador',
                  render: (r) => (
                    <div>
                      <p className="font-medium text-ink">
                        {r.nome ?? 'Sem nome no cadastro'}
                        {!r.ativo && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-normal text-ink-muted">inativo</span>}
                      </p>
                      <p className="text-xs text-ink-muted">Matrícula {r.matricula}</p>
                    </div>
                  ),
                },
                { key: 'setor', header: 'Setor', render: (r) => `${emojiDoSetor(r.setor)} ${r.setor}` },
                { key: 'celular', header: 'Celular', render: (r) => <span className="whitespace-nowrap">{r.celular ? telefone(r.celular) : '—'}</span> },
                { key: 'primeiro', header: 'Primeiro acesso', render: (r) => <span className="whitespace-nowrap">{quando(r.primeiro_acesso)}</span> },
                { key: 'ultimo', header: 'Último acesso', render: (r) => <span className="whitespace-nowrap">{quando(r.ultimo_acesso)}</span> },
                { key: 'conversas', header: 'Conversas', render: (r) => n(r.conversas) },
                { key: 'holerites', header: 'Holerites', render: (r) => n(r.holerites) },
                {
                  key: 'ficha',
                  header: '',
                  render: (r) =>
                    ambiente === 'producao' ? (
                      <button
                        onClick={() => setFichaMatricula(r.matricula)}
                        className="flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-brand-200 px-2.5 py-1 text-xs text-brand-700 transition-colors hover:bg-brand-50"
                        title="Ver Ficha de Registro"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Ficha
                      </button>
                    ) : null,
                },
              ]}
            />
          </div>
          <p className="mt-3 text-xs text-ink-muted">
            Cada colaborador aparece uma vez, com o celular mais recente. Conversas contam as que tiveram login concluído; holerites em PDF são contados desde 04/12/2026.
          </p>
        </>
      )}

      {fichaMatricula && loadingFicha && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="rounded-xl bg-white px-6 py-4 text-sm text-gray-600 shadow-xl">Carregando ficha…</div>
        </div>
      )}
      {fichaData && !loadingFicha && fichaMatricula && <FichaModal ficha={fichaData} onClose={() => setFichaMatricula(null)} />}
    </div>
  );
}
