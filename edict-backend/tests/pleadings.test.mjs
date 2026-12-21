import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import JSZip from 'jszip';
import {PleadingBlock,fixedTexts,inlineRuns,resolveFixed} from '../dist/pleadings/blocks.js';
import {checkBase,readPleading,renderPleading} from '../dist/pleadings/docx.js';
import {consumer,loas,prompt} from './fixtures/pleadings.mjs';

const base=await readFile(new URL('../../docs/pleadings/peticao-inicial/base.docx',import.meta.url));
const content=source=>({...source,body:resolveFixed(source.body.map(block=>PleadingBlock.parse(block)),fixedTexts(prompt)),
  attachments:resolveFixed(source.attachments.map(block=>PleadingBlock.parse(block)),fixedTexts(prompt))});
const part=async(bytes,path)=>(await JSZip.loadAsync(bytes)).file(path).async('string');
const edited=async(path,change)=>{const zip=await JSZip.loadAsync(base);zip.file(path,change(await zip.file(path).async('string')));return zip.generateAsync({type:'nodebuffer'});};
const paragraphs=xml=>[...xml.matchAll(/<w:p>([\s\S]*?)<\/w:p>/g)].map(match=>({style:/w:pStyle w:val="([^"]+)"/.exec(match[1])?.[1],
  text:[...match[1].matchAll(/<w:t[^>]*>([^<]*)</g)].map(item=>item[1]).join(''),xml:match[1]}));

