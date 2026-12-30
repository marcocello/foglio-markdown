// Standalone reader styles. Use the active system font stack.
export const readerCss = `
:root {
  color-scheme:light;
  --paper:#fff; --ink:#20242b; --heading:#111827; --muted:#5f6b7a;
  --link:#0b57d0; --rule:#e2e4e6; --soft:#f2f3f5; --code:#eef2f8;
}
:root[data-theme=dark] {
  color-scheme:dark;
  --paper:#23262d; --ink:#eef2f7; --heading:#fff; --muted:#aeb8c5;
  --link:#8ab4ff; --rule:#505560; --soft:#393d45; --code:#181c24;
}
* { box-sizing:border-box }
body { margin:0; background:var(--paper); color:var(--ink); font:16px/1.65 system-ui,sans-serif; overflow-wrap:anywhere }
main { max-width:824px; padding:48px clamp(18px,6vw,64px) 80px; margin:auto }
main.wide { max-width:1240px }
main [id] { scroll-margin-top:1em }
p:has(>span[id]:only-child:empty) { break-after:avoid }
h1,h2,h3,h4,h5,h6 { color:var(--heading); line-height:1.32; margin:1.35em 0 .45em; break-after:avoid }
h1 { font-size:2em; letter-spacing:-.025em }
h2 { font-size:1.5em } h3 { font-size:1.31em } h4 { font-size:1.19em } h5 { font-size:1.07em } h6 { font-size:1em }
main>:first-child { margin-top:0 }
p { margin:.75em 0; orphans:2; widows:2 }
li p { margin:.2em 0 }
ul,ol { padding-left:1.55em }
li[data-checked] { list-style:none }
li[data-checked]>p:first-child::before { content:"☐"; margin-left:-1.35em; margin-right:.45em }
li[data-checked=true]>p:first-child::before { content:"☑" }
a { color:var(--link); text-underline-offset:.16em }
hr { border:0; border-top:1px solid var(--rule) }
blockquote { border-left:3px solid var(--rule); padding-left:1em; margin:1em 0; color:var(--muted) }
pre,code { background:var(--code); border-radius:5px; font: .9em/1.55 ui-monospace,monospace }
code { padding:.15em .3em }
pre { white-space:pre-wrap; padding:1em }
pre code { font:inherit; padding:0 }
table { font-size:max(12px,.9em); width:100%; border-collapse:separate; border-spacing:0; margin:1em auto 1.4em; font-variant-numeric:tabular-nums }
td,th { padding:10px clamp(5px,1.4vw,16px); vertical-align:top; text-align:start }
th { background:color-mix(in srgb,var(--ink) 6%,var(--paper)); padding-block:6px; font-weight:600; border-bottom:1px solid var(--rule) }
[align=right] { text-align:right } [align=center] { text-align:center }
tr:not(:last-child)>td { border-bottom:1px solid var(--soft) }
td:first-child,th:first-child { padding-left:8px }
td:last-child,th:last-child { padding-right:8px }
td p,th p { margin:0 }
img { max-width:100%; height:auto; vertical-align:middle }
img.preview, img.mermaid { display:block; margin:.6em auto }
p:has(>img:first-child + .caption) { text-align:center }
.caption { display:block; margin:.35em 0 1em; color:var(--muted); font-size:.9em; text-align:center; break-before:avoid }
.missing { font-size:.9em; color:var(--muted) }
tr,figure,img,math, p:has(.caption) { break-inside:avoid }
@media screen and (max-width:620px) { main { padding-block:24px } }
@page { size:A4 portrait; margin:18mm 17mm }
@media print {
  body { print-color-adjust:exact }
  main,main.wide { max-width:none; padding:0 }
  img { max-height:231mm; object-fit:contain }
  th,td { padding-inline:8px }
  thead { display:table-header-group }
}
`;
