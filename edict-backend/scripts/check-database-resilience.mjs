// A database session dropped while a client is lent must not take the process down (database.ts, protectClients).
// Lends a client of the real pool (edict_backend), terminates its session with the administrative connection of the root
// .env.local and checks that the process survives and the pool serves the next query. With --unprotected, the same with a
// bare pg.Pool, to show the failure it prevents (the process dies). Nothing is written.
import pg from 'pg';import {readFileSync} from 'node:fs';
import {readConfig} from '../dist/config.js';import {createDatabase,databaseOptions} from '../dist/database.js';
const unprotected=process.argv.includes('--unprotected');
const config=readConfig(),pool=unprotected?new pg.Pool(databaseOptions(config)):createDatabase(config);
const env=readFileSync(new URL('../../.env.local',import.meta.url),'utf8');
const admin=new pg.Client({connectionString:/^SUPABASE_DATABASE_CONNECTION_STRING=(.*)$/m.exec(env)[1].trim().replace(/^"|"$/g,''),ssl:{rejectUnauthorized:false}});
await admin.connect();
const client=await pool.connect();
const {rows:[{pid}]}=await client.query('SELECT pg_backend_pid() AS pid');
// The client is lent and idle, as between two queries of a request: its session is terminated now.
await admin.query('SELECT pg_terminate_backend($1)',[pid]);
await new Promise(resolve=>setTimeout(resolve,3000));
client.release(true);
const {rows:[{ok}]}=await pool.query('SELECT 1 AS ok');
console.log(JSON.stringify({status:'ok',survived:true,nextQuery:ok===1,unprotected}));
await admin.end();await pool.end();
