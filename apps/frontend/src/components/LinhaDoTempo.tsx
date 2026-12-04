import { Link } from 'react-router-dom';
import { Check, CheckCheck, XCircle, KeyRound, FileText } from 'lucide-react';
import clsx from 'clsx';
import type { ItemConversa } from '@/types/api';
import { MOTIVOS } from '@/lib/sayuri';

const RESULTADOS: Record<string, string> = {
  ok: 'aceito',
  dados_invalidos: 'recusado',
  bloqueado: 'bloqueado por 15 minutos',
  troca_pendente: 'troca de número aguardando o RH',
  celular_em_uso: 'celular já vinculado a outra matrícula',
};

const ERROS: Record<number, string> = {
  130497: 'A Meta barrou o envio para este país (conta restrita).',
  131026: 'O número não pode receber a mensagem.',
  131047: 'Passou da janela de 24 horas desde a última mensagem da pessoa.',
  190: 'Token da Meta inválido ou expirado.',
  100: 'A Meta recusou a chamada de envio.',
};

const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const dia = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');
const cpf = (c: string) => (c.length === 11 ? `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}` : c);

function textoRecebido(m: ItemConversa) {
  if (m.texto) return { texto: m.texto, apagado: false };
  if (m.expirado) return { texto: '(texto expirado)', apagado: true };
  if (m.rotulo === 'senha') return { texto: '(senha informada)', apagado: true };
  if (m.etapa === 'login') return { texto: '(mensagem durante o login, não registrada)', apagado: true };
  if (m.midia && m.midia !== 'conversation') return { texto: `(${m.midia})`, apagado: true };
  return { texto: '(sem texto)', apagado: true };
}

function Entrega({ m }: { m: ItemConversa }) {
  if (m.situacao === 'falhou')
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700">
        <XCircle className="h-3.5 w-3.5" />
        falhou{m.erro_codigo ? `: ${ERROS[m.erro_codigo] ?? m.erro_titulo ?? `erro ${m.erro_codigo}`}` : ''}
      </span>
    );
  if (m.situacao === 'lida')
    return (
      <span className="inline-flex items-center gap-1 text-xs text-sky-600">
        <CheckCheck className="h-3.5 w-3.5" />
        lida
      </span>
    );
  if (m.situacao === 'entregue')
    return (
      <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
        <CheckCheck className="h-3.5 w-3.5" />
        entregue
      </span>
    );
  if (m.situacao === 'enviada')
    return (
      <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
        <Check className="h-3.5 w-3.5" />
        enviada
      </span>
    );
  return <span className="text-xs text-ink-muted">sem confirmação de entrega</span>;
}

function Login({ m }: { m: ItemConversa }) {
  const recusado = m.resultado !== 'ok';
  const e = m.esperado ?? {};
  return (
    <div className={clsx('mx-auto w-full max-w-xl rounded-lg border px-3 py-2 text-xs', recusado ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-green-200 bg-green-50 text-green-800')}>
      <p className="flex items-center gap-1.5 font-semibold">
        <KeyRound className="h-3.5 w-3.5" />
        {hora(m.quando)} · login {RESULTADOS[m.resultado ?? ''] ?? m.resultado}
        {recusado && m.resultado === 'dados_invalidos' ? `: ${MOTIVOS[m.motivo ?? 'nao_registrado'] ?? m.motivo}` : ''}
      </p>
      {m.motivo === 'matricula_inexistente' && (
        <p className="mt-1">
          A matrícula digitada não existe no cadastro e não é exibida.{' '}
          <Link to="/employees" className="underline">
            Buscar o funcionário
          </Link>
        </p>
      )}
      {m.motivo === 'cpf_nao_confere' && (
        <p className="mt-1">
          CPF cadastrado para a matrícula {m.matricula_informada}: <span className="font-mono">{e.cpf_cadastrado ? cpf(e.cpf_cadastrado) : 'não encontrado'}</span>
        </p>
      )}
      {m.motivo === 'senha_incorreta' && (
        <p className="mt-1">
          Matrícula {m.matricula_informada}. Senha atual gravada em {e.senha_gravada_em ? dia(e.senha_gravada_em) : 'data desconhecida'}.
        </p>
      )}
      {recusado && (e.recusas_15min ?? 0) > 1 && <p className="mt-1">{e.recusas_15min} recusas deste celular nos 15 minutos anteriores (com 5, as próximas tentativas são bloqueadas).</p>}
    </div>
  );
}

export function LinhaDoTempo({ itens }: { itens: ItemConversa[] }) {
  if (itens.length === 0) return <p className="text-sm text-ink-muted">Nenhuma mensagem nesse intervalo.</p>;
  return (
    <div className="space-y-2.5">
      {itens.map((m, i) => {
        if (m.tipo === 'login') return <Login key={i} m={m} />;
        const dele = m.tipo === 'recebida';
        const recebido = dele ? textoRecebido(m) : null;
        const apagado = dele ? recebido!.apagado : !m.texto;
        return (
          <div key={i} className={clsx('flex', dele ? 'justify-start' : 'justify-end')}>
            <div className={clsx('max-w-[85%] rounded-xl px-3 py-2 text-sm', dele ? 'bg-slate-100 text-ink' : 'bg-brand-50 text-ink')}>
              <p className="mb-0.5 text-[11px] font-medium text-ink-muted">
                {dele ? 'Colaborador' : 'Sayuri'} · {hora(m.quando)}
              </p>
              {!dele && m.documento && (
                <p className="mb-1 inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-xs font-medium text-green-700">
                  <FileText className="h-3.5 w-3.5" />
                  Holerite em PDF{m.mes && m.ano ? ` · ${String(m.mes).padStart(2, '0')}/${m.ano}` : ''}
                </p>
              )}
              <p className={clsx('whitespace-pre-wrap break-words', apagado && 'italic text-ink-muted')}>
                {dele ? recebido!.texto : m.texto ?? (m.expirado ? '(texto expirado)' : '(sem texto)')}
              </p>
              {!dele && (
                <p className="mt-1 text-right">
                  <Entrega m={m} />
                </p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
