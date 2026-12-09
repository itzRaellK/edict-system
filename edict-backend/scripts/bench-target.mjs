// Picks the user and the client the Sophia timing bench uses (scripts/bench-sophia.mjs). Runs on the host with the
// administrative connection of the root .env.local (verification only) and writes them to a local file outside the
// repository; nothing is printed but counts. Usage: node scripts/bench-target.mjs <root .env.local> <output.json>
import pg from 'pg';
import {readFileSync,writeFileSync} from 'node:fs';

const [envPath,output]=process.argv.slice(2);
if(!envPath||!output)throw new Error('uso: node scripts/bench-target.mjs <.env.local da raiz> <saida.json>');
const env=Object.fromEntries(readFileSync(envPath,'utf8').split(/\r?\n/).filter(line=>/^[A-Z_]+=/.test(line))
  .map(line=>[line.slice(0,line.indexOf('=')),line.slice(line.indexOf('=')+1).replace(/^["']|["']$/g,'')]));
const client=new pg.Client({connectionString:env.SUPABASE_DATABASE_CONNECTION_STRING,ssl:{rejectUnauthorized:false}});
await client.connect();
try{
  const {rows:[user]}=await client.query("SELECT id,auth_user_id AS auth,name FROM users.users WHERE status='active' AND auth_user_id IS NOT NULL ORDER BY created_at LIMIT 1");
  const {rows:[person]}=await client.query("SELECT name FROM customers.clients WHERE status='active' ORDER BY created_at LIMIT 1");
  if(!user)throw new Error('nenhum usuário ativo com conta');
  writeFileSync(output,JSON.stringify({actor:{id:user.id,authId:user.auth,name:user.name,role:'user'},client:person?.name??null}));
  console.log(`alvo gravado (cliente de teste: ${person?'sim':'não'})`);
}finally{await client.end();}
