import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { makePdf } from './media.mjs';

export async function checkResize({folder, page, openFoglio, until, shot, resize}) {
  const name = 'Anteprime.md';
  const file = join(folder, name);
  const read = () => readFileSync(file, 'utf8');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="140"><rect width="360" height="140" rx="8" fill="#e1edfc"/><text x="66" y="77" font-family="Helvetica" font-size="21" fill="#113468">Ingresso → Uscita</text></svg>';
  writeFileSync(join(folder,'schema.svg'),svg);
  writeFileSync(join(folder,'nuova foto.png'),readFileSync('images/foglio.png'));
  writeFileSync(join(folder,'piano.pdf'),makePdf());
  const original = ['# Anteprime','![Schema](schema.svg "Titolo")','[Flusso](<stato lavoro.drawio> "Diagramma")',
    '[Piano](piano.pdf)','![Seconda](schema.svg)','Testo da conservare.'].join('\n\n')+'\n';
  writeFileSync(file,original);
  await resize(1320,1000);
  await page.locator('.explorer-viewlet').getByText(name,{exact:true}).first().dblclick();
  await page.locator('.tab.active').getByText(name,{exact:true}).first().waitFor();
  let frame = await openFoglio('Anteprime');
  const img = alt => frame.locator('.ProseMirror img[alt="'+alt+'"]').first();
  const panel = () => frame.getByRole('dialog',{name:'Attachment details'});
  const src = () => panel().getByLabel('Source',{exact:true});
  async function box(alt) {
    await until(()=>img(alt).evaluate(el=>el.complete && el.naturalWidth>0),alt,8000);
    await img(alt).evaluate(el=>el.scrollIntoView({block:'center'}));
    await img(alt).hover();
    return img(alt).boundingBox();
  }
  async function drag(alt,edge,dx,dy,cancel=false) {
    const start=await box(alt);
    const x=start.x+start.width*(edge.includes('e')?1:edge.includes('w')?0:0.5);
    const y=start.y+start.height*(edge.includes('s')?1:edge.includes('n')?0:0.5);
    await page.mouse.move(x,y,{steps:5});
    await page.mouse.down();
    await page.mouse.move(x+dx,y+dy,{steps:8});
    const live=await img(alt).boundingBox();
    assert(Math.abs(live.width-start.width)>18,alt+' '+edge+' should resize while dragging');
    assert(Math.abs(live.width/live.height-start.width/start.height)<0.04);
    await frame.locator('.foglio-resize-label:visible').waitFor();
    if (alt==='Schema' && !cancel) await shot('resize-live');
    if(cancel) await page.keyboard.press('Escape');
    await page.mouse.up();
    await until(async()=>Math.abs((await img(alt).boundingBox()).width-(cancel?start:live).width)<2,'drag result');
    return live.width;
  }
  async function save(expected) {
    await page.keyboard.press('Meta+s');
    await until(()=>expected(read()),'saved Markdown',6000);
  }
  async function details(alt) {
    await box(alt);
    await img(alt).dblclick();
    await panel().waitFor();
  }
  const natural=(await box('Schema')).width;
  await drag('Schema','e',-80,0,true);
  await save(text=>text===original);
  const wide=await drag('Schema','se',85,36);
  assert(wide>natural);
  await save(text=>text.includes('<!--foglio width='));
  await drag('Flusso','w',65,0);
  await save(text=>text.split('<!--foglio').length===3);
  await drag('Piano','s',0,-55);
  await save(text=>text.split('<!--foglio').length===4);
  console.log('R1 OK. Corner, left and bottom edges, aspect ratio, Escape and save.');
  const old=read();
  await details('Schema');
  await src().fill('nuova foto.png');
  await panel().getByText('Cancel',{exact:true}).click();
  await save(text=>text===old);
  await details('Schema');
  await src().fill('');
  await panel().getByText('Apply',{exact:true}).click();
  await panel().getByText('Choose an image, a diagram or a PDF.').waitFor();
  await src().fill('non-esiste.svg');
  await panel().getByText('Apply',{exact:true}).click();
  await panel().getByText(/File not found/).waitFor();
  assert.equal(read(),old);
  await src().fill('nuova foto.png');
  await panel().getByLabel('Caption').fill('Revisione');
  await shot('resize-details');
  await panel().getByText('Apply',{exact:true}).click();
  await save(text=>text.includes('nuova foto.png') && text.includes('Revisione'));
  await until(()=>img('Schema').evaluate(el=>el.naturalWidth===512),'replacement image');
  const beforeDrag = read();
  await drag('Schema','e',-100,0);
  await save(text=>text.includes('Revisione') && text!==beforeDrag);
  await details('Flusso');
  await panel().getByRole('button',{name:'Choose file'}).click();
  const picker=page.locator('.quick-input-widget input:visible').first();
  await picker.waitFor();
  await picker.fill(join(folder,'piano.pdf'));
  await picker.press('Enter');
  await until(async()=>await src().inputValue()==='piano.pdf','picker');
  await panel().getByText('Apply',{exact:true}).click();
  await save(text=>text.includes('[Flusso](piano.pdf "Diagramma")'));
  await until(()=>img('Flusso').evaluate(el=>el.naturalWidth===1800),'PDF replacement');
  assert(read().includes('![Seconda](schema.svg)') && read().includes('Titolo') && read().includes('Testo da conservare.'));
  assert.equal(readFileSync(join(folder,'schema.svg'),'utf8'),svg);
  const final=(await box('Schema')).width;
  assert(final<wide-30);
  await page.locator('.tab.active').filter({hasText:name}).first().click({button:'middle'});
  await until(()=>frame.isDetached(),'close');
  await page.locator('.tab').filter({hasText:name}).first().click();
  frame=await openFoglio('Anteprime');
  assert(Math.abs((await box('Schema')).width-final)<2);
  assert(Math.abs((await box('Seconda')).width-natural)<2);
  await details('Schema');
  assert.equal(await panel().getByLabel('Caption').inputValue(),'Revisione');
  await panel().getByText('Auto',{exact:true}).click();
  await panel().getByText('Apply',{exact:true}).click();
  await save(text=>text.includes('<!--foglio width=auto caption-->'));
  assert(Math.abs((await box('Schema')).width-512)<2);
  const pdfBox=await box('Piano');
  await page.mouse.dblclick(pdfBox.x+pdfBox.width,pdfBox.y+pdfBox.height/2);
  await save(text=>text.includes('[Piano](piano.pdf)\n'));
  await details('Piano');
  await src().fill('schema.svg');
  await page.keyboard.press('Meta+s');
  await until(()=>read().includes('![Piano](schema.svg)'), 'save changed source from dialog');
  await until(()=>img('Piano').evaluate(el=>el.naturalWidth===360),'SVG replacement');
  assert(read().includes('[Flusso](piano.pdf "Diagramma")'));
  console.log('Border reset, missing file rejection and link to image conversion OK.');
  console.log('R2 R3 OK. Details, cancel, caption, typing, file picker, label, title, independent occurrences, reopen and Auto.');
}
