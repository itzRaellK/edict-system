import type pg from 'pg';
import type { Actor } from './contracts.js';
import type { Config } from './config.js';
import { ServiceError } from './errors.js';
import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify, type JWTVerifyGetKey } from 'jose';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Recusas do próprio token (expirado, assinatura ou declarações inválidas): sem volta à conferência pela rede. */
const REJECTED=new Set(['ERR_JWT_EXPIRED','ERR_JWS_SIGNATURE_VERIFICATION_FAILED','ERR_JWT_CLAIM_VALIDATION_FAILED','ERR_JWS_INVALID','ERR_JWT_INVALID']);

export class Identity {
  /**
   * Chaves públicas do Supabase Auth (ES256), guardadas em memória: o token é conferido no próprio backend, sem uma
   * chamada ao Auth por pedido. O perfil ativo continua sendo resolvido no banco a cada pedido.
   */
  private readonly keys:JWTVerifyGetKey;
  constructor(private readonly config: Pick<Config,'SUPABASE_URL'|'SUPABASE_PUBLISHABLE_KEY'>, private readonly database: Pick<pg.Pool,'query'>) {
    this.keys=createRemoteJWKSet(new URL('/auth/v1/.well-known/jwks.json',config.SUPABASE_URL),{timeoutDuration:5000,cooldownDuration:30_000,cacheMaxAge:10*60_000});
  }
  async profile(authId: string): Promise<Actor> {
    const result=await this.database.query('SELECT users.resolve_sophia_actor($1) AS actor',[authId]);
    const actor=result.rows[0]?.actor;
    if(!actor)throw new ServiceError('access_denied',403);
    return actor as Actor;
  }

  async authenticate(header: unknown): Promise<Actor> {
    if (typeof header !== 'string' || !/^Bearer [^\s]{20,8192}$/.test(header))
      throw new ServiceError('unauthorized',401);
    const authId=await this.verifyLocally(header.slice(7));
    return this.profile(authId??await this.verifyRemotely(header));
  }

  /**
   * Confere assinatura, emissor, público e validade do token com as chaves públicas. Devolve null quando não dá para
   * decidir aqui (token com segredo antigo, chave nova ainda não publicada, chaves fora do ar): aí vale a conferência pelo Auth.
   */
  private async verifyLocally(token:string):Promise<string|null>{
    try{
      if(decodeProtectedHeader(token).alg==='HS256')return null;
      const {payload}=await jwtVerify(token,this.keys,{issuer:this.config.SUPABASE_URL+'/auth/v1',audience:'authenticated',algorithms:['ES256','RS256']});
      if(typeof payload.sub!=='string'||!UUID.test(payload.sub))throw new ServiceError('unauthorized',401);
      return payload.sub;
    }catch(error){
      if(error instanceof ServiceError||REJECTED.has((error as {code?:string})?.code??''))throw new ServiceError('unauthorized',401);
      return null;
    }
  }

  private async verifyRemotely(header:string):Promise<string>{
    let response: Response;
    try {
      response=await fetch(new URL('/auth/v1/user',this.config.SUPABASE_URL), {
        headers:{Authorization:header,apikey:this.config.SUPABASE_PUBLISHABLE_KEY},
        signal:AbortSignal.timeout(10000), redirect:'error',
      });
    } catch { throw new ServiceError('authentication_unavailable'); }
    if (!response.ok) throw new ServiceError(response.status>=500?'authentication_unavailable':'unauthorized',response.status>=500?503:401);
    const user=await response.json() as {id?:unknown};
    if(typeof user.id!=='string'||! /^[0-9a-f-]{36}$/i.test(user.id)) throw new ServiceError('unauthorized',401);
    return user.id;
  }
}
