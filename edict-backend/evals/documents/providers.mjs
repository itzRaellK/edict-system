// Fake providers for the documental base: no model is called. 'oracle' answers each contract from the truth of the lot (what a
// perfect model would say), so a run must score 100%; 'noisy' adds known mistakes, so the scorer must find each of them.
// The real provider (vision and text models) is the paid comparison of etapa 9, suspended.
const answer=value=>({model:'fixture',inputTokens:100,outputTokens:20,text:JSON.stringify(value)});
const holderOf=truth=>truth.holder?{name:truth.holder.name,document:truth.holder.cpf}:{name:null,document:null};

export function oracle(lot,{mistakes=[]}={}){
  const wrong=kind=>mistakes.find(item=>item.kind===kind);
  return {calls:[],async respond(call){
    this.calls.push(call.schemaName);
    if(call.schemaName==='document_quality_pages'||call.schemaName==='document_quality_page_brief'){
      const pages=JSON.parse(call.input[0].content[1].text).originalPages;
      return answer({pages:pages.map(number=>{
        const truth=lot.pages[number-1];
        let holder=holderOf(truth);
        if(wrong('holder')?.page===number)holder={name:lot.pages.find(item=>item.holder)?.holder.name??null,document:wrong('holder').cpf};
        const findings=truth.kind==='blank'?[{kind:'blank',detail:'Página em branco.'}]:truth.quality==='bad'?[{kind:'unreadable',detail:'Texto ilegível.'}]:[];
        // The text only when the transcription is asked (etapa 7); an unreadable page is marked, never completed.
        const asked=call.instructions.includes('[ilegível]');
        const noise=wrong('transcription')?.page===number?wrong('transcription'):null;
        // 'guess': a model that completes an unreadable page instead of marking it (what the scorer must catch).
        const text=truth.quality==='bad'&&wrong('guess')?.page!==number?'[ilegível]':noise?noise.apply(truth.text):truth.text;
        return {page:number,type:wrong('type')?.page===number?wrong('type').type:truth.type??'',identification:truth.text.slice(0,300)||'Página em branco.',findings,
          rotationCorrection:truth.rotate?360-truth.rotate:0,holder,...(asked?{text}:{})};
      })});
    }
    if(call.schemaName==='document_quality_grouping'){
      const split=wrong('split');
      const documents=lot.documents.flatMap(document=>split&&document.pages.length>1&&document.pages[0]===split.page
        ?document.pages.map(page=>({type:document.type[0],pages:[page]})):[{type:wrong('group-type')?.type??document.type[0],pages:document.pages}]);
      return answer({documents,reviewPages:[]});
    }
    if(call.schemaName==='document_treatment_facts'){
      const {units}=JSON.parse(call.input[0].content);
      return answer({facts:units.map(unit=>({ref:unit.ref,text:unit.text.split('\n').join(' ')})).filter(fact=>fact.text),limits:[]});
    }
    if(call.schemaName==='document_treatment_summary'){
      const {kind,facts}=JSON.parse(call.input[0].content);
      return answer({kind:kind??lot.documents[0].type[0],summary:'Resumo do documento fictício.',points:facts.map(fact=>({ref:fact.ref,text:fact.text})),uncertainties:[],personNames:[],subject:null});
    }
    throw new Error('contrato sem resposta no oráculo: '+call.schemaName);
  }};
}
