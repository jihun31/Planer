import { useState } from "react";
import { todayStr } from "../../features/habits/habitService";
import { TaskPopup, AllTasksBlock } from "../today/TasksPanel";
import TodayMain from "../today/TodayMain";
import CalendarTab from "./CalendarTab";
import TodayHabitsBlock from '../today/TodayHabitsBlock';
import { toggleFriendDayPlan } from "../../features/groups/groupService";

/* ── 할 일 탭: 하루 계획 + 월간 캘린더(기존 계획표 자리) + 오늘 습관 + 전체 할 일 ── */
function TodayTab({ uid, tasks: tasksData, todos: todosData, habitsData, groupPlans, onOpenHabits, active = false, onSyncQuestSub }) {
  const { tasks, addTask, toggleTask, deleteTask } = tasksData;
  const { todos, addTodo, deleteTodo } = todosData;

  const [selectedDate, setSelectedDate] = useState(todayStr());
  const [taskPopup, setTaskPopup] = useState(false);

  // 하루 계획에 고정한 그룹 계획: 그룹 탭의 인증·인증 취소와 같은 기록을 쓴다.
  const toggleGroupPlan = (item, action, date) => toggleFriendDayPlan(item, action, uid, date);

  // 목표 마일스톤에서 보낸 할 일을 체크하면 목표 탭의 마일스톤도 함께 동기화한다.
  const handleToggleTask = async (id, completed, task) => {
    // 할 일 저장은 오프라인이면 연결될 때까지 끝나지 않아 기다리지 않는다. 목표는 할 일이 서버에 저장된 것을 확인하고 바뀐다.
    const saving = toggleTask(id, completed);
    if (task?.questId && task?.subId) {
      onSyncQuestSub?.(task.questId, task.subId, !completed, id);
    }
    await saving;
  };

  return (
    <div className="today-page">
      <div className="today-layout">
        <div className="today-main-column">
          <section className="today-plan-card" aria-label="하루 계획">
            <TodayMain
              tasks={tasks} habits={habitsData?.habits} onSetHabitLog={habitsData?.setLog} selectedDate={selectedDate}
              uid={uid} groupPlans={groupPlans} onToggleGroupPlan={toggleGroupPlan}
              onAdd={addTask} onToggle={handleToggleTask} onDelete={deleteTask}
              onDateChange={setSelectedDate}
            />
          </section>
          <section className="today-plan-card" aria-label="월간 캘린더">
            <CalendarTab uid={uid} active={active} embedded />
          </section>
        </div>

        <div className="today-side">
          {habitsData && <TodayHabitsBlock habitsData={habitsData} onOpen={onOpenHabits} />}
          <AllTasksBlock tasks={todos} onDelete={deleteTodo} onManage={() => setTaskPopup(true)} />
        </div>
      </div>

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
