import {createHmac} from 'node:crypto';
import {rename,writeFile} from 'node:fs/promises';
import {SignJWT,jwtVerify,type JWTPayload} from 'jose';
import {z} from 'zod';
import {ServiceError} from './errors.js';
import {executionSettings} from './settings.js';

const settings=executionSettings.editor;
export interface EditorDocument {
  /** Names the content: the same key joins the same open document. */
  key:string;title:string;editing:boolean;theme:'dark'|'light';user:{id:string;name:string};
  /** What the document server sends back to read the file and to deliver what was edited. */
  file:JWTPayload;callback:JWTPayload;
}
const Notice=z.object({key:z.string().max(128),status:z.number().int(),url:z.string().max(4000).optional(),userdata:z.string().max(100).optional(),notmodified:z.boolean().optional()});

/**
 * The Word editor (ONLYOFFICE Docs, its own container). Only signed requests are accepted in both directions; the key comes
 * from the Vault and never reaches the desktop, which receives a configuration signed for one person, one document and one mode.
 */
export class DocumentEditor {
  private secretValue?:Promise<string>;
  constructor(private readonly secret:()=>Promise<string>,private readonly request:typeof fetch=fetch){}
  private value(){return this.secretValue??=this.secret().catch(error=>{this.secretValue=undefined;throw error;});}
  /** The document server knows only the plain key; the addresses it calls back are signed with others, derived from it. */
  private async key(scope?:'file'|'callback'){
    const value=await this.value();
    return scope?new Uint8Array(createHmac('sha256',value).update('edict/editor/'+scope).digest()):new TextEncoder().encode(value);
  }
  private async sign(payload:JWTPayload,validity:string,scope?:'file'|'callback'){
    return new SignJWT(payload).setProtectedHeader({alg:'HS256',typ:'JWT'}).setIssuedAt().setExpirationTime(validity).sign(await this.key(scope));
  }
  private async read(token:string,scope?:'file'|'callback'){
    const key=await this.key(scope);
    try{return (await jwtVerify(token,key,{algorithms:['HS256']})).payload;}catch{throw new ServiceError('unauthorized',401);}
  }
  /** The container reads the key from a private volume when it starts (compose.yaml). */
  async publishKey(path:string){
    await writeFile(path+'.new',await this.value(),{mode:0o600});await rename(path+'.new',path);
  }
  healthy(){
    return this.request(settings.internalUrl+'/healthcheck',{signal:AbortSignal.timeout(3000)}).then(async response=>response.ok&&(await response.text()).trim()==='true').catch(()=>false);
  }
  async config({key,title,editing,theme,user,file,callback}:EditorDocument){
    const config={documentType:'word',type:'desktop',width:'100%',height:'100%',
      document:{key,title,fileType:'docx',url:`${settings.apiUrl}/v1/editor/file?token=${await this.sign(file,'10m','file')}`,
        // Files leave through the Edict (Baixar), always with everything already saved.
        permissions:{edit:editing,comment:editing,review:editing,download:false,print:false,chat:false}},
      editorConfig:{mode:editing?'edit':'view',lang:'pt',region:'pt-BR',user,
        ...(editing?{callbackUrl:`${settings.apiUrl}/v1/editor/callback?token=${await this.sign(callback,'30d','callback')}`}:{}),
        coEditing:{mode:'fast',change:false},
        customization:{forcesave:false,compactHeader:true,hideRulers:true,hideRightMenu:true,toolbarHideFileName:true,uiTheme:theme==='light'?'theme-light':'theme-dark',zoom:120,help:false,feedback:false,plugins:false,macros:false}}};
    return {...config,token:await this.sign(config,'10m')};
  }
  async claims(token:unknown,scope:'file'|'callback'){
    if(typeof token!=='string'||token.length>4096)throw new ServiceError('unauthorized',401);
    return this.read(token,scope);
  }
  /** What the document server says happened, taken from its signature and never from the body. */
  async notice(header:unknown){
    if(typeof header!=='string'||!header.startsWith('Bearer '))throw new ServiceError('unauthorized',401);
    const payload=await this.read(header.slice(7)),parsed=Notice.safeParse(payload.payload??payload);
    if(!parsed.success)throw new ServiceError('invalid_request',400);
    return parsed.data;
  }
  /** Asks for what is open to be saved now; false when there is nothing new. The file arrives as a notice with `userdata`. */
  async save(key:string,userdata:string):Promise<boolean>{
    const command={c:'forcesave',key,userdata};
    const response=await this.request(settings.internalUrl+'/command',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+await this.sign({payload:command},'5m')},
      body:JSON.stringify(command),signal:AbortSignal.timeout(settings.requestTimeoutMs)}).catch(()=>{throw new ServiceError('editor_unavailable');});
    const code=(await response.json().catch(()=>null) as {error?:unknown}|null)?.error;
    if(code===0)return true;
    // 1: nobody has it open; 4: no change since the last save.
    if(code===1||code===4)return false;
    throw new ServiceError('editor_unavailable',503,`Comando forcesave: HTTP ${response.status}, erro ${String(code).slice(0,20)}`);
  }
  /** The edited file. The address is the one of the person's screen, so only its path counts: the host is always the container. */
  async download(address:string){
    const {pathname,search}=new URL(address),response=await this.request(settings.internalUrl+pathname+search,{signal:AbortSignal.timeout(settings.requestTimeoutMs),redirect:'error'});
    if(!response.ok)throw new ServiceError('editor_unavailable',503,`Arquivo editado: HTTP ${response.status}`);
    const bytes=Buffer.from(await response.arrayBuffer());
    if(bytes.length>executionSettings.documents.maxFileBytes)throw new ServiceError('document_too_large',413);
    if(bytes.subarray(0,2).toString('latin1')!=='PK')throw new ServiceError('pleading_file_invalid',415);
    return bytes;
  }
}
