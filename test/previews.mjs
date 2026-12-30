import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {makePdf} from './media.mjs';

export async function checkPreviews({folder,page,openFoglio,until,shot,resize}) {
  const name='Previews.md';
  const file=join(folder,name);
  const png=readFileSync('images/foglio.png');
  writeFileSync(join(folder,'logo.png'),png);
  writeFileSync(join(folder,'guide.pdf'),makePdf());
  writeFileSync(join(folder,'later.png'),'incomplete');
  const original=[
    '# Preview library','[Flow](<stato lavoro.drawio>)',
    '```mermaid\nflowchart LR\n  A[Plan] --> B[Build] --> C[Review]\n```',
    '![Chart](plain.svg)','![Brand](logo.png)','[Guide](guide.pdf)',
    'Inline ![Tiny](plain.svg) text.','![Missing](later.png)',
  ].join('\n\n')+'\n';
  writeFileSync(file,original);
  await resize(1330,980);
  await page.locator('.explorer-viewlet').getByText(name,{exact:true}).first().dblclick();
  await page.locator('.tab.active').getByText(name,{exact:true}).first().waitFor();
  const frame=await openFoglio('Preview library');
  const doc=frame.locator('.milkdown .ProseMirror[contenteditable=true]').first();
  const block=kind=>doc.locator('.foglio-preview-block[data-kind="'+kind+'"]').first();
  const button=(root,name)=>root.getByRole('button',{name,exact:true});
  const ready=root=>until(async()=>await button(root,'Expand').count() && await button(root,'Expand').isEnabled(),'ready preview',10000);
  const snapshot=async label=>{
    await doc.locator('h1').evaluate(el=>el.scrollIntoView({block:'center'}));
    await block('drawio').locator('.foglio-preview-header').hover();
    const box=await doc.boundingBox();
    await shot('previews-'+label,{...box,height:Math.min(690,box.height)});
  };
  await ready(block('mermaid'));
  assert.equal(await doc.locator('img[alt=Tiny]').evaluate(el=>!!el.closest('.foglio-preview-block')),false);
  await snapshot('light');
  await doc.locator('h1').hover();
  for (const [kind,filename] of Object.entries({drawio:'stato lavoro.drawio',mermaid:null,svg:'plain.svg',png:'logo.png',pdf:'guide.pdf'})) {
    const root=block(kind);
    await ready(root);
    const expand=button(root,'Expand');
    if(filename) {
      assert(await root.getByText(filename,{exact:true}).isVisible());
      assert(await button(root,'Open '+filename).evaluate(el=>getComputedStyle(el).opacity==='1'));
      if (kind==='drawio') await until(()=>expand.evaluate(el=>getComputedStyle(el).opacity==='0'),'idle controls',2000);
      assert(await button(root,'Details for '+filename).isVisible());
    } else {
      await root.hover();
      await root.evaluate(el=>{
        Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{el.dataset.copied=text}}});
      });
      await button(root,'Copy').click();
      assert.match(await root.getAttribute('data-copied'),/flowchart LR/);
      await root.evaluate(()=>delete navigator.clipboard);
      await button(root,'Source').click();
      await root.locator('.cm-content[contenteditable=true]').waitFor({state:'visible',timeout:3000});
      await button(root,'Hide source').click();
    }
    await expand.focus();
    await until(()=>expand.evaluate(el=>getComputedStyle(el).opacity==='1'),'keyboard focus');
    await expand.press('Enter');
    const viewer=frame.locator('dialog.foglio-viewer[open]');
    const image=viewer.locator('img');
    // Decoding can finish a frame before the viewer fits the image to the stage.
    await until(()=>image.evaluateAll(([el])=>{
      if (!el?.naturalWidth || !el.hasAttribute('width')) return false;
      const stage=el.parentElement;
      const css=getComputedStyle(stage);
      const width=stage.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight);
      const height=stage.clientHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom);
      return Math.abs(el.width-Math.min(width,height*el.naturalWidth/el.naturalHeight))<2;
    }),'expanded and fitted '+kind,3500);
    const fit=await image.boundingBox();
    if(kind==='mermaid') await shot('previews-expanded',await viewer.boundingBox());
    await button(viewer,'Zoom in').click();
    const zoom=await image.boundingBox();
    assert(zoom.width>fit.width);
    await page.keyboard.press('ArrowLeft');
    assert((await image.boundingBox()).x>zoom.x);
    if(kind==='mermaid') {
      const center=zoom.x+zoom.width/2;
      const top=zoom.y+zoom.height/2;
      await page.mouse.move(center,top);
      await page.mouse.down();
      await page.mouse.move(center-55,top);
      await page.mouse.up();
      assert((await image.boundingBox()).x<zoom.x);
      await page.mouse.wheel(0,-80);
      await until(async()=>(await image.boundingBox()).width>zoom.width,'wheel zoom');
    }
    await button(viewer,'Fit').click();
    assert(Math.abs((await image.boundingBox()).width-fit.width)<1);
    if(kind==='pdf') await button(viewer,'Close').click();
    else await page.keyboard.press('Escape');
    await viewer.waitFor({state:'detached',timeout:3000});
    assert(await expand.evaluate(el=>document.activeElement===el));
    console.log(kind,'OK');
  }
  const broken=doc.locator('.foglio-preview-block').last();
  assert(await button(broken,'Expand').isDisabled());
  assert.match(await broken.innerText(),/unavailable/i);
  writeFileSync(join(folder,'later.png'),png);
  await ready(broken);
  await frame.locator('#foglio-theme').click();
  await resize(800,980);
  await until(async()=>await frame.locator('body').getAttribute('data-preview-theme')==='dark','dark');
  await ready(block('mermaid'));
  await snapshot('dark');
  assert(await doc.locator('.foglio-preview-block').evaluateAll(nodes=>nodes.every(el=>el.scrollWidth<=el.clientWidth+1)));
  assert.equal(await page.locator('.tab.dirty').count(),0);
  assert.equal(readFileSync(file,'utf8'),original);
  const mermaid=block('mermaid');
  await mermaid.hover();
  await button(mermaid,'Source').click();
  const code=mermaid.locator('.cm-content');
  await mermaid.evaluate(root=>{
    const observer=new MutationObserver(()=>{
      if(root.querySelector('.foglio-preview-status')?.textContent==='Updating…' && root.querySelector('.mermaid-preview svg')) {
        root.dataset.retained='true';
        observer.disconnect();
      }
    });
    observer.observe(root,{childList:true,subtree:true});
  });
  await code.click();
  await page.keyboard.press('Meta+End');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('C --> D[Ship]');
  await until(async()=>await mermaid.locator('.mermaid-preview svg').getByText('Ship',{exact:true}).count(),'Mermaid edit',5000);
  assert.equal(await mermaid.getAttribute('data-retained'),'true');
  await page.keyboard.press('Meta+s');
  await until(()=>readFileSync(file,'utf8').includes('D[Ship]'),'Mermaid save',5000);
  assert.equal(readFileSync(file,'utf8').trim(),original.replace('C[Review]', 'C[Review]\n  C --> D[Ship]').trim());
  console.log('P1–P4 OK. Shared controls, keyboard, expansion, recovery and unchanged Markdown.');
}
