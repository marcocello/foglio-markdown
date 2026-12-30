import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';

export async function checkAnchors({folder,page,openFoglio,until,shot,resize}) {
  const name = 'Anchors.md';
  const file = join(folder,name);
  const read = () => readFileSync(file,'utf8');
  const piano = '<a id="piano"></a>';
  const notes = "<a name='notes'></a>";
  const span = '<span id="appendix"></span>';
  const original = [
    '# Project guide', 'See the [plan](#piano).', piano, '## Plan', 'Review the draft.',
    notes+span+' Additional notes.', 'Example: `'+piano+'`',
    '```html\n'+piano+'\n```', 'Escaped: \\<a id="piano">\\</a>',
    '<a id="other">Visible content</a>',
  ].join('\n\n')+'\n';
  writeFileSync(file,original);
  await resize(1330,940);
  await page.locator('.explorer-viewlet').getByText(name,{exact:true}).first().dblclick();
  await page.locator('.tab.active').getByText(name,{exact:true}).first().waitFor();
  let frame=await openFoglio('Project guide');
  const doc=()=>frame.locator('.milkdown .ProseMirror[contenteditable=true]').first();
  const marker=id=>doc().getByRole('button',{name:'Edit HTML for #'+id,exact:true});
  async function inspect(id,html) {
    await marker(id).click();
    const source=doc().getByRole('textbox',{name:'HTML anchor',exact:true});
    await source.waitFor();
    assert.equal(await source.textContent(),html);
    return source;
  }
  await until(async()=>await doc().locator('span[data-type=html]').count()>0,'parsed HTML');
  const box=await doc().boundingBox();
  const clip={...box,height:390};
  await shot('anchors-light',clip);
  await marker('piano').waitFor({timeout:3000});
  assert.equal(await doc().getByRole('button',{name:/Edit HTML for/}).count(),3);
  assert.equal(await marker('piano').innerText(),'#piano');
  assert(await marker('piano').locator('svg').isVisible());
  assert((await marker('piano').boundingBox()).height<=28);
  assert.equal(await doc().locator('#piano,[name=notes],#appendix').count(),0);
  assert.equal(await doc().locator('p code').innerText(),piano);
  assert.equal(await doc().locator('.cm-content').innerText(),piano);
  const text=await doc().innerText();
  assert(text.includes('Escaped: '+piano) && text.includes('Visible content') && text.includes('Additional notes.'));
  assert(!/<\/(?:a|span)>/.test(text.split('Example:')[0]));
  const revealed=await inspect('piano',piano);
  await shot('anchors-html',clip);
  await revealed.press('Escape');
  await marker('piano').waitFor();
  await doc().locator('a[href="#piano"]').click();
  const field=frame.locator('.foglio-link-source');
  assert.equal(await field.textContent(),'[plan](#piano)');
  await field.press('Escape');
  await resize(820,925);
  await frame.locator('#foglio-theme').click();
  await inspect('notes',notes);
  await shot('anchors-dark');
  await page.keyboard.press('Escape');
  await marker('notes').waitFor();
  await marker('notes').press('Enter');
  await doc().getByRole('textbox',{name:'HTML anchor',exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await marker('notes').waitFor();
  await inspect('appendix',span);
  const paragraph=doc().getByText('Review the draft.',{exact:true});
  await paragraph.click();
  await marker('appendix').waitFor();
  assert.equal(await page.locator('.tab.dirty').count(),0);
  assert.equal(read(),original);
  console.log('A1 A2 OK. Compact anchors, exact source, literal examples, link and theme controls.');
  await page.keyboard.press('Meta+ArrowRight');
  await page.keyboard.type(' Done.');
  await page.keyboard.press('Meta+s');
  await until(()=>read().includes('Done.'),'save neighboring edit',5000);
  assert.equal(read(),original.replace('draft.','draft. Done.'));
  await page.locator('.tab.active').filter({hasText:name}).first().click({button:'middle'});
  await until(()=>frame.isDetached(),'close');
  await page.locator('.tab').filter({hasText:name}).first().click();
  frame=await openFoglio('Project guide');
  await inspect('piano',piano);
  console.log('A3 OK. No inspection edits, byte-exact anchor preservation and reopen.');
}
