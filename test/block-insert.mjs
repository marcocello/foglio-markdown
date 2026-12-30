import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';

export async function checkBlockInsert({folder,page,openFoglio,until,shot,resize}) {
  const name='Progetto.md', file=join(folder,name);
  const a='Lo schema descrive il percorso della misura.', b='Confrontare le due versioni.', c='Note di revisione.';
  const source=['# Progetto',a,b,c].join('\n\n')+'\n';
  const read=()=>readFileSync(file,'utf8');
  writeFileSync(file,source);
  await resize(1330);
  await page.locator('.explorer-viewlet').getByText(name,{exact:true}).first().dblclick();
  await page.locator('.tab.active').getByText(name,{exact:true}).first().waitFor();
  const frame=await openFoglio('Progetto');
  const doc=frame.locator('.milkdown .ProseMirror[contenteditable=true]').first();
  const plus=frame.locator('#foglio-block-add'), menu=frame.locator('#foglio-block-menu');
  const target=text=>doc.getByText(text,{exact:true}).first();
  async function open(text, screenshot) {
    if (await menu.isVisible()) {
      await page.keyboard.press('Escape');
      await menu.waitFor({state:'hidden'});
    }
    await target(text).hover({position:{x:12,y:14}});
    await plus.waitFor();
    assert.equal(await frame.locator('.milkdown-block-handle:visible').count(),0);
    const pos=await plus.boundingBox(), rect=await target(text).boundingBox();
    assert(pos.x+pos.width<=rect.x+1 && Math.abs(pos.y+pos.height/2-rect.y-17)<6);
    assert(await plus.evaluate(el=>el.getBoundingClientRect().left>=0));
    if(screenshot) {
      await shot('block-plus');
      await target(text).hover({position:{x:12,y:14}});
    }
    await plus.click();
    await menu.waitFor();
    assert.doesNotMatch(await menu.innerText(),/Transform|Add below|Trasforma|Aggiungi sotto/);
    assert(await menu.evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0 && r.bottom<=innerHeight+1 && r.left>=0 && r.right<=innerWidth+1}));
    if(screenshot) await shot('block-menu');
  }
  async function choose(label) {
    await menu.getByRole('button',{name:label,exact:true}).click();
    assert(await menu.isVisible(),'Menu open after '+label);
  }
  async function blankLine() {
    if (await menu.isVisible()) await page.keyboard.press('Escape');
    await target(a).click();
    await page.keyboard.press('Meta+ArrowRight');
    await page.keyboard.press('Enter');
    await plus.waitFor();
    assert.equal(await plus.innerText(),'+');
    if (!await doc.locator('h2').count()) await shot('menu-empty');
    // A native mouse move can arrive while VS Code is taking the screenshot.
    const empty = doc.locator(':scope > p').nth(1);
    await empty.hover({position:{x:12,y:14}});
    assert.equal(await plus.innerText(),'+');
    const rect = await empty.boundingBox(), icon = await plus.boundingBox();
    assert(Math.abs(rect.y+rect.height/2-icon.y-icon.height/2)<5);
    await plus.click();
    await menu.waitFor();
  }
  const save=async check=>{
    await page.keyboard.press('Meta+s');
    await until(()=>check(read()),'block save',5000);
  };
  await target(c).click();
  await open(a,true);
  await page.keyboard.press('Escape');
  await menu.waitFor({state:'hidden'});
  await open(a);
  await choose('Image or attachment');
  const picker=page.locator('.quick-input-widget input:visible').first();
  await picker.waitFor();
  await page.keyboard.press('Escape');
  await picker.waitFor({state:'hidden'});
  assert.equal(await doc.locator(':scope > p').count(),3);
  assert.equal(await page.locator('.tab.active.dirty').count(),0);
  assert.equal(read(),source);
  await blankLine();
  await choose('Heading 2');
  await doc.locator('h2').waitFor();
  await page.keyboard.type('Risultati');
  await save(text=>text===source.replace(b,'## Risultati\n\n'+b));
  console.log('B1 B2 OK. Hover, menu, Escape and saved heading at the requested paragraph.');
  await frame.locator('#foglio-width').click();
  await frame.locator('#foglio-theme').click();
  await resize(800,720);
  await open(b);
  await shot('block-dark');
  await choose('Image or attachment');
  await picker.waitFor();
  await picker.fill(join(folder,'plain.svg'));
  await picker.press('Enter');
  await doc.locator('img[alt="plain"]').waitFor();
  assert(await menu.isVisible());
  await save(text=>text.includes(b+'\n\n![plain](plain.svg)\n\n'+c));
  console.log('B3 OK. File cancellation, SVG preview and saved target.');
  await open(c);
  await choose('Table');
  await doc.locator('table th').first().waitFor();
  await page.keyboard.type('Fase');
  await save(text=>text.includes(c+'\n\n|') && text.includes('Fase'));
  await shot('block-table');
  console.log('B2 OK. Editable table after last paragraph.');
  await resize(1330);
  const beforeList=read();
  const paragraphs=await doc.locator(':scope > p').count();
  await blankLine();
  await choose('Paragraph');
  const empty=doc.locator(':scope > p').nth(1);
  await until(async()=>await empty.innerText().then(s=>!s.trim()),'blank paragraph',3000);
  await choose('Bulleted list');
  await page.keyboard.type('Controllo');
  await save(text=>text.includes(a+'\n\n- Controllo\n\n## Risultati'));
  assert.equal(await doc.locator(':scope > p').count(),paragraphs);
  assert.equal(read(),beforeList.replace(a,a+'\n\n- Controllo'));
  assert(await target(a).evaluate(el=>el.nextElementSibling?.matches('ul') && el.nextElementSibling.nextElementSibling?.matches('h2')));
  console.log('B2 OK. Keyboard paragraph insertion, empty line reused for a list.');
}
