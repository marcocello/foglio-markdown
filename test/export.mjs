import { chromium } from 'playwright-core';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { makePdf } from './media.mjs';

const targets=['plan','notes','appendix','attività-1'];

async function checkPdfLinks(pdf,direct=false) {
  const found=new Set();
  for(let n=1;n<=pdf.numPages;n++){
    const sheet=await pdf.getPage(n);
    for (const link of await sheet.getAnnotations()) {
      if (link.subtype!=='Link') continue;
      if (link.dest) {
        const name=decodeURIComponent(link.dest);
        const dest=await pdf.getDestination(link.dest);
        assert(dest,'missing destination '+name);
        const page=await pdf.getPageIndex(dest[0])+1;
        const text=(await (await pdf.getPage(page)).getTextContent()).items.map(item=>item.str).join(' ');
        assert(n<page && text.includes('Final section'),name+' must jump to the final section');
        found.add(name);
      } else {
        const url=link.unsafeUrl ?? link.url;
        if (!direct && url?.startsWith('file:')) continue;
        assert(!/file:|foglio-print-|javascript:|command:|\.invalid/i.test(url),url);
        if(direct && url==='../other%20notes.md#plan') assert.equal(link.url,'https://docs.example.org/other%20notes.md#plan');
        found.add(url);
      }
    }
  }
  for(const name of [...targets,'https://example.org/','mailto:team@example.org']) assert(found.has(name),'PDF link '+name);
  if(direct) for(const name of ['piano.pdf','stato%20lavoro.drawio','../other%20notes.md#plan']) assert(found.has(name),'relative link '+name);
}

function checkPrintSizes(items,px,format,width=.85) {
  // PDF text heights are in points. CSS defines 96 pixels per 72 points.
  const height=word=>items.find(item=>item.str.includes(word)).height;
  const paragraph=height('Versione'), cell=height('Approvato');
  const left=items.find(item=>item.str==='Fase').transform[4];
  const textStart=items.find(item=>item.str.includes('Versione')).transform[4];
  const expectedInset=(595-2*textStart)*(1-width)/2;
  assert(Math.abs(left-textStart-expectedInset-6)<2,format+' table inset '+(left-textStart));
  console.log(format,px+'px', {paragraph,cell});
  assert(Math.abs(paragraph-px*.75)<.1,format+' paragraph size');
  assert(Math.abs(cell-Math.max(12,px*.9)*.75)<.1,format+' table size');
}

