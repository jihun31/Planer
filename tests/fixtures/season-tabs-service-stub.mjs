// 두 탭이 함께 쓰는 서버 대역. 같은 요청을 겹쳐 보내면 overlaps가 늘어난다.
export async function saveSeasonBoard(_uid, change) {
  const call = async (path, body) => (await fetch(`http://season.test/${path}`, { method: 'POST', body: JSON.stringify(body) })).json();
  const prev = await call('begin', {});
  const next = change(prev);
  const { stamp } = await call('end', { board: next && JSON.stringify(next) !== JSON.stringify(prev) ? next : null });
  return { board: next ?? prev, stamp, applied: Boolean(next) };
}
