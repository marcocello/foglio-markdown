import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';

export async function checkDrawioBlock({folder,page,openFoglio,until,shot,resize}) {
  const name = 'Diagrams.md';
  const file = join(folder,name);
  const original = [
    '# Project workflow', '```bash\nnpm run review\n```',
    '[Review process](<stato lavoro.drawio>)',
    '![Flow](second.drawio)', '<!--foglio width=88-->', '![Badge](badge.drawio.svg)', 'Inline ![Plain](plain.svg) text.',
    '| References | Notes |\n| --- | --- |\n| [\\[1\\]](#one) | [[2\\]](#two) |',
  ].join('\n\n')+'\n';
  writeFileSync(file,original);
  await resize(1330,980);
  await page.locator('.explorer-viewlet').getByText(name,{exact:true}).first().dblclick();
  await page.locator('.tab.active').getByText(name,{exact:true}).first().waitFor();
  const frame=await openFoglio('Project workflow');
  const doc=frame.locator('.milkdown .ProseMirror[contenteditable=true]').first();
  const code=doc.locator('.milkdown-code-block').first();
  const blocks=doc.locator('.foglio-preview-block[data-kind=drawio]');
  const image=alt=>doc.locator('img[alt="'+alt+'"]');
  const checkPlainImage=async()=>{
    const arrow=frame.getByRole('button',{name:'Open plain.svg',exact:true});
    await until(async()=>{
      const rect=await image('Plain').boundingBox();
      const button=await arrow.boundingBox();
      return rect && button && button.y>=rect.y-1 && button.y+button.height<=rect.y+rect.height+1;
    },'plain SVG controls follow the expanded source',2500);
  };
  const fixtures=[['Review process','stato lavoro.drawio'],['Flow','second.drawio'],['Badge','badge.drawio.svg']];
  for (const [alt] of [...fixtures,['Plain']]) {
    await until(()=>image(alt).evaluateAll(nodes=>nodes.length===1 && nodes[0].complete && nodes[0].naturalWidth),alt,8500);
  }
  const flow=image('Flow');
  const marker=doc.locator('span[data-value="<!--foglio width=88-->"]');
  assert.equal(await flow.evaluate(i=>i.style.width),'88%');
  assert.equal(await marker.evaluate(m=>m.parentElement.offsetHeight),0,'metadata takes no space');
  assert.equal(await image('Badge').evaluate(i=>i.style.width),'');
  const snapshot=async label=>{
    const box=await doc.boundingBox();
    await shot('drawio-'+label,{...box,height:Math.min(720,box.height)});
  };
  await snapshot('light');
  assert.equal(await blocks.count(),3);
  assert.equal(await blocks.locator('img[alt=Plain]').count(),0);
  const style=el=>{const s=getComputedStyle(el);return [s.backgroundColor,s.borderRadius,s.paddingInlineStart]};
  for (const mode of ['light','dark']) {
    const expected=await code.evaluate(style);
    for(const [alt,filename] of fixtures) {
      const block=blocks.filter({has:frame.locator('img[alt="'+alt+'"]')});
      assert.deepEqual(await block.evaluate(style),expected);
      const label=block.getByText('draw.io',{exact:true});
      assert(await label.isVisible());
      const rect=await block.boundingBox();
      const img=await image(alt).boundingBox();
      assert(Math.abs(rect.x+rect.width/2-img.x-img.width/2)<2);
      const actions=await Promise.all(['Details for ','Open '].map(prefix=>block.getByRole('button',{name:prefix+filename,exact:true}).boundingBox()));
      assert(actions.every(b=>b && b.y>=rect.y && b.y+b.height<=img.y && b.x>=rect.x && b.x+b.width<=rect.x+rect.width+1));
      assert(actions[0].x+actions[0].width<=actions[1].x);
    }
    if(mode==='light') {
      for (const [i,raw] of ['[Review process](<stato lavoro.drawio>)','![Flow](second.drawio)'].entries()) {
        const block=blocks.nth(i);
        await block.hover();
        await block.getByRole('button',{name:'Source',exact:true}).click();
        const reference=block.getByText(raw,{exact:true});
        assert(await reference.isVisible());
        assert(await block.locator('img').isVisible());
        await checkPlainImage();
        if(i===0) await snapshot('source');
        await block.getByRole('button',{name:'Hide source',exact:true}).click();
        assert(!await reference.isVisible());
        await checkPlainImage();
      }
      await blocks.first().hover();
      await blocks.first().getByRole('button',{name:'Details for stato lavoro.drawio'}).click();
      const panel=frame.getByRole('dialog',{name:'Attachment details'});
      assert.equal(await panel.getByLabel('Source',{exact:true}).inputValue(),'stato lavoro.drawio');
      await panel.getByRole('button',{name:'Cancel'}).click();
      await frame.locator('#foglio-theme').click();
      await resize(800,980);
      await until(async()=>await frame.locator('body').getAttribute('data-preview-theme')==='dark','dark');
      await snapshot('dark');
    }
  }
  assert.equal(await page.locator('.tab.dirty').count(),0);
  assert.equal(readFileSync(file,'utf8'),original);
  const panel=frame.getByRole('dialog',{name:'Attachment details'});
  await flow.dblclick();
  assert.equal(await panel.locator('output').innerText(),'88%');
  await panel.getByRole('slider').press('ArrowLeft');
  await panel.getByText('Apply',{exact:true}).click();
  await page.keyboard.press('ControlOrMeta+s');
  await until(()=>readFileSync(file,'utf8').includes('width=87'),'changed detached width');
  assert.equal(readFileSync(file,'utf8'),original.replace('width=88','width=87'));
  await flow.hover();
  const bounds=await flow.boundingBox();
  const x=bounds.x+bounds.width,y=bounds.y+bounds.height/2;
  await page.mouse.move(x,y,{steps:4});
  await page.mouse.down();
  await page.mouse.move(x-24,y,{steps:6});
  await page.mouse.up();
  const resized=await flow.evaluate(i=>parseInt(i.style.width));
  assert(resized<87 && resized>=10);
  await page.keyboard.press('ControlOrMeta+s');
  await until(()=>readFileSync(file,'utf8')===original.replace('width=88','width='+resized),'drag updates the same marker');
  await flow.dblclick();
  await panel.getByRole('button',{name:'Auto',exact:true}).click();
  await panel.getByText('Apply',{exact:true}).click();
  await page.keyboard.press('ControlOrMeta+s');
  await until(()=>!readFileSync(file,'utf8').includes('foglio width'),'reset detached width');
  assert.equal(readFileSync(file,'utf8'),original.replace('<!--foglio width=88-->\n\n',''));
  console.log('D1–D4 OK. Draw.io link, image and SVG, centered previews, header actions, light and narrow dark layouts, original Markdown references.');
}
