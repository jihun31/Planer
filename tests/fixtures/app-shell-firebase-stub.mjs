import {initializeApp} from 'firebase/app';
import {getAuth,GoogleAuthProvider} from 'firebase/auth';
import {connectFirestoreEmulator,initializeFirestore} from 'firebase/firestore';

// 실제 서버에 닿지 않도록 Firestore를 아무도 듣지 않는 주소에 붙인다(데이터는 오지 않고 화면 틀만 본다).
export const app=initializeApp({apiKey:'app-shell-test',projectId:'demo-app-shell'});
export const auth=getAuth(app);
export const googleProvider=new GoogleAuthProvider();
export const db=initializeFirestore(app,{});
connectFirestoreEmulator(db,'127.0.0.1',9);
