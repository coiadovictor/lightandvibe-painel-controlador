import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ExternalLink, ImageUp, UserRound } from 'lucide-react';
import clsx from 'clsx';
import { api } from '@/lib/api';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import type { AlteracaoPerfil, AmbienteSayuri, ItemHistoricoPerfil, PerfilSayuri, ResultadoPerfil } from '@/types/api';

const CATEGORIAS: Record<string, string> = {
  ALCOHOL: 'Bebidas alcoólicas',
  APPAREL: 'Vestuário',
  AUTO: 'Automotivo',
  BEAUTY: 'Beleza',
  EDU: 'Educação',
  ENTERTAIN: 'Entretenimento',
  EVENT_PLAN: 'Eventos',
  FINANCE: 'Finanças',
  GOVT: 'Governo',
  GROCERY: 'Alimentos e mercearia',
  HEALTH: 'Saúde',
  HOTEL: 'Hotelaria',
  NONPROFIT: 'Sem fins lucrativos',
  ONLINE_GAMBLING: 'Apostas online',
  OTC_DRUGS: 'Medicamentos sem receita',
  OTHER: 'Outro',
  PHYSICAL_GAMBLING: 'Apostas presenciais',
  PROF_SERVICES: 'Serviços profissionais',
  RESTAURANT: 'Restaurante',
  RETAIL: 'Varejo',
  TRAVEL: 'Viagens',
};

const CAMPOS: Record<string, string> = {
  recado: 'Recado',
  descricao: 'Descrição',
  endereco: 'Endereço',
  email: 'E-mail',
  sites: 'Sites',
  categoria: 'Categoria',
  foto: 'Foto',
};

const NOME: Record<string, string> = {
  APPROVED: 'aprovado',
  AVAILABLE_WITHOUT_REVIEW: 'liberado sem análise',
  PENDING_REVIEW: 'em análise',
  DECLINED: 'recusado',
  EXPIRED: 'expirado',
  NONE: 'sem pedido',
};

const ROTULO: Record<AmbienteSayuri, string> = { producao: 'Produção', homolog: 'Homologação' };
const FOTO_MAXIMA = 5 * 1024 * 1024;
const campo = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm';

interface Formulario {
  recado: string;
  descricao: string;
  endereco: string;
  email: string;
  site1: string;
  site2: string;
  categoria: string;
}

const doPerfil = (p?: PerfilSayuri | null): Formulario => ({
  recado: (p?.recado ?? '').trim(),
  descricao: (p?.descricao ?? '').trim(),
  endereco: (p?.endereco ?? '').trim(),
  email: (p?.email ?? '').trim(),
  site1: (p?.sites?.[0] ?? '').trim(),
  site2: (p?.sites?.[1] ?? '').trim(),
  categoria: (p?.categoria ?? '').trim(),
});

function diferenca(base: Formulario, atual: Formulario): AlteracaoPerfil {
  const d: AlteracaoPerfil = {};
  for (const k of ['recado', 'descricao', 'endereco', 'email', 'categoria'] as const) {
    if (atual[k].trim() !== base[k]) d[k] = atual[k].trim();
  }
  const sites = (f: Formulario) => [f.site1.trim(), f.site2.trim()].filter(Boolean);
  if (sites(atual).join(' ') !== sites(base).join(' ')) d.sites = sites(atual);
  return d;
}

