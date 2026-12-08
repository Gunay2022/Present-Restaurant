(function(g){'use strict';
const TABLES=Array.from({length:14},(_,i)=>({id:i+1,seats:i<8?2:i<12?4:6}));
const ROLES=['Server','Host / Keeper','Sommelier','Manager'];
const STATUSES=['draft','sent','preparing','ready','served','cancelled'];
const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
const clone=x=>JSON.parse(JSON.stringify(x));
const dateKey=value=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value));return ['year','month','day'].map(k=>p.find(x=>x.type===k).value).join('-');};
function check(ok,msg){if(!ok)throw new Error(msg);}
function fresh(){return {version:1,demo:false,staff:[...Array.from({length:4},(_,i)=>({id:'server-'+(i+1),name:'Server '+(i+1),role:'Server',onDuty:true})),{id:'host',name:'The Keeper',role:'Host / Keeper',onDuty:true},{id:'sommelier',name:'Sommelier',role:'Sommelier',onDuty:true},{id:'manager',name:'Service manager',role:'Manager',onDuty:true}],visits:[],cleaning:[]};}
const table=id=>TABLES.find(t=>t.id===Number(id));
const openVisit=(s,id)=>s.visits.find(v=>v.tableId===Number(id)&&v.status==='open');
const staff=(s,id)=>s.staff.find(p=>p.id===id);
const total=v=>v.items.filter(x=>x.status!=='cancelled').reduce((n,x)=>n+x.price*x.qty,0);
const elapsed=v=>Math.max(0,((v.closedAt||Date.now())-v.openedAt)/60000);
function validate(s){
 check(s&&s.version===1&&typeof s.demo==='boolean','Unsupported backup format.');
 check(Array.isArray(s.staff)&&s.staff.length>0&&s.staff.length<=100,'Backup must contain 1–100 service staff.');
 check(Array.isArray(s.visits)&&s.visits.length<=10000,'Too many visit records.');
 check(Array.isArray(s.cleaning)&&s.cleaning.every(x=>Number.isInteger(x)&&table(x))&&new Set(s.cleaning).size===s.cleaning.length,'Invalid cleaning tables.');
 const ids=new Set(),visitIds=new Set(),lineIds=new Set(),active=new Set();
 const text=(x,max)=>typeof x==='string'&&x.length>0&&x.length<=max;
 for(const p of s.staff){check(text(p.id,100)&&!ids.has(p.id)&&text(p.name,80)&&ROLES.includes(p.role)&&typeof p.onDuty==='boolean','Invalid or duplicate staff record.');ids.add(p.id);}
 for(const v of s.visits){
  check(text(v.id,100)&&!visitIds.has(v.id)&&Number.isInteger(v.tableId)&&table(v.tableId)&&Number.isInteger(v.guests)&&v.guests>0&&v.guests<=table(v.tableId).seats&&ids.has(v.staffId),'Invalid visit or table capacity.');visitIds.add(v.id);
  check(['open','paid','cancelled'].includes(v.status)&&Number.isFinite(v.openedAt)&&v.openedAt>0&&typeof v.note==='string'&&v.note.length<=500,'Invalid visit details.');
  check(Array.isArray(v.items)&&v.items.length<=300,'Invalid order items.');
  if(v.status==='open'){check(v.closedAt===null&&!active.has(v.tableId)&&!s.cleaning.includes(v.tableId),'Conflicting table occupancy.');active.add(v.tableId);check(staff(s,v.staffId).onDuty,'An occupied table must have an on-duty employee.');}
  else check(Number.isFinite(v.closedAt)&&v.closedAt>=v.openedAt,'Invalid closing time.');
  for(const x of v.items){check(text(x.id,100)&&!lineIds.has(x.id)&&text(x.menuId,100)&&text(x.name,100)&&Number.isInteger(x.price)&&x.price>=0&&x.price<=1000000&&Number.isInteger(x.qty)&&x.qty>0&&x.qty<=99&&STATUSES.includes(x.status),'Invalid item, quantity, price or status.');lineIds.add(x.id);}
  if(v.status==='paid')check(['Cash','Card'].includes(v.payment)&&total(v)>0&&v.items.every(x=>['served','cancelled'].includes(x.status)),'Paid records must contain served items and a payment method.');
  if(v.status==='cancelled')check(total(v)===0,'Cancelled visits cannot retain chargeable items.');
 }
 return s;
}
function visit(s,id){const v=s.visits.find(v=>v.id===id&&v.status==='open');check(v,'This table visit is no longer open.');return v;}
function seat(s,tableId,guests,staffId){const t=table(tableId);check(t&&!openVisit(s,t.id)&&!s.cleaning.includes(t.id),'This table is not available.');check(Number.isInteger(guests)&&guests>0&&guests<=t.seats,'Party size exceeds the table capacity.');check(staff(s,staffId)?.onDuty,'Choose an on-duty employee.');const v={id:uid(),tableId:t.id,guests,staffId,openedAt:Date.now(),closedAt:null,status:'open',note:'',payment:null,items:[]};s.visits.push(v);return v;}
function add(s,visitId,item){const v=visit(s,visitId);check(item&&Number.isInteger(item.price),'Choose a valid menu item.');let x=v.items.find(x=>x.menuId===item.id&&x.status==='draft');if(x){check(x.qty<99,'Maximum quantity is 99.');x.qty++;}else{check(v.items.length<300,'Maximum number of order lines reached.');v.items.push({id:uid(),menuId:item.id,name:item.name,price:item.price,qty:1,status:'draft'});}}
function quantity(s,visitId,lineId,delta){const v=visit(s,visitId),x=v.items.find(x=>x.id===lineId);check(x?.status==='draft','Only unsent items can be edited.');check([-1,1].includes(delta),'Invalid quantity change.');check(x.qty+delta<=99,'Maximum quantity is 99.');x.qty+=delta;if(x.qty===0)v.items=v.items.filter(z=>z.id!==x.id);}
function send(s,id){const v=visit(s,id);check(v.items.some(x=>x.status==='draft'),'No new items to send.');v.items.filter(x=>x.status==='draft').forEach(x=>x.status='sent');}
function advance(s,id,lineId){const x=visit(s,id).items.find(x=>x.id===lineId);const next={sent:'preparing',preparing:'ready',ready:'served'};check(x&&next[x.status],'This item cannot be advanced.');x.status=next[x.status];}
function cancelLine(s,id,lineId){const x=visit(s,id).items.find(x=>x.id===lineId);check(x&&x.status!=='cancelled','Item cannot be cancelled.');x.status='cancelled';}
function settle(s,id,payment){const v=visit(s,id);check(['Cash','Card'].includes(payment),'Choose Cash or Card.');check(total(v)>0,'Add a chargeable item before payment.');check(v.items.every(x=>['served','cancelled'].includes(x.status)),'Serve or cancel every item before closing the bill.');v.status='paid';v.payment=payment;v.closedAt=Math.max(Date.now(),v.openedAt);s.cleaning.push(v.tableId);return v;}
function voidVisit(s,id){const v=visit(s,id);check(total(v)===0,'Cancel the order items before cancelling this visit.');v.status='cancelled';v.closedAt=Math.max(Date.now(),v.openedAt);s.cleaning.push(v.tableId);}
function clean(s,id){check(!openVisit(s,id),'An occupied table cannot be marked clean.');s.cleaning=s.cleaning.filter(x=>x!==Number(id));}
function reassign(s,id,staffId){check(staff(s,staffId)?.onDuty,'Choose an on-duty employee.');visit(s,id).staffId=staffId;}
function setDuty(s,id,onDuty){const p=staff(s,id);check(p,'Employee not found.');check(onDuty||!s.visits.some(v=>v.status==='open'&&v.staffId===id),'Reassign this employee’s occupied tables before ending their shift.');p.onDuty=onDuty;}
function saveStaff(s,id,name,role){name=name.trim();check(name.length>0&&name.length<=80,'Enter a staff name (1–80 characters).');check(ROLES.includes(role),'Choose a service role.');if(id){check(staff(s,id),'Employee not found.');Object.assign(staff(s,id),{name,role});}else{check(s.staff.length<100,'Maximum 100 employees.');s.staff.push({id:uid(),name,role,onDuty:true});}}
function report(s,from,to){check(/^\d{4}-\d{2}-\d{2}$/.test(from)&&/^\d{4}-\d{2}-\d{2}$/.test(to)&&from<=to,'Choose a valid date range.');const inRange=v=>v.closedAt&&dateKey(v.closedAt)>=from&&dateKey(v.closedAt)<=to;const paid=s.visits.filter(v=>v.status==='paid'&&inRange(v));const covers=paid.reduce((n,v)=>n+v.guests,0),revenue=paid.reduce((n,v)=>n+total(v),0);const perTable=TABLES.map(t=>{const a=paid.filter(v=>v.tableId===t.id);return {...t,parties:a.length,covers:a.reduce((n,v)=>n+v.guests,0),revenue:a.reduce((n,v)=>n+total(v),0),minutes:a.length?a.reduce((n,v)=>n+elapsed(v),0)/a.length:0};});return {paid,parties:paid.length,covers,revenue,avgBill:paid.length?revenue/paid.length:0,avgMinutes:paid.length?paid.reduce((n,v)=>n+elapsed(v),0)/paid.length:0,tableTurns:paid.length/14,seatTurns:covers/44,cancelled:s.visits.filter(v=>v.status==='cancelled'&&inRange(v)).length,perTable};}
function demo(menu){const s=fresh();s.demo=true;const now=Date.now();for(let i=0;i<4;i++){const v=seat(s,[1,4,10,13][i],[2,2,4,5][i],s.staff[i].id);v.openedAt=now-(150-i*18)*60000;add(s,v.id,menu[i]);add(s,v.id,menu[20+i]);v.items.forEach(x=>x.status='served');settle(s,v.id,i%2?'Cash':'Card');v.closedAt=now-(65-i*13)*60000;}s.cleaning=[4];const a=seat(s,2,2,'server-1');a.openedAt=now-24*60000;add(s,a.id,menu[6]);add(s,a.id,menu[20]);send(s,a.id);a.items[1].status='ready';a.note='Demo note: lemonade without ice.';const b=seat(s,9,3,'server-2');b.openedAt=now-12*60000;add(s,b.id,menu[8]);send(s,b.id);b.items[0].status='preparing';return validate(s);}
g.Service={TABLES,ROLES,STATUSES,uid,clone,dateKey,fresh,validate,openVisit,staff,total,elapsed,seat,add,quantity,send,advance,cancelLine,settle,voidVisit,clean,reassign,setDuty,saveStaff,report,demo};
})(globalThis);
