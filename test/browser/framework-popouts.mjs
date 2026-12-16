/** Verifies that framework content and live editor state survive detaching a dock panel. */

import assert from 'node:assert/strict';

export async function verifyDetachedEditor(page) {
  const errors = [];
  const popupFor = async (open) => {
    const [popup] = await Promise.all([page.waitForEvent('popup', { timeout: 5000 }), open()]);
    popup.setDefaultTimeout(5000);
    popup.on('pageerror', error => errors.push(error.message));
    return popup;
  };
  const editor = page.getByLabel('Draft', { exact: true });
  const header = page.getByLabel('Header Notes');
  await header.fill('header draft');
  await header.evaluate(el => { window.detachedHeader = el; });
  await page.locator('main').evaluate(host => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('textarea { color: var(--draft-accent); }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    host.style.setProperty('--draft-accent', 'rgb(24, 50, 72)');
    host.style.setProperty('--temporary-accent', 'red');
    host.dataset.theme = 'day';
  });
  await editor.fill('unfinished in workspace');
  await editor.evaluate(el => {
    window.originalEditor = el;
    el.setSelectionRange(2, 8, 'backward');
  });
  const popup = await popupFor(() => page.evaluate(() => dock.popoutGroup('Notes')));
  const draft = popup.getByLabel('Draft');
  assert.ok(await popup.getByLabel('Header Notes').evaluate(el => el === opener.detachedHeader && el.value === 'header draft'));
  assert.deepEqual(await draft.evaluate(el => [
    el === opener.originalEditor, document.activeElement === el, el.value, el.selectionStart, el.selectionEnd,
    el.selectionDirection, getComputedStyle(el).color, document.documentElement.dataset.theme,
  ]), [true, true, 'unfinished in workspace', 2, 8, 'backward', 'rgb(24, 50, 72)', 'day']);
  await page.locator('main').evaluate(host => {
    host.style.setProperty('--draft-accent', 'rgb(80, 160, 200)');
    host.style.removeProperty('--temporary-accent');
    host.dataset.theme = 'night';
  });
  await popup.waitForFunction(() => {
    const style = getComputedStyle(document.querySelector('textarea'));
    return style.color === 'rgb(80, 160, 200)' && !style.getPropertyValue('--temporary-accent')
      && document.documentElement.dataset.theme === 'night';
  }, undefined, { timeout: 5000 });
  const tab = popup.getByRole('tab', { name: 'Notes', exact: true });
  await tab.focus();
  await tab.press('Shift+F10');
  const dialogCommand = popup.getByRole('button', { name: 'Show panel as dialog' });
  assert.equal(await dialogCommand.evaluate(el => getComputedStyle(el).getPropertyValue('--draft-accent').trim()), 'rgb(80, 160, 200)');
  assert.equal(await page.locator(':popover-open').count(), 0);
  await popup.keyboard.press('Escape');
  assert.ok(await tab.evaluate(el => el.matches(':focus')));
  await tab.click({ button: 'right' });
  await popup.getByRole('button', { name: 'Show panel as dialog' }).click();
  const modal = popup.locator('dialog:modal');
  await modal.waitFor();
  assert.equal(await page.locator(':modal').count(), 0);
  assert.ok(await modal.getByLabel('Draft').evaluate(el => el === opener.originalEditor));
  const box = await modal.boundingBox();
  const viewport = await popup.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  assert.ok(box.width > 0 && box.height > 0 && Math.abs(2 * box.x + box.width - viewport.width) <= 2
    && Math.abs(2 * box.y + box.height - viewport.height) <= 2, 'Detached dialog should be centered');
  await draft.fill('edited in detached dialog');
  await popup.locator('textarea[data-bound="edited in detached dialog"]').waitFor();
  const menuTrigger = modal.getByRole('button', { name: 'Group actions' });
  await menuTrigger.click();
  await modal.getByRole('button', { name: 'Close dialog', exact: true }).last().waitFor();
  await popup.keyboard.press('Escape');
  assert.ok(await modal.isVisible());
  assert.equal(await popup.locator(':popover-open').count(), 0);
  await popup.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  assert.ok(await tab.evaluate(el => el.matches(':focus')));
  await draft.focus();
  await draft.evaluate(el => el.setSelectionRange(1, 6, 'forward'));
  await Promise.all([popup.waitForEvent('close'), popup.getByRole('button', { name: 'Return group to workspace' }).click()]);
  assert.deepEqual(await editor.evaluate(el => [
    el === originalEditor, el.matches(':focus'), el.value, el.selectionStart, el.selectionEnd, el.selectionDirection,
  ]), [true, true, 'edited in detached dialog', 1, 6, 'forward']);

  await page.getByRole('tab', { name: 'Notes', exact: true }).click({ button: 'right' });
  const reopened = await popupFor(() => page.getByRole('button', { name: 'Open group in new window' }).click());
  await page.evaluate(() => dock.showDialog('Notes'));
  await reopened.locator('dialog:modal').waitFor();
  await reopened.getByLabel('Draft').focus();
  await reopened.getByLabel('Draft').evaluate(el => el.setSelectionRange(3, 9, 'backward'));
  await reopened.close();
  await editor.waitFor();
  assert.equal(await page.locator(':modal').count(), 0);
  assert.equal(await editor.inputValue(), 'edited in detached dialog');
  assert.deepEqual(await editor.evaluate(el => [el.matches(':focus'), el.selectionStart, el.selectionEnd, el.selectionDirection]),
    [true, 3, 9, 'backward']);
  assert.ok(await header.evaluate(el => el === detachedHeader));
  assert.deepEqual(errors, []);
}

