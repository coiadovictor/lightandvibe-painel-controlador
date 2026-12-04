# lightandvibe-painel-controlador

Monorepo do Painel Controlador — dashboard interno para acompanhamento de funcionários, acessos, conversas e logs.

## Stack

- **Frontend**: React 18 + Vite + TypeScript + Tailwind CSS
- **Backend**: ASP.NET Core 8 Web API + EF Core + Npgsql
- **Banco**: Supabase / Postgres (hospedado na mesma VPS Hostinger)
- **Deploy**: EasyPanel (na VPS Hostinger) — cada app é um service que builda direto do `Dockerfile` do repositório

## Estrutura

```
apps/
  frontend/   # SPA React (Vite + TS + Tailwind)
  backend/    # ASP.NET Core 8 Web API
infra/
  scripts/    # scripts utilitários de dev
.github/
  workflows/  # CI (build + test)
docker-compose.dev.yml   # ambiente de desenvolvimento local
```

## Setup local

### Pré-requisitos
- Node.js 20+
- .NET SDK 8.0+
- Docker + Docker Compose (opcional, só para `make dev`)

### Configuração das variáveis de ambiente

O backend conecta no **Supabase de homologação que roda na VPS Hostinger** — você não precisa subir Postgres local.

1. Copie os arquivos de exemplo:
   ```bash
   cp .env.example .env
   cp apps/backend/PainelControlador.Api/.env.example apps/backend/PainelControlador.Api/.env
   cp apps/frontend/.env.example apps/frontend/.env
   ```
2. Edite `apps/backend/PainelControlador.Api/.env` e preencha:
   - `<HOSTINGER_VPS_HOST>` → IP ou hostname da sua VPS
   - `<PORT>` → porta exposta do Postgres do Supabase (ex.: 5432 ou 54322)
   - `<POSTGRES_PASSWORD>` → senha do Postgres definida na instalação do Supabase

### Rodar

**Opção A — via Docker Compose (recomendado):**
```bash
make dev
```
Sobe frontend em `http://localhost:5173` e backend em `http://localhost:5080`.

**Opção B — sem Docker (2 terminais):**
```bash
# terminal 1
make dev-back

# terminal 2
make dev-front
```

### Health check
```bash
curl http://localhost:5080/api/health
```

## Build

```bash
make build       # builda os dois
make build-front # só frontend
make build-back  # só backend
make test        # roda testes do backend
```

## Deploy

Deploy é feito pelo **EasyPanel** na VPS. Cada app é configurado como um App separado apontando para este repositório:

- **App frontend**: build path = `apps/frontend`, Dockerfile = `apps/frontend/Dockerfile`, build arg `VITE_API_BASE_URL=/api`.
- **App backend**: build path = `apps/backend`, Dockerfile = `apps/backend/Dockerfile`, env vars:
  - `ASPNETCORE_ENVIRONMENT=Production`
  - `ConnectionStrings__Postgres=Host=<service-postgres-supabase>;Port=5432;Database=postgres;Username=postgres;Password=<senha>`
  - `Cors__AllowedOrigins=https://<dominio-do-frontend>`

Configuração detalhada (domínios, SSL, auto-deploy via webhook) fica a cargo do painel do EasyPanel.

## Endpoints da API

| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/health` | status + versão |
| GET | `/api/dashboard/summary` | métricas macro do dashboard |
| GET | `/api/employees` | lista de funcionários |
| GET | `/api/employees/{id}` | detalhes de funcionário |
| GET | `/api/ambiente/overview?hours=48` | saúde dos containers + linha do tempo de incidentes |
| GET | `/api/ambiente/logs?container={alias}&tail=300` | tail de log de um container monitorado |
| GET | `/api/meta/saude` | saúde da Sayuri na Meta (produção e homologação) e operação no n8n |
| GET | `/api/sayuri/conversas?ambiente=&de=&ate=` | conversas da Sayuri por sessão, com setor, login recusado, falha de entrega e holerites |
| GET | `/api/sayuri/mensagens?ambiente=&celular=&de=&ate=` | linha do tempo de uma conversa: mensagens, tentativas de login e situação de entrega |
| GET | `/api/sayuri/eventos-conta?ambiente=&limite=20` | eventos recentes da conta de WhatsApp na Meta |
| GET | `/api/sayuri/relatorio?ambiente=&de=&ate=&setor=` | indicadores do relatório gerencial (adoção, uso, login, entrega, evolução mensal, por setor), sem nomes |

Swagger disponível em `http://localhost:5080/swagger` em dev.

## Logs Internos do Ambiente

A página **Logs Internos do Ambiente** mostra, em linguagem clara para o time de
atendimento, a saúde dos containers do stack do chatbot (n8n, Postgres)
e uma linha do tempo (até 48h) com o que deu errado: quedas, reinícios, falta de
memória (OOM) e desconexões.

O backend lê a **Docker Engine API** via unix socket, **somente leitura** — nunca
inicia/para/reinicia containers. Para habilitar em produção (EasyPanel), no service
do **backend do painel**:

1. **Volume mount** (read-only): `/var/run/docker.sock:/var/run/docker.sock:ro`
2. **Env var** `MONITORED_CONTAINERS` (CSV `Alias=prefixo_do_servico`), ex.:
   `n8n=n8n_n8n,Postgres n8n=n8n_n8n-postgres`

A mudança é aditiva e afeta apenas o container do painel-backend — os demais
serviços não são tocados. Sem o socket montado, a página exibe um aviso amigável
e o restante do painel segue funcionando normalmente.

## Saúde da Meta

A página **Sayuri → Saúde da Meta** responde se a Sayuri consegue receber e responder
agora, para produção e para homologação. O backend consulta a Graph API da Meta
(somente leitura) e o banco do n8n, e devolve tudo em `GET /api/meta/saude`:

- se a API da Meta respondeu e em quanto tempo;
- por ambiente: número, nome de exibição, conexão, qualidade, limite, situação da
  empresa e da conta, se o app está inscrito, URLs de webhook e se pode enviar, com
  cada problema em português e o que fazer;
- operação no n8n: fluxo de produção ativo, última execução e erros em 24 horas.

A visão geral mostra uma faixa de aviso quando produção está bloqueada, quando a Meta
não responde, quando o fluxo está desativado ou quando o painel não consegue conferir.

Env vars (no service do backend):

- `Meta__Token`: token do usuário de sistema, gerado só para o painel. **Não commitar.**
  Meta Business Suite → Configurações → Usuários do sistema → `n8n-sayuri` → Gerar token,
  app `Sayuri RH`, permissões `whatsapp_business_management` e
  `whatsapp_business_messaging`, sem expiração.
- `Meta__GraphUrl` (opcional), `Meta__AppId`, `Meta__Producao__WabaId`,
  `Meta__Producao__PhoneNumberId`, `Meta__Homolog__WabaId`, `Meta__Homolog__PhoneNumberId`:
  valores no `.env.example`.
- `N8n__WorkflowProducaoId`: id do fluxo de produção no n8n.

Sem o token, a página abre e informa que a integração não está configurada; o resto do
painel segue normal. Falha de consulta nunca aparece como "pode enviar".
