# Backend Engineering Lab

Repositório de implementações isoladas, testáveis e documentadas de padrões e técnicas de engenharia backend e sistemas distribuídos.

## Objetivo

- Demonstrar conhecimento prático de padrões e mecanismos de engenharia.
- Servir como referência técnica para consulta e estudo.
- Facilitar a produção de conteúdo técnico.
- Relacionar implementações isoladas às suas aplicações em projetos reais.

## Stack

- **Linguagem:** TypeScript (modo estrito)
- **Runtime:** Node.js
- **Testes:** Vitest

## Estrutura das Implementações

Cada implementação possui:

- Código-fonte organizado por responsabilidade.
- README com problema, contexto, abordagem, trade-offs e instruções de execução.
- Testes automatizados cobrindo cenários normais, limites e falhas.
- Instrumentação básica para observabilidade, quando aplicável.

## Padrões Implementados

| #   | Padrão                               | Status    | Pasta                                        |
| --- | ------------------------------------ | --------- | -------------------------------------------- |
| 01  | Circuit Breaker                      | Concluído | [`01-circuit-breaker`](./01-circuit-breaker) |
| 02  | Retry + Exponential Backoff + Jitter | Pendente  | `02-retry-backoff`                           |
| 03  | Outbox Pattern                       | Pendente  | `03-outbox-pattern`                          |
| 04  | Bulkhead Pattern                     | Pendente  | `04-bulkhead`                                |
| 05  | Timeout + Cancellation               | Pendente  | `05-timeout-cancellation`                    |

### Prioridade Média

- Rate Limiting (Token Bucket / Sliding Window)
- Idempotência (Idempotency Keys)
- Dead Letter Queue + Reprocessamento
- Cache-Aside

## Critérios de Qualidade

Uma implementação é considerada concluída quando apresenta:

- Comportamento correto, incluindo tratamento de casos-limite.
- Testes determinísticos e reproduzíveis.
- Comportamento previsível diante de falhas.
- Observabilidade suficiente para compreender decisões e transições.
- Documentação dos trade-offs, limitações e cenários de aplicação.

## Mapa de Implementação (Projetos Reais)

| Técnica | Projetos | Observação |
| ------- | -------- | ---------- |
| Circuit Breaker | Gateway Failover API (aplicável) | Proteção contra chamadas recorrentes a gateways indisponíveis, complementando o fallback |
| Processamento Assíncrono | Doc Flow, Task Manager, Order Processing Patterns | RabbitMQ / Celery |
| Rate Limiting + Antiabuso | LinkSwift | IP + anonymousClientId |
| Cache-Aside | gRPC Playground, LinkSwift | Redis + PostgreSQL |
| Mensageria / Eventos | Order Processing Patterns, Task Manager, Doc Flow | RabbitMQ e Kafka |
| DLQ / Tratamento de Falhas | Order Processing Patterns | Implementação existente |
| Idempotência | Order Processing Patterns | Controle de duplicidade nos consumidores |

## Como executar

Instalar as dependências na raiz:

```bash
npm install
```

Executar os testes de uma implementação específica:

```bash
cd 01-circuit-breaker
npm test
```
