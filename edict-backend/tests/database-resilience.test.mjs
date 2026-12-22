import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
const {protectClients}=await import('../dist/database.js');

test('a client lent by the pool keeps an error listener: a dropped session is logged, not an unhandled error that kills the process',()=>{
  const pool=protectClients(new EventEmitter()),client=new EventEmitter();
  pool.emit('connect',client);
  // pg-pool removes its own idle listener while the client is lent; ours stays.
  assert.equal(client.listenerCount('error'),1);
  assert.doesNotThrow(()=>client.emit('error',Object.assign(new Error('terminating connection due to administrator command'),{code:'57P01'})));
  assert.doesNotThrow(()=>pool.emit('error',new Error('idle client lost')));
});
