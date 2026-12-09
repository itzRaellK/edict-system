import test from 'node:test';
import assert from 'node:assert/strict';

test('a list end leaked into a text goes back to its fields, without the markers',async()=>{
 const {cleanAnalysis}=await import('../dist/document-processing/archive.js');
 const clean=cleanAnalysis({kind:'RG',summary:'Carteira de identidade.',points:['Nome: Ana.','CPF 125.018.036-80.”],uncertainties[“Número vertical pouco legível.'],uncertainties:['Data parcial.']});
 assert.deepEqual(clean.points,['Nome: Ana.','CPF 125.018.036-80.']);
 assert.deepEqual(clean.uncertainties,['Número vertical pouco legível.','Data parcial.']);
 const tail=cleanAnalysis({kind:'RG',summary:'x',points:['Último ponto.”],uncertainties['],uncertainties:[]});
 assert.deepEqual(tail.points,['Último ponto.']);assert.deepEqual(tail.uncertainties,[]);
 const plain=cleanAnalysis({kind:'RG',summary:'x',points:['Texto comum, com vírgula.'],uncertainties:[]});
 assert.deepEqual(plain.points,['Texto comum, com vírgula.']);
});

test('a text cut by the model at its limit goes back to its last complete sentence',async()=>{
 const {wholeSentences}=await import('../dist/document-processing/archive.js');
 const cut='A página contém carimbos. '.repeat(20)+'Distinguem-se referências a “06 FEB” e “';
 const fixed=wholeSentences(cut,cut.length);
 assert.equal(fixed.endsWith('carimbos.'),true);assert.equal(fixed.includes('06 FEB'),false);
 assert.equal(wholeSentences('Texto curto, sem corte',2000),'Texto curto, sem corte');
});
