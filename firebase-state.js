/* State envelope shared by the Firebase adapter and its tests. */
export const MAX_PAYLOAD_BYTES=800000;
export const MAX_PAYLOAD_CHARACTERS=600000;
export function cleanState(service,value){
 service.validate(value);
 return {version:1,demo:value.demo,staff:value.staff.map(p=>({id:p.id,name:p.name,role:p.role,onDuty:p.onDuty})),visits:value.visits.map(v=>({id:v.id,tableId:v.tableId,guests:v.guests,staffId:v.staffId,openedAt:v.openedAt,closedAt:v.closedAt,status:v.status,note:v.note,payment:v.payment??null,items:v.items.map(x=>({id:x.id,menuId:x.menuId,name:x.name,price:x.price,qty:x.qty,status:x.status}))})),cleaning:[...value.cleaning]};
}
export function unpack(service,envelope){
 if(!envelope||envelope.schema!==1||!Number.isSafeInteger(envelope.revision)||envelope.revision<0||typeof envelope.payload!=='string')throw new Error('The Firebase service record is not valid. Restore a valid backup after checking the project configuration.');
 return cleanState(service,JSON.parse(envelope.payload));
}
export function pack(service,state,revision,uid,updatedAt){
 const payload=JSON.stringify(cleanState(service,state));
 if(payload.length>MAX_PAYLOAD_CHARACTERS||new TextEncoder().encode(payload).length>MAX_PAYLOAD_BYTES)throw new Error('This school-demo database has reached its service-history limit. Export a backup, then start a new demonstration service. No change was saved.');
 if(!Number.isSafeInteger(revision)||revision<0)throw new Error('Invalid database revision.');
 return {schema:1,payload,revision,updatedAt,updatedBy:uid};
}