export async function verifyFrameworkPopout(page) {
  const lifecycle = await page.evaluate(() => window.lifecycle);
  const header = page.getByLabel('Header Notes');
  await header.evaluate(el => { window.originalHeader = el; });
  const [popup, opened] = await Promise.all([
    page.waitForEvent('popup', { timeout: 5000 }),
    page.evaluate(() => dock.popoutGroup('Notes')),
  ]);
  assert.equal(opened, 'opened');
  const errors = [];
  popup.on('pageerror', error => errors.push(error.message));
  const counter = popup.getByRole('button', { name: 'provided Notes 1' });
  assert.ok(await counter.evaluate(el => el === opener.original));
  assert.ok(await popup.getByLabel('Header Notes').evaluate(el => el === opener.originalHeader));
  await counter.click();
  await popup.getByRole('button', { name: 'provided Notes 2' }).waitFor();
  await page.evaluate(() => advanceFeed());
  await popup.getByRole('button', { name: 'provided Notes 3' }).waitFor();
  await popup.getByLabel('Header Notes').fill('second window');
  await popup.locator('input[data-bound="second window"]').waitFor();
  await popup.getByRole('tab', { name: 'Chart', exact: true }).click();
  await popup.getByRole('tab', { name: 'Notes', exact: true }).click();
  assert.equal(await popup.getByLabel('Header Notes').inputValue(), 'second window');
  await popup.getByRole('button', { name: 'Return group to workspace' }).click();
  assert.ok(await page.getByRole('button', { name: 'provided Notes 3' }).evaluate(el => el === original));
  assert.ok(await header.evaluate(el => el === originalHeader));
  assert.equal(await header.inputValue(), 'second window');
  await header.fill('per-panel selector');
  await page.getByRole('tab', { name: 'Notes', exact: true }).click({ button: 'right' });
  const reopened = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Open group in new window', exact: true }).click();
  await (await reopened).close();
  await header.waitFor();
  assert.ok(await header.evaluate(el => el === originalHeader));

  await page.getByRole('tab', { name: 'Chart', exact: true }).click();
  assert.equal(await page.evaluate(() => {
    const frame = document.createElement('iframe');
    originalHeader.parentElement.append(frame);
    const content = frame.contentWindow;
    const result = dock.popoutGroup('Chart');
    const intact = frame.contentWindow === content && original.ownerDocument === document;
    frame.remove();
    return result + '/' + intact;
  }), 'unsafe/true');
  await page.getByRole('tab', { name: 'Notes', exact: true }).click();
  const [split] = await Promise.all([
    page.waitForEvent('popup'),
    page.evaluate(() => {
      dock.floatGroup('Notes');
      dock.move('Chart', 'Notes', 'right');
      return dock.popoutGroup('Chart');
    }),
  ]);
  assert.ok(await split.getByLabel('Header Notes').evaluate(el => el === opener.originalHeader));
  assert.equal(await split.locator('[data-float-window][open]').count(), 2);
  await split.close();
  assert.ok(await header.evaluate(el => el === originalHeader));
  await page.evaluate(() => dock.dockGroup('Notes'));
  assert.deepEqual(await page.evaluate(() => window.lifecycle), lifecycle);
  const [expanded] = await Promise.all([
    page.waitForEvent('popup'),
    page.evaluate(() => dock.popoutGroup('Notes')),
  ]);
  await page.evaluate(() => dock.addPanel({ id: 'another-chart', component: 'Chart',
    position: { referencePanel: 'Notes', direction: 'center' } }));
  await expanded.locator('[data-panel="another-chart"][open]').getByText('Chart', { exact: true }).waitFor();
  await expanded.getByRole('tab', { name: 'Notes', exact: true }).click();
  assert.ok(await expanded.getByLabel('Header Notes').evaluate(el => el === opener.originalHeader));
  await expanded.close();
  await header.waitFor();
  await page.evaluate(() => dock.close('another-chart'));
  assert.deepEqual(errors, []);
}
