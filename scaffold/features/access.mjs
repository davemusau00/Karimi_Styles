export default {
  name:'access',
  schemas:['080_access.sql'],
  requires:['operations'],
  routes:[
    ['access.people','GET','/api/v2/studio/access','owner'],
    ['access.invite','POST','/api/v2/studio/access/invitations','owner'],
    ['access.revoke','POST','/api/v2/studio/access/:memberId/revoke','owner'],
    ['access.assigned','GET','/api/v2/studio/assigned','assigned-member'],
    ['access.myStep','PATCH','/api/v2/studio/assigned/:projectId/steps/:stepId','assigned-member'],
    ['access.retention','GET','/api/v2/studio/retention','owner'],
  ],
  transitions:{
    membership:{invited:['active','revoked'],active:['suspended','revoked'],suspended:['active','revoked'],revoked:[]},
  },
};
