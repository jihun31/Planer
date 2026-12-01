import { useState } from "react";
import { todayStr } from "../../features/habits/habitService";
import { GoalPopup, DeadlineGoalsBlock } from "../today/GoalsPanel";
import { TaskPopup, AllTasksBlock } from "../today/TasksPanel";
import PriorityBar from "../today/PriorityBar";
import TodayMain from "../today/TodayMain";
import DayPlanBlock from '../today/DayPlanBlock';
import TodayHabitsBlock from '../today/TodayHabitsBlock';
import { cancelFriendCheckIn, checkInFriendPlan } from "../../features/groups/groupService";

/* ── 탭 루트 ── */
function TodayTab({ uid, tasks: tasksData, todos: todosData, goalsData, priorityData, habitsData, groupPlans, onOpenHabits, scheduleHistory, settingsReady, settingsError }) {
  const { tasks, addTask, toggleTask, deleteTask } = tasksData;
  const { todos, addTodo, deleteTodo } = todosData;
  const { goals = [], subGoals = [], addGoal, deleteGoal, updateGoalColor, updateGoalTitle, addSubGoal, deleteSubGoal, toggleSubGoal } = goalsData;

  const [selectedDate, setSelectedDate] = useState(todayStr());
  const [goalPopup,    setGoalPopup]    = useState(false);
  const [taskPopup,    setTaskPopup]    = useState(false);

  // 하루 계획에 고정한 그룹 계획: 그룹 탭의 인증·인증 취소와 같은 기록을 쓴다.
  const toggleGroupPlan = (item, action, date) => (action.type === 'cancel'
    ? cancelFriendCheckIn(item.groupId, item.plan, action.checkInId)
    : checkInFriendPlan(item.groupId, item.plan, uid, date));

  return (
    <div className="today-page">
      <PriorityBar data={priorityData} />

      <div className="today-layout">
        {/* 하루 계획: 날짜별 할 일과 계획표가 같은 날짜를 쓴다 */}
        <section className="today-plan-card" aria-label="하루 계획">
          <TodayMain
            tasks={tasks} habits={habitsData?.habits} onSetHabitLog={habitsData?.setLog} selectedDate={selectedDate}
            uid={uid} groupPlans={groupPlans} onToggleGroupPlan={toggleGroupPlan}
            onAdd={addTask} onToggle={toggleTask} onDelete={deleteTask}
            onDateChange={setSelectedDate}
          />
          <DayPlanBlock uid={uid} date={selectedDate} onDateChange={setSelectedDate} embedded
            scheduleHistory={scheduleHistory} settingsReady={settingsReady} settingsError={settingsError} />
        </section>

        <div className="today-side">
          {habitsData && <TodayHabitsBlock habitsData={habitsData} onOpen={onOpenHabits} />}
          <AllTasksBlock tasks={todos} onDelete={deleteTodo} onManage={() => setTaskPopup(true)} />
          <DeadlineGoalsBlock goals={goals} subGoals={subGoals} withinDays={14} onManage={() => setGoalPopup(true)} />
        </div>
      </div>

      {goalPopup && (
        <GoalPopup
          goals={goals} subGoals={subGoals}
          onClose={() => setGoalPopup(false)}
          onAddGoal={addGoal} onDeleteGoal={deleteGoal}
          onUpdateColor={updateGoalColor} onUpdateTitle={updateGoalTitle}
          onAddSubGoal={addSubGoal} onDeleteSubGoal={deleteSubGoal}
          onToggleSubGoal={toggleSubGoal}
        />
      )}

      {taskPopup && (
        <TaskPopup
          tasks={todos}
          onClose={() => setTaskPopup(false)}
          onAdd={addTodo} onDelete={deleteTodo}
        />
      )}
    </div>
  );
}

export default TodayTab;
