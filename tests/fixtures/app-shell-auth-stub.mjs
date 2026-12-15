import {useSyncExternalStore} from 'react';

// useAuth 대신 쓴다. 테스트가 globalThis.setAppAuth(user|null)로 로그인·로그아웃·계정 전환을 만든다.
let state={user:null,loading:true};
const listeners=new Set();
globalThis.setAppAuth=(user,loading=false)=>{state={user,loading};listeners.forEach(listener=>listener());};
const subscribe=listener=>{listeners.add(listener);return()=>listeners.delete(listener);};
export const useAuth=()=>useSyncExternalStore(subscribe,()=>state);
