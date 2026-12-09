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
