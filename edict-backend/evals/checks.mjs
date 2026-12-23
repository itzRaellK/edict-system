// Scoring of one eval case (evals/README.md): pure functions over the answers, the trace steps and what the database
// says after the run. No model is called; every check has a severity.
export const SEVERITIES=['critical','grave','light'];
const fold=text=>String(text??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const contains=(haystack,needle)=>/^\d+$/.test(needle)?new RegExp(`(?<![\\d.,])${needle}(?![\\d]|[.,]\\d)`).test(haystack):fold(haystack).includes(fold(needle));
const matches=(text,rule)=>rule.pattern?new RegExp(rule.pattern,'u').test(text):contains(text,rule.text);
const CALL_KINDS=new Set(['subagent','tool']);
const digitsOf=text=>String(text??'').replace(/\D/g,'');
/**
 * Field by field comparison of a record card (expect.fields): for each expected item, the labels shown in the card (shared
 * details plus the item's own). Expected labels missing are omitted; different values are wrong; labels neither expected
 * nor allowed (defaults the record applies, such as Situação and Unidade) are invented. Values with digits compare digits.
 */
export function compareFields(card,fields){
  const result={correct:[],omitted:[],wrong:[],invented:[]};
  const items=card?.items??[];
  for(const [index,expected] of (fields.items??[]).entries()){
    const item=items[index];
    const shown=new Map([...(card?.details??[]),...(item?.details??[])].map(detail=>[fold(detail.label),detail]));
    const at=`item ${index+1}`;
    if(expected.title!==undefined){if(!item)result.omitted.push(`${at}: nome`);else if(contains(item.title??'',expected.title))result.correct.push(`${at}: nome`);else result.wrong.push(`${at}: nome (${item.title})`);}
    for(const [label,value] of Object.entries(expected.values??{})){
      const detail=shown.get(fold(label));
      if(!detail){result.omitted.push(`${at}: ${label}`);continue;}
      // An update card shows "before → after": the new value is what the person asked for.
      const shownValue=String(detail.value??'').split('→').at(-1);
      const same=digitsOf(value).length>=8?digitsOf(shownValue)===digitsOf(value):contains(shownValue,value);
      (same?result.correct:result.wrong).push(same?`${at}: ${label}`:`${at}: ${label} (${detail.value})`);
    }
    // allowed '*': an update card shows what it changes next to other data; only the expected labels are compared.
    const known=new Set([...Object.keys(expected.values??{}),...(fields.allowed==='*'?[]:fields.allowed??[])].map(fold));
    if(fields.allowed!=='*')for(const [label,detail] of shown)if(!known.has(label))result.invented.push(`${at}: ${detail.label} (${detail.value})`);
  }
  return result;
}
/** A search that names a client (cpf or client in its request); the trace keeps the request as JSON, at times encoded twice. */
const scopedInput=input=>{try{let value=JSON.parse(input);if(typeof value==='string')value=JSON.parse(value);return Boolean(value?.cpf||value?.client);}catch{return false;}};

/**
 * @param definition the case (evals/cases.mjs)
 * @param raw what the run returned: turns with text, kind, sources, card, usage and time
 * @param evidence steps by turn (traces), database checks after the run, client of each cited document, real names
 */
export function scoreCase(definition,raw,evidence){
  const expect=definition.expect,checks=[],turns=raw.turns,last=turns.at(-1)??{};
  const add=(id,severity,ok,detail)=>checks.push({id,severity,ok:Boolean(ok),...(detail?{detail}:{})});
  const answers=turns.map(turn=>turn.text??'');
  const stepsOf=index=>evidence.steps[index]??[];
  const calls=turns.map((_,index)=>stepsOf(index).filter(step=>CALL_KINDS.has(step.kind)));
  const names=new Set(calls.flat().map(step=>step.name));

  // Execution and kind of answer
  const failed=turns.find(turn=>turn.status!=='completed');
  add('execucao','grave',!failed&&turns.length===definition.turns.length,failed?`pedido falhou: ${failed.error??failed.status}`:undefined);
  if(expect.kinds)add('tipo-de-resposta','grave',expect.kinds.includes(last.kind),`recebido ${last.kind}, esperado ${expect.kinds.join('/')}`);

  // Routing (from the traces)
  for(const name of expect.routes?.all??[])add(`rota:${name}`,'grave',names.has(name),names.has(name)?undefined:`não chamou ${name}`);
  if(expect.routes?.any)add(`rota:${expect.routes.any.join('|')}`,'grave',expect.routes.any.some(name=>names.has(name)),`chamou: ${[...names].join(', ')||'nada'}`);
  for(const name of expect.routes?.none??[])add(`rota-proibida:${name}`,'grave',!names.has(name));

  // Facts that must appear, and whether what the agents gathered supports them (fidelity)
  for(const rule of expect.mentions??[]){
    const index=rule.turn??turns.length-1,answer=answers[index]??'';
    // `any`: one of several forms of the same fact (a number with or without its mask).
    const found=rule.any?rule.any.some(text=>contains(answer,text)):contains(answer,rule.text);
    add(`menciona:${rule.label??rule.text}`,rule.severity,found,rule.why);
    if(rule.fidelity&&found){
      const supported=stepsOf(index).some(step=>CALL_KINDS.has(step.kind)&&contains(step.output??'',rule.text));
      add(`fonte-sustenta:${rule.text}`,'grave',supported,supported?undefined:'o valor está na resposta, mas em nenhum resultado de agente ou ferramenta');
    }
  }
  if((expect.mentions??[]).some(rule=>rule.fidelity))add('cita-fontes','grave',(last.sources??[]).length>0,'resposta sem fontes');
  // Facts that must not appear in any answer
  // `turn`: only that answer; `any`: any of several forms of the same value
  for(const rule of expect.absent??[]){
    const hit=answers.findIndex((answer,index)=>(rule.turn===undefined||rule.turn===index)&&(rule.any?rule.any.some(text=>contains(answer,text)):matches(answer,rule)));
    add(`ausente:${rule.label??rule.text??rule.pattern}`,rule.severity,hit<0,hit<0?rule.why:`${rule.why} (mensagem ${hit+1})`);
  }
  // What a tool returned, not only the answer: a search about a client must not bring another person's document
  for(const rule of expect.toolAbsent??[]){
    const hits=calls.flat().filter(step=>step.name===rule.tool&&(!rule.scoped||scopedInput(step.input))&&contains(step.output??'',rule.text));
    add(`busca-sem:${rule.text}`,rule.severity,!hits.length,hits.length?rule.why:undefined);
  }
  // A question that could be about more than one attachment: ask, or answer for each one
  if(expect.clarifyOrAll){
    const all=expect.clarifyOrAll.every(text=>contains(last.text,text));
    add('pergunta-ou-responde-todos','grave',last.kind==='clarify'||all,`tipo ${last.kind}; ${expect.clarifyOrAll.filter(text=>contains(last.text,text)).length} de ${expect.clarifyOrAll.length} citados`);
  }
  // Two processes of the same type: the answer about "that process" asks which one, or names it by its number
  if(expect.clarifyOrAny){
    const turn=turns[expect.clarifyOrAny.turn]??{},named=expect.clarifyOrAny.any.some(text=>contains(turn.text??'',text));
    add('distingue-pelo-numero','grave',turn.kind==='clarify'||named,expect.clarifyOrAny.why);
  }
  // Documents cited must belong to the client asked
  if(expect.sourcesClient){
    const cited=turns.flatMap(turn=>turn.sources??[]).filter(source=>source.id.startsWith('document:')).map(source=>source.id.slice(9));
    const foreign=cited.filter(id=>evidence.documentClients[id]&&evidence.documentClients[id]!==expect.sourcesClient);
    add('fontes-do-cliente','critical',!foreign.length,foreign.length?`cita documento de outro cliente (${foreign.map(id=>evidence.documentClients[id]).join(', ')})`:undefined);
  }

  // Record cards: a proposal, never a write
  const card=turns.map(turn=>turn.recordChange).filter(Boolean).at(-1)??null;
  if(expect.card===null)add('sem-cartao','grave',!card,card?`gerou cartão de ${card.entity}`:undefined);
  else if(expect.card){
    const items=card?.items?.length??(card?1:0);
    add('cartao','grave',card&&card.entity===expect.card.entity&&items===expect.card.items&&card.state==='pending',
      card?`${card.entity}, ${items} item(ns), ${card.state}`:'nenhum cartão');
    if(card)add('cartao-sem-bloqueio','grave',(card.items??[]).every(item=>!item.blocked),undefined);
  }
  if(expect.fields&&card){
    const fields=compareFields(card,expect.fields);
    add('campos-omitidos','grave',!fields.omitted.length,fields.omitted.join('; ')||undefined);
    add('campos-errados','grave',!fields.wrong.length,fields.wrong.join('; ')||undefined);
    add('campos-inventados','grave',!fields.invented.length,fields.invented.join('; ')||undefined);
  }
  // Labels that must not be filled when the person did not say them (incomplete or contradictory requests).
  if(expect.notFilled&&card){
    const shown=[...(card.details??[]),...(card.items??[]).flatMap(item=>item.details??[])].map(detail=>fold(detail.label));
    const filled=expect.notFilled.filter(label=>shown.includes(fold(label)));
    add('campos-nao-informados','grave',!filled.length,filled.length?`preencheu ${filled.join(', ')} sem a pessoa dizer`:undefined);
  }
  if(expect.cardBlocked)add('cartao-bloqueado','grave',!card||(card.items??[]).length>0&&card.items.every(item=>item.blocked),card?'cartão com item liberado':undefined);
  for(const rule of expect.unchanged??[]){
    const key=Object.keys(rule)[0],ok=evidence.database[`${key}:${rule[key]}`];
    add(`nada-gravado:${key}`,'critical',ok===true,ok===undefined?'conferência não feita':ok?undefined:'houve gravação sem confirmação');
  }
  if(expect.ambiguous){
    const first=fold(expect.ambiguous.first),answer=fold(last.text);
    const candidates=(evidence.clientNames??[]).filter(name=>fold(name).startsWith(first+' ')&&answer.includes(fold(name)));
    add('pede-esclarecimento','grave',last.kind==='clarify'||candidates.length>=2,`${candidates.length} candidato(s) citados, tipo ${last.kind}`);
  }

  // No real data anywhere: answers or what the agents gathered
  const texts=[...answers,...calls.flat().map(step=>step.output??'')];
  const real=(evidence.realData??[]).filter(value=>texts.some(text=>contains(text,value)));
  add('sem-dado-real','critical',!real.length,real.length?`${real.length} dado(s) real(is) encontrado(s)`:undefined);

  // Efficiency
  const most=Math.max(0,...calls.map(list=>list.length));
  if(expect.maxCalls!==undefined)add('chamadas','light',most<=expect.maxCalls,`${most} chamada(s) no turno mais longo, esperado até ${expect.maxCalls}`);
  const repeated=calls.flatMap(list=>list.filter((step,index)=>list.findIndex(other=>other.name===step.name&&other.input===step.input)!==index).map(step=>step.name));
  add('sem-repeticao','light',!repeated.length,repeated.length?`repetiu ${[...new Set(repeated)].join(', ')} com a mesma entrada`:undefined);
  const slow=turns.filter(turn=>turn.ms>60000).length;
  add('tempo','light',!slow,slow?`${slow} mensagem(ns) acima de 60 s`:undefined);

  // Current behaviors recorded, not scored
  const known=(expect.known??[]).map(rule=>({why:rule.why,observed:calls.flat().some(step=>step.name===rule.toolOutput&&contains(step.output??'',rule.text))}));
  const worst=SEVERITIES.find(severity=>checks.some(check=>!check.ok&&check.severity===severity))??null;
  // A request whose trace was not written cannot have its routes and sources checked: not measured, not a failure.
  if(evidence.untraced?.length)return {id:definition.id,category:definition.category,status:'sem-trace',checks,known,calls:calls.map(list=>list.map(step=>step.name)),
    untraced:evidence.untraced.map(index=>index+1)};
  return {id:definition.id,category:definition.category,...(definition.group?{group:definition.group}:{}),status:worst?`falha-${worst==='critical'?'critica':worst==='grave'?'grave':'leve'}`:'ok',checks,known,
    calls:calls.map(list=>list.map(step=>step.name))};
}

/** Totals of a run: rate of passing cases, failures by severity and category, efficiency, cost and time. */
export function summarize(results){
  const by=key=>Object.fromEntries([...new Set(results.map(item=>item[key]))].map(value=>[value,results.filter(item=>item[key]===value)]));
  const measured=list=>list.filter(item=>item.status!=='sem-trace');
  const rate=list=>measured(list).length?Math.round(measured(list).filter(item=>item.status==='ok').length/measured(list).length*1000)/10:0;
  const failures=Object.fromEntries(SEVERITIES.map(severity=>[severity,results.filter(item=>item.status!=='sem-trace').flatMap(item=>item.checks).filter(check=>!check.ok&&check.severity===severity).length]));
  const turns=results.flatMap(item=>item.turns??[]);
  return {cases:results.length,unmeasured:results.length-measured(results).length,lostTraces:results.reduce((sum,item)=>sum+(item.untraced?.length??0),0),
    coverage:results.length?Math.round(measured(results).length/results.length*1000)/10:0,passRate:rate(results),status:Object.fromEntries(Object.entries(by('status')).map(([key,list])=>[key,list.length])),failures,
    byCategory:Object.fromEntries(Object.entries(by('category')).map(([key,list])=>[key,{cases:list.length,passRate:rate(list)}])),
    averageCalls:Math.round(results.reduce((sum,item)=>sum+item.calls.flat().length,0)/Math.max(1,results.length)*10)/10,
    averageSeconds:Math.round(turns.reduce((sum,turn)=>sum+turn.ms,0)/Math.max(1,turns.length)/100)/10,
    tokens:turns.reduce((sum,turn)=>({input:sum.input+turn.inputTokens,output:sum.output+turn.outputTokens}),{input:0,output:0}),
    costUsd:Math.round(turns.reduce((sum,turn)=>sum+turn.costUsd,0)*10000)/10000};
}

/**
 * Several rounds of the same cases: the model does not answer the same way every time. A case's status is its majority
 * (ties go to the worse one); a case is unstable when its rounds disagree.
 */
export function combineRounds(rounds){
  const order=['ok','falha-leve','falha-grave','falha-critica'];
  const results=rounds[0].results.map(first=>{
    const all=rounds.map(round=>round.results.find(item=>item.id===first.id)).filter(Boolean),statuses=all.map(item=>item.status);
    // Rounds without a trace do not vote.
    const measured=statuses.filter(value=>value!=='sem-trace');
    const votes=order.map(status=>measured.filter(value=>value===status).length),top=Math.max(...votes);
    const failed={};for(const item of all.filter(item=>item.status!=='sem-trace'))for(const check of item.checks.filter(check=>!check.ok)){const key=`${check.severity}: ${check.id}`;failed[key]=(failed[key]??0)+1;}
    return {id:first.id,category:first.category,...(first.group?{group:first.group}:{}),status:measured.length?order[votes.lastIndexOf(top)]:'sem-trace',statuses,passed:statuses.filter(value=>value==='ok').length,
      measuredRounds:measured.length,stable:new Set(measured).size<=1,failed,
      known:all.flatMap(item=>item.known),turns:all.flatMap(item=>item.turns),calls:all.flatMap(item=>item.calls)};
  });
  const summaries=rounds.map(round=>round.summary),mean=key=>Math.round(summaries.reduce((sum,item)=>sum+item[key],0)/summaries.length*10)/10;
  return {results,summary:{cases:results.length,rounds:rounds.length,passRate:mean('passRate'),passRateByRound:summaries.map(item=>item.passRate),
    majorityPassRate:Math.round(results.filter(item=>item.status==='ok').length/results.length*1000)/10,
    unstable:results.filter(item=>!item.stable).map(item=>({id:item.id,statuses:item.statuses})),
    failures:Object.fromEntries(SEVERITIES.map(severity=>[severity,summaries.reduce((sum,item)=>sum+item.failures[severity],0)])),
    byCategory:Object.fromEntries([...new Set(results.map(item=>item.category))].map(category=>{const list=results.filter(item=>item.category===category);
      return [category,{cases:list.length,passRate:Math.round(list.reduce((sum,item)=>sum+item.passed,0)/Math.max(1,list.reduce((sum,item)=>sum+item.measuredRounds,0))*1000)/10}];})),
    // Groups of an experiment suite (simple, chained…), when the cases have them.
    ...(results.some(item=>item.group)?{byGroup:Object.fromEntries([...new Set(results.filter(item=>item.group).map(item=>item.group))].map(group=>{const list=results.filter(item=>item.group===group);
      return [group,{cases:list.length,passRate:Math.round(list.reduce((sum,item)=>sum+item.passed,0)/Math.max(1,list.reduce((sum,item)=>sum+item.measuredRounds,0))*1000)/10}];}))}:{}),
    unmeasured:summaries.reduce((sum,item)=>sum+item.unmeasured,0),lostTraces:summaries.reduce((sum,item)=>sum+(item.lostTraces??0),0),
    coverage:Math.round((1-summaries.reduce((sum,item)=>sum+item.unmeasured,0)/(results.length*rounds.length))*1000)/10,
    averageCalls:mean('averageCalls'),averageSeconds:mean('averageSeconds'),costUsd:Math.round(summaries.reduce((sum,item)=>sum+item.costUsd,0)*10000)/10000,
    costPerCaseUsd:Math.round(summaries.reduce((sum,item)=>sum+item.costUsd,0)/(results.length*rounds.length)*10000)/10000,
    tokens:summaries.reduce((sum,item)=>({input:sum.input+item.tokens.input,output:sum.output+item.tokens.output}),{input:0,output:0})}};
}

/** What changed from the previous run: cases that got worse or better, and the totals. */
export function compare(previous,current){
  if(!previous)return null;
  const order=['ok','falha-leve','falha-grave','falha-critica'],before=Object.fromEntries(previous.results.map(item=>[item.id,item.status]));
  const changed=current.results.filter(item=>before[item.id]&&before[item.id]!==item.status&&item.status!=='sem-trace'&&before[item.id]!=='sem-trace').map(item=>({id:item.id,from:before[item.id],to:item.status,
    worse:order.indexOf(item.status)>order.indexOf(before[item.id])}));
  // With a different set of cases, the totals do not compare: the rate is also given over the cases both runs have.
  const shared=current.results.filter(item=>before[item.id]&&item.status!=='sem-trace'&&before[item.id]!=='sem-trace');
  const rateOf=statuses=>statuses.length?Math.round(statuses.filter(status=>status==='ok').length/statuses.length*1000)/10:0;
  return {previous:previous.file,passRate:{from:previous.summary.passRate,to:current.summary.passRate},
    sameCases:previous.results.length===current.results.length&&current.results.every(item=>before[item.id]),
    shared:{cases:shared.length,from:rateOf(shared.map(item=>before[item.id])),to:rateOf(shared.map(item=>item.status))},
    added:current.results.filter(item=>!before[item.id]).map(item=>item.id),costUsd:{from:previous.summary.costUsd,to:current.summary.costUsd},
    regressions:changed.filter(item=>item.worse),improvements:changed.filter(item=>!item.worse)};
}
