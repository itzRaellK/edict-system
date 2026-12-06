import {BrowserWindow,type WebContents} from 'electron';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

/**
 * Isolated hidden window that runs the local activation by voice (Vosk). It is the only page allowed to use eval
 * (required by the recognizer's generated WebAssembly glue); it has no session, data or app bridge, only a tiny
 * channel to receive the model and to report "heard" with the last seconds of audio.
 */
export class WakeHost {
 private window:BrowserWindow|null=null;
 private ready:Promise<void>|null=null;
 private markReady:(()=>void)|null=null;
 constructor(private readonly appDirectory:string){}

 get page(){return pathToFileURL(join(this.appDirectory,'wake','wake.html')).href;}
 owns(contents:WebContents|undefined|null){return !!contents&&!!this.window&&!this.window.isDestroyed()&&contents===this.window.webContents;}

 private open(){
  if(this.window&&!this.window.isDestroyed())return this.ready!;
  this.ready=new Promise(resolve=>{this.markReady=resolve;});
  const window=new BrowserWindow({show:false,webPreferences:{preload:join(this.appDirectory,'electron/wake-preload.cjs'),
   sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,spellcheck:false}});
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  window.webContents.on('will-navigate',event=>event.preventDefault());
  window.on('closed',()=>{if(this.window===window){this.window=null;this.ready=null;}});
  this.window=window;
  void window.loadFile(join(this.appDirectory,'wake','wake.html'));
  return this.ready;
 }
 /** Called when the isolated page has loaded its script. */
 loaded(contents:WebContents){if(this.owns(contents))this.markReady?.();}

 async start(model:Uint8Array,grammar:string[]){
  await this.open();
  this.window?.webContents.send('wake:start',{model,grammar});
 }
 stop(){if(this.window&&!this.window.isDestroyed())this.window.webContents.send('wake:stop');}
 /** Closes the window and frees the model memory (activation turned off). */
 release(){const window=this.window;this.window=null;this.ready=null;if(window&&!window.isDestroyed())window.destroy();}
}
