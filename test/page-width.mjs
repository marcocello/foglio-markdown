import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

export async function checkWidths({folder, page, openFoglio, until, shot, resize}) {
  const name = 'Catalogo.md';
  const file = join(folder, name);
  const note = [
    '# Catalogo', '',
    '## Percorsi in bicicletta', '',
    '| ID | Percorso | Descrizione | Distanza |',
    '| --- | --- | --- | ---: |',
    '| 01 | Anello dei laghi | Strade secondarie, ponti in legno e una sosta panoramica al lago. | 42 km |',
    '| 02 | Via del sale | Dalla stazione al mare lungo il percorso delle antiche saline. | 18 km |',
    '| 03 | Boschi del nord | Sentiero nel bosco con salita finale fino al rifugio. | 35 km |', '',
    '## Servizi', '',
    '| Nome | Note |', '| -------- | --- |', '| Deposito | Gratis |', '',
  ].join('\n');
  const read = ()=>readFileSync(file,'utf8');
  writeFileSync(file,note);
  await resize(1560);
  await page.locator('.explorer-viewlet').getByText(name,{exact:true}).first().dblclick();
  await page.locator('.tab.active').getByText(name,{exact:true}).first().waitFor();
  let frame = await openFoglio('Catalogo');
  const doc = ()=>frame.locator('.milkdown .ProseMirror[contenteditable=true]').first();
  const toggle = ()=>frame.locator('#foglio-width');
  const table = (i=0)=>doc().locator('table.children').nth(i);
  const handle = ()=>doc().locator('.markcanvas-table-width-handle').nth(1);
  const widths = (i=0)=>table(i).evaluate(t=>Array.from(t.rows[0].cells, c=>c.getBoundingClientRect().width));
  const size = async()=> (await doc().locator('h1').boundingBox()).width;
  async function checkHandle() {
    await until(async()=>{
      const grip = await handle().boundingBox();
      const cell = await table().locator('th').nth(1).boundingBox();
      return Math.abs(grip.x+grip.width/2-cell.x-cell.width)<2;
    },'handle over real boundary',3000);
  }
  async function reopen() {
    const active = page.locator('.tab.active').filter({hasText:name}).first();
    await active.click({button:'middle'});
    await until(()=>frame.isDetached(),'close pane');
    await page.locator('.tab').filter({hasText:name}).first().click();
    frame = await openFoglio('Catalogo');
    await toggle().waitFor();
    await table().locator('th').first().waitFor();
  }
  await toggle().waitFor();
  const normal = await size();
  assert.equal(normal,900);
  const first = await widths();
  assert(first[2] > first[0]*2 && first[2]>first[1]);
  await checkHandle();
  await page.mouse.move(110,500);
  await shot('page-standard');
  await toggle().click();
  await until(async()=>await size()>normal+180,'wide page',3500);
  await checkHandle();
  const wide = await widths();
  assert(wide[2]>first[2]+50);
  await page.mouse.move(110,500);
  await shot('page-wide');
  await resize(800);
  for (const control of [toggle(),frame.locator('#foglio-theme')]) {
    assert(await control.evaluate(el=>el.getBoundingClientRect().right<=innerWidth && el.getBoundingClientRect().left>=0));
  }
  assert(await table().evaluate(t=>t.getBoundingClientRect().right<=innerWidth));
  await checkHandle();
  assert(await table().evaluate(t=>[t.rows[0].cells[3],t.rows[1].cells[0]].every(c=>{
    const range=document.createRange();
    range.selectNodeContents(c.firstElementChild);
    return range.getClientRects().length===1;
  })), 'short labels split across lines');
  await shot('page-small');
  await resize(1560);
  assert.equal(read(),note);
  assert.equal(await page.locator('.tab.active.dirty').count(),0);
  await reopen();
  await until(async()=>await size()>normal+180,'remembered page',4000);
  await toggle().click();
  await until(async()=>Math.abs(await size()-normal)<2,'standard again');
  assert.equal(read(),note);
  console.log('W2 OK', normal, 'standard columns',first,'wide columns',wide);
  const before = await widths(1);
  await table(1).getByText('Deposito',{exact:true}).click();
  await until(()=>table(1).locator('td .ProseMirror-selectednode').count(),'select name',3000);
  await page.keyboard.press('Tab');
  await until(()=>doc().evaluate(()=>window.getSelection().toString()==='Gratis'),'next cell',2500);
  await page.keyboard.type('Gratuito per i ciclisti con un biglietto ferroviario valido');
  await until(async()=> (await widths(1))[1]>before[1]+70,'live fit',4000);
  await page.keyboard.press('Meta+s');
  await until(()=>read().includes('ferroviario valido'),'save cell');
  assert(read().includes('| --- | --- | --- | ---: |'));
  console.log('W1 OK',before,await widths(1));
  await checkHandle();
  const grip=await handle().boundingBox();
  const x=grip.x+grip.width/2, y=grip.y+grip.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+95,y,{steps:10});
  await page.mouse.up();
  await until(async()=>(await widths())[1]>first[1]+50,'manual sizing',4000);
  await page.keyboard.press('Meta+s');
  await until(()=>!read().includes('| --- | --- | --- | ---: |'),'manual saved',4000);
  const manual = await widths();
  await reopen();
  await until(async()=>Math.abs((await widths())[1]-manual[1])<3,'manual remembered',3500);
  await checkHandle();
  const outer=doc().getByRole('slider',{name:'Table width'}).first();
  for(let n=0;n<5;n++) await outer.press('ArrowLeft');
  await checkHandle();
  const reduced=await widths();
  for (const [i,value] of reduced.entries()) assert(Math.abs(value-manual[i]*.75)<2);
  await outer.press('Enter');
  await checkHandle();
  const saved = read();
  await handle().dblclick();
  await until(async()=>Math.abs((await widths())[1]-first[1])<3,'restore auto',4000);
  await checkHandle();
  await reopen();
  assert(Math.abs((await widths())[1]-first[1])<3);
  assert.equal(read(),saved);
  console.log('W3 OK manual',manual,'auto',await widths());
}
