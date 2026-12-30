import { deflateRawSync } from 'node:zlib';
import { chromium } from 'playwright-core';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { readdirSync, symlinkSync, renameSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';

const showcase=process.argv.includes('--showcase');
const widthFallback=process.argv.includes('--width-unregistered');
const widthSync=widthFallback || process.argv.includes('--width-sync');
const reading=process.argv.includes('--reading');
const codeTheme=process.argv.includes('--code-theme');
if (reading) process.env.FOGLIO_APPEARANCE='1';
console.log('Platform',process.platform,process.arch);
const base = mkdtempSync(join(tmpdir(), 'foglio-test-'));
const profile = join(base, 'profile');
const extensions = join(base, 'extensions');
const folder = join(base, 'notes');
const file = join(folder, showcase ? 'Release.md' : 'Consegna.md');
const settings = join(profile, 'User', 'settings.json');
const second = join(folder, 'Second.md');
const workspace = join(folder, '.vscode', 'settings.json');
for (const d of [join(profile,'User'), extensions, folder]) mkdirSync(d, { recursive:true });
writeFileSync(settings, JSON.stringify({
  ...(showcase ? {'workbench.colorTheme':'Dark Modern','editor.minimap.enabled':false,
    'workbench.editor.enablePreview':false, 'editor.fontSize':15, 'breadcrumbs.enabled':false} : {}),
  ...(codeTheme ? {'workbench.colorTheme':process.env.FOGLIO_HOST_THEME || 'Dark Modern',
    'foglio.previewTheme':process.env.FOGLIO_CODE_THEME || 'light'} : {}),
  ...(process.env.FOGLIO_EXPORT || process.env.FOGLIO_RESIZE || process.env.FOGLIO_BLOCK ? {'window.dialogStyle':'custom','files.simpleDialog.enable':true,'files.autoSave':'off'} : {}),
  ...(process.env.FOGLIO_APPEARANCE ? {'workbench.colorCustomizations':{
    'editor.background':'#18212c','editor.foreground':'#dbe3eb','textLink.foreground':'#75c2ff'
  }} : {}),
  'workbench.editorAssociations':{'*.md':'vscode.markdown.editor'},
  'workbench.startupEditor':'none', 'window.restoreWindows':'none',
  'telemetry.telemetryLevel':'off','extensions.autoUpdate':false,
  'workbench.secondarySideBar.defaultVisibility':'hidden',
  'chat.disableAIFeatures':true,'window.zoomLevel':0,
  'editor.accessibilitySupport':'off','workbench.tips.enabled':false,
  'update.mode':'none','workbench.welcomePage.walkthroughs.openOnInstall':false,
}));
if (process.platform==='win32') execFileSync('tar',['-xf',resolve('dist/foglio.vsix'),'-C',extensions,'extension']);
else execFileSync('unzip',['-q',resolve('dist/foglio.vsix'),'extension/*','-d',extensions]);
if (widthFallback) {
  // Emulate a host that loaded the updated extension with the old settings schema.
  // Change only the disposable extracted manifest. The VSIX and code stay intact.
  const path = join(extensions,'extension','package.json');
  const manifest = JSON.parse(readFileSync(path,'utf8'));
  assert.equal(manifest.contributes.configuration.properties['foglio.pageWidth'].default,'standard');
  delete manifest.contributes.configuration.properties['foglio.pageWidth'];
  writeFileSync(path,JSON.stringify(manifest));
}
const diagram = width => '<mxfile><diagram name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" value="Revisione" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#e3eefc;strokeColor=#6092c6;fontSize=18;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="'+width+'" height="65" as="geometry"/></mxCell></root></mxGraphModel></diagram></mxfile>';
const xml = join(folder, 'stato lavoro.drawio');
writeFileSync(xml,diagram(200));
writeFileSync(join(folder,'badge.drawio.svg'),'<svg xmlns="http://www.w3.org/2000/svg" width="116" height="22"><text x="0" y="17" fill="#458579">Documento</text></svg>');
const live = showcase || process.env.FOGLIO_LIVE === '1';
const svg = join(folder, 'plain.svg');
const vector = width => '<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="32"><rect width="100%" height="32" fill="#1874ac"/></svg>';
if (live) {
  const local = join(homedir(), '.vscode/extensions');
  const integration = readdirSync(local).find(name=>name.startsWith('hediet.vscode-drawio-'));
  assert(integration, 'Install Draw.io Integration before the live test');
  symlinkSync(join(local, integration),join(extensions, integration),'dir');
  writeFileSync(svg,vector(164));
  const model = diagram(260).match(/<mxGraphModel>.*<\/mxGraphModel>/)[0];
  const compressed = deflateRawSync(encodeURIComponent(model)).toString('base64');
  writeFileSync(join(folder,'second.drawio'), '<mxfile><diagram name="Compressed">'+compressed+'</diagram></mxfile>');
  writeFileSync(join(folder,'process.drawio'),readFileSync('docs/fixtures/bpmn-2-example.drawio'));
}
const source = ['# Consegna','Verifica finale','[Flusso](<stato lavoro.drawio>)','```mermaid\nflowchart LR\n  A[Bozza] --> B[Invio]\n```','![Stato](badge.drawio.svg)','[Allegato](manca.drawio)', ...(live?['![SVG](plain.svg)','![Secondo](second.drawio)','![Processo](process.drawio)']:[])].join('\n\n')+'\n';
writeFileSync(file,source);
if (showcase) {
  const {prepareShowcase}=await import('./showcase.mjs');
  prepareShowcase(folder,file);
}
if (widthSync) {
  writeFileSync(second,'# Second note\n\nPage width test.\n');
  mkdirSync(join(folder,'.vscode'));
  writeFileSync(workspace,'{}');
}
console.log('VS Code / temporary profile',base);
const binary = process.env.VSCODE_BIN || (process.platform==='win32'
  ? [process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA,'Programs'),process.env.ProgramFiles]
    .filter(Boolean).map(dir=>join(dir,'Microsoft VS Code','Code.exe')).find(path=>existsSync(path))
  : process.platform==='darwin' ? '/Applications/Visual Studio Code.app/Contents/MacOS/Code' : '/usr/share/code/code');
