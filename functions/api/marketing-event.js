// Compatibility with Pages. Worker production uses the same handler.
import {handleMarketingEvent} from '../../src/marketing-event.js';
export function onRequest({request,env}) {
  return handleMarketingEvent(request,env);
}
