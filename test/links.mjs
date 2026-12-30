import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { makePdf } from './media.mjs';

export async function checkLinks({folder,page,openFoglio,until,shot,resize}) {
  const name = 'Collegamenti.md';
  const file = join(folder,name);
  const read = () => readFileSync(file,'utf8');
  const first = '[Guida](https://example.org/inizio?lang=it#pagina "Introduzione")';
  const second = '[Guida](<note di progetto.md>)';
  const diagram = '[Processo](<stato lavoro.drawio>)';
  const pdf = '[Piano](piano.pdf)';
  const original = [
    '# Collegamenti', 'Apri la '+first+' per iniziare.',
    'Consulta anche la '+second+'.', 'Leggi [il **capitolo**](#dettagli).',
    diagram, pdf, 'Read [the plan](piano.pdf) today.',
    '[Review **diagram**](<stato lavoro.drawio>)<!--foglio width=45 caption-->\\\n*Review caption*',
    '## Dettagli', 'Testo da conservare.',
  ].join('\n\n')+'\n';
  writeFileSync(join(folder,'piano.pdf'),makePdf());
  writeFileSync(file,original);
  await resize(1330,980);
  await page.locator('.explorer-viewlet').getByText(name,{exact:true}).first().dblclick();
  await page.locator('.tab.active').getByText(name,{exact:true}).first().waitFor();
  let frame=await openFoglio('Collegamenti');
  const doc=()=>frame.locator('.milkdown .ProseMirror[contenteditable=true]').first();
  const link=(text,n=0)=>doc().getByRole('link',{name:text,exact:true}).nth(n);
  const decoded=async alt=>until(()=>doc().locator('img[alt="'+alt+'"]').first().evaluate(el=>el.complete && el.naturalWidth>0),alt,10000);
  await decoded('Processo');
  await decoded('Piano');
  const header=kind=>doc().locator('.foglio-preview-block[data-kind='+kind+']').first().locator('.foglio-preview-name');
  for(const kind of ['drawio','pdf']) {
    const paragraph=header(kind).locator('xpath=ancestor::p[1]');
    assert.equal(await paragraph.locator('a:visible').count(),0,kind+' duplicate link');
    assert(await header(kind).isVisible());
    const gap=await paragraph.evaluate(p=>p.querySelector('.foglio-preview-block').getBoundingClientRect().top
      - p.getBoundingClientRect().top - parseFloat(getComputedStyle(p).paddingTop));
    assert(Math.abs(gap)<2,kind+' empty space above header '+gap);
  }
  assert(await link('the plan').isVisible());
  assert(await doc().getByText('Review caption',{exact:true}).isVisible());
  assert.equal(await doc().locator('a:visible').filter({hasText:'Review diagram'}).count(),0);
  const library=await doc().boundingBox();
  await shot('preview-links',{...library,height:Math.min(700,library.height)});
  const field=()=>frame.getByRole('textbox',{name:'Markdown link',exact:true});
  async function show(target, value) {
    await target.click();
    await field().waitFor({timeout:4000});
    assert.equal(await field().textContent(),value);
    assert(await field().evaluate(el=>{
      const bounds=el.closest('.ProseMirror').getBoundingClientRect();
      return el.getBoundingClientRect().width>0 && Array.from(el.getClientRects()).every(r=>r.left>=bounds.left-1 && r.right<=bounds.right+1);
    }));
  }
  async function escape() {
    await field().press('Escape');
    await field().waitFor({state:'hidden'});
  }
  await show(link('Guida'),first);
  await shot('link-markdown');
  await show(doc().locator('a[href="note di progetto.md"]'),second);
  await doc().getByRole('heading',{name:'Collegamenti'}).click();
  await field().waitFor({state:'hidden'});
  await show(header('drawio'),diagram);
  await decoded('Processo');
  await escape();
  await show(header('pdf'),pdf);
  await decoded('Piano');
  await escape();
  await show(doc().locator('.foglio-preview-block[data-kind=drawio] button.foglio-preview-name').last(),
    '[Review **diagram**](<stato lavoro.drawio>)');
  await escape();
  await show(doc().locator('a').filter({hasText:'capitolo'}).first(),'[il **capitolo**](#dettagli)');
  await escape();
  assert.equal(read(),original);
  console.log('L1 L2 OK. Title, duplicate labels, formatted text, Draw.io, PDF and unchanged source.');
  await resize(790,945);
  await frame.locator('#foglio-theme').click();
  await show(link('Guida'),first);
  await shot('link-narrow');
  await field().fill('[Da scartare](prova.md)');
  await escape();
  await show(link('Guida'),first);
  await field().fill('[Errore](');
  assert.equal(await field().textContent(),'[Errore](');
  await escape();
  assert.equal(read(),original);
  await page.keyboard.press('Meta+s');
  const updated='[Manuale](<guida nuova.md> "Versione 2")';
  await show(link('Guida',1),second);
  await field().fill(updated);
  await field().press('Enter');
  await link('Manuale').waitFor();
  await page.keyboard.press('Meta+s');
  await until(()=>read().includes(updated),'saved link');
  assert.equal(read(),original.replace(second,updated));
  await show(link('Manuale'),updated);
  await field().fill('[Documenti](docs.md)');
  await page.keyboard.press('Meta+s');
  await until(()=>read().includes('[Documenti](docs.md)'),'save from field',5000);
  await page.locator('.tab.active').filter({hasText:name}).first().click({button:'middle'});
  await until(()=>frame.isDetached(),'close');
  await page.locator('.tab').filter({hasText:name}).first().click();
  frame=await openFoglio('Collegamenti');
  await show(link('Documenti'),'[Documenti](docs.md)');
  await escape();
  assert.equal(read(),original.replace(second,'[Documenti](docs.md)'));
  const replacement='[Updated plan](piano.pdf "Release")';
  await header('pdf').press('Enter');
  await field().waitFor({timeout:3000});
  assert.equal(await field().textContent(),pdf);
  await field().fill(replacement);
  await field().press('Enter');
  await page.keyboard.press('Meta+s');
  await until(()=>read().includes(replacement),'saved PDF reference');
  assert.equal(read(),original.replace(second,'[Documenti](docs.md)').replace(pdf,replacement));
  assert(await link('the plan').isVisible());
  assert.equal(await link('Updated plan').count(),0);
  console.log('L3 OK. Incomplete input, Escape, Enter, direct save and reopen.');
}
