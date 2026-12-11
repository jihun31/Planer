import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MediaPicker,WorksGallery} from '../../src/components/tabs/MediaTab.jsx';
import {changeMediaItem,readMediaItems} from '../../src/features/media/mediaList.mjs';
import '../../src/styles/index.js';
import { MusicFixture } from './music-gallery.jsx';

// Firestore 대신 메모리에 담는다. 쓰기는 writes에 남고, failWrites면 실패한다.
globalThis.writes=[];globalThis.failWrites=false;
// 화면이 쓰는 '지금'. 테스트가 바꾼 뒤 창에 focus를 보내면 날짜가 바뀐 것처럼 다시 그린다.
globalThis.mediaNow=new Date(2026,11,7,21,0);
const now=()=>globalThis.mediaNow;
const later=()=>new Promise(resolve=>setTimeout(resolve,20));
const write=async entry=>{await later();if(globalThis.failWrites)throw Error('offline');globalThis.writes.push(entry);};
const params=new URLSearchParams(location.search);
if(params.has('phone'))document.documentElement.classList.add('web-app');
// 갤러리 화면 테스트만 PC 앱 통로를 흉내 낸다(gallery-dom.test.cjs).
if(params.has('gallery'))window.electronAPI={galleryPageUrl:async()=>params.get('gallery')};

// 여가 › 작품·음악. 테스트가 showScreen(false)로 다른 화면으로 옮긴 것처럼 떼어 본다.
function Removable({children}){
  const [shown,setShown]=useState(true);
  globalThis.showScreen=setShown;
  return shown&&children;
}

function Preview(){
  const [items,setItems]=useState(()=>params.has('empty')?[]:readMediaItems([
    {id:'space',name:'Valley 스페이스',url:'https://valley.example.com/space',kind:'daily',focus:'light'},
    {id:'x',name:'X (돈스 등)',url:'https://x.com/dons',kind:'daily',mode:'learn'},
    {id:'yt',name:'엉드루',url:'https://www.youtube.com/@udr',kind:'upload',focus:'light',lastSeen:'2026-12-04'},
    {id:'valley',name:'Valley 글매실',url:'https://valley.example.com/course',length:'long',focus:'focus',done:12,total:40,unit:'강',next:'13강 매매일지'},
    {id:'pf',name:'Valley 포트폴리오',url:'https://valley.example.com/portfolio',kind:'once',mode:'learn',done:3,unit:'강'},
    {id:'book',name:'읽는 중인 책',url:'',kind:'once',mode:'learn',done:119,total:120,unit:'쪽'},
    {id:'six',name:'SixSigma',url:'',kind:'upload',mode:'learn'},
    {id:'music',name:'잔잔한 음악 채널',url:'https://music.example.com/calm',kind:'daily',mode:'rest'},
    {id:'nf',name:'넷플릭스 다큐',url:'',kind:'once',focus:'rest',done:2,total:8,unit:'화'},
    {id:'old',name:'Valley 신가치투자',url:'',kind:'once',focus:'focus',done:30,total:30,unit:'강',archived:true},
  ]));
  const media={items,loading:false,error:null,
    add:async value=>{await write(['add',value]);setItems(list=>readMediaItems([...list,{id:'n'+list.length,...value}]));},
    update:async(id,value)=>{await write(['update',id,value]);setItems(list=>list.map(item=>item.id===id?{...item,...value}:item));},
    change:async(id,change)=>{await write(['change',id]);setItems(list=>changeMediaItem(list,id,change));},
    remove:async id=>{await write(['remove',id]);setItems(list=>list.filter(item=>item.id!==id));},
    reorder:async change=>{await write(['reorder']);setItems(list=>change(list));},
  };
  // 실제 앱과 같은 머리글·탭 바(여가 탭) 안에 그린다.
  return <div className="app">
    <header className="header"><div className="header-brand"><span className="brand-icon">🗓</span><span className="brand-name">Planner</span></div>
      <div className="header-user"><button type="button" className="header-help">?</button><button className="btn-signout">⚙ 설정</button><button className="btn-signout">🐾 펫</button><button className="btn-signout">로그아웃</button></div></header>
    <nav className="tab-nav">
      {['📋 오늘 할 일','🕐 시간 관리','📝 메모','🎈 여가','👥 친구 그룹'].map(label=><button key={label} className={`tab-btn ${label.includes('여가')?'tab-active':''}`}>{label}</button>)}
    </nav>
    <main className="main">{params.has('music') ? <Removable><MusicFixture /></Removable>
      : params.has('gallery')||params.has('works') ? <Removable><WorksGallery /></Removable> : <MediaPicker media={media} now={now}/>}</main>
  </div>;
}
createRoot(document.getElementById('root')).render(<Preview/>);
