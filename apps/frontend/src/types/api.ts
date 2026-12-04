export interface HealthResponse {
  status: string;
  version: string;
  timestamp: string;
}

export interface AccessByEmployee {
  employeeId: string;
  employeeName: string;
  accessCount: number;
}

export interface DashboardSummary {
  totalEmployeesLogged: number;
  totalAccesses: number;
  accessesByEmployee: AccessByEmployee[];
}

// Funcionários que já se logaram em outro sistema — pag_funcionario_acesso JOIN pag_funcionario
export interface Employee {
  id: string;          // matrícula
  name: string;
  email?: string | null;
  department?: string | null;
  phone?: string | null;
  lastContactAt?: string | null;
}

export interface HollerithLinha {
  codigo: number;
  descricao: string;
  quantidade: string;
  vencimento: number | null;
  desconto: number | null;
}

export interface HollerithData {
  matricula: string;
  nome: string;
  cpf: string;
  empresa: string;
  cnpjEmpresa: string;
  local: string;
  secao: string;
  cargo: string;
  admissao: string;
  pis: string;
  salario: number | null;
  mes: number;
  ano: number;
  linhas: HollerithLinha[];
  totalVencimentos: number;
  totalDescontos: number;
  liquido: number;
}

export interface AlteracaoCargo {
  data: string;
  cargo: string;
  motivo: string | null;
  cboEsocial: string | null;
}

export interface AlteracaoSalarial {
  data: string;
  salario: number;
  indice: number | null;
  motivo: string | null;
}

export interface Ferias {
  periodoAquisitivo: string;
  periodoGozo: string | null;
  diasGozo: number | null;
  diasAbono: number | null;
  diasLicenca: number | null;
}

export interface Afastamento {
  periodo: string;
  afastamento: string | null;
  qtdDias: number | null;
}

export interface FichaRegistro {
  empresa: string;
  cnpjEmpresa: string | null;
  enderecoEmpresa: string | null;
  bairroEmpresa: string | null;
  municipioEmpresa: string | null;
  ufEmpresa: string | null;
  cnaeEmpresa: string | null;
  matricula: string;
  nome: string;
  cpf: string | null;
  pis: string | null;
  nascimento: string | null;
  sexo: string | null;
  estadoCivil: string | null;
  nacionalidade: string | null;
  nomeMae: string | null;
  nomePai: string | null;
  grauInstrucao: string | null;
  endereco: string | null;
  bairro: string | null;
  cep: string | null;
  municipio: string | null;
  uf: string | null;
  rg: string | null;
  rgOrgao: string | null;
  rgExpedicao: string | null;
  rgUf: string | null;
  ctps: string | null;
  ctpsSerie: string | null;
  ctpsExpedicao: string | null;
  ctpsUf: string | null;
  cargo: string | null;
  cboEsocial: string | null;
  departamento: string | null;
  setor: string | null;
  admissao: string | null;
  desligamento: string | null;
  salarioAtual: number | null;
  horasMensais: string | null;
  sindicato: string | null;
  formaRemuneracao: string | null;
  emailContato: string | null;
  celular: string | null;
  alteracoesCargo: AlteracaoCargo[];
  alteracoesSalariais: AlteracaoSalarial[];
  ferias: Ferias[];
  afastamentos: Afastamento[];
}

export interface LogEntry {
  id: string;
  level: string;
  message: string;
  source?: string | null;
  createdAt: string;
}

export interface Integracao {
  id: number;
  endpoint: string;
  tabela: string;
  acao?: string | null;
  origem?: string | null;
  quantidadeRegistros?: number | null;
  situacao: 'em_andamento' | 'sucesso' | 'erro';
  mensagemErro?: string | null;
  dataInicio: string;
  dataFim?: string | null;
}

// --- Logs Internos do Ambiente ---

export interface ContainerHealth {
  alias: string;
  matcher: string;
  name?: string | null;
  id?: string | null;
  found: boolean;
  status: string;        // running | exited | restarting | not_found | ...
  restartCount: number;
  oomKilled: boolean;
  exitCode: number;
  startedAt?: string | null;
  image?: string | null;
}

export interface Incident {
  timestamp?: string | null;
  container: string;
  type: 'restart' | 'oom' | 'exit' | 'log';
  severity: 'warning' | 'error' | 'critical';
  message: string;
  detail?: string | null;
}

export interface AmbienteOverview {
  available: boolean;
  message?: string | null;
  windowHours: number;
  containers: ContainerHealth[];
  incidents: Incident[];
}

export type PodeEnviar = 'sim' | 'limitado' | 'bloqueado' | 'desconhecido';

export interface MetaProblema {
  entidade: string;
  codigo: number;
  mensagem: string;
  oQueFazer?: string | null;
}

