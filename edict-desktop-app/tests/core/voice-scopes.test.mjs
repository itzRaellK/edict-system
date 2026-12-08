import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {VOICE_SCOPES,scopeOf,KEPT_PHRASES}=require('../../dist-electron/shared/voice-scopes.js');

test('every scope has five different phrases, and no phrase belongs to two scopes',()=>{
 for(const [name,scope] of Object.entries(VOICE_SCOPES)){assert.equal(new Set(scope.phrases).size,5,name);}
 assert.equal(new Set(KEPT_PHRASES).size,KEPT_PHRASES.length);
});
test('the scope comes from what is really running: capability first, then the stage of a long task; unknown is silent',()=>{
 assert.equal(scopeOf({stage:'consulting',activity:'client_folder_find'}),'searching_documents');
 assert.equal(scopeOf({stage:'consulting',activity:'document_prepare'}),'treating');
 assert.equal(scopeOf({stage:'saving_documents'}),'saving');
 assert.equal(scopeOf({stage:'reading_document'}),'reading_files');
 assert.equal(scopeOf({stage:'consulting',activity:'some_new_tool'}),null);
 assert.equal(scopeOf({stage:'responding'}),null);
 assert.equal(VOICE_SCOPES.saving.long,true);assert.equal(VOICE_SCOPES.searching_documents.long,undefined);
});
