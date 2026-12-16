import ngrok from '@ngrok/ngrok';
import {executionSettings} from '../settings.js';
import {ServiceError} from '../errors.js';
import {reportFailure} from '../failures.js';
import type {VaultSecrets} from './vault.js';

const settings=executionSettings.integrations.ngrok;
const webhookPath=executionSettings.integrations.twilio.webhookPath;

/**
 * Política de tráfego do túnel: só o POST do webhook da Twilio chega à API; qualquer outro pedido recebe 404 no próprio
 * ngrok. O resto da API continua acessível apenas em 127.0.0.1.
 */
export const tunnelTrafficPolicy=JSON.stringify({on_http_request:[{
  expressions:[`!(req.method == 'POST' && req.url.path == '${webhookPath}')`],
  actions:[{type:'custom-response',config:{status_code:404,content:'Not found'}}],
}]});

/** Endereço público do backend (https://domínio do Vault), ou null sem túnel configurado. Guardado por um minuto. */
export function publicAddress(vault:Pick<VaultSecrets,'ngrok'>){
  let cached:{value:string|null;at:number}|null=null;
  return async():Promise<string|null>=>{
    if(cached&&Date.now()-cached.at<settings.cacheMs)return cached.value;
    const value=await vault.ngrok().then(({domain})=>'https://'+domain).catch(error=>{
      if(error instanceof ServiceError&&error.code==='integration_not_configured')return null;
      throw error;
    });
    cached={value,at:Date.now()};
    return value;
  };
}

/**
 * Abre o túnel ngrok da API com o authtoken e o domínio do Vault (conjunto ngrok). Só a API abre o túnel: o plano gratuito
 * aceita uma sessão por domínio. Sem as secrets, tenta de novo mais tarde, para valer o cadastro feito com a API no ar.
 * Uma queda de rede é reconectada pelo próprio SDK.
 */
export function openTunnel(vault:Pick<VaultSecrets,'ngrok'>,port:number){
  let stopped=false,timer:NodeJS.Timeout|undefined;
  const attempt=async()=>{
    if(stopped)return;
    try{
      const {authtoken,domain}=await vault.ngrok();
      await ngrok.forward({addr:port,authtoken,domain,traffic_policy:tunnelTrafficPolicy,forwards_to:'edict-backend api'});
    }catch(error){
      if(!(error instanceof ServiceError&&error.code==='integration_not_configured'))
        void reportFailure({origin:'task',where:'API · túnel ngrok do webhook',code:'tunnel_unavailable',
          detail:String((error as Error)?.message??'').replace(/[A-Za-z0-9_]{24,}/g,'[oculto]').slice(0,200)});
      if(!stopped)timer=setTimeout(()=>void attempt(),settings.retryMs);
    }
  };
  void attempt();
  return async()=>{stopped=true;clearTimeout(timer);await ngrok.disconnect().catch(()=>{});};
}
