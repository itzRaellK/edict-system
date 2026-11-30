import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Account, SignInResult } from '../shared/auth.js';
import { isUserProfile } from '../shared/profile.js';

interface PublicConfiguration { supabaseUrl: string; supabasePublishableKey: string }

export class DesktopAuth {
  private client: SupabaseClient | null = null;
  private account: Account | null = null;
  private pending = false;
  private sessionVersion = 0;

  constructor(private readonly appDirectory: string, private readonly changed: (account: Account | null) => void) {}

  getAccount() { return this.account; }

  private getClient() {
    if (this.client) return this.client;
    let configuration: PublicConfiguration;
    try {
      configuration = JSON.parse(readFileSync(join(this.appDirectory, '.generated/public-config.json'), 'utf8'));
    } catch { return null; }
    const url = process.env.SUPABASE_URL || configuration.supabaseUrl;
    const key = process.env.SUPABASE_PUBLISHABLE_KEY || configuration.supabasePublishableKey;
    try {
      const parsed = new URL(url);
      const local = parsed.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(parsed.hostname);
      if ((parsed.protocol !== 'https:' && !local) || parsed.username || parsed.password || !key.startsWith('sb_publishable_')) return null;
      const client = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false },
        global: {
          fetch: (input, init) => fetch(input, {
            ...init,
            signal: init?.signal
              ? AbortSignal.any([init.signal, AbortSignal.timeout(15_000)])
              : AbortSignal.timeout(15_000),
          }),
        },
      });
      this.client = client;
      client.auth.onAuthStateChange((event) => {
        if (this.client !== client) return;
        if (event === 'SIGNED_OUT') {
          this.sessionVersion++;
          this.account = null;
          this.changed(null);
        }
      });
      return client;
    } catch { return null; }
  }

  async signIn(input: unknown): Promise<SignInResult> {
    if (!input || typeof input !== 'object') return { ok: false, code: 'validation' };
    const { email, password } = input as Record<string, unknown>;
    if (typeof email !== 'string' || typeof password !== 'string' || email.length > 320 || password.length > 4096 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || !password) return { ok: false, code: 'validation' };
    if (this.pending) return { ok: false, code: 'rate_limited' };
    const client = this.getClient();
    if (!client) return { ok: false, code: 'configuration' };
    this.pending = true;
    const version = ++this.sessionVersion;
    try {
      const { data, error } = await client.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        if (error.code === 'email_not_confirmed') return { ok: false, code: 'email_not_confirmed' };
        if (error.status === 429) return { ok: false, code: 'rate_limited' };
        if (!error.status || error.status >= 500) return { ok: false, code: 'unavailable' };
        return { ok: false, code: 'invalid_credentials' };
      }
      if (!data.session || !data.user?.email) return { ok: false, code: 'unavailable' };
      const { data: profile, error: profileError } = await client.schema('users').rpc('get_my_profile');
      if (version !== this.sessionVersion || this.client !== client) return { ok: false, code: 'unavailable' };
      if (profileError || !isUserProfile(profile)) {
        await this.signOut();
        return { ok: false, code: profileError ? 'unavailable' : 'access_denied' };
      }
      this.account = { id: data.user.id, email: data.user.email, profile };
      this.changed(this.account);
      return { ok: true, account: this.account };
    } catch {
      return { ok: false, code: 'unavailable' };
    } finally { this.pending = false; }
  }

  async refreshAccount(): Promise<Account | null> {
    const account = this.account, client = this.client, version = this.sessionVersion;
    if (!account || !client) return null;
    const { data: profile, error } = await client.schema('users').rpc('get_my_profile');
    if (version !== this.sessionVersion || this.client !== client) return null;
    if (error) throw new Error('Não foi possível verificar o perfil.');
    if (!isUserProfile(profile)) { await this.signOut(); return null; }
    this.account = { ...account, profile };
    if (JSON.stringify(account.profile) !== JSON.stringify(profile)) this.changed(this.account);
    return this.account;
  }

  async signOut() {
    this.sessionVersion++;
    this.account = null;
    this.changed(null);
    const client = this.client;
    this.client = null;
    if (client) {
      client.auth.stopAutoRefresh();
      try { await client.auth.signOut({ scope: 'local' }); } catch { /* Local session is already cleared. */ }
    }
  }
}
