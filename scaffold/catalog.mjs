import operations from './features/operations.mjs';
import commission from './features/commission.mjs';
import calendar from './features/calendar.mjs';
import commerce from './features/commerce.mjs';
import editorial from './features/editorial.mjs';
import creative from './features/creative.mjs';
import finance from './features/finance.mjs';
import access from './features/access.mjs';

export const features = Object.freeze([operations,commission,calendar,commerce,editorial,creative,finance,access]);
export const scopes = Object.freeze(['public','owner','client-enquiry','client-order','client-registration','provider','assigned-member']);

export const plannedRoutes = Object.freeze(features.flatMap((feature) =>
  feature.routes.map(([id,method,path,scope]) => Object.freeze({id,method,path,scope,feature:feature.name})),
));

export function canTransition(flow, from, to) {
  const feature = features.find((item) => Object.hasOwn(item.transitions,flow));
  const states = feature?.transitions[flow];
  return Boolean(states && Object.hasOwn(states,from) && states[from].includes(to));
}

const atom = /^[a-zA-Z0-9_-]{1,100}$/;
const patterns = plannedRoutes.map((definition) => ({definition,parts:definition.path.split('/')}));

export function resolveRoute(method, path) {
  const incoming = path.split('/');
  for (const {definition,parts} of patterns) {
    if (definition.method !== method || parts.length !== incoming.length) continue;
    const params = Object.create(null);
    const matched = parts.every((item,index) => {
      if (!item.startsWith(':')) return item === incoming[index];
      const value = incoming[index];
      if (!atom.test(value)) return false;
      params[item.slice(1)] = value;
      return true;
    });
    if (matched) return {definition,params};
  }
  return null;
}

/**
 * Adapter contract for implemented handlers. The host supplies route and target
 * authorization and injects only complete handlers. This adapter is unmounted.
 * Returning null lets the host keep its existing 404 for unimplemented routes.
 */
export async function dispatchExtension(request, body, {handlers,authorize}) {
  const match = resolveRoute(request.method,new URL(request.url).pathname);
  if (!match || !Object.hasOwn(handlers,match.definition.id)) return null;
  const handler = handlers[match.definition.id];
  if (typeof handler !== 'function') throw new TypeError('Committed extension handler must be a function');
  const identity = await authorize(match.definition,match.params,request);
  if (!identity || identity.scope !== match.definition.scope) return Response.json({error:'Access denied.'},{status:403,headers:{'Cache-Control':'no-store'}});
  return handler({request,body,identity,params:match.params});
}
