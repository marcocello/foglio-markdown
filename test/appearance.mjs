import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';

export async function checkAppearance({folder,page,openFoglio,until,shot,resize}) {
  const name = 'Reading.md';
  const file = join(folder,name);
  const original = [
    '# Reading', 'Notes for the project review. Read the [guide](https://example.org/guide) before you start.',
    '## Measurement process', 'Keep the overview here and move the technical details to the appendix.',
    '- Setup and dashboard\n- System architecture\n- Neural networks',
    '## Next steps', 'Compare the versions and check the results.'
  ].join('\n\n')+'\n';
  writeFileSync(file,original);
  await resize(1560,980);
  await page.locator('.explorer-viewlet').getByText(name,{exact:true}).first().dblclick();
  await page.locator('.tab.active').getByText(name,{exact:true}).first().waitFor();
  let frame=await openFoglio('Reading');
  const doc=()=>frame.locator('.milkdown .ProseMirror[contenteditable=true]').first();
  const control=id=>frame.locator('#foglio-'+id);
  const measure=()=>doc().evaluate(el=>{
    const css=getComputedStyle(el), text=getComputedStyle(el.querySelector('p'));
    assertSurface();
    function assertSurface(){
      if (css.boxShadow!=='none' || css.borderTopWidth!=='0px' ||
        css.backgroundColor!==getComputedStyle(document.body).backgroundColor) throw Error('Disconnected page');
    }
    return {width:el.querySelector('p').clientWidth, bg:css.backgroundColor, color:text.color,
      link:getComputedStyle(el.querySelector('a')).color, font:text.fontFamily, size:text.fontSize};
  });
  async function checkFace(family) {
    const {font}=await measure();
    assert(font.startsWith(family),font);
    assert(!/Source Sans 3|Source Serif 4|JetBrains Mono/.test(font));
    assert.deepEqual(await doc().evaluate(()=>performance.getEntriesByType('resource')
      .map(e=>e.name).filter(url=>/\/(?:pdf(?:\.worker)?|mermaid|renderer)\.js(?:[?#]|$)/.test(url))),[]);
    console.log('System family',font);
  }
  await checkFace('system-ui');
  const start=await measure();
  assert.equal(start.bg,'rgb(255, 255, 255)');
  assert.equal(start.size,'16px');
  assert.equal(await frame.locator('.milkdown-top-bar,.milkdown-toolbar:visible').count(),0);
  assert.deepEqual(await control('controls').locator('button').evaluateAll(nodes=>nodes.map(b=>b.id)),
    ['foglio-find','foglio-font','foglio-width','foglio-theme','foglio-export']);
  assert.equal(await control('insert-menu').count(),0);
  const openMargin=async line=>{
    await line.hover();
    await control('block-add').click();
    await control('block-menu').waitFor();
  };
  assert.deepEqual(await control('controls').locator('button').evaluateAll(nodes=>nodes.map(b=>b.title)),
    ['Find and replace','Font and size','Use full width','Switch to dark theme','Export']);
  await shot('view-light');
  await control('width').click();
  assert.equal(start.width,900);
  assert((await measure()).width>start.width+100);
  await control('width').click();
  await openMargin(doc().locator('h1'));
  await frame.getByRole('button',{name:'Table',exact:true}).waitFor();
  await frame.locator('#foglio-block-menu').getByRole('button',{name:'Link',exact:true}).waitFor();
  for (const name of ['Paragraph','Heading 1','Heading 6','Bulleted list','Numbered list','Task list',
    'Block quote','Image or attachment','Link','Table','Code block','Math block','Divider']) {
    assert(await control('block-menu').getByRole('button',{name,exact:true}).isVisible(),name);
  }
  await shot('view-insert');
  await page.keyboard.press('Escape');
  await control('font').click();
  assert.deepEqual(await control('family').locator('option').allTextContents(),['System','Serif','Monospace']);
  await control('family').selectOption('serif');
  await checkFace('ui-serif');
  await control('increase').click();
  await control('increase').click();
  await shot('view-font');
  await control('theme').click();
  const dark=await measure();
  assert.equal(dark.bg,'rgb(24, 33, 44)');
  assert.equal(dark.color,'rgb(219, 227, 235)');
  assert.equal(dark.link,'rgb(117, 194, 255)');
  assert.match(dark.font,/ui-serif/);
  assert.equal(dark.size,'18px');
  await shot('view-dark');
  await page.locator('.tab.active').filter({hasText:name}).first().click({button:'middle'});
  await until(()=>frame.isDetached(),'close');
  await page.locator('.tab').filter({hasText:name}).first().click();
  frame=await openFoglio('Reading');
  assert.deepEqual(await measure(),dark);
  await resize(800);
  await control('font').click();
  await control('family').selectOption('mono');
  await checkFace('ui-monospace');
  await shot('view-mono');
  assert.notEqual((await measure()).font,dark.font);
  await control('decrease').click();
  assert.equal((await measure()).size,'17px');
  await control('reset').click();
  assert.equal((await measure()).font,start.font);
  assert.equal((await measure()).size,start.size);
  await control('theme').click();
  assert.equal(readFileSync(file,'utf8'),original);
  console.log('V2 V3 OK. Font, size, persistence, reset and editor colors.');
  const first=doc().locator('p').first();
  await first.dblclick({position:{x:12,y:10}});
  const bold=frame.locator('.milkdown-toolbar:visible').getByRole('button',{name:'Bold'});
  await bold.waitFor();
  for (const name of ['Bold','Italic','Strikethrough','Inline code','Inline math','Link']) {
    assert(await frame.locator('.milkdown-toolbar:visible').getByRole('button',{name,exact:true}).isVisible(),name);
  }
  await shot('view-format');
  await bold.click();
  await first.locator('strong').waitFor();
  await page.keyboard.press('ArrowRight');
  await bold.waitFor({state:'hidden'});
  await page.keyboard.press('ControlOrMeta+s');
  await until(()=>readFileSync(file,'utf8').includes('**Notes** for the project review'),'save bold');
  await doc().getByText('Compare the versions and check the results.').click();
  await openMargin(doc().getByText('Compare the versions and check the results.'));
  await control('block-menu').getByRole('button',{name:'Heading 3'}).click();
  assert(await control('block-menu').isVisible());
  await doc().locator('h3').waitFor();
  await page.keyboard.press('ControlOrMeta+s');
  await until(()=>readFileSync(file,'utf8').includes('### Compare the versions'),'change block');
  await control('block-menu').getByRole('button',{name:'Link',exact:true}).click();
  const field=control('block-menu').getByRole('textbox',{name:'New Markdown link'});
  await field.fill('[Guide](javascript:invalid)');
  await field.press('Enter');
  assert.equal(await field.getAttribute('aria-invalid'),'true');
  await field.fill('[Guide](guide.md)');
  await field.press('Enter');
  assert(await control('block-menu').isVisible());
  await doc().locator('a[href="guide.md"]').waitFor();
  await page.keyboard.press('ControlOrMeta+s');
  await until(()=>readFileSync(file,'utf8').endsWith('results.\n\n[Guide](guide.md)\n'),'save link');
  console.log('V1 OK. Continuous layout, insert controls, contextual formatting and save.');
}
