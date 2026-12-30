# Base compartilhada entre plataformas

Desktop, web e mobile pertencem ao mesmo produto e devem manter continuidade de dados e trabalho, conforme definição do usuário em 27/11/2026. A base comum será detalhada junto do desktop, primeira plataforma a desenvolver.

## Responsabilidades comuns

- Identidade do colaborador e seu vínculo cadastral com setor e unidade.
- Permissões de visualização e ação, com gestão por Admin e TI, revogação e prazo opcional.
- Conceitos e regras de leads, clientes, tipos de captação, guias, demandas e etapas.
- Referências documentais, origem das informações e contexto do atendimento.
- Critérios de encaminhamento, andamento e conclusão das tarefas.
- Atendimento presencial com participação do financeiro, qualidade documental e acompanhamento por demanda e processo.
- Fontes e versões do conhecimento jurídico e procedimentos usados pelos colaboradores e agentes.
- Contratos de acesso aos serviços e tratamento consistente de falhas.
- Histórico textual de movimentações conforme a proposta de log único.

O mesmo usuário deve acessar o mesmo cadastro central nas plataformas em que tiver permissão. A disponibilidade de uma função também depende da capacidade da plataforma, não apenas da permissão: uma tarefa de navegador local requer o componente desktop correspondente.

## Distribuição dos dados

| Componente | Papel definido ou a detalhar |
| --- | --- |
| Supabase | Dados centrais, vínculos, permissões, referências de arquivos e histórico |
| Backblaze B2 | Conteúdo dos arquivos do produto |
| SQLite local | Dados locais nos dispositivos em que for aplicado, com escopo e sincronização a detalhar |

As regras no Supabase não autorizam automaticamente acesso a um arquivo externo nem a uma sessão local de tribunal. Cada ferramenta executora precisa validar o acesso aplicável. As credenciais de serviço devem ser utilizadas no componente autorizado e não distribuídas nos clientes.

## Compartilhamento e adaptação

Proposta: centralizar os conceitos, validações e contratos que precisam ser consistentes e usar adaptações para os recursos próprios de cada plataforma. O compartilhamento exato de código dependerá das linguagens e frameworks escolhidos. Ainda não há pacotes ou SDK interno definidos.

Dados locais não se tornam compartilhados apenas por existirem no SQLite. Definir quais conversas, notas ou rascunhos devem ser sincronizados, quem pode acessá-los e como tratar alterações concorrentes. A base comum não é uma réplica integral de todos os dados em cada dispositivo.

O processamento documental e a consulta dos agentes podem usar serviços comuns; automações locais do desktop ficam isoladas das rotinas de câmera e áudio do mobile e da interface web. A divisão aprovada em 01/12/2026 usa o backend (hoje no Docker local) para integrações, Sophia, workers e agendamentos; navegação automatizada continua no desktop. Veja [backend de execução](../../../application/12-backend-de-execucao.md).

As contribuições por etapa e a separação entre cadastro global e cada demanda ou processo estão em [contexto e encaminhamentos](../../flows/contexto-e-encaminhamentos.md). O [mapa operacional](../../flows/readme.md) mantém o fluxo informado pelo usuário e os retornos para complementação.
