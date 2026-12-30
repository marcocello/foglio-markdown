import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';

export async function checkInlineEdit({folder,page,openFoglio,until,shot,resize}) {
  const name='Inline.md', file=join(folder,name);
  const link='[Project guide](https://example.org/docs "Notes")';
  const wrapped='**[Project plan](#team).**';
  const separate='__[Schedule](#team)__';
  const original=['# Project notes','Read the '+link+' before starting.',
    'Compare **draft draft** and _final_.','See [our **team**](#team).',
    '<a id="team"></a>','[Flow](<stato lavoro.drawio>)',
    'Check [A &amp; B](#team).', 'See [details](https://example.org/'+ 'section/'.repeat(15)+') today.',
    '- '+wrapped+' Next steps.\n- '+separate+'. Other steps.\n- [**Notes**](#team).'].join('\n\n')+'\n';
  writeFileSync(file,original);
  await resize(1330,980);
  await page.locator('.explorer-viewlet').getByText(name,{exact:true}).first().dblclick();
  await page.locator('.tab.active').getByText(name,{exact:true}).first().waitFor();
  const frame=await openFoglio('Project notes');
  const doc=frame.locator('.milkdown .ProseMirror[contenteditable=true]').first();
  const source=doc.locator('.foglio-link-source');
  const guide=doc.getByText('Project guide',{exact:true});
  const outside=doc.getByText('Project notes',{exact:true});
  async function moveAway(value) {
    await outside.hover();
    assert(await source.isVisible(),'moving the pointer must keep the source open');
    await frame.locator('#foglio-theme').focus();
    assert(await frame.locator('#foglio-theme').evaluate(el=>el===document.activeElement));
    assert(await source.isVisible(),'changing focus without a click must keep the source open');
    assert.equal(await source.textContent(),value);
    await source.click();
    assert.equal(await source.textContent(),value);
  }
  async function clickAt(element,index,offset,match) {
    await element.scrollIntoViewIfNeeded();
    const point=await element.evaluate((el,{index,match})=>{
      const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
      let text=walker.nextNode();
      while(match && text && text.data!==match) text=walker.nextNode();
      const range=document.createRange();
      range.setStart(text,index);
      range.setEnd(text,index+1);
      const glyph=range.getBoundingClientRect(), box=el.getBoundingClientRect();
      return {x:glyph.left-box.left+1,y:glyph.top-box.top+glyph.height/2};
    },{index,match});
    await element.click({position:point});
    await source.waitFor();
    const caret=await source.evaluate(el=>{
      if(el.tagName==='TEXTAREA') return el.selectionStart;
      const sel=getSelection(), range=document.createRange();
      range.selectNodeContents(el);
      range.setEnd(sel.focusNode,sel.focusOffset);
      return sel.isCollapsed && el.contains(sel.focusNode) ? range.toString().length : -1;
    });
    assert.equal(caret,offset,'source offset for '+await source.textContent());
  }
  async function snapshot(label) {
    assert.deepEqual(await source.evaluate(()=>['marker','url','string'].map(key=>
      Array.from(CSS.highlights.get('foglio-'+key),range=>range.toString()).join(''))),['[]()','https://example.org/docs','"Notes"']);
    const box=await doc.boundingBox();
    await shot('inline-'+label,{...box,height:Math.min(390,box.height)});
  }
  await clickAt(guide,8,9);
  assert.equal(await source.textContent(),link);
  assert(await source.evaluate(el=>{
    const css=getComputedStyle(el);
    return css.display==='inline' && css.borderTopWidth==='0px' && css.paddingLeft==='0px'
      && css.backgroundColor==='rgba(0, 0, 0, 0)' && css.outlineStyle==='none';
  }));
  await snapshot('light');
  await page.keyboard.press('Shift+ArrowRight');
  assert.equal(await source.evaluate(()=>getSelection().toString()),'g');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('X');
  assert.equal(await source.textContent(),link.replace('guide','Xguide'));
  await page.keyboard.press('Tab');
  assert(await source.isVisible(),'Tab must not dismiss an edit');
  await moveAway(link.replace('guide','Xguide'));
  await page.keyboard.press('Escape');
  assert(await doc.evaluate(()=>!CSS.highlights.has('foglio-url')));
  await clickAt(doc.getByText('A & B',{exact:true}),4,9);
  await page.keyboard.press('Escape');
  await clickAt(doc.getByText('draft draft',{exact:true}),6,8);
  await moveAway('**draft draft**');
  await page.keyboard.press('Escape');
  await clickAt(doc.locator('strong').filter({hasText:'team'}),2,9);
  await page.keyboard.press('Escape');
  await clickAt(doc.locator('.foglio-anchor'),2,8);
  await moveAway('<a id="team"></a>');
  await page.keyboard.press('Escape');
  await clickAt(doc.locator('.foglio-preview-name'),6,14);
  await moveAway('[Flow](<stato lavoro.drawio>)');
  await page.keyboard.press('Escape');
  const plan=doc.getByRole('link',{name:'Project plan',exact:true});
  const hint=frame.locator('.foglio-source-hint');
  await plan.hover();
  await page.waitForTimeout(420);
  assert(!await hint.isVisible());
  for (const [label,raw] of [['Project plan',wrapped],['Schedule',separate],['Notes','[**Notes**](#team)']]) {
    const target=doc.getByRole('link',{name:label,exact:true});
    await clickAt(target,2,raw.indexOf(label)+2);
    assert.equal(await source.textContent(),raw);
    const line=await source.evaluate(el=>el.closest('p').innerText);
    assert.equal(line,label==='Project plan'?wrapped+' Next steps.':label==='Schedule'?separate+'. Other steps.':raw+'.');
    await source.press('Escape');
  }
  const firstItem=doc.locator('p').filter({hasText:'Next steps.'});
  await clickAt(firstItem,0,wrapped.indexOf('.'),'.');
  assert.equal(await source.textContent(),wrapped);
  await source.press('Escape');
  await plan.click();
  await source.fill('**[Broken](.**');
  await source.press('Escape');
  await frame.locator('#foglio-theme').click();
  await resize(800,980);
  await doc.getByText('details',{exact:true}).click();
  assert(await source.evaluate(el=>el.getClientRects().length>1 && el.parentElement.parentElement.scrollWidth<=el.closest('p').clientWidth+1));
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.tab.dirty').count(),0);
  assert.equal(readFileSync(file,'utf8'),original);
  await clickAt(guide,8,9);
  await snapshot('dark');
  await page.keyboard.type('new ');
  const next=doc.locator('p').filter({hasText:'Compare'});
  await next.click({position:{x:2,y:12}});
  await source.waitFor({state:'hidden'});
  assert(await doc.getByText('Project new guide',{exact:true}).isVisible());
  assert(await next.evaluate(el=>el.contains(getSelection().focusNode)),'the caret stays in the clicked paragraph');
  await page.keyboard.press('ControlOrMeta+s');
  await until(()=>readFileSync(file,'utf8').includes('new guide'),'save',4500);
  assert.equal(readFileSync(file,'utf8'),original.replace('guide','new guide'));
  await doc.getByText('Project new guide',{exact:true}).click();
  await source.fill('[unfinished](');
  assert.equal(await source.textContent(),'[unfinished](');
  await page.keyboard.press('Escape');
  await source.waitFor({state:'hidden'});
  await doc.getByText('Project new guide',{exact:true}).click();
  await source.fill(link);
  await page.keyboard.press('Enter');
  await source.waitFor({state:'hidden'});
  await page.keyboard.press('ControlOrMeta+s');
  await until(()=>readFileSync(file,'utf8')===original,'save after Enter',4500);
  await plan.click();
  const changed=wrapped.replace('plan','summary');
  await source.fill(changed);
  await source.press('Enter');
  await page.keyboard.press('ControlOrMeta+s');
  await until(()=>readFileSync(file,'utf8').includes('Project summary'),'save wrapped link',4500);
  assert.equal(readFileSync(file,'utf8'),original.replace(wrapped,changed));
  // Save with the workbench command. It bypasses the webview's keydown handler.
  const dirty=page.locator('.tab.active.dirty').filter({hasText:name});
  await until(async()=>await dirty.count()===0,'clean after first save');
  await guide.click();
  const edited=link.replace('/docs','/manual');
  await source.fill(edited);
  await until(()=>dirty.count(),'unsaved link while its source is open',4000);
  assert.equal(await source.textContent(),edited);
  assert.equal(readFileSync(file,'utf8'),original.replace(wrapped,changed));
  await page.keyboard.press('F1');
  const command=page.locator('.quick-input-widget input:visible').first();
  await command.fill('>File: Save');
  await page.locator('.quick-input-widget .monaco-list-row').getByText('File: Save',{exact:true}).first().click();
  const saved=original.replace(wrapped,changed).replace(link,edited);
  await until(()=>readFileSync(file,'utf8')===saved,'native Save from the open source',4500);
  await until(async()=>await dirty.count()===0,'clean after native save');
  assert.equal(await source.textContent(),edited);
  await source.fill('[unfinished](');
  await until(()=>dirty.count(),'incomplete edit available to Save',3000);
  await source.press('Escape');
  assert.equal(await guide.getAttribute('href'),'https://example.org/manual');
  await guide.click();
  await source.fill(edited.replace('guide','manual'));
  await until(()=>dirty.count(),'second edit after native save');
  await source.press('ControlOrMeta+s');
  await until(()=>readFileSync(file,'utf8')===saved.replace('Project guide','Project manual'),'shortcut after native save');
  await doc.getByText('Project manual',{exact:true}).click();
  await source.fill('[unfinished](');
  await source.press('ControlOrMeta+s');
  await until(()=>readFileSync(file,'utf8')===saved.replace(edited,'[unfinished]('),'save incomplete source',4500);
  console.log('Dirty tab, native Save, incomplete draft, Escape after saving and shortcut OK.');
  console.log('I1–I4 OK. Inline source, clicked offsets, wrapping, typing, focus changes, outside click, validation, cancel and exact save.');
}
