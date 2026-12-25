import{t as e}from"./sanitize-C1vyJBHV.js";import{l as t}from"./index-B_Q3QTfl.js";import{r as n,t as r}from"./cordovaTempFiles-CQrjSll1.js";import{n as i}from"./ViewNoteView-jQ9lbQ4-.js";import{safeExportBaseName as a}from"./noteTextExport-DD7O1zhu.js";var o=`
* { box-sizing: border-box; }
html { background: #F9F6F0; -webkit-text-size-adjust: 100%; }
body {
  margin: 0;
  padding: 24px 16px 40px;
  background: #F9F6F0;
  color: #4A4036;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
    "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif;
  font-size: 15px;
  line-height: 1.8;
  -webkit-font-smoothing: antialiased;
}
.noteapp-page {
  max-width: 820px;
  margin: 0 auto;
  padding: 32px 36px 40px;
  border: 1px solid #EBE5DA;
  border-radius: 16px;
  background: #FFFDF9;
  box-shadow: 0 8px 30px rgba(74, 64, 54, 0.06);
}
.noteapp-header {
  margin-bottom: 22px;
  padding-bottom: 16px;
  border-bottom: 1px solid #EBE5DA;
}
.noteapp-header h1 {
  margin: 0 0 10px;
  font-size: 28px;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.noteapp-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  margin: 0;
  color: #9B8E7E;
  font-size: 12px;
  line-height: 1.5;
}
.note-reader {
  color: #4A4036;
  font-size: 15px;
  line-height: 1.8;
  text-align: left;
  word-break: break-word;
  overflow-wrap: anywhere;
}
.note-reader > :first-child { margin-top: 0; }
.note-reader > :last-child { margin-bottom: 0; }
.note-reader p { margin: 0 0 8px; }
.note-reader h1 { margin: 18px 0 10px; font-size: 24px; line-height: 1.35; }
.note-reader h2 { margin: 16px 0 8px; font-size: 20px; line-height: 1.4; }
.note-reader h3 { margin: 14px 0 6px; font-size: 17px; line-height: 1.45; }
.note-reader h4, .note-reader h5, .note-reader h6 { margin: 12px 0 6px; line-height: 1.45; }
.note-reader h4 { font-size: 16px; }
.note-reader h5, .note-reader h6 { font-size: 15px; }
.note-reader ul, .note-reader ol { margin: 8px 0; padding-left: 24px; }
.note-reader ul { list-style: disc; }
.note-reader ol { list-style: decimal; }
.note-reader ul ul { list-style-type: circle; }
.note-reader ul ul ul { list-style-type: square; }
.note-reader li { margin: 3px 0; }
.note-reader blockquote {
  margin: 10px 0;
  padding: 4px 12px;
  border-left: 3px solid #8B9E8B;
  background: #F0EDE5;
  color: #9B8E7E;
}
.note-reader code {
  padding: 1px 4px;
  border-radius: 4px;
  background: #F0EDE5;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.92em;
}
.note-reader pre {
  margin: 10px 0;
  padding: 12px;
  overflow-x: auto;
  border-radius: 10px;
  background: #F1ECE2;
}
.note-reader pre code { padding: 0; background: transparent; }
.note-reader a {
  color: #6B7E6B;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.note-reader mark { padding: 0 1px; border-radius: 2px; background: #FFE58A; }
.note-reader hr { margin: 16px 0; border: 0; border-top: 1px solid #EBE5DA; }
.note-reader img { max-width: 100%; height: auto; vertical-align: middle; }
.note-reader ul[data-type="taskList"] { padding-left: 2px; list-style: none; }
.note-reader li[data-type="taskItem"] {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.note-reader li[data-type="taskItem"] > label {
  flex: 0 0 auto;
  margin-top: 4px;
  user-select: none;
}
.note-reader li[data-type="taskItem"] > label input {
  width: 16px;
  height: 16px;
  accent-color: #8B9E8B;
  opacity: 1;
}
.note-reader li[data-type="taskItem"] > div { flex: 1; min-width: 0; }
.note-reader li[data-type="taskItem"][data-checked="true"] > div {
  color: #BFB5A5;
  text-decoration: line-through;
}
.note-reader table {
  width: 100%;
  margin: 12px 0;
  border-collapse: collapse;
  table-layout: fixed;
}
.note-reader th, .note-reader td {
  min-width: 40px;
  padding: 6px 8px;
  border: 1px solid #D4CFC6;
  vertical-align: top;
  word-break: break-word;
}
.note-reader th { background: #F0EDE5; font-weight: 600; }
.note-reader .note-attachment {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 1px 6px;
  border: 1px solid #EBE5DA;
  border-radius: 6px;
  background: #FFFDF9;
  color: #6B7E6B;
  font-size: 0.92em;
  text-decoration: none;
  cursor: default;
}
.note-reader .note-attachment[data-resource-id] { border-color: #8B9E8B; }
.note-reader .note-image-node { margin: 10px 0; }
.note-reader [data-resource-missing="true"] {
  display: inline-block;
  min-width: 120px;
  min-height: 64px;
  padding: 10px;
  border: 1px dashed #D4CFC6;
  border-radius: 10px;
  background: #F9F6F0;
  color: #9B8E7E;
  font-size: 12px;
  vertical-align: middle;
}
@media (max-width: 640px) {
  body { padding: 16px 12px 32px; }
  .noteapp-page { padding: 22px 18px 28px; border-radius: 12px; }
  .noteapp-header h1 { font-size: 23px; }
}
@media print {
  html, body { background: #fff; }
  body { padding: 0; }
  .noteapp-page {
    max-width: none;
    padding: 0;
    border: 0;
    border-radius: 0;
    box-shadow: none;
  }
}
`;function s(e){return String(e).padStart(2,`0`)}function c(e=new Date){return`${e.getFullYear()}${s(e.getMonth()+1)}${s(e.getDate())}-${s(e.getHours())}${s(e.getMinutes())}${s(e.getSeconds())}`+s(e.getMilliseconds(),3)}function l(e){let t=new Date(Number(e));return Number.isNaN(t.getTime())?``:`${t.getFullYear()}-${s(t.getMonth()+1)}-${s(t.getDate())} ${s(t.getHours())}:${s(t.getMinutes())}`}function u(e){return String(e??``).replace(/[&<>"']/g,e=>({"&":`&amp;`,"<":`&lt;`,">":`&gt;`,'"':`&quot;`,"'":`&#39;`})[e])}function d(e){let t=e instanceof Uint8Array?e:e instanceof ArrayBuffer?new Uint8Array(e):ArrayBuffer.isView(e)?new Uint8Array(e.buffer,e.byteOffset,e.byteLength):null;if(!t)throw Error(`无效的资源内容`);let n=``,r=32768;for(let e=0;e<t.length;e+=r)n+=String.fromCharCode.apply(null,t.subarray(e,e+r));return btoa(n)}function f(e){e.removeAttribute(`src`),e.removeAttribute(`loading`),e.setAttribute(`data-resource-missing`,`true`),e.getAttribute(`alt`)||e.setAttribute(`alt`,`图片未导入或已丢失`)}function p(e){for(let t of e.querySelectorAll(`li[data-type="taskItem"] input[type="checkbox"]`)){let e=t.closest(`li[data-type="taskItem"]`)?.getAttribute(`data-checked`)===`true`;e?t.setAttribute(`checked`,`checked`):t.removeAttribute(`checked`),t.setAttribute(`disabled`,`disabled`),t.setAttribute(`aria-label`,e?`已完成`:`未完成`)}}function m(e){for(let t of e.querySelectorAll(`a`)){let e=t.getAttribute(`href`)||``;/^https?:/i.test(e)&&(t.setAttribute(`target`,`_blank`),t.setAttribute(`rel`,`noopener noreferrer`))}}async function h(e,t){let n=new Map;for(let r of e.querySelectorAll(`img`)){let e=r.getAttribute(`data-resource-id`);if(!e||typeof t?.getResource!=`function`||typeof t?.readBytes!=`function`)f(r);else try{let i=n.get(e);if(!i){let r=await t.getResource(e);if(!r)throw Error(`资源不存在`);let a=await t.readBytes(e);i={mime:/^image\/[a-z0-9.+-]+$/i.test(r.mime||``)?r.mime:`image/png`,base64:d(a)},n.set(e,i)}r.setAttribute(`src`,`data:${i.mime};base64,${i.base64}`),r.removeAttribute(`data-resource-missing`),r.removeAttribute(`loading`)}catch{f(r)}}}async function g({html:n=``,title:r=``,createTime:i=``,now:a=Date.now(),resources:s}={}){let c=document.createElement(`div`);if(c.appendChild(e(n)),!t(c.innerHTML))throw Error(`没有可导出的内容`);p(c),m(c),await h(c,s);let d=String(r||``).trim()||`未命名笔记`,f=[i,`导出于 ${l(a)}`].map(e=>String(e||``).trim()).filter(Boolean).map(e=>`<span>${u(e)}</span>`).join(``);return[`<!doctype html>`,`<html lang="zh-CN">`,`<head>`,`  <meta charset="utf-8">`,`  <meta name="viewport" content="width=device-width, initial-scale=1">`,`  <meta name="generator" content="NoteApp">`,`  <title>${u(d)}</title>`,`  <style>${o}</style>`,`</head>`,`<body>`,`<main class="noteapp-page">`,`  <header class="noteapp-header">`,`    <h1>${u(d)}</h1>`,`    <p class="noteapp-meta">${f}</p>`,`  </header>`,`  <article class="note-reader">${c.innerHTML}</article>`,`</main>`,`</body>`,`</html>`,``].join(`
`)}async function _({html:e=``,title:t=`NoteApp`,createTime:o=``,now:s=Date.now(),resources:l}={}){let u=await g({html:e,title:t,createTime:o,now:s,resources:l}),d=`${a(t)}-${c(new Date(s))}.html`,f=new TextEncoder().encode(u),p=await n(d,f,`text/html`);try{let e=await i(p,d,`text/html`);return{...e,name:e?.name||d}}finally{await r(d).catch(()=>{})}}export{_ as exportNoteHtml};