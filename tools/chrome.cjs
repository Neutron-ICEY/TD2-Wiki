'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

function launchChrome({headless = true, chromiumSandbox, audioOutput = true} = {}) {
  const options = {channel: 'chrome', headless, chromiumSandbox};
  // Keep Chromium's decoder and media clock running on hosts without an audio endpoint.
  if (!audioOutput) options.args = ['--disable-audio-output'];
  const local = process.env.LOCALAPPDATA || '';
  if (process.platform === 'win32' && /\\OpenAI\.Codex_[^\\]+\\AC\\#!sandbox\./i.test(local)) {
    // MXC already isolates the process. Chrome's nested sandbox prevents Crashpad startup.
    delete options.chromiumSandbox;
    // Packaged processes can lack the ProgramFiles variables used by Playwright.
    if (!process.env.ProgramFiles) {
      const chrome = path.join(path.parse(local).root, 'Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe');
      if (fs.existsSync(chrome)) options.executablePath = chrome;
    }
  }
  return chromium.launch(options);
}

module.exports = {launchChrome};
