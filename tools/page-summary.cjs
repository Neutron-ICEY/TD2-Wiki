'use strict';

// The Node preview fixtures read the candidate, including its single-argument #switch.
function expandPageSummary(article, source) {
  return article.replace(/\{\{TD2页面简介\|([\w-]+)\}\}/g, (_, id) => {
    const template = source('模板:TD2页面简介').match(/<includeonly>([\s\S]*?)<\/includeonly>/)[1];
    const entry = template.split(/\r?\n/).find(line => line.startsWith('|' + id + '='));
    if (!entry) throw Error('Missing page summary: ' + id);
    return template.replace(/\{\{#switch:\{\{\{1\|\}\}\}[\s\S]*?\}\}/, () => entry.slice(id.length + 2));
  });
}

module.exports = {expandPageSummary};
