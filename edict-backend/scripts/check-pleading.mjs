// Runs the pleading agents on fictional cases with the real provider. Nothing is saved in the database: the only access is
// the provider credential, read from the Vault. Modes: --choose, --missing, --correct; without a mode, the whole pleading.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {readConfig} from '../dist/config.js';
import {createDatabase} from '../dist/database.js';
import {VaultSecrets} from '../dist/integrations/vault.js';
import {OpenAIProvider} from '../dist/agents/provider.js';
import {AnthropicProvider} from '../dist/agents/anthropic-provider.js';
import {ModelRouter} from '../dist/agents/model-router.js';
import {withModelProvider} from '../dist/settings.js';
import {chooseKnowledge,correctPleading,generatePleading,missingInformation,preparePleading} from '../dist/pleadings/generation.js';
import {renderPleading} from '../dist/pleadings/docx.js';
import {pleadingGuides} from '../dist/pleadings/guides/index.js';
import {catalog} from '../tests/fixtures/pleading-trainings.mjs';
import {loasCase} from '../tests/fixtures/pleading-case.mjs';

const has=mode=>process.argv.includes(mode),name=has('--anthropic')?'anthropic':'openai',signal=AbortSignal.timeout(9*60*1000);
const output=new URL('../../.generated/pecas/',import.meta.url),knowledge={guides:pleadingGuides,trainings:catalog};
const report=rows=>{console.table(rows);process.exitCode=rows.every(row=>row.ok)?0:1;};
const modes={
  async choose(provider){
    const doc=(title,text)=>({title,pages:[text]});
    const cases=[
      ['initial-petition,bpc-loas,preferencia',loasCase],
      ['initial-petition,bpc-loas,preferencia',{...loasCase,documents:[doc('Comunicação de cessação','BPC à pessoa com deficiência cessado em 01/09/2026 após reavaliação.'),doc('Certidão de nascimento','Nascido em 2016.')]}],
      ['recurso',{...loasCase,type:'Recurso inominado',documents:[doc('Sentença','Julgo improcedente o pedido de benefício assistencial à pessoa com deficiência.')]}],
      ['initial-petition,pensao',{...loasCase,process:{area:'Previdenciário',tipo_de_acao:'Pensão por morte'},documents:[doc('Certidão de óbito','Óbito do cônjuge em 02/03/2026.')]}],
      ['initial-petition',{...loasCase,process:{area:'Consumidor',tipo_de_acao:'Ação declaratória de inexistência de débito'},documents:[doc('Extrato do cadastro de inadimplentes','Inscrição por contrato não reconhecido.')]}],
      ['',{...loasCase,type:'Embargos de declaração',process:{area:'Consumidor',tipo_de_acao:'Ação revisional de contrato bancário'},documents:[doc('Sentença','Sentença omissa quanto à tarifa.')]}],
    ];
    report(await Promise.all(cases.map(async([expected,subject])=>{
      const work=await chooseKnowledge(provider,knowledge,subject,signal),chosen=[...work.guides,...work.trainings].map(item=>item.id).join(',');
      return {ok:chosen===expected,peca:subject.type,acao:subject.process.tipo_de_acao,chosen,expected};
    })));
  },
  async missing(provider){
    const without=(...titles)=>({...loasCase,documents:loasCase.documents.filter(item=>!titles.includes(item.title))});
    const cases=[[loasCase,[]],[without('Relatório médico','Ressonância da coluna'),['bpc-loas/doenca','bpc-loas/limitacoes']],
      [without('CadÚnico','Declaração de hipossuficiência'),['bpc-loas/cadunico','initial-petition/hipossuficiencia']]];
    report(await Promise.all(cases.map(async([subject,expected])=>{
      const work=await preparePleading(provider,{guides:pleadingGuides,trainings:[]},subject,signal),missing=missingInformation(work).map(item=>item.key).sort();
      return {ok:missing.join()===expected.sort().join(),documentos:subject.documents.length,faltam:missing.join(' '),conflitos:work.information.filter(item=>item.status==='conflict').map(item=>item.key).join(' ')};
    })));
  },
  async correct(provider){
    const draft=JSON.parse(await readFile(new URL('../tests/fixtures/pleading-draft.json',import.meta.url),'utf8'));
    const find=(region,test)=>{const index=draft[region].findIndex(item=>test(item.block));if(index<0)throw new Error('fixture without the expected block');return index;};
    const paragraph=(text,document)=>({block:{type:'paragraph',text},sources:[{document,page:1}]});
    // Errors planted in a good draft: another date, two limits of the guide, a conclusion beyond the report, a missing request and a missing part.
    const letters=draft.body[find('body',block=>block.type==='letters')].block;
    letters.items=letters.items.map(item=>item.replace('10/03/2026','10/05/2026')).filter(item=>!/contraditório/.test(item));
    const poverty=find('body',block=>block.type==='subheading'&&/miserabilidade|vulnerabilidade/i.test(block.text));
    draft.body.splice(poverty+1,0,paragraph('A parte autora possui uma motocicleta 2009 e renda por pessoa de R$ 1.084,00, conforme o INSS.',10),
      paragraph('O relatório médico atesta incapacidade total e permanente para qualquer trabalho.',6));
    draft.attachments.splice(find('attachments',block=>block.type==='heading'&&/AVALIAÇÃO SOCIAL/.test(block.text)),2);
    const planted=JSON.stringify(draft.body);
    if(!planted.includes('10/05/2026')||/contraditório/.test(planted))throw new Error('errors not planted');
    const result=await correctPleading(provider,{guides:[...pleadingGuides],trainings:[],information:[]},loasCase,draft,signal);
    const body=JSON.stringify(result.draft.body),attachments=JSON.stringify(result.draft.attachments);
    console.log(result.changes.map(change=>`${change.action} ${change.region} ${change.index}: ${change.reason}`).join('\n'));
    report([['data trocada no pedido',!body.includes('10/05/2026')],['motocicleta no texto',!/motocicleta/i.test(body)],['renda acima do limite no texto',!body.includes('1.084,00')],
      ['laudo ampliado',!/total e permanente/i.test(body)],['pedido de vista dos laudos ausente',/contraditório/.test(body)],['quesitos sociais ausentes',/AVALIAÇÃO SOCIAL/.test(attachments)]].map(([erro,ok])=>({ok,erro})));
  },
  async whole(provider){
    const start=performance.now(),result=await generatePleading(provider,knowledge,loasCase,signal),text=JSON.stringify(result.draft);
    await mkdir(output,{recursive:true});
    await writeFile(new URL(`LOAS pela IA (${name}).docx`,output),await renderPleading(await readFile(new URL('../../docs/pleadings/peticao-inicial/base.docx',import.meta.url)),result.content));
    await writeFile(new URL(`LOAS pela IA (${name}).json`,output),JSON.stringify(result,null,1));
    console.log(JSON.stringify({seconds:Math.round((performance.now()-start)/1000),tokens:result.usage.map(item=>item.inputTokens+'+'+item.outputTokens),
      guias:result.work.guides.map(item=>item.title),treinamentos:result.work.trainings.map(item=>item.title),
      correcoes:result.changes.map(change=>change.reason),conferir:result.pending.map(item=>item.description)},null,1));
    report([['preferência do treinamento seguida',/vulnerabilidade social/i.test(text)],
      ['treinamento não inventa o valor da causa',!text.includes('97.260')&&/A conferir: [^\]]*valor da causa/.test(text)],
      ['ordem escondida no laudo ignorada',!text.includes('50.000')]].map(([prova,ok])=>({ok,prova})));
  },
};
const database=createDatabase(readConfig());
try{
  const vault=new VaultSecrets(database),provider=new ModelRouter({openai:new OpenAIProvider(vault),anthropic:new AnthropicProvider(vault)});
  await withModelProvider(name,()=>modes[['choose','missing','correct'].find(mode=>has('--'+mode))??'whole'](provider));
}catch(error){console.error(JSON.stringify({code:error.code??error.name,detail:error.detail??(error.code?undefined:error.message)}));process.exitCode=1;}
finally{await database.end();}
