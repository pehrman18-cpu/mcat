// The link between this page and the Shortcuts app.
//   Toll Unlock     run by this page: saves the message in toll.txt, starts a timer, opens the app
//   Toll Instagram  (one per app) run whenever that app opens: past its closing time, or never unlocked, it opens this page
// The files in shortcuts/ are built by tools/shortcuts.py. The descriptions below make the same shortcuts by hand.
// Times are sent as yyyyMMddHHmmss in local time because Shortcuts can build and compare that as a plain number.
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
export function stamp(t) { const d = new Date(t), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; }
export function unlockLink(openApps, min, open) {
  const state = Object.fromEntries(Object.entries(openApps).map(([a, t]) => [a, stamp(t)]));
  return `shortcuts://run-shortcut?name=${encodeURIComponent('Toll Unlock')}&input=text&text=${encodeURIComponent(JSON.stringify({state, min, open}))}`;
}
export const texts = (site, apps) => ({
  install: `curl -fsSL ${site}install.sh | bash`,
  unlock: `Receive text as input. Save that text to the file toll.txt in the Shortcuts folder without asking where to save, replacing the old file. Then get a dictionary from the text and get its value for the key "min". If that is greater than 0, start a timer for that many minutes, then get the value for the key "open" from the dictionary and open it as a URL. Do not ask me anything.`,
  ...Object.fromEntries(Object.entries(apps).map(([k, a]) => ['app-' + k, `When the ${a.name} app is opened: get the file toll.txt from the Shortcuts folder, without an error if it is missing. Get text from it, then a dictionary from that text. Get the value for the key "state", which is a dictionary, and from that the value for the key "${k}". Make a text of the digit 0 followed by that value and get the number from it. Format the current date as yyyyMMddHHmmss and get the number from it. If the first number is less than the second, open the URL ${site}?app=${k}. Do not ask me anything.`])),
});
export function setupHTML(apps, site) {
  const T = texts(site, apps), say = k => `<p class="say">${esc(T[k])}</p><button class="link" data-a="copy" data-t="${k}">Copy</button>`, first = Object.values(apps)[0].name;
  return `<div class="setup"><h2 class="big">Set up Shortcuts</h2>
  <p>This is what sends you here when you open a distracting app. The shortcuts are ready-made, but iPhones only accept signed ones, so your Mac signs them first. You only do this once.</p>
  <h2>1. On your Mac</h2><ol><li>Open <b>${esc(site)}</b> in a browser there, go to this page and tap Copy.</li><li>Open the <b>Terminal</b> app, paste, and press Return.</li></ol>${say('install')}
  <p class="mute">It downloads the shortcuts, signs them with Apple's own tool and opens a Desktop folder called Scroll Toll Shortcuts. Your Mac must be signed in to iCloud.</p>
  <h2>2. Add them</h2><p>Double-click <b>Toll Unlock</b>, then <b>Toll ${esc(first)}</b>, and choose <b>Add Shortcut</b>. They should appear on your iPhone through iCloud. If they don't, AirDrop the files to it. Add other apps later the same way.</p>
  <p class="mute">Keep the names exactly as they are. "The file doesn't exist" means your iPhone has no shortcut named Toll Unlock.</p>
  <h2>3. On your iPhone</h2><ol><li>In Shortcuts, edit <b>Toll ${esc(first)}</b> and tap <b>Automation</b>.</li><li>Choose the <b>App</b> trigger, pick ${esc(first)}, and set it to run when the app <b>is opened</b>.</li><li>Turn <b>Confirm Before Run</b> off.</li></ol><p>Do the same for each app you add. Toll Unlock needs no trigger.</p>
  <h2>4. Test it</h2><p>This opens ${esc(first)} for one minute at no cost.</p>
  <button class="btn" data-a="test">Run a 1-minute test</button>
  <ol class="gap"><li>${esc(first)} opens and stays open, and a timer starts.</li><li>After the timer, close ${esc(first)} and open it again. You should land here with a question.</li></ol>
  <p class="mute">The first few runs may ask for permission; choose <b>Always Allow</b>.</p>
  <p class="mute">An app that is already open stays open when time runs out. You'll be stopped the next time you open it. For streaming, try this: in the Clock app, set the timer's <b>When Timer Ends</b> to <b>Stop Playing</b>, which should pause the show when your minutes run out.</p>
  <details><summary>No Mac? Make them by hand</summary><p>On iOS 27, tap <b>New Shortcut</b> in the Shortcuts app and paste a description; your iPhone builds it. Results can vary.</p><h3>Toll Unlock (use this exact name)</h3>${say('unlock')}
  ${Object.entries(apps).map(([k, a]) => `<h3>${esc(a.name)}</h3>${say('app-' + k)}`).join('')}</details></div>`;
}
