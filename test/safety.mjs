import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {JSDOM} from 'jsdom';
const require=createRequire(import.meta.url);
async function load(file,vscode={}) {
  const {outputFiles}=await build({entryPoints:['src/'+file+'.ts'],bundle:true,format:'cjs',platform:'node',external:['vscode'],write:false});
  const mod={exports:{}};
  Function('module','require',outputFiles[0].text)(mod,key=>key==='vscode'?vscode:require(key));
  return mod.exports;
}
const {isWebviewMessage}=await load('types');
const pdf={type:'exportDocument',format:'pdf',html:'',missing:[]};
const placeholder='https://foglio.invalid/568453e4-f092-4172-8c29-6576801d3171';
assert(isWebviewMessage({...pdf,relativeLinks:{[placeholder]:'../notes.md#plan'}}));
for (const href of ['file:///private/notes','/etc/passwd','//host','command:run','javascript:1','C:\\private','https://example.org','a\nb']) {
  assert(!isWebviewMessage({...pdf,relativeLinks:{[placeholder]:href}}));
}
assert(!isWebviewMessage({...pdf,relativeLinks:{'https://example.org/':'../notes.md'}}));
for(const input of [null,{}, {type:'applyMarkdown',markdown:4,version:1},
  ...[null, '', 'command:run', 'file:///local', 'javascript:1', '//host/path', 'data:text/html,test'].map(href=>({type:'followLink',href})),
  ...[-1,39,100.5,101,'80',NaN].map(percent=>({type:'setTableSize',index:0,percent})),
  {type:'setTableSize',index:-1,percent:75},
  {type:'setPreviewTheme',previewTheme:'invalid'}, {type:'exportDocument',format:'pdf',html:[],missing:[]}]) {
  assert.equal(isWebviewMessage(input),false);
}
for (const percent of [null,40,75,100]) assert(isWebviewMessage({type:'setTableSize',index:0,percent}));
assert(isWebviewMessage({type:'saveDocument',version:42}));
const {window}=new JSDOM('<div class="milkdown"><div class="ProseMirror"><span data-type="html"></span></div></div>');
const {document}=window;
Object.assign(globalThis,{window,document,Node:window.Node,DOMParser:window.DOMParser});
const {renderHtmlPreviews}=await load('webview/html-preview');
const fragment=document.querySelector('span');
fragment.dataset.value='<table><tr><td>Keep</td></tr></table><a href="command:test" id="foglio-controls" data-type="html">Text</a><script>void 0</script><iframe></iframe>';
renderHtmlPreviews({resourceCache:new Map(),resolvedResourceCache:new Map()});
assert.equal(fragment.querySelector('td').textContent,'Keep');
assert.equal(fragment.querySelector('script,iframe,[href],[id],[data-type]'),null);
const pair = document.createElement('span');
pair.dataset.type='html';
pair.dataset.value='</a>';
fragment.after(pair);
const preview = () => renderHtmlPreviews({resourceCache:new Map(),resolvedResourceCache:new Map()});
fragment.dataset.value='<a id="foglio-controls">';
preview();
const anchor = fragment.querySelector('button');
assert.equal(anchor.textContent,'#foglio-controls');
assert.equal(document.getElementById('foglio-controls'),null);
assert(pair.firstElementChild.hidden);
assert.equal(anchor.dataset.source,'<a id="foglio-controls"></a>');
assert.equal(anchor.dataset.anchor,'foglio-controls');
assert.equal(fragment.querySelector('a'),null);
// A previously empty pair must stop acting like a single anchor after an edit.
fragment.after('Visible text');
preview();
assert.equal(fragment.querySelector('button'),null);
assert.equal(pair.textContent,'</a>');
for (const value of ['<a href="#x" id="x"></a>', '<a id="x" onclick="run()"></a>', '<span id=""></span>']) {
  fragment.dataset.value=value;
  preview();
  assert.equal(fragment.querySelector('button, [id], [onclick]'),null);
}
fragment.dataset.value='<span id="part-2"></span>';
preview();
assert.equal(fragment.querySelector('button').textContent,'#part-2');
console.log('Message and HTML preview checks passed');

