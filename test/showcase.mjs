import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const title = 'Release checklist';
const notes = [
  '# ' + title,
  'Ship the **new search bar** to the beta group on Friday.',
  '## Rollout plan',
  'Start with the design team and collect feedback before the next release.',
  '| Step | Owner | Status |\n| --- | --- | --- |\n| Keyboard shortcuts | Design | Approved |\n| Search suggestions | Engineering | In review |\n| Release notes | Docs | Ready |',
  '## Approval workflow',
  '[Approval workflow](review.drawio)',
  'The release goes live when the reviewer marks it **Approved**.',
].join('\n\n')+'\n';

export function prepareShowcase(folder,file) {
  writeFileSync(file,notes);
  const steps = ['Draft', 'Review', 'Pending', 'Publish'];
  const colors = [['ede9fe','8b5cf6'],['dbeafe','3b82f6'],['ccfbf1','0d9488'],['fef3c7','d97706']];
  const boxes = steps.map((text,i) => `<mxCell id="${i+2}" value="${text}" vertex="1" parent="1"
    style="rounded=1;arcSize=25;whiteSpace=wrap;html=1;fillColor=#${colors[i][0]};strokeColor=#${colors[i][1]};strokeWidth=2;fontSize=18;fontStyle=1;fontColor=#1e293b;">
    <mxGeometry x="${200*i}" y="0" width="146" height="70" as="geometry"/></mxCell>`);
  const arrows = steps.slice(1).map((_,i) => `<mxCell id="${6+i}" edge="1" parent="1" source="${2+i}" target="${3+i}"
    style="endArrow=block;strokeColor=#64748b;strokeWidth=2;"><mxGeometry relative="1" as="geometry"/></mxCell>`);
  writeFileSync(join(folder,'review.drawio'),`<mxfile><diagram name="Approval"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${boxes.join('')}${arrows.join('')}</root></mxGraphModel></diagram></mxfile>`);
  writeFileSync(join(folder,'release.ts'),`type Status = 'Pending' | 'Approved';

interface Release {
  name: string;
  status: Status;
  audience: string[];
}

const search: Release = {
  name: 'Search bar',
  status: 'Approved',
  audience: ['design', 'beta'],
};

export function canPublish(
  release: Release,
  group: string,
): boolean {
  return (
    release.status === 'Approved' &&
    release.audience.includes(group)
  );
}

if (canPublish(search, 'beta')) {
  console.log('Ready for beta');
}
`);
}

// Run with node test/foglio.mjs --showcase on macOS. Review the PNGs in
// the temporary profile directory before copying them into the source tree.
export async function captureShowcase({page,openFoglio,until,resize,folder,file,base}) {
  await resize(1330,890);
  const frame = await openFoglio(title);
  const doc = frame.locator('.milkdown .ProseMirror[contenteditable=true]').first();
  const image = doc.locator('img.foglio-diagram').first();
  const preview = label => image.evaluate(async (el,text) =>
    el.complete && el.naturalWidth > 700 && el.src.startsWith('blob:') &&
    (await (await fetch(el.src)).text()).includes(text),label).catch(()=>false);
  await until(()=>preview('Pending'),'initial diagram');
  const capture = async (name,clip) => {
    await wait(450);
    await page.screenshot({path:join(base,name+'.png'),clip,scale:'css'});
    console.log('Captured', name);
  };
  const editorBox = () => frame.locator('body').boundingBox();
  const line = doc.getByText('Start with the design team',{exact:false}).first();
  await line.click();
  await page.keyboard.press('Meta+ArrowLeft');
  const offset = (await line.innerText()).indexOf('collect feedback');
  for(let i=0;i<offset;i++) await page.keyboard.press('ArrowRight');
  for(let i=0;i<'collect feedback'.length;i++) await page.keyboard.press('Shift+ArrowRight');
  await until(()=>frame.evaluate(()=>getSelection().toString()==='collect feedback'),'full text selection',3000);
  await frame.locator('.milkdown-toolbar:visible').first().waitFor();
  await page.mouse.move(5,5);
  const box=await editorBox();
  await capture('visual-editing',{...box,height:Math.min(box.height,740)});
  await line.click();
  await image.hover();
  await frame.locator('.markcanvas-drawio-overlay-button:visible').first().click();
  const target=await until(async()=>{
    for (const f of page.frames()) {
      const label=f.locator('.geDiagramContainer').getByText('Pending',{exact:true}).first();
      if (await label.isVisible().catch(()=>false)) return label;
    }
  },'draw.io editor');
  await target.dblclick();
  await page.keyboard.press('Meta+a');
  await page.keyboard.type('Approved');
  await page.keyboard.press('Escape');
  await wait(350);
  await page.keyboard.press('Meta+s');
  const read = path=>readFileSync(path,'utf8');
  await until(()=>read(join(folder,'review.drawio')).includes('Approved'),'diagram saved');
  await page.locator('.tab').filter({hasText:'Release.md'}).last().click();
  await until(()=>preview('Approved'),'updated preview');
  assert.equal(read(file),notes);
  console.log('Draw.io save changed Pending to Approved in Foglio and preserved the Markdown');
  await image.hover();
  const heading = await doc.locator('h2').last().boundingBox();
  await capture('drawio-save',{x:box.x,y:heading.y-38,width:box.width,height:300});
  await page.locator('.tab').filter({hasText:'review.drawio'}).first().click({button:'middle'});
  await page.locator('.tab').filter({hasText:'Release.md'}).first().click({button:'middle'});
  await resize(1540,852);
  const code = page.locator('.explorer-viewlet').getByText('release.ts',{exact:true}).first();
  await code.click({modifiers:['Alt']});
  await page.locator('.monaco-editor .view-lines').getByText('canPublish',{exact:true}).first().waitFor();
  await page.mouse.move(5,5);
  await doc.locator('h1').waitFor();
  const pane = await editorBox();
  const tabs = await page.locator('.tab').filter({hasText:'Release.md'}).last().boundingBox();
  assert.equal(await frame.locator('body').getAttribute('data-preview-theme'),'light');
  assert(await page.locator('.monaco-workbench.vs-dark').count());
  assert.equal(await frame.locator('body').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 255, 255)');
  await capture('light-theme',{x:pane.x,y:tabs.y,width:pane.width*2,height:735});
}
