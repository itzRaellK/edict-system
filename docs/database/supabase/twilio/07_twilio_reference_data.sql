-- Edict | schema twilio | reference data
-- Codigos de erro da Twilio ja vistos no Edict ou comuns no WhatsApp, com descricao em portugues (pedido do usuario em
-- 16/12/2026). Referencia: https://www.twilio.com/docs/api/errors. Codigos novos entram conforme aparecem.
INSERT INTO twilio.error_codes (code,description) VALUES
  (8011,'A chave da API não tem permissão para este recurso.'),
  (8021,'Falta uma permissão na chave da API para este recurso.'),
  (12300,'O endereço que recebe as mensagens respondeu com um tipo de conteúdo que a Twilio não aceita.'),
  (20003,'A Twilio recusou o acesso: credencial inválida ou recurso indisponível na conta de teste.'),
  (20429,'Muitas requisições em pouco tempo. Tente de novo em instantes.'),
  (21211,'Número de destino inválido.'),
  (21608,'A conta de teste da Twilio só envia para números verificados.'),
  (21654,'No WhatsApp de teste da Twilio, só é possível enviar mensagens por template aprovado, não texto livre.'),
  (63003,'O número de destino não foi encontrado no WhatsApp.'),
  (63007,'O número remetente não está habilitado para o WhatsApp.'),
  (63015,'O contato ainda não entrou no ambiente de teste da Twilio.'),
  (63016,'Fora da janela de 24 h desde a última mensagem do cliente: só é possível enviar template aprovado.'),
  (63024,'Destinatário inválido no WhatsApp.'),
  (63049,'A Meta optou por não entregar esta mensagem de marketing.');
