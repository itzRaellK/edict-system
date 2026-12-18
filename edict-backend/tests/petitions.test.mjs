import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import JSZip from 'jszip';
import {PetitionBlock,fixedTexts,inlineRuns,resolveFixed} from '../dist/petitions/blocks.js';
import {checkBase,renderPetition} from '../dist/petitions/docx.js';
import {consumer,loas,prompt} from './fixtures/petitions.mjs';

const base=await readFile(new URL('../../docs/petitions/peticao-inicial/base.docx',import.meta.url));
const content=source=>({...source,body:resolveFixed(source.body.map(block=>PetitionBlock.parse(block)),fixedTexts(prompt)),
  attachments:resolveFixed(source.attachments.map(block=>PetitionBlock.parse(block)),fixedTexts(prompt))});
const part=async(bytes,path)=>(await JSZip.loadAsync(bytes)).file(path).async('string');
const edited=async(path,change)=>{const zip=await JSZip.loadAsync(base);zip.file(path,change(await zip.file(path).async('string')));return zip.generateAsync({type:'nodebuffer'});};
const paragraphs=xml=>[...xml.matchAll(/<w:p>([\s\S]*?)<\/w:p>/g)].map(match=>({style:/w:pStyle w:val="([^"]+)"/.exec(match[1])?.[1],
  text:[...match[1].matchAll(/<w:t[^>]*>([^<]*)</g)].map(item=>item[1]).join(''),xml:match[1]}));

test('the base of the initial petition has every style and marker',async()=>{
  assert.deepEqual(await checkBase(base),{missingStyles:[],missingMarkers:[],invalidMarkers:[]});
});
test('one base serves different themes, always through its named styles',async()=>{
  for(const source of [loas,consumer]){
    const xml=await part(await renderPetition(base,content(source)),'word/document.xml');
    assert.doesNotMatch(xml,/\{\{|\*\*|\[\[/);
    // No font, size or color is written in the text: only the styles of the base decide the visual.
    assert.doesNotMatch(xml,/<w:(?:rFonts|sz|color|b|jc)[ /]/);
    assert.ok(paragraphs(xml).filter(item=>item.text).every(item=>item.style?.startsWith('Edict')));
    const name=paragraphs(xml).find(item=>item.text.startsWith(source.names[0]));
    assert.match(name.xml,new RegExp(`EdictDestaque"/></w:rPr><w:t[^>]*>${source.names[0]}<`));
  }
});
test('letterhead, footer and styles of the base reach the petition untouched',async()=>{
  const result=await renderPetition(base,content(loas));
  for(const path of ['word/styles.xml','word/header1.xml','word/footer1.xml','word/media/image1.png'])
    assert.equal(await part(result,path),await part(base,path));
});
test('the partners sign side by side and the responsible lawyer below, as in the models of the office',async()=>{
  const xml=await part(await renderPetition(base,content(loas)),'word/document.xml');
  const table=xml.match(/<w:tbl>(?:(?!<w:tbl>)[\s\S])*?<\/w:tbl>/g).find(item=>item.includes('OAB/MG'));
  assert.equal(table.match(/<w:tr>/g).length,1);
  assert.deepEqual(table.match(/<w:tc>[\s\S]*?<\/w:tc>/g).map(cell=>paragraphs(cell).map(item=>item.text)),
    [['RAFAEL MORAES PEREIRA','OAB/MG 142.862'],['PHILIPE SILVA REIS PEREIRA','OAB/MG 167.582']]);
  assert.deepEqual(paragraphs(xml.slice(xml.indexOf(table)+table.length)).slice(0,2).map(item=>item.text),['NOME DO RESPONSÁVEL','[A conferir: OAB do responsável]']);
});
test('each list restarts its own counter and the headings share one',async()=>{
  const result=await renderPetition(base,content(loas)),items=paragraphs(await part(result,'word/document.xml'));
  const ids=style=>items.filter(item=>item.style===style).map(item=>/w:numId w:val="(\d+)"/.exec(item.xml)?.[1]);
  assert.equal(new Set(ids('EdictAlinea')).size,1);assert.equal(new Set(ids('EdictNumerada')).size,3);
  const numbering=await part(result,'word/numbering.xml');
  for(const id of new Set([...ids('EdictAlinea'),...ids('EdictNumerada')]))assert.match(numbering,new RegExp(`<w:num w:numId="${id}">.*?startOverride w:val="1"`));
  assert.deepEqual([...new Set(ids('EdictTitulo'))],[undefined,'0']);
});
test('a pending check is marked, and fixed passages keep their exact wording',async()=>{
  const items=paragraphs(await part(await renderPetition(base,content(loas)),'word/document.xml'));
  assert.match(items.find(item=>item.text.includes('cálculo das parcelas')).xml,/EdictConferir"\/><\/w:rPr><w:t[^>]*>\[A conferir:/);
  assert.ok(items.some(item=>item.text===fixedTexts(prompt).get('gratuidade')[0]));
});
test('markup outside the contract is refused',()=>{
  for(const text of ['um **negrito aberto','campo {{der}}','duas\nlinhas'])assert.throws(()=>inlineRuns(text),{code:'petition_block_invalid'});
  assert.throws(()=>resolveFixed([{type:'fixed',name:'outro',values:[]}],fixedTexts(prompt)),{code:'petition_block_invalid'});
  assert.throws(()=>resolveFixed([{type:'fixed',name:'inss',values:[]}],fixedTexts(prompt)),{code:'petition_block_invalid'});
  assert.throws(()=>PetitionBlock.parse({type:'paragraph',text:'x',color:'red'}));
});
test('special characters stay as text',async()=>{
  const xml=await part(await renderPetition(base,{...content(consumer),body:[{type:'paragraph',text:'Silva & Filhos <ME> $& "x"\u0001'}]}),'word/document.xml');
  assert.match(xml,/Silva &amp; Filhos &lt;ME&gt; \$&amp; &quot;x&quot;</);
});
test('a base edited in Word is accepted with the marker split, and refused when something is missing',async()=>{
  const split=await edited('word/document.xml',xml=>xml.replace('{{corpo}}</w:t>','{{cor</w:t></w:r><w:r><w:t>po}}</w:t>'));
  assert.match(await part(await renderPetition(split,content(consumer)),'word/document.xml'),/INEXISTÊNCIA DE DÉBITO/);
  const style=await edited('word/styles.xml',xml=>xml.replace('Edict Citação','Outro'));
  assert.deepEqual((await checkBase(style)).missingStyles,['Edict Citação']);
  const marker=await edited('word/document.xml',xml=>xml.replace('{{corpo}}','{{corpoo}}'));
  assert.deepEqual(await checkBase(marker),{missingStyles:[],missingMarkers:['corpo'],invalidMarkers:['corpoo']});
  await assert.rejects(renderPetition(marker,content(consumer)),{code:'petition_base_invalid'});
  await assert.rejects(checkBase(Buffer.from('texto')),{code:'petition_base_invalid'});
});
