# OS Service — Orquestrador do Saga (FIAP Tech Challenge · Fase 4)

Microsserviço NestJS que é o **dono da Ordem de Serviço (OS)** e o **orquestrador central**
do Saga de uma oficina mecânica. Mantém o estado da saga (a própria OS), emite **comandos**
para os participantes (Billing, Execution) e reage aos **eventos** deles, decidindo o próximo
passo ou disparando **compensação** (rollback).

> Contrato de mensageria: `src/shared/messaging/contracts.ts`
> · Tipos de mensagem: [`../contracts/messaging-contracts.ts`](../contracts/messaging-contracts.ts)
> (copiados em `src/shared/messaging/contracts.ts`).

## Por que este serviço é o orquestrador (Saga ORQUESTRADO)

A Fase 4 adota **Saga orquestrado** (e não coreografado). Justificativa:

- **A OS já é uma state machine natural** herdada da Fase 2/3 (`Received → InDiagnosis →
  AwaitingApproval → InExecution → Finalized → Delivered`). O orquestrador reusa esse desenho
  e só acrescenta o estado terminal `Failed` e os campos de saga (`quoteId`, `paymentId`,
  `amountCents`, `failureReason`).
- **Rollback distribuído rastreável num ponto só.** Toda a lógica de compensação vive no
  `SagaOrchestratorService` — fácil de auditar, testar e demonstrar. Num modelo coreografado
  ela ficaria espalhada por três serviços.
- **Participantes burros e idempotentes.** Billing e Execution recebem comando, executam e
  publicam resultado; não conhecem a saga inteira. Isso reduz acoplamento e facilita evoluir
  cada participante isolado.

Trade-off aceito: o orquestrador vira um ponto de coordenação central (mais responsabilidade
num serviço). Mitigado por idempotência por `messageId`, estado persistido em Postgres e
handlers pequenos.

## Como o orquestrador implementa a saga + compensação

O `SagaOrchestratorService` assina os eventos e aplica exatamente a tabela do contrato:

| Evento recebido            | Efeito na OS                            | Comando(s) publicado(s)                                  |
|----------------------------|-----------------------------------------|----------------------------------------------------------|
| `billing.quote.generated`  | → `AwaitingApproval` (guarda quoteId/amount) | —                                                  |
| `billing.quote.failed`     | → `Failed`                              | — (nada a compensar; etapa não concluiu)                 |
| `billing.payment.approved` | → `InExecution` (guarda paymentId)      | `execution.start.requested`                              |
| `billing.payment.failed`   | → volta a `AwaitingApproval`            | **compensa:** `billing.quote.cancelled.requested`        |
| `execution.started`        | marca `executionStartedAt` (idempotente) | —                                                       |
| `execution.completed`      | → `Finalized`                           | —                                                        |
| `execution.failed`         | → `Failed`                              | **compensa (ordem reversa):** `billing.payment.refund.requested` + `billing.quote.cancelled.requested` |

A saga é iniciada pelo `POST /service-orders`, que cria a OS em `Received` e publica
`billing.quote.requested`. O `POST /:id/approve` publica `billing.payment.requested`.

**Máquina de compensação** (declarada em `src/domain/saga/saga.ts`): cada etapa concluída tem
sua compensação inversa, executada em ordem reversa quando uma etapa posterior falha.

**Idempotência:** antes de aplicar qualquer efeito, o handler consulta a tabela
`ProcessedMessage` pelo `messageId`; se já processou, ignora. O `correlationId` do envelope
propaga para todos os logs.

## Arquitetura (Clean Arch / DDD)

```
src/
  domain/            # entidade ServiceOrder (state machine) + saga steps + enum
  application/
    ports/           # interfaces (repos, publisher, consumer) + tokens de DI
    use-cases/       # create, approve, reject, deliver, get, start-diagnosis
                     # saga-orchestrator.service.ts  ← o ORQUESTRADOR
  infrastructure/
    prisma/          # PrismaService + repositórios (ServiceOrder, ProcessedMessage)
    messaging/       # InMemoryMessaging (dev/testes) + SnsSqsMessaging (produção)
  modules/           # wiring NestJS (service-orders, saga, messaging, health)
  shared/
    messaging/       # contracts.ts (contrato compartilhado) + factory + portas
    errors/ logging/ http/
prisma/schema.prisma # ServiceOrder + ServiceOrderItem + ProcessedMessage (só deste serviço)
features/            # BDD Cucumber (saga feliz + compensação)
k8s/                 # namespace, configmap, secret, deployment+service, hpa
```

## Mensageria — dois drivers, zero AWS nos testes

Selecionável por `MESSAGING_DRIVER`:

- `inmemory` (default): event bus em memória. A mesma instância publica e entrega.
  Usado em dev e em **todos os testes** (unit + BDD) — nenhuma dependência de AWS.
- `awssqs`: publica em **SNS** (um topic, roteado por `MessageAttribute type`) e consome de
  uma **SQS** por polling, com endpoint configurável (LocalStack em dev, AWS em prod).

O código de produção é agnóstico ao driver: a troca é só de configuração, sem branches de mock.

## Como rodar

### Local com Docker Compose (Postgres + LocalStack)

```bash
cp .env.example .env
docker compose up --build
# API:      http://localhost:3000
# Swagger:  http://localhost:3000/docs
# Health:   http://localhost:3000/health
```

### Local sem Docker

```bash
npm install
npx prisma generate
# suba um Postgres e ajuste DATABASE_URL, então:
npx prisma migrate deploy
npm run start:dev
```

## Endpoints (REST)

| Método | Rota                               | Descrição                                             |
|--------|------------------------------------|-------------------------------------------------------|
| POST   | `/service-orders`                  | Cria OS (Received) e **inicia a saga** (quote.requested) |
| POST   | `/service-orders/:id/start-diagnosis` | → InDiagnosis                                      |
| POST   | `/service-orders/:id/approve`      | Aprova orçamento → publica `payment.requested`        |
| POST   | `/service-orders/:id/reject`       | Rejeita → volta a InDiagnosis                         |
| POST   | `/service-orders/:id/deliver`      | Entrega → Delivered                                   |
| GET    | `/service-orders/:id`              | Detalhe da OS                                         |
| GET    | `/service-orders/:id/status`       | Status público (estado da saga)                       |
| GET    | `/health`                          | Health check (DB + memória) via `@nestjs/terminus`    |

Swagger em `/docs`. Postman collection em [`postman/`](./postman).

## Testes

```bash
npm test -- --coverage   # unit (Jest) — threshold 80% em stmts/lines/funcs/branches
npm run test:bdd         # BDD (Cucumber): saga feliz + compensação de pagamento
```

Os testes usam repositórios e mensageria em memória, então rodam sem Postgres e sem AWS.

## CI/CD e deploy

- `.github/workflows/ci.yml`: install → lint → test (coverage) → **SonarQube** → docker build.
- `sonar-project.properties` na raiz.
- `Dockerfile` multi-stage (Node 20) com `HEALTHCHECK` em `/health`.
- Manifestos Kubernetes em `k8s/` (namespace, configmap, secret, deployment+service, hpa).
