import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {withoutWakePhrase,afterWakePhrase,farewellKind,isEcho,voiceRecordDecision}=require('../../dist-electron/shared/voice.js');
const {speechParts,speechText}=require('../../dist-electron/shared/voice-text.js');

test('the activation phrase is removed with or without accents; the request after it is kept as said',()=>{
 for(const said of ['Sofia.','Ei, Sofia!','Oi Sophia','Olá, Sofía.','E aí, Sofia?','Hey Sofia'])assert.equal(withoutWakePhrase(said),'',said);
 assert.equal(withoutWakePhrase('Ei Sofia, quais documentos o Teodoro tem?'),'quais documentos o Teodoro tem?');
 assert.equal(withoutWakePhrase('Olá, Sofía, você está aí?'),'você está aí?');
 assert.equal(withoutWakePhrase('Quais documentos a Sofia tem?'),'Quais documentos a Sofia tem?');
 assert.equal(afterWakePhrase('Isso, o que? Oi Sofia, me mostra o RG.'),'me mostra o RG.');
 assert.equal(afterWakePhrase('Oi, Sofía.'),'');
 assert.equal(afterWakePhrase('Isso, o que?'),null);
 // Her own voice picked up while she speaks is not an interruption; something else the person says is.
 const spoken='Achei o RG do Teodoro Ferrante Ramos e já deixei aberto na sua tela.';
 assert.equal(isEcho('deixei aberto na sua tela',spoken),true);
 assert.equal(isEcho('Achei o RG do Teodoro',spoken),true);
 assert.equal(isEcho('espera, não é esse cliente',spoken),false);
 assert.equal(isEcho('para',spoken),false);
 // The name as the transcription may write it counts as the call, not as a request.
 for(const said of ['Sofie.','Oi, Sophie!','Ei Sofi','Zofia.'])assert.equal(withoutWakePhrase(said),'',said);
 assert.equal(afterWakePhrase('Sofie, me mostra o RG.'),'me mostra o RG.');
 for(const said of ['Tchau.','Ok, obrigado, tchau!','Até mais, Sofia.','Valeu, até logo.','Era só isso.','Beleza, tchau tchau.','Valeu, era isso, tchau.','Por hoje é só, tchau!'])assert.equal(farewellKind(said),'goodbye',said);
 for(const said of ['Obrigado!','Ok, obrigada.','Valeu mesmo.'])assert.equal(farewellKind(said),'thanks',said);
 for(const said of ['Obrigado, agora me mostra o RG.','Tchau para o cliente?','Mostra o documento','Ok'])assert.equal(farewellKind(said),null,said);
});

test('replies are spoken without formatting and cut only at real sentence ends',()=>{
 assert.equal(speechText('**Pronto!** Veja o [link](https://x.y) e:\n- item'),'Pronto! Veja o link e: item');
 const parts=speechParts('O CPF é 390.533.447-05 e o valor é R$ 75,50. Falei com o Dr. Paulo ontem à tarde sobre o processo do cliente. Tudo certo?',80);
 assert.ok(parts.every(part=>!/^\d/.test(part)),JSON.stringify(parts));
 assert.ok(parts.some(part=>part.includes('Dr. Paulo')),JSON.stringify(parts));
 assert.ok(parts.join(' ').includes('390.533.447-05'));
});

test('voice record decisions require an explicit confirmation or discard of the proposal',()=>{
 assert.equal(voiceRecordDecision('Sofia, confirmo a proposta.'),'apply');
 assert.equal(voiceRecordDecision('Descarto a proposta!'),'discard');
 for(const text of ['Sim','Confirmo','Não confirmo a proposta','Confirmo a proposta?','Pode confirmar depois?'])assert.equal(voiceRecordDecision(text),null,text);
});
