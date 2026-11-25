export default {
  name:'editorial',
  schemas:['050_editorial.sql'],
  requires:['operations'],
  routes:[
    ['editorial.read','GET','/api/v2/editorial/:kind/:slug','public'],
    ['editorial.index','GET','/api/v2/editorial/:kind','public'],
    ['editorial.new','POST','/api/v2/studio/content','owner'],
    ['editorial.draft','POST','/api/v2/studio/content/:entryId/revisions','owner'],
    ['editorial.publish','POST','/api/v2/studio/content/:entryId/publish','owner'],
    ['editorial.restore','POST','/api/v2/studio/content/:entryId/restore','owner'],
    ['editorial.media','POST','/api/v2/studio/media/:mediaId/rights','owner'],
    ['editorial.preview','GET','/api/v2/studio/content/:entryId/preview','owner'],
  ],
  transitions:{
    editorial:{draft:['in_review','archived'],in_review:['draft','approved','archived'],approved:['scheduled','published','draft'],scheduled:['published','draft'],published:['archived'],archived:[]},
  },
};