function Campo({ rotulo, id, limite, valor, children }: { rotulo: string; id: string; limite?: number; valor?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between">
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {rotulo}
        </label>
        {limite !== undefined && (
          <span className="text-xs text-ink-muted">
            {(valor ?? '').length}/{limite}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

export function PerfilPage() {
  const cliente = useQueryClient();
  const [ambiente, setAmbiente] = useState<AmbienteSayuri>('producao');
  const [pendente, setPendente] = useState<AmbienteSayuri | null>(null);
  const [form, setForm] = useState<Formulario>(doPerfil());
  const [aviso, setAviso] = useState<{ tom: 'ok' | 'erro'; texto: string } | null>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [previa, setPrevia] = useState<string | null>(null);
  const seletor = useRef<HTMLInputElement>(null);

  const consulta = useQuery({
    queryKey: ['sayuri-perfil', ambiente],
    queryFn: async () => (await api.get<ResultadoPerfil>('/meta/perfil', { params: { ambiente } })).data,
  });
  const historico = useQuery({
    queryKey: ['sayuri-perfil-historico', ambiente],
    queryFn: async () =>
      (await api.get<{ disponivel: boolean; itens: ItemHistoricoPerfil[] | null }>('/meta/perfil/historico', { params: { ambiente, limite: 50 } })).data,
  });

  const perfil = consulta.data?.ok ? consulta.data.perfil ?? null : null;
  const base = doPerfil(perfil);
  const mudancas = diferenca(base, form);
  const mudou = Object.keys(mudancas).length > 0;
  const producao = ambiente === 'producao';
  const alvo = ROTULO[ambiente].toUpperCase();

  const assinatura = JSON.stringify(base);

  useEffect(() => {
    setForm(JSON.parse(assinatura) as Formulario);
  }, [assinatura, ambiente]);

  useEffect(() => {
    if (!arquivo) {
      setPrevia(null);
      return;
    }
    const url = URL.createObjectURL(arquivo);
    setPrevia(url);
    return () => URL.revokeObjectURL(url);
  }, [arquivo]);

  const concluir = (r: ResultadoPerfil, onde: AmbienteSayuri, sucesso: string) => {
    if (!r.ok) {
      setAviso({ tom: 'erro', texto: r.mensagem ?? 'A Meta recusou a alteração.' });
      return;
    }
    setAviso({ tom: r.historicoGravado ? 'ok' : 'erro', texto: r.mensagem ?? sucesso });
    setArquivo(null);
    cliente.invalidateQueries({ queryKey: ['sayuri-perfil', onde] });
    cliente.invalidateQueries({ queryKey: ['sayuri-perfil-historico', onde] });
  };
  const falhou = () => setAviso({ tom: 'erro', texto: 'O painel não conseguiu concluir a alteração. Confira o perfil antes de tentar de novo.' });

  const salvar = useMutation({
    mutationFn: async (onde: AmbienteSayuri) => (await api.put<ResultadoPerfil>('/meta/perfil', mudancas, { params: { ambiente: onde }, timeout: 120_000 })).data,
    onSuccess: (r, onde) => concluir(r, onde, `Perfil de ${ROTULO[onde]} atualizado.`),
    onError: falhou,
  });
  const trocarFoto = useMutation({
    mutationFn: async (onde: AmbienteSayuri) => {
      const dados = new FormData();
      dados.append('arquivo', arquivo!);
      return (await api.post<ResultadoPerfil>('/meta/perfil/foto', dados, { params: { ambiente: onde }, timeout: 180_000, headers: { 'Content-Type': 'multipart/form-data' } })).data;
    },
    onSuccess: (r, onde) => concluir(r, onde, `Foto de ${ROTULO[onde]} trocada. O WhatsApp pode levar alguns minutos para mostrar a nova.`),
    onError: falhou,
  });

  const trocarAmbiente = (novo: AmbienteSayuri) => {
    setAviso(null);
    setArquivo(null);
    setPendente(null);
    setAmbiente(novo);
  };
  const pedirAmbiente = (novo: AmbienteSayuri) => {
    if (novo === ambiente) return;
    if (mudou || arquivo) setPendente(novo);
    else trocarAmbiente(novo);
  };
  const escolherArquivo = (f?: File) => {
    if (seletor.current) seletor.current.value = '';
    if (!f) return;
    if (!['image/jpeg', 'image/png'].includes(f.type)) return setAviso({ tom: 'erro', texto: 'A foto precisa ser JPEG ou PNG.' });
    if (f.size > FOTO_MAXIMA) return setAviso({ tom: 'erro', texto: 'A foto precisa ter no máximo 5 MB.' });
    setAviso(null);
    setArquivo(f);
  };
  const muda = (k: keyof Formulario) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const ocupado = salvar.isPending || trocarFoto.isPending;

  return (
    <div>
      <PageHeader title="Perfil" description="O que o colaborador vê ao abrir o contato da Sayuri no WhatsApp. Cada alteração fica registrada no histórico." />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="flex overflow-hidden rounded-lg border border-slate-200" role="group" aria-label="Ambiente">
          {(['producao', 'homolog'] as const).map((a) => (
            <button
              key={a}
              type="button"
              aria-pressed={ambiente === a}
              disabled={ocupado}
              onClick={() => pedirAmbiente(a)}
              className={clsx('px-4 py-1.5 text-sm', ambiente === a ? 'bg-brand-600 text-white' : 'bg-white text-ink hover:bg-slate-50')}
            >
              {ROTULO[a]}
            </button>
          ))}
        </div>
        {pendente && (
          <span role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm text-amber-800">
            Há alterações não salvas em {ROTULO[ambiente]}.
            <button type="button" disabled={ocupado} onClick={() => trocarAmbiente(pendente)} className="font-medium underline disabled:opacity-50">
              Descartar e ir para {ROTULO[pendente]}
            </button>
            <button type="button" onClick={() => setPendente(null)} className="font-medium underline">
              Continuar editando
            </button>
          </span>
        )}
      </div>

      <div
        className={clsx(
          'mb-5 rounded-lg px-4 py-2 text-sm font-semibold',
          producao ? 'bg-rose-600 text-white' : 'bg-slate-200 text-slate-700',
        )}
      >
        {producao ? 'PRODUÇÃO: o que você salvar aqui aparece para todos os colaboradores.' : 'HOMOLOGAÇÃO: número de testes.'}
      </div>

      {aviso && (
        <div
          role="alert"
          className={clsx(
            'mb-5 flex items-start gap-3 rounded-xl border p-4 text-sm',
            aviso.tom === 'ok' ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-amber-300 bg-amber-50 text-amber-800',
          )}
        >
          {aviso.tom === 'ok' ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" /> : <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />}
          <span>{aviso.texto}</span>
        </div>
      )}

      {consulta.isLoading && <p className="text-sm text-ink-muted">Carregando…</p>}
      {!consulta.isLoading && !perfil && (
        <div role="alert" className="mb-5 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <span>{consulta.data?.mensagem ?? 'Não foi possível ler o perfil na Meta agora.'}</span>
        </div>
      )}

      {perfil && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <Card>
            <div className="flex flex-col items-center text-center">
              {previa ?? perfil.fotoUrl ? (
                <img src={previa ?? perfil.fotoUrl ?? ''} alt="Foto do perfil" className="h-32 w-32 rounded-full object-cover ring-2 ring-slate-200" />
              ) : (
                <span className="flex h-32 w-32 items-center justify-center rounded-full bg-slate-100 text-slate-400" aria-label="Sem foto">
                  <UserRound className="h-14 w-14" />
                </span>
              )}
              <p className="mt-3 text-lg font-semibold text-ink">{perfil.nomeExibicao ?? '—'}</p>
              <p className="text-sm text-ink-muted">{perfil.numero ?? '—'}</p>

              <input ref={seletor} type="file" accept="image/jpeg,image/png" className="hidden" aria-label="Escolher foto" onChange={(e) => escolherArquivo(e.target.files?.[0])} />
              {arquivo ? (
                <div className="mt-4 w-full space-y-2">
                  <p className="text-xs text-ink-muted">
                    Prévia de {arquivo.name} ({Math.ceil(arquivo.size / 1024).toLocaleString('pt-BR')} KB)
                  </p>
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => {
                      setPendente(null);
                      trocarFoto.mutate(ambiente);
                    }}
                    className={clsx('w-full rounded-lg px-3 py-2 text-sm font-medium text-white disabled:opacity-50', producao ? 'bg-rose-600 hover:bg-rose-700' : 'bg-brand-600 hover:bg-brand-700')}
                  >
                    {trocarFoto.isPending ? 'Enviando…' : `Confirmar foto em ${alvo}`}
                  </button>
                  <button type="button" disabled={ocupado} onClick={() => setArquivo(null)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-ink hover:bg-slate-50">
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => seletor.current?.click()}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm text-ink hover:bg-slate-50"
                >
                  <ImageUp className="h-4 w-4" />
                  Trocar foto
                </button>
              )}
              <p className="mt-2 text-xs text-ink-muted">JPEG ou PNG, até 5 MB. Use imagem quadrada de pelo menos 640 px; o WhatsApp recorta em círculo.</p>
            </div>

            <div className="mt-5 border-t border-slate-100 pt-4 text-sm">
              <p className="text-ink-muted">Nome de exibição</p>
              <p className="font-medium text-ink">
                {perfil.nomeExibicao ?? '—'} <span className="font-normal text-ink-muted">({NOME[perfil.situacaoNome ?? ''] ?? perfil.situacaoNome ?? 'situação desconhecida'})</span>
              </p>
              <p className="mt-2 text-xs text-ink-muted">A troca do nome passa por análise da Meta e é pedida no WhatsApp Manager.</p>
              <a
                href="https://business.facebook.com/latest/whatsapp_manager/phone_numbers"
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-brand-700 underline"
              >
                Abrir o WhatsApp Manager <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </Card>

          <Card className="lg:col-span-2">
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                setAviso(null);
                setPendente(null);
                salvar.mutate(ambiente);
              }}
            >
              <Campo rotulo="Recado" id="recado" limite={139} valor={form.recado}>
                <input id="recado" maxLength={139} value={form.recado} onChange={muda('recado')} className={campo} placeholder="Frase curta que aparece abaixo do nome" />
              </Campo>
              <Campo rotulo="Descrição" id="descricao" limite={512} valor={form.descricao}>
                <textarea id="descricao" rows={4} maxLength={512} value={form.descricao} onChange={muda('descricao')} className={campo} />
              </Campo>
              <Campo rotulo="Endereço" id="endereco" limite={256} valor={form.endereco}>
                <input id="endereco" maxLength={256} value={form.endereco} onChange={muda('endereco')} className={campo} />
              </Campo>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Campo rotulo="E-mail" id="email">
                  <input id="email" type="email" maxLength={128} value={form.email} onChange={muda('email')} className={campo} />
                </Campo>
                <Campo rotulo="Categoria" id="categoria">
                  <select id="categoria" value={form.categoria} onChange={muda('categoria')} className={campo}>
                    <option value="">Não informada</option>
                    {!CATEGORIAS[form.categoria] && form.categoria && <option value={form.categoria}>{form.categoria}</option>}
                    {Object.entries(CATEGORIAS).map(([valor, rotulo]) => (
                      <option key={valor} value={valor}>
                        {rotulo}
                      </option>
                    ))}
                  </select>
                </Campo>
                <Campo rotulo="Site 1" id="site1">
                  <input id="site1" type="url" maxLength={256} value={form.site1} onChange={muda('site1')} className={campo} placeholder="https://" />
                </Campo>
                <Campo rotulo="Site 2" id="site2">
                  <input id="site2" type="url" maxLength={256} value={form.site2} onChange={muda('site2')} className={campo} placeholder="https://" />
                </Campo>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-4">
                {mudou && (
                  <button type="button" disabled={ocupado} onClick={() => setForm(base)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-ink hover:bg-slate-50">
                    Desfazer edição
                  </button>
                )}
                <button
                  type="submit"
                  disabled={!mudou || ocupado}
                  className={clsx('rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50', producao ? 'bg-rose-600 hover:bg-rose-700' : 'bg-brand-600 hover:bg-brand-700')}
                >
                  {salvar.isPending ? 'Salvando…' : `Salvar em ${alvo}`}
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}

      <Card className="mt-5">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-muted">Histórico de alterações em {ROTULO[ambiente]}</h2>
        {historico.isLoading && <p className="text-sm text-ink-muted">Carregando…</p>}
        {!historico.isLoading && (historico.isError || historico.data?.disponivel === false) && (
          <p className="text-sm text-amber-800">Não foi possível carregar o histórico agora.</p>
        )}
        {historico.data?.disponivel && (historico.data.itens ?? []).length === 0 && <p className="text-sm text-ink-muted">Nenhuma alteração feita pelo painel ainda.</p>}
        {historico.data?.disponivel && (historico.data.itens ?? []).length > 0 && (
          <ul className="divide-y divide-slate-100 text-sm">
            {(historico.data.itens ?? []).map((h, i) => (
              <li key={`${h.quando}-${h.campo}-${i}`} className="flex flex-wrap gap-x-4 gap-y-1 py-2">
                <span className="whitespace-nowrap text-ink-muted">{new Date(h.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>
                <span className="font-medium text-ink">{h.usuario}</span>
                <span className="min-w-0 break-words text-ink">
                  {CAMPOS[h.campo] ?? h.campo}:{' '}
                  {h.campo === 'foto' ? (
                    <span className="text-ink-muted">{h.novo}</span>
                  ) : (
                    <>
                      <span className="text-ink-muted">{h.anterior ? `"${h.anterior}"` : '(vazio)'}</span> → {h.novo ? `"${h.novo}"` : '(vazio)'}
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
