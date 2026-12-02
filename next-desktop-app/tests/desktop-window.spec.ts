import {test,expect} from '@playwright/test';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,join,dirname,basename} from 'node:path';
import {launchDesktop} from '../scripts/desktop-launcher.mjs';

const root=resolve(fileURLToPath(new URL('../',import.meta.url)));
const execute=promisify(execFile);
const nativeVisibility=`
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public class NextVisibleWindow {
 public delegate bool Enumerator(IntPtr h,IntPtr l);
 [DllImport("user32.dll")] static extern bool EnumWindows(Enumerator callback,IntPtr l);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h,StringBuilder text,int count);
 public static bool Check(uint pid) {
  bool visible=false;
  EnumWindows((h,l)=>{uint p;GetWindowThreadProcessId(h,out p);if(p==pid&&IsWindowVisible(h)){var title=new StringBuilder(256);GetWindowText(h,title,256);if(title.ToString()=="Next")visible=true;}return true;},IntPtr.Zero);
  return visible;
 }
}
'@
[NextVisibleWindow]::Check(TARGET_PID)
`;

test('the real desktop launcher displays a native Windows window without startup logs',async()=>{
 test.skip(process.platform!=='win32','Native visibility regression for Windows.');
 const directory=await mkdtemp(join(root,'.cache/window-launch-'));
 let launcher:Awaited<ReturnType<typeof launchDesktop>>|undefined,child:ReturnType<typeof spawn>|undefined;
 let output='',release:((result:{expected:boolean})=>void)|undefined;
 const closed=new Promise<{expected:boolean}>(resolve=>{release=resolve;});
 try {
  launcher=await launchDesktop({directory:root},{
   finish:()=>{},
   startTunnel:async()=>({closed,close:async()=>{release!({expected:true});}}),
   spawn:(binary:string,args:string[],options:Parameters<typeof spawn>[2])=>{
    const environment={...options?.env,NEXT_USER_DATA_DIR:directory};
    delete environment.NEXT_START_HIDDEN;
    delete environment.NEXT_DEV_SERVER_URL;
    child=spawn(binary,args,{...options,env:environment,stdio:['ignore','pipe','pipe']});
    child.stdout?.on('data',chunk=>{output+=String(chunk);});
    return child;
   },
  });
  expect(child?.pid).toBeTruthy();
  await expect.poll(async()=>{
   const result=await execute('powershell.exe',['-NoProfile','-NonInteractive','-Command',nativeVisibility.replace('TARGET_PID',String(child!.pid))],{windowsHide:true,timeout:5000});
   return result.stdout.trim();
  },{timeout:10000}).toBe('True');
  expect(output.trim()).toBe('');
 }finally {
  await launcher?.close();
  const target=resolve(directory);
  if(dirname(target)!==resolve(root,'.cache')||!basename(target).startsWith('window-launch-'))throw new Error('Unexpected fixture directory.');
  await rm(target,{recursive:true,force:true});
 }
});
