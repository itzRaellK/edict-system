import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {withoutWakePhrase}=require('../../dist-electron/shared/voice.js');
const {speechParts,speechText}=require('../../dist-electron/shared/voice-text.js');

test('the activation phrase is removed with or without accents; the request after it is kept as said',()=>{
 for(const said of ['Sofia.','Ei, Sofia!','Oi Sophia','Olá, Sofía.','E aí, Sofia?','Hey Sofia'])assert.equal(withoutWakePhrase(said),'',said);
 assert.equal(withoutWakePhrase('Ei Sofia, quais documentos o Israel tem?'),'quais documentos o Israel tem?');
 assert.equal(withoutWakePhrase('Olá, Sofía, você está aí?'),'você está aí?');
 assert.equal(withoutWakePhrase('Quais documentos a Sofia tem?'),'Quais documentos a Sofia tem?');
});

test('replies are spoken without formatting and cut only at real sentence ends',()=>{
 assert.equal(speechText('**Pronto!** Veja o [link](https://x.y) e:\n- item'),'Pronto! Veja o link e: item');
 const parts=speechParts('O CPF é 125.018.036-80 e o valor é R$ 75,50. Falei com o Dr. Paulo ontem à tarde sobre o processo do cliente. Tudo certo?',80);
 assert.ok(parts.every(part=>!/^\d/.test(part)),JSON.stringify(parts));
 assert.ok(parts.some(part=>part.includes('Dr. Paulo')),JSON.stringify(parts));
 assert.ok(parts.join(' ').includes('125.018.036-80'));
});
