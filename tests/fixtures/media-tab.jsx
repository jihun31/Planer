import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MediaPicker} from '../../src/components/tabs/MediaTab.jsx';
import '../../src/styles/index.js';

// Firestore 대신 메모리에 담는다. 쓰기는 writes에 남고, failWrites면 실패한다.
globalThis.writes=[];globalThis.failWrites=false;
const later=()=>new Promise(resolve=>setTimeout(resolve,20));
const write=async entry=>{await later();if(globalThis.failWrites)throw Error('offline');globalThis.writes.push(entry);};
if(new URLSearchParams(location.search).has('phone'))document.documentElement.classList.add('web-app');

function Preview(){
  const [items,setItems]=useState([
    {id:'valley',name:'Valley 가치투자 강의',url:'https://valley.example.com/course',length:'long',focus:'focus',memo:'3강부터'},
    {id:'yt',name:'유튜브 시장 브리핑 채널',url:'https://www.youtube.com/@briefing',length:'short',focus:'light',memo:''},
    {id:'x',name:'X 펀드매니저 계정',url:'https://x.com/fundlead',length:'short',focus:'rest',memo:''},
    {id:'book',name:'읽는 중인 책',url:'',length:'medium',focus:'focus',memo:'120쪽'},
  ]);
  const media={items,loading:false,error:null,
    add:async value=>{await write(['add',value]);setItems(list=>[...list,{id:'n'+list.length,...value}]);},
    update:async(id,value)=>{await write(['update',id,value]);setItems(list=>list.map(item=>item.id===id?{...item,...value}:item));},
    remove:async id=>{await write(['remove',id]);setItems(list=>list.filter(item=>item.id!==id));},
    reorder:async change=>{await write(['reorder']);setItems(list=>change(list));},
  };
  return <main className="main"><MediaPicker media={media}/></main>;
}
createRoot(document.getElementById('root')).render(<Preview/>);
