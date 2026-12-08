# Armazenamento de arquivos com Backblaze B2

Em 27/11/2026, o usuário definiu Backblaze B2 para os arquivos da nova arquitetura, compondo a tríade com Supabase e SQLite local. Informou já possuir chaves para o bucket. A região, o acesso e o funcionamento não foram verificados nesta fase, que permanece documental; nenhuma integração, transferência ou migração foi executada.

## Disponibilidade e localização

O B2 é armazenamento de objetos com APIs para envio, consulta e exclusão de arquivos, incluindo API compatível com S3. Ver [descrição oficial do B2](https://www.backblaze.com/docs/cloud-storage-about-backblaze-b2-cloud-storage). O serviço pode atender uma aplicação acessada do Brasil; a Backblaze também lista um parceiro em São Paulo em sua [página de revendedores](https://www.backblaze.com/partners/resellers).

Na consulta de 27/11/2026, a [documentação oficial de regiões do B2](https://www.backblaze.com/docs/cloud-storage-data-regions) lista US East, US West, EU Central e Canada East. Não há região de armazenamento no Brasil ou na América do Sul nessa lista. Usar o serviço a partir do Brasil não significa armazenar os arquivos em território brasileiro.

A região é escolhida na criação da conta e não pode ser alterada diretamente nessa mesma conta, conforme a mesma documentação. Escolha regional e desempenho ainda precisam de avaliação; não há medição de upload ou download a partir das unidades do escritório.

## Distribuição proposta

| Camada | Papel na arquitetura e detalhes pendentes |
| --- | --- |
| Backblaze B2 | Guardar os arquivos: fotos, PDF, DOCX, contratos, áudios, vídeos e materiais derivados |
| Supabase | Guardar cadastros, permissões e referências dos arquivos, com nome, classificação, titular, unidade e localização no armazenamento |
| Supabase Vault | Guardar as credenciais das integrações, conforme a proposta já registrada |
| SQLite | Manter dados locais conforme a plataforma; escopo, cache e fila de envios ainda serão detalhados |
| Aplicação e agentes | Apresentar a organização, processar o material e preparar o contexto autorizado para análise |

São responsabilidades conceituais, não uma definição de novas tabelas ou colunas. A organização por unidade, cliente e tipo de documento continua necessária; sua apresentação no aplicativo e sua representação no armazenamento ainda serão detalhadas.

## Relação com Google Drive

O Drive compartilhado é o repositório atual informado pelo usuário. Backblaze B2 é a escolha para os arquivos do novo produto. Ainda não foi definido se substituirá o Drive, coexistirá com ele ou receberá apenas parte do acervo durante a transição.

A aplicação precisará oferecer a consulta, pesquisa e organização documental necessárias à rotina. Armazenar objetos no B2 não transfere automaticamente a estrutura, os vínculos ou as regras de acesso existentes no Drive. A migração e o papel de cada repositório serão discutidos separadamente.

## Pontos para avaliar depois

Medir envio e consulta com arquivos representativos das unidades, incluindo fotos e vídeos, e estimar custos pelo uso esperado antes de escolher a região. Se guardar os arquivos no Brasil for um requisito, as regiões atualmente documentadas do B2 não atendem a esse requisito.

O acesso aos objetos precisa respeitar as permissões do aplicativo; as regras no banco Supabase não se estendem automaticamente a um armazenamento externo. A proposta é manter credenciais fora do desktop e validar o acesso antes de disponibilizar cada arquivo. O mecanismo técnico ainda será definido.

Exclusão do cadastro, exclusão do objeto e tratamento de versões precisam de regras próprias. A direção revisada em 30/11/2026 usa soft delete nas operações comuns autorizadas e hard delete somente por admin; isso não determina, por si, a exclusão de arquivos externos. O audit proposto continua textual, sem arquivos binários nem segredos.
