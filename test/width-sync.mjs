import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

export async function checkWidthSync({widthFallback,page, openFoglio, until, shot, resize, settings, workspace, file, second}) {
  const read = path => readFileSync(path, 'utf8');
  const originals = [read(file),read(second)];
  const widthSetting = path => JSON.parse(read(path))['foglio.pageWidth'];
  const toggle = frame => frame.locator('#foglio-width');
  const paragraph = frame => frame.locator('p').filter({hasText:'Verifica finale'}).first();
  const measure = frame => paragraph(frame).evaluate(el=>{
    const {left,right,width} = el.getBoundingClientRect();
    return {left, right:document.documentElement.clientWidth-right, width};
  });
  const size = async frame => (await measure(frame)).width;
  const tab = name => page.locator('.tab').filter({hasText:name}).last();
  async function check(frame, wide) {
    const button = toggle(frame);
    const label = wide ? 'Use standard width' : 'Use full width';
    await until(async()=>await button.getAttribute('title')===label,label,5000);
    assert.equal(await button.getAttribute('aria-label'),label);
    // Move inside the webview so Chromium clears :hover before sampling idle colors.
    await frame.locator('.ProseMirror h1').first().hover();
    assert(!await button.evaluate(el=>el.matches(':hover')));
    const idle = await frame.locator('#foglio-width,#foglio-theme').evaluateAll(nodes=>nodes.map(el=>{
      const style=getComputedStyle(el);
      return [style.backgroundColor,style.color];
    }));
    assert.equal(idle.length,2);
    assert.deepEqual(idle[0],idle[1]);
    return button.locator('svg').innerHTML();
  }
  // Compare the same paragraph before and after Open in Foglio.
  const reader = await until(async()=>{
    for (const frame of page.frames()) {
      if (await paragraph(frame).isVisible().catch(()=>false)) return frame;
    }
  },'VS Code Markdown Editor');
  async function layouts(frame) {
    const sizes = [];
    for (const width of [800,1280,1560]) {
      await resize(width);
      sizes.push(await measure(frame));
    }
    return sizes;
  }
  const reference = await layouts(reader);
  const first = await openFoglio('Consegna');
  const expand = await check(first,false);
  assert.deepEqual(await layouts(first),reference);
  console.log('Matched Markdown Editor paragraph width and margins',reference);
  const standard = await size(first);
  assert.equal(standard,900);
  await toggle(first).click();
  const collapse = await check(first,true);
  assert.notEqual(expand,collapse);
  assert(await size(first)>standard+180);
  if (!widthFallback) await until(()=>widthSetting(settings)==='full','saved full width');
  await shot('width-full');
  await page.locator('.explorer-viewlet').getByText('Second.md',{exact:true}).first().dblclick();
  await page.locator('.tab.active').getByText('Second.md',{exact:true}).first().waitFor();
  const other = await openFoglio('Second note');
  assert.equal(await check(other,true),collapse);
  await toggle(other).click();
  if (!widthFallback) await until(()=>widthSetting(settings)==='standard','saved standard width');
  await tab('Consegna.md').click();
  assert.equal(await check(first,false),expand);
  assert.equal(await size(first),standard);
  const heading = await first.locator('.ProseMirror h1').first().boundingBox();
  const handle = await first.locator('#foglio-block-add').boundingBox();
  const gap = heading.x - handle.x - handle.width;
  assert(gap>=0 && gap<10,'Heading control should follow the text after switching tabs, gap: '+gap);
  await shot('width-standard');
  console.log('Width actions, idle appearance, new and existing tabs passed');
  if (widthFallback) {
    await toggle(first).click();
    await tab('Consegna.md').click({button:'middle'});
    await until(()=>first.isDetached(),'close first');
    await tab('Consegna.md').click();
    const reopened = await openFoglio('Consegna');
    await check(reopened,true);
    assert(await size(reopened)>standard+180);
    assert.equal(widthSetting(settings),undefined);
    assert.equal(widthSetting(workspace),undefined);
    assert.equal(await page.getByText(/could not save the page width/i).count(),0);
    assert.deepEqual([read(file),read(second)], originals);
    console.log('Unregistered setting, tab sync and reopened width passed');
    return;
  }
  writeFileSync(workspace, JSON.stringify({'foglio.pageWidth':'full'}));
  await check(first,true);
  await first.locator('#foglio-theme').click();
  await until(()=>JSON.parse(read(settings))['foglio.previewTheme']==='dark','independent theme');
  await check(first,true);
  await toggle(first).click();
  await until(()=>widthSetting(workspace)==='standard','workspace width');
  await toggle(first).click();
  await until(()=>widthSetting(workspace)==='full','workspace full');
  assert.equal(widthSetting(settings),'standard');
  assert.equal(await first.locator('body').getAttribute('data-preview-theme'),'dark');
  await tab('Consegna.md').click({button:'middle'});
  await until(()=>first.isDetached(),'close first');
  await tab('Consegna.md').click();
  const reopened = await openFoglio('Consegna');
  await check(reopened,true);
  assert(await size(reopened)>standard+180);
  assert.deepEqual([read(file),read(second)], originals);
  assert.equal(await page.locator('.tab.dirty').count(),0);
  console.log('Workspace override, theme independence, reopen and untouched notes passed');
}
