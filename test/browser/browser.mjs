/** Starts a shared browser for Docking checks and closes it after the callback completes. */

import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

export async function withBrowser(check) {
  const browser = await chromium.launch(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
}

export async function createWorkspacePage(browser, options) {
  const page = await browser.newPage(options);
  const css = readFileSync(new URL('../../dist/browser.css', import.meta.url), 'utf8');
  const url = 'http://workspace.test/';
  await page.route(url, route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><html class="dock-theme"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}' + css + '</style><body></body></html>',
  }));
  await page.goto(url);
  return page;
}
