// Records a site event (free image, checkout opened) for the owner dashboard. Never throws.
const supa = require('./supa');
module.exports = function logEvent(name, extra = {}) {
  if (!supa.configured()) return Promise.resolve();
  return supa.insert('site_events', { name, ...extra }).catch(e => console.error('event', name, e.message));
};
