# Contexto unificado e encaminhamentos entre etapas

> **Revisão de 08/12/2026 (proposta em desenho):** o contexto do cliente passa a ser composto de duas fontes, as **movimentações** (atendimentos, visitas, ligações, retornos, análises e reanálises) e o **contexto documental**, organizados por **demanda**: cada assunto da pessoa, que pode virar um processo. Continua composto na leitura, sem cópia guardada à parte. A estrutura está no schema [context](../../database/supabase/context/readme.md). A decisão de 05/12 abaixo vale para a parte documental.

> **Decisão de 05/12/2026:** o contexto do trabalho com um cliente é um só: o contexto documental, isto é, a anotação de cada documento da pasta do cliente (o que é, de quem é, fatos com página, transcrição e qualidade), ligada ao documento e ao cliente. As etapas leem e reaproveitam essas anotações; não haverá um contexto de esteira ou de processo guardado à parte. O andamento do trabalho (etapas, pendências, encaminhamentos) fica em registros operacionais próprios, quando forem desenhados. Ver [contexto documental do cliente](../../application/19-documentos-e-acervo.md#contexto-documental-do-cliente-decisão-de-05122026-implementada).

O requisito central informado pelo usuário é que cada etapa acrescente informações ao contexto global, unificado e estruturado dos processos dos clientes. A proposta abaixo organiza responsabilidades conceituais, sem definir tabelas ou exigir um texto único contendo todo o acervo.

## Escopos do contexto

| Escopo | Conteúdo a explorar |
| --- | --- |
| Cliente | Dados pessoais pertinentes, contatos, origem e histórico transversal autorizado |
| Demanda | Fatos, ramo, possíveis tipos de ação, classificação adotada e justificativa |
| Processo ou requerimento | Referências administrativas ou judiciais, protocolo, movimentações, resultados e documentos apresentados |
| Etapa ou tarefa | Objetivo, responsável, pendências, ações feitas e próximo encaminhamento |
| Documento e evidência | Arquivo original e derivados, titular, fonte, versão, classificação e verificações |
| Conhecimento consultado | Norma, decisão, procedimento interno, versão e data da consulta usados na orientação |

Cada cliente pode ter demandas e processos em momentos diferentes. Compartilhar informações pertinentes não deve misturar documentos ou conclusões de assuntos distintos, nem disponibilizar materiais além das permissões.

## Contribuição de cada área

O comercial registra a origem e as primeiras informações. O atendimento complementa relatos, dúvidas e documentos. A conferência registra qualidade, titularidade e pendências. Os setores de análise acrescentam hipóteses, decisões validadas, requisitos e justificativas.

Requerimentos e controladoria acrescentam versões enviadas, protocolos, comunicações, exigências e encaminhamentos. O acompanhamento judicial acrescenta acontecimentos e decisões. O financeiro registra o que é necessário ao acompanhamento de recebimentos e honorários, conforme o acesso de quem consulta.

## Informação com origem

Distinguir relato da pessoa, conteúdo extraído de um documento, sugestão da IA e informação conferida por um responsável. Identificar fonte, data, autor ou executor e escopo pertinente. Correções e versões devem manter rastreabilidade.

Informações conflitantes devem aparecer como divergência a resolver. Por exemplo, valores de renda informados em datas distintas não são necessariamente equivalentes; registrar período e fonte antes de consolidar. Uma transcrição pouco clara não deve alterar silenciosamente o cadastro.

O usuário quer sínteses objetivas. A apresentação pode ter resumo geral atualizado e detalhes consultáveis com fontes, documentos e linha do tempo. Cada tarefa deve recuperar o contexto necessário, preservando o acesso ao material completo para conferência quando permitido.

## Conteúdo de um encaminhamento

Como proposta, encaminhar a referência do cliente e da demanda ou processo, a etapa atual, o trabalho concluído, a conclusão validada ou sugestão pendente, documentos pertinentes, pendências, motivo do encaminhamento e próximo responsável. Se houver prazo confirmado ou compromisso combinado, incluí-lo com sua origem.

Transferir a tarefa não muda o setor cadastral do colaborador e não concede novas permissões. O destinatário recebe o trabalho dentro dos acessos já aplicáveis; concessões continuam restritas a Admin e TI.

## Avanço, retorno e reanálise

As regras de prontidão devem variar conforme ramo, tipo de demanda e etapa. Documento recebido não é sinônimo de documento conferido; conjunto conferido não significa análise jurídica concluída; material preparado não significa protocolo confirmado; decisão favorável não significa pagamento recebido.

Ao retornar uma etapa, registrar a causa e os itens a resolver, mantendo o progresso anterior. Novos documentos, comunicações ou alterações do conhecimento podem justificar revisão de uma conclusão, com encaminhamento ao responsável.

Supabase mantém registros e relações centrais, Backblaze B2 os arquivos e SQLite os dados locais conforme a definição futura de sincronização. O log textual registra movimentações; o andamento do trabalho deve ser mantido em registros operacionais próprios, sem depender de interpretar frases do log para executar tarefas.
