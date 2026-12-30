import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

export async function checkCodeTheme({folder,page,openFoglio,until,shot,resize}) {
  const name = 'Code.md';
  const file = join(folder,name);
  const original = [
    '# Code samples', 'Return the first `limit` results from the list.',
    '```typescript', '// Keep the original order', 'function take(items: string[], limit = 3) {',
    '  const label = "Results";', '  return items.slice(0, limit);', '}', '```',
    '', '```', 'Results: one, two, three', '```', '',
    'Energy: $E = mc^2$', ''
  ].join('\n');
  writeFileSync(file,original);
  await resize(1350,880);
  await page.locator('.explorer-viewlet').getByText(name,{exact:true}).first().dblclick();
  await page.locator('.tab.active').getByText(name,{exact:true}).first().waitFor();
  const frame = await openFoglio('Code samples');
  const host = (process.env.FOGLIO_HOST_THEME || 'Dark Modern').startsWith('Light') ? 'light' : 'dark';
  assert.equal(await frame.locator('body').getAttribute('data-theme'),host);
  const initial = process.env.FOGLIO_CODE_THEME || 'light';
  const start = initial==='system' ? host : initial;
  const blocks = frame.locator('.milkdown-code-block .cm-editor');
  await until(async()=>await blocks.first().locator('.cm-line span').count()>5,'TypeScript highlighting');
  await frame.locator('.katex-html').first().waitFor();
  const mathFonts = await frame.evaluate(async()=>{
    await document.fonts.ready;
    return [...document.fonts].filter(font=>font.family.startsWith('KaTeX_') && font.status==='loaded')
      .map(font=>font.family);
  });
  assert(mathFonts.includes('KaTeX_Main') && mathFonts.includes('KaTeX_Math'),mathFonts.join(', '));
  const toggle = frame.locator('#foglio-theme');
  const failures = [];
  const first = blocks.first();
  await first.locator('.cm-line').first().click();
  await page.keyboard.press('Shift+ArrowLeft');
  const selection = first.locator('.cm-selectionBackground').first();
  await selection.waitFor();
  const box = await frame.locator('.ProseMirror').first().boundingBox();
  for (const [step, mode] of [start,start==='light'?'dark':'light',start].entries()) {
    await until(async()=>await toggle.getAttribute('title')==='Switch to '+(mode==='light'?'dark':'light')+' theme',mode);
    await frame.locator('h1').first().hover();
    assert(await selection.isVisible());
    assert(await first.evaluate(el=>el.classList.contains('cm-focused')));
    await shot('code-'+mode,{...box,height:Math.min(box.height,620)});
    const result = await frame.locator('.cm-line, .cm-line span, .cm-lineNumbers .cm-gutterElement, .ProseMirror p code').evaluateAll(nodes=>{
      const rgb = color => color.match(/[\d.]+/g).map(Number);
      function luminance(channels) {
        const [r,g,b] = channels.map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
        return .2126*r + .7152*g + .0722*b;
      }
      function background(el) {
        if (!el) return [255,255,255];
        const [r,g,b,a=1] = rgb(getComputedStyle(el).backgroundColor);
        if (a===1) return [r,g,b];
        const below = background(el.parentElement);
        return [r,g,b].map((v,i)=>v*a + below[i]*(1-a));
      }
      return nodes.filter(el=>el.offsetWidth && el.textContent.trim() && getComputedStyle(el).visibility==='visible').map(el=>{
        const color = getComputedStyle(el).color;
        const bg = background(el);
        const a = luminance(rgb(color)), b = luminance(bg);
        return {text:el.textContent.slice(0,22),color,bg:bg.map(Math.round),ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
      });
    });
    const worst = result.sort((a,b)=>a.ratio-b.ratio)[0];
    console.log(mode, 'minimum contrast', worst);
    assert(result.some(x=>x.text.startsWith('Results:')));
    assert.equal(await frame.locator('.ProseMirror p code').innerText(),'limit');
    assert(result.some(x=>x.text==='1'));
    assert(new Set(result.map(x=>x.color)).size>=5);
    if(worst.ratio<4.5) failures.push(mode+' '+worst.text+' '+worst.ratio);
    if(step<2) await toggle.click();
  }
  assert.deepEqual(failures,[]);
  await page.keyboard.press('ArrowRight');
  await frame.locator('p').first().click();
  await shot('code-rest',{...box,height:Math.min(box.height,440)});
  assert.equal(readFileSync(file,'utf8'),original);
  assert.equal(await page.locator('.tab.dirty').count(),0);
}
