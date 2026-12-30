# Mobile e coleta em campo

A plataforma mobile faz parte do produto definido em 27/11/2026 e será desenvolvida depois da prioridade inicial no desktop. O usuário prevê uso frequente pelo comercial externo durante deslocamentos e visitas.

## Uso informado

O colaborador poderá consultar o contexto autorizado do atendimento, tirar fotos, gravar áudios e enviar documentos e outros materiais. Vídeos também foram citados no fluxo de visita. Os arquivos devem contribuir para a mesma organização e o mesmo contexto usados pelos demais setores.

O fluxo em campo está descrito em [visita externa e documentos](../../../application/07-visita-externa-documentos-e-contexto.md). Recebimento, identificação, transcrição e organização no armazenamento devem manter vínculo com o atendimento e o cliente correto.

## Base comum e armazenamento local

Supabase mantém os dados compartilhados e Backblaze B2 os arquivos da nova arquitetura. A interface mobile consome os mesmos conceitos, permissões e contexto do escritório.

SQLite local pode atender rascunhos, notas e estados de envio no dispositivo, como proposta a detalhar. A necessidade de funcionamento offline, sincronização, resolução de conflitos e retomada de uploads ainda não está fechada. Registrar o material no dispositivo não equivale a confirmar que ele chegou ao armazenamento central.

Separar os recursos de câmera, microfone e armazenamento do dispositivo das regras de negócio. A stack mobile e os sistemas operacionais atendidos permanecem em aberto.

## Situação desta frente

A pasta documenta necessidades futuras. Não foi iniciado aplicativo mobile. A prioridade permanece no desktop, utilizando a [base compartilhada](../shared/readme.md) para preservar continuidade quando o mobile for desenvolvido.