if (!binary || !existsSync(binary)) throw Error('Set VSCODE_BIN to the VS Code executable');
const host = spawn(binary,
  ['--locale='+(process.env.FOGLIO_LOCALE || 'en'),'--user-data-dir='+profile,'--extensions-dir='+extensions,'--remote-debugging-port=0','--disable-workspace-trust','--disable-updates','--skip-welcome','--skip-release-notes','--new-window',folder,file],{stdio:['ignore','ignore','pipe']});
host.stderr.on('data',data=>{if(/FATAL|Extension host terminated/.test(data)) console.log(data.toString().slice(0,250))});
let page, browser;
async function until(get, name, timeout=30000) {
  const end=Date.now()+timeout;
  do {const value=await get(); if(value)return value; await wait(150)} while(Date.now()<end);
  throw Error('Timeout: '+name);
}
async function editor(heading){
  return until(async()=>{for(const frame of page.frames()) if(await frame.locator('.milkdown .ProseMirror[contenteditable=true] h1').filter({hasText:heading}).count().catch(()=>0))return frame},'editor');
}
const read = path=>readFileSync(path,'utf8');
const shot = async (name,clip)=>page.screenshot({clip,path:join(base,name+'.png'),scale:'css'});
async function run() {
  const port=join(profile,'DevToolsActivePort');
  await until(()=>existsSync(port),'VS Code');
  browser=await chromium.connectOverCDP('http://127.0.0.1:'+read(port).split('\n')[0]);
  page=await until(()=>browser.contexts()[0].pages().find(p=>p.url().includes('workbench')),'workbench');
  page.setDefaultTimeout(7500);
  page.on('pageerror',e=>console.warn((e.stack || e.message).slice(0,1800)));
  const cdp=await page.context().newCDPSession(page);
  const resize=async (width,height=930)=>{await cdp.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false}); await wait(500)};
  await resize(1330);
  const openFoglio=async(heading='Consegna')=>{
    const action = page.locator('.editor-actions .action-label[aria-label*="Foglio"],.editor-actions .action-label[title*="Foglio"]').first();
    if(process.env.FOGLIO_ICON==='1' && heading==='Consegna') {
      await action.waitFor({timeout:15000});
      await until(()=>action.evaluate(el=>[el,el.querySelector('span')].some(item=>item &&
        [null,'::before'].some(pseudo=>getComputedStyle(item,pseudo).backgroundImage.includes('foglio.svg')))),'command icon',3500);
      await shot('foglio-command',{x:895,y:28,width:435,height:62});
    }
    await action.click({timeout:15000});
    return editor(heading);
  };
  page.on('response',r=>{if(r.status()===403) console.log('unavailable',new URL(r.url()).pathname.split('/').pop())});
  page.on('console',m=>{ if(/\[Foglio\]|Refused to|Failed to load|security policy/i.test(m.text()))console.log(m.text().slice(0,320)) });
  if (showcase) {
    const {captureShowcase}=await import('./showcase.mjs');
    return captureShowcase({page,openFoglio,until,resize,folder,file,base});
  }
  if (widthSync) {
    const {checkWidthSync}=await import('./width-sync.mjs');
    return checkWidthSync({widthFallback,page,openFoglio,until,shot,resize,settings,workspace,file,second});
  }
  if (process.argv.includes('--find')) {
    const {checkFind}=await import('./find.mjs');
    return checkFind({folder,page,openFoglio,until,shot,resize});
  }
  if (process.argv.includes('--typography')) {
    const {checkTypography}=await import('./typography.mjs');
    return checkTypography({folder,page,openFoglio,until,shot,resize});
  }
  if (process.argv.includes('--table-size')) {
    const {checkTableSize}=await import('./table-size.mjs');
    return checkTableSize({folder,page,openFoglio,until,shot,resize});
  }
  if (process.argv.includes('--tables')) {
    const {checkTables}=await import('./tables.mjs');
    return checkTables({folder,page,openFoglio,until,shot,resize});
  }
  if (reading) {
    const {checkAppearance}=await import('./appearance.mjs');
    return checkAppearance({folder,page,openFoglio,until,shot,resize});
  }
  if (codeTheme) {
    const {checkCodeTheme}=await import('./code-theme.mjs');
    return checkCodeTheme({folder,page,openFoglio,until,shot,resize});
  }
  if (process.argv.includes('--anchors')) {
    const {checkAnchors}=await import('./anchors.mjs');
    return checkAnchors({folder,page,openFoglio,until,shot,resize});
  }
  if (process.argv.includes('--inline-edit')) {
    const {checkInlineEdit}=await import('./inline-edit.mjs');
    return checkInlineEdit({folder,page,openFoglio,until,shot,resize});
  }
  if (process.argv.includes('--gestures')) {
    const {checkGestures}=await import('./gestures.mjs');
    return checkGestures({folder,page,openFoglio,until,shot,resize,settings});
  }
  if (process.argv.includes('--preview-links')) {
    const {checkLinks}=await import('./links.mjs');
    return checkLinks({folder,page,openFoglio,until,shot,resize});
  }
  if (process.argv.includes('--previews')) {
    const {checkPreviews}=await import('./previews.mjs');
    return checkPreviews({folder,page,openFoglio,until,shot,resize});
  }
  if (process.argv.includes('--drawio-block')) {
    const {checkDrawioBlock}=await import('./drawio-block.mjs');
    return checkDrawioBlock({folder,page,openFoglio,until,shot,resize});
  }
  const f=await openFoglio();
  const started=Date.now();
  const doc=f.locator('.milkdown .ProseMirror[contenteditable=true]').first();
  const toggle=f.locator('#foglio-theme');
  const image=f.locator('img.foglio-diagram').first();
  const width = (locator,n) => locator.evaluateAll((images,n)=>images.some(img=>img.complete && Math.abs(img.naturalWidth-n)<=5 && img.getBoundingClientRect().width>0),n);
  const metric = async (target, ok, start, timeout=22000) => {
    const end=start+timeout;
    while(!await ok() && Date.now()<end)await wait(30);
    const ms=Date.now()-start;
    console.log(target,ms,'ms');
    assert(await ok(),target);
    return ms;
  };
  let initial;
  if (live) {
    initial=await Promise.all([
      metric('SVG',()=>width(doc.locator('img[alt="SVG"]'),164),started),
      metric('Draw.io link',()=>width(image,200),started),
      metric('Draw.io compressed image',()=>width(doc.locator('img[alt="Secondo"]'),260),started),
      metric('Draw.io BPMN',()=>doc.locator('img[alt="Processo"]').evaluateAll(els=>els.some(el=>el.complete && el.naturalWidth>400 && el.naturalHeight>150)),started),
    ]);
  }
  await until(()=>image.evaluate(el=>el.naturalWidth>150,{},{timeout:20000}),'Draw.io');
  await until(async()=> (await f.locator('.mermaid-preview svg').first().textContent()).includes('Invio'),'Mermaid');
  await until(()=>doc.locator('img[alt="Stato"]').evaluate(el=>el.naturalWidth===116),'SVG');
  assert(await doc.getByRole('button',{name:'Edit Markdown link for manca.drawio'}).isVisible());
  assert.equal(await doc.locator('img[alt=Allegato]').count(),1);
  assert.doesNotMatch(await f.locator('body').innerText(),/beautifully expressed/i);
  assert(await doc.locator(':scope > p').first().evaluate(el=>{
    const {left,width} = el.getBoundingClientRect();
    const pane = document.documentElement.clientWidth;
    return width===Math.min(900,pane-96) && Math.abs(2*left+width-pane)<1;
  }));
  assert(await image.isVisible() && await f.locator('.mermaid-preview svg').first().isVisible());
  assert.match(await doc.innerText(),/Check the file path/);
  if (live) {
    // A desktop conversion could mask a broken viewer in the packaged webview.
    assert(await image.evaluate(el=>el.src.startsWith('blob:')), 'Expected the isolated draw.io viewer');
    const viewer = f.locator('iframe[sandbox="allow-scripts"][aria-hidden="true"]');
    assert.equal(await viewer.count(),1);
    assert((await viewer.getAttribute('srcdoc')).length<4096,'Do not embed the viewer bundle in srcdoc');
    const badge = join(folder, 'badge.drawio.svg');
    const before = Date.now();
    writeFileSync(badge,read(badge).replace('width="116"','width="134"'));
    await metric('Draw.io SVG save',()=>width(doc.locator('img[alt="Stato"]'),134),before,1500);
  }
  await shot('light');
  await toggle.click();
  await until(()=>f.locator('body').getAttribute('data-preview-theme').then(t=>t==='dark'),'dark');
  await until(()=>read(settings).includes('"dark"'),'persist');
  await shot('dark');
  await doc.getByText('Verifica finale',{exact:true}).click();
  await page.keyboard.press('Meta+ArrowRight');
  await page.keyboard.type(' completata',{delay:45});
  await wait(700);
  if (live) {
    const t=Date.now();
    writeFileSync(xml+'.tmp',diagram(340));
    renameSync(xml+'.tmp',xml);
    const elapsed=await metric('Draw.io atomic save',()=>width(image,340),t);
    writeFileSync(svg, vector(210));
    const refresh=await metric('plain SVG save',()=>width(doc.locator('img[alt="SVG"]'),210),Date.now(),4500);
    writeFileSync(join(folder,'second.drawio'),diagram(360));
    await metric('Draw.io image save',()=>width(doc.locator('img[alt="Secondo"]'),360),Date.now(),2000);
    assert(initial[0]<1500 && Math.max(...initial)<3000 && elapsed<1500 && refresh<1500,'interactive refresh');
  } else writeFileSync(xml,diagram(340));
  await until(()=>image.evaluate(el=>el.naturalWidth>310),'automatic refresh');
  assert.match(await doc.innerText(),/Verifica finale completata/);
  await doc.getByText('Verifica finale completata',{exact:true}).click();
  await page.keyboard.press('Meta+ArrowRight');
  await page.keyboard.type('!');
  await page.keyboard.press('Meta+s');
  await until(()=>read(file).includes('finale completata!'),'save',6000);
  assert.equal(read(file).trim(),source.replace('finale','finale completata!').trim());
  console.log('A1 A3 A4 OK - saved text, link, decoded diagrams and live refresh');
  console.log('saved theme', JSON.parse(read(settings))['foglio.previewTheme']);
  if (live) {
    // Use the real Draw.io editor, then return to the same Markdown tab.
    await f.locator('.markcanvas-drawio-overlay-button:visible').first().click();
    const draw = await until(async()=>{
      for (const candidate of page.frames()) {
        const label=candidate.locator('.geDiagramContainer').getByText('Revisione',{exact:true}).first();
        if (await label.isVisible().catch(()=>false)) return label;
      }
    },'Draw.io canvas',14000);
    await draw.dblclick();
    await page.keyboard.press('Meta+a');
    await page.keyboard.type('Approvato');
    await page.keyboard.press('Escape');
    await wait(350);
    await page.keyboard.press('Meta+s');
    await until(()=>read(xml).includes('Approvato'),'Draw.io persisted label',6000);
    const saved=Date.now();
    await page.locator('.tab').filter({ hasText:'Consegna.md' }).last().click();
    await metric('Draw.io UI save + tab switch',async()=> image.evaluate(async el=>{
      if(!el.complete || !el.src.startsWith('blob:') || !el.naturalWidth) return false;
      return (await (await fetch(el.src)).text()).includes('Approvato');
    }).catch(()=>false),saved,3500);
    await shot('updated');
    assert.equal(read(file).trim(),source.replace('finale','finale completata!').trim());
    await doc.getByText('Verifica finale completata!',{exact:true}).click();
  }
  await page.keyboard.press('Meta+w');
  await until(()=>f.isDetached(),'close');
  // The built-in Markdown tab is still open. Select it explicitly since Quick Open
  // can restore the last used custom editor when the drawing was the active tab.
  await page.locator('.tab').filter({ hasText:'Consegna.md' }).first().click();
  const reopened=await openFoglio();
  console.log('reopened theme',JSON.parse(read(settings))['foglio.previewTheme']);
  await until(()=>reopened.locator('body').getAttribute('data-preview-theme').then(t=>t==='dark'),'reopen',5000);
  await until(()=>reopened.locator('img.foglio-diagram').first().evaluate(el=>el.naturalWidth>310),'reopened diagram');
  await resize(800);
  await shot('narrow');
  await reopened.locator('#foglio-theme').click();
  await until(()=>reopened.locator('body').getAttribute('data-preview-theme').then(t=>t==='light'),'light');
  console.log('A2 OK - dark persisted, light restored in narrow editor');
  if (process.env.FOGLIO_MENU === '1') {
    const {checkBlockMenu}=await import('./block-menu.mjs');
    await checkBlockMenu({folder,page,openFoglio,until,shot,resize});
  }
  if (process.env.FOGLIO_CONVERT === '1') {
    const {checkBlockStyle}=await import('./block-style.mjs');
    await checkBlockStyle({folder,page,openFoglio,until,shot,resize});
  }
  if (process.env.FOGLIO_BLOCK === '1') {
    const {checkBlockInsert}=await import('./block-insert.mjs');
    await checkBlockInsert({folder,page,openFoglio,until,shot,resize});
  }
  if (process.env.FOGLIO_APPEARANCE === '1') {
    const {checkAppearance}=await import('./appearance.mjs');
    await checkAppearance({folder,page,openFoglio,until,shot,resize});
  }
  if (process.env.FOGLIO_ICON === '1') {
    await resize(1350,930);
    await page.keyboard.press('Meta+Shift+x');
    const search=page.locator('.extensions-viewlet .suggest-input-container .monaco-editor').first();
    await search.waitFor();
    await page.keyboard.press('Meta+a');
    await page.keyboard.type('@installed Foglio');
    const row=page.locator('.extensions-viewlet .monaco-list-row').filter({hasText:'Foglio'}).first();
    await row.waitFor();
    await until(()=>row.locator('img').evaluateAll(imgs=>imgs.some(img=>img.complete && img.naturalWidth===512 && img.src.includes('foglio.png'))),'extension icon',5500);
    await row.click();
    await page.mouse.move(110,610);
    await page.getByText(JSON.parse(read('package.json')).description,{exact:true}).first().waitFor();
    await until(async()=>{
      for (const candidate of page.frames()) {
        if (await candidate.getByRole('heading',{name:'Get started',exact:true}).isVisible().catch(()=>false)
            && await candidate.getByRole('heading',{name:'Export to PDF or HTML',exact:true}).count()) return true;
      }
    },'English Details page',7000);
    await shot('foglio-brand',{x:0,y:0,width:1350,height:865});
    console.log('Foglio icon displayed in Extensions and Open in Foglio');
  }
  if (process.env.FOGLIO_EXPORT === '1') {
    const {checkExport} = await import('./export.mjs');
    await checkExport({base,folder,page,openFoglio,until,shot,resize,reopened});
  }
  if (process.env.FOGLIO_LINKS === '1') {
    const {checkLinks} = await import('./links.mjs');
    await checkLinks({folder,page,openFoglio,until,shot,resize});
  }
  if (process.env.FOGLIO_RESIZE === '1') {
    const {checkResize} = await import('./resize.mjs');
    await checkResize({folder, page, openFoglio, until, shot, resize});
  }
  if (process.env.FOGLIO_MEDIA === '1') {
    const {checkMedia} = await import('./media.mjs');
    await checkMedia({folder, page, openFoglio, until, shot, resize});
  }
  if (process.env.FOGLIO_CARET === '1') {
    const {checkCaret} = await import('./caret.mjs');
    await checkCaret({folder, page, openFoglio, until, shot, resize});
  }
  if (process.env.FOGLIO_STYLE === '1') {
    const {checkTableStyle} = await import('./table-style.mjs');
    await checkTableStyle({folder, page, openFoglio, until, shot, resize});
  }
  if (process.env.FOGLIO_WIDTH === '1') {
    const {checkWidths} = await import('./page-width.mjs');
    await checkWidths({folder, page, openFoglio, until, shot, resize});
  }
  if (process.env.FOGLIO_TABLES === '1') {
    const {checkTables} = await import('./tables.mjs');
    await checkTables({folder, page, openFoglio, until, shot, resize});
  }
  if (process.env.FOGLIO_TYPOGRAPHY === '1') {
    const {checkTypography} = await import('./typography.mjs');
    await checkTypography({folder, page, openFoglio, until, shot, resize});
  }
  if(process.env.FOGLIO_REFERENCES==='1') {
    await resize(1330);
    const {checkReferences}=await import('./references.mjs');
    await checkReferences({folder,page,openFoglio,until,shot});
  }
}
try {
  await run();
} catch(e) {
  if(page) console.log('actions',await page.locator('.editor-actions .action-label').evaluateAll(nodes=>nodes.map(n=>[n.className,n.getAttribute('aria-label')])).catch(()=>[]));
  if(page) await shot('error').catch(()=>{});
  console.error(read(file).slice(0,400));
  throw e;
} finally {
  await browser?.close();
  host.kill('SIGTERM');
}
