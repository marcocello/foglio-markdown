import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

export async function checkCaret({folder, page, openFoglio, until, shot, resize}) {
  const name = 'Scrittura.md';
  const file = join(folder, name);
  const note = [
    '# Scrittura', 'Prova di modifica', 'Testo **evidenziato** e normale.',
    '- Una voce\n- Seconda voce', '| Nome | Stato |\n| --- | --- |\n| Parco | Aperto |',
    'Ultima riga',
  ].join('\n\n')+'\n';
  writeFileSync(file, note);
  await resize(1330);
  await page.locator('.explorer-viewlet').getByText(name, {exact:true}).first().dblclick();
  await page.locator('.tab.active').getByText(name, {exact:true}).first().waitFor();
  const frame = await openFoglio('Scrittura');
  const doc = frame.locator('.milkdown .ProseMirror[contenteditable=true]').first();
  const key = k=>page.keyboard.press(k);
  const errors = [];
  const check = (condition,message)=>{ if(!condition) errors.push(message); };
  async function inspect(label) {
    const info = await doc.evaluate(async el=>{
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const sel = getSelection();
      const virtual = Array.from(el.querySelectorAll('.prosemirror-virtual-cursor')).filter(v=>{
        const css = getComputedStyle(v);
        return v.getBoundingClientRect().height>0 && css.visibility!=='hidden' && css.display!=='none';
      });
      const target = sel.anchorNode?.parentElement ?? el;
      return {
        focused:document.activeElement===el, collapsed:sel.isCollapsed,
        offset:sel.anchorOffset, selection:sel.toString(), caret:getComputedStyle(target).caretColor,
        virtual:virtual.length, animation:virtual.map(v=>getComputedStyle(v).animationName)
      };
    });
    console.log(label, JSON.stringify(info));
    check(info.focused, label+' editor lost focus');
    if (info.collapsed) {
      const native = info.focused && info.caret!=='rgba(0, 0, 0, 0)' && info.caret!=='transparent';
      check(Number(native)+info.virtual===1, label+' expected one caret');
    } else check(info.virtual===0, label+' unexpected caret over selection');
    return info;
  }
  async function atEnd(text) {
    await doc.getByText(text,{exact:true}).first().click();
    await key('Meta+ArrowRight');
  }
  await atEnd('Scrittura');
  await inspect('heading');
  await atEnd('Una voce');
  await inspect('bullet');
  await doc.locator('strong').first().click();
  await inspect('bold');
  await atEnd('Prova di modifica');
  const initial = await inspect('paragraph');
  await shot('caret');
  await key('ArrowLeft');
  check((await inspect('arrow')).offset===initial.offset-1,'left arrow');
  await key('Shift+ArrowRight');
  check((await inspect('selection')).selection==='a','select last letter');
  await frame.locator('#foglio-width').click();
  const selected = await inspect('wide');
  check(selected.selection==='a','selection after resize');
  await frame.locator('#foglio-width').click();
  await atEnd('Prova di modifica');
  await frame.locator('#foglio-theme').click();
  const dark = await inspect('dark');
  check(dark.offset===initial.offset,'position after theme');
  await frame.locator('#foglio-theme').click();
  await doc.getByText('Parco',{exact:true}).first().click();
  await until(()=>doc.locator('td .ProseMirror-selectednode').count(),'cell selection',3000);
  await key('Tab');
  await until(()=>doc.evaluate(()=>getSelection().toString()==='Aperto'),'next cell',2500);
  await key('ArrowLeft');
  await inspect('cell');
  assert.deepEqual(errors,[]);
  assert.equal(readFileSync(file,'utf8'),note);
  await atEnd('Prova di modifica');
  await frame.locator('#foglio-width').click();
  await frame.locator('#foglio-theme').click();
  await page.keyboard.type(' riuscita');
  await key('Meta+s');
  await until(()=>readFileSync(file,'utf8').includes('modifica riuscita'),'edit after toolbar',4000);
  assert.equal(readFileSync(file,'utf8'),note.replace('modifica','modifica riuscita'));
  await frame.locator('#foglio-theme').click();
  await frame.locator('#foglio-width').click();
  console.log('Caret, selection, editing and saving OK');
}