export interface MetaAmbiente {
  ambiente: 'producao' | 'homolog';
  podeEnviar: PodeEnviar;
  numero?: {
    telefone?: string | null;
    nomeExibicao?: string | null;
    situacaoNome?: string | null;
    conexao?: string | null;
    qualidade?: string | null;
    limite?: string | null;
  } | null;
  conta?: { nome?: string | null; verificacaoEmpresa?: string | null; revisaoConta?: string | null } | null;
  problemas: MetaProblema[];
  appInscrito?: boolean | null;
  webhook?: { app?: string | null; numero?: string | null } | null;
  erroConsulta?: string | null;
}

export interface OperacaoN8n {
  fluxoAtivo?: boolean | null;
  ultimaExecucao?: string | null;
  errosUltimas24h?: number | null;
  erroConsulta?: string | null;
}

export interface MetaSaude {
  configurado: boolean;
  api: { respondeu: boolean; duracaoMs?: number | null; mensagem?: string | null };
  ambientes: MetaAmbiente[];
  operacao: OperacaoN8n;
}

export interface LogLine {
  timestamp?: string | null;
  stream: 'stdout' | 'stderr';
  text: string;
}

export interface ContainerLogs {
  available: boolean;
  message?: string | null;
  container: string;
  lines: LogLine[];
}

export interface TrocaNumero {
  id: number;
  matricula: string;
  nome: string | null;
  celularAntigo: string;
  celularNovo: string;
  criadoEm: string;
}

export type AmbienteSayuri = 'producao' | 'homolog';

export interface SayuriResposta<T> {
  disponivel: boolean;
  mensagem?: string | null;
  dados?: T | null;
}

export interface SessaoSayuri {
  celular: string;
  inicio: string;
  fim: string;
  mensagens: number;
  matricula?: string | null;
  nome?: string | null;
  setor: string;
  login_recusado: boolean;
  ultimo_motivo?: string | null;
  falha_entrega: boolean;
  holerites: number;
}

export interface ItemConversa {
  quando: string;
  tipo: 'recebida' | 'enviada' | 'login';
  texto?: string | null;
  etapa?: 'login' | 'agente' | null;
  rotulo?: 'matricula' | 'cpf' | 'senha' | 'outro' | null;
  midia?: string | null;
  expirado?: boolean;
  documento?: boolean;
  mes?: number | null;
  ano?: number | null;
  situacao?: 'enviada' | 'entregue' | 'lida' | 'falhou' | null;
  erro_codigo?: number | null;
  erro_titulo?: string | null;
  resultado?: string | null;
  motivo?: string | null;
  matricula_informada?: string | null;
  esperado?: { cpf_cadastrado?: string; senha_gravada_em?: string; recusas_15min?: number } | null;
}

export interface EventoConta {
  quando: string;
  campo?: string | null;
  waba?: string | null;
  evento?: string | null;
  valor?: unknown;
}

export interface PerfilSayuri {
  recado?: string | null;
  descricao?: string | null;
  endereco?: string | null;
  email?: string | null;
  sites: string[];
  categoria?: string | null;
  fotoUrl?: string | null;
  numero?: string | null;
  nomeExibicao?: string | null;
  situacaoNome?: string | null;
}

export type AlteracaoPerfil = Partial<{ recado: string; descricao: string; endereco: string; email: string; sites: string[]; categoria: string }>;

export interface ResultadoPerfil {
  ok: boolean;
  mensagem?: string | null;
  perfil?: PerfilSayuri | null;
  historicoGravado: boolean;
}

export interface ItemHistoricoPerfil {
  quando: string;
  usuario: string;
  ambiente: AmbienteSayuri;
  campo: string;
  anterior?: string | null;
  novo?: string | null;
}

export interface AcessoSayuri {
  matricula: string;
  nome?: string | null;
  setor: string;
  celular?: string | null;
  primeiro_acesso?: string | null;
  ultimo_acesso?: string | null;
  conversas: number;
  holerites: number;
  ativo: boolean;
}

export interface RelatorioSayuri {
  adocao: { atendidos: number; novos: number; acumulado: number; ativos_folha: number };
  uso: { sessoes: number; mensagens: number; holerites: number; hora_pico?: number | null; dia_pico?: { dia: string; pessoas: number } | null };
  login: { tentativas: number; sucesso: number; recusadas: number; bloqueadas: number; outras?: number; nao_conseguiram: number; por_motivo: Record<string, number> };
  entrega: { enviadas: number; entregues: number; falhas: number };
  mensal: { mes: string; atendidos: number; mensagens: number; holerites: number; tentativas: number; sucesso: number }[];
  por_setor: { setor: string; atendidos: number; sessoes: number; holerites: number; logins_recusados: number }[];
  setores: string[];
}
