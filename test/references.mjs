import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

export async function checkReferences({ folder, page, openFoglio, until, shot }) {
  const name = 'Immagini.md';
  const file = join(folder, name);
  const large = '<svg xmlns="http://www.w3.org/2000/svg" width="270" height="2220"><rect width="100%" height="100%" fill="#ddeafa"/></svg>';
  writeFileSync(join(folder,'mappa locale.svg'), large);
  writeFileSync(join(folder,'foto.png'), readFileSync('images/foglio.png'));
  writeFileSync(join(folder,'icona.svg'), large.replace('2220','100'));
  const note = [
    '# Immagini',
    '![Mappa](<mappa locale.svg>)',
    '![Foto](foto.png)',
    '<img src="icona.svg" alt="Icona">',
    '![Assente](manca.png)',
    '![Pixel](data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==)',
  ].join('\n\n')+'\n';
  writeFileSync(file,note);
  await page.locator('.explorer-viewlet').getByText(name,{exact:true}).first().dblclick();
  await page.locator('.tab.active').getByText(name,{exact:true}).first().waitFor();
  const frame = await openFoglio('Immagini');
  const doc = frame.locator('.milkdown .ProseMirror[contenteditable=true]').first();
  await until(async()=>await doc.locator('img[alt="Mappa"]').evaluate(el=>el.naturalHeight===2220),'tall SVG');
  for (const [alt, filename] of [['Mappa','mappa locale.svg'], ['Foto','foto.png'], ['Icona','icona.svg']]) {
    const image=doc.locator('img[alt="'+alt+'"]').first();
    await image.evaluate(el=>el.scrollIntoView({ block: 'center' }));
    if(alt==='Mappa') {
      await image.hover();
      const original=(await image.boundingBox()).y;
      await page.mouse.wheel(0,430);
      await until(async()=>(await image.boundingBox()).y < original-100,'scroll SVG');
    }
    const arrow=frame.getByRole('button',{name:'Open '+filename,exact:true});
    await arrow.waitFor({state:'visible'});
    assert(await image.evaluate(el=>el.complete && el.naturalWidth>0));
    await until(async()=>{
      const box=await image.boundingBox();
      const button=await arrow.boundingBox();
      if (alt!=='Icona') return box && button && button.y+button.height<=box.y &&
        await arrow.evaluate(el=>!!el.closest('.foglio-preview-header'));
      return box && button && button.x>=box.x && button.x<box.x+box.width && button.y>=box.y && button.y<box.y+box.height;
    },'arrow for '+filename,3000);
    if(alt==='Mappa') await shot('svg-arrow');
    await arrow.click();
    await page.locator('.tab.active').getByText(filename,{exact:true}).first().waitFor();
    console.log('Opened',filename);
    await page.locator('.tab').filter({hasText:name}).last().click();
    await frame.locator('#foglio-theme').waitFor();
  }
  assert.equal(await frame.locator('.markcanvas-drawio-overlay-button').count(),3);
  assert.equal(readFileSync(file,'utf8'),note);
  console.log('R1 R2 R3 OK');
}
