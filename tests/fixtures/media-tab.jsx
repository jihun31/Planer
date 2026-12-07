import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MediaPicker} from '../../src/components/tabs/MediaTab.jsx';
import '../../src/styles/index.js';

// Firestore 대신 메모리에 담는다. 쓰기는 writes에 남고, failWrites면 실패한다.
globalThis.writes=[];globalThis.failWrites=false;
const later=()=>new Promise(resolve=>setTimeout(resolve,20));
const write=async entry=>{await later();if(globalThis.failWrites)throw Error('offline');globalThis.writes.push(entry);};
const params=new URLSearchParams(location.search);
if(params.has('phone'))document.documentElement.classList.add('web-app');

function Preview(){
  const [items,setItems]=useState(params.has('empty')?[]:[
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
  // 실제 앱과 같은 머리글·탭 바(메모 탭 › 매체) 안에 그린다.
  return <div className="app">
    <header className="header"><div className="header-brand"><span className="brand-icon">🗓</span><span className="brand-name">Planner</span></div>
      <div className="header-user"><button type="button" className="header-help">?</button><button className="btn-signout">⚙ 설정</button><button className="btn-signout">🐾 펫</button><button className="btn-signout">로그아웃</button></div></header>
    <nav className="tab-nav">
      {['📋 오늘 할 일','🕐 시간 관리','📝 메모','👥 친구 그룹'].map(label=><button key={label} className={`tab-btn ${label.includes('메모')?'tab-active':''}`}>{label}</button>)}
      <div className="subtab-nav" role="group">{['메모','매체','캘린더'].map(label=><button key={label} type="button" className={`subtab-btn ${label==='매체'?'subtab-active':''}`}>{label}</button>)}</div>
    </nav>
    <main className="main"><MediaPicker media={media}/></main>
  </div>;
}
createRoot(document.getElementById('root')).render(<Preview/>);
