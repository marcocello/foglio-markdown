import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {makePdf} from './media.mjs';

export async function checkGestures({folder,page,openFoglio,until,shot,resize,settings}) {
  const name='Gestures.md', file=join(folder,name);
  const local='[Local **file**](<file notes.txt> "Notes")';
  const web="[Visit](https://example.org/guide 'Project page')";
  const draw='[Process](<stato lavoro.drawio>)';
  const pdf='[Brief](guide.pdf)';
  const png='![Status](plain.svg "Chart")';
  const tableRef='[12\\]](#piano)';
  const original=['# Project guide',web+' and '+local+'.',
    '__Draft__ and **Draft** with _notes_, ~~old~~ and `const`.',
    '```js\nconst test = 1;\n```',
    '[Plan](#piano) or [next section](#more-info).','**[Schedule](#piano).**',draw,pdf,png,
    '<table><tr><td><a href="#piano">HTML link</a></td></tr></table>',
    'Before <a href="#piano">inline HTML</a> after.',
    'A **bold _word_** and [a duplicate](<file notes.txt>).',
    ...Array.from({length:24},(_,i)=>'Example '+i),'<a id="piano"></a>',
    ...Array.from({length:24},(_,i)=>'Note '+i),'## More info','End.',
    '| [Topic](#more-info) | Source |\n| --- | --- |\n| Select cell | See ['+tableRef+' and [guide](#piano). |'].join('\n\n')+'\n';
  writeFileSync(file,original);
  writeFileSync(join(folder,'guide.pdf'),makePdf());
  writeFileSync(join(folder,'file notes.txt'),'Local reference');
  await resize(1330,980);
  await page.locator('.explorer-viewlet').getByText(name,{exact:true}).first().dblclick();
  await page.locator('.tab.active').getByText(name,{exact:true}).first().waitFor();
  const frame=await openFoglio('Project guide');
  const doc=frame.locator('.milkdown .ProseMirror[contenteditable=true]').first();
  const hint=frame.locator('.foglio-source-hint');
  const field=frame.getByRole('textbox',{name:'Markdown link',exact:true});
  const header=kind=>doc.locator('[data-kind="'+kind+'"] .foglio-preview-name');
  const link=name=>doc.getByRole('link',{name,exact:true});
  const ctrl=process.platform==='darwin'?'Meta':'Control';
  async function inspect(target,expected) {
    console.log('Inspect',expected);
    await target.hover();
    await page.waitForTimeout(420);
    assert(!await hint.isVisible(),'no source popup on hover');
    assert.equal(await frame.locator('.milkdown-link-preview:visible').count(),0);
    assert(!await field.isVisible());
  }
  for(const [target,raw] of [[link('Visit'),web],[doc.locator('a[href="file notes.txt"]').filter({hasText:'file'}).first(),local],[header('drawio'),draw],[header('pdf'),pdf]]) {
    await inspect(target,raw);
    if(raw===web) {
      const rect=await doc.boundingBox();
      await shot('gestures-hover',{...rect,height:280});
    }
    await target.click();
    assert(!await hint.isVisible());
    assert.equal(await field.textContent(),raw);
    await field.press('Escape');
  }
  const anchor=doc.locator('.foglio-anchor');
  const source=frame.locator('.foglio-link-source');
  for (const [label,raw] of [['12]',tableRef],['Topic','[Topic](#more-info)'],['guide','[guide](#piano)']]) {
    await doc.getByText('Select cell',{exact:true}).click();
    await link(label).click();
    assert(await field.isVisible(),'one click opens '+label+' from another table cell');
    assert.equal(await field.textContent(),raw);
    await field.press('Escape');
  }
  // Switching drafts redraws the table. The click must still target the
  // intended link, even when both links have the same destination.
  for (const [label,raw] of [['12]',tableRef],['guide','[guide](#piano)'],['12]',tableRef],['Topic','[Topic](#more-info)']]) {
    await link(label).click();
    assert.equal(await frame.locator('.fatal-error').count(),0,'switch to '+label);
    assert.equal(await field.textContent(),raw);
  }
  await field.fill('[unfinished');
  assert.equal(await field.textContent(),'[unfinished');
  await field.press('Escape');
  await link('guide').click();
  await link('12]').click({modifiers:[ctrl]});
  await until(()=>anchor.evaluate(el=>el.getBoundingClientRect().top>=0 && el.getBoundingClientRect().bottom<=innerHeight),'table link destination',3000);
  assert(!await source.isVisible());
  assert.equal(readFileSync(file,'utf8'),original);
  for(const [target,raw] of [[doc.locator('p strong').filter({hasText:'Draft'}).first(),'__Draft__'],
      [doc.locator('p strong').filter({hasText:'Draft'}).last(),'**Draft**'],
      [doc.locator('em').first(),'_notes_'],[doc.locator('del').first(),'~~old~~'],[doc.locator('p code').first(),'`const`'],
      [header('svg'),png],[anchor,'<a id="piano"></a>']]) {
    await inspect(target,raw);
    await target.click();
    assert.equal(await source.textContent(),raw);
    await source.press('Escape');
  }
  await doc.locator('.cm-content').hover();
  assert(!await source.isVisible());
  await inspect(link('inline HTML'),'<a href="#piano">inline HTML</a>');
  await link('inline HTML').click();
  assert.equal(await source.textContent(),'<a href="#piano">inline HTML</a>');
  await source.press('Escape');
  await inspect(link('HTML link'),'<a href="#piano">HTML link</a>');
  await link('HTML link').click();
  assert.equal(await source.textContent(),'<a href="#piano">HTML link</a>');
  await source.press('Escape');
  await inspect(doc.locator('em').filter({hasText:'word'}),'**bold _word_**');
  await inspect(link('a duplicate'),'[a duplicate](<file notes.txt>)');
  await inspect(link('Plan'),'[Plan](#piano)');
  await page.keyboard.press('Escape');
  await hint.waitFor({state:'hidden',timeout:1500});
  for (const [label,target] of [['Plan',doc.locator('.foglio-anchor')],['Schedule',doc.locator('.foglio-anchor')],['next section',doc.locator('h2')]]) {
    await link(label).click({modifiers:[ctrl]});
    await until(()=>target.evaluate(el=>el.getBoundingClientRect().top>=0 && el.getBoundingClientRect().bottom<=innerHeight),'destination '+label,3000);
    assert(!await field.isVisible());
  }
  await doc.locator('a[href="file notes.txt"]').filter({hasText:'file'}).first().click({modifiers:[ctrl]});
  await page.locator('.tab.active').getByText('file notes.txt',{exact:true}).first().waitFor({timeout:5000});
  await page.locator('.tab').filter({hasText:name}).last().click();
  await header('drawio').click({modifiers:[ctrl]});
  await page.locator('.tab.active').getByText('stato lavoro.drawio',{exact:true}).first().waitFor({timeout:5000});
  await until(async()=> {
    for (const candidate of page.frames()) {
      if (await candidate.locator('.geDiagramContainer').getByText('Revisione',{exact:true}).first().isVisible().catch(()=>false)) return true;
    }
  },'loaded Draw.io canvas',14000);
  await page.locator('.tab').filter({hasText:name}).last().click();
  await doc.waitFor();
  assert.equal(await page.locator('.tab.dirty').count(),0);
  assert.equal(readFileSync(file,'utf8'),original);
  const prefs=JSON.parse(readFileSync(settings,'utf8'));
  // Wait for VS Code to deliver the new binding before using it. Alt+click
  // still places an extra cursor while the original setting is active.
  await frame.evaluate(()=>{
    window.addEventListener('message',function onModifier(event){
      if(event.data?.type!=='linkModifier' || !event.data.alt) return;
      window.removeEventListener('message',onModifier);
      window.altReady=true;
    });
  });
  writeFileSync(settings,JSON.stringify({...prefs,'editor.multiCursorModifier':'ctrlCmd'}));
  await frame.waitForFunction(()=>window.altReady,null,{timeout:4500});
  await link('Plan').click({modifiers:['Alt']});
  await until(()=>anchor.evaluate(el=>el.getBoundingClientRect().top>=0 && el.getBoundingClientRect().bottom<=innerHeight),'Alt navigation',3000);
  await link('Visit').click();
  await field.fill('[Updated](https://example.org/guide)');
  await field.press('Enter');
  await page.keyboard.press(ctrl+'+s');
  await until(()=>readFileSync(file,'utf8').includes('[Updated]'),'save');
  assert.equal(readFileSync(file,'utf8'),original.replace(web,'[Updated](https://example.org/guide)'));
  let saved=readFileSync(file,'utf8');
  for (const [target,before,after] of [[doc.locator('p strong').filter({hasText:'Draft'}).last(),'**Draft**','**Ready**'],
      [link('inline HTML'),'<a href="#piano">inline HTML</a>','<a href="#more-info">section</a>'],
      [link('HTML link'),'<a href="#piano">HTML link</a>','<a href="#more-info">HTML destination</a>'],
      [anchor,'<a id="piano"></a>','<a id="schedule"></a>']]) {
    await target.click();
    await source.fill(after);
    await source.press('Enter');
    await page.keyboard.press(ctrl+'+s');
    saved=saved.replace(before,after);
    await until(()=>readFileSync(file,'utf8').includes(after),'saved '+after,4500);
    assert.equal(readFileSync(file,'utf8'),saved);
  }
  assert.equal(await anchor.innerText(),'#schedule');
  await link('Plan').click({modifiers:['Alt']});
  assert.match(await hint.innerText(),/Destination not found/);
  assert(!await source.isVisible());
  assert.equal(readFileSync(file,'utf8'),saved);
  await link('12]').click();
  const updatedRef='[longer reference](#schedule)';
  await page.keyboard.press(ctrl+'+a');
  assert.equal(await field.evaluate(el=>el.contains(getSelection().anchorNode) && getSelection().toString()),tableRef);
  await page.keyboard.type(updatedRef);
  await until(()=>page.locator('.tab.active.dirty').count(),'pending table link edit',4000);
  assert.equal(await field.textContent(),updatedRef);
  assert.equal(readFileSync(file,'utf8'),saved);
  await link('guide').click();
  assert.equal(await field.textContent(),'[guide](#piano)');
  await field.fill('[updated guide](#schedule)');
  await field.press('Enter');
  await page.keyboard.press(ctrl+'+s');
  await until(()=>readFileSync(file,'utf8').includes('updated guide'),'save table link');
  assert.equal(readFileSync(file,'utf8'),saved.replace(tableRef,updatedRef).replace('[guide](#piano)','[updated guide](#schedule)'));
  saved=readFileSync(file,'utf8');
  await link('longer reference').click();
  await page.keyboard.press(ctrl+'+a');
  await page.keyboard.type('[broken](../notes.md#plan');
  await until(()=>page.locator('.tab.active.dirty').count(),'pending incomplete link',4000);
  await link('updated guide').click();
  assert.equal(await field.textContent(),'[updated guide](#schedule)');
  await field.fill('[updated guide](../notes.md#appendix)');
  await page.keyboard.press(ctrl+'+s');
  saved=saved.replace(updatedRef,'[broken](../notes.md#plan').replace('[updated guide](#schedule)','[updated guide](../notes.md#appendix)');
  await until(()=>readFileSync(file,'utf8')===saved,'exact table with an incomplete link and a changed neighbor',4500);
  await link('updated guide').click();
  await page.keyboard.press(ctrl+'+a');
  await page.keyboard.press('Backspace');
  await page.keyboard.press(ctrl+'+s');
  saved=saved.replace('[updated guide](../notes.md#appendix)','');
  await until(()=>readFileSync(file,'utf8')===saved,'delete one table link',4500);
  console.log('G1–G4 OK. No hover popup, scoped selection, incomplete link, deletion and navigation.');
}
