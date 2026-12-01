import type pg from 'pg';
import type { Actor } from './contracts.js';
import type { Config } from './config.js';
import { ServiceError } from './errors.js';
export function canUseNav(actor: Actor) { return actor.isAdmin || actor.permissions.includes('nav.run'); }
export class Identity {
  constructor(private readonly config: Pick<Config,'SUPABASE_URL'|'SUPABASE_PUBLISHABLE_KEY'>, private readonly database: Pick<pg.Pool,'query'>) {}
  async profile(authId: string): Promise<Actor> {
    const result = await this.database.query(
      `SELECT u.id, u.auth_user_id AS "authId", u.name, r.code AS role,
        COALESCE((SELECT array_agg(p.code) FROM users.role_permissions rp
          JOIN users.permissions p ON p.id=rp.permission_id AND p.status='active'
          WHERE rp.role_id=r.id AND rp.status='active'), ARRAY[]::text[]) AS permissions
       FROM users.users u JOIN users.roles r ON r.id=u.role_id AND r.status='active'
       WHERE u.auth_user_id=$1::uuid AND u.status='active' LIMIT 1`, [authId]);
    const row = result.rows[0];
    if (!row) throw new ServiceError('access_denied',403);
    return {id:row.id,authId:row.authId,name:row.name,role:row.role,
      isAdmin:row.role==='admin',permissions:row.permissions};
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
