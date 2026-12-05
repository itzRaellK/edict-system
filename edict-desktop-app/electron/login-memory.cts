import { safeStorage } from 'electron';
import { readFile, writeFile, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';

interface SavedLogin { email:string; password:string }
/** Only encrypted bytes reach disk. Passwords are used exclusively in main. */
export class LoginMemory {
  private path:string;
  constructor(directory:string) { this.path=join(directory,'remembered-login.enc'); }
  private async available() {
    if(process.platform==='linux' && safeStorage.getSelectedStorageBackend()==='basic_text')return false;
    return safeStorage.isAsyncEncryptionAvailable();
  }
  async read():Promise<SavedLogin|null> {
    try {
      if((await stat(this.path)).size>20000 || !await this.available())return null;
      const bytes=await readFile(this.path);
      let decoded=await safeStorage.decryptStringAsync(bytes);
      if(decoded.shouldReEncrypt)decoded=await safeStorage.decryptStringAsync(bytes);
      const saved=JSON.parse(decoded.result);
      if(saved.version!==1 || typeof saved.email!=='string' || typeof saved.password!=='string' || saved.email.length>320 || saved.password.length>4096 || !saved.password)return null;
      return {email:saved.email,password:saved.password};
    } catch {return null;}
  }
  async summary() {const login=await this.read();return login?{email:login.email}:null;}
  async save(email:string,password:string) {
    if(!await this.available())throw new Error('Armazenamento protegido indisponível.');
    const bytes=await safeStorage.encryptStringAsync(JSON.stringify({version:1,email,password}));
    const temporary=this.path+'.tmp';
    try {await writeFile(temporary,bytes,{mode:0o600});await rename(temporary,this.path);}
    finally {await rm(temporary,{force:true});}
  }
  async clear() {await rm(this.path,{force:true});}
}
