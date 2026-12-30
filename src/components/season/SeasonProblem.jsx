const MESSAGES = {
  refused: '시즌 목표에 저장하지 못한 변경이 있어요. 목표 탭에서 확인해 주세요.',
  gone: '다른 기기에서 먼저 바뀌어서 적용하지 못한 시즌 목표 변경이 있어요. 목표 탭에서 확인해 주세요.',
  unsure: '시즌이 저장됐는지 확인하고 있어요. 인터넷에 연결되면 이어서 확인해요.',
};

// 화면을 떠난 뒤나 다른 탭에서 알게 된 시즌 목표 저장 문제(useSeasonBoard의 problem)
export default function SeasonProblem({ problem, onDismiss }) {
  if (!problem) return null;
  return <p role="alert" className="habit-error">{MESSAGES[problem]} <button type="button" onClick={onDismiss}>닫기</button></p>;
}
