# Esteira de atendimento e trabalho do escritório

> **Decisão de 05/12/2026:** o contexto do trabalho com um cliente é um só: o contexto documental, isto é, a anotação de cada documento da pasta do cliente (o que é, de quem é, fatos com página, transcrição e qualidade), ligada ao documento e ao cliente. As etapas leem e reaproveitam essas anotações; não haverá um contexto de esteira ou de processo guardado à parte. O andamento do trabalho (etapas, pendências, encaminhamentos) fica em registros operacionais próprios, quando forem desenhados. Ver [contexto documental do cliente](../application/19-documentos-e-acervo.md#contexto-documental-do-cliente-decisão-de-05122026-a-implementar).

Registro em 27/11/2026. O usuário descreveu o fluxo desde a captação até atendimento, análise, acompanhamento e recebimento. Cada etapa deve acrescentar informações ao contexto global do cliente e ao contexto específico de suas demandas e processos. Desktop permanece como primeira plataforma; esta etapa é documental.

## Mapa do fluxo informado

```mermaid
flowchart TD
    C[Comercial online e externo] --> A[Atendimento e coleta]
    A <--> AF[Atendimento financeiro na fila presencial]
    A --> Q[Conferência e qualidade documental]
    Q -->|Pendências| A
    Q --> T[Triagem de possíveis demandas]
    T --> P[Análise previdenciária]
    T --> CT[Análise consumidor ou trabalhista]
    P --> R[Requerimento e acompanhamento administrativo]
    R --> D{Resultado administrativo}
    D -->|Favorável| RC[Acompanhar recebimento]
    D -->|Negativo ou a aprofundar| RE[Reanálise e complementação]
    RE --> CO[Montagem e distribuição pela controladoria]
    CT --> RE2[Reanálise conforme o caso]
    RE2 --> CO
    CO --> J[Acompanhamento judicial e decisões]
    J --> RC
    RC --> F[Honorários e acompanhamento financeiro]
    F --> B[Parcelas, baixas e cobrança de pendências]
    CC[Controladoria de comunicações e intimações] -.-> R
    CC -.-> J
    CC -.-> RE
```

O mapa sintetiza a operação relatada e não fixa um rito jurídico universal. Reanálises, coleta complementar, atendimento e controle de qualidade podem ocorrer novamente em diferentes momentos. A distribuição entre análise, requerimentos e controladoria ainda será detalhada com a equipe.

## Documentos por parte da esteira

| Documento | Escopo |
| --- | --- |
| [Atendimento e qualidade documental](atendimento-e-qualidade.md) | Fila presencial, financeiro na fila, orientações, documentos, contratos e indicações |
| [Fluxo previdenciário](previdenciario.md) | Análise, requerimentos, resultados, reanálise e encaminhamento judicial |
| [Consumidor e trabalhista](consumidor-e-trabalhista.md) | Análise, reanálise, distribuição e acompanhamento judicial |
| [Controladoria e protocolo](controladoria-e-protocolo.md) | Comunicações, intimações, montagem, adequação de arquivos e envio |
| [Financeiro e cobrança](financeiro-e-cobranca.md) | Recebimento, honorários, parcelas, inadimplência e mensagens |
| [Contexto e encaminhamentos](contexto-e-encaminhamentos.md) | Continuidade das informações e critérios de passagem entre etapas |
| [Conhecimento jurídico](../knowledge/readme.md) | Fontes, atualização e aplicabilidade das orientações |
| [Eventos e automações](../harness/eventos-e-automacoes.md) | Gatilhos de negócio, IA, filas de execução e navegador desktop |

## Distinções do produto

Cliente é a relação cadastral com a pessoa. Uma demanda é um assunto a avaliar; o processo administrativo ou judicial possui seu próprio acompanhamento. Etapas representam o andamento do trabalho, e setores identificam a organização dos colaboradores. As permissões determinam visualização e ações, conforme já definido.

Essa separação permite que o contexto pessoal seja reaproveitado e que cada demanda tenha documentos, tarefas, pendências e histórico próprios. Uma única situação global de cliente não deve esconder que dois assuntos podem estar em fases diferentes.

Supabase mantém os registros e referências compartilhados, Backblaze B2 os arquivos e SQLite os usos locais a detalhar. A organização atual no Drive permanece como referência para transição. Nenhuma tabela, integração, rotina periódica ou automação foi implementada nesta etapa.
