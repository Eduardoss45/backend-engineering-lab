# Circuit Breaker

Implementação isolada do padrão **Circuit Breaker** em TypeScript puro, sem dependências externas.

O objetivo é interromper temporariamente chamadas a uma operação que apresenta falhas consecutivas e permitir sua recuperação de forma controlada, evitando cascata de falhas e desperdício de recursos.

A especificação completa do desafio está em [TODO.md](./TODO.md).

---

## Problema

Sistemas backend frequentemente dependem de serviços externos ou componentes que podem apresentar:

- Indisponibilidade
- Latência elevada
- Falhas recorrentes

Continuar chamando um componente degradado amplifica o impacto da falha, consome recursos desnecessariamente e pode comprometer a disponibilidade de outros componentes do sistema.

O **Circuit Breaker** atua como um protetor: após um número configurável de falhas consecutivas, ele “abre” o circuito e rejeita novas chamadas por um período. Depois, permite um número limitado de sondagens para verificar se o componente se recuperou.

---

## Estados

| Estado      | Comportamento                                                                     |
| ----------- | --------------------------------------------------------------------------------- |
| `CLOSED`    | Estado normal. Executa as operações e conta falhas consecutivas.                  |
| `OPEN`      | Rejeita chamadas imediatamente. Aguarda o `resetTimeout` para permitir sondagens. |
| `HALF_OPEN` | Permite no máximo `halfOpenMaxCalls` operações simultâneas de sondagem.           |

### Transições

```

CLOSED ──(falhas ≥ failureThreshold)──► OPEN
OPEN ──(resetTimeout expirado)──────► HALF_OPEN
HALF_OPEN ──(sondagem com sucesso)────► CLOSED
HALF_OPEN ──(sondagem com falha)──────► OPEN

```

---

## API

### Tipos

```ts
export type CircuitBreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitBreakerOptions {
  failureThreshold: number; // Falhas consecutivas para abrir o circuito
  resetTimeout: number; // Tempo (ms) que o circuito permanece OPEN
  halfOpenMaxCalls: number; // Máximo de sondagens simultâneas em HALF_OPEN
  shouldCountFailure?: (error: unknown) => boolean; // Predicado opcional
}
```

### Classe

```ts
class CircuitBreaker {
  constructor(options: CircuitBreakerOptions);

  execute<T>(operation: () => Promise<T>): Promise<T>;
  getState(): CircuitBreakerState;
}
```

### Exemplo de uso

```ts
import { CircuitBreaker } from './src/circuit-breaker.js';

const breaker = new CircuitBreaker({
  failureThreshold: 3,
  resetTimeout: 5000,
  halfOpenMaxCalls: 2,
  shouldCountFailure: error => {
    // Não conta erros de validação como falha do serviço
    return !(error instanceof ValidationError);
  },
});

async function callExternalService() {
  return breaker.execute(async () => {
    const response = await fetch('https://api.example.com/data');
    if (!response.ok) throw new Error('Service unavailable');
    return response.json();
  });
}
```

Quando o circuito está `OPEN`, a chamada é rejeitada com `CircuitBreakerOpenError` **sem** executar a operação.

---

## Decisões de design

### Controle de concorrência com _generation_

Operações assíncronas podem terminar em ordem diferente daquela em que foram iniciadas. Para evitar que uma operação antiga altere o estado de uma geração posterior, a implementação usa um contador de **generation**:

- Cada transição relevante (`OPEN` ou fechamento do circuito) incrementa a generation.
- Resultados de operações de uma generation anterior são ignorados para efeitos de estado e contadores.

### Relógio monotônico

O tempo de recuperação (`resetTimeout`) é medido com `performance.now()`, evitando problemas de ajuste de relógio de sistema.

### Escopo deliberadamente restrito

A implementação **não** inclui:

- Retry / backoff
- Timeout / cancelamento
- Fallback
- Persistência de estado
- Coordenação distribuída

O estado é local à instância do `CircuitBreaker`.

---

## Trade-offs e limitações

| Aspecto                | Decisão                                | Implicação                                     |
| ---------------------- | -------------------------------------- | ---------------------------------------------- |
| Estado                 | Local à instância                      | Não é adequado sozinho para múltiplas réplicas |
| Concorrência           | Generation + contadores por generation | Correto sob concorrência, mas sem locks        |
| Sondagens em HALF_OPEN | Limite simultâneo (`halfOpenMaxCalls`) | Evita sobrecarga durante a recuperação         |
| `shouldCountFailure`   | Predicado opcional                     | Permite ignorar erros de negócio/validação     |
| Dependências           | Zero dependências externas             | Implementação leve e fácil de inspecionar      |

---

## Estrutura do projeto

```
01-circuit-breaker/
├── src/
│   ├── circuit-breaker.ts          # Implementação principal
│   ├── circuit-breaker.types.ts    # Tipos e interface de opções
│   └── errors/
│       └── circuit-breaker-open.error.ts
├── tests/
│   └── circuit-breaker.test.ts
├── package.json
├── README.md                       # Este arquivo
└── TODO.md                         # Especificação completa do desafio
```

---

## Como executar

Na raiz do repositório:

```bash
npm install
```

Dentro desta pasta:

```bash
cd 01-circuit-breaker
npm test          # executa os testes uma vez
npm run test:watch # modo watch
```

Os testes cobrem:

- Validação de configuração
- Transições de estado (`CLOSED`, `OPEN`, `HALF_OPEN`)
- Comportamento sob concorrência
- Controle determinístico de tempo (relógio simulado)
- Casos de borda (operações antigas, falhas não contabilizáveis, `resetTimeout = 0`, etc.)

---

## Referências

- Michael Nygard — _Release It!_ (padrão original)
- [Martin Fowler — Circuit Breaker](https://martinfowler.com/bliki/CircuitBreaker.html)
- Especificação detalhada deste desafio: [TODO.md](./TODO.md)
