import {pack,unpack} from './firebase-state.js';
const SDK_VERSION='13.4.0';
async function loadFirebase(){
 const modules=await Promise.all(['app','auth','database'].map(name=>import(`https://www.gstatic.com/firebasejs/${SDK_VERSION}/firebase-${name}.js`)));
 return Object.assign({},...modules);
}
export function createFirebaseStore({service=globalThis.Service,config=globalThis.PRESENT_FIREBASE_CONFIG||{},loadSDK=loadFirebase}={}){
 let sdk,db,auth,reference,uid='',connected=false,started=false,pending=false,value=null,phase='setup',message='',dataError='',unsubscribeData,unsubscribeConnection;
 const stateListeners=new Set(),statusListeners=new Set();
 const publicStatus=()=>({phase,message,pending,connected,uid,revision:value?.revision??null,hasData:!!value});
 function status(next,text=''){phase=next;message=text;for(const fn of statusListeners)fn(publicStatus());}
 function publish(){for(const fn of stateListeners)fn(unpack(service,value));}
 function syncStatus(){
  if(!uid)return;
  if(dataError){status('error',dataError);return;}
  if(!connected){status(value?'offline':'connecting',value?'Offline: showing the last received service. Changes are unavailable until Firebase reconnects.':'Connecting to the shared service...');return;}
  status(value?'ready':'empty',value?'Connected to Firebase. Changes are shared across devices.':'Firebase is connected. Create the shared PRÉSENT service to begin.');
 }
 function friendly(error){
  const code=String(error?.code||'');
  if(code.includes('operation-not-allowed')||code.includes('admin-restricted-operation'))return 'Enable Anonymous sign-in in Firebase Authentication, then reload this page.';
  if(code.toLowerCase().includes('permission')||String(error?.message).toLowerCase().includes('permission_denied'))return 'Firebase denied database access. Publish the supplied Realtime Database rules and enable Anonymous sign-in.';
  if(code.includes('invalid-api-key')||code.includes('invalid-app'))return 'The Firebase web configuration is incomplete or incorrect. Check firebase-config.js.';
  if(code.includes('network'))return 'Firebase could not connect. Check the internet connection and try again.';
  return error?.message||'Firebase is unavailable. Check the setup guide and try again.';
 }
 async function start(){
  if(started)return;started=true;
  const required=['apiKey','authDomain','databaseURL','projectId','appId'];
  if(!required.every(k=>typeof config[k]==='string'&&config[k].trim()&&!config[k].includes('YOUR_'))){status('setup','Paste your Firebase web configuration into firebase-config.js.');return;}
  if(globalThis.location?.protocol==='file:'){status('setup','Open this app through GitHub Pages or a local web server. Firebase modules cannot run reliably from a file:// address.');return;}
  status('connecting','Connecting to Firebase...');
  try{
   sdk=await loadSDK();const app=sdk.initializeApp(config,'present-service-manager');auth=sdk.getAuth(app);db=sdk.getDatabase(app);reference=sdk.ref(db,'presentDemo/service');
   unsubscribeConnection=sdk.onValue(sdk.ref(db,'.info/connected'),snap=>{connected=snap.val()===true;if(uid)syncStatus();});
   sdk.onAuthStateChanged(auth,async user=>{
    if(unsubscribeData){unsubscribeData();unsubscribeData=null;}uid=user?.uid||'';
    if(!user){try{await sdk.signInAnonymously(auth);}catch(e){status('error',friendly(e));}return;}
    status('connecting','Loading the shared PRÉSENT service...');
    unsubscribeData=sdk.onValue(reference,snap=>{try{const next=snap.val();dataError='';if(next!==null)unpack(service,next);value=next;if(value)publish();syncStatus();}catch(e){dataError=friendly(e);status('error',dataError);}},e=>{dataError=friendly(e);status('error',dataError);});
   },e=>status('error',friendly(e)));
  }catch(e){status('error',friendly(e));}
 }
 async function transact(mutator,initialize=false,expectedRevision){
  if(pending)throw new Error('Please wait for the current change to finish saving.');
  if(!connected||!uid||(!initialize&&phase!=='ready')||(initialize&&phase!=='empty'))throw new Error('Firebase is not ready. This change was not saved.');
  pending=true;status(phase,'Saving to Firebase...');
  try{
   const result=await sdk.runTransaction(reference,current=>{
    if(!connected||!auth.currentUser)throw new Error('Connection lost. This change was not saved.');
    if(initialize){if(current!==null)return;return pack(service,service.fresh(),0,uid,sdk.serverTimestamp());}
    if(expectedRevision!==undefined&&current?.revision!==expectedRevision)throw new Error('The shared service changed on another device. Review the latest data and confirm this replacement again.');
    const next=unpack(service,current);const answer=mutator(next);if(answer?.then)throw new Error('A service transaction must be synchronous.');
    return pack(service,next,current.revision+1,uid,sdk.serverTimestamp());
   },{applyLocally:false});
   if(!result.committed){if(initialize){value=result.snapshot.val();if(value){unpack(service,value);publish();syncStatus();return unpack(service,value);}}throw new Error('The database did not save this change. Please try again.');}
   const saved=result.snapshot.val();unpack(service,saved);value=saved;publish();return unpack(service,saved);
  }catch(e){throw new Error(friendly(e));}
  finally{pending=false;if(phase!=='error')syncStatus();else status(phase,message);}
 }
 return {start,onStatus(fn){statusListeners.add(fn);fn(publicStatus());return()=>statusListeners.delete(fn);},onState(fn){stateListeners.add(fn);if(value)fn(unpack(service,value));return()=>stateListeners.delete(fn);},getStatus:publicStatus,canWrite:()=>phase==='ready'&&connected&&!!uid&&!pending,mutate:(fn,options={})=>transact(fn,false,options.expectedRevision),initialize:()=>transact(()=>{},true)};
}
export const cloud=createFirebaseStore();
