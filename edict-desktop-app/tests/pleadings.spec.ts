import {test,expect,_electron,type ElectronApplication,type Page} from '@playwright/test';
import {createServer,type Server,type IncomingMessage,type ServerResponse} from 'node:http';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join,resolve,dirname,basename} from 'node:path';

test.describe.configure({timeout:90000});
const root=resolve(fileURLToPath(new URL('../',import.meta.url))),uid=(n:number)=>'50000000-0000-4000-8000-'+String(n).padStart(12,'0');
const person={id:uid(1),name:'Advogada Exemplo',unit:{id:uid(2),name:'Unidade'},sector:{id:uid(3),name:'Jurídico'},role:{id:uid(4),name:'Colaborador',code:'member'}};
const type={id:uid(5),name:'Petição inicial',hasBase:true},kase={id:uid(6),label:'Maria Fictícia da Silva · BPC/LOAS'};
let server:Server,app:ElectronApplication,page:Page,directory:string,reads:number,uploads:{after:string|null;bytes:number}[],pleading:Record<string,any>|null,created:any;
let drafts:Record<string,any>[],pending:Record<string,any>[];
const when='2026-12-18T14:00:00Z',row=()=>({...pleading,pendingCount:pending.filter(item=>!item.resolved).length,draftId:drafts[0]?.id??null,draftNumber:drafts[0]?.number??null});
const detail=()=>({pleading:row(),pending,drafts,knowledge:drafts.length?[{title:'BPC/LOAS: petição inicial',training:false},{title:'Preferências do escritório',training:true}]:[]});
/** The agents finish after a few readings of the page. */
function finish(){
 if(pleading?.situation!=='generating'||++reads<2)return;
 pleading.situation='reviewing';drafts=[{id:uid(20),number:1,origin:'generated',author:person.name,createdAt:when}];
 pending=[{id:uid(30),origin:'text',description:'cálculo do valor da causa',resolved:false,resolvedBy:null},{id:uid(31),origin:'note',description:'Há divergência quanto à profissão entre a procuração e o processo administrativo.',resolved:false,resolvedBy:null}];
}
async function serve(request:IncomingMessage,response:ServerResponse){
 const url=new URL(request.url!,'http://fixture'),json=(value:unknown,status=200)=>{response.writeHead(status,{'content-type':'application/json'}).end(JSON.stringify(value));},done=()=>{response.writeHead(204).end();};
 const chunks:Buffer[]=[];for await(const chunk of request)chunks.push(chunk as Buffer);const body=Buffer.concat(chunks);
 if(url.pathname.startsWith('/auth/v1/token')){
  const payload=Buffer.from(JSON.stringify({sub:uid(9),exp:Math.floor(Date.now()/1000)+3600})).toString('base64url');
  return json({access_token:'eyJhbGciOiJIUzI1NiJ9.'+payload+'.signature',refresh_token:'fixture',token_type:'bearer',expires_in:3600,user:{id:uid(9),email:'pessoa@example.com',aud:'authenticated',role:'authenticated'}});
 }
 if(url.pathname==='/rest/v1/rpc/get_my_profile')return json(person);
 if(url.pathname.startsWith('/v1/sophia/conversations'))return json({items:[],nextCursor:null});
 if(url.pathname==='/v1/pleadings/options')return json({types:[type],people:[{id:person.id,name:person.name}]});
 if(url.pathname==='/v1/pleadings/cases')return json({options:[kase],nextOffset:null});
 if(url.pathname==='/v1/pleadings'&&request.method==='POST'){
  created=JSON.parse(body.toString());reads=0;
  pleading={id:created.id,caseId:kase.id,clientId:uid(7),clientName:'Maria Fictícia da Silva',matterType:'Benefício de Prestação Continuada (BPC/LOAS)',lawsuitNumber:null,protocolNumber:null,type:type.name,
   responsible:person.name,situation:'generating',errorCode:null,status:'active',updatedAt:when,instructions:created.instructions,concludedAt:null};
  return json(detail(),201);
 }
 if(url.pathname==='/v1/pleadings'){finish();return json({rows:pleading?[row()]:[],nextCursor:null});}
 if(url.pathname===`/v1/pleadings/drafts/${uid(20)}/content`){response.writeHead(200,{'content-disposition':"attachment; filename*=UTF-8''peca.docx"}).end('PK conteudo');return;}
 const resolved=/^\/v1\/pleadings\/pending\/(.+)$/.exec(url.pathname);
 if(resolved){pending.find(item=>item.id===resolved[1])!.resolved=JSON.parse(body.toString()).resolved;return done();}
 if(pleading&&url.pathname===`/v1/pleadings/${pleading.id}`){finish();return json(detail());}
 if(url.pathname.endsWith('/drafts')){uploads.push({after:url.searchParams.get('after'),bytes:body.length});drafts.unshift({id:uid(21),number:2,origin:'uploaded',author:person.name,createdAt:when});return done();}
 if(url.pathname.endsWith('/conclude')){pleading!.situation='concluded';return done();}
 if(url.pathname.endsWith('/delete')){pleading=null;return done();}
 json({},404);
}
test.beforeEach(async()=>{
 reads=0;uploads=[];pleading=null;drafts=[];pending=[];created=null;
 directory=await mkdtemp(join(root,'.cache/pleadings-ui-'));server=createServer((request,response)=>{void serve(request,response);});
 await new Promise<void>(ready=>server.listen(0,'127.0.0.1',ready));
 const address='http://127.0.0.1:'+(server.address() as {port:number}).port,environment:Record<string,string>={};
 for(const [key,value] of Object.entries(process.env))if(value!==undefined&&key!=='ELECTRON_RUN_AS_NODE'&&key!=='EDICT_DEV_SERVER_URL')environment[key]=value;
 app=await _electron.launch({args:[root],env:{...environment,EDICT_START_HIDDEN:'1',EDICT_USER_DATA_DIR:directory,SUPABASE_URL:address,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_local_fixture'}});
 await app.evaluate(({},endpoint)=>{const native=globalThis.fetch;globalThis.fetch=(input,init)=>{const url=typeof input==='string'?input:input instanceof URL?input.toString():input.url;
  return native(url.startsWith('http://127.0.0.1:3100/')?url.replace('http://127.0.0.1:3100',endpoint):input,init);};},address);
 page=await app.firstWindow();await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.setAudioMuted(true));await page.emulateMedia({reducedMotion:'reduce'});
 await page.getByLabel('E-mail corporativo').fill('pessoa@example.com');await page.getByLabel('Senha',{exact:true}).fill('fixture-password');
 await page.getByRole('button',{name:'Entrar',exact:true}).click();
 await page.getByRole('dialog',{name:'Chamar a Sophia pela voz?'}).getByRole('button',{name:'Agora não'}).click();
});
test.afterEach(async()=>{
 await app?.close();await new Promise<void>(closed=>server.close(()=>closed()));
 const target=resolve(directory);if(dirname(target)!==resolve(root,'.cache')||!basename(target).startsWith('pleadings-ui-'))throw new Error('Unexpected fixture directory.');
 await rm(target,{recursive:true,force:true});
});

test('a pleading goes from the request to the conclusion',async({},info)=>{
 await page.getByRole('button',{name:'Peças',exact:true}).click();
 await expect(page.getByText('Nenhuma peça criada.')).toBeVisible();
 await page.getByRole('button',{name:'Nova peça',exact:true}).click();
 const form=page.getByRole('dialog',{name:'Nova peça'}),send=form.getByRole('button',{name:'Escrever peça'});
 await expect(form.getByRole('combobox',{name:'Tipo de peça'})).toHaveValue(type.name);await expect(form.getByRole('combobox',{name:'Responsável que assina'})).toHaveValue(person.name);
 await expect(send).toBeDisabled();
 await form.getByRole('combobox',{name:'Processo'}).click();await page.getByRole('option',{name:kase.label}).click();
 await form.getByLabel('Orientação (opcional)').fill('Destacar o vínculo encerrado.');await page.screenshot({path:info.outputPath('nova.png')});
 await send.click();
 const dialog=page.getByRole('dialog',{name:'Petição inicial · Maria Fictícia da Silva'});
 await expect(dialog.getByText(/^Escrevendo/)).toBeVisible();
 expect(created).toMatchObject({caseId:kase.id,typeId:type.id,responsibleId:person.id,instructions:'Destacar o vínculo encerrado.'});
 await expect(dialog.getByText('A conferir (2)')).toBeVisible({timeout:20000});await expect(dialog.getByText('Treinamento das Memórias')).toBeVisible();
 await page.screenshot({path:info.outputPath('conferencia.png')});
 await dialog.getByRole('checkbox',{name:'cálculo do valor da causa'}).click();await expect(dialog.getByText('A conferir (1)')).toBeVisible();
 const saved=join(directory,'baixada.docx'),edited=join(directory,'editada.docx');await writeFile(edited,'PK editada');
 await app.evaluate(({dialog:native},paths)=>{native.showSaveDialog=(async()=>({canceled:false,filePath:paths[0]})) as never;native.showOpenDialog=(async()=>({canceled:false,filePaths:[paths[1]]})) as never;},[saved,edited]);
 await dialog.getByRole('button',{name:'Baixar versão 1'}).click();await expect(page.getByText('Peça baixada.')).toBeVisible();expect(await readFile(saved,'utf8')).toBe('PK conteudo');
 await dialog.getByRole('button',{name:'Enviar versão editada'}).click();await expect(dialog.getByText('Versão 2 (atual)')).toBeVisible();expect(uploads).toEqual([{after:'1',bytes:10}]);
 await dialog.getByRole('button',{name:'Concluir',exact:true}).click();
 const confirm=page.getByRole('dialog',{name:'Concluir peça?'});await expect(confirm).toContainText('1 item a conferir');await confirm.getByRole('button',{name:'Concluir',exact:true}).click();
 const table=page.getByRole('table',{name:'Peças'});await expect(table.getByText('Concluída')).toBeVisible();await page.screenshot({path:info.outputPath('lista.png')});
 await table.getByRole('button',{name:/^Excluir /}).click();await page.getByRole('dialog',{name:'Excluir peça?'}).getByRole('button',{name:'Excluir definitivamente'}).click();
 await expect(page.getByText('Nenhuma peça criada.')).toBeVisible();
});
