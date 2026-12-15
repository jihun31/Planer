import { useEffect, useState } from 'react';

// 앱 위에 뜨는 창(설정·도움말·기능 추가·펫)의 열림 상태. 설정은 어느 계정에서 열었는지(settingsUser)를 담는다.
// 계정이 바뀌면 이전 계정에서 열어 둔 창을 모두 닫는다.
export function useAppDialogs(uid) {
  const [settingsUser, setSettingsUser] = useState(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [petDialogOpen, setPetDialogOpen] = useState(false);
  useEffect(() => {
    setHelpOpen(false);
    setFeaturesOpen(false);
    setPetDialogOpen(false);
    setSettingsUser(null);
  }, [uid]);
  return { settingsUser, setSettingsUser, helpOpen, setHelpOpen, featuresOpen, setFeaturesOpen, petDialogOpen, setPetDialogOpen };
}
