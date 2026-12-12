# ms-os-service

Saga orchestrator for an auto repair shop: it owns the service order, sends commands to the billing and execution services over SNS/SQS, and issues compensating commands when a step fails.

[![CI](https://github.com/JairNunes/ms-os-service/actions/workflows/ci.yml/badge.svg)](https://github.com/JairNunes/ms-os-service/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green?style=flat-square)](LICENSE)
![NestJS](https://img.shields.io/badge/NestJS-10-E0234E?style=flat-square&logo=nestjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![AWS SNS and SQS](https://img.shields.io/badge/AWS-SNS%20%2B%20SQS-FF9900?style=flat-square)

## What this project shows

- **The whole saga is decided in one class.** [`saga-orchestrator.service.ts`](src/application/use-cases/saga-orchestrator.service.ts) subscribes to seven participant events. For each one it moves the order and publishes the next command or the compensation.
- **The order lifecycle is a state machine in a plain class.** [`service-order.entity.ts`](src/domain/service-orders/service-order.entity.ts) imports no framework. Its transition methods check the current status and throw a domain error on an invalid move.
- **Consumers are idempotent.** Each handler looks up the `messageId` in the `ProcessedMessage` table ([`schema.prisma`](prisma/schema.prisma)) before it acts and records it after. [`saga-orchestrator.service.spec.ts`](src/application/use-cases/saga-orchestrator.service.spec.ts) covers a duplicate delivery.
- **Messaging sits behind a port.** Use cases depend on [`message-publisher.port.ts`](src/shared/messaging/message-publisher.port.ts). [`messaging.module.ts`](src/modules/saga/messaging.module.ts) picks the [in-memory](src/infrastructure/messaging/in-memory-messaging.ts) or the [SNS/SQS](src/infrastructure/messaging/sns-sqs-messaging.ts) adapter from `MESSAGING_DRIVER`.
- **The saga is specified in Gherkin.** [`features/saga.feature`](features/saga.feature) runs the happy path and the payment-failure compensation with no database and no AWS.

## Architecture

Service order states, from [`service-order.entity.ts`](src/domain/service-orders/service-order.entity.ts):

```mermaid
stateDiagram-v2
    [*] --> Received: POST /service-orders
    Received --> InDiagnosis: start-diagnosis
    Received --> AwaitingApproval: billing.quote.generated
    InDiagnosis --> AwaitingApproval: billing.quote.generated
    AwaitingApproval --> InDiagnosis: reject
    AwaitingApproval --> AwaitingApproval: billing.payment.failed
    AwaitingApproval --> InExecution: billing.payment.approved
    InExecution --> Finalized: execution.completed
    Finalized --> Delivered: deliver
    Received --> Failed: billing.quote.failed
    InExecution --> Failed: execution.failed
    Delivered --> [*]
    Failed --> [*]
```

Saga messages, with the names from [`contracts.ts`](src/shared/messaging/contracts.ts). Solid arrows are HTTP calls and commands. Dashed arrows are events.

```mermaid
sequenceDiagram
    actor Client
    participant OS as ms-os-service
    participant Billing as ms-billing-service
    participant Exec as ms-execution-service
    Client->>OS: POST /service-orders
    OS->>Billing: billing.quote.requested
    Billing-->>OS: billing.quote.generated
    Note over OS: AwaitingApproval
    Client->>OS: POST /service-orders/{id}/approve
    OS->>Billing: billing.payment.requested
    alt payment approved
        Billing-->>OS: billing.payment.approved
        Note over OS: InExecution
        OS->>Exec: execution.start.requested
        Exec-->>OS: execution.started
        alt job completes
            Exec-->>OS: execution.completed
            Note over OS: Finalized
        else job fails
            Exec-->>OS: execution.failed
            OS->>Billing: billing.payment.refund.requested
            OS->>Billing: billing.quote.cancelled.requested
            Note over OS: Failed
        end
    else payment failed
        Billing-->>OS: billing.payment.failed
        OS->>Billing: billing.quote.cancelled.requested
        Note over OS: AwaitingApproval
    end
```

- The order id is the `sagaId`. Every message uses one envelope: `messageId`, `sagaId`, `correlationId`, `type`, `occurredAt`, `source`, `payload`. The `x-correlation-id` request header travels in it.
- `billing.quote.failed` moves the order to `Failed` with nothing to compensate. `fail()` has no status guard, so `Failed` is reachable from any state.
- With `MESSAGING_DRIVER=awssqs` the service publishes commands to one SNS topic, with `type` and `source` message attributes, and long-polls one SQS queue for events. It deletes a message only after the handler returns without error.

## Tech stack

- Node.js 20, TypeScript 5, NestJS 10, PostgreSQL 16 with Prisma 5
- AWS SNS and SQS through AWS SDK v3, LocalStack 3 in `docker-compose.yml`
- REST with class-validator, Swagger UI at `/docs`, health check with `@nestjs/terminus` at `/health`
- Jest 29 and Cucumber 10 for tests; Docker multi-stage image, Kubernetes manifests, GitHub Actions, SonarQube project file

## Run it locally

```bash
# Option A: everything in containers
docker compose up --build

# Option B: database in a container, app with hot reload
cp .env.example .env
docker compose up -d postgres
npm install
npm run prisma:generate
npm run prisma:migrate
npm run start:dev
```

Either way the API listens on `http://localhost:3000` (Swagger at `/docs`, health at `/health`), with PostgreSQL on port 5432 and `MESSAGING_DRIVER=inmemory`. Option A also starts LocalStack on port 4566 and applies the Prisma migrations inside the container. A Postman collection for the routes is in [`postman/`](postman), and the configuration is listed in [`.env.example`](.env.example).

**Running the whole saga.** In `inmemory` mode the bus lives inside this process, so an order created here stays in `Received`: no participant answers. No compose file starts the three services together, and each repository's compose brings its own LocalStack on port 4566. To run the flow end to end, set `MESSAGING_DRIVER=awssqs` in all three, point them at one LocalStack or AWS account, and create the wiring by hand: topic `saga-commands` delivers to queues `billing-commands` and `execution-commands`; topics `billing-events` and `execution-events` deliver to queue `os-events`. The names are the defaults in each `.env.example`.

## Tests

```bash
npm run lint        # ESLint with --fix
npm test            # unit tests (Jest)
npm run test:cov    # unit tests with coverage, fails under 80%
npm run test:bdd    # Cucumber scenarios
```

- **Unit:** entity transitions, use cases, every orchestrator handler (duplicate messages and unknown orders included), the in-memory bus and the envelope factory.
- **BDD:** two scenarios in [`features/saga.feature`](features/saga.feature): the happy path from creation to delivery, and the compensation when the payment fails. The Gherkin text is in Portuguese.
- Both suites use in-memory repositories ([`test-fakes.ts`](src/application/use-cases/test-fakes.ts)) and the in-memory bus. The 80% threshold in [`package.json`](package.json) covers the domain, application and in-memory messaging code. The Prisma repositories and the SNS/SQS adapter have no automated tests.

## Project structure

```
src/
  domain/                  # ServiceOrder entity and status enum
  application/             # ports (repository interfaces, DI tokens) and use cases, saga orchestrator included
  infrastructure/          # Prisma repositories, in-memory and SNS/SQS messaging adapters
  modules/                 # NestJS wiring: service-orders, saga, health
  shared/                  # message contracts, envelope factory, errors, HTTP filter
prisma/                    # schema and migration
features/                  # Gherkin feature and step definitions
k8s/                       # namespace, configmap, secret, deployment with service, HPA
postman/                   # Postman collection
```

## Design decisions and trade-offs

- **Orchestration over choreography.** The service order already had a linear lifecycle, so one service holds the saga state and every compensation rule. Participants only run commands and report results. Cost: the orchestrator is a single point of coordination, and nothing moves while it is down.
- **Idempotent consumers.** SQS delivers at least once, so handlers dedupe by `messageId`. Cost: the lookup, the order update and the dedupe record are separate writes, not one transaction. The status guards in the entity catch most replays that slip through.
- **Compensations as explicit commands.** A failed payment cancels the quote. A failed execution refunds the payment, then cancels the quote. Cost: the order is marked `Failed` without waiting for `billing.payment.refunded`, and `execution.cancel.requested` is in the contract but never sent.
- **In-memory versus SNS/SQS adapter.** One port ([`message-publisher.port.ts`](src/shared/messaging/message-publisher.port.ts)) has both, selected in [`messaging.module.ts`](src/modules/saga/messaging.module.ts), so tests need no AWS. Cost: the in-memory bus delivers in process, so it does not reproduce redelivery or visibility timeouts.
- **Database per service.** The schema stores a customer document, an email and a vehicle snapshot instead of keys into other services ([`schema.prisma`](prisma/schema.prisma)). Cost: data is copied into message payloads, and there are no cross-service queries.

**Limits.** The message contracts are one file copied into each of the three repositories, not a shared package. There is no outbox: the order is saved and the command is published in two steps. The repository defines no topic, queue, dead-letter queue or retry policy. Re-quoting after a rejection or a failed payment is not implemented. The REST API has no authentication. There is no deployment pipeline.

## CI/CD

[`ci.yml`](.github/workflows/ci.yml) runs on push and pull request: install, lint, unit tests with coverage, BDD with Cucumber, build, Docker image build. The SonarQube scan step runs only when the `SONAR_TOKEN` and `SONAR_HOST_URL` repository secrets are configured ([`sonar-project.properties`](sonar-project.properties)). There is no deploy step. The manifests in [`k8s/`](k8s) are examples to apply by hand. [`k8s/secret.yaml`](k8s/secret.yaml) holds placeholders, not real credentials, and the image in the deployment is a template variable.

## Related repositories

- [ms-billing-service](https://github.com/JairNunes/ms-billing-service): participant. Quotes and Mercado Pago payments, PostgreSQL.
- [ms-execution-service](https://github.com/JairNunes/ms-execution-service): participant. Repair job with its own state machine, MongoDB.
- The three services share no code. Each keeps its own copy of [`src/shared/messaging/contracts.ts`](src/shared/messaging/contracts.ts).

## Context

Started as a capstone project for a postgraduate program in software architecture (FIAP, 2026). I keep it public as a sample of how I design and build.

## License

MIT. See [LICENSE](LICENSE).
