// 예전 통제 기록을 새 기록으로 옮기는 동안(또는 옮기지 못했을 때) 기록·통제 화면 대신 보인다.
export default function BlockMigrationNotice({ error, retry }) {
  if (error) return <div role="alert">
    기존 통제 기록을 옮기지 못했습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.
    <button type="button" onClick={retry}>다시 시도</button>
  </div>;
  return <p role="status">기존 통제 기록을 불러오는 중…</p>;
}
