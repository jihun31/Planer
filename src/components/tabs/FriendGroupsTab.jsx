import { useRef, useState } from 'react';
import { useBaseDate } from '../../features/tonkatsu/useTonkatsu';
import { useFriendGroupDetail } from '../../features/groups/useFriendGroups';
import { displayNameError, formatLinkCode } from '../../features/groups/groupWrites.mjs';
import {
  createFriendGroup,
  joinFriendGroup,
  leaveFriendGroup,
  rotateInviteCode,
  updateMyMemberProfile,
} from '../../features/groups/groupService';
import GroupOnboarding from '../groups/GroupOnboarding';
import GroupStudyBoard from '../groups/GroupStudyBoard';
import GroupMyPlans from '../groups/GroupMyPlans';
import GroupFriendsStatus from '../groups/GroupFriendsStatus';
import GroupFineLedger from '../groups/GroupFineLedger';
import '../../styles/tonkatsu.css';

const SUB_VIEWS = [
  { id: 'board', label: '🔥 실시간 공부 현황' },
  { id: 'my', label: '✅ 내 계획 · 인증' },
  { id: 'friends', label: '👥 친구 인증' },
  { id: 'ledger', label: '💸 벌금 장부' },
];

export default function FriendGroupsTab({ user, friendGroups, learning }) {
  const uid = user.uid;
  const today = useBaseDate();
  const [subView, setSubView] = useState('board');
  const [showAddGroup, setShowAddGroup] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [confirmAction, setConfirmAction] = useState(null); // 'rotate' | 'leave' | null
  const [busy, setBusy] = useState('');
  const runningRef = useRef(false);
  const [message, setMessage] = useState(null);

  const { groups, ready: listReady, error: listError, activeGroup, selectGroup } = friendGroups;
  const detail = useFriendGroupDetail(activeGroup, Boolean(activeGroup) && !showAddGroup);

  const run = async (key, action, okText) => {
    if (runningRef.current) return false;
    runningRef.current = true;
    setBusy(key);
    setMessage(null);
    try {
      await action();
      if (okText) setMessage({ ok: true, text: okText });
      return true;
    } catch (err) {
      setMessage({ ok: false, text: err?.message || '처리하지 못했어요. 잠시 후 다시 시도해 주세요.' });
      return false;
    } finally {
      runningRef.current = false;
      setBusy('');
    }
  };

  const handleCreate = ({ groupName, displayName }) =>
    run(
      'create',
      async () => {
        const res = await createFriendGroup({
          uid,
          groupName,
          displayName,
          photoURL: user.photoURL || null,
          today,
        });
        selectGroup(res.groupId);
        setShowAddGroup(false);
      },
      '친구 그룹을 만들었어요! 초대 코드를 친구에게 공유해 보세요.'
    );

  const handleJoin = ({ inviteCode, displayName }) =>
    run(
      'join',
      async () => {
        const res = await joinFriendGroup({
          uid,
          rawInviteCode: inviteCode,
          displayName,
          photoURL: user.photoURL || null,
          today,
        });
        selectGroup(res.groupId);
        setShowAddGroup(false);
      },
      '친구 그룹에 가입했어요!'
    );

  const handleCopyInvite = async () => {
    if (!activeGroup?.inviteCode) return;
    const formatted = formatLinkCode(activeGroup.inviteCode);
    try {
      await navigator.clipboard.writeText(formatted);
      setMessage({ ok: true, text: `초대 코드(${formatted})를 복사했어요.` });
    } catch {
      setMessage({ ok: true, text: `초대 코드: ${formatted}` });
    }
  };

  if (listError) return <p role="alert">친구 그룹 목록을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</p>;
  if (!listReady) return <p role="status">친구 그룹 정보를 불러오는 중…</p>;

  if (!groups.length || showAddGroup) {
    return (
      <div className="fg">
        {message && <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'fg-ok' : 'fg-error'}>{message.text}</p>}
        <GroupOnboarding
          defaultDisplayName={user.displayName || ''}
          busy={Boolean(busy)}
          onCreate={handleCreate}
          onJoin={handleJoin}
          onCancel={groups.length ? () => setShowAddGroup(false) : null}
        />
      </div>
    );
  }

  const isOwner = activeGroup.ownerUid === uid;
  const myMember = detail.members.find((m) => (m.uid || m.id) === uid);
  const activeMemberCount = detail.members.filter((m) => m.status !== 'left').length;
  const pendingCount = detail.payments.filter((p) => p.status === 'pending').length;

  return (
    <div className="fg">
      <div className="fg-header">
        <div className="fg-header-left">
          <select
            className="fg-group-select"
            aria-label="친구 그룹 선택"
            value={activeGroup.id}
            onChange={(e) => selectGroup(e.target.value)}
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
          <span className="fg-muted">멤버 {activeMemberCount || activeGroup.memberUids?.length || 1}명</span>
          <span className="fg-invite-pill">
            초대 코드 <code>{formatLinkCode(activeGroup.inviteCode)}</code>
            <button type="button" className="fg-mini-btn" onClick={handleCopyInvite}>복사</button>
            {isOwner && (
              confirmAction === 'rotate' ? (
                <>
                  <button
                    type="button"
                    className="fg-mini-btn fg-danger"
                    disabled={Boolean(busy)}
                    onClick={() =>
                      run('rotate', () => rotateInviteCode({ groupId: activeGroup.id, oldCode: activeGroup.inviteCode, uid }), '새 초대 코드를 발급했어요.')
                        .then((ok) => ok && setConfirmAction(null))
                    }
                  >
                    재발급 확인
                  </button>
                  <button type="button" className="fg-mini-btn" disabled={Boolean(busy)} onClick={() => setConfirmAction(null)}>
                    취소
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="fg-mini-btn"
                  disabled={Boolean(busy)}
                  onClick={() => setConfirmAction('rotate')}
                >
                  재발급
                </button>
              )
            )}
          </span>
        </div>

        <div className="fg-header-right">
          <button type="button" className="fg-mini-btn" onClick={() => setShowAddGroup(true)}>
            + 그룹 만들기/가입
          </button>
          <button
            type="button"
            className="fg-mini-btn"
            onClick={() => {
              setProfileName(myMember?.displayName || user.displayName || '');
              setEditingProfile((v) => !v);
            }}
          >
            내 이름 변경
          </button>
          {confirmAction === 'leave' ? (
            <>
              <button
                type="button"
                className="fg-mini-btn fg-danger"
                disabled={Boolean(busy)}
                onClick={() =>
                  run('leave', () => leaveFriendGroup({ groupId: activeGroup.id, uid }), '그룹에서 나왔어요.')
                    .then((ok) => ok && setConfirmAction(null))
                }
              >
                탈퇴 확인
              </button>
              <button type="button" className="fg-mini-btn" disabled={Boolean(busy)} onClick={() => setConfirmAction(null)}>
                취소
              </button>
            </>
          ) : (
            <button
              type="button"
              className="fg-mini-btn fg-danger"
              disabled={Boolean(busy)}
              onClick={() => setConfirmAction('leave')}
            >
              나가기
            </button>
          )}
        </div>
      </div>

      {editingProfile && (
        <form
          className="fg-panel-bar"
          onSubmit={(e) => {
            e.preventDefault();
            if (displayNameError(profileName) || busy) return;
            run(
              'profile',
              () => updateMyMemberProfile(activeGroup.id, uid, { displayName: profileName }),
              '표시 이름을 바꿨어요.'
            ).then((ok) => ok && setEditingProfile(false));
          }}
        >
          <label className="fg-muted" htmlFor="fg-my-name">그룹 표시 이름</label>
          <input
            id="fg-my-name"
            type="text"
            className="fg-inline-input"
            maxLength={30}
            value={profileName}
            onChange={(e) => setProfileName(e.target.value)}
          />
          <button type="submit" className="btn btn-login" disabled={Boolean(displayNameError(profileName)) || Boolean(busy)}>
            저장
          </button>
          <button type="button" className="btn-signout" onClick={() => setEditingProfile(false)}>취소</button>
        </form>
      )}

      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'fg-ok' : 'fg-error'}>
          {message.text}
        </p>
      )}

      <div className="fg-subnav" role="tablist" aria-label="친구 그룹 화면">
        {SUB_VIEWS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={subView === item.id}
            className={subView === item.id ? 'tab-btn tab-active' : 'tab-btn'}
            onClick={() => setSubView(item.id)}
          >
            {item.label}
            {item.id === 'ledger' && pendingCount > 0 && ` (${pendingCount})`}
          </button>
        ))}
      </div>

      {detail.error && <p role="alert">그룹 데이터를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</p>}
      {!detail.ready && !detail.error && <p role="status">그룹 데이터를 불러오는 중…</p>}

      {detail.ready && subView === 'board' && (
        <GroupStudyBoard
          members={detail.members}
          presenceList={detail.presence}
          views={detail.views}
          today={detail.today}
          myUid={uid}
        />
      )}
      {detail.ready && subView === 'my' && (
        <GroupMyPlans
          groupId={activeGroup.id}
          uid={uid}
          detail={detail}
          learning={learning}
          run={run}
          busy={busy}
        />
      )}
      {detail.ready && subView === 'friends' && (
        <GroupFriendsStatus detail={detail} myUid={uid} />
      )}
      {detail.ready && subView === 'ledger' && (
        <GroupFineLedger
          groupId={activeGroup.id}
          fineAmount={activeGroup.fineAmount ?? 3000}
          uid={uid}
          detail={detail}
          run={run}
          busy={busy}
        />
      )}
    </div>
  );
}
