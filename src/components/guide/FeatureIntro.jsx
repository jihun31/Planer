// 기능 추가 창에서 화면을 켠 뒤 한 번 보이는 짧은 소개 카드. 모달이 아니라 화면 아래에 놓이고 닫을 수 있다.
export default function FeatureIntro({ intro, onGo, onClose }) {
  return <aside className="feature-intro" role="status" aria-label="기능 소개">
    <strong>✨ {intro.label}, 이렇게 써요</strong>
    <ul>{intro.items.map(item => <li key={item.title}>{intro.items.length > 1 && <b>{item.title} </b>}{item.text}{item.tip && <em>{item.tip}</em>}</li>)}</ul>
    <div><button type="button" className="is-primary" onClick={onGo}>바로 가 보기</button><button type="button" onClick={onClose}>알겠어요</button></div>
  </aside>;
}
