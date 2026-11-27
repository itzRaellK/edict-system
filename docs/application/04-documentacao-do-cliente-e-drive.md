# Documentação do cliente e Drive compartilhado

O usuário informou que, após a captação, são recebidos documentos, contratos, fotos, DOCX, PDF e outros arquivos. Eles são organizados com identificação do cliente, CPF e nomes corretos e enviados a um Drive compartilhado do Google, que já possui uma estrutura interna.

O objetivo desta etapa é conhecer e documentar o fluxo existente e a automação desejada. Em 27/11/2026, o usuário detalhou identificação e organização automáticas dos materiais recebidos na visita, criação da pasta do cliente quando necessário e envio ao destino da unidade. Esta etapa envolve apenas documentação local.

Na evolução da arquitetura, o usuário definiu Backblaze B2 para os arquivos, na tríade com Supabase e SQLite local. O Drive permanece como descrição da rotina atual; sua substituição ou coexistência com o B2 não está definida. Ver [armazenamento de arquivos](../database/armazenamento-de-arquivos.md). Identificação, organização por unidade e contexto documental continuam necessários em qualquer opção.

## Informações já conhecidas

- A coleta pode começar na captação e continuar durante o atendimento.
- A conversão em cliente pode ocorrer com documentos ainda pendentes, desde que atendidas as demais condições informadas.
- Os arquivos recebidos incluem documentos pessoais, contratos e registros em diferentes formatos.
- Nome e CPF do cliente participam da identificação documental; o padrão exato de nomes e localização ainda será apresentado.
- O destino informado é um Drive compartilhado, com organização interna existente.
- Na visita, o externo documenta o atendimento, tira fotos, prepara contratos e recebe arquivos; também pode gravar áudios e vídeos.
- A organização desejada considera a unidade, a pasta do cliente e nomes corretos para localizar cada documento.
- Áudios transcritos e pontos de interesse em texto devem contribuir para um contexto unificado para análise.

## Aspectos do fluxo a registrar

Mapear como a equipe identifica a pessoa a quem cada arquivo pertence, organiza os documentos recebidos, atribui os nomes corretos e determina o local de envio. Registrar também como a equipe reconhece documentos pendentes, complementos e novas versões, conforme a rotina real for descrita.

O cadastro do lead ou cliente e o conjunto de documentos precisam manter associação durante o atendimento. A conversão não deve perder a referência aos arquivos já coletados. A forma de relacionar os registros do sistema às pastas e arquivos do Drive ainda será discutida.

O usuário quer automatizar identificação, atribuição de nomes, localização ou criação da pasta e envio dos materiais, a partir de fotos ou arquivos enviados pelo aplicativo. A proposta de funcionamento e consolidação está em [visita externa e contexto para análise](07-visita-externa-documentos-e-contexto.md). Regras, classificação ambígua, permissões e mecanismo de integração permanecem para detalhamento.

A unidade foi informada como critério para o destino. A hierarquia exata, os nomes de pasta e arquivos e as eventuais subpastas de contratos ou outros documentos ainda precisam ser apresentados pelo escritório. Não pressupor uma pasta ou um Drive independente para cada unidade sem conhecer a estrutura existente.

## Próximo ponto da conversa

Conhecer a estrutura atual do Drive compartilhado, da pasta inicial até a pasta em que ficam os documentos de um cliente, usando um exemplo sem dados reais.
