import {installFailureCapture,reactFailureOptions as reactOptions,type DesktopFailureReport} from '../shared/failures';

/**
 * Failures of the screen through the client package (shared/failures.ts): page errors, promises nobody handled and React
 * errors, sent through the bridge; the main process limits repeats. Web and mobile plug the same package into their own
 * transport.
 */
const send=({where:_,...report}:DesktopFailureReport)=>{void window.edict?.failures?.report(report).catch(()=>{});};
const place=()=>location.hash||'página';
export const captureScreenFailures=()=>installFailureCapture(window,send,place);
export const reactFailureOptions=reactOptions(send,place);
