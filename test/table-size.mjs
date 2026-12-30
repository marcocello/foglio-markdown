import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';

export async function checkTableSize({folder,page,openFoglio,until,shot,resize}) {
  const name='Report.md',file=join(folder,name);
  const note=['# Release plan','Upcoming milestones for the next release.',
    '| Milestone | Owner | Status |\n| --- | --- | ---: |\n| Documentation | Elena | Ready |\n| Final review | Paul | In progress |\n| Launch | Mira | Planned |',
    '<table><tr><th>Deliverable</th><th>Format</th></tr><tr><td>Report</td><td>PDF</td></tr></table>'].join('\n\n')+'\n';
  writeFileSync(file,note);
  await resize(1360,960);
  await page.locator('.explorer-viewlet').getByText(name,{exact:true}).first().dblclick();
  await page.locator('.tab.active').getByText(name,{exact:true}).first().waitFor();
  let frame=await openFoglio('Release plan');
  const doc=()=>frame.locator('.milkdown .ProseMirror[contenteditable=true]').first();
  const grip=i=>doc().getByRole('slider',{name:'Table width'}).nth(i);
  const table=i=>doc().locator('table.children, .markcanvas-html-preview table').nth(i);
  async function measure(i,percent) {
    const m=await table(i).evaluate(t=>{
      const text=t.closest('.ProseMirror').querySelector(':scope > p').getBoundingClientRect();
      const rect=t.getBoundingClientRect();
      return {width:100*rect.width/text.width,offset:(rect.left+rect.right-text.left-text.right)/2,
        tint:getComputedStyle(t.querySelector('th')).backgroundColor,
        body:getComputedStyle(t.querySelector('td')).backgroundColor};
    });
    assert(Math.abs(m.width-percent)<.6 && Math.abs(m.offset)<1.5,JSON.stringify(m));
    assert.equal(await grip(i).getAttribute('aria-valuenow'),String(percent));
    assert.notEqual(m.tint,m.body);
    return m.tint;
  }
  async function checkFeedback(i,visible) {
    const feedback=await grip(i).evaluate(control=>({
      edges:[...control.children].map(edge=>getComputedStyle(edge,'::before').opacity),
      percentage:getComputedStyle(control,'::after').content!=='none',
      tooltip:control.title,
    }));
    assert.deepEqual(feedback,{edges:Array(6).fill(visible?'1':'0'),percentage:visible,tooltip:''});
  }
  async function snapshot(label) {
    const b=await doc().boundingBox();
    const last=await table(1).boundingBox();
    await shot('sizing-'+label,{...b,height:last.y+last.height-b.y+24});
  }
  // Use the rendered table as the hit target reference, independent of the grip DOM.
  async function edge(i,side,at) {
    const b=await table(i).boundingBox();
    const x=side==='left'?b.x+1:b.x+b.width-1;
    const y=b.y+1+at*(b.height-2);
    await page.mouse.move(x,y);
    return {x,y};
  }
  async function drag(i,dx,cancel=false,side='right',at=.5) {
    const {x,y}=await edge(i,side,at);
    await page.mouse.down();
    const dy=at===0?-10:at===1?10:0;
    await page.mouse.move(x+dx,y+dy,{steps:5});
    if(cancel) {
      await checkFeedback(i,true);
      await page.keyboard.press('Escape');
      await checkFeedback(i,false);
    }
    await page.mouse.up();
  }
  async function reset(i,side,at) {
    const {x,y}=await edge(i,side,at);
    await page.mouse.dblclick(x,y);
  }
  async function reopen() {
    assert.equal(await page.locator('.tab.active.dirty').count(),0);
    await page.locator('.tab.active').filter({hasText:name}).first().click({button:'middle'});
    await until(()=>frame.isDetached(),'close pane');
    await page.locator('.tab').filter({hasText:name}).first().click();
    frame=await openFoglio('Release plan');
    await grip(1).waitFor();
    assert.equal(readFileSync(file,'utf8'),note);
  }
  async function checkEdges(i) {
    const misses=await table(i).evaluate(t=>{
      const r=t.getBoundingClientRect(), misses=[];
      for (const x of [r.left+1,r.right-1]) {
        for (let y=r.top+1;y<r.bottom;y++) {
          const hit=document.elementFromPoint(x,y);
          if (!hit?.closest('.foglio-table-grip')) misses.push([x,y,hit?.className]);
        }
      }
      return misses;
    });
    assert.deepEqual(misses,[],'Unreachable table edge: '+JSON.stringify(misses.slice(0,3)));
  }
  const tint=await measure(0,100);
  await measure(1,100);
  await table(0).locator('td').first().hover();
  await checkFeedback(0,false);
  await edge(0,'right',.5);
  await checkFeedback(0,false);
  await snapshot('light');
  await checkEdges(0);
  await checkEdges(1);
  await frame.locator('#foglio-width').click();
  await measure(0,100);
  await frame.locator('#foglio-theme').click();
  assert.notEqual(await measure(1,100),tint);
  await frame.locator('#foglio-width').click();
  const width=(await doc().locator(':scope > p').first().boundingBox()).width;
  assert.equal(await doc().getByRole('slider',{name:'Table width'}).count(),2);
  for (const i of [0,1]) {
    for (const side of ['left','right']) {
      const outward=width*.05*(side==='left'?-1:1);
      for (const [at,direction] of [[0,-1],[.18,1],[.82,-1],[1,1]]) {
        console.log('Resize',i,side,at);
        await drag(i,direction*outward,false,side,at);
        await measure(i,direction===1?100:90);
      }
    }
  }
  await drag(0,-width*.05);
  await measure(0,90);
  await measure(1,100);
  await drag(1,-width*.2);
  await measure(1,60);
  await drag(0,-width*.1,true);
  await measure(0,90);
  await edge(1,'right',0);
  await checkFeedback(1,false);
  await edge(0,'left',1);
  await checkFeedback(0,false);
  await snapshot('dark');
  await checkEdges(0);
  await reopen();
  await measure(0,90);
  await measure(1,60);
  await grip(0).press('ArrowLeft');
  await checkFeedback(0,true);
  await measure(0,85);
  await grip(0).press('Home');
  await measure(0,40);
  await grip(0).press('End');
  await measure(0,100);
  await grip(0).press('ArrowLeft');
  await measure(0,95);
  await reset(0,'left',.5);
  await measure(0,100);
  await reset(1,'right',0);
  await reopen();
  await measure(0,100);
  await measure(1,100);
  await resize(820,975);
  await measure(0,100);
  await measure(1,100);
  const narrowWidth=(await table(0).boundingBox()).width;
  await drag(0,narrowWidth*.1,false,'left',.5);
  await measure(0,80);
  await reset(0,'left',1);
  await measure(0,100);
  assert.equal(readFileSync(file,'utf8'),note);
  console.log('Centered tables, theme tint, independent widths, drag, cancel, keyboard, reset, reopen and clean file OK');
}
