import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

export async function checkTableStyle({folder,page,openFoglio,until,shot,resize}) {
  const name = 'Revisione.md';
  const file = join(folder,name);
  const note = [
    '# Revisione', '',
    '| Sezione | Revisione suggerita |',
    '| --- | --- |',
    '| 2.1 Configurazione e dashboard | Ridurre il dettaglio sulle esportazioni e sulle singole voci di menu. Evidenziare maggiormente il lavoro necessario per configurare un impianto. |',
    '| 2.2 Architettura generale | Conservare lo schema e il percorso della misura. Spostare alcuni dettagli implementativi nell’approfondimento già disponibile. |',
    '| 2.3 Reti neurali | Evidenziare quanto del processo sia effettivamente ripetibile dal cliente e quanto richieda ancora l’intervento di Ivory7. |',
    '| 2.4 Assistente e importazione | Eliminare gli hash dei commit dal testo principale. È sufficiente spiegare il disallineamento tra le versioni esaminate. |', '',
    '<table><tr><th>Tipo</th><th>Stato</th></tr><tr><td>Schema</td><td>Approvato</td></tr><tr><td>Allegato</td><td>In revisione</td></tr></table>', '',
  ].join('\n');
  writeFileSync(file,note);
  await resize(1750,1020);
  await page.locator('.explorer-viewlet').getByText(name,{exact:true}).first().dblclick();
  await page.locator('.tab.active').getByText(name,{exact:true}).first().waitFor();
  const frame = await openFoglio('Revisione');
  const doc = frame.locator('.milkdown .ProseMirror[contenteditable=true]').first();
  const table = doc.locator('table.children').first();
  const html = doc.locator('.markcanvas-html-preview table').first();
  const grip = doc.locator('.markcanvas-table-width-handle').first();
  const wide = frame.locator('#foglio-width');
  const theme = frame.locator('#foglio-theme');
  await html.waitFor();
  await wide.click();
  await until(async()=> (await table.boundingBox()).width>890,'wide');
  // Keep the two-line reference at roughly 963px of usable table width.
  // A wider editor now fits the same review text on one line.
  for(const [mode,width,height] of [['wide',1750,1020],['light',1410,1020],['dark',1410,1020],['narrow',820,1400]]) {
    if(mode==='dark') await theme.click();
    if(mode==='narrow') await wide.click();
    await resize(width,height);
    await page.mouse.move(110,500);
    const box = await table.boundingBox();
    await shot('style-'+mode,{x:box.x-14,y:box.y-10,width:box.width+28,height:box.height+20});
    for (const t of [table,html]) {
      const m = await t.evaluate(el=>{
        const cells = [...el.querySelectorAll('td,th')];
        const cs = getComputedStyle;
        const first = el.rows[0].cells[0], body = el.rows[1].cells[0];
        const lines = c=> {
          const range=document.createRange();
          range.selectNodeContents(c.firstElementChild || c);
          return range.getClientRects().length;
        };
        return {
          width:el.offsetWidth, first:first.offsetWidth,
          lines:[...el.rows].slice(1).map(row=>[...row.cells].map(lines)),
          header:cs(first).borderBottomColor,row:cs(body).borderBottomColor,
          headerWeight:cs(first).fontWeight,weight:cs(body).fontWeight,
          styled:cells.every(c=>(cs(c).backgroundColor==='rgba(0, 0, 0, 0)')===(c.tagName==='TD') &&
            cs(c).borderInlineStartWidth==='0px' && cs(c).borderInlineEndWidth==='0px' &&
            cs(c).verticalAlign==='top' && cs(c).fontSize===cs(body).fontSize),
          clipped:el.getBoundingClientRect().right>innerWidth || cells.some(c=>c.scrollWidth>c.clientWidth+1),
          border:cs(el).borderWidth, radius:cs(el).borderRadius,
          rules:[...el.rows].map(r=>cs(r.cells[0]).borderBottomWidth),
        };
      });
      console.log(mode,JSON.stringify(m));
      assert(m.styled && !m.clipped && +m.headerWeight>+m.weight);
      assert.equal(m.border,'0px');
      assert.equal(m.radius,'0px');
      assert.notEqual(m.header,m.row);
      assert.equal(m.rules.pop(),'0px');
      assert(m.rules.every(rule=>rule==='1px'));
      if(t===table && mode==='wide') {
        assert(m.width>1200);
        assert(m.lines.every(([left,right])=>left===1 && right===1));
      } else if(t===table && mode!=='narrow') {
        assert(m.first/m.width>0.27 && m.first/m.width<0.39);
        assert(m.lines.every(([left,right])=>left===1 && right===2));
      }
    }
  }
  await grip.hover();
  assert.notEqual(await grip.evaluate(e=>getComputedStyle(e,'::after').backgroundColor),'rgba(0, 0, 0, 0)');
  assert.equal(readFileSync(file,'utf8'),note);
  await theme.click();
  await until(async()=>await frame.locator('body').getAttribute('data-preview-theme')==='light','restore light');
  console.log('T1 T2 T3 style, wrap, handle and unchanged file OK');
}
