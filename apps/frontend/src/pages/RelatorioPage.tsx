import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Printer } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { MOTIVOS, ambienteDaUrl, periodoRelatorio, type AtalhoRelatorio } from '@/lib/sayuri';
import type { AmbienteSayuri, RelatorioSayuri, SayuriResposta } from '@/types/api';

const ATALHOS: { id: AtalhoRelatorio; rotulo: string }[] = [
  { id: 'mes', rotulo: 'Mês atual' },
  { id: 'mes_passado', rotulo: 'Mês passado' },
  { id: '3m', rotulo: '3 meses' },
  { id: 'ano', rotulo: 'Ano' },
  { id: 'livre', rotulo: 'Período' },
];

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const n = (v: number | null | undefined) => (v ?? 0).toLocaleString('pt-BR');
const pct = (parte: number, todo: number) => (todo > 0 ? `${((parte / todo) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : '—');
const dia = (d: Date) => d.toLocaleDateString('pt-BR');
const mesCurto = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1] ?? m}/${m.slice(2, 4)}`;

function Numero({ rotulo, valor, detalhe }: { rotulo: string; valor: string; detalhe?: string }) {
  return (
    <div>
      <p className="text-xs text-ink-muted">{rotulo}</p>
      <p className="text-2xl font-semibold text-ink">{valor}</p>
      {detalhe && <p className="text-xs text-ink-muted">{detalhe}</p>}
    </div>
  );
}

function Bloco({ titulo, nota, children }: { titulo: string; nota?: string; children: React.ReactNode }) {
  return (
    <Card className="break-inside-avoid print:border-slate-300 print:shadow-none">
      <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-ink-muted">{titulo}</h2>
      {children}
      {nota && <p className="mt-4 border-t border-slate-100 pt-2 text-xs text-ink-muted">{nota}</p>}
    </Card>
  );
}

function Barras({ mensal }: { mensal: RelatorioSayuri['mensal'] }) {
  const maximo = Math.max(1, ...mensal.map((m) => m.atendidos));
  return (
    <div className="flex h-40 items-end justify-center gap-2">
      {mensal.map((m) => (
        <div key={m.mes} className="flex min-w-0 max-w-[5rem] flex-1 flex-col items-center gap-1">
          <span className="text-xs font-medium text-ink">{n(m.atendidos)}</span>
          <div
            className="w-full rounded-t bg-brand-600 print:border print:border-slate-500 print:bg-slate-300"
            style={{ height: `${Math.max(2, (m.atendidos / maximo) * 110)}px` }}
          />
          <span className="text-[11px] text-ink-muted">{mesCurto(m.mes)}</span>
        </div>
      ))}
    </div>
  );
}

export function RelatorioPage() {
  const [params] = useSearchParams();
  const [ambiente, setAmbiente] = useState<AmbienteSayuri>(() => ambienteDaUrl(params));
  const [atalho, setAtalho] = useState<AtalhoRelatorio>('mes');
  const [deLivre, setDeLivre] = useState('');
  const [ateLivre, setAteLivre] = useState('');
  const [setor, setSetor] = useState('');

  const faixa = periodoRelatorio(atalho, deLivre, ateLivre);
  const de = faixa?.de.toISOString();
  const ate = faixa?.ate.toISOString();

  const consulta = useQuery({
    queryKey: ['sayuri-relatorio', ambiente, de, ate, setor],
    enabled: !!faixa,
    staleTime: 60_000,
    queryFn: async () =>
      (await api.get<SayuriResposta<RelatorioSayuri>>('/sayuri/relatorio', { params: { ambiente, de, ate, setor: setor || undefined } })).data,
  });

  const r = consulta.data?.disponivel ? consulta.data.dados ?? null : null;
  const indisponivel = consulta.isError || consulta.data?.disponivel === false;
  const fim = faixa ? new Date(faixa.ate.getTime() - 86_400_000) : null;
  const periodoTexto = faixa && fim ? `${dia(faixa.de)} a ${dia(fim)}` : '';
  const setoresComDados = (r?.por_setor ?? [])
    .filter((s) => s.atendidos + s.sessoes + s.holerites + s.logins_recusados > 0)
    .sort((a, b) => b.atendidos - a.atendidos || b.sessoes - a.sessoes || a.setor.localeCompare(b.setor, 'pt-BR'));
  const motivos = Object.entries(r?.login.por_motivo ?? {}).sort(([, a], [, b]) => b - a);

  return (
    <div>
      <div className="print:hidden">
        <PageHeader title="Relatório" description="Indicadores de uso da Sayuri por período e setor, sem nomes. Exporte em PDF pela impressão do navegador." />
      </div>

      <div className="mb-6 hidden border-b border-slate-300 pb-3 print:block">
        <h1 className="text-xl font-semibold text-black">Relatório da Sayuri</h1>
        <p className="text-sm text-black">
          Assistente virtual do RH · {ambiente === 'producao' ? 'Produção' : 'Homologação'} · Período: {periodoTexto} · Setor: {setor || 'Todos'}
        </p>
        <p className="text-xs text-slate-600">Emitido em {new Date().toLocaleString('pt-BR')}</p>
      </div>

      <Card className="mb-5 print:hidden">
        <div className="flex flex-wrap items-center gap-3">
          <select aria-label="Ambiente" value={ambiente} onChange={(e) => setAmbiente(e.target.value as AmbienteSayuri)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm">
            <option value="producao">Produção</option>
            <option value="homolog">Homologação</option>
          </select>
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
          <select aria-label="Setor" value={setor} onChange={(e) => setSetor(e.target.value)} className="max-w-xs rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm">
            <option value="">Todos os setores</option>
            {[...new Set([...(r?.setores ?? []), ...(setor ? [setor] : [])])].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <span className="flex-1" />
          <button
            type="button"
            disabled={!r}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
          >
            <Printer className="h-4 w-4" />
            Exportar PDF
          </button>
        </div>
        {atalho === 'livre' && !faixa && <p className="mt-3 text-sm text-ink-muted">Escolha as duas datas, com no máximo 366 dias entre elas.</p>}
        <p className="mt-3 text-xs text-ink-muted">Na janela de impressão, escolha "Salvar como PDF" no destino.</p>
      </Card>

      {indisponivel && (
        <div role="alert" className="mb-5 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <span>{consulta.data?.mensagem ?? 'Não foi possível montar o relatório agora.'}</span>
        </div>
      )}
      {consulta.isLoading && <p className="text-sm text-ink-muted">Carregando…</p>}

      {r && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 print:grid-cols-2">
            <Bloco titulo="Adoção" nota="Cada colaborador conta uma vez, mesmo que tenha trocado de celular. O percentual usa o quadro ativo de hoje.">
              <div className="grid grid-cols-2 gap-4">
                <Numero rotulo="Colaboradores atendidos" valor={n(r.adocao.atendidos)} detalhe={`${pct(r.adocao.atendidos, r.adocao.ativos_folha)} dos ${n(r.adocao.ativos_folha)} ativos`} />
                <Numero rotulo="Novos no período" valor={n(r.adocao.novos)} detalhe="primeiro atendimento" />
                <Numero rotulo="Total acumulado" valor={n(r.adocao.acumulado)} detalhe="já atendidos até o fim do período" />
              </div>
            </Bloco>

            <Bloco titulo="Uso" nota="Holerites em PDF são contados desde 04/12/2026. Antes dessa data as conversas registradas não incluem as mensagens do login.">
              <div className="grid grid-cols-2 gap-4">
                <Numero rotulo="Conversas" valor={n(r.uso.sessoes)} />
                <Numero rotulo="Mensagens trocadas" valor={n(r.uso.mensagens)} />
                <Numero rotulo="Holerites em PDF" valor={n(r.uso.holerites)} />
                <Numero
                  rotulo="Pico"
                  valor={r.uso.hora_pico != null ? `${r.uso.hora_pico}h–${r.uso.hora_pico + 1}h` : '—'}
                  detalhe={r.uso.dia_pico ? `dia mais cheio: ${r.uso.dia_pico.dia.split('-').reverse().join('/')} (${n(r.uso.dia_pico.pessoas)} ${r.uso.dia_pico.pessoas === 1 ? 'pessoa' : 'pessoas'})` : undefined}
                />
              </div>
            </Bloco>

            <Bloco titulo="Login" nota="Tentativas de login são registradas desde 19/10/2026 e o motivo da recusa desde 04/12/2026; recusas anteriores aparecem como motivo não registrado. A recusa é atribuída ao setor da matrícula digitada.">
              <div className="grid grid-cols-2 gap-4">
                <Numero rotulo="Tentativas" valor={n(r.login.tentativas)} />
                <Numero rotulo="Com sucesso" valor={n(r.login.sucesso)} detalhe={pct(r.login.sucesso, r.login.tentativas)} />
                <Numero
                  rotulo="Recusadas"
                  valor={n(r.login.recusadas)}
                  detalhe={
                    [
                      r.login.bloqueadas > 0 ? `${n(r.login.bloqueadas)} bloqueadas por excesso` : '',
                      (r.login.outras ?? 0) > 0 ? `${n(r.login.outras)} com troca de número ou celular de outra matrícula` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ') || undefined
                  }
                />
                <Numero rotulo="Tentaram e não conseguiram" valor={n(r.login.nao_conseguiram)} detalhe="celulares sem nenhum login aceito no período" />
              </div>
              {motivos.length > 0 && (
                <ul className="mt-4 space-y-1 border-t border-slate-100 pt-3 text-sm">
                  {motivos.map(([motivo, qtd]) => (
                    <li key={motivo} className="flex justify-between gap-3">
                      <span className="text-ink">{MOTIVOS[motivo] ?? motivo}</span>
                      <span className="font-medium text-ink">
                        {n(qtd)} <span className="text-xs font-normal text-ink-muted">({pct(qtd, r.login.recusadas)})</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Bloco>

            <Bloco titulo="Entrega das respostas" nota="A situação de entrega é gravada desde 04/12/2026; respostas anteriores não entram nesta conta.">
              {r.entrega.enviadas === 0 ? (
                <p className="text-sm text-ink-muted">Sem registro de entrega no período.</p>
              ) : (
                <div className="grid grid-cols-2 gap-4">
                  <Numero rotulo="Respostas enviadas" valor={n(r.entrega.enviadas)} />
                  <Numero rotulo="Entregues" valor={pct(r.entrega.entregues, r.entrega.enviadas)} detalhe={`${n(r.entrega.entregues)} respostas`} />
                  <Numero rotulo="Falhas" valor={n(r.entrega.falhas)} />
                </div>
              )}
            </Bloco>
          </div>

          <Bloco titulo="Evolução mensal: colaboradores atendidos">
            {r.mensal.length === 0 ? (
              <p className="text-sm text-ink-muted">Sem dados.</p>
            ) : (
              <>
                <Barras mensal={r.mensal} />
                <table className="mt-5 w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs text-ink-muted">
                      <th className="py-1.5 font-medium">Mês</th>
                      <th className="py-1.5 text-right font-medium">Atendidos</th>
                      <th className="py-1.5 text-right font-medium">Mensagens</th>
                      <th className="py-1.5 text-right font-medium">Holerites</th>
                      <th className="py-1.5 text-right font-medium">Tentativas de login</th>
                      <th className="py-1.5 text-right font-medium">Login com sucesso</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.mensal.map((m) => (
                      <tr key={m.mes} className="border-b border-slate-100">
                        <td className="py-1.5 text-ink">{mesCurto(m.mes)}</td>
                        <td className="py-1.5 text-right">{n(m.atendidos)}</td>
                        <td className="py-1.5 text-right">{n(m.mensagens)}</td>
                        <td className="py-1.5 text-right">{n(m.holerites)}</td>
                        <td className="py-1.5 text-right">{n(m.tentativas)}</td>
                        <td className="py-1.5 text-right">{pct(m.sucesso, m.tentativas)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 text-xs text-ink-muted">
                  Histórico completo até o fim do período escolhido. Tentativas de login são registradas desde out/26 e holerites em PDF desde dez/26.
                </p>
              </>
            )}
          </Bloco>

          <Bloco titulo="Por setor, no período">
            {setoresComDados.length === 0 ? (
              <p className="text-sm text-ink-muted">Nenhum setor com atividade no período.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-ink-muted">
                    <th className="py-1.5 font-medium">Setor</th>
                    <th className="py-1.5 text-right font-medium">Atendidos</th>
                    <th className="py-1.5 text-right font-medium">Conversas</th>
                    <th className="py-1.5 text-right font-medium">Holerites</th>
                    <th className="py-1.5 text-right font-medium">Logins recusados</th>
                  </tr>
                </thead>
                <tbody>
                  {setoresComDados.map((s) => (
                    <tr key={s.setor} className="border-b border-slate-100">
                      <td className="py-1.5 text-ink">{s.setor}</td>
                      <td className="py-1.5 text-right">{n(s.atendidos)}</td>
                      <td className="py-1.5 text-right">{n(s.sessoes)}</td>
                      <td className="py-1.5 text-right">{n(s.holerites)}</td>
                      <td className="py-1.5 text-right">{n(s.logins_recusados)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Bloco>
        </div>
      )}
    </div>
  );
}
