# **Circuit Breaker — Especificação Técnica**

## **1. Contexto e Problema**

Sistemas backend frequentemente dependem de serviços externos ou componentes que podem apresentar indisponibilidade, latência elevada ou falhas recorrentes.

A continuidade de chamadas a um componente degradado pode ampliar o impacto da falha, consumir recursos desnecessariamente e comprometer a disponibilidade dos demais componentes do sistema.

O objetivo deste desafio é implementar um **Circuit Breaker** em TypeScript, sem dependências externas, capaz de interromper temporariamente chamadas a uma operação que apresenta falhas consecutivas e permitir sua recuperação por meio de chamadas controladas de sondagem.

A implementação deve garantir transições de estado consistentes, inclusive sob concorrência, sem incorporar responsabilidades de outros padrões, como Retry, Timeout ou Fallback.

## **2. Requisitos Funcionais**

### **2.1. Tipos e configuração**

Definir os seguintes tipos:

```
export type CircuitBreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitBreakerOptions {
  failureThreshold: number;
  resetTimeout: number;
  halfOpenMaxCalls: number;
  shouldCountFailure?: (error: unknown) => boolean;
}
```

A classe deve receber `CircuitBreakerOptions` no construtor.

| Propriedade          | Descrição                                                                                                                  |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `failureThreshold`   | Quantidade de falhas contabilizáveis consecutivas necessárias para abrir o circuito.                                       |
| `resetTimeout`       | Tempo, em milissegundos, que o circuito permanece aberto antes de permitir sondagens.                                      |
| `halfOpenMaxCalls`   | Quantidade máxima de operações simultâneas permitidas em `HALF_OPEN`.                                                      |
| `shouldCountFailure` | Predicado opcional que determina se uma falha deve incrementar o contador. Por padrão, todas as falhas são contabilizadas. |

### **2.2. Interface pública**

A classe deve expor os seguintes métodos:

```
constructor(options: CircuitBreakerOptions);

execute<T>(operation: () => Promise<T>): Promise<T>;

getState(): CircuitBreakerState;
```

`execute<T>`

Recebe uma operação assíncrona e retorna sua resolução ou rejeição original, respeitando o estado atual do circuito.

Regras:

- Deve rejeitar chamadas quando o circuito estiver `OPEN` e o período de recuperação ainda não tiver terminado.
- Deve permitir operações em `CLOSED`.
- Deve controlar a quantidade de operações simultâneas em `HALF_OPEN`.
- Deve propagar o resultado da operação quando houver sucesso.
- Deve propagar o erro original quando houver falha.
- Não deve executar a operação quando a chamada for bloqueada pelo circuito.

`getState`

Retorna o estado atual do circuito, sem modificá-lo.

### **2.3. Regras de estado**

**CLOSED**

Estado inicial e estado normal de operação.

- Permite a execução de operações.
- Uma operação bem-sucedida zera o contador de falhas consecutivas.
- Uma falha contabilizável incrementa o contador.
- Ao atingir `failureThreshold`, o circuito transita para `OPEN`.
- Falhas não contabilizáveis não incrementam o contador.

**OPEN**

Estado de bloqueio de chamadas.

- Rejeita novas chamadas imediatamente.
- Não executa a operação recebida.
- Registra o instante em que o circuito foi aberto.
- Após o período definido por `resetTimeout`, permite a transição para `HALF_OPEN`.
- A transição para `HALF_OPEN` deve ocorrer de forma controlada, evitando que chamadas concorrentes ultrapassem o limite de sondagens.

**HALF_OPEN**

Estado de recuperação do circuito.

- Permite no máximo `halfOpenMaxCalls` operações simultâneas de sondagem.
- Chamadas excedentes devem ser rejeitadas sem executar a operação.
- Uma sondagem bem-sucedida deve fechar o circuito e zerar o contador de falhas.
- Uma falha contabilizável deve reabrir o circuito e reiniciar o período de recuperação.
- Uma falha não contabilizável deve ser propagada sem ser tratada como evidência de falha do componente monitorado.
- Operações de sondagem em andamento devem ser tratadas de forma consistente quando outra sondagem provocar uma transição de estado.

## **3. Requisitos Não-Funcionais e Restrições**

### **3.1. Implementação**

- Utilizar TypeScript com tipagem estrita (`strict: true`).
- Utilizar Node.js como ambiente de execução.
- Não utilizar dependências externas na implementação do Circuit Breaker.
- Não exigir framework HTTP ou aplicação externa para executar os testes.
- Utilizar APIs nativas quando necessário.
- Não utilizar temporizadores reais como mecanismo obrigatório para controlar as transições de estado.

### **3.2. Concorrência e consistência**

- As operações assíncronas podem terminar em ordem diferente daquela em que foram iniciadas.
- O estado e os contadores devem permanecer consistentes diante de operações concorrentes.
- Operações iniciadas em uma geração anterior do circuito não podem modificar o estado ou os contadores de uma geração posterior.
- A abertura ou fechamento do circuito deve invalidar resultados pendentes que não sejam mais relevantes para a geração atual.
- O limite de operações em `HALF_OPEN` deve ser respeitado mesmo quando várias chamadas ocorrerem simultaneamente.
- A reserva e a liberação de vagas de sondagem devem ser consistentes em todos os caminhos de execução, inclusive em caso de rejeição.
- O estado não pode ser alterado indevidamente por uma operação que terminou após uma transição provocada por outra operação.

### **3.3. Controle de tempo**

- Utilizar relógio monotônico para medir `resetTimeout`.
- Não depender de relógio de calendário para calcular intervalos.
- O tempo de recuperação deve ser calculado a partir do instante em que o circuito entrou em `OPEN`.
- `resetTimeout = 0` deve ser válido.

