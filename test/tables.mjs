import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

export async function checkTables({folder, page, openFoglio, until, shot, resize}) {
  const name = 'Piano.md';
  const file = join(folder, name);
  const note = [
    '# Piano editoriale', '',
    'Le uscite di ottobre, in ordine di pubblicazione.', '',
    '| Pubblicazione | Formato | Data | Pagine |',
    '| :----------------- | :------------- | :-------: | -------: |',
    '| **Atlante dei sentieri** | Guida illustrata | 3 ott | 128 |',
    '| [Punti di vista](./foto.md) | Fotografia | 8 ott | 96 |',
    '| **Storie dal porto** | Raccolta di racconti | 12 ott | 216 |',
    '| **Carta e inchiostro** | Saggio | 18 ott | 184 |',
    '| **La città di vetro** | Romanzo | 25 ott | 352 |',
    '', '## Materiali di stampa', '',
    '| Materiale | Indicazioni |',
    '| :------- | :------------------- |',
    '| Copertina | Carta opaca da 300 g, con alette e titolo in rilievo. |',
    '| Interno | Carta avorio da 90 g. |', '',
    '<table><tr><th>Tipo</th><th align="right">Tiratura</th></tr><tr><td>Romanzo</td><td align="right">650</td></tr></table>', '',
  ].join('\n');
  writeFileSync(file, note);
  await resize(1330);
  await page.locator('.explorer-viewlet').getByText(name, {exact:true}).first().dblclick();
  await page.locator('.tab.active').getByText(name, {exact:true}).first().waitFor();
  const frame = await openFoglio('Piano editoriale');
  const doc = frame.locator('.milkdown .ProseMirror[contenteditable=true]').first();
  const table = doc.locator('table.children').first();
  const toggle = frame.locator('#foglio-theme');
  await table.locator('td').nth(19).waitFor();
  await page.mouse.move(115, 580);
  async function checkSizes(size) {
    const fonts = await doc.evaluate(root=>{
      const px=el=>parseFloat(getComputedStyle(el).fontSize);
      const paragraph=px(root.querySelector(':scope > p'));
      const cells=[...root.querySelectorAll('table :is(th,td)')].map(cell=>px(cell.querySelector('p') || cell));
      return {paragraph,cells:[...new Set(cells)]};
    });
    console.log('Reading and table sizes',fonts);
    assert.equal(fonts.paragraph,size);
    assert.equal(fonts.cells.length,1);
    assert(Math.abs(fonts.cells[0]-Math.max(12,size*.9))<.01);
  }
  await checkSizes(16);
  await frame.locator('#foglio-font').click();
  await frame.locator('#foglio-increase').click();
  await checkSizes(17);
  await frame.locator('#foglio-reset').click();
  await page.keyboard.press('Escape');
  for (const [mode, width] of [['light',1330],['dark',1330],['narrow',800]]) {
    if (mode === 'dark') await toggle.click();
    await until(async()=>await frame.locator('body').getAttribute('data-preview-theme')===(mode==='light'?'light':'dark'), mode);
    await resize(width, 1120);
    await page.mouse.move(115, 580);
    await checkSizes(16);
    const metrics = await table.evaluate(t=>({
      widths:Array.from(t.rows[0].cells, c=>c.offsetWidth),
      heights:Array.from(t.rows,r=>r.offsetHeight),
      align:Array.from(t.rows[1].cells, c=>getComputedStyle(c).textAlign),
      overflow:Array.from(t.querySelectorAll('td,th')).some(c=>c.scrollWidth>c.clientWidth+1),
      headerAlign:Array.from(t.rows[0].cells, c=>getComputedStyle(c).textAlign)
    }));
    console.log(mode, metrics);
    const bounds = await doc.boundingBox();
    const end = await doc.locator('.markcanvas-html-preview table').first().boundingBox();
    await shot('tables-'+mode, {
      x:bounds.x, y:bounds.y, width:bounds.width, height:end.y+end.height-bounds.y+45
    });
    assert.deepEqual(metrics.align,['left','left','center','right']);
    assert(!metrics.overflow);
    assert.deepEqual(metrics.headerAlign, metrics.align);
    assert(metrics.heights[0] < 50 && metrics.heights[1] < 50);
    const html = doc.locator('.markcanvas-html-preview table').first();
    assert.match(await html.locator('th').last().evaluate(c=>getComputedStyle(c).textAlign),/right/);
  }
  assert.equal(readFileSync(file,'utf8'),note);
  await resize(1330);
  await toggle.click();
  // Click the cell beyond the bold label, which opens the inline Markdown editor.
  const firstCell=table.locator('td p').first();
  const bounds=await firstCell.boundingBox();
  await firstCell.click({position:{x:bounds.width-6,y:bounds.height/2}});
  await until(()=>table.locator('td .ProseMirror-selectednode').count(),'first cell selected',2500);
  await page.keyboard.press('Tab');
  await until(()=>doc.evaluate(()=>window.getSelection().toString()==='Guida illustrata'),'selected cell',2500);
  await page.keyboard.type('Nuova Guida illustrata');
  await page.keyboard.press('Meta+s');
  const saved = ()=>readFileSync(file,'utf8');
  await until(()=>saved().includes('Nuova Guida illustrata'),'edited cell on disk',5000);
  assert(saved().includes('[Punti di vista](./foto.md)'));
  const delimiter = saved().split('\n')[5];
  const grip = doc.locator('.markcanvas-table-width-handle').first();
  const header = table.locator('th').first();
  const before = (await header.boundingBox()).width;
  const {x,y,width,height} = await grip.boundingBox();
  await page.mouse.move(x+width/2,y+height/2);
  await page.mouse.down();
  await page.mouse.move(x+width/2-42, y+height/2, {steps:8});
  await page.mouse.up();
  await until(async()=>(await header.boundingBox()).width<before-20,'resized column',4000);
  await page.keyboard.press('Meta+s');
  await until(()=>saved().includes('Nuova Guida illustrata') && saved().split('\n')[5]!==delimiter,'saved widths',4000);
  console.log('Table editing and resizing OK');
  // Force a document change in the frame between Milkdown's mouse event
  // and its deferred selection. Only the obsolete selection may be discarded.
  await doc.getByText('Le uscite di ottobre, in ordine di pubblicazione.').click();
  await page.keyboard.press('Meta+ArrowRight');
  const edited = await table.locator('td p').first().evaluate(async cell => {
    const r = cell.getBoundingClientRect();
    cell.dispatchEvent(new MouseEvent('mousedown', {
      bubbles:true, cancelable:true, clientX:r.x+8, clientY:r.y+10
    }));
    const ok = document.execCommand('insertText', false, ' Verificato.');
    await new Promise(resolve => requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    return ok && cell.isConnected;
  });
  assert(edited, 'editor should stay open across delayed cell selection');
  assert.match(await doc.innerText(), /pubblicazione\. Verificato\./);
  console.log('Rapid edit during cell selection OK');
}