const fs = await import('node:fs/promises');
const {join,resolve} = await import('node:path');
const {tmpdir} = await import('node:os');
const root=await fs.mkdtemp(join(tmpdir(),'foglio-access-'));
const notes=join(root,'notes');
const uri=path=>({scheme:'file',authority:'',path,fsPath:path,toString:()=>path,with:({path})=>uri(path)});
const prompts=[], reads=[], stats=[];
const vscode={
  Uri:{file:uri,joinPath:(file,...parts)=>uri(resolve(file.fsPath,...parts))},
  FileType:{File:1}, RelativePattern:class {},
  workspace:{isTrusted:false,workspaceFolders:[{uri:uri(notes)}],
    createFileSystemWatcher:()=>({onDidChange(){},onDidCreate(){},onDidDelete(){},dispose(){}}),
    fs:{
      async stat(file){stats.push(file.path);const s=await fs.stat(file.path);return {type:1,mtime:s.mtimeMs,size:s.size}},
      readFile(file){reads.push(file.path);return fs.readFile(file.path)},
    }},
  window:{showWarningMessage(message,options,allow){
    assert.equal(message,'Foglio · Attachment outside the workspace');
    assert.equal(allow,'Allow');
    assert(options.detail.endsWith('Allow Foglio to read this file until you close the note?'));
    prompts.push(options.detail);
    return options.detail.includes('allowed.png') ? allow : undefined;
  }},
};
try {
  await fs.mkdir(notes);
  await fs.writeFile(join(notes,'local note.md'),'test');
  for(const path of [join(notes,'local.svg'),join(root,'outside.svg'),join(root,'allowed.png'),join(root,'chosen.svg')]) {
    await fs.writeFile(path,'test');
  }
  const doc=uri(join(notes,'doc.md'));
  const {MediaAccess}=await load('media-access',vscode);
  const access=new MediaAccess(doc);
  const {ResourceResolver}=await load('resource-resolver',vscode);
  const state={access,document:{uri:doc},panel:{webview:{asWebviewUri:v=>v}},lastSent:new Map(),
    invalidated:new Set(),watchers:new Map(),resourceResolutionCache:new Map(),revision:0,useViewer:true};
  const resolver=new ResourceResolver({});
  const collect=md=>resolver.collectResources(state,md,all=>{state.lastSent=new Map(all.map(r=>[r.original,r]))});
  const md='![A](local.svg) ![B](../outside.svg) ![C](https://example.org/a.png) ![D](../allowed.png)';
  await collect(md);
  assert(state.lastSent.get('local.svg').exists);
  assert.equal(state.lastSent.get('../outside.svg').exists,false);
  assert.equal(state.lastSent.get('https://example.org/a.png').resolved,null);
  assert.match(state.lastSent.get('../allowed.png').resolved,/^data:image\/png;base64,/);
  assert.equal(prompts.length,2);
  assert.deepEqual(reads.map(path=>path.split(/[\\/]/).pop()),['allowed.png']);
  assert.equal(stats.length,2);
  await collect('New text\n\n'+md);
  assert.equal(stats.length,2);
  state.invalidated.add(join(notes,'local.svg'));
  const before=state.lastSent.get('local.svg').resolved;
  await collect(md);
  assert(state.lastSent.get('local.svg').resolved!==before);
  await access.picked(uri(join(root,'chosen.svg')));
  assert((await access.target('../chosen.svg')).external);
  assert.equal(await access.target('command:test'),null);
  assert.equal(await access.target('local note.md'),null);
  assert.equal((await access.linkTarget('local%20note.md')).uri.path,join(notes,'local note.md'));
  for (const invalid of ['command:test','%63ommand:test','https://invalid','//other/path','%2F%2Fhost']) {
    assert.equal(await access.linkTarget(invalid),null);
  }
  assert.equal(await access.target('..%2Foutside.svg'),null);
  if(process.platform!=='win32'){
    await fs.symlink(join(root,'outside.svg'),join(notes,'alias.svg'));
    assert.equal(await access.target('alias.svg'),null);
  }
  assert.equal(prompts.length,2);
  vscode.workspace.isTrusted=true;
  state.references=undefined;
  await collect(md);
  assert.equal(state.lastSent.get('https://example.org/a.png').resolved,'https://example.org/a.png');
  assert.equal(reads.length,1);
  console.log('Trust, file grants, symlinks, invalidation and cached resource checks passed');
} finally { await fs.rm(root,{recursive:true,force:true}); }