test('the base of the initial pleading has every style and marker',async()=>{
  assert.deepEqual(await checkBase(base),{missingStyles:[],missingMarkers:[],invalidMarkers:[]});
});
test('one base serves different themes, always through its named styles',async()=>{
  for(const source of [loas,consumer]){
    const xml=await part(await renderPleading(base,content(source)),'word/document.xml');
    assert.doesNotMatch(xml,/\{\{|\*\*|\[\[/);
    // No font, size or color is written in the text: only the styles of the base decide the visual.
    assert.doesNotMatch(xml,/<w:(?:rFonts|sz|color|b|jc)[ /]/);
    assert.ok(paragraphs(xml).filter(item=>item.text).every(item=>item.style?.startsWith('Edict')));
    const name=paragraphs(xml).find(item=>item.text.startsWith(source.names[0]));
    assert.match(name.xml,new RegExp(`EdictDestaque"/></w:rPr><w:t[^>]*>${source.names[0]}<`));
  }
});
test('each CID has its own line in the summary, and is read back as it was written',async()=>{
  const result=await renderPleading(base,content(loas)),items=paragraphs(await part(result,'word/document.xml')),first=items.findIndex(item=>item.text.startsWith('M54.5'));
  assert.deepEqual(items.slice(first,first+2).map(item=>[item.style,item.text.slice(0,5)]),[['EdictQuadroValor','M54.5'],['EdictQuadroValor','M51.3']]);
  assert.deepEqual((await readPleading(result)).body.find(block=>block.type==='summary').rows,loas.body.find(block=>block.type==='summary').rows);
});
test('letterhead, footer and styles of the base reach the pleading untouched',async()=>{
  const result=await renderPleading(base,content(loas));
  for(const path of ['word/styles.xml','word/header1.xml','word/footer1.xml','word/media/image1.png'])
    assert.equal(await part(result,path),await part(base,path));
});
const rows=xml=>(xml.match(/<w:tbl>(?:(?!<w:tbl>)[\s\S])*?<\/w:tbl>/g)??[]).filter(table=>table.includes('EdictAssinatura'))
  .map(table=>table.match(/<w:tc>[\s\S]*?<\/w:tc>/g).map(cell=>paragraphs(cell).map(item=>item.text)));
test('the partners sign side by side and the responsible lawyer below, as in the models of the office',async()=>{
  assert.deepEqual(rows(await part(await renderPleading(base,content(loas)),'word/document.xml')),[
    [['RAFAEL MORAES PEREIRA','OAB/MG 142.862'],['PHILIPE SILVA REIS PEREIRA','OAB/MG 167.582']],
    [['ADVOGADA EXEMPLO','[A conferir: OAB de Advogada Exemplo]']]]);
});
test('names and places of the signatures are data, not part of the base',async()=>{
  const who=(line,position,name,oab)=>({line,position,name,oab});
  const xml=await part(await renderPleading(base,{...content(loas),signatures:[who(2,1,'C','BA9'),who(1,2,null,null),who(1,1,'A','MG1234'),who(1,3,'B','SP123456A')]}),'word/document.xml');
  assert.deepEqual(rows(xml),[[['A','OAB/MG 1.234'],['[A conferir: responsável pela peça]','[A conferir: OAB do responsável]'],['B','OAB/SP 123.456A']],[['C','OAB/BA 9']]]);
  assert.deepEqual(rows(await part(await renderPleading(base,{...content(loas),signatures:[]}),'word/document.xml')),[]);
});
test('each list restarts its own counter and the headings share one',async()=>{
  const result=await renderPleading(base,content(loas)),items=paragraphs(await part(result,'word/document.xml'));
  const ids=style=>items.filter(item=>item.style===style).map(item=>/w:numId w:val="(\d+)"/.exec(item.xml)?.[1]);
  assert.equal(new Set(ids('EdictAlinea')).size,1);assert.equal(new Set(ids('EdictNumerada')).size,3);
  const numbering=await part(result,'word/numbering.xml');
  for(const id of new Set([...ids('EdictAlinea'),...ids('EdictNumerada')]))assert.match(numbering,new RegExp(`<w:num w:numId="${id}">.*?startOverride w:val="1"`));
  assert.deepEqual([...new Set(ids('EdictTitulo'))],[undefined,'0']);
});
test('a pending check is marked, and fixed passages keep their exact wording',async()=>{
  const items=paragraphs(await part(await renderPleading(base,content(loas)),'word/document.xml'));
  assert.match(items.find(item=>item.text.includes('cálculo das parcelas')).xml,/EdictConferir"\/><\/w:rPr><w:t[^>]*>\[A conferir:/);
  assert.ok(items.some(item=>item.text===fixedTexts(prompt).get('gratuidade')[0]));
});
test('markup outside the contract is refused',()=>{
  for(const text of ['um **negrito aberto','campo {{der}}','duas\nlinhas'])assert.throws(()=>inlineRuns(text),{code:'pleading_block_invalid'});
  assert.throws(()=>resolveFixed([{type:'fixed',name:'outro',values:[]}],fixedTexts(prompt)),{code:'pleading_block_invalid'});
  assert.throws(()=>resolveFixed([{type:'fixed',name:'inss',values:[]}],fixedTexts(prompt)),{code:'pleading_block_invalid'});
  assert.throws(()=>PleadingBlock.parse({type:'paragraph',text:'x',color:'red'}));
});
test('special characters stay as text',async()=>{
  const xml=await part(await renderPleading(base,{...content(consumer),body:[{type:'paragraph',text:'Silva & Filhos <ME> $& "x"\u0001'}]}),'word/document.xml');
  assert.match(xml,/Silva &amp; Filhos &lt;ME&gt; \$&amp; &quot;x&quot;</);
});
test('a base edited in Word is accepted with the marker split, and refused when something is missing',async()=>{
  const split=await edited('word/document.xml',xml=>xml.replace('{{corpo}}</w:t>','{{cor</w:t></w:r><w:r><w:t>po}}</w:t>'));
  assert.match(await part(await renderPleading(split,content(consumer)),'word/document.xml'),/INEXISTÊNCIA DE DÉBITO/);
  const style=await edited('word/styles.xml',xml=>xml.replace('Edict Citação','Outro'));
  assert.deepEqual((await checkBase(style)).missingStyles,['Edict Citação']);
  const marker=await edited('word/document.xml',xml=>xml.replace('{{corpo}}','{{corpoo}}'));
  assert.deepEqual(await checkBase(marker),{missingStyles:[],missingMarkers:['corpo'],invalidMarkers:['corpoo']});
  await assert.rejects(renderPleading(marker,content(consumer)),{code:'pleading_base_invalid'});
  await assert.rejects(checkBase(Buffer.from('texto')),{code:'pleading_base_invalid'});
});
test('a pleading is read back into the same blocks, also after a person edits it in Word',async()=>{
  for(const source of [loas,consumer]){
    const written=content(source),bytes=await renderPleading(base,{...written,place:'Governador Valadares/MG, data da assinatura eletrônica.',names:[]}),read=await readPleading(bytes);
    assert.equal(read.address,written.address);assert.equal(read.city,'Governador Valadares/MG');
    const flat=blocks=>JSON.parse(JSON.stringify(blocks).replace(/\s+/g,' '));
    assert.deepEqual(read.body,flat(written.body));assert.deepEqual(read.attachments,flat(written.attachments));
    // Written again, it is the same document text.
    const again=await part(await renderPleading(base,{...written,...read,address:read.address,place:read.city+', data da assinatura eletrônica.',names:[]}),'word/document.xml');
    assert.deepEqual(paragraphs(again).map(item=>item.text),paragraphs(await part(bytes,'word/document.xml')).map(item=>item.text));
  }
  const zip=await JSZip.loadAsync(await renderPleading(base,content(loas))),path='word/document.xml',xml=await zip.file(path).async('string');
  zip.file(path,xml.replace('</w:body>','<w:p w:rsidR="00AA"><w:r><w:t>Trecho novo com </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>destaque</w:t></w:r></w:p></w:body>'));
  assert.deepEqual((await readPleading(await zip.generateAsync({type:'nodebuffer'}))).attachments.at(-1),{type:'paragraph',text:'Trecho novo com **destaque**'});
  await assert.rejects(readPleading(Buffer.from('x')),{code:'pleading_base_invalid'});
});
