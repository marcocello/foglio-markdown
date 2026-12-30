import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import path from 'node:path';
const {outputFiles}=await build({entryPoints:['src/export-document.ts'],bundle:true,platform:'node',format:'cjs',external:['vscode'],write:false});
const require=createRequire(import.meta.url);
const writes=[];
const vscode={
  Uri:{joinPath: (uri,...rest)=>({...uri,path:path.posix.join(uri.path,...rest)})},
  ProgressLocation:{Notification:15},
  window:{withProgress:(_,work)=>work(),showSaveDialog:async()=>({path:'/notes/result.pdf',toString(){return this.path}})},
  workspace:{fs:{writeFile:(uri,bytes)=>writes.push({uri,bytes})}},
};
const mod={exports:{}};
Function('module','require',outputFiles[0].text)(mod,key=>key==='vscode'?vscode:require(key));
await assert.rejects(()=>mod.exports.exportDocument({path:'/notes/source.md'},{
  format:'pdf',html:'<html></html>',missing:[],
}),/Invalid export document/);
await assert.rejects(()=>mod.exports.exportDocument({path:'/notes/source.md'},{
  format:'pdf',html:`<!doctype html>\n<html lang="en" data-theme="light"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"></head><body></body></html>`,missing:[],
},async()=>{throw Error('printer unavailable')}),/printer unavailable/);
assert.equal(writes.length,0);
console.log('Print failure before writing OK');
