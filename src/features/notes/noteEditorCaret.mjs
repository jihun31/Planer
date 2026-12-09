// 메모 편집기(NoteTextEditor.jsx)가 쓰는 선택·커서·떠 있는 창 위치 계산. React 상태를 쓰지 않는 DOM 도우미만 둔다.
import { NOTE_BLOCKS, NOTE_HIGHLIGHT, NOTE_TEXT_COLORS, noteColor } from './noteRichText.mjs';
import { readNoteEditor } from './noteEditorDom.mjs';

export function selectedFormats() {
  const colors = ['hiliteColor','backColor'].map(command => document.queryCommandValue(command).replace(/\s/g,'').toLowerCase());
  return {bold:document.queryCommandState('bold'),italic:document.queryCommandState('italic'),
    underline:document.queryCommandState('underline'),
    strikeThrough:document.queryCommandState('strikeThrough'),
    color:noteColor(document.queryCommandValue('foreColor')) || NOTE_TEXT_COLORS[0].value,
    highlight:colors.some(color => [NOTE_HIGHLIGHT,'rgb(255,240,168)'].includes(color))};
}

export function rangeAnchor(range,root) {
  let rect = range.getBoundingClientRect();
  if (!rect.height) rect = (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement)?.getBoundingClientRect() || root.getBoundingClientRect();
  return {left:rect.left,top:rect.top,bottom:rect.bottom};
}
export const sameAnchor = (a,b) => a && b && a.left === b.left && a.top === b.top && a.bottom === b.bottom;
export function popupPosition(anchor,height,width) {
  return {left:Math.max(8,Math.min(anchor.left,window.innerWidth - width - 8)),
    top:Math.max(8,anchor.top > height + 8 ? anchor.top - height - 8 : Math.min(anchor.bottom + 8,window.innerHeight - height - 8))};
}
const CHOSEONG = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
// '체크리스트' -> 'ㅊㅋㄹㅅㅌ', so '/ㅊㅋ' finds the checklist block.
const choseong = text => [...text].map(char => {
  const code = char.charCodeAt(0) - 0xac00;
  return code >= 0 && code < 11172 ? CHOSEONG[Math.floor(code / 588)] : char;
}).join('');
export function slashOptions(query) {
  const search = query.replace(/\s/g,'').toLowerCase();
  return NOTE_BLOCKS.filter(block => {
    if (block.toolbarOnly) return false;
    const terms = block.search.replace(/\s/g,'').toLowerCase();
    return terms.includes(search) || choseong(terms).includes(search);
  });
}

export function caretPoint(root,range) {
  const firstLine = root.firstElementChild;
  if (firstLine && range.endContainer === firstLine && range.endOffset === 0 &&
    firstLine.childNodes.length === 1 && firstLine.firstChild.nodeName === 'BR') return {firstLine:true};
  const element=range.endContainer.nodeType===1?range.endContainer:range.endContainer.parentElement;
  const item=element?.closest('li'),scope=item&&root.contains(item)?item:root;
  const before=range.cloneRange();before.selectNodeContents(scope);before.setEnd(range.endContainer,range.endOffset);
  return {item:scope===root?null:[...root.querySelectorAll('li')].indexOf(scope),offset:before.toString().length};
}

export function restoreCaretPoint(root,point) {
  if (point.firstLine && root.firstElementChild) {
    root.ownerDocument.getSelection().collapse(root.firstElementChild,0);
    return;
  }
  const block=point.item===null?root:root.querySelectorAll('li')[point.item];
  if(!block)return;
  const scope=block.querySelector(':scope > .notes-checklist-text, :scope > [data-note-list-content]') || block;
  const nested=scope.nodeName==='LI' && scope.querySelector(':scope > ul, :scope > ol');
  const doc=root.ownerDocument,walker=doc.createTreeWalker(scope,4),range=doc.createRange();
  let remaining=point.offset,node,found=false;
  while((node=walker.nextNode()) && (!nested || !nested.contains(node))){
    if(remaining<=node.length){range.setStart(node,remaining);range.collapse(true);found=true;break;}
    remaining-=node.length;
  }
  if(!found){range.selectNodeContents(scope);if(nested)range.setEndBefore(nested);range.collapse(point.offset===0);}
  const selection=doc.getSelection();selection.removeAllRanges();selection.addRange(range);
}

export function autoNumberedUndo(root,range) {
  // Snapshot the typed space without letting it trigger another conversion.
  const clone=root.cloneNode(true),path=[];
  for(let node=range.endContainer;node!==root;node=node.parentNode)path.unshift([...node.parentNode.childNodes].indexOf(node));
  const end=path.reduce((node,index)=>node.childNodes[index],clone),caret=root.ownerDocument.createRange();
  caret.setStart(end,range.endOffset);caret.collapse(true);caret.insertNode(root.ownerDocument.createTextNode(' '));
  const point=caretPoint(root,range);point.offset++;
  return {before:readNoteEditor(clone),beforeCaret:point};
}
