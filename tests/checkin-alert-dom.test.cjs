const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{
  fixture:'tests/fixtures/checkin-alert.html',
  stubs:{'/features/discord/discordService':'tests/fixtures/discord-service-stub.mjs'},
  timeout:45000,
},async({win})=>{
  const result=await win.webContents.executeJavaScript(`(async()=>{try{
    const assert=(value,message)=>{if(!value)throw Error(message);};
    const tick=()=>new Promise(resolve=>setTimeout(resolve,60));
    const wait=async(predicate,message='UI timed out')=>{const start=Date.now();while(!predicate()){if(Date.now()-start>5000)throw Error(message);await tick();}};
    const hour=()=>document.querySelector('[aria-label="인증 알림 시"]'),minute=()=>document.querySelector('[aria-label="인증 알림 분"]');
    const leave=input=>input.dispatchEvent(new FocusEvent('focusout',{bubbles:true}));
    const saved=()=>localStorage.getItem('planer:checkin-alert:alert-user');
    const type=(input,value)=>{input.focus();const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));};
    await wait(()=>hour(),'Alert time fields did not render');
    assert(hour().value==='00'&&minute().value==='30','Default is not 00:30: '+hour().value+':'+minute().value);
    assert(hour().type==='text'&&minute().type==='text','Fields are not typed text boxes');
    type(hour(),'23');await tick();
    assert(saved()==='23:30','23 was not saved: '+saved());
    type(minute(),'5');await tick();leave(minute());await tick();
    assert(saved()==='23:05'&&minute().value==='05','Single-digit minute not padded: '+saved()+' '+minute().value);
    type(hour(),'7a');await tick();
    assert(hour().value==='7'&&saved()==='07:05','Non-digits not dropped: '+hour().value+' '+saved());
    type(hour(),'25');await tick();
    assert(saved()==='07:05','Invalid hour was saved: '+saved());
    leave(hour());await tick();
    assert(hour().value==='07','Invalid hour not reverted on blur: '+hour().value);
    const toggle=document.querySelector('.checkin-alert-setting input[type="checkbox"]');
    toggle.click();await tick();
    assert(saved()==='off'&&!hour(),'Turning off did not hide the fields');
    toggle.click();await tick();
    assert(saved()==='07:05'&&hour().value==='07','Turning back on lost the time: '+saved());
    return {default0030:true,typing:true,padding:true,invalidReverts:true,toggle:true};
  }catch(error){return {failure:String(error&&error.stack||error)};}})()`);
  if(result.failure)throw Error(result.failure);
  return result;
});
