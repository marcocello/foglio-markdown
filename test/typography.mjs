import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

export async function checkTypography({folder, page, openFoglio, until, shot, resize}) {
  const name = 'Tipografia.md';
  const file = join(folder, name);
  const note = [
    '# Tipografia', '## Sezione', '### Sottosezione', '#### Argomento', '##### Dettagli', '###### Nota',
    '- Prima voce\n- Una voce su più righe per verificare che il punto rimanga accanto alla prima riga del testo anche quando la finestra si restringe.\n  - **Voce annidata**',
    '1. Primo passo\n2. Secondo passo', 'Numerazione', '9. Nono passo\n10. Decimo passo', '- [ ] Da verificare\n- [x] Completato',
  ].join('\n\n')+'\n';
  writeFileSync(file, note);
  await resize(1330);
  await page.locator('.explorer-viewlet').getByText(name, {exact:true}).first().dblclick();
  await page.locator('.tab.active').getByText(name, {exact:true}).first().waitFor();
  const frame = await openFoglio('Tipografia');
  const doc = frame.locator('.milkdown .ProseMirror[contenteditable=true]').first();
  await doc.locator('li.list-item .label').nth(8).waitFor();
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') {
      await frame.locator('#foglio-theme').click();
      await resize(800);
    }
    await until(async()=>await frame.locator('body').getAttribute('data-preview-theme')===theme, theme);
    await shot('typography-'+theme);
    const top=await doc.locator('li.list-item').first().boundingBox();
    const last=await doc.getByText('Decimo passo',{exact:true}).boundingBox();
    await shot('lists-'+theme,{x:top.x-8,y:top.y-3,width:top.width+16,height:last.y+last.height-top.y+6});
    const {sizes, offsets, lines, gaps, numbers} = await doc.evaluate(async root => {
      await document.fonts.ready;
      const sizes = Array.from(root.querySelectorAll('h1,h2,h3,h4,h5,h6'), h=>parseFloat(getComputedStyle(h).fontSize));
      const lines = [], gaps = [], numbers = [];
      const offsets = Array.from(root.querySelectorAll('li.list-item'), item => {
        const label = item.querySelector('.label svg, .label:not(:has(svg))');
        const p = item.querySelector('p');
        const range = document.createRange();
        range.selectNodeContents(p);
        const first = range.getClientRects()[0];
        lines.push(range.getClientRects().length);
        const marker = label.getBoundingClientRect();
        const point = label.querySelector('circle');
        if (point) gaps.push(first.left-point.getBoundingClientRect().right);
        if (label.classList.contains('ordered')) {
          const number = document.createRange();
          number.selectNodeContents(label);
          gaps.push(first.left-number.getBoundingClientRect().right);
          numbers.push([label.textContent,first.left]);
        }
        if ([...range.getClientRects()].some(r=>r.top>first.bottom && Math.abs(r.left-first.left)>1))
          throw Error('Wrapped text should line up with the first line');
        return marker.y + marker.height/2 - (first.y + first.height/2);
      });
      return {sizes, offsets, lines, gaps, numbers};
    });
    console.log(theme, 'heading sizes', sizes, 'marker offsets (px)', offsets, 'line counts', lines);
    assert.equal(sizes.length, 6);
    console.log('Marker gaps',gaps,'Numbers',numbers);
    assert.equal(offsets.length, 9);
    assert.equal(gaps.length,7);
    assert(gaps.every(px=>px>=4 && px<=9),'compact marker spacing');
    assert(numbers.some(([label])=>label.includes('10')));
    assert.equal(numbers[2][1],numbers[3][1]);
    assert(lines[1] > 1, 'wrapped item missing');
    assert(sizes.every((n,i)=>!i || sizes[i-1]>n), 'headings should decrease in size');
    assert(offsets.every(n=>Math.abs(n)<=2), 'markers should align with first line');
  }
  assert.equal(readFileSync(file,'utf8'),note);
}