export async function checkExport({base,folder,page,openFoglio,until,shot,resize,reopened}) {
  await resize(1360,1080);
  const title='Stato progetto';
  const file=join(folder,title+'.md');
  const source=['# '+title,'Versione di lavoro', '## Consegne',
    '| Fase | Responsabile | Stato |\n| --- | --- | ---: |\n| Progetto | [Plan](#plan) and [Notes](#notes) | Approvato |\n| Collaudo | Marco | In corso |',
    '## Attività!', '[Heading](#attivit%C3%A0-1) and <a href="#appendix">Appendix</a>. [Mail](mailto:team@example.org)',
    '[Missing](#absent) and [Blocked](command:blocked). [Other](<../other notes.md#plan>)',
    '- Verifica materiali\n- Revisione finale',
    '[Flusso](<stato lavoro.drawio>)<!--foglio width=45 caption-->\\\n*Passaggio di fase*',
    '![Stato](badge.drawio.svg)', '<!--foglio width=88-->', '~~~mermaid\nflowchart LR\n A[Bozza] --> B[Invio]\n~~~',
    '[Piano](piano.pdf)<!--foglio width=40 caption-->\\\n*Piano allegato*',
    '~~~js\nconst a = 1 < 3;\n~~~','[Riferimento](https://example.org/)',
    ...Array.from({length:20},(_,i)=>'Nota '+(i+1)+' per il collaudo del progetto.'),
    '<script>alert(1)</script>', '<a id="plan"></a>', '## Attività!',
    '<a name="notes"></a><span id="appendix"></span> Final section', 'Fine documento'].join('\n\n')+'\n';
  writeFileSync(join(folder,'piano.pdf'),makePdf());
  writeFileSync(file,source);
  const choose=async(frame,format)=>{
    const item=frame.getByRole('menuitem',{name:format,exact:true});
    if (!await item.isVisible()) await frame.getByRole('button',{name:'Export',exact:true}).click();
    await item.waitFor();
    if(frame!==reopened && format==='HTML') await shot('export-menu');
    await item.click();
    assert(await item.isVisible());
  };
  await choose(reopened,'HTML');
  const warning=page.getByText(/Some previews are unavailable/i).first();
  await warning.waitFor({timeout:11000});
  await page.keyboard.press('Escape');
  await warning.waitFor({state:'hidden'});
  assert(!existsSync(join(folder,'Consegna.html')));
  console.log('E4 missing preview warning and cancellation OK');
  await page.locator('.explorer-viewlet').getByText(title+'.md',{exact:true}).first().dblclick();
  await page.locator('.tab.active').getByText(title+'.md',{exact:true}).first().waitFor();
  const frame=await openFoglio(title);
  const doc=frame.locator('.milkdown .ProseMirror[contenteditable=true]').first();
  await doc.locator('.mermaid-preview svg').first().waitFor();
  for (const alt of ['Flusso','Stato','Piano']) {
    await until(()=>doc.locator('img[alt="'+alt+'"]').evaluate(el=>el.complete && el.naturalWidth>0),'preview '+alt,8000);
  }
  await doc.getByText('Versione di lavoro',{exact:true}).click();
  await page.keyboard.press('Meta+ArrowRight');
  await page.keyboard.type(' aggiornata');
  const input=page.locator('.quick-input-widget input:visible').first();
  const save=async(format,path)=>{
    await choose(frame,format);
    await input.waitFor({timeout:11000});
    assert((await input.inputValue()).endsWith(title+'.'+format.toLowerCase()));
    if(!path) {
      await page.keyboard.press('Escape');
      await input.waitFor({state:'hidden'});
      assert(!existsSync(join(folder,title+'.html')));
      return;
    }
    await input.fill(path);
    await input.press('Enter');
    await until(()=>existsSync(path) && readFileSync(path).length>128,'output '+format,25000);
    console.log(format,path,readFileSync(path).length);
  };
  await save('HTML');
  const light=join(folder,'chiaro.html'),dark=join(folder,'scuro.html'),pdf=join(folder,'esempio.pdf');
  const palette = async () => frame.locator('body').evaluate(el=>getComputedStyle(el).backgroundColor);
  const lightBg = await palette();
  const tableWidth=doc.getByRole('slider',{name:'Table width'});
  await save('HTML',light);
  for(let n=0;n<3;n++) await tableWidth.press('ArrowLeft');
  await frame.locator('#foglio-theme').click();
  await until(async()=>await frame.locator('body').getAttribute('data-preview-theme')==='dark','dark');
  await frame.locator('#foglio-font').click();
  await frame.locator('#foglio-family').selectOption('serif');
  const selectedSize=18;
  for(let size=16;size<selectedSize;size++) await frame.locator('#foglio-increase').click();
  assert.equal(await doc.evaluate(el=>getComputedStyle(el).fontSize),selectedSize+'px');
  await page.keyboard.press('Escape');
  const darkBg = await palette();
  await save('HTML',dark);
  await save('PDF',pdf);
  assert.equal(readFileSync(file,'utf8'),source);
  assert.equal(await frame.locator('body').getAttribute('data-preview-theme'),'dark');
  const browser=await chromium.launch({executablePath:'/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',headless:true});
  try {
    for(const [path,mode] of [[light,'light'],[dark,'dark']]) {
      const raw=readFileSync(path,'utf8');
      assert(!/blob:|vscode-resource|vscode-webview|foglio-preview-|foglio-viewer|<button|<script\b|contenteditable|<!--foglio|\/Users\//i.test(raw));
      const tab=await browser.newPage({viewport:{width:980,height:1200},offline:true});
      await tab.goto(pathToFileURL(path).href);
      assert.equal(await tab.locator('html').getAttribute('lang'),'en');
      assert.equal(await tab.locator('html').getAttribute('data-theme'),mode);
      assert(!raw.includes('data:font/woff2;base64,'));
      const font=await tab.locator('body').evaluate(body=>getComputedStyle(body).fontFamily);
      assert(font.startsWith(mode==='light'?'system-ui':'ui-serif'),font);
      const bg=await tab.locator('body').evaluate(el=>getComputedStyle(el).backgroundColor);
      assert.equal(bg,mode==='light'?lightBg:darkBg);
      assert.equal(+bg.match(/\d+/)[0]>160,mode==='light');
      const body=await tab.locator('body').innerText();
      for(const text of ['lavoro aggiornata','Passaggio di fase','Piano allegato','const a = 1 < 3;','Fine documento']) assert(body.includes(text),text);
      assert.equal(await tab.locator('li').count(),2);
      assert.equal(await tab.locator('thead th').count(),3);
      const expectedWidth=mode==='light'?1:.85;
      assert(await tab.evaluate(width=>{
        const t=document.querySelector('table');
        const ratio=t.offsetWidth/document.querySelector('main > p').offsetWidth;
        if(Math.abs(ratio-width)>.005 || getComputedStyle(t.querySelector('th')).backgroundColor===getComputedStyle(t.querySelector('td')).backgroundColor) return false;
        const size=el=>parseFloat(getComputedStyle(el).fontSize);
        const paragraph=size(document.querySelector('main > p'));
        return [...document.querySelectorAll('th,td')].every(cell=>Math.abs(size(cell)-paragraph*.9)<.01);
      },expectedWidth));
      assert.equal(await tab.locator('td').last().evaluate(el=>getComputedStyle(el).textAlign),'right');
      assert.equal(await tab.locator('a[href="https://example.org/"]').count(),1);
      assert.equal(await tab.locator('a[href="mailto:team@example.org"]').count(),1);
      assert.equal(await tab.locator('a[href="piano.pdf"]').count(),1);
      assert.equal(await tab.getByRole('link',{name:'Other'}).evaluate(el=>el.href),new URL('../other%20notes.md#plan',tab.url()).href);
      assert.equal(await tab.locator('a[href="#absent"],a[href^="command:"]').count(),0);
      for (const [i,label] of ['Plan','Notes','Appendix','Heading'].entries()) {
        await tab.getByRole('link',{name:label,exact:true}).click({timeout:3000});
        assert.equal(await tab.locator(':target').getAttribute('id'),targets[i]);
        assert(await tab.locator(':target').evaluate(el=>el.getBoundingClientRect().top<innerHeight && scrollY>0));
      }
      await tab.evaluate(()=>scrollTo(0,0));
      const images=await tab.locator('img').evaluateAll(imgs=>imgs.map(img=>[img.src.startsWith('data:image/'),img.naturalWidth,img.style.width]));
      assert.equal(images.length,4);
      const mermaid = await tab.locator('img.mermaid').boundingBox();
      assert(mermaid.width>100 && mermaid.width<400);
      assert(images.every(([embedded,width])=>embedded && width>0));
      assert(images.some(img=>img[2]==='45%'));
      assert.equal(await tab.locator('img[alt=Stato]').evaluate(img=>img.style.width),'88%');
      await tab.screenshot({path:join(base,'export-'+mode+'.png')});
      const px=mode==='light'?16:selectedSize;
      assert.equal(await tab.locator('main > p').first().evaluate(el=>getComputedStyle(el).fontSize),px+'px');
      const printed=getDocument({data:new Uint8Array(await tab.pdf({preferCSSPageSize:true})),useSystemFonts:true});
      try {
        const first=await (await printed.promise).getPage(1);
        await checkPdfLinks(await printed.promise);
        checkPrintSizes((await first.getTextContent()).items,px,'HTML '+mode,expectedWidth);
      } finally { await printed.destroy(); }
      await tab.close();
    }
  } finally { await browser.close(); }
  const bytes = readFileSync(pdf);
  assert(!bytes.includes('foglio-print-'));
  assert(bytes.includes('https://example.org/'));
  assert(!bytes.includes('SourceSerif4'));
  const task=getDocument({data:new Uint8Array(bytes),useSystemFonts:true,docBaseUrl:'https://docs.example.org/notes/example.pdf'});
  const result=await task.promise;
  await checkPdfLinks(result,true);
  assert(result.numPages>=2);
  let text='';
  for(let i=1;i<=result.numPages;i++){
    const sheet=await result.getPage(i);
    const annotations = await sheet.getAnnotations();
    assert(!annotations.some(a=>String(a.unsafeUrl ?? a.url).includes('foglio-print-')));
    const viewport=sheet.getViewport({scale:1});
    assert(Math.abs(viewport.width-595)<3 && Math.abs(viewport.height-842)<3);
    const {items}=await sheet.getTextContent();
    text+=items.map(item=>item.str).join(' ');
    if(i===1){
      checkPrintSizes(items,selectedSize,'PDF');
      const ctx=result.canvasFactory.create(Math.ceil(viewport.width),Math.ceil(viewport.height));
      await sheet.render({canvas:ctx.canvas,viewport}).promise;
      writeFileSync(join(base,'export-pdf.png'),ctx.canvas.toBuffer('image/png'));
      assert(ctx.context.getImageData(3,3,1,1).data[0]>240);
    }
  }
  for(const s of ['lavoro aggiornata','Approvato','Verifica materiali','Passaggio di fase','Piano allegato','Fine documento']) assert(text.replace(/\s+/g,' ').includes(s),s);
  assert(!text.includes('file:///'));
  console.log('E1-E3 OK, PDF pages',result.numPages);
  await task.destroy();
}
