import {readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';

/** Only the launcher's session file can release calls to its private transport. */
export class BackendConnection {
  private controller=new AbortController();
  private pending:Promise<void>|null=null;
  constructor(private readonly statusFile?:string,private readonly timeoutMs=15000,private readonly intervalMs=50) {}
  wait():Promise<void> {
    if(!this.statusFile)return Promise.resolve();
    if(this.pending)return this.pending;
    this.pending=this.check().finally(()=>{this.pending=null;});
    return this.pending;
  }
  private async check() {
    const deadline=Date.now()+this.timeoutMs;
    while(Date.now()<deadline) {
      this.controller.signal.throwIfAborted();
      let message;
      try {
        const bytes=await readFile(this.statusFile!);
        if(bytes.length>4096)throw new Error('invalid_status');
        message=JSON.parse(bytes.toString('utf8'));
      } catch {throw new Error('backend_unavailable');}
      if(message?.type!=='edict.backend')throw new Error('backend_unavailable');
      if(message.state==='ready')return;
      if(message.state!=='connecting')throw new Error('backend_unavailable');
      await delay(this.intervalMs,undefined,{signal:this.controller.signal});
    }
    throw new Error('backend_unavailable');
  }
  close(){this.controller.abort();}
}
