'use strict';
// The local antivirus may inject a script after the static file leaves the loopback server.
// Block all external traffic. Never record injected session paths or query parameters.
const blocked = new Set();

module.exports = async function offline(context, base, errors) {
  const origin = new URL(base).origin;
  await context.route(url => url.origin !== origin && !['data:', 'blob:'].includes(url.protocol), route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.resourceType() === 'script' && url.hostname.endsWith('.scr.kaspersky-labs.com')) {
      if (!blocked.has(url.origin)) console.log('Blocked injected script', url.origin);
      blocked.add(url.origin);
    } else {
      errors.push('Unexpected external ' + request.resourceType() + ' request to ' + url.origin);
    }
    return route.abort();
  });
};
