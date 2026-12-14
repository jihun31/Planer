import { useEffect, useRef, useState } from 'react';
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
import GroupFriendsBoard from '../groups/GroupFriendsBoard';
import GroupMyPlans from '../groups/GroupMyPlans';
import GroupFineLedger from '../groups/GroupFineLedger';
import GroupFund from '../groups/GroupFund';
import GroupMenu from '../groups/GroupMenu';
import FocusSession from '../groups/FocusSession';
import CheckInTab from './CheckInTab';
import { isFocusLive } from '../../features/groups/useFocusSessions';
import { useGroupRaid } from '../../features/groups/useGroupRaid';
import { computeQuestProgress } from '../../features/season/seasonModel.mjs';

const SUB_VIEWS = [
  { id: 'friends', label: '친구들' },
  { id: 'my', label: '내 계획' },
  { id: 'ledger', label: '벌금' },
  { id: 'focus', label: '같이 집중' },
];
const LEDGER_VIEWS = [
  { id: 'fines', label: '벌금' },
  { id: 'fund', label: '모임 통장' },
];

// focus: 앱 전체의 같이 집중 세션(useFocusSessions). focusRequest: 알림 배너에서 { groupId }로 "같이 집중" 화면을 연다.
// view: 상단 바 오른쪽에서 고른 하위 화면('friends' | 'my' | 'ledger' | 'focus'). 안 넘기면 내부 탭으로 전환(테스트 호환).
export default function FriendGroupsTab({
  user,
  friendGroups,
  learning,
  pet = null,
  focus = null,
  focusRequest = null,
  view = null,
  seasonBoard = null,
  mediaItems = [],
  tonkatsu = null,
  discordId = null,
  myGroupPlanData = {},
}) {
  const uid = user.uid;
  const today = useBaseDate();
  const [innerSubView, setInnerSubView] = useState('friends');
  const subView = view || innerSubView;
  const setSubView = setInnerSubView;
  const [ledgerView, setLedgerView] = useState('fines');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showAddGroup, setShowAddGroup] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [confirmAction, setConfirmAction] = useState(null); // 설정 메뉴 안의 확인 단계: 'rotate' | 'leave' | null
  const [busy, setBusy] = useState('');
  const runningRef = useRef(false);
  const [message, setMessage] = useState(null);

  const { groups, ready: listReady, error: listError, activeGroup, selectGroup } = friendGroups;
  const detail = useFriendGroupDetail(activeGroup, Boolean(activeGroup) && !showAddGroup);
  const raidState = useGroupRaid(activeGroup?.id, uid);

  useEffect(() => {
    if (!focusRequest) return;
    selectGroup(focusRequest.groupId);
    setInnerSubView('focus');
  }, [focusRequest, selectGroup]);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  const run = async (key, action, okText) => {
    if (runningRef.current) return false;
    runningRef.current = true;
    setBusy(key);
    setMessage(null);
    try {
      const result = await action();
      const text = typeof okText === 'function' ? okText(result) : okText;
      if (text) setMessage({ ok: true, text });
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
        return res;
      },
      (res) => `친구 그룹을 만들었어요! 초대 코드 ${formatLinkCode(res.inviteCode)}를 친구에게 공유해 보세요.`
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
      setCopied(true);
    } catch {
      setMessage({ ok: true, text: `초대 코드: ${formatted} (자동으로 복사하지 못했어요)` });
    }
  };

  // 설정 메뉴를 닫으면 메뉴 안의 확인 단계도 처음으로 돌린다.
  const setSettings = (open) => {
    setSettingsOpen(open);
    if (!open) setConfirmAction(null);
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

  // 탭 목록은 ←→·Home·End로 옮겨 다닌다.
  const onTabKeyDown = (e) => {
    const at = SUB_VIEWS.findIndex((v) => v.id === subView);
    const moves = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: SUB_VIEWS.length - 1 };
    if (!(e.key in moves)) return;
    e.preventDefault();
    const id = SUB_VIEWS[(moves[e.key] + SUB_VIEWS.length) % SUB_VIEWS.length].id;
    setSubView(id);
    e.currentTarget.querySelector(`[data-tab="${id}"]`)?.focus();
  };

  return (
    <div className="fg">
      <div className="fg-bar">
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
        <em>멤버 {activeMemberCount || activeGroup.memberUids?.length || 1}명</em>
        <span className="fg-spacer" />
        <button type="button" className="fg-btn" onClick={handleCopyInvite}>
          {copied ? '✓ 복사했어요' : '🔗 초대 코드 복사'}
        </button>
        <GroupMenu open={settingsOpen} onOpenChange={setSettings} label="⚙ 설정" ariaLabel="그룹 설정">
          <span className="fg-menu-code" role="none">
            초대 코드 <b>{formatLinkCode(activeGroup.inviteCode)}</b>
          </span>
          {isOwner && (
            confirmAction === 'rotate' ? (
              <span className="fg-menu-confirm" role="none">
                <em>지금 코드로는 더 이상 가입할 수 없게 돼요.</em>
                <span className="fg-fr">
                  <button
                    type="button"
                    role="menuitem"
                    className="fg-btn is-danger"
                    autoFocus
                    disabled={Boolean(busy)}
                    onClick={() =>
                      run('rotate', () => rotateInviteCode({ groupId: activeGroup.id, oldCode: activeGroup.inviteCode, uid }), '새 초대 코드를 발급했어요.')
                        .then((ok) => ok && setConfirmAction(null))
                    }
                  >
                    재발급 확인
                  </button>
                  <button type="button" role="menuitem" className="fg-btn" disabled={Boolean(busy)} onClick={() => setConfirmAction(null)}>
                    취소
                  </button>
                </span>
              </span>
            ) : (
              <button type="button" role="menuitem" disabled={Boolean(busy)} onClick={() => setConfirmAction('rotate')}>
                새 초대 코드 발급 <em>방장</em>
              </button>
            )
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setProfileName(myMember?.displayName || user.displayName || '');
              setEditingProfile(true);
              setSettings(false);
            }}
          >
            내 표시 이름 변경
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setSettings(false);
              setShowAddGroup(true);
            }}
          >
            ＋ 다른 그룹 만들기 · 가입
          </button>
          <hr />
          {confirmAction === 'leave' ? (
            <span className="fg-menu-confirm" role="none">
              <em>나가도 벌금 장부 기록은 남고, 초대 코드로 다시 가입할 수 있어요.</em>
              <span className="fg-fr">
                <button
                  type="button"
                  role="menuitem"
                  className="fg-btn is-danger"
                  autoFocus
                  disabled={Boolean(busy)}
                  onClick={() =>
                    run('leave', () => leaveFriendGroup({ groupId: activeGroup.id, uid }), '그룹에서 나왔어요.')
                      .then((ok) => ok && setSettings(false))
                  }
                >
                  탈퇴 확인
                </button>
                <button type="button" role="menuitem" className="fg-btn" disabled={Boolean(busy)} onClick={() => setConfirmAction(null)}>
                  취소
                </button>
              </span>
            </span>
          ) : (
            <button type="button" role="menuitem" className="is-danger" disabled={Boolean(busy)} onClick={() => setConfirmAction('leave')}>
              그룹 나가기
            </button>
          )}
        </GroupMenu>
      </div>

      {editingProfile && (
        <form
          className="fg-box fg-line fg-profile"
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
          <label className="fg-fr" htmlFor="fg-my-name">
            <em>그룹 표시 이름</em>
            <input
              id="fg-my-name"
              type="text"
              className="fg-inline-input"
              maxLength={30}
              autoFocus
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
            />
          </label>
          <span className="fg-fr">
            <button type="button" className="fg-btn" onClick={() => setEditingProfile(false)}>취소</button>
            <button type="submit" className="fg-btn is-primary" disabled={Boolean(displayNameError(profileName)) || Boolean(busy)}>
              저장
            </button>
          </span>
        </form>
      )}

      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'fg-ok' : 'fg-error'}>
          {message.text}
        </p>
      )}

      {!view && (
        <div className="fg-tabs" role="tablist" aria-label="친구 그룹 화면" onKeyDown={onTabKeyDown}>
          {SUB_VIEWS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              data-tab={item.id}
              aria-selected={subView === item.id}
              tabIndex={subView === item.id ? 0 : -1}
              onClick={() => setSubView(item.id)}
            >
              {item.label}
              {item.id === 'focus' && focus && isFocusLive(focus.byGroup[activeGroup.id], focus.now) && <i className="fs-live" aria-label="진행 중" />}
            </button>
          ))}
        </div>
      )}

      {detail.error && <p role="alert">그룹 데이터를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</p>}
      {!detail.ready && !detail.error && <p role="status">그룹 데이터를 불러오는 중…</p>}

      {detail.ready && subView === 'friends' && (
        <GroupFriendsBoard
          detail={detail}
          myUid={uid}
          groupId={activeGroup.id}
          myName={myMember?.displayName || ''}
          pet={pet}
          raidState={raidState}
        />
      )}
      {detail.ready && subView === 'my' && (
        <>
          <GroupMyPlans
            groupId={activeGroup.id}
            uid={uid}
            detail={detail}
            learning={learning}
            run={(key, action, okText) => run(key, async () => {
              const res = await action();
              if (key.startsWith('check-')) {
                raidState.dealDamage(0.5, myMember?.displayName || user.displayName || '멤버', '계획 인증').catch(() => {});
              }
              return res;
            }, okText)}
            busy={busy}
          />
          {seasonBoard?.board?.activeQuests?.length > 0 && (
            <section className="fg-box" style={{ padding: '14px 16px', display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '0.9rem' }}>👁️ 파티에 공개할 내 시즌 퀘스트</strong>
                <span className="fg-muted">{(seasonBoard.board.sharedQuestIds || []).length}개 공개 중</span>
              </div>
              <div style={{ display: 'grid', gap: 6 }}>
                {seasonBoard.board.activeQuests.map((q) => {
                  const shared = (seasonBoard.board.sharedQuestIds || []).includes(q.id);
                  const prog = computeQuestProgress(q, { blocks: learning?.blocks || [], mediaItems, season: seasonBoard.board.season });
                  return (
                    <label key={q.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', border: '1px solid var(--border)', borderRadius: 9, cursor: 'pointer', fontSize: '0.84rem', fontWeight: 600 }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input
                          type="checkbox"
                          checked={shared}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            seasonBoard.updateBoard((prev) => {
                              const set = new Set(prev.sharedQuestIds || []);
                              if (checked) set.add(q.id); else set.delete(q.id);
                              return { ...prev, sharedQuestIds: [...set] };
                            });
                          }}
                        />
                        <span>{q.emoji} {q.title}</span>
                      </span>
                      <span className="fg-muted">{prog.pct}%</span>
                    </label>
                  );
                })}
              </div>
            </section>
          )}
          {discordId && tonkatsu && (
            <section className="fg-box" style={{ padding: '14px 16px' }}>
              <CheckInTab
                uid={uid}
                tonkatsu={tonkatsu}
                discordId={discordId}
                groups={groups}
                groupsReady={listReady}
                groupDataById={myGroupPlanData}
              />
            </section>
          )}
        </>
      )}
      {detail.ready && subView === 'focus' && focus && (
        <FocusSession
          key={activeGroup.id}
          groupId={activeGroup.id}
          uid={uid}
          myName={myMember?.displayName || user.displayName || ''}
          detail={detail}
          entry={focus.byGroup[activeGroup.id]}
          focus={focus}
          run={run}
          busy={busy}
        />
      )}
      {detail.ready && subView === 'ledger' && (
        <div className="fg-seg" role="group" aria-label="벌금·모임 통장 전환">
          {LEDGER_VIEWS.map((item) => (
            <button
              key={item.id}
              type="button"
              data-ledger={item.id}
              aria-pressed={ledgerView === item.id}
              onClick={() => setLedgerView(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
      {detail.ready && subView === 'ledger' && ledgerView === 'fines' && (
        <GroupFineLedger fineAmount={activeGroup.fineAmount ?? 3000} groupId={activeGroup.id} detail={detail} run={run} busy={busy} />
      )}
      {detail.ready && subView === 'ledger' && ledgerView === 'fund' && (
        <GroupFund key={activeGroup.id} groupId={activeGroup.id} uid={uid} detail={detail} run={run} busy={busy} />
      )}
    </div>
  );
}
