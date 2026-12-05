import type pg from 'pg';
import type { Actor } from './contracts.js';
import type { Config } from './config.js';
import { ServiceError } from './errors.js';
export function canUseSophia(actor: Actor) { return actor.isAdmin || actor.permissions.includes('sophia.run'); }
export class Identity {
  constructor(private readonly config: Pick<Config,'SUPABASE_URL'|'SUPABASE_PUBLISHABLE_KEY'>, private readonly database: Pick<pg.Pool,'query'>) {}
  async profile(authId: string): Promise<Actor> {
    const result=await this.database.query('SELECT users.resolve_sophia_actor($1) AS actor',[authId]);
    const actor=result.rows[0]?.actor;
    if(!actor)throw new ServiceError('access_denied',403);
    return actor as Actor;
  }

  async authenticate(header: unknown): Promise<Actor> {
    if (typeof header !== 'string' || !/^Bearer [^\s]{20,8192}$/.test(header))
      throw new ServiceError('unauthorized',401);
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
    return this.profile(user.id);
  }
}
