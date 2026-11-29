import { useState } from 'react';
import { displayNameError, groupNameError, inviteCodeError, normalizeInviteCode } from '../../features/groups/groupWrites.mjs';

export default function GroupOnboarding({ defaultDisplayName = '', busy, onCreate, onJoin, onCancel = null }) {
  const [groupName, setGroupName] = useState('');
  const [createName, setCreateName] = useState(defaultDisplayName);
  const [inviteCode, setInviteCode] = useState('');
  const [joinName, setJoinName] = useState(defaultDisplayName);

  const createErr = groupNameError(groupName) || displayNameError(createName);
  const joinErr = inviteCodeError(inviteCode) || displayNameError(joinName);

  const handleCreate = (e) => {
    e.preventDefault();
    if (createErr || busy) return;
    onCreate({ groupName: groupName.trim(), displayName: createName.trim() });
  };

  const handleJoin = (e) => {
    e.preventDefault();
    if (joinErr || busy) return;
    onJoin({ inviteCode: normalizeInviteCode(inviteCode), displayName: joinName.trim() });
  };

  return (
    <div className="fg-onboard">
      <div className="fg-onboard-head">
        <div>
          <h2>👥 앱 전용 친구 그룹</h2>
          <p className="fg-muted">
            디스코드 없이 Planner 앱만으로 친구들과 계획을 인증하고, 미인증 벌금(1일 3,000원)을 정산하며, 실시간 공부 현황을 공유해요.
          </p>
        </div>
        {onCancel && (
          <button type="button" className="btn-signout" onClick={onCancel} disabled={busy}>
            돌아가기
          </button>
        )}
      </div>

      <div className="fg-onboard-grid">
        <section className="fg-card">
          <h3>✨ 새 그룹 만들기</h3>
          <p className="fg-muted">그룹을 만들면 8자리 초대 코드가 발급돼요. 친구에게 코드를 공유해 초대하세요.</p>
          <form className="fg-form" onSubmit={handleCreate}>
            <label className="fg-field">
              그룹 이름
              <input
                type="text"
                maxLength={40}
                placeholder="예: 2026 빡공방"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                disabled={busy}
              />
            </label>
            <label className="fg-field">
              내 표시 이름
              <input
                type="text"
                maxLength={30}
                placeholder="친구들에게 보일 이름"
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                disabled={busy}
              />
            </label>
            <p className="fg-muted">규칙: 새벽 5시 하루 기준 · 낮 12시 정산 마감 · 미인증 3,000원 · 휴식권 월 1회</p>
            <button type="submit" className="btn btn-login" disabled={Boolean(createErr) || busy}>
              {busy ? '처리 중…' : '그룹 만들고 초대 코드 받기'}
            </button>
          </form>
        </section>

        <section className="fg-card">
          <h3>🔑 초대 코드로 가입하기</h3>
          <p className="fg-muted">친구에게 받은 8자리 초대 코드를 입력하면 바로 그룹에 참여할 수 있어요.</p>
          <form className="fg-form" onSubmit={handleJoin}>
            <label className="fg-field">
              초대 코드 (8자리)
              <input
                type="text"
                className="fg-code-input"
                maxLength={12}
                placeholder="ABCD-2345"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                disabled={busy}
              />
            </label>
            <label className="fg-field">
              내 표시 이름
              <input
                type="text"
                maxLength={30}
                placeholder="친구들에게 보일 이름"
                value={joinName}
                onChange={(e) => setJoinName(e.target.value)}
                disabled={busy}
              />
            </label>
            <button type="submit" className="btn btn-login" disabled={Boolean(joinErr) || busy}>
              {busy ? '처리 중…' : '그룹 가입하기'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
