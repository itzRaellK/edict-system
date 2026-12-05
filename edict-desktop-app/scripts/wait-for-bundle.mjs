// bundledDev serves a fallback page until the first bundle exists. Electron opens
// only after it, so the window never waits on the fallback's reload signal.
export async function waitForBundle(url,signal=new AbortController().signal,timeoutMs=120000) {
  const deadline=Date.now()+timeoutMs;
  while(!signal.aborted&&Date.now()<deadline) {
    try {
      const html=await (await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(5000)])})).text();
      if(!html.includes('__vite_is_fallback_page__'))return;
    } catch {}
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  if(!signal.aborted)throw new Error('O Vite não concluiu o bundle inicial da interface.');
}
