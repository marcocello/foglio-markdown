import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

// Two real PDF pages with distinct colors and aspect ratios.
export function makePdf() {
  const page = (width,height,ref)=>'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+width+' '+height+'] /Resources << >> /Contents '+ref+' 0 R >>';
  const stream = text=>'<< /Length '+text.length+' >>\nstream\n'+text+'\nendstream';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 2 /Kids [3 0 R 5 0 R] >>',
    page(400,200,4),stream('0.08 0.3 0.56 rg 0 0 400 200 re f 1 1 1 rg 20 130 160 18 re f 20 90 340 9 re f 20 64 270 9 re f'),
    page(200,400,6),stream('0.1 0.5 0.35 rg 0 0 200 400 re f'),
  ];
  let pdf='%PDF-1.4\n';
  const offsets = [];
  for (const [i,obj] of objects.entries()) {
    offsets.push(String(pdf.length).padStart(10,'0')+' 00000 n \n');
    pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';
  }
  return pdf+'xref\n0 7\n0000000000 65535 f \n'+offsets.join('')+
    'trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n'+pdf.length+'\n%%EOF\n';
}

export async function checkMedia({folder,page,openFoglio,until,shot,resize}) {
  const name='Allegati.md';
  const file=join(folder,name);
  const read=()=>readFileSync(file,'utf8');
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="370" height="110"><rect width="370" height="110" rx="8" fill="#e1edfc"/><text x="20" y="62" font-family="Helvetica" font-size="21" fill="#113468">Ingresso</text><path d="M142 54H219m-9 -9 9 9 -9 9" fill="none" stroke="#2864ab" stroke-width="2"/><text x="255" y="62" font-family="Helvetica" font-size="21" fill="#113468">Uscita</text></svg>';
  writeFileSync(join(folder,'mappa rete.svg'),svg);
  writeFileSync(join(folder,'foto.png'),readFileSync('images/foglio.png'));
  writeFileSync(join(folder,'piano.pdf'),makePdf());
  writeFileSync(join(folder,'rotto.pdf'),'incomplete');
  const note=['# Allegati','![Schema](<mappa rete.svg> "Titolo originale")',
    '[Piano](piano.pdf)','[Flusso](<stato lavoro.drawio>)',
    '![Foto](foto.png)','![Seconda](<mappa rete.svg>)','![PDF](piano.pdf)',
    '[Errore](rotto.pdf)','Testo da conservare.'].join('\n\n')+'\n';
  writeFileSync(file,note);
  await resize(1340,1040);
  await page.locator('.explorer-viewlet').getByText(name,{exact:true}).first().dblclick();
  await page.locator('.tab.active').getByText(name,{exact:true}).first().waitFor();
  let frame=await openFoglio('Allegati');
  const doc=()=>frame.locator('.milkdown .ProseMirror[contenteditable=true]').first();
  const img=alt=>doc().locator('img[alt="'+alt+'"]').first();
  const ready=async alt=>until(()=>img(alt).evaluate(el=>el.complete && el.naturalWidth>0),alt+' decoded',12000);
  for (const alt of ['Schema','Foto','Flusso','Piano','PDF','Seconda']) await ready(alt);
  assert(await img('Piano').evaluate(el=>Math.abs(el.naturalWidth/el.naturalHeight-2)<0.02));
  assert.equal(read(),note);
  const panel=()=>frame.getByRole('dialog',{name:'Attachment details'});
  const caption=()=>panel().getByLabel('Caption');
  const range=()=>panel().getByRole('slider');
  async function edit(alt,source) {
    await img(alt).evaluate(el=>el.scrollIntoView({block:'center'}));
    const filename=source.split('/').pop();
    const settings=frame.getByRole('button',{name:'Details for '+filename,exact:true});
    const box=await img(alt).boundingBox();
    const button=await until(async()=>{
      for (const candidate of await settings.all()) {
        const b=await candidate.boundingBox();
        if (!b) continue;
        const owner=await candidate.evaluate(el=>el.closest('.foglio-preview-block')?.querySelector('img')?.alt);
        if (owner ? owner===alt && b.y+b.height<=box.y : b.y>=box.y-1 && b.y<box.y+box.height) return candidate;
      }
    },'details '+alt,4500);
    await img(alt).hover();
    await button.click();
    assert.equal(await panel().getByLabel('Source',{exact:true}).inputValue(),source);
    assert(await panel().getByRole('button',{name:'Copy source'}).isVisible());
  }
  async function save(alt,text) {
    await panel().getByText('Apply',{exact:true}).click();
    await panel().waitFor({state:'hidden'});
    await page.keyboard.press('Meta+s');
    await until(()=>read().includes(text),'saved '+alt,5000);
    await ready(alt);
  }
  async function change(alt,source,text) {
    await edit(alt,source);
    await caption().fill(text);
    await range().press('Home');
    await range().press('ArrowRight');
    const small=await img(alt).boundingBox();
    await range().press('End');
    const large=await img(alt).boundingBox();
    assert(large.width>small.width*2 && Math.abs(large.height/large.width-small.height/small.width)<0.02);
    await range().press('ArrowLeft');
    if(alt==='Schema') await shot('media-panel');
    await save(alt,text);
  }
  const original=await img('Schema').boundingBox();
  await edit('Schema','mappa rete.svg');
  // Intercept the clipboard boundary to leave the user's clipboard intact.
  await panel().evaluate(el => {
    const doc = el.ownerDocument;
    const original = doc.execCommand;
    doc.execCommand = command => {
      doc.execCommand = original;
      const field = el.querySelector('#media-src');
      el.dataset.copied = command + ' ' + field.value.slice(field.selectionStart, field.selectionEnd);
      return true;
    };
  });
  await panel().getByRole('button',{name:'Copy source'}).click();
  assert.equal(await panel().getAttribute('data-copied'),'copy mappa rete.svg');
  await caption().fill('Scarta');
  await range().press('Home');
  await page.keyboard.press('Escape');
  await panel().waitFor({state:'hidden'});
  assert(Math.abs((await img('Schema').boundingBox()).width-original.width)<2);
  assert.equal(read(),note);
  await change('Schema','mappa rete.svg','Rete principale');
  const width=(await img('Schema').boundingBox()).width;
  assert(width>original.width+50);
  await change('Flusso','stato lavoro.drawio','Fase di revisione');
  await change('Foto','foto.png','Foto di esempio');
  await change('Piano','piano.pdf','Piano di lavoro');
  assert.match(read(),/Titolo originale/);
  assert.match(read(),/!\[Seconda\]\(<mappa rete.svg>\)/);
  assert.match(read(),/\[Piano\]\(piano.pdf\)/);
  assert.equal(read().split('Rete principale').length,2);
  assert(read().includes('Testo da conservare.') && !read().includes('blob:'));
  assert.equal(readFileSync(join(folder,'mappa rete.svg'),'utf8'),svg);
  assert.equal(readFileSync(join(folder,'piano.pdf'),'utf8'),makePdf());
  await page.locator('.tab.active').filter({hasText:name}).first().click({button:'middle'});
  await until(()=>frame.isDetached(),'close');
  await page.locator('.tab').filter({hasText:name}).first().click();
  frame=await openFoglio('Allegati');
  await ready('Schema');
  await ready('Piano');
  await ready('Flusso');
  await ready('Foto');
  await ready('Seconda');
  assert(Math.abs((await img('Schema').boundingBox()).width-width)<2);
  assert(Math.abs((await img('Seconda').boundingBox()).width-original.width)<2);
  for (const text of ['Rete principale','Fase di revisione','Foto di esempio','Piano di lavoro']) {
    await doc().getByText(text,{exact:true}).first().waitFor();
  }
  await doc().locator('h1').evaluate(el=>el.scrollIntoView({block:'center'}));
  await page.mouse.move(110,500);
  await shot('media-light');
  await frame.locator('#foglio-theme').click();
  await resize(840,1020);
  await shot('media-narrow');
  await edit('Schema','mappa rete.svg');
  assert.equal(await caption().inputValue(),'Rete principale');
  await caption().fill('Nuova didascalia');
  await save('Schema','Nuova didascalia');
  assert(!read().includes('Rete principale'));
  await edit('Schema','mappa rete.svg');
  await caption().fill('');
  await panel().getByRole('button',{name:'Auto',exact:true}).click();
  await panel().getByText('Apply',{exact:true}).click();
  await page.keyboard.press('Meta+s');
  await until(()=>!read().includes('Nuova didascalia'),'delete caption',4000);
  await resize(1340,1040);
  assert(Math.abs((await img('Schema').boundingBox()).width-original.width)<2);
  assert(read().includes('Titolo originale'));
  await img('Piano').evaluate(el=>el.scrollIntoView({block:'center'}));
  assert(await frame.getByRole('button',{name:'Open piano.pdf',exact:true}).first().isVisible());
  await doc().getByText('PDF preview unavailable',{exact:true}).first().waitFor();
  assert(read().includes('rotto.pdf'));
  await edit('Seconda','mappa rete.svg');
  await caption().fill('Solo didascalia');
  await page.keyboard.press('Meta+s');
  await until(()=>read().includes('Solo didascalia'),'direct save');
  assert(read().includes('<!--foglio width=auto caption-->'));
  await edit('Seconda','mappa rete.svg');
  await caption().fill('');
  await range().press('Home');
  await save('Seconda','<!--foglio width=10-->');
  assert(!read().includes('Solo didascalia'));
  console.log('M1-M4 OK original, resized, restored',original.width,width,(await img('Schema').boundingBox()).width);
}
