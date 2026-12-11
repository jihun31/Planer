import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import TodayTab from '../../src/components/tabs/TodayTab.jsx';
import '../../src/styles/index.js';

// 할 일 탭: 하루 계획 카드와 따로 떨어진 계획표 카드, 기능 추가 창에서 끄는 계획표·월별 목표
const none={tasks:[],todos:[],addTask(){},toggleTask(){},deleteTask(){},addTodo(){},deleteTodo(){}};
function Harness(){
  const [parts,setParts]=useState({dayPlan:true,goals:true});
  globalThis.setTodayParts=setParts;
  return <main className="main"><TodayTab uid="today-user" tasks={none} todos={none} goalsData={{goals:[],subGoals:[]}} habitsData={null}
    groupPlans={{groups:[],dataById:{}}} scheduleHistory={[{effectiveDate:'1000-01-01',startHour:8,endHour:3}]} settingsReady
    showDayPlan={parts.dayPlan} showGoals={parts.goals}/></main>;
}
createRoot(document.getElementById('root')).render(<Harness/>);
