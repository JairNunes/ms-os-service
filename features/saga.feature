# language: pt
Funcionalidade: Saga da Ordem de Serviço orquestrada pelo OS Service
  Como orquestrador da oficina
  Quero conduzir a saga ponta-a-ponta e compensar em caso de falha
  Para manter o estado da OS consistente sem acessar o banco de outro serviço

  Contexto:
    Dado que a mensageria em memória está ativa
    E que o orquestrador está escutando os eventos

  Cenário: Fluxo feliz do início à entrega
    Quando eu crio uma ordem de serviço para o veículo "ABC1D23"
    Então um comando "billing.quote.requested" deve ter sido publicado
    E a ordem deve estar no status "Received"

    Quando o Billing responde com "billing.quote.generated" no valor de 25000 centavos
    Então a ordem deve estar no status "AwaitingApproval"

    Quando o cliente aprova o orçamento
    Então um comando "billing.payment.requested" deve ter sido publicado

    Quando o Billing responde com "billing.payment.approved"
    Então a ordem deve estar no status "InExecution"
    E um comando "execution.start.requested" deve ter sido publicado

    Quando o Execution responde com "execution.completed"
    Então a ordem deve estar no status "Finalized"

    Quando o cliente retira o veículo
    Então a ordem deve estar no status "Delivered"

  Cenário: Compensação quando o pagamento falha
    Quando eu crio uma ordem de serviço para o veículo "XYZ9K88"
    E o Billing responde com "billing.quote.generated" no valor de 30000 centavos
    E o cliente aprova o orçamento
    E o Billing responde com "billing.payment.failed"
    Então um comando de compensação "billing.quote.cancelled.requested" deve ter sido publicado
    E a ordem deve estar no status "AwaitingApproval"
