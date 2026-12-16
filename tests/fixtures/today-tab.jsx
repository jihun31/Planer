import {createRoot} from 'react-dom/client';
import TodayTab from '../../src/components/tabs/TodayTab.jsx';
import '../../src/styles/index.js';

// 할 일 탭: 하루 계획 카드와 따로 떨어진 계획표 카드
const todos=[
  {id:'td-1',title:'기숙사 신청',dueDate:'2020-01-01',completed:false},
  {id:'td-2',title:'기계학습 최종 과제',dueDate:'2099-12-31',completed:false},
];
const none={tasks:[],todos,addTask(){},toggleTask(){},deleteTask(){},addTodo(){},deleteTodo(){}};
function Harness(){
  return <main className="main"><TodayTab uid="today-user" tasks={none} todos={none} goalsData={{goals:[],subGoals:[]}} habitsData={null}
    groupPlans={{groups:[],dataById:{}}} scheduleHistory={[{effectiveDate:'1000-01-01',startHour:8,endHour:3}]} settingsReady/></main>;
}
createRoot(document.getElementById('root')).render(<Harness/>);