### **3.4. Responsabilidades e escopo**

A implementação deve se limitar ao comportamento do Circuit Breaker.

Não implementar internamente:

- Retry ou repetição automática de operações.
- Fallback para provedores alternativos.
- Timeout ou cancelamento de operações.
- Filas de execução ou processamento assíncrono.
- Persistência de estado entre processos.
- Coordenação distribuída entre instâncias.

O estado é local à instância do Circuit Breaker.

## **4. Casos de Borda e Falhas Obrigatórios**

### **4.1. Validação de configuração**

Tratar e rejeitar:

- Opções ausentes ou inválidas.
- `failureThreshold` igual a zero ou negativo.
- `failureThreshold` não inteiro.
- `halfOpenMaxCalls` igual a zero ou negativo.
- `halfOpenMaxCalls` não inteiro.
- `resetTimeout` negativo.
- `resetTimeout` com valor `NaN` ou infinito.
- `shouldCountFailure` definido com valor diferente de uma função.

Valores numericamente inválidos devem ser rejeitados antes da utilização da instância.

### **4.2. Execução de operações**

Tratar:

- Operação ausente ou que não seja uma função.
- Operação que resolva normalmente.
- Operação que rejeite com diferentes tipos de erro.
- Operação que lance erro durante sua execução.
- Erros não contabilizáveis segundo `shouldCountFailure`.
- Falhas consecutivas até atingir o limiar.
- Sucesso entre falhas, reiniciando a sequência de falhas.
- Falhas simultâneas com conclusão em ordem diferente da ordem de início.

### **4.3. Transições de estado**

Tratar:

- Abertura do circuito exatamente ao atingir o limiar.
- Rejeição de chamadas enquanto o circuito estiver aberto.
- Expiração do período de recuperação.
- Transição de `OPEN` para `HALF_OPEN`.
- Fechamento após sondagem bem-sucedida.
- Reabertura após sondagem com falha contabilizável.
- Reinicialização do período de recuperação após reabertura.
- Recuperação com `resetTimeout = 0`.

### **4.4. Concorrência**

Tratar:

- Múltiplas operações em `CLOSED` executadas simultaneamente.
- Sucesso de uma operação antiga após o circuito ter sido aberto.
- Falha de uma operação antiga após uma transição de estado.
- Múltiplas chamadas concorrentes após a expiração do período de recuperação.
- Tentativas simultâneas de ocupar as vagas de sondagem.
- Chamadas acima do limite de `halfOpenMaxCalls`.
- Múltiplas sondagens em andamento quando uma delas fecha ou reabre o circuito.
- Liberação correta de vagas de sondagem após sucesso ou falha.
- Falhas não contabilizáveis durante `HALF_OPEN`.

## **5. Critérios de Aceite**

Os testes automatizados devem comprovar os seguintes cenários:

### **Configuração**

- Instância criada com opções válidas inicia em `CLOSED`.
- Instância rejeita configuração ausente.
- Instância rejeita `failureThreshold` inválido.
- Instância rejeita `halfOpenMaxCalls` inválido.
- Instância rejeita `resetTimeout` inválido.
- Instância rejeita `shouldCountFailure` inválido.
- Instância aceita `resetTimeout = 0`.
- Instância utiliza o comportamento padrão quando `shouldCountFailure` não é informado.

### **Estado CLOSED**

- Operação bem-sucedida retorna seu resultado.
- Operação rejeitada propaga o erro original.
- Falha contabilizável incrementa o contador.
- Falha não contabilizável não incrementa o contador.
- Sucesso reinicia o contador de falhas consecutivas.
- Circuito abre ao atingir exatamente `failureThreshold`.
- Operações pendentes de uma geração anterior não alteram o estado após a abertura.

### **Estado OPEN**

- Operações são rejeitadas enquanto o período de recuperação não expirar.
- Operações bloqueadas não executam a função recebida.
- Circuito permite iniciar a recuperação após `resetTimeout`.
- Chamadas concorrentes não provocam transições inconsistentes durante a recuperação.

### **Estado HALF_OPEN**

- Operação de sondagem é executada após a transição para `HALF_OPEN`.
- Quantidade de sondagens simultâneas não ultrapassa `halfOpenMaxCalls`.
- Chamadas excedentes são rejeitadas sem executar a operação.
- Sondagem bem-sucedida fecha o circuito.
- Fechamento reinicia o contador de falhas.
- Sondagem com falha contabilizável reabre o circuito.
- Reabertura reinicia o período de recuperação.
- Falha não contabilizável é propagada sem provocar reabertura.
- Vagas de sondagem são liberadas após conclusão das operações.
- Resultados de sondagens antigas não alteram indevidamente uma geração posterior.

### **Concorrência e determinismo**

- Operações simultâneas em `CLOSED` não corrompem o contador de falhas.
- Uma operação antiga não fecha um circuito que já foi aberto por outra operação.
- Uma operação antiga não reabre um circuito que já avançou para outra geração.
- Chamadas concorrentes após a expiração do timeout não ultrapassam o limite de sondagens.
- Transições provocadas por sondagens concorrentes mantêm o estado consistente.
- Testes de tempo e concorrência utilizam controle determinístico, como Promises controladas e relógio simulado, sem depender de esperas reais ou temporizadores arbitrários.

**Condição final de aceite:** todos os cenários devem passar com testes automatizados determinísticos, sem dependências externas na implementação do Circuit Breaker e sem violações das regras de estado, concorrência e propagação de erros.