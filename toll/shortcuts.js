// The link between this page and the Shortcuts app.
//   Toll Unlock  run by this page: remembers when each open app closes, starts a timer, opens the app
//   Toll Check   run whenever a listed app opens: past its closing time (or never unlocked), it opens this page
// Times are sent as yyyyMMddHHmmss in local time because Shortcuts can build and compare that as a plain number.
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
export function stamp(t) { const d = new Date(t), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; }
export function unlockLink(openApps, min, open) {
  const state = Object.fromEntries(Object.entries(openApps).map(([a, t]) => [a, stamp(t)]));
  return `shortcuts://run-shortcut?name=${encodeURIComponent('Toll Unlock')}&input=text&text=${encodeURIComponent(JSON.stringify({state, min, open}))}`;
}
// Descriptions to paste into "New Shortcut" on iOS 27.
export const texts = (site, apps) => ({
  unlock: `Receive text as input. Get a dictionary from the input. Get the value for the key "state" from that dictionary and store it with the Store Content action under the name "toll", with Global Value turned on. Get the value for the key "min" from the dictionary. If it is greater than 0, start a timer for that many minutes, then get the value for the key "open" from the dictionary and open it as a URL. Do not ask me anything and do not show the result.`,
  check: `Receive text as input. Get the stored content named "toll" with Global Value turned on. Get the value from that dictionary for the key given by the shortcut input. Make a text of the digit 0 followed by that value, and get the number from that text. Format the current date with the custom format yyyyMMddHHmmss, and get the number from it. If the first number is less than the second number, open the URL ${site}?app= followed by the shortcut input. Otherwise do nothing. Do not ask me anything.`,
  ...Object.fromEntries(Object.entries(apps).map(([k, a]) => ['app-' + k, `When the ${a.name} app is opened, run the shortcut named "Toll Check" with the text "${k}" as its input. Run without asking me.`])),
});
export function setupHTML(apps, site) {
  const T = texts(site, apps), say = k => `<p class="say">${esc(T[k])}</p><button class="link" data-a="copy" data-t="${k}">Copy</button>`, first = Object.values(apps)[0].name;
  const list = stream => Object.entries(apps).filter(([, a]) => !!a.stream === stream).map(([k, a]) => `<h3>${esc(a.name)}</h3>${say('app-' + k)}`).join('');
  return `<div class="setup"><h2 class="big">Set up Shortcuts</h2>
  <p>This is what sends you here when you open a distracting app. You only do it once.</p>
  <p class="mute">On iOS 27, tap <b>New Shortcut</b> in the Shortcuts app and paste each description below; your iPhone builds it. Then compare it with the checklist and fix anything that differs. The names Toll Unlock and Toll Check must match exactly.</p>
  <h2>1. Toll Unlock</h2>${say('unlock')}
  <details><summary>Checklist of actions</summary><ol><li>Get Dictionary from <b>Shortcut Input</b></li><li>Get Value for <b>state</b> in Dictionary</li><li>Store Content: that value, name <b>toll</b>, <b>Global Value on</b></li><li>Get Value for <b>min</b> in Dictionary (the one from action 1)</li><li>If that value is greater than <b>0</b></li><li>Start Timer for that many <b>minutes</b></li><li>Get Value for <b>open</b> in Dictionary (from action 1)</li><li>Open URLs: that value</li><li>End If</li></ol></details>
  <h2>2. Toll Check</h2>${say('check')}
  <details><summary>Checklist of actions</summary><ol><li>Get Stored Content: name <b>toll</b>, <b>Global Value on</b></li><li>Get Value for <b>Shortcut Input</b> in Stored Content</li><li>Text: <b>0</b> directly followed by Dictionary Value</li><li>Get Numbers from Text</li><li>Format Date: Current Date, Custom, <b>yyyyMMddHHmmss</b></li><li>Get Numbers from Formatted Date</li><li>If the first number is less than the second</li><li>Open URLs: <b>${esc(site)}?app=</b> followed by Shortcut Input</li><li>End If</li></ol></details>
  <h2>3. One for each app</h2><p>Make these only for the apps you want to limit. Name them anything you like.</p>
  ${list(false)}
  <details><summary>Streaming apps</summary>${list(true)}</details>
  <p class="mute">For each one, check that its trigger is switched on and that <b>Confirm Before Run</b> is off.</p>
  <h2>4. Test it</h2><p>This opens ${esc(first)} for one minute at no cost. Do it before anything else, because it also saves the first closing time.</p>
  <button class="btn" data-a="test">Run a 1-minute test</button>
  <ol class="gap"><li>${esc(first)} opens and stays open, and a timer starts.</li><li>After the timer, close ${esc(first)} and open it again. You should land here with a question.</li></ol>
  <p class="mute">The first few runs may ask for permission; choose <b>Always Allow</b>. If you're sent here straight after unlocking, check that the name <b>toll</b> and <b>Global Value</b> match in both shortcuts.</p>
  <p class="mute">An app that is already open stays open when time runs out. You'll be stopped the next time you open it. For streaming, try this: in the Clock app, set the timer's <b>When Timer Ends</b> to <b>Stop Playing</b>, which should pause the show when your minutes run out.</p></div>`;
}
