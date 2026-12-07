// node --test desk/tests/page.test.mjs — the Desk page runs in a sandboxed frame without
// allow-forms (docs/desk.md → Where it works): the browser blocks a form's submission
// before its submit event fires.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, req } from "../../toolkit/lib/core.mjs";
import { ROLES, ADDABLE_ROLES, DEVELOPERS, abilities } from "../store.mjs";

// Requests open on Your turn, which shows only what the viewer may act on. The tests look at
// every request, so they start on Open, as a browser that picked it; TURN_FIRST keeps the default.
const TURN_FIRST = "<script>window.TURN_FIRST = true;</script>";
// Every role starts in simple mode with no choice of its own (docs/desk-page.md → Simple mode). A
// stand-in /api/me that says nothing of simple mode is a person who chose full mode, as these
// tests were written for it; one that sends simple: null (no choice, as the server does) gets the default.
const FULL_UNLESS_SAID = `<script>(() => { const p = window.platform; if (!p || typeof p.request !== "function") return; const ask = p.request.bind(p);
  p.request = async (a) => { const x = await ask(a); if (String(a?.path || "").split("?")[0] !== "/api/me" || typeof x?.body !== "string") return x;
    try { const b = JSON.parse(x.body); if (b && typeof b === "object" && !Array.isArray(b) && !("simple" in b)) return { ...x, body: JSON.stringify({ ...b, simple: false }) }; } catch {}
    return x; }; })();</script>`;
const OPEN_FIRST = `<script>try { if (!window.TURN_FIRST && !localStorage.getItem("desk-turn")) { localStorage.setItem("desk-turn", "1"); if (!localStorage.getItem("desk-reqFilter")) localStorage.setItem("desk-reqFilter", "open"); } } catch {}</script>${FULL_UNLESS_SAID}`;
const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "page.html"), "utf8");

test("nothing on the page submits a form", () => {
  const forms = page.match(/<form\b[\s\S]*?<\/form>/g) || [];
  assert.ok(forms.length > 0, "the page has its dialog forms");
  for (const f of forms)
    for (const b of f.match(/<button\b[^>]*>/g) || [])
      assert.match(b, /\btype="button"/, `${f.match(/id="([^"]+)"/)?.[1]}: ${b}`);
  assert.doesNotMatch(page, /<input\b[^>]*\btype=["']?(submit|image)\b/i);
  assert.doesNotMatch(page, /\brequestSubmit\(|\.submit\(\)|\bonsubmit\b/);
  assert.doesNotMatch(page, /addEventListener\("submit",\s*guard\(/);
});

// The Desk's look (docs/desk-page.md → The look): text sizes, corners, weights and spacing come
// from the scale. A glyph (::before, ::after, a ✕ or ‹ › button), a kit picture, an SVG label, a
// stat's numeral and the presentation's slide keep their own size.
test("the page's styles keep to the Desk's scale", () => {
  const css = page.slice(page.indexOf("<style>"), page.indexOf("</style>")).replace(/\/\*[\s\S]*?\*\//g, "");
  const own = /::(before|after)|\.kit-pic|\.ft-x \.btn|\.zoom \.gal|\.flow \.f-k|\.pact-stat \.n|#present \.(pnote|pthumb)|\.pl-step button/;
  const off = [];
  for (const block of css.split("}")) {
    const i = block.lastIndexOf("{");
    if (i < 0) continue;
    const sel = block.slice(0, i).split("{").pop().trim(), body = block.slice(i + 1);
    for (const [, p, v] of body.matchAll(/(font-size|font-weight|border-radius|padding[a-z-]*|margin[a-z-]*|(?:row-|column-)?gap)\s*:\s*([^;]+)/g)) {
      const bad = p === "font-size" ? /\d(px|rem)\b/.test(v) && !own.test(sel) || /var\(--fs-(?!(title|head|ui|meta|micro)\))/.test(v)
        : p === "font-weight" ? !/^(400|500|600|inherit|normal)(\s*!important)?$/.test(v.trim())
        : p === "border-radius" ? !own.test(sel) && v.trim().split(/\s+/).some((x) => !/^(0|50%|999px|inherit|var\(--(r-sm|radius)\))$/.test(x))
        : !/\.kit-pic/.test(sel) && v.split(/\s+/).some((x) => /^-?\d+px$/.test(x) && Math.abs(parseInt(x)) > 2 && parseInt(x) % 4);
      if (bad) off.push(`${sel} { ${p}: ${v.trim()} }`);
    }
  }
  assert.deepEqual(off, [], "a size, corner, weight or space off the scale");
});

// md()'s inline rules (docs/desk.md → Writing on the Desk), run on their own: a construct
// never lands inside another's attribute, so no person's text becomes markup.
test("markdown text never becomes an attribute or a handler", () => {
  const esc = page.match(/const esc = [^\n]+/)[0];
  const rules = page.match(/const INLINE = [\s\S]*?\n  };\n/)[0];
  const inline = new Function(`${esc}\n${rules}\nreturn inline;`)();
  const out = inline("![[x](asset:A-1)](https://a/src/onerror=alert(1)//)");
  assert.doesNotMatch(out, /<a\b/, "the link stays text after the picture");
  assert.equal((out.match(/"/g) || []).length % 2, 0);
  assert.match(out, /<img alt="\[x" data-asset="A-1" \/>/);
  assert.equal(inline('**a [b](https://x.test/"q) c** `<i>`'), '<b>a <a href="https://x.test/&quot;q" target="_blank" rel="noopener noreferrer">b</a> c</b> <code>&lt;i&gt;</code>');
  assert.equal(inline("[**b**](https://x.test)"), '<a href="https://x.test" target="_blank" rel="noopener noreferrer"><b>b</b></a>');
});

// A conversation's controls follow `may`, which the server sends with each one: a control the
// thread routes refuse for this reader is never drawn (docs/desk.md → Roles).
test("a conversation shows Reply, Answer, Mark done and Reopen only to a reader who may use them", () => {
  const mayIn = new Function(`${page.match(/const mayIn = [^\n]+/)[0]}\nreturn mayIn;`)();
  assert.deepEqual([mayIn({ may: { reply: false, resolve: true } }, "reply"), mayIn({ may: { reply: true, resolve: false } }, "resolve"), mayIn({ may: { reply: true } }, "reply")], [false, false, true]);
  const controls = { "data-send-reply": "reply", "data-send-form": "reply", "data-reopen": "reply", "data-resolve": "resolve" };
  for (const [attr, move] of Object.entries(controls)) {
    const at = [...page.matchAll(new RegExp(`${attr}="\\$\\{esc\\(th\\.id\\)\\}"`, "g"))].map((m) => m.index);
    assert.ok(at.length > 0, attr);
    // The guard opens the very template the control is in: no other backtick between them.
    for (const i of at) {
      const opened = page.slice(0, page.lastIndexOf("`", i) + 1);
      assert.ok(opened.endsWith(`mayIn(th, "${move}") ? \``), `${attr} at offset ${i} is drawn without mayIn(th, "${move}") right before it`);
    }
  }
});

test("the new option dialog sends on its close, as the page's other dialogs do", () => {
  const f = page.match(/<dialog id="option-dialog">[\s\S]*?<\/dialog>/)?.[0];
  assert.ok(f, "the page has the option-dialog");
  assert.match(f, /<button type="button" class="btn primary" data-close="ok"[^>]*>/);
  assert.match(page, /dlg\.onclose = async \(\) => \{\s*if \(dlg\.returnValue !== "ok"\) \{ resolve\(null\); return; \}\s*const own = [^\n]+\s*const note = f\.note\.value\.trim\(\), base/);
  assert.match(page, /action: "add-option"/);
  assert.match(page, /\/api\/cards\/\$\{c\.id\}\/options`/, "its own pictures go to the options route, nothing drawn");
});

// A stand-in bridge records every call; the server answers just enough for an admin's Desk
// with one shipped change, two weekly digests and two open requests, one of them waiting for
// an answer.
// /api/people as the server builds it: every role, with the default prototype_requesters.
const PEOPLE = JSON.stringify({ people: [{ email: "lead@example.com", role: "admin" }, { email: "pat@example.com", role: "pm" }],
  roles: Object.fromEntries(ROLES.map((r) => [r, abilities(r, ["designer", "pm", "admin"])])), addable: ADDABLE_ROLES });
const BRIDGE = `<script>
window.calls = [];
const change = { id: "ch1", kind: "change", title: "A new header", summary: "From PR #45.", source: { repo: "acme/widgets", pr: 45, url: "https://github.com/acme/widgets/pull/45", author: "dana" } };
const earlier = { id: "d0", kind: "digest", title: "22 Oct – 28 Oct 2026", period: "2026-W44", status: "new" };
const digest = { id: "d1", kind: "digest", title: "29 Oct – 4 Nov 2026", period: "2026-W45", status: "new" };
const requests = [
  { id: "r2", kind: "request", title: "Softer colours", status: "triage", asks: true, by: { agent: true }, origin: { channel: "slack", reporter: "Carla", url: "https://acme.slack.com/archives/C0123ABCD/p1" } },
  { id: "r3", kind: "request", title: "A wider sidebar", status: "triage", by: { agent: true }, origin: { channel: "chat", reporter: "Gita" } },
];
window.platform = { async request({ method, path, body }) {
  calls.push({ method, path, body });
  // failNext fails the next send only: the page polls with GETs every few seconds, and on a
  // slow machine a poll must not take the failure that a dialog's send is to get.
  if (window.failNext && method !== "GET") { window.failNext = false; return { status: 503, contentType: "text/plain", body: "" }; }
  const answer = path === "/api/me" ? { role: "admin", email: "lead@example.com", can: { request: true, close: true, screens: true, add: true, people: true },
      skills: [{ name: "copy", does: "Write the words", on: true }, { name: "brand", does: "Use a saved brand", on: false }] }
    : path === "/api/cards" ? { cards: [change, earlier, digest, ...requests] } : path === "/api/agenda" ? { agenda: [] }
    : path === "/api/requests" ? { card: { id: "r1" } }
    : path === "/api/product" ? { card: { id: "e1", kind: "element" } }
    : path === "/api/cards/e1" ? { card: { id: "e1", kind: "element", title: "The agent row", status: "building", wanted: { part: "The agent row", where: "", show: "" }, created_by: { email: "lead@example.com", role: "admin" } } }
    : path === "/api/cards/r1" ? { card: { id: "r1", kind: "request", title: "Bigger send button", status: "triage" } }
    : path === "/api/cards/ch1" ? { card: change }
    : path === "/api/people" ? ${PEOPLE} : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
</script>`;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

// The page in a sandboxed frame with a stand-in bridge; null (the test skipped) when this
// machine has no browser or no toolkit dependencies.
async function launch(t, bridge) {
  const browser = chromium();
  if (!browser) { t.skip("no browser here"); return null; }
  let pw;
  try { pw = req("playwright-core"); } catch (e) { if (e.code === "MODULE_NOT_FOUND") { t.skip("toolkit dependencies are not installed"); return null; } throw e; }
  Object.assign(process.env, browser.env);
  const server = createServer((r, res) => {
    res.setHeader("content-type", "text/html");
    res.end(r.url === "/desk" ? page.replace("<script>", bridge + OPEN_FIRST + "<script>")
      : `<!doctype html><iframe sandbox="allow-scripts allow-modals" src="/desk" style="width:1000px;height:700px"></iframe>`);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const chrome = await pw.chromium.launch({ executablePath: browser.executablePath, args: ["--no-sandbox", "--disable-gpu"] });
  const top = await chrome.newPage();
  await top.goto(`http://127.0.0.1:${server.address().port}/`);
  // The page writes what it shows into its address (#requests, #C-12): the frame is found by its path.
  const desk = top.frames().find((f) => new URL(f.url()).pathname === "/desk");
  const posts = (path) => desk.evaluate((p) => calls.filter((c) => c.method === "POST" && c.path === p), path);
  const settled = async (path, n, why) => { await top.waitForTimeout(300); assert.equal((await posts(path)).length, n, why); };
  return { top, desk, posts, settled, close: async () => { await chrome.close(); server.close(); } };
}

// Close is ✕, alone, in a dialog's corner, and Esc closes it too; a form with something typed in it
// asks first, both ways (desk/guidelines.html → Dialogs and forms).
test("✕ and Esc close a dialog; a form with something typed asks first", async (t) => {
  const run = await launch(t, BRIDGE);
  if (!run) return;
  const { desk, settled } = run;
  try {
    const open = (id) => desk.evaluate((i) => document.getElementById(i).open, id);
    await desk.waitForSelector("#new-request");
    // Untouched: ✕ and Esc close it at once.
    await desk.click("#new-request");
    assert.equal(await desk.getAttribute("#request-dialog .dlg-x", "aria-label"), "Close");
    // Drawn in the corner but last in the form, it never takes the first focus: typing goes to the form.
    assert.equal(await desk.evaluate(() => document.activeElement?.matches(".dlg-x")), false, "the first focus is the form's");
    await desk.click("#request-dialog .dlg-x");
    assert.equal(await open("request-dialog"), false, "✕ closes it");
    await desk.click("#new-request");
    await desk.press("#request-dialog textarea[name=problem]", "Escape");
    assert.equal(await open("request-dialog"), false, "Esc closes it");
    // Something typed: ✕ asks, as Esc does; keeping it keeps the text.
    await desk.click("#new-request");
    await desk.fill("#request-dialog textarea[name=problem]", "Half a request");
    await desk.click("#request-dialog .dlg-x");
    assert.equal(await open("confirm-dialog"), true, "✕ asks first");
    assert.match(await desk.textContent("#cf-title"), /Close without sending\?/);
    await desk.click("#confirm-dialog .dlg-x");
    assert.deepEqual([await open("confirm-dialog"), await open("request-dialog")], [false, true], "✕ on the question keeps the form");
    assert.equal(await desk.inputValue("#request-dialog textarea[name=problem]"), "Half a request");
    await desk.click("#request-dialog .dlg-x");
    await desk.locator("#confirm-dialog .actions button", { hasText: "Close it" }).click();
    // The form closes once the question has: wait for it rather than look at once (slower on CI).
    await desk.waitForFunction(() => !document.getElementById("request-dialog").open, null, { timeout: 5000 }).catch(() => {});
    assert.equal(await open("request-dialog"), false, "and closes it once confirmed");
    await settled("/api/requests", 0, "nothing is sent");
    // The confirmation dialog, through Close… on a request just filed (a draft): ✕ and Esc confirm nothing.
    await desk.click("#new-request");
    await desk.fill("#request-dialog textarea[name=problem]", "Make the send button bigger");
    await desk.locator("#rq-send", { hasText: "Create draft" }).click();
    await desk.waitForFunction(() => calls.some((c) => c.path === "/api/cards/r1"));
    await desk.click('.next [data-act="close"]');
    await desk.click("#confirm-dialog .dlg-x");
    assert.equal(await open("confirm-dialog"), false);
    await desk.click('.next [data-act="close"]');
    await desk.press("#cf-ok", "Escape");
    assert.equal(await open("confirm-dialog"), false);
    await settled("/api/cards/r1/actions", 0, "neither confirms anything");
  } finally {
    await run.close();
  }
});

test("every dialog acts once from a sandboxed frame, and only on its own button", async (t) => {
  const run = await launch(t, BRIDGE);
  if (!run) return;
  const { top, desk, posts, settled } = run;
  try {
    const dialog = (id) => ({
      open: () => desk.evaluate((i) => document.getElementById(i).open, id),
      // A dialog's own buttons; New request's split button holds its ways in a menu, not among them.
      button: (name) => desk.locator(`#${id} .actions button:not([data-start])`, { hasText: name }),
      // A close with no value keeps the last one (as Escape does in some browsers).
      close: () => desk.evaluate((i) => document.getElementById(i).close(), id),
    });

    // Requests counts the open ones; amber while one waits for an answer.
    await desk.waitForSelector('[data-tab="requests"] .count');
    assert.equal(await desk.textContent('[data-tab="requests"] .count'), "2", "the tab counts every open request");
    assert.equal(await desk.getAttribute('[data-tab="requests"] .count', "class"), "count warn", "one waits for an answer");

    // The request dialog.
    const rq = dialog("request-dialog");
    await desk.click("#new-request");
    await rq.button("Cancel").click();
    assert.equal(await rq.open(), false, "Cancel closes the dialog");
    await desk.click("#new-request");
    await rq.button("Create draft").click();
    assert.equal(await rq.open(), true, "an empty request stays open");
    await desk.fill("#request-dialog textarea[name=problem]", "Make the send button bigger");
    assert.equal(await desk.isVisible("#rq-skills"), true, "an idea offers the skills");
    assert.equal(await desk.evaluate(() => document.querySelector("#rq-skills").open), false, "the skills start folded");
    assert.equal(await desk.isVisible("#rq-skill-list"), false, "their switches hide until it is opened");
    await desk.click("#rq-skills > summary");
    assert.equal(await desk.isVisible("#rq-skill-list input[data-skill]"), true, "opened, the switches show");
    await desk.click("#request-dialog #type-choice button[data-type=bug]");
    assert.equal(await desk.isVisible("#rq-skills"), false, "a bug offers no skills");
    assert.equal(await desk.isVisible("#rq-vision"), false, "a bug asks for no picture of how it should look");
    assert.equal(await desk.isVisible("#rq-count"), false, "a bug asks for no options");
    assert.equal(await desk.isVisible("#rq-grill"), false, "a bug asks for no questions first");
    await desk.click("#request-dialog #type-choice button[data-type=idea]");
    await rq.button("Create draft").click();
    await desk.waitForFunction(() => calls.some((c) => c.path === "/api/cards/r1"));
    assert.equal(await rq.open(), false, "Send closes the dialog");
    assert.equal(await desk.getAttribute('[data-tab="requests"]', "aria-current"), "true", "a sent request opens Requests");
    const sent = await posts("/api/requests");
    assert.equal(sent.length, 1);
    assert.equal(JSON.parse(sent[0].body).problem, "Make the send button bigger");
    assert.deepEqual(JSON.parse(sent[0].body).skills, { copy: true, brand: false }, "each switch is sent as it was set");
    assert.deepEqual([JSON.parse(sent[0].body).options, JSON.parse(sent[0].body).grill], [3, false], "three options and no questions unless changed");
    await desk.click("#new-request");
    await rq.close();
    await settled("/api/requests", 1, "a close after a Send sends nothing");
    await desk.click("#new-request");
    await desk.fill("#request-dialog textarea[name=problem]", "Sent with Enter");
    await desk.press("#request-dialog input[name=screen]", "Enter");
    await desk.waitForFunction(() => calls.filter((c) => c.path === "/api/requests").length === 2);
    assert.equal(await rq.open(), false, "Enter in a field sends the request");
    await desk.click("#new-request");
    await desk.fill("#request-dialog textarea[name=problem]", "Still typing");
    await desk.evaluate(() => document.querySelector("#request-dialog input[name=screen]")
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true })));
    await settled("/api/requests", 2, "an Enter that ends a composition sends nothing");
    await rq.button("Cancel").click();
    await desk.click("#new-request");
    await desk.fill("#request-dialog textarea[name=problem]", "Kept after a failure");
    await desk.evaluate(() => { window.failNext = true; });
    await rq.button("Create draft").click();
    await desk.waitForSelector("#request-dialog[open] .toast", { state: "attached" });
    assert.equal(await desk.inputValue("#request-dialog textarea[name=problem]"), "Kept after a failure", "a failed send keeps the text");
    await rq.button("Create draft").click();
    await desk.waitForFunction(() => calls.filter((c) => c.path === "/api/requests").length === 4);
    assert.equal(await rq.open(), false, "a second Send goes through");

    // The confirmation dialog, through Close… beside the request's next step.
    const cf = dialog("confirm-dialog"), actions = "/api/cards/r1/actions";
    const closeRequest = async () => {
      assert.equal(await desk.locator('details.more [data-act="close"]').count(), 0, "Close is not under More");
      await desk.click('.next [data-act="close"]');
      assert.equal(await cf.open(), true);
    };
    await closeRequest();
    await cf.button("Cancel").click();
    await settled(actions, 0, "Cancel confirms nothing");
    await closeRequest();
    await desk.evaluate(() => { document.querySelector("#confirm-form [name=note]").value = "Kept after a failure"; window.failNext = true; });
    await cf.button("Close it").click();
    await desk.waitForSelector("#confirm-dialog[open] .toast", { state: "attached" });
    assert.equal(await desk.inputValue("#confirm-form [name=note]"), "Kept after a failure", "a failed action keeps what was typed");
    await cf.button("Close it").click();
    await desk.waitForFunction((p) => calls.filter((c) => c.method === "POST" && c.path === p).length === 2, actions);
    assert.equal(await cf.open(), false, "a second OK goes through");
    await closeRequest();
    await cf.close();
    await settled(actions, 2, "a close after an OK confirms nothing");

    // The screenshot dialog, on a shipped change.
    const sh = dialog("shots-dialog"), screens = "/api/cards/ch1/screens";
    await desk.click('[data-tab="new"]');
    assert.equal(await desk.locator('[data-card="d1"]').count(), 0, "a digest is not in Changes");
    await desk.click('[data-tab="product"]');
    await desk.click('[data-filter="productFilter:history"]');
    await desk.waitForSelector("#list [data-hist]");
    assert.equal(await desk.locator('#list [data-card="d1"]').count(), 0, "a digest is no row of History: it heads its week");
    assert.deepEqual((await desk.$$eval("#list [data-hist]", (els) => els.map((e) => e.dataset.hist))).filter((w) => ["2026-W45", "2026-W44"].includes(w)), ["2026-W45", "2026-W44"], "History lists the newest week first, a digest's week included");
    await desk.click('[data-filter="productFilter:screens"]');
    await desk.click('[data-tab="new"]');
    await desk.click('[data-card="ch1"]');
    const withPicture = async () => {
      await desk.click("[data-add-shots]");
      await desk.setInputFiles("#sh-file", { name: "shot.png", mimeType: "image/png", buffer: PNG });
      await desk.waitForSelector("#sh-thumbs img", { state: "attached" });
    };
    await desk.click("[data-add-shots]");
    await sh.button("Add").click();
    await settled(screens, 0, "Add with no picture sends nothing");
    await withPicture();
    await sh.button("Cancel").click();
    await settled(screens, 0, "Cancel sends nothing");
    await withPicture();
    await desk.evaluate(() => { window.failNext = true; });
    await sh.button("Add").click();
    await desk.waitForSelector("#shots-dialog[open] .toast", { state: "attached" });
    assert.equal(await desk.locator("#sh-thumbs img").count(), 1, "a failed Add keeps the picture");
    await sh.button("Add").click();
    await desk.waitForFunction((p) => calls.filter((c) => c.method === "POST" && c.path === p).length === 2, screens);
    await withPicture();
    await sh.close();
    await settled(screens, 2, "a close after an Add sends nothing");

    // Beside the list the list is the way back; where the list hides, an open item keeps its
    // way back on screen (the browser's Back leaves the Desk). An issue or pull request
    // number links to it.
    assert.equal(await desk.isVisible(".crumb [data-back]"), false, "beside the list, no back button");
    const frameWidth = (w) => top.evaluate((px) => { document.querySelector("iframe").style.width = px; }, w);
    await frameWidth("600px");
    await desk.waitForSelector(".crumb [data-back]", { state: "visible" }); // an open item shows its way back where the list hides
    assert.equal(await desk.getAttribute(".lead a", "href"), "https://github.com/acme/widgets/pull/45", "PR #45 links to its pull request");
    await desk.click(".crumb [data-back]");
    assert.equal(await desk.locator(".crumb").count(), 0, "Back closes the item");
    await frameWidth("1000px");

    // Every row in Changes and Requests says where it came from and who started it; its
    // links go to the source, the rest of the row opens the item.
    assert.match(await desk.textContent('.row.item:has([data-card="ch1"]) .prov'), /from: PR #45.*by: dana/);
    assert.doesNotMatch(await desk.textContent('.row.item:has([data-card="ch1"]) .prov'), /Automatic|shipped|↗/, "a change's row names its PR and author only");
    await desk.click('[data-tab="requests"]');
    const prov = '.row.item:has([data-card="r2"]) .prov';
    assert.match(await desk.textContent(prov), /from: Slack.*by: Carla/);
    assert.match(await desk.textContent('.row.item:has([data-card="r3"]) .prov'), /Chat with Design Desk.*by: Gita/, "the reporter is the author whatever the channel");
    assert.equal(await desk.getAttribute(`${prov} a`, "href"), "https://acme.slack.com/archives/C0123ABCD/p1", "the source links to the thread");
    await desk.click('.row.item:has([data-card="r2"]) .t', { force: true });
    await desk.waitForFunction(() => calls.some((c) => c.path === "/api/cards/r2"));

    // The Add to Product dialog: a screen needs Design Desk's own copy, which is off here.
    const pd = dialog("product-dialog"), product = "/api/product";
    await desk.click('[data-tab="product"]');
    await desk.click("[data-add-product]");
    assert.equal(await pd.open(), true);
    assert.equal(await desk.inputValue("#product-form [name=kind]"), "element", "without the copy, a part is the default");
    await desk.click('#kind-choice [data-kind="screen"]');
    assert.equal(await pd.button("Add").isDisabled(), true, "a screen can't be added without the copy");
    await desk.click('#kind-choice [data-kind="element"]');
    await pd.button("Add").click();
    assert.equal(await pd.open(), true, "an empty Add stays open");
    await pd.button("Cancel").click();
    await settled(product, 0, "Cancel adds nothing");
    await desk.click("[data-add-product]");
    await desk.fill("#product-dialog textarea[name=part]", "The agent row");
    await desk.evaluate(() => { window.failNext = true; });
    await pd.button("Add").click();
    await desk.waitForSelector("#product-dialog[open] .toast", { state: "attached" });
    assert.equal(await desk.inputValue("#product-dialog textarea[name=part]"), "The agent row", "a failed Add keeps the text");
    await pd.button("Add").click();
    await desk.waitForFunction(() => calls.some((c) => c.path === "/api/cards/e1"));
    assert.equal(await pd.open(), false, "a second Add goes through");
    const asked = await posts(product);
    assert.equal(asked.length, 2);
    assert.deepEqual([JSON.parse(asked[1].body).kind, JSON.parse(asked[1].body).part], ["element", "The agent row"]);
    await desk.click("[data-add-product]");
    await pd.close();
    await settled(product, 2, "a close after an Add adds nothing");

    // People: the roster with its roles, and what each role adds to the one below it.
    await desk.click('[data-tab="people"]');
    await desk.waitForSelector("table.people");
    assert.deepEqual((await desk.locator("table.people tbody tr").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim()), ["lead@example.com you Admin", "pat@example.com PM"]);
    // A row folds open to what that person did; a server that sends no activity shows that it can't, never zeros.
    await desk.click('[data-person-open="pat@example.com"]');
    assert.match(await desk.locator("tr.pact").innerText(), /can't be shown right now/);
    assert.equal(await desk.locator("tr.pact .pact-stat").count(), 0, "no counts without a record");
    await desk.click('[data-person-open="pat@example.com"]');
    assert.equal(await desk.locator("tr.pact").count(), 0, "a second click folds it");
    assert.deepEqual((await desk.locator(".roles h4").allInnerTexts()).map((t) => t.replace(/\s+/g, " ")), ["Admin your role", "Designer", "PM", "UI dev owner", "Developer", "Viewer"]);
    const panel = (i) => desk.locator(".roles .panel").nth(i).innerText();
    assert.match(await panel(0), /Everything a designer and a UI dev owner can, and:\s+See Designs[^\n]*\s+Ask Design Desk to add people to the list/, "only an admin adds people; Designs is a developer's, an admin's too");
    assert.doesNotMatch(await panel(1), /See Designs/, "a designer has no Designs in the menu");
    assert.doesNotMatch(await panel(0), /Move a request/, "moving a request between the tabs is named once, under a UI dev owner");
    assert.match(await panel(1), /Everything a PM can, and:\s+Approve designs[\s\S]*Add a decision/, "a role names the largest one below it");
    assert.doesNotMatch(await panel(1), /Move a request|Build live prototypes/, "a designer's card does not repeat a PM's");
    assert.match(await panel(2), /Everything a developer can, except Designs, and:\s+Close, reopen and delete requests\s+Approve or decide a request straight away[^\n]*\s+Build live prototypes/, "a PM moves a request along, under a designer; Designs stays a developer's");
    assert.doesNotMatch(await panel(2), /Approve designs|Choose what|Record a decision/, "approving against a decision stays a designer's");
    assert.match(await panel(3), /Everything a developer can, and:\s+Mark changes and issues For Developers handled\s+Move a request, a change or an issue to For Developers/, "a UI dev owner says what is For Developers");
    assert.match(await panel(4), /Everything a viewer can, and:\s+Vote on options[\s\S]*Start design options[\s\S]*Add a missing screen/, "a developer starts and changes, a designer decides");
    assert.doesNotMatch(await panel(4), /Approve designs|Choose what|Record a decision/);
    assert.match(await panel(4), /See Designs: ask a design's designer, mark it done/, "a developer sees Designs");
    assert.doesNotMatch(await panel(5), /Everything|Same as/, "the smallest role lists its own");

    // An admin asks Design Desk to add a person with a role; the roles to pick leave out admin.
    const pe = dialog("person-dialog");
    await desk.click("[data-add-person]");
    assert.equal(await pe.open(), true);
    assert.deepEqual(await desk.locator("#pe-roles input").evaluateAll((xs) => xs.map((x) => x.value)), ["designer", "pm", "ui-dev-owner", "developer"]);
    await pe.button("Ask Design Desk").click();
    assert.equal(await pe.open(), true, "an Ask without an email stays open");
    await desk.fill("#person-form [name=email]", "alex@example.com");
    await desk.check('#pe-roles input[value="pm"]');
    await pe.button("Ask Design Desk").click();
    await desk.waitForFunction(() => calls.filter((c) => c.path === "/api/people").length >= 2);
    assert.deepEqual((await posts("/api/people")).map((c) => JSON.parse(c.body)), [{ email: "alex@example.com", role: "pm" }]);
  } finally {
    await run.close();
  }
});

// Needs a designer (docs/desk.md): New opens on All, the filter keeps what waits for a
// designer, a seen change leaves it, and the choice survives a reload.
const LIST = `<script>
const cards = [
  { id: "c1", kind: "change", title: "A new settings page", acked: false, attention: { level: "designer", reasons: ["a new screen"] } },
  { id: "c2", kind: "change", title: "Tighter rows", acked: false, attention: { level: "fyi", reasons: ["follows the list pattern"] } },
  { id: "c3", kind: "change", title: "Seen already", acked: true, attention: { level: "designer", reasons: ["its own grey"] } },
  { id: "r1", kind: "request", title: "Calmer empty list", status: "feedback", attention: { level: "designer", reasons: ["Options are ready: pick one or ask for changes"] } },
  { id: "r2", kind: "request", title: "Bigger send button", status: "triage" },
];
window.platform = { async request({ path }) {
  const answer = path === "/api/me" ? { role: "designer", email: "d@example.com", can: { request: true } }
    : path === "/api/cards" ? { cards } : path === "/api/agenda" ? { agenda: [] } : path === "/api/people" ? ${PEOPLE} : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

// Requests open on Your turn: what the viewer may act on, here a vote not given yet.
test("Requests open on Your turn, and a vote given takes the request out of it", (t) => open(t, TURN_FIRST + LIST.replace("can: { request: true }", "can: { request: true, vote: true }"), async (desk) => {
  await desk.waitForSelector("#list .filters");
  assert.match(await desk.textContent("#list .filters .on"), /^Your turn\s*1$/, "the default, with its count");
  assert.deepEqual(await desk.$$eval("#list .row .open", (rs) => rs.map((r) => r.dataset.card)), ["r1"], "Team feedback waits for this viewer's vote");
}));
test("Your turn leaves out a request the viewer voted on", (t) => open(t, TURN_FIRST + LIST.replace("can: { request: true }", "can: { request: true, vote: true }").replace('status: "feedback",', 'status: "feedback", voted_mine: true,'), async (desk) => {
  await desk.waitForSelector("#list .filters");
  assert.deepEqual(await desk.$$eval("#list .row .open", (rs) => rs.map((r) => r.dataset.card)), []);
}));

// The page at the top level, so its browser storage survives a reload.
async function open(t, bridge, fn) {
  const browser = chromium();
  if (!browser) return t.skip("no browser here");
  let pw;
  try { pw = req("playwright-core"); } catch (e) { if (e.code === "MODULE_NOT_FOUND") return t.skip("toolkit dependencies are not installed"); throw e; }
  Object.assign(process.env, browser.env);
  const server = createServer((r, res) => { res.setHeader("content-type", "text/html"); res.end(page.replace("<script>", bridge + OPEN_FIRST + "<script>")); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const chrome = await pw.chromium.launch({ executablePath: browser.executablePath, args: ["--no-sandbox", "--disable-gpu"] });
  try {
    const desk = await chrome.newPage();
    await desk.goto(`http://127.0.0.1:${server.address().port}/`);
    await fn(desk);
  } finally {
    await chrome.close();
    server.close();
  }
}

// A viewer, with no choice saved: simple mode until they switch it off in their menu.
const VIEWER = `<script>
window.posts = [];
window.platform = { async request({ method, path, body }) {
  if (method === "POST") { posts.push({ path, body }); return { status: 200, contentType: "application/json", body: JSON.stringify(path === "/api/prefs" ? { theme: null, simple: JSON.parse(body).simple } : {}) }; }
  const answer = path === "/api/me" ? { role: "guest", email: "v@example.com", key: "v@example.com", simple: null, can: {} }
    : path === "/api/cards" ? { cards: [] } : path === "/api/agenda" ? { agenda: [] } : path === "/api/people" ? ${PEOPLE} : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("a viewer starts in simple mode; the switch in their menu shows it and keeps their choice on the Desk", (t) => open(t, VIEWER, async (desk) => {
  await desk.waitForSelector("#nav [data-tab]");
  const tabs = () => desk.$$eval("#nav [data-tab]", (xs) => xs.map((x) => x.dataset.tab));
  assert.deepEqual((await tabs()).filter((k) => ["issues", "product", "people"].includes(k)), ["product"], "Issues and People are hidden; Product stays");
  assert.equal(await desk.getAttribute("#simple", "aria-pressed"), "true", "the switch says it is on");
  assert.equal(await desk.locator("header > #simple").count(), 0, "the switch sits in the menu under the person's name");
  await desk.click("#me");
  await desk.click("#simple");
  assert.equal(await desk.getAttribute("#simple", "aria-pressed"), "false");
  assert.ok((await tabs()).includes("people"), "full mode shows them again");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/prefs"));
  assert.deepEqual(await desk.evaluate(() => posts.filter((p) => p.path === "/api/prefs").map((p) => JSON.parse(p.body))), [{ simple: false }], "saved for this person");
}));

// A save whose answer carries no simple (a stand-in server, such as the mock Desk once answered)
// keeps the choice just made: the next redraw stays in simple mode, not the role's default (#201).
const DESIGNER_BARE_PREFS = VIEWER.replace('{ theme: null, simple: JSON.parse(body).simple }', '{}').replace('role: "guest", email: "v@example.com", key: "v@example.com", simple: null', 'role: "designer", email: "d@example.com", key: "d@example.com", simple: false');

test("simple mode switched on stays on after the next redraw, whatever the save answers", (t) => open(t, DESIGNER_BARE_PREFS, async (desk) => {
  await desk.waitForSelector("#nav [data-tab]");
  const tabs = () => desk.$$eval("#nav [data-tab]", (xs) => xs.map((x) => x.dataset.tab));
  assert.ok((await tabs()).includes("people"), "a designer who chose full mode starts in it");
  await desk.click("#me");
  await desk.click("#simple");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/prefs"));
  await desk.waitForTimeout(300);
  // Anything that redraws the page: here the tab the person is on.
  await desk.click('#nav [data-tab="requests"]');
  assert.deepEqual((await tabs()).filter((k) => ["issues", "product", "people"].includes(k)), ["product"], "still simple mode");
  assert.equal(await desk.getAttribute("#simple", "aria-pressed"), "true");
}));

// LIST, and each of its cards opens.
const OPENS = LIST.replace('path === "/api/cards" ? { cards }', 'path === "/api/cards" ? { cards } : path.startsWith("/api/cards/") ? { card: cards.find((c) => c.id === path.split("/")[3]) }');

test("every tab but How it works shows its intro in the empty pane; People beside its list", (t) => open(t, OPENS, async (desk) => {
  const intro = "#detail .intro";
  await desk.waitForSelector(`${intro}[data-intro="requests"]`);
  assert.equal(await desk.locator("#banners .intro").count(), 0, "no intro under the menu");
  assert.match(await desk.textContent(intro), /Step by step/);
  assert.equal(await desk.locator(`${intro} figure.flow`).count(), 1, "the process is drawn first");
  assert.doesNotMatch(await desk.textContent(intro), /What you see here|not with your role/, "the steps of the process, never a tour of the screen");
  assert.doesNotMatch(await desk.textContent(`${intro} ol.steps`), /👍/, "an action the role may not do is left out");
  assert.match(await desk.textContent(`${intro} ol.steps li.mine`), /You can:[\s\S]*New request/, "a step the person acts in lists their buttons");
  for (const tab of ["new", "issues", "product"]) {
    await desk.click(`[data-tab="${tab}"]`);
    await desk.waitForSelector(`${intro}[data-intro="${tab}"]`);
  }
  await desk.click('[data-tab="people"]');
  await desk.waitForSelector("#detail > .guide");
  assert.equal(await desk.locator("#detail .intro").count(), 0, "People has no intro: its roles say what each may do");
  // Folding one intro folds every tab's, and it stays folded after a reload.
  await desk.click('[data-tab="requests"]');
  await desk.click(`${intro} > summary`);
  await desk.reload();
  await desk.waitForSelector(`${intro}[data-intro="requests"]`, { state: "attached" });
  assert.equal(await desk.$eval(intro, (d) => d.open), false, "a folded intro stays folded");
  await desk.click(`${intro} > summary`);
  await desk.click("#me");
  await desk.click('#help');
  assert.equal(await desk.locator(intro).count(), 0, "How it works is all intro");
  assert.equal(await desk.getAttribute("#help", "aria-current"), "true", "How it works opens from the menu under your name");
  assert.equal(await desk.locator('#detail .guide figure.flow svg[role="img"][aria-label] title').count(), 3, "How it works draws a request, an issue and a shipped change");
  assert.ok(await desk.locator("#detail .guide .process ol.steps").count() >= 4, "each process in How it works has its steps, a design's changes too");
  const guideActs = await desk.$$eval("#detail .guide .process .acts", (els) => els.map((e) => e.textContent).join(" "));
  assert.match(guideActs, /New request/, "How it works lists the buttons the person may press");
  assert.doesNotMatch(guideActs, /👍/, "and none their role may not");
  await desk.click('[data-tab="new"]');
  await desk.click("#list .row .open");
  await desk.waitForSelector("#detail .crumb", { state: "attached" });
  assert.equal(await desk.locator(intro).count(), 0, "an open item takes the pane");
}));

test("every button and label says on hover what it does or means", (t) => open(t, OPENS, async (desk) => {
  // A tooltip takes the title away: a button with no words in it keeps it as its aria-label.
  const unnamed = () => desk.$$eval("button", (els) => els.filter((e) => e.getClientRects().length && !/[\p{L}\p{N}]/u.test(e.textContent) && !e.getAttribute("aria-label")).map((e) => e.outerHTML.slice(0, 120)));
  // A list row's own button covers its card and says nothing: its labels and links say theirs.
  const bare = () => desk.$$eval("button, a.btn, summary.btn, .chip", (els) => els.filter((e) => e.getClientRects().length && !e.title && !e.dataset.tip && !e.matches(".row.item > .open")).map((e) => e.outerHTML.slice(0, 120)));
  const rowSays = () => desk.$$eval("#list .row.item > .open", (els) => els.filter((e) => e.title || e.dataset.tip).map((e) => e.outerHTML.slice(0, 120)));
  await desk.waitForSelector("#detail .intro");
  for (const tab of ["requests", "new", "issues", "product", "people"]) {
    await desk.click(`[data-tab="${tab}"]`);
    await desk.waitForSelector(tab === "people" ? "#detail > .guide" : `#detail [data-intro="${tab}"]`);
    assert.deepEqual(await bare(), [], `${tab}: everything has a title`);
    assert.deepEqual(await rowSays(), [], `${tab}: a card's own button in the list shows no line over the whole card`);
    assert.deepEqual(await unnamed(), [], `${tab}: a button with no words keeps a name`);
    if (tab === "requests") {
      await desk.click("#me");
      await desk.hover("#help");
      assert.equal(await desk.$("#tip"), null, "not at once");
      await desk.waitForSelector("#tip");
      assert.equal(await desk.textContent("#tip"), "How Design Desk works, with a picture of each flow", "the Desk's own tooltip shows after half a second");
      assert.equal(await desk.getAttribute("#help", "title"), null, "the browser's slow one does not");
      await desk.press("body", "Escape");
    }
    if (await desk.locator("#list .row .open").count()) {
      await desk.click("#list .row .open");
      await desk.waitForSelector("#detail .crumb", { state: "attached" });
      assert.deepEqual(await bare(), [], `${tab}, an open item: everything has a title`);
      assert.deepEqual(await unnamed(), [], `${tab}, an open item: a button with no words keeps a name`);
    }
  }
}));

test("Needs a designer filters Changes, Your turn filters Requests, and Changes opens on Open", (t) => open(t, LIST, async (desk) => {
  const rows = async () => { await desk.waitForSelector("#list .filters"); return desk.$$eval("#list .row .open", (rs) => rs.map((r) => r.dataset.card)); };
  // Requests leads the menu; Changes and Issues follow, then Product and People.
  await desk.waitForSelector('[data-tab="requests"][aria-current="true"]');
  assert.deepEqual(await desk.$$eval("#nav button", (bs) => bs.map((b) => b.dataset.tab)), ["requests", "new", "issues", "product", "people"], "the Desk opens on Requests");
  assert.match(await desk.textContent('[data-tab="new"]'), /^PR Changes/);
  await desk.click('[data-tab="new"]');
  assert.deepEqual(await rows(), ["c1", "c3"], "Changes opens on Open: none is handled, and the fyi change is auto handled");
  assert.match(await desk.textContent("#list .filters .on"), /^Open \d+$/, "Open carries its count");
  assert.equal(await desk.locator('[data-filter="newFilter:all"]').count(), 0, "there is no All");
  await desk.click('[data-filter="newFilter:auto"]');
  assert.deepEqual(await rows(), ["c2"], "Design Desk found nothing to look at: auto handled at once");
  await desk.click('[data-filter="newFilter:designer"]');
  assert.deepEqual(await rows(), ["c1"], "only what waits for a designer: not what you saw");
  assert.doesNotMatch(await desk.textContent("#list"), /Needs a designer:/, "the rows carry no Needs a designer chip");
  await desk.click('[data-tab="requests"]');
  assert.deepEqual(await desk.$$eval("#list .filters [data-filter]", (bs) => bs.map((b) => b.dataset.filter)), ["reqFilter:turn", "reqFilter:unread", "reqFilter:open", "reqFilter:closed"], "Requests filter by Your turn, Unread, Open and Closed");
  assert.match(await desk.textContent('[data-filter="reqFor:presentation"]'), /^For presentation/);
  await desk.click('[data-filter="reqFilter:turn"]');
  assert.deepEqual(await rows(), [], "Your turn: this viewer may neither vote nor approve");
  assert.match(await desk.textContent("#list"), /Nothing waits for you right now/);
  assert.match(await desk.textContent('[data-filter="reqFilter:turn"]'), /^Your turn$/);
  await desk.reload();
  await desk.click('[data-tab="new"]');
  assert.deepEqual(await rows(), ["c1"], "the filter you picked is kept");
}));

// A request's presentation actions sit under More, and stay there once the request is closed
// (docs/desk.md → The presentation): Add and Take off each send their call.
const CALL = `<script>
window.calls = [];
const cards = [
  { id: "C-4", kind: "request", title: "Shipped, on the call", status: "handed-off", agenda: { status: "queued", by: { email: "d@example.com" } } },
  { id: "C-5", kind: "request", title: "Shipped, not on it", status: "handed-off" },
];
window.platform = { async request({ method, path, body }) {
  calls.push({ method, path, body });
  const one = path.startsWith("/api/cards/") && cards.find((c) => c.id === decodeURIComponent(path.slice(11)));
  const answer = path === "/api/me" ? { role: "designer", email: "d@example.com", can: { queue: true } }
    : path === "/api/cards" ? { cards } : path === "/api/agenda" ? { agenda: [] } : one ? { card: one } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("a closed request keeps Add to presentation and Take off under More", (t) => open(t, CALL, async (desk) => {
  const base = desk.url().replace(/#.*$/, "");
  const more = async (id) => {
    if (!desk.url().endsWith(`#${id}`)) await desk.goto(`${base}#${id}`);
    await desk.waitForFunction((n) => document.querySelector("#detail h2 .num")?.textContent === n, id);
    await desk.waitForSelector("#detail details.more", { state: "attached" });
    await desk.evaluate(() => { document.querySelector("#detail details.more").open = true; });
  };
  const sent = (method, path) => desk.waitForFunction(([m, p]) => calls.some((c) => c.method === m && c.path === p), [method, path]);

  await more("C-5");
  await desk.click('#detail [data-act="queue"]');
  await desk.click("#cf-ok");
  await sent("POST", "/api/cards/C-5/agenda");

  await more("C-4");
  assert.match(await desk.textContent("#detail .sub"), /On the presentation/);
  assert.equal(await desk.locator('#detail [data-act="queue"]').count(), 0, "a queued request offers no second Add");
  await desk.click('#detail [data-act="unqueue"]');
  await sent("DELETE", "/api/cards/C-4/agenda");
}));

// A list draws 20 rows and 20 more as its end scrolls into view; the open item is always drawn
// (docs/desk-page.md → Lists).
const LONG = `<script>
const cards = Array.from({ length: 25 }, (_, i) => ({ id: \`C-\${i + 1}\`, kind: "change", title: \`Change \${i + 1}\`, acked: true,
  created: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(), source: { repo: "acme/widgets", pr: i + 1 } }));
window.platform = { async request({ path }) {
  const one = path.startsWith("/api/cards/") && cards.find((c) => c.id === decodeURIComponent(path.slice(11)));
  const answer = path === "/api/me" ? { role: "designer", email: "d@example.com", can: {} }
    : path === "/api/cards" ? { cards } : path === "/api/agenda" ? { agenda: [] } : one ? { card: one } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("a long list draws 20 rows, then the rest as its end scrolls into view", (t) => open(t, LONG, async (desk) => {
  const rows = () => desk.locator("#list .row.item").count();
  await desk.click('[data-tab="new"]');
  await desk.waitForSelector('.row.item:has([data-card="C-25"])');
  assert.equal(await rows(), 20, "the first page has 20 rows");
  assert.equal(await desk.locator('[data-card="C-1"]').count(), 0, "the oldest change waits for the scroll");
  await desk.locator("#list [data-list-more]").scrollIntoViewIfNeeded();
  await desk.waitForFunction(() => document.querySelectorAll("#list .row.item").length === 25);
  assert.equal(await desk.locator("#list [data-list-more]").count(), 0, "nothing is left to load");
  await desk.click('[data-tab="requests"]');
  await desk.click('[data-tab="new"]');
  await desk.waitForSelector('.row.item:has([data-card="C-25"])');
  assert.equal(await rows(), 20, "another tab starts the list again at 20");

  await desk.goto(desk.url().replace(/#.*$/, "") + "#C-1");
  await desk.reload();
  await desk.waitForSelector('#list [data-card="C-1"][aria-current="true"]');
  assert.ok(await rows() > 20, "the open item is drawn though it is past the first 20");
}));

// Every item has a number by its title; a link with it, or Go to, opens the item in its tab
// (on the presentation for #presentation/C-n while it is on it); a number in text links to that item
// (docs/desk.md → Links to an item).
const LINKS = `<script>
window.copied = [];
Object.defineProperty(navigator, "clipboard", { value: { async writeText(t) { copied.push(t); } } });
const cards = [
  { id: "C-1", kind: "change", title: "A new header", acked: true, summary: "Follows C-2; nothing to do with C-99.", source: { repo: "acme/widgets", pr: 45, url: "https://github.com/acme/widgets/pull/45" } },
  { id: "C-2", kind: "request", title: "Calmer empty list", status: "feedback" },
  { id: "C-3", kind: "request", title: "Closed one", status: "declined" },
];
window.platform = { async request({ path }) {
  const one = path.startsWith("/api/cards/") && cards.find((c) => c.id === decodeURIComponent(path.slice(11)));
  const answer = path === "/api/me" ? { role: "designer", email: "d@example.com", can: {}, link: "https://share.example.com/a/xY12" }
    : path === "/api/cards" ? { cards } : path === "/api/agenda" ? { agenda: [{ ...cards[1], agenda: { brief: "Pick one." } }] } : one ? { card: one } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("an item's number and link: shown grey by its title, copied, opened from a link, Go to or a number in text", (t) => open(t, LINKS, async (desk) => {
  const base = desk.url().replace(/#.*$/, "");
  const shown = async (tab, title) => {
    await desk.waitForFunction(([tb, ti]) => document.querySelector(`[data-tab="${tb}"]`)?.getAttribute("aria-current") === "true" && document.querySelector("#detail h2")?.textContent.startsWith(ti), [tab, title]);
    return desk.textContent("#detail h2 .num");
  };
  // The Desk opens on Requests; the change C-1 is under Changes.
  await desk.click('[data-tab="new"]');
  await desk.waitForSelector('.row.item:has([data-card="C-1"]) .num');
  assert.equal(await desk.textContent('.row.item:has([data-card="C-1"]) .num'), "C-1", "each row shows its number");

  await desk.goto(`${base}#C-3`);
  assert.equal(await shown("requests", "Closed one"), "C-3", "a link opens the item in its own tab");
  assert.match(await desk.textContent("#list .filters .on"), /Closed/, "with a filter that shows it");
  const [num, title] = await desk.$eval("#detail h2", (h) => [getComputedStyle(h.querySelector(".num")).color, getComputedStyle(h).color]);
  assert.notEqual(num, title, "the number is grey, not the title's colour");
  await desk.click("#detail h2 [data-copy-link]");
  await desk.waitForFunction(() => copied.length === 1);
  assert.deepEqual(await desk.evaluate(() => copied), ["https://share.example.com/a/xY12#C-3"]);

  await desk.fill("#goto", "c 1");
  await desk.press("#goto", "Enter");
  assert.equal(await shown("new", "A new header"), "C-1", "Go to takes the number");
  assert.equal(await desk.locator('#detail a[data-ref="C-2"]').count(), 1, "a number in text links to that item");
  assert.equal(await desk.locator('#detail a[data-ref="C-99"]').count(), 0, "a number the Desk does not have stays text");
  await desk.click('#detail a[data-ref="C-2"]');
  assert.equal(await shown("requests", "Calmer empty list"), "C-2");

  await desk.goto(`${base}#presentation/C-2`);
  await desk.reload();
  assert.equal(await shown("requests", "Calmer empty list"), "C-2", "a link to the presentation opens it there, also on a fresh load");
  assert.match(await desk.textContent("#list .subtabs .on"), /^For presentation\s*1$/, "on the presentation page, a tab of Requests");
  assert.equal(await desk.locator("#list .filters").count(), 0, "the presentation has no filter of its own");
  await desk.click("#detail h2 [data-copy-link]");
  await desk.waitForFunction(() => copied.length === 1);
  assert.deepEqual(await desk.evaluate(() => copied), ["https://share.example.com/a/xY12#presentation/C-2"]);
  await desk.setViewportSize({ width: 600, height: 800 });
  await desk.click("[data-back]");
  await desk.waitForFunction(() => document.querySelector("#detail h2")?.textContent === "Presentation");
  await desk.setViewportSize({ width: 1280, height: 720 });

  await desk.goto(`${base}#call/C-3`);
  assert.equal(await shown("requests", "Closed one"), "C-3", "an older #call link still works; an item that is not on the presentation opens in its own tab");

  await desk.fill("#goto", "https://share.example.com/a/xY12#C-99");
  await desk.press("#goto", "Enter");
  await desk.waitForFunction(() => [...document.querySelectorAll(".toast")].some((t) => /nothing numbered C-99/.test(t.textContent)));

  // The header's search: words over every item, a GitHub number, and a number the Desk has no card for.
  await desk.fill("#goto", "calmer");
  await desk.waitForSelector('#hits .hit[data-hit="C-2"]');
  await desk.press("#goto", "Enter");
  assert.equal(await shown("requests", "Calmer empty list"), "C-2", "Enter opens the first hit");
  await desk.fill("#goto", "#45");
  await desk.waitForFunction(() => /Pull request #45 on GitHub/.test(document.querySelector('#hits .hit[data-hit="C-1"]')?.textContent || ""));
  await desk.click('#hits .hit[data-hit="C-1"]');
  assert.equal(await shown("new", "A new header"), "C-1", "a GitHub pull request number finds its change");
  assert.equal(await desk.isHidden("#hits"), true, "the hits close once one opens");
}));

// The presentation (docs/desk.md → The presentation): a designer marks an item presented in
// the list and while presenting; Undo takes back one of today, never one of an earlier meeting.
const PRESENTATION = `<script>
window.calls = [];
const hour = 36e5, iso = (ms) => new Date(Date.now() - ms).toISOString();
const queued = { status: "queued", by: { email: "d@example.com" }, at: iso(2 * hour), variant: null, brief: "Pick one." };
const cards = [
  { id: "C-2", kind: "request", title: "Calmer empty list", status: "triage", agenda: queued },
  { id: "C-4", kind: "request", title: "Presented today", status: "triage", agenda: { ...queued, status: "presented", call: iso(hour), undo_until: iso(-hour) } },
  { id: "C-5", kind: "request", title: "Presented last week", status: "triage", agenda: { ...queued, status: "presented", call: iso(7 * 24 * hour), undo_until: iso(7 * 24 * hour - 2 * hour) } },
];
window.platform = { async request({ method, path, body }) {
  calls.push({ method, path, body });
  const one = path.startsWith("/api/cards/") && cards.find((c) => c.id === decodeURIComponent(path.slice(11)));
  const answer = path === "/api/me" ? { role: "designer", email: "d@example.com", can: { close: true, queue: true } }
    : path === "/api/cards" ? { cards } : path === "/api/agenda" ? { agenda: [cards[0]], presented: [cards[1], cards[2]] }
    : method === "GET" && one ? { card: one } : { card: cards[0] };
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("the presentation: mark an item presented, in the list and while presenting; Undo only for today's", (t) => open(t, PRESENTATION, async (desk) => {
  const sent = (path) => desk.evaluate((p) => calls.filter((c) => c.method === "POST" && c.path === p).map((c) => JSON.parse(c.body)), path);
  await desk.goto(desk.url().replace(/#.*$/, "") + "#presentation");
  await desk.reload();
  await desk.waitForFunction(() => document.querySelector("#detail h2")?.textContent === "Presentation");
  assert.match(await desk.textContent("#list"), /To present[\s\S]*Calmer empty list[\s\S]*Presented[\s\S]*Presented today[\s\S]*Presented last week/, "the queue, then what was presented");

  await desk.click('#detail [data-presented="C-2"]');
  await desk.waitForFunction(() => calls.some((c) => c.path === "/api/cards/C-2/presented"));
  assert.deepEqual(await sent("/api/cards/C-2/presented"), [{ presented: true }]);

  await desk.click('#list [data-card="C-4"]');
  await desk.waitForSelector('#detail [data-unpresent="C-4"]', { state: "attached" });
  await desk.evaluate(() => { document.querySelector("#detail details.more").open = true; });
  await desk.click('#detail [data-unpresent="C-4"]');
  await desk.waitForFunction(() => calls.some((c) => c.path === "/api/cards/C-4/presented"));
  assert.deepEqual(await sent("/api/cards/C-4/presented"), [{ presented: false }], "Undo sends presented: false");

  // Beside the list, the list is the way back.
  await desk.click('#list [data-card="C-5"]');
  await desk.waitForFunction(() => document.querySelector("#detail h2")?.textContent.startsWith("Presented last week"));
  assert.equal(await desk.locator("#detail [data-unpresent]").count(), 0, "no Undo for an earlier meeting's item");
  assert.equal(await desk.locator('#detail [data-act="queue"]').count(), 1, "it can go on again, once");

  await desk.click('[data-filter="reqFor:presentation"]');
  await desk.click('#detail [data-present="0"]');
  await desk.click('#present [data-presented="C-2"]');
  await desk.waitForFunction(() => calls.filter((c) => c.path === "/api/cards/C-2/presented").length === 2);
}));

// A slide (docs/desk.md → The presentation → A slide): every picture of the item in the strip,
// opening on the option picked; a comment goes on the picture on the stage.
const SLIDES = `<script>
window.calls = [];
const page = (t) => ({ contentType: "text/html", encoding: "utf8", data: "<h1>" + t + "</h1>" });
const q = (o) => ({ status: "queued", by: { email: "d@example.com" }, at: new Date().toISOString(), brief: "Pick one.", ...o });
const cards = [
  { id: "R-2", kind: "request", title: "Bigger send button", status: "feedback", request: { problem: "Too small." }, triage: { verdict: "design", cannot: ["A queue on the server."] }, agenda: q({ variant: "v2" }),
    variants: [{ id: "v1", name: "Calm", asset: "A-1", elements: [{ id: "e1", name: "Send button", change: "changed" }] }, { id: "v2", name: "Bold", asset: "A-2", elements: [{ id: "e2", name: "Offline hint", change: "new" }] }] },
  { id: "C-7", kind: "change", title: "Stopped agents", source: { pr: 11 }, agenda: q(), attention: { level: "designer", reasons: ["A new dot"] }, elements: ["E-1"],
    screens: [{ asset: "A-3", stage: "before", pair: "List" }, { asset: "A-3", stage: "after", pair: "List" }] },
  { id: "E-1", kind: "element", title: "Status dot" },
];
window.platform = { async request({ method, path, body }) {
  calls.push({ method, path, body });
  const one = path.startsWith("/api/cards/") && cards.find((c) => c.id === decodeURIComponent(path.slice(11)));
  const answer = path === "/api/me" ? { role: "designer", email: "d@example.com", can: { queue: true, comment: true } }
    : path === "/api/cards" ? { cards } : path === "/api/agenda" ? { agenda: cards.slice(0, 2), presented: [] }
    : path.startsWith("/api/assets/") ? page(path.slice(12)) : one ? { card: one } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("a slide is pictures: every option and part in the strip, a comment on the picture shown", (t) => open(t, SLIDES, async (desk) => {
  await desk.goto(desk.url().replace(/#.*$/, "") + "#presentation");
  await desk.reload();
  await desk.click('#detail [data-present="0"]');
  await desk.waitForSelector("#present .pstrip");
  assert.equal(await desk.locator("#present [data-pframe]").count(), 5, "both options and their parts, and the line of what no picture shows");
  assert.match(await desk.textContent("#present .pcap"), /^Bold/, "opens on the option the designer picked");
  await desk.click('#present [data-pframe="3"]');
  assert.match(await desk.textContent("#present .pcap"), /Offline hint/);
  await desk.fill("#pc-text", "Too grey");
  await desk.click("#present [data-pcomment]");
  await desk.waitForFunction(() => calls.some((c) => c.method === "POST" && c.path === "/api/cards/R-2/threads"));
  const sent = await desk.evaluate(() => JSON.parse(calls.find((c) => c.path === "/api/cards/R-2/threads").body));
  assert.deepEqual([sent.kind, sent.text, sent.anchor.variant, sent.anchor.label], ["comment", "Too grey", "v2", "Offline hint"]);
  await desk.click('#present [data-pstep="1"]');
  assert.match(await desk.textContent("#present .pcap"), /^Not in the pictures/, "the bar's arrow walks the item's pictures first");
  await desk.click('#present [data-pstep="1"]');
  await desk.waitForFunction(() => document.querySelector("#present .pt")?.textContent.startsWith("Stopped agents"));
  assert.equal(await desk.locator("#present [data-pframe]").count(), 3, "the before and after, and the part it changed");
}));

// A designer's Desk with an overdue change of two pictures, one with where it changed, and
// places that are in Product; and a request whose build waits for the answers to the agent's form.
const DAY = 864e5;
const BRIDGE_NEW = `<script>
window.calls = [];
const created = new Date(Date.now() - 30 * ${DAY}).toISOString();
const svg = (c, h = 3) => ({ contentType: "image/svg+xml", encoding: "utf8", data: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="' + h + '"><rect width="4" height="' + h + '" fill="' + c + '"/></svg>' });
// Two before-and-after pairs with the after picture's marks: same size, and a taller after.
const m = [{ x: 0.25, y: 0, w: 0.5, h: 0.5 }];
const pairs = { id: "ch4", kind: "change", title: "Two pairs", created, handled: created, status: "handled", source: { repo: "acme/widgets", pr: 12 },
  screens: [{ asset: "A-4", stage: "before", pair: "Same", marks: m }, { asset: "A-5", stage: "after", pair: "Same", marks: m },
    { asset: "A-6", stage: "before", pair: "Taller", marks: m }, { asset: "A-7", stage: "after", pair: "Taller", marks: m }] };
const change = { id: "ch2", kind: "change", title: "See which agents stopped", summary: "A red dot marks a stopped agent.", created, handled: null,
  source: { repo: "acme/widgets", pr: 11 }, screens: [{ asset: "A-1", caption: "The list", marks: [{ x: 0.25, y: 0, w: 0.5, h: 1 / 3 }] }, { asset: "A-2", caption: "The card" }],
  impact: { concept: "a stopped agent", places: [{ where: "Agents list", kind: "screen" }, { where: "The agent row", card: "e9", kind: "component" }, { where: "Slack alert", kind: "message" }, { where: "Agents list", kind: "message" }] },
  sections: [{ key: "what", title: "What changed", body: "- A red dot.", source: { label: "PR #11", url: "https://github.com/acme/widgets/pull/11" } },
    { key: "why", title: "Why it is like this", body: "- Owners missed stopped agents.", source: { label: "not documented" } }] };
const request = { id: "r2", kind: "request", title: "Bigger send button", status: "feedback", created, triage: { verdict: "design", reasons: [] },
  variants: [{ id: "v1", name: "Calm", asset: "A-3", version: 1, states: [{ id: "error", name: "Failed", how: "The message did not go.", part: "Send button", asset: "A-3", shot: "A-1", use: "Someone sends a message while offline.", version: 1 }] }], prototype: { state: "none" },
  threads: [{ id: "t1", kind: "asks", state: "open", step: "build", messages: [{ by: { agent: true }, at: created, text: "Two things." }],
    questions: [{ text: "Empty list?", options: ["A hint", "Nothing"], suggested: "A hint" }, { text: "Button words?", options: ["Send", "Send message"] }] }] };
window.platform = { async request({ method, path, body }) {
  calls.push({ method, path, body });
  const answer = path === "/api/me" ? { role: "designer", email: "alice@example.com", due_days: 21, can: { handle: true, build: true, comment: true, ask: true, revise: true } }
    : path === "/api/cards" ? { cards: [{ ...change, screens: 2 }, { id: "ch3", kind: "change", title: "Handled already", status: "handled", created, handled: created, attention: { level: "designer", reasons: ["a new screen"] } }, { ...request, variants: 1, threads: undefined, asks: true }, { id: "s9", kind: "screen", title: "Agents list" }, { ...pairs, screens: 4 }, { id: "e9", kind: "element", title: "Agent row" }] } : path === "/api/agenda" ? { agenda: [] }
    : path === "/api/cards/ch2" ? { card: change } : path === "/api/cards/ch4" ? { card: pairs }
    : path === "/api/assets/A-4" || path === "/api/assets/A-5" || path === "/api/assets/A-6" ? svg("white") : path === "/api/assets/A-7" ? svg("white", 6) : path === "/api/cards/r2" ? { card: request }
    : path === "/api/assets/A-1" ? svg("red") : path === "/api/assets/A-2" ? svg("blue") : path === "/api/assets/A-3" ? { contentType: "text/html", encoding: "utf8", data: "<p>Calm</p>" } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
</script>`;

test("a change shows its age and gets handled, pictures step through, the form and the build send what they show", async (t) => {
  const run = await launch(t, BRIDGE_NEW);
  if (!run) return;
  const { desk, posts } = run;
  const sent = async (path, n) => { await desk.waitForFunction(([p, k]) => calls.filter((c) => c.method === "POST" && c.path === p).length === k, [path, n]); return JSON.parse((await posts(path))[n - 1].body); };
  try {
    // An overdue change, its sources and its folded explanation.
    await desk.click('[data-tab="new"]');
    await desk.waitForSelector('[data-card="ch2"]');
    const row = '.row.item:has([data-card="ch2"])';
    assert.match(await desk.getAttribute(row, "class"), /overdue/, "a change past due_days is marked in the list");
    assert.equal(await desk.locator(`${row} .meta`).count(), 0, "a row is its title and one line: no chips");
    const rows = () => desk.$$eval("#list .row .open", (rs) => rs.map((r) => r.dataset.card));
    assert.deepEqual(await rows(), ["ch2"], "Open, the default, lists only the changes nobody marked handled");
    await desk.click('[data-filter="newFilter:handled"]');
    assert.deepEqual(await rows(), ["ch3", "ch4"], "Handled lists the rest");
    assert.doesNotMatch(await desk.getAttribute('.row.item:has([data-card="ch3"])', "class"), /overdue/, "a handled change is not overdue");
    await desk.click('[data-filter="newFilter:designer"]');
    assert.deepEqual(await rows(), [], "a handled change leaves Needs a designer");
    await desk.click('[data-filter="newFilter:open"]');
    await desk.click('[data-card="ch2"]');
    await desk.waitForSelector("[data-handle]");
    assert.equal(await desk.getAttribute(".sec-head .chip a", "href"), "https://github.com/acme/widgets/pull/11", "a section links its source");
    assert.equal(await desk.locator("details.sec").count(), 1, "the explaining section can fold, what changed cannot");
    assert.equal(await desk.locator("details.sec[open]").count(), 1, "a short explaining section shows open");
    assert.match(await desk.textContent("details.sec summary"), /Why it is like this[\s\S]*Source: not documented/);
    assert.deepEqual(await desk.$$eval(".detail .secs", (ss) => ss.map((s) => [...s.children].map((c) => c.textContent.match(/What changed|Why it is like this/)?.[0]))),
      [["What changed", "Why it is like this"]], "one grid holds the card's sections, so they stand side by side on a wide window");
    await desk.click('[data-handle="1"]');
    assert.deepEqual(await sent("/api/cards/ch2/handled", 1), { handled: true });

    // Each change is a tile; one opens in the element's dialog, its pictures in the gallery (docs/desk-page.md → Changes).
    assert.deepEqual(await desk.locator("#detail .chg-tiles .elname").allTextContents(), ["The list", "The card"]);
    await desk.click('#detail [data-chg-open="A-1"]');
    await desk.waitForSelector("#element-dialog[open] .cv-pair");
    await desk.click('#element-dialog [data-zoom="A-1"]');
    await desk.waitForSelector(".zoom figcaption");
    assert.match(await desk.textContent(".zoom figcaption"), /The list/);
    await desk.press("body", "Escape");
    await desk.waitForFunction(() => !document.querySelector(".zoom"));
    assert.equal(await desk.locator("#element-dialog[open]").count(), 1, "Escape closes the gallery, not the dialog");

    // Where the change is: outlined until the switch is off, and in the gallery too.
    const mark = '#element-dialog .shot[data-zoom="A-1"] .mark';
    assert.equal(await desk.isChecked("#element-dialog [data-outline]"), true, "outlines are on at first");
    assert.equal(await desk.isVisible(mark), true);
    assert.deepEqual(await desk.$eval(mark, (m) => [m.style.left, m.style.width]), ["25%", "50%"]);
    await desk.uncheck("#element-dialog [data-outline]");
    assert.equal(await desk.isVisible(mark), false, "unticked hides every outline");
    await desk.check("#element-dialog [data-outline]");
    await desk.click('#element-dialog [data-zoom="A-1"]');
    await desk.waitForSelector(".zoom .mark", { state: "visible" });
    await desk.press("body", "Escape");
    await desk.waitForFunction(() => !document.querySelector(".zoom"));
    await desk.click("#element-dialog [data-chg-nav=\"1\"]");
    await desk.waitForSelector('#element-dialog .shot[data-zoom="A-2"]');
    assert.equal(await desk.locator('#element-dialog .shot[data-zoom="A-2"] .mark').count(), 0, "a picture without marks has none");
    await desk.click("#element-dialog [data-el-close]");
    await desk.waitForFunction(() => !document.querySelector("#element-dialog[open]"));

    // The filters stay on one line in the list's width.
    assert.equal(new Set(await desk.$$eval("#list .filters .btn", (bs) => bs.map((b) => b.offsetTop))).size, 1, "the filters do not wrap");

    // A before picture keeps the after picture's marks only when the two are the same size.
    // ch4 is handled: it is listed under Handled.
    await desk.click('[data-filter="newFilter:handled"]');
    await desk.click('[data-card="ch4"]');
    await desk.waitForSelector('#detail [data-chg-open="Same"]');
    await desk.click('#detail [data-chg-open="Same"]');
    await desk.waitForFunction(() => document.querySelectorAll("#element-dialog figure[data-frame]").length === 0 && document.querySelector('#element-dialog [data-zoom="A-5"] img')?.naturalHeight);
    assert.deepEqual(await desk.$$eval("#element-dialog .shot", (fs) => fs.map((f) => [f.dataset.zoom, f.querySelectorAll(".mark").length])), [["A-4", 1], ["A-5", 1]], "the same size: both keep them");
    await desk.click('#element-dialog [data-chg-nav="1"]');
    await desk.waitForFunction(() => document.querySelectorAll("#element-dialog figure[data-frame]").length === 0 && document.querySelector('#element-dialog [data-zoom="A-7"] img')?.naturalHeight);
    assert.deepEqual(await desk.$$eval("#element-dialog .shot", (fs) => fs.map((f) => [f.dataset.zoom, f.querySelectorAll(".mark").length])),
      [["A-6", 0], ["A-7", 1]], "the shorter before picture loses its frames");
    assert.equal(await desk.getAttribute('#element-dialog [data-zoom="A-6"]', "data-marks"), null, "and the gallery draws none on it");
    await desk.click('#element-dialog [data-chg-nav="-1"]');
    await desk.waitForSelector('#element-dialog [data-zoom="A-4"]');
    // Until the sizes are compared, the frames stay hidden, on the card and in the gallery.
    await desk.$eval('#element-dialog [data-zoom="A-4"]', (f) => { f.dataset.frame = "A-5"; });
    assert.equal(await desk.isVisible('#element-dialog [data-zoom="A-4"] .mark'), false);
    await desk.click('#element-dialog [data-zoom="A-4"]');
    await desk.waitForSelector(".zoom img");
    assert.equal(await desk.locator(".zoom .mark").count(), 0);
    await desk.press("body", "Escape");
    await desk.waitForFunction(() => !document.querySelector(".zoom"));
    await desk.click("#element-dialog [data-el-close]");
    await desk.click('[data-filter="newFilter:open"]');
    await desk.click('[data-card="ch2"]');
    await desk.waitForSelector(".impact", { state: "attached" });

    // A place that is a screen or a part in Product opens it: by its card, or a screen or
    // component place by its name.
    assert.deepEqual(await desk.$$eval(".impact li", (ls) => ls.map((l) => l.querySelector(".link")?.dataset.card || null)), ["s9", "e9", null, null], "a message named like a screen does not open it");

    // The agent's form: one answer and one left to it, then all left to it.
    await desk.click('[data-tab="requests"]');
    await desk.click('[data-card="r2"]');
    await desk.waitForSelector("#form-t1");
    assert.equal(await desk.locator(".detail .secs").count(), 0, "a card without sections has no section grid");
    await desk.check('#form-t1 input[name="q-t1-0"][value="Nothing"]');
    await desk.fill('#form-t1 fieldset[data-q="0"] [data-q-note]', "Keep it calm.");
    await desk.click('[data-send-form="t1"]');
    assert.deepEqual(await sent("/api/threads/t1/answers", 1), { answers: [{ choice: "Nothing", note: "Keep it calm." }, { choice: null, note: "" }] });
    await desk.waitForSelector('[data-skip-form="t1"]');
    await desk.click('[data-skip-form="t1"]');
    assert.deepEqual(await sent("/api/threads/t1/answers", 2), { answers: [{ choice: null, note: "" }, { choice: null, note: "" }] });

    // Every state of a part: under All elements, an option drawn before it listed elements shows
    // the part its states draw; it opens in a dialog with each state, a picture of the part alone
    // with the use case it covers, and which option it is of.
    const cf = (name) => desk.locator("#confirm-dialog .actions button", { hasText: name });
    assert.equal(await desk.locator('#detail [data-act="states"]').count(), 0, "the card has no Draw every state");
    assert.match(await desk.textContent("#detail .elements"), /All elements[\s\S]*Send button[\s\S]*1 state/);
    // A tile keeps white space around its picture, inside the same 192 px.
    assert.deepEqual(await desk.$eval('#detail [data-el="part-send-button"] .elpic', (e) => { const c = getComputedStyle(e); return [c.paddingTop, c.paddingLeft, e.getBoundingClientRect().height]; }), ["12px", "12px", 192], "a tile pads its picture");
    await desk.click('#detail [data-el="part-send-button"]');
    await desk.waitForSelector("#element-dialog[open] .catalog", { state: "attached" });
    assert.match(await desk.textContent("#element-dialog"), /Send button[\s\S]*Calm · version 1[\s\S]*Failed[\s\S]*The message did not go\.[\s\S]*Use case it covers[\s\S]*Someone sends a message while offline\./);
    assert.equal(await desk.getAttribute('#element-dialog .catalog [data-el-pick="error"] img', "data-asset"), "A-1");
    await desk.click("#element-dialog [data-el-close]");
    await desk.waitForSelector('.vtabs [data-act="workspace"]');
    await desk.click('.vtabs [data-act="workspace"]');
    await desk.click('[data-ws-menu="states"]');
    await desk.click('[data-ws-state="error"]');
    assert.match(await desk.textContent("#ws-sub"), /State[\s\S]*1 of 1[\s\S]*Send button ·[\s\S]*Failed/, "the arrows and the count stand before the state's name");
    assert.match(await desk.textContent("#ws-context"), /Failed[\s\S]*The message did not go\./, "the state's use stands above the design");
    await desk.click('[data-ws-step="1"]');
    await desk.waitForFunction(() => /As designed/.test(document.querySelector("#ws-sub")?.textContent || "")).catch(() => {});
    assert.match(await desk.textContent("#ws-sub"), /As designed/, "the step goes back round to the option");
    await desk.click("[data-ws-close]");

    // Build opens the final check of the only option: it builds exactly the version it
    // shows, and asks first unless the designer unticks it.
    await desk.click('[data-act="build"]');
    await desk.waitForSelector("[data-ws-build]");
    assert.match(await desk.textContent("#ws-top"), /Final check: Calm goes live[\s\S]*version 1/);
    assert.equal(await desk.isChecked("#ws-ask-first"), true, "Ask me first is ticked");
    await desk.click("[data-ws-build]");
    assert.deepEqual(await sent("/api/cards/r2/actions", 1), { action: "build", note: "v1", variant: "v1", version: 1, states: { error: 1 }, ask_first: true });
    await desk.waitForSelector('[data-act="build"]');
    assert.equal(await desk.isVisible("#workspace"), false, "the check closes once it is sent");
    await desk.click('[data-act="build"]');
    await desk.uncheck("#ws-ask-first");
    await desk.click('[data-ws-state="error"]');
    assert.equal(await desk.isChecked("#ws-ask-first"), false, "a step to a state keeps the unticked box");
    await desk.click("[data-ws-build]");
    assert.equal((await sent("/api/cards/r2/actions", 2)).ask_first, false);

    // An option against a decision in force goes live only knowingly: Build it live asks first,
    // refuses an unticked box, and sends the confirmation (docs/desk.md → Decisions → The check).
    await desk.evaluate(() => { request.conflicts = [{ decision: "D-9", why: "The button shouts.", status: "active", text: "Buttons stay quiet", variant: "v1" }]; });
    await desk.click('[data-card="r2"]');
    await desk.waitForSelector('#detail .against');
    await desk.click('[data-act="build"]');
    await desk.waitForSelector("[data-ws-build]");
    await desk.click("[data-ws-build]");
    await desk.waitForSelector("#confirm-dialog[open]");
    assert.match(await desk.textContent("#confirm-dialog"), /Calm goes against D-9/);
    await cf("Build it live").click();
    await desk.waitForSelector("#confirm-dialog[open] .toast", { state: "attached" });
    assert.equal(await desk.evaluate(() => calls.filter((c) => c.method === "POST" && c.path === "/api/cards/r2/actions").length), 2, "nothing goes while the box is unticked");
    await desk.check("#confirm-form [name=check]");
    await cf("Build it live").click();
    assert.equal((await sent("/api/cards/r2/actions", 3)).overrule, true);
  } finally {
    await run.close();
  }
});

// A request's page: what was asked, with the pictures a person pasted, boxed apart from
// what Design Desk made; a link to an issue shows its preview on hover, on its row too.
// A request with a note on an element, a change citing it, and decisions in force and revoked.
const PEEKS = `<script>
const cards = [
  { id: "C-1", kind: "change", title: "A new header", acked: true, summary: "Follows C-2 and D-1.", source: { repo: "acme/widgets", pr: 45 } },
  { id: "C-2", kind: "request", title: "Calmer empty list", status: "feedback", summary: "The list is too loud.", request: { problem: "Too loud. It uses the brightest colour of the product and a big illustration, so people who have nothing to do yet think something broke. Two of them said so in last week's interviews, and support hears it every month. We would like it calm, small and plain, with one quiet line on what comes next." },
    research: { summary: "The empty list was drawn in 2024 for the launch. It uses the brightest colour of the product and a big illustration, so people who have nothing to do yet think something broke. Two of them said so in last week's interviews, and support hears it every month. We would like it calm, small and plain, with one quiet line on what comes next.", links: [] },
    variants: [{ id: "v1", name: "Quiet", asset: "A-1", version: 1 }],
    threads: [{ id: "t1", card: "C-2", kind: "comment", state: "open", anchor: { variant: "v1", selector: "#kit", text: "Kit <\\/script> update", label: "Text" },
      messages: [{ by: { name: "Pat" }, at: "2026-11-01T10:00:00Z", text: "Too bright here." }] }] },
];
const decisions = [{ id: "D-1", text: "Search sits in the header", status: "active", side: "design", at: "2026-10-01T00:00:00Z", concepts: [] },
  { id: "D-2", text: "One primary button", status: "revoked", side: "design", at: "2026-10-02T00:00:00Z", concepts: [] }];
window.platform = { async request({ path }) {
  const one = path.startsWith("/api/cards/") && cards.find((c) => c.id === decodeURIComponent(path.slice(11)));
  const answer = path === "/api/me" ? { role: "designer", email: "d@example.com", can: { vote: true, change: true } }
    : path === "/api/cards" ? { cards } : path === "/api/agenda" ? { agenda: [] }
    : path.startsWith("/api/decisions/") ? { decision: decisions.find((d) => d.id === path.slice(15)) }
    // The Decisions page asks for those in force; a prefix search asks for every one.
    : path.startsWith("/api/decisions") ? { decisions: /state=(&|$)/.test(path) ? decisions : decisions.filter((d) => d.status === "active") }
    : path === "/api/assets/A-1" ? { id: "A-1", contentType: "text/html", encoding: "utf8", data: '<body><h1>List</h1><button id="kit">Kit</button></body>' }
    : one ? { card: one } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("numbers, notes and pins preview what they name; the search lists every number as typed; the request's text shows whole the first time, folded after", (t) => open(t, PEEKS, async (desk) => {
  const base = desk.url().replace(/#.*$/, "");
  await desk.goto(`${base}#C-1`);
  await desk.waitForSelector('#detail a[data-ref="D-1"]');
  await desk.hover('#detail a[data-ref="C-2"]');
  assert.equal(await desk.$("#peek"), null, "not at once");
  await desk.waitForSelector("#peek");
  assert.match(await desk.textContent("#peek"), /Calmer empty list[\s\S]*The list is too loud/, "an item's number previews the item");
  await desk.mouse.move(0, 0);
  await desk.hover('#detail a[data-ref="D-1"]');
  await desk.waitForFunction(() => /Search sits in the header/.test(document.querySelector("#peek")?.textContent || ""));
  assert.match(await desk.textContent("#peek"), /In force/, "a decision's number previews the decision");
  await desk.mouse.move(0, 0);

  await desk.fill("#goto", "D-");
  await desk.waitForFunction(() => document.querySelectorAll("#hits .hit").length === 2);
  assert.match(await desk.textContent("#hits"), /One primary button/, "the prefix search lists revoked decisions too");
  await desk.fill("#goto", "C-");
  await desk.waitForFunction(() => document.querySelectorAll("#hits .hit").length === 2);
  await desk.fill("#goto", "");

  await desk.goto(`${base}#C-2`);
  await desk.waitForSelector(".brief:not(.clamped) [data-brief-toggle]");
  assert.equal(await desk.locator(".top2 > .brief.clamped").count(), 0, "the first visit shows the request and what Design Desk found whole");
  await desk.click("[data-brief-toggle]");
  await desk.waitForSelector(".brief.clamped");
  assert.deepEqual(await desk.evaluate(() => JSON.parse(localStorage.getItem("desk-seen-requests"))), ["C-2"], "the browser keeps that it was seen");
  await desk.goto(`${base}#C-1`);
  await desk.waitForSelector('#detail a[data-ref="D-1"]');
  await desk.goto(`${base}#C-2`);
  await desk.waitForFunction(() => document.querySelectorAll(".top2 > .brief").length === 2 && document.querySelectorAll(".top2 > .brief.clamped").length === 2);
  await desk.click(".top2 > .brief:not(.made-col) [data-brief-toggle]");
  await desk.waitForSelector(".top2 > .brief:not(.made-col):not(.clamped)");
  // Two quick folds, the second while the first still glides: side by side, the Show links end level all the same.
  const narrow = desk.viewportSize();
  await desk.setViewportSize({ width: 1600, height: 1000 });
  await desk.click('[data-brief-toggle="made"]');
  await desk.waitForSelector(".top2 > .made-col:not(.clamped)");
  await desk.waitForTimeout(400);
  await desk.evaluate(() => { document.querySelector(".top2 > .brief:not(.made-col) [data-brief-toggle]").click(); document.querySelector('[data-brief-toggle="made"]').click(); });
  await desk.waitForTimeout(400);
  const tops = await desk.$$eval(".top2 > .brief", (xs) => xs.map((x) => x.getBoundingClientRect().top));
  assert.ok(Math.abs(tops[0] - tops[1]) <= 24, `the two briefs stand side by side (${tops})`);
  const links = await desk.$$eval(".top2 > .brief > .brief-toggle", (xs) => xs.map((x) => x.getBoundingClientRect().bottom));
  assert.ok(Math.abs(links[0] - links[1]) <= 4, `the two Show links stand level after two quick folds (${links})`);
  await desk.setViewportSize(narrow);
  await desk.click(".top2 > .brief:not(.made-col) [data-brief-toggle]");
  await desk.waitForSelector(".top2 > .brief:not(.made-col):not(.clamped)");

  await desk.click("[data-convo] > summary");
  await desk.hover('[data-snip="A-1"]');
  await desk.waitForSelector("#peek.snip iframe");
  const doc = await desk.$eval("#peek.snip iframe", (f) => f.srcdoc);
  assert.match(doc, /"#kit"/, "the note's element is cut from its option by its path");
  assert.equal(doc.match(/<\/script>/g).length, 1, "a note's text cannot end the preview's script");
  await desk.mouse.move(0, 0);

  await desk.click('.vtabs [data-act="workspace"]');
  await desk.waitForSelector("#ws-frame");
  const pin = (data) => desk.evaluate((d) => { const f = document.querySelector("#ws-frame"); dispatchEvent(new MessageEvent("message", { data: d, source: f.contentWindow })); }, data);
  await pin({ type: "desk-pin-tip", note: "t1", rect: { left: 40, top: 60, bottom: 72, width: 0 } });
  await desk.waitForSelector("#tip");
  assert.match(await desk.textContent("#tip"), /#1 · Pat: Too bright here\./, "a note's pin shows what the note says");
  await pin({ type: "desk-pin-open", note: "t1" });
  await desk.waitForSelector('[data-ws-note="t1"][aria-current="true"]');
}));

test("a request's brief sits apart from Design Desk's part; an issue link previews the issue", async (t) => {
  const cards = `const issue = { id: "is1", kind: "issue", status: "open", title: "See what each agent spends", bucket: "sprint", summary: "Nobody knows what an agent costs.", needs: ["A spend column in the agents list"],
    source: { repo: "acme/widgets", issue: 41, url: "https://github.com/acme/widgets/issues/41" } };
  const made = { id: "r9", kind: "request", title: "Spend column options", status: "triage", from: "is1", by: { email: "lead@example.com" } };
  const full = { ...made, request: { type: "feature", problem: "Show the spend.", from: "is1", screen: "Agents → list" }, threads: [],
    screens: [{ asset: "a1", caption: "", source: "person" }, { asset: "a2", caption: "How it looks now", source: "instance" }] };`;
  const bridge = BRIDGE.replace("const digest =", `${cards}\nconst digest =`)
    .replace("cards: [change, earlier, digest, ...requests]", "cards: [change, earlier, digest, ...requests, issue, made]")
    .replace(': path === "/api/cards/ch1"', ': path === "/api/cards/r9" ? { card: full }\n    : path === "/api/cards/ch1"');
  const run = await launch(t, bridge);
  if (!run) return;
  const { desk } = run;
  try {
    await desk.waitForSelector('[data-tab="requests"]');
    await desk.click('[data-tab="requests"]');
    await desk.click('[data-card="r9"]');
    await desk.waitForSelector("#detail .brief");
    assert.match(await desk.textContent("#detail .brief"), /asked[\s\S]*Show the spend\./);
    assert.deepEqual(await desk.locator("#detail .brief:not(.made-col) figure").evaluateAll((xs) => xs.map((x) => x.dataset.zoom)), ["a1"], "the pasted picture belongs to the request");
    assert.deepEqual(await desk.locator("#detail .made-col figure").evaluateAll((xs) => xs.map((x) => x.dataset.zoom)), ["a2"], "Design Desk's picture sits under its part");
    assert.doesNotMatch(await desk.textContent("#detail"), /Screen: Agents/, "the screen line is gone");

    // The request's five stages are a line along the state's bottom edge.
    assert.equal(await desk.locator("#detail .status .line5 li").count(), 5, "five stages");

    await desk.hover("#detail .linked .anchor");
    await desk.waitForSelector("#peek");
    assert.match(await desk.textContent("#peek"), /See what each agent spends[\s\S]*This sprint[\s\S]*Issue #41[\s\S]*Nobody knows what an agent costs[\s\S]*A spend column in the agents list/);
    await desk.hover("#detail h2");
    await desk.waitForSelector("#peek", { state: "detached" });

    // In the list the issue's link previews it, never the whole card.
    await desk.click('[data-tab="issues"]');
    await desk.hover('.row.item [data-card="is1"]');
    await desk.waitForTimeout(800);
    assert.equal(await desk.$("#peek"), null, "the card itself shows no preview");
    await desk.hover('.row.item .prov a[href="https://github.com/acme/widgets/issues/41"]');
    await desk.waitForSelector("#peek");
    assert.match(await desk.textContent("#peek"), /A spend column in the agents list/, "the row's issue link, now without its needs, previews them");
  } finally {
    await run.close();
  }
});

// A link to a pull request previews its change like an issue's link: on a request it came
// from, and on the change's own row.
test("a pull request link previews its change", async (t) => {
  const pr = `const fromPr = { id: "r6", kind: "request", title: "Header too tall", status: "triage", origin: { channel: "github", kind: "pr", number: 45, url: "https://github.com/acme/widgets/pull/45", reporter: "dana" } };`;
  const bridge = BRIDGE.replace("const digest =", `${pr}\nconst digest =`)
    .replace("cards: [change, earlier, digest, ...requests]", "cards: [change, earlier, digest, ...requests, fromPr]")
    .replace(': path === "/api/cards/ch1"', ': path === "/api/cards/r6" ? { card: { ...fromPr, threads: [] } }\n    : path === "/api/cards/ch1"');
  const run = await launch(t, bridge);
  if (!run) return;
  const { desk } = run;
  try {
    await desk.waitForSelector('[data-tab="requests"]');
    await desk.click('[data-tab="requests"]');
    await desk.click('[data-card="r6"]');
    await desk.hover('#detail a[href="https://github.com/acme/widgets/pull/45"]');
    await desk.waitForSelector("#peek");
    assert.match(await desk.textContent("#peek"), /A new header[\s\S]*PR #45[\s\S]*by dana[\s\S]*From PR #45\./);
    await desk.hover("#detail h2");
    await desk.waitForSelector("#peek", { state: "detached" });

    // Any link to it previews it, whatever follows the number; one the Desk does not know says so.
    await desk.evaluate(() => document.querySelector("#detail h2").insertAdjacentHTML("afterend", '<p><a id="files" href="https://github.com/acme/widgets/pull/45/files">the diff</a> <a id="other" href="https://github.com/acme/widgets/issues/77">issue #77: a calmer list</a></p>'));
    await desk.hover("#files");
    await desk.waitForSelector("#peek");
    assert.match(await desk.textContent("#peek"), /A new header/, "a link past the number previews the change");
    await desk.hover("#other");
    await desk.waitForFunction(() => /a calmer list[\s\S]*Issue #77[\s\S]*acme\/widgets[\s\S]*Not on the Desk/.test(document.querySelector("#peek")?.textContent || ""));

    await desk.click('[data-tab="new"]');
    await desk.hover('.row.item [data-card="ch1"]');
    await desk.waitForTimeout(800);
    assert.equal(await desk.$("#peek"), null, "the change's card itself shows no preview");
    await desk.hover('.row.item .prov a[href="https://github.com/acme/widgets/pull/45"]');
    await desk.waitForSelector("#peek");
    assert.match(await desk.textContent("#peek"), /A new header/, "the change's pull request link in its row previews it");
  } finally {
    await run.close();
  }
});

// Two requests from one issue: each on its own line, and at a phone's width the title cuts
// short so its number and state stay inside the box.
test("two requests from an issue: one line each, inside the box at a phone's width", async (t) => {
  const issues = `const issue = { id: "is1", kind: "issue", status: "open", title: "See what each agent spends", bucket: "sprint", needs: ["A spend column"], sketches: 0,
    source: { repo: "acme/widgets", issue: 41, url: "https://github.com/acme/widgets/issues/41", author: "alice" }, waiting: [], threads: [] };
  const one = { id: "r9", kind: "request", title: "Spend column options for the agents list and its totals", status: "triage", from: "is1", by: { email: "lead@example.com" } };
  const two = { id: "r10", kind: "request", title: "A calmer spend chip", status: "feedback", from: "is1", by: { email: "lead@example.com" } };`;
  const bridge = BRIDGE.replace("const digest =", `${issues}\nconst digest =`)
    .replace("cards: [change, earlier, digest, ...requests]", "cards: [change, earlier, digest, ...requests, issue, one, two]")
    .replace(': path === "/api/cards/ch1"', ': path === "/api/cards/is1" ? { card: issue }\n    : path === "/api/cards/ch1"');
  const run = await launch(t, bridge);
  if (!run) return;
  const { top, desk } = run;
  try {
    await desk.click('[data-tab="issues"]');
    await desk.click('.row.item [data-card="is1"]');
    await desk.waitForSelector("#detail .linked");
    // The Desk runs in a frame: a phone's width is the frame's.
    await top.$eval("iframe", (f) => { f.style.width = "380px"; });
    await desk.waitForFunction(() => innerWidth <= 380);
    assert.equal(await desk.$eval("#detail .linked", (l) => l.classList.contains("many")), true, "two requests: the list form");
    assert.equal(await desk.locator("#detail .linked .lk").count(), 2, "one line per request");
    const out = await desk.$eval("#detail .linked", (l) => { const box = l.getBoundingClientRect(); return [...l.querySelectorAll(".lk .chip")].filter((c) => c.getBoundingClientRect().right > box.right + 0.5).length; });
    assert.equal(out, 0, "every state chip ends inside the box");
  } finally {
    await run.close();
  }
});

// The Issues tab: the sprint's issues first, what the UI will need in each row, and an
// issue's Draw it and Design this.
test("the Issues tab lists the planned issues; Draw it and Design this act once", async (t) => {
  const issues = `const issue = { id: "is1", kind: "issue", status: "open", title: "See what each agent spends", bucket: "sprint", needs: ["A spend column in the agents list"], sketches: 0,
    source: { repo: "acme/widgets", issue: 41, url: "https://github.com/acme/widgets/issues/41", author: "alice", milestone: "Sprint 12", assignees: ["bob"] }, waiting: [], threads: [] };
  const later = { id: "is2", kind: "issue", status: "open", title: "A calmer empty Home", bucket: "label", needs: ["An empty state on Home"], sketches: 0, source: { repo: "acme/widgets", issue: 40, author: "erin" } };
  const gone = { id: "is3", kind: "issue", status: "archived", title: "Closed", bucket: "sprint", source: { repo: "acme/widgets", issue: 39 } };
  const made = { id: "r9", kind: "request", title: "Spend column options", status: "declined", from: "is1", by: { email: "lead@example.com" } };`;
  const bridge = BRIDGE.replace("const digest =", `${issues}\nconst digest =`)
    .replace("cards: [change, earlier, digest, ...requests]", "cards: [change, earlier, digest, ...requests, issue, later, gone, made]")
    .replace("can: { request: true,", "can: { draw: true, \"follow-up\": true, request: true,")
    .replace(': path === "/api/cards/ch1"', ': path === "/api/cards/is1" ? { card: issue }\n    : path === "/api/cards/ch1"');
  const run = await launch(t, bridge);
  if (!run) return;
  const { desk, posts, settled } = run;
  try {
    await desk.waitForSelector('[data-tab="issues"] .count');
    assert.equal(await desk.textContent('[data-tab="issues"] .count'), "2", "the tab counts every open issue: not closed, handled or designed");
    await desk.click('[data-tab="issues"]');
    assert.deepEqual(await desk.$$eval("#list .filters [data-filter]", (bs) => bs.map((b) => b.dataset.filter)), ["issueFilter:all", "issueFilter:sprint", "issueFilter:next", "issueFilter:assigned", "issueFilter:label", "issueFilter:handled"], "All first, then the plan, then Handled; no Designed");
    await desk.click('[data-filter="issueFilter:sprint"]');
    assert.equal(await desk.locator(".row.item").count(), 1, "a closed issue is not listed");
    const row = '.row.item:has([data-card="is1"])';
    assert.match(await desk.textContent(`${row} .prov`), /from: Issue #41.*by: alice.*assigned to bob/);
    assert.equal(await desk.locator(`${row} .s`).count(), 0, "an issue's row carries no description; its page and its preview do");
    assert.match(await desk.textContent(`${row} .prov`), /in: Sprint 12/, "where the team planned it is a word of the line");
    await desk.click('[data-filter="issueFilter:label"]');
    assert.deepEqual(await desk.locator(".row.item [data-card]").evaluateAll((xs) => xs.map((x) => x.dataset.card)), ["is2"]);
    await desk.click('[data-filter="issueFilter:sprint"]');
    await desk.click('[data-card="is1"]');
    await desk.waitForSelector("text=What the UI will need");
    assert.match(await desk.textContent("#detail"), /No picture yet[\s\S]*Design Desk sketches it in one of its next daily checks/);
    assert.match(await desk.textContent("#detail .linked"), /A request from this.*Spend column options/, "the issue lists the request made from it");

    const cf = (name) => desk.locator("#confirm-dialog .actions button", { hasText: name });
    await desk.click('[data-act="draw"]');
    await cf("Cancel").click();
    await settled("/api/cards/is1/actions", 0, "Cancel draws nothing");
    await desk.click('[data-act="draw"]');
    await desk.fill("#confirm-form [name=note]", "try a chart");
    await cf("Draw it").click();
    await desk.waitForFunction(() => calls.some((c) => c.method === "POST" && c.path === "/api/cards/is1/actions"));
    assert.deepEqual(JSON.parse((await posts("/api/cards/is1/actions"))[0].body), { action: "draw", note: "try a chart" });

    // Its request was closed, so Design this is back; while one is open, the issue offers only the link to it.
    await desk.click("[data-adjust]");
    assert.equal(await desk.textContent("#rq-title"), "Design this issue");
    assert.equal(await desk.inputValue("#request-dialog textarea[name=problem]"), "", "the request is the person's words: the issue's needs are not put in for them");
    await desk.fill("#request-dialog textarea[name=problem]", "A spend column in the agents list");
    await desk.fill("#request-dialog input[name=options]", "5");
    assert.equal(await desk.textContent("#rq-count-say"), "5 options");
    await desk.fill("#request-dialog input[name=options]", "0");
    assert.equal(await desk.textContent("#rq-count-say"), "Just check", "none: only a check of what can be done");
    await desk.click("#rq-grill input");
    await desk.locator("#rq-send", { hasText: "Create draft" }).click();
    await desk.waitForFunction(() => calls.some((c) => c.path === "/api/requests"));
    const body = JSON.parse((await posts("/api/requests"))[0].body);
    assert.deepEqual([body.from, body.options, body.grill], ["is1", 0, true], "from the issue, with no options and questions first");
  } finally { await run.close(); }
});

// A request from an issue: what the issue says about the design, and how each option meets its stories.
const BRIDGE_STORIES = `<script>
window.calls = [];
const issue = { id: "is1", kind: "issue", status: "open", title: "See what each agent spends", bucket: "sprint", source: { repo: "acme/widgets", issue: 41, url: "https://github.com/acme/widgets/issues/41" } };
const request = { id: "r7", kind: "request", title: "Spend in the list", status: "feedback", created: new Date().toISOString(), triage: { verdict: "design", reasons: [] }, prototype: { state: "none" }, threads: [],
  request: { type: "feature", problem: "A spend column", from: "is1", options: 2, grill: true }, grill: { state: "done", asked: 2, summary: "- Weekly spend" },
  issue_brief: { text: "Each agent shows its weekly spend.", stories: [{ id: "s1", text: "As an admin I see what each agent spends" }, { id: "s2", text: "I can sort by spend", derived: true }] },
  variants: [{ id: "v1", name: "Column", asset: "A-1", fidelity: "mockup", stories: [{ story: "s1", met: "yes", how: "A spend column on every row.", parts: [{ selector: "#spend", label: "Spend column" }] }, { story: "s2", met: "partly", how: "Sorting needs a developer.", parts: [{ selector: "#sort", label: "Sort" }] }] },
    { id: "v2", name: "Badge", asset: "A-1", fidelity: "mockup" }] };
window.platform = { async request({ method, path }) {
  calls.push({ method, path });
  const answer = path === "/api/me" ? { role: "designer", email: "alice@example.com", can: { vote: true, comment: true } }
    : path === "/api/cards" ? { cards: [issue, { ...request, from: "is1", variants: 2, threads: undefined }] } : path === "/api/agenda" ? { agenda: [] }
    : path === "/api/cards/r7" ? { card: request }
    : path === "/api/assets/A-1" ? { contentType: "text/html", encoding: "utf8", data: '<body><table><tr><th id="spend">Spend</th></tr></table></body>' } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("a request from an issue names it, folds what the issue says, and shows how each option meets each user story", (t) => open(t, BRIDGE_STORIES, async (desk) => {
  await desk.click('[data-tab="requests"]');
  await desk.click('[data-card="r7"]');
  await desk.waitForSelector("text=User stories");
  assert.match(await desk.textContent("#detail .linked"), /Designs the issue.*See what each agent spends.*Issue #41/, "the request names the issue it designs");
  assert.match(await desk.textContent("#detail details.fold summary >> nth=0"), /What the issue says about the design\s*2 user stories/);
  assert.doesNotMatch(await desk.textContent("#detail"), /Asked for:/, "the request does not repeat how many options it asked for");
  assert.match(await desk.textContent("#detail"), /What we agreed before the design\s*2 questions/);
  assert.equal(await desk.evaluate(() => document.querySelector("details[data-stories]").open), false, "user stories start folded");
  await desk.click("details[data-stories] > summary");
  assert.equal(await desk.textContent('[data-story="s1"] .met'), "✓");
  // The stories sit under the option's own design: no second switch of options, no second picture.
  assert.equal(await desk.locator(".vpanel #stories").count(), 1, "the stories are the option's");
  assert.equal(await desk.locator("#story-frame").count(), 0, "no second picture of the design");
  assert.equal(await desk.locator("#detail .tabs [data-variant]").count(), 2, "one switch of options, the tabs over the panel");
  assert.equal(await desk.locator('[data-story="s1"] .how').count(), 0, "a story the option meets needs no word on it");
  await desk.waitForFunction(() => document.querySelector("#variant-frame")?.srcdoc.includes('id="spend"'));
  // A story pressed plays in the design above: the pointer names its parts there, in order
  // (their numbered frames show only with the design's Show hotspots switch on).
  await desk.click('[data-story="s1"]');
  const design = desk.frameLocator("#variant-frame");
  await design.locator("text=1. Spend column").first().waitFor();
  assert.match(await desk.textContent("#story-player"), /Playing/, "the bar with Pause and Stop shows while it plays");
  await desk.click('#story-player [data-play-ctl="stop"]');
  // A story whose parts are not in this version of the design says so, instead of playing nothing.
  await desk.click('[data-story="s2"]');
  await desk.waitForFunction(() => /Can't play it/.test(document.querySelector("#story-player")?.textContent || ""));
  await desk.click('#story-player [data-play-ctl="stop"]');
  assert.equal(await desk.locator("#story-player").count(), 0, "and goes on Close");
  assert.match(await desk.textContent('[data-story="s2"]'), /I can sort by spend.*from the issue's text/);
  assert.equal(await desk.evaluate(() => document.querySelector("details[data-stories]").open), true, "picking a story keeps the section open");
  assert.match(await desk.textContent('[data-story="s2"] .how.partly'), /needs a developer/, "one it meets in part says why, in amber");
  await desk.click('.vtabs [data-variant="v2"]');
  assert.match(await desk.textContent(".stories"), /has not said yet how Badge meets this story/);
}));

// An option's ✕: a designer's on any request, else only its author's, whatever their role.
const BRIDGE_DROP = (role, can, by) => BRIDGE_STORIES
  .replace('{ role: "designer", email: "alice@example.com", can: { vote: true, comment: true } }', `{ role: "${role}", email: "gita@example.com", can: ${JSON.stringify(can)} }`)
  .replace('title: "Spend in the list", status: "feedback",', `title: "Spend in the list", status: "feedback", created_by: { email: "${by}" },`);
for (const [who, role, can, by, n] of [["a designer", "designer", { choose: true }, "bob@example.com", 2], ["its author, a guest,", "guest", {}, "Gita@Example.com", 2], ["a guest who did not file it", "guest", {}, "bob@example.com", 0], ["a PM who did not file it", "pm", { explore: true, revise: true, close: true }, "bob@example.com", 0]])
  test(`${who} ${n ? "sees" : "does not see"} the ✕ that removes an option`, (t) => open(t, BRIDGE_DROP(role, can, by), async (desk) => {
    await desk.click('[data-tab="requests"]');
    await desk.click('[data-card="r7"]');
    await desk.waitForSelector('.vtabs [data-variant="v2"]');
    assert.equal(await desk.locator(".vtabs [data-drop-option]").count(), n);
  }));

// An issue with a request: while the request is open the issue offers only its link; one sent
// to developers (or closed) brings Design this back.
const BRIDGE_ISSUE_REQUEST = (status) => BRIDGE_STORIES
  .replace('title: "Spend in the list", status: "feedback"', `title: "Spend in the list", status: "${status}"`)
  .replace('can: { vote: true, comment: true } }', 'can: { vote: true, comment: true, "follow-up": true } }')
  .replace(': path === "/api/cards/r7"', ': path === "/api/cards/is1" ? { card: issue }\n    : path === "/api/cards/r7"');
for (const [status, buttons] of [["feedback", 0], ["handed-off", 1]]) {
  test(`an issue whose request is ${status === "feedback" ? "open offers only the link to it" : "with developers offers Design this again"}`, (t) => open(t, BRIDGE_ISSUE_REQUEST(status), async (desk) => {
    await desk.click('[data-tab="issues"]');
    await desk.click('#list [data-card="is1"]');
    await desk.waitForSelector("#detail .linked");
    assert.match(await desk.textContent("#detail .linked"), /A request from this.*Spend in the list/, "the link to the request is there");
    assert.equal(await desk.locator("#detail [data-adjust]").count(), buttons);
  }));
}

// At Team feedback the state row leads with a way on when the viewer has one: a live prototype for
// Design only, a developer for parts design cannot do. Approve is never in the row (it is on the
// right) and Send to Slack… sits under ⋯.
const BRIDGE_PILL = (triage, me) => BRIDGE_STORIES
  .replace('triage: { verdict: "design", reasons: [] }', `triage: ${JSON.stringify(triage)}`)
  .replace('{ role: "designer", email: "alice@example.com", can: { vote: true, comment: true } }', JSON.stringify(me));
const PILLS = [
  ["Build a live prototype", { verdict: "design", reasons: [] }, { role: "designer", email: "alice@example.com", can: { vote: true, comment: true, build: true } }, '[data-act="build"]', true],
  ["Contact a developer", { verdict: "needs-developer", reasons: [], cannot: ["Sort by spend: the list has no such order."] }, { role: "designer", email: "alice@example.com", can: { vote: true, comment: true, build: true } }, "[data-dev-ask]", true],
  ["Approve", { verdict: "product", reasons: [] }, { role: "designer", email: "alice@example.com", can: { vote: true, comment: true, approve: true, close: true } }, '[data-act="approve"]', false],
  ["Send to Slack…", { verdict: "product", reasons: [] }, { role: "designer", email: "alice@example.com", slack: true, can: { vote: true, comment: true, share: true } }, '[data-act="slack"]', false],
];
// At Options drawn the row leads with Ask for feedback, with Contact a developer after it until it was opened; never Approve.
test("at Options drawn the row offers Ask for feedback, and Contact a developer until it was opened", (t) => open(t, BRIDGE_PILL({ verdict: "needs-developer", reasons: [], cannot: ["Sort by spend: the list has no such order."] }, { role: "designer", email: "alice@example.com", can: { vote: true, comment: true, approve: true, close: true, revise: true } }).replace('status: "feedback"', 'status: "variants"'), async (desk) => {
  await desk.click('[data-tab="requests"]');
  await desk.click('[data-card="r7"]');
  await desk.waitForSelector("#detail .moves [data-dev-ask]");
  assert.equal(await desk.locator("#detail .moves .way.btn.primary[data-team-feedback]").count(), 1, "Ask for feedback is the row's button");
  await desk.click("#detail .moves [data-dev-ask]");
  await desk.waitForFunction(() => !document.querySelector("#detail .moves [data-dev-ask]"));
  assert.equal(await desk.locator("#detail .moves [data-team-feedback]").count(), 1, "Ask for feedback stays");
  assert.equal(await desk.locator('#detail .moves [data-act="approve"]').count(), 0, "never Approve in the row");
}));

for (const [label, triage, me, sel, inRow] of PILLS) {
  test(`at Team feedback the state row ${inRow ? "leads with" : "does not hold"} ${label}`, (t) => open(t, BRIDGE_PILL(triage, me), async (desk) => {
    await desk.click('[data-tab="requests"]');
    await desk.click('[data-card="r7"]');
    await desk.waitForSelector("#detail .status .moves");
    assert.equal(await desk.locator(`#detail .moves ${sel}`).count(), inRow ? 1 : 0, inRow ? `the row holds ${label}` : `${label} is not a way on in the row`);
    assert.equal(await desk.locator("#detail .moves .way.btn.primary").count(), inRow ? 1 : 0, "one button, no more");
    if (me.can.approve) assert.equal(await desk.locator('#detail .next .btn[data-act="approve"]').count(), 1, "the green Approve is on the right");
    // The state's help draws every way on: a move the viewer may make plainly, one they may not
    // greyed with why and who can.
    const help = await desk.textContent("#detail .s-word .help .tip");
    if (me.can.approve) assert.doesNotMatch(help, /✕ Approve/, "an approver's help offers Approve");
    else assert.match(help, /✕ ApproveNot now: A designer, a PM or a UI dev owner approves it/, "anyone else's says who approves it");
  }));
}

// Every state of a request's header, for every kind of viewer that changes it: the list's dot with
// its word and ink, and on the page the stage, the same ink, the stage line and what leads the
// state row. The ink says whom the request waits on — blue Design Desk (its mark blinks only while
// Design Desk works), amber the team's votes or tries, magenta a person's move — so a blue header
// never offers a move of a person's own. At Options drawn the row leads with Ask for feedback:
// never Approve (it is on the right), and no live prototype anywhere, not under ⋯ nor in the
// help; votes and Slack come at Team feedback.
const ME = (can, extra = {}) => ({ role: "designer", email: "alice@example.com", ...extra, can: { vote: true, comment: true, ...can } });
const DESIGN = { verdict: "design", reasons: [] }, PRODUCT = { verdict: "product", reasons: [] };
const CANNOT = { verdict: "design", reasons: [], cannot: ["Sort by spend: the list has no such order."] };
const ALL = { build: true, revise: true, approve: true, close: true, share: true, explore: true };
const AT = "2026-11-01T00:00:00Z", WORK = (kind, scope) => [{ kind, ...(scope ? { scope } : {}), state: "claimed", created: AT }];
const ASKS = [{ id: "T-1", kind: "asks", state: "open", messages: [{ text: "Which list should the column go in?" }] }];
const OK = { variant: "v1", by: { email: "bob@example.com" }, at: AT };
const LATER = "2099-01-01T00:00:00Z";
const HEADERS = [
  // [name, the request as it stands, viewer, the list's word, ink, (unused), (unused), Design Desk at work]
  ["Checking, Design Desk at work", { status: "triage", triage: null, variants: [], waiting: WORK("request") }, ME(ALL), "Checking", "checking", 1, "Wait", true],
  ["Checking, not started yet", { status: "triage", triage: null, variants: [] }, ME(ALL), "Checking", "checking", 1, "Wait", false],
  ["Checking, a question to answer", { status: "triage", triage: null, variants: [], threads: ASKS }, ME(ALL), "Checking", "turn", 1, "Answer", false],
  ["Checked, someone who starts the options", { status: "triage", triage: DESIGN, variants: [] }, ME(ALL), "Checked", "turn", 1, "Draw design options", false],
  ["Checked, someone who may not start them", { status: "triage", triage: DESIGN, variants: [] }, ME({}), "Checked", "turn", 1, "Wait for a designer", false],
  ["Drawing options, Design Desk at work", { status: "variants", triage: DESIGN, variants: [], waiting: WORK("explore") }, ME(ALL), "Drawing options", "checking", 2, "Wait", true],
  ["Options drawn, Design Desk changes them", { status: "variants", triage: DESIGN, team_feedback: { state: "waiting" }, waiting: WORK("revise") }, ME(ALL), "Drawing options", "checking", 2, "Wait", true],
  ["Options drawn, parts for a developer", { status: "variants", triage: CANNOT }, ME(ALL, { slack: true }), "Options drawn", "turn", 2, "Contact a developer", false],
  ["Options drawn, a designer who builds", { status: "variants", triage: DESIGN }, ME(ALL, { slack: true }), "Options drawn", "turn", 2, "Ask for feedback", false],
  ["Options drawn, held for its people", { status: "variants", triage: DESIGN, team_feedback: { state: "waiting" } }, ME(ALL, { slack: true }), "Options drawn", "turn", 2, "Ask for feedback", false],
  ["Options drawn, held, parts for a developer", { status: "variants", triage: CANNOT, team_feedback: { state: "waiting" } }, ME(ALL), "Options drawn", "turn", 2, "Contact a developer", false],
  ["Options drawn, Product", { status: "variants", triage: PRODUCT }, ME(ALL, { slack: true }), "Options drawn", "turn", 2, "Ask for feedback", false],
  ["Options drawn, someone who may not ask", { status: "variants", triage: DESIGN, team_feedback: { state: "waiting" } }, ME({}), "Options drawn", "turn", 2, "Wait for a designer", false],
  ["Team feedback, a designer who builds", { status: "feedback", triage: DESIGN, team_feedback: { state: "open" } }, ME(ALL), "Team feedback", "waiting", 3, "Build a live prototype", false],
  ["Team feedback, parts for a developer, no build", { status: "feedback", triage: { ...CANNOT, verdict: "needs-developer" }, team_feedback: { state: "open" } }, ME({ approve: true, close: true }), "Team feedback", "waiting", 3, "Contact a developer", false],
  ["Team feedback, an approver", { status: "feedback", triage: PRODUCT, team_feedback: { state: "open" } }, ME({ approve: true, close: true, share: true }, { slack: true }), "Team feedback", "waiting", 3, "Approve", false],
  ["Team feedback, Slack for who cannot approve", { status: "feedback", triage: PRODUCT, team_feedback: { state: "open" } }, ME({ share: true }, { slack: true }), "Team feedback", "waiting", 3, "Send to Slack…", false],
  ["Team feedback, no move of one's own", { status: "feedback", triage: PRODUCT, team_feedback: { state: "open" } }, ME({}), "Team feedback", "waiting", 3, "Wait for the team", false],
  ["Team feedback, Design Desk redraws", { status: "feedback", triage: DESIGN, team_feedback: { state: "open" }, waiting: WORK("revise") }, ME(ALL), "Team feedback", "checking", 3, "Wait", true],
  ["Building the prototype", { status: "prototype", triage: DESIGN, prototype: { state: "building" }, waiting: WORK("build") }, ME(ALL), "Building prototype", "checking", 4, "Wait", true],
  ["Live, try it", { status: "testing", triage: DESIGN, prototype: { state: "live", url: "https://example.com/p", expires: LATER } }, ME(ALL), "Live — try it", "waiting", 4, "Open the prototype", false],
  ["The prototype failed", { status: "prototype", triage: DESIGN, prototype: { state: "failed" } }, ME(ALL), "Prototype didn't work", "turn", 4, "Try again", false],
  ["The prototype was switched off", { status: "testing", triage: DESIGN, prototype: { state: "torn-down", expires: LATER } }, ME(ALL), "Prototype switched off", "turn", 4, "Build it again", false],
  ["Writing the spec", { status: "spec", triage: DESIGN, approved: OK, waiting: WORK("handoff") }, ME(ALL), "Writing the spec", "checking", 6, "Wait", true],
  ["The spec, a question to answer", { status: "spec", triage: DESIGN, approved: OK, threads: ASKS }, ME(ALL), "Writing the spec", "turn", 6, "Answer", false],
  ["Spec draft to read and send", { status: "spec", triage: DESIGN, approved: OK, spec: { review: "draft" } }, ME(ALL, { spec_review: true }), "Spec draft — read it, then send", "turn", 6, "Send to developers…", false],
  ["Sending to developers", { status: "spec", triage: DESIGN, approved: OK, spec: { review: "sent" }, waiting: WORK("handoff", "deliver") }, ME(ALL, { spec_review: true }), "Sending to developers", "checking", 7, "Wait", true],
  ["Sent, someone who sees Designs", { status: "handed-off", triage: DESIGN, approved: OK }, ME({ ...ALL, designs: true }), "Sent to developers", "approved", 6, "Show the design", false],
  ["Sent, someone who does not", { status: "handed-off", triage: DESIGN, approved: OK }, ME(ALL), "Sent to developers", "approved", 6, null, false],
  ["Closed", { status: "declined", triage: DESIGN }, ME(ALL), "Closed", "closed", null, null, false],
  ["Decided without a design", { status: "declined", triage: DESIGN, decided: { by: { email: "bob@example.com" }, at: AT, text: "Keep the list as it is." } }, ME(ALL), "Decided without a design", "decided", null, null, false],
  ["Team feedback, the Slack vote ended", { status: "feedback", triage: PRODUCT, team_feedback: { state: "open" }, polls: [{ state: "closed", closed: AT, result: "Column won" }] }, ME({ approve: true, close: true, share: true }, { slack: true }), "Team feedback (finished)", "waiting", 3, "Approve", false],
  ["Team feedback, the Slack vote still runs", { status: "feedback", triage: PRODUCT, team_feedback: { state: "open" }, polls: [{ state: "closed", closed: AT }, { state: "open", closes: LATER }] }, ME({ approve: true, close: true, share: true }, { slack: true }), "Team feedback", "waiting", 3, "Approve", false],
  ["Team feedback, a person ended the vote", { status: "feedback", triage: PRODUCT, team_feedback: { state: "open" }, vote_ended: { by: { email: "bob@example.com" }, at: AT }, polls: [{ state: "open", closes: AT }] }, ME({ approve: true, close: true, share: true }, { slack: true }), "Team feedback (finished)", "waiting", 3, "Approve", false],
  ["No options, every one taken out", { status: "variants", triage: DESIGN, variants: [], team_feedback: { state: "waiting" } }, ME(ALL), "No options", "turn", 2, "Draw design options", false],
  ["No options, someone who may not draw them", { status: "variants", triage: DESIGN, variants: [], team_feedback: { state: "waiting" } }, ME({}), "No options", "turn", 2, "Wait for a designer", false],
  ["The prototype failed, someone who may not build", { status: "prototype", triage: DESIGN, prototype: { state: "failed" } }, ME({}), "Prototype didn't work", "turn", 4, "Wait for a designer", false],
  ["Spec draft, someone who may not send it", { status: "spec", triage: DESIGN, approved: OK, spec: { review: "draft" } }, ME({}, { spec_review: true }), "Spec draft — read it, then send", "turn", 6, "Wait for a designer", false],
];
// The request as the test stands it, on its page and as the list's row (a count, busy, asks).
const BRIDGE_HEADER = (patch, me) => BRIDGE_STORIES
  .replace('{ role: "designer", email: "alice@example.com", can: { vote: true, comment: true } }', JSON.stringify(me))
  .replace('{ id: "v2", name: "Badge", asset: "A-1", fidelity: "mockup" }] };', `{ id: "v2", name: "Badge", asset: "A-1", fidelity: "mockup" }] };\nObject.assign(request, ${JSON.stringify(patch)});`)
  .replace('localStorage.setItem("desk-guide-seen", "1");', `localStorage.setItem("desk-guide-seen", "1"); localStorage.setItem("desk-reqFilter", "${["handed-off", "declined"].includes(patch.status) ? "closed" : "open"}");`)
  // The list gets the store's own projection (desk/store.mjs listCards), not the card: a field the
  // projection leaves out shows here as a dot in the wrong ink or with the wrong word.
  .replace("{ ...request, from: \"is1\", variants: 2, threads: undefined }", LIST_ROW);
const LIST_ROW = `{ id: request.id, kind: "request", title: request.title, status: request.status, created: request.created, updated: request.created,
  variants: (request.variants || []).length, triage: request.triage?.verdict || null, prototype: request.prototype?.state || null, team_feedback: request.team_feedback || null,
  spec: request.spec ? { review: request.spec.review || null } : null, voting: !request.vote_ended && (request.polls || []).some((x) => x.state === "open"), voted: Boolean(request.vote_ended) || (request.polls || []).some((x) => x.state === "closed"),
  busy: (request.waiting || []).length > 0, asks: (request.threads || []).some((t) => t.kind === "asks" && t.state === "open"),
  decided: request.status === "declined" && request.decided?.at || null, type: request.request?.type || null, for: "designers", from: "is1", read: true, origin: null, by: null }`;
// On the page the word is the stage; the list keeps the finer word.
const STAGE = { triage: [1, "Checking"], variants: [2, "Options"], feedback: [3, "Feedback"], prototype: [3, "Feedback"], testing: [3, "Feedback"], spec: [4, "Approved"], "handed-off": [5, "With developers"] };
// What leads the state row, by header: the viewer's first way on, else what they wait for.
const NOTHING = "Nothing for you to do yet.", A_DESIGNER = "Waits on a designer.", VOTE = "Vote and comment on the options.", NO_REOPEN = "To bring it back, say so in a comment; a designer or a PM reopens it.";
const LEAD = {
  "Checking, Design Desk at work": NOTHING, "Checking, not started yet": "Waits on Design Desk.", "Checking, a question to answer": "Answer the question below",
  "Checked, someone who starts the options": "Draw design options", "Checked, someone who may not start them": A_DESIGNER,
  "Drawing options, Design Desk at work": NOTHING, "Options drawn, Design Desk changes them": NOTHING,
  "Options drawn, parts for a developer": "Ask for feedback", "Options drawn, a designer who builds": "Ask for feedback", "Options drawn, held for its people": "Ask for feedback",
  "Options drawn, held, parts for a developer": "Ask for feedback", "Options drawn, Product": "Ask for feedback", "Options drawn, someone who may not ask": A_DESIGNER,
  "Team feedback, a designer who builds": "Build a live prototype", "Team feedback, parts for a developer, no build": "Contact a developer",
  "Team feedback, an approver": VOTE, "Team feedback, Slack for who cannot approve": VOTE, "Team feedback, no move of one's own": VOTE, "Team feedback, Design Desk redraws": NOTHING,
  "Building the prototype": NOTHING, "Live, try it": "Open the prototype", "The prototype failed": "Try again", "The prototype was switched off": "Build it again",
  "Writing the spec": NOTHING, "The spec, a question to answer": "Answer the question below", "Spec draft to read and send": "Send to developers…", "Sending to developers": NOTHING,
  "Sent, someone who sees Designs": "Show the design", "Sent, someone who does not": "Developers build it.", "Closed": NO_REOPEN, "Decided without a design": NO_REOPEN,
  "Team feedback, a person ended the vote": "The vote ended.",
  "Team feedback, the Slack vote ended": VOTE, "Team feedback, the Slack vote still runs": VOTE,
  "No options, every one taken out": "Draw design options", "No options, someone who may not draw them": A_DESIGNER,
  "The prototype failed, someone who may not build": A_DESIGNER, "Spec draft, someone who may not send it": A_DESIGNER,
};
const leadText = (desk) => desk.evaluate(() => document.querySelector("#detail .moves .way")?.textContent.trim() ?? null);
// With a live prototype the options fold away, so the design workspace's button stands in the state row;
// without one it sits only by the options' tabs.
for (const [name, patch, inRow] of [["a live prototype", { status: "testing", triage: DESIGN, prototype: { state: "live", url: "https://example.com/p", expires: LATER } }, true], ["no prototype", { status: "feedback", triage: DESIGN, team_feedback: { state: "open" } }, false]]) {
  test(`the design workspace is reachable with ${name}`, (t) => open(t, BRIDGE_HEADER(patch, ME(ALL)), async (desk) => {
    await desk.click('[data-tab="requests"]');
    await desk.click('[data-card="r7"]');
    await desk.waitForSelector("#detail .status");
    const shown = (sel) => desk.evaluate((q) => [...document.querySelectorAll(q)].filter((el) => el.checkVisibility()).length, sel);
    assert.equal(await shown('#detail .moves [data-act="workspace"]'), inRow ? 1 : 0, inRow ? "the state row holds it" : "the state row does not");
    assert.equal(await shown('#detail [data-act="workspace"]'), 1, "one workspace button shows");
    if (inRow) {
      await desk.click("#detail details.fold > summary:has-text('The design options')");
      await desk.waitForSelector("#detail details.fold[open] .vtabs");
      assert.equal(await shown('#detail [data-act="workspace"]'), 1, "the open options add no second one");
    }
  }));
}
for (const [name, patch, me, word, ink, , , busy] of HEADERS) {
  const [stage, pageWord] = STAGE[patch.status] || [null, word];
  test(`header: ${name} → ${word}, ${ink}, ${LEAD[name]}`, (t) => open(t, BRIDGE_HEADER(patch, me), async (desk) => {
    await desk.click('[data-tab="requests"]');
    // The list's dot (a closed request under Closed): the same ink, blinking only while Design Desk works.
    const dot = '.row.item:has([data-card="r7"]) .sdot';
    await desk.waitForSelector(dot);
    assert.equal(await desk.getAttribute(dot, "data-s"), ink, "the dot's ink");
    assert.equal(await desk.locator(`${dot} .tag.busy`).count(), busy ? 1 : 0, busy ? "the dot blinks" : "the dot stays lit");
    assert.equal((await desk.textContent(`${dot} .w`)).trim(), word, "the dot's word");
    await desk.click('[data-card="r7"]');
    await desk.waitForSelector("#detail .status");
    assert.equal(await desk.evaluate(() => [...document.querySelector("#detail .s-word .help").childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim()), pageWord, "the page's word is the stage");
    assert.equal(await desk.getAttribute("#detail .status", "data-o"), ink, "the header's ink");
    assert.equal(await desk.locator("#detail .status[data-busy]").count(), busy ? 1 : 0, busy ? "the mark blinks" : "the mark stays lit");
    if (stage) assert.equal(await desk.getAttribute("#detail .status .line5", "aria-label"), `Stage ${stage} of 5: ${pageWord}`);
    else assert.equal(await desk.locator("#detail .status .line5").count(), 0, "a closed request has no stage line");
    assert.equal(await leadText(desk), LEAD[name], "what leads the state row");
    assert.ok(await desk.locator("#detail .moves .way.btn.primary").count() <= 1, "one button, no more");
    assert.equal(await desk.locator('#detail .moves [data-act="approve"]').count(), 0, "Approve is never a way on in the row");
    // Blue is Design Desk's turn: never a move of a person's own beside it.
    if (ink === "checking") assert.equal(await desk.locator("#detail .moves .way.btn, #detail .moves .way.lnk").count(), 0, "a blue header offers no move");
    if (busy) assert.equal(ink, "checking", "Design Desk at work is blue");
    if (patch.status === "variants" && !busy && word === "Options drawn") {
      const help = await desk.textContent("#detail .s-word .help .tip");
      assert.equal(await desk.locator('#detail .moves [data-act="build"], #detail .moves [data-act="slack"]').count(), 0, "never a live prototype or Slack at Options drawn");
      assert.doesNotMatch(help, /Vote and comment/, "nobody votes before Team feedback");
      assert.doesNotMatch(help, /live prototype/, "no live prototype before Team feedback");
      assert.equal(await desk.locator('#detail [data-act="build"]').count(), 0, "no Build anywhere at Options drawn");
      assert.match(help, /Ask for feedback/, "the way on is to ask the team");
      assert.equal(await desk.locator("#detail .btn.vote").count(), 0, "no vote pills yet");
    }
    // Every option taken out: drawing them again is the way on, and the right side keeps Approve and Close.
    if (word === "No options") {
      assert.match(await desk.textContent("#detail .s-word .help .tip"), /Draw design options/, "the help offers to draw them again");
      assert.equal(await desk.locator('#detail [data-act="build"], #detail [data-team-feedback]').count(), 0, "no live prototype, no Ask for feedback without options");
      if (me.can.close) assert.equal(await desk.locator('#detail .next .btn[data-act="close"]').count(), 1, "Close stays on the right");
    }
    if (["variants", "feedback"].includes(patch.status) && !busy && me.can.approve) assert.equal(await desk.locator('#detail .next .btn[data-act="approve"]').count(), 1, "the green Approve is on the right");
    // Contact a developer opened: it leaves the row.
    if (await desk.locator("#detail .moves [data-dev-ask]").count() && patch.status === "variants") {
      await desk.click("#detail .moves [data-dev-ask]");
      await desk.waitForFunction(() => !document.querySelector("#detail .moves [data-dev-ask]"));
    }
  }));
}

// Requests open on the viewer's own tab every visit, whatever tab the browser saw last: For
// Developers for a developer or a UI dev owner, For Designers for everyone else.
for (const [role, tab] of [["designer", "designers"], ["admin", "designers"], ["developer", "developers"], ["ui-dev-owner", "developers"]]) {
  for (const last of ["designers", "developers"]) {
    test(`a ${role} opens Requests on For ${tab === "designers" ? "Designers" : "Developers"}, though ${last} was picked last`, (t) => open(t, BRIDGE_STORIES
      .replace('{ role: "designer", email: "alice@example.com", can: { vote: true, comment: true } }', JSON.stringify({ role, email: "alice@example.com", can: { vote: true, comment: true } }))
      .replace('localStorage.setItem("desk-guide-seen", "1");', `localStorage.setItem("desk-guide-seen", "1"); localStorage.setItem("desk-reqFor", "${last}");`), async (desk) => {
      await desk.click('[data-tab="requests"]');
      await desk.waitForSelector('[data-filter="reqFor:designers"]');
      assert.equal(await desk.getAttribute(`[data-filter="reqFor:${tab}"]`, "aria-current"), "page", "the viewer's own tab is on");
      // A tab picked holds on this page, and the browser does not keep it.
      const other = tab === "designers" ? "developers" : "designers";
      await desk.click(`[data-filter="reqFor:${other}"]`);
      assert.equal(await desk.getAttribute(`[data-filter="reqFor:${other}"]`, "aria-current"), "page");
      assert.equal(await desk.evaluate(() => localStorage.getItem("desk-reqFor")), last, "the pick is not kept");
    }));
  }
}

// An item opened from another one's link opens on its own tab: the menu says where you are.
test("a link to an issue opens it under Issues, and the menu says so", (t) => open(t, BRIDGE_STORIES
  .replace(': path === "/api/cards/r7"', ': path === "/api/cards/is1" ? { card: issue }\n    : path === "/api/cards/r7"'), async (desk) => {
  await desk.click('[data-tab="requests"]');
  await desk.click('#list [data-card="r7"]');
  await desk.waitForSelector('#detail .linked [data-card="is1"]');
  assert.equal(await desk.getAttribute('#nav [data-tab="requests"]', "aria-current"), "true");
  await desk.click('#detail .linked [data-card="is1"]');
  await desk.waitForFunction(() => document.querySelector('#nav [data-tab="issues"]')?.getAttribute("aria-current") === "true");
  assert.equal(await desk.getAttribute('#nav [data-tab="requests"]', "aria-current"), "false", "Requests is no longer lit");
}));

// A request filed in Slack under the address Slack knows a person by is theirs on the Desk
// too, when their row of the people list names both addresses.
test("a request from Slack names you by the address Slack knows you by", (t) => open(t, BRIDGE_STORIES
  .replace('prototype: { state: "none" }, threads: [],', 'prototype: { state: "none" }, threads: [], origin: { channel: "slack", reporter: "lukas.j@work.example.com", email: "lukas.j@work.example.com" },')
  .replace('{ role: "designer", email: "alice@example.com", can: { vote: true, comment: true } }', '{ role: "designer", email: "alice@example.com", emails: ["alice@example.com", "lukas.j@work.example.com"], can: { vote: true, comment: true } }'), async (desk) => {
  await desk.click('[data-tab="requests"]');
  await desk.waitForSelector('.row.item:has([data-card="r7"]) .prov');
  assert.match(await desk.textContent('.row.item:has([data-card="r7"]) .prov'), /by:\s*you/i, "by: you, not the Slack address");
}));
test("a request from Slack names its author by the people list's name, not the address", (t) => open(t, BRIDGE_STORIES
  .replace('prototype: { state: "none" }, threads: [],', 'prototype: { state: "none" }, threads: [], origin: { channel: "slack", reporter: "dana.k@work.example.com", email: "dana.k@work.example.com" },')
  .replace('{ role: "designer", email: "alice@example.com", can: { vote: true, comment: true } }', '{ role: "designer", email: "alice@example.com", names: { "dana.k@work.example.com": "Dana Kovar" }, can: { vote: true, comment: true } }'), async (desk) => {
  await desk.click('[data-tab="requests"]');
  await desk.waitForSelector('.row.item:has([data-card="r7"]) .prov');
  const line = await desk.textContent('.row.item:has([data-card="r7"]) .prov');
  assert.match(line, /by:\s*Dana Kovar/);
  assert.doesNotMatch(line, /dana\.k@/, "no address where a name is known");
}));
// Your own name from the people list is what the menu shows; the Desk's name stays the page's title.
test("the menu names you by your row of the people list, the title stays the Desk's", (t) => open(t, BRIDGE_STORIES
  .replace('{ role: "designer", email: "alice@example.com", can: { vote: true, comment: true } }', '{ role: "designer", email: "alice@example.com", my_name: "Alice Hale", name: "Acme Desk", can: { vote: true, comment: true } }'), async (desk) => {
  await desk.waitForFunction(() => /Alice Hale/.test(document.querySelector("#me")?.textContent || ""));
  assert.doesNotMatch(await desk.textContent("#me"), /Acme Desk/, "not the Desk's name");
  assert.equal(await desk.title(), "Acme Desk");
}));

// The developer spec waits for a person in a banner under the head, the spec closed in it: Read
// the spec, Edit, Ask for changes and Send there, nothing goes before a send (docs/desk-page.md → The spec banner).
test("a spec in draft waits for a person in a banner: read it, edit it, then send it", (t) => open(t, BRIDGE_STORIES
  .replace('title: "Spend in the list", status: "feedback"', 'title: "Spend in the list", status: "spec", approved: { by: { email: "alice@example.com" }, variant: "v1" }, spec: { asset: "A-9", review: "draft" }')
  .replace('{ role: "designer", email: "alice@example.com", can: { vote: true, comment: true } }', '{ role: "designer", email: "alice@example.com", can: { vote: true, comment: true, approve: true, close: true } }')
  .replace(': path === "/api/assets/A-1"', ': path === "/api/assets/A-9" ? { contentType: "text/markdown", encoding: "utf8", data: "# The spec\\n\\nGrey header." }\n    : path === "/api/assets/A-1"'), async (desk) => {
  await desk.click('[data-tab="requests"]');
  await desk.click('[data-card="r7"]');
  await desk.waitForSelector('#detail .spec-banner[data-s="ready"]');
  assert.match(await desk.textContent("#detail .spec-banner"), /The developer spec is ready\. Read it, then send it to developers\./);
  for (const a of ["data-spec-read", "data-spec-edit", "data-spec-changes", "data-spec-send"]) assert.equal(await desk.locator(`#detail .spec-banner [${a}]`).count(), 1, `${a} on the banner`);
  assert.equal(await desk.locator("#detail .spec-banner [data-spec-send] svg.ico").count(), 1, "Send wears the paper plane");
  assert.deepEqual(await desk.$eval("#detail .spec-banner > .sb-bar", (bar) => { const r = bar.querySelector(":scope > [data-spec-read]").getBoundingClientRect(), a = bar.querySelector(".sb-acts").getBoundingClientRect();
    return [bar.nextElementSibling === null, bar.querySelector("[data-spec-read]").classList.contains("ghost"), Math.abs(r.top - a.top) < 4, r.right < a.left]; }), [true, true, true, true], "one row along its bottom: Read the spec, a ghost, on the left; the rest on the right");
  assert.deepEqual(await desk.$$eval("#detail .spec-banner .sb-acts .btn", (xs) => xs.map((x) => x.textContent.trim())), ["✎ Edit", "Ask for changes…", "Send to developers"], "what moves it on sits on the right, Send last");
  assert.equal(await desk.locator("#detail #spec-body").count(), 0, "the spec stays closed: the page below keeps its place");
  assert.equal(await desk.locator("#detail details#spec").count(), 0, "no open fold");
  assert.equal(await desk.$eval("#detail [data-spec-read]", (b) => [b.getAttribute("aria-expanded"), getComputedStyle(b.querySelector(".xchev")).transform].join(" ")), "false none", "Read the spec ends with a chevron pointing right: it opens in place");
  await desk.click("#detail [data-spec-read]");
  await desk.waitForFunction(() => /Grey header/.test(document.querySelector("#detail .spec-banner #spec-body")?.textContent || ""));
  assert.equal(await desk.textContent("#detail [data-spec-read]"), "Hide the spec");
  assert.equal(await desk.$eval("#detail [data-spec-read]", (b) => [b.getAttribute("aria-expanded"), getComputedStyle(b.querySelector(".xchev")).transform !== "none"].join(" ")), "true true", "its chevron turns down as the spec opens in place");
  assert.match(await desk.textContent("#detail"), /Approved\s*the spec waits to be read/, "the state says the spec has not gone");
  await desk.click("#detail [data-spec-edit]");
  await desk.waitForFunction(() => /Grey header/.test(document.querySelector("#spec-text")?.value || ""), null, { timeout: 5000 });
  await desk.fill("#spec-text", "# The spec\n\nGrey header, 14 px.");
  await desk.click("#detail [data-spec-save]");
  await desk.waitForFunction(() => calls.some((c) => c.method === "POST" && c.path === "/api/cards/r7/spec"));
  assert.equal(await desk.evaluate(() => calls.filter((c) => c.method === "POST" && c.path === "/api/cards/r7/spec").length), 1, "the edit is one save; nothing is sent");
}));

// A folded list folds only where its arrow is: Guide keeps its page, and so does a phone's width.
test("a folded list leaves Guide and a narrow window their page", (t) => open(t, BRIDGE_STORIES, async (desk) => {
  await desk.setViewportSize({ width: 1300, height: 800 });
  await desk.click("#list-fold");
  assert.equal(await desk.$eval("#main", (m) => m.classList.contains("folded")), true, "the arrow folds the list");
  assert.equal(await desk.$eval("#list", (l) => getComputedStyle(l).display), "none");
  await desk.click("#me");
  await desk.click("#help");
  assert.ok(await desk.$eval("#detail", (d) => d.getBoundingClientRect().width) > 600, "Guide has the whole width");
  await desk.setViewportSize({ width: 700, height: 800 });
  assert.ok(await desk.$eval("#detail", (d) => d.getBoundingClientRect().width) > 600, "and so does a phone's width");
  await desk.evaluate(() => document.querySelector("#main").classList.remove("has-detail"));
  assert.notEqual(await desk.$eval("#list", (l) => getComputedStyle(l).display), "none", "with no item open there, the folded list shows");
}));

// A decision a developer made waits for approval; one of the design side does not.
const APPROVALS = (me = { role: "designer", email: "d@example.com", can: { decide: true, "approve-decision": true, build: true } }) => `<script>
const calls = [];
const ME_DECIDES = ${JSON.stringify(me)};
const decisions = [{ id: "D-1", text: "Search sits in the header", status: "active", side: "design", at: "2026-10-01T00:00:00Z", concepts: ["search"], author: { name: "Alice" } },
  { id: "D-2", text: "Limits reset weekly", status: "active", side: "developer", unapproved: true, at: "2026-10-02T00:00:00Z", concepts: ["limits"], author: { login: "dana" }, origin: { kind: "pr", label: "PR #40", url: "https://github.com/acme/widgets/pull/40" } },
  { id: "D-3", text: "Width: kept as built in PR #45", status: "active", side: "developer", at: "2026-10-03T00:00:00Z", concepts: ["width"], author: { email: "lou@example.com", role: "ui-dev-owner" },
    approved: { by: { email: "lou@example.com", name: "Lou", role: "ui-dev-owner" }, at: "2026-10-03T00:00:00Z" }, origin: { kind: "desk", label: "Accepted as built", card: "C-1", url: "https://github.com/acme/widgets/pull/45" } }];
const cards = [{ id: "C-1", kind: "change", title: "A new header", acked: true, summary: "Follows D-2.", source: { repo: "acme/widgets", pr: 45 } },
  { id: "C-7", kind: "request", title: "Show a daily spend bar", status: "prototype", created: "2026-11-05T09:00:00Z", request: { problem: "Show today's spend." },
    triage: { verdict: "design", reasons: [] }, variants: [], threads: [], prototype: { state: "failed" },
    conflicts: [{ decision: "D-2", why: "A daily bar suggests a daily reset.", status: "active", text: "Limits reset weekly" }] }];
window.platform = { async request({ method, path, body }) {
  calls.push({ method, path, body });
  const one = path.startsWith("/api/cards/") && cards.find((c) => c.id === decodeURIComponent(path.slice(11)));
  const answer = path === "/api/me" ? ME_DECIDES
    : path === "/api/cards" ? { cards } : path === "/api/agenda" ? { agenda: [] }
    : path.endsWith("/approve") ? { decision: { ...decisions[1], unapproved: false, approved: { by: { email: "d@example.com" }, at: "2026-11-06T10:00:00Z" } } }
    : path.startsWith("/api/decisions/") ? { decision: decisions.find((d) => d.id === path.slice(15)), refs: [] }
    : path.startsWith("/api/decisions") ? { decisions: /state=unapproved/.test(path) ? decisions.filter((d) => d.unapproved) : decisions }
    : one ? { card: one } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("a decision someone other than a designer made says Not approved in its peek, its row and its page; a designer approves it there; Not approved filters", (t) => open(t, APPROVALS(), async (desk) => {
  const base = desk.url().replace(/#.*$/, "");
  await desk.goto(`${base}#C-1`);
  await desk.waitForSelector('#detail a[data-ref="D-2"]');
  await desk.hover('#detail a[data-ref="D-2"]');
  await desk.waitForFunction(() => /Limits reset weekly/.test(document.querySelector("#peek")?.textContent || ""));
  assert.match(await desk.textContent("#peek"), /Not approved/, "the peek says it");
  await desk.mouse.move(0, 0);
  await desk.goto(`${base}#D-2`);
  await desk.waitForSelector("#detail [data-approve-decision]");
  assert.match(await desk.textContent("#detail .status"), /Not approved/, "its status box says it");
  assert.match(await desk.textContent('#list [data-decision="D-2"]'), /Not approved/, "its dot says it");
  assert.doesNotMatch(await desk.textContent('#list [data-decision="D-1"]'), /Not approved/, "a designer's does not");
  await desk.click("#detail [data-approve-decision]");
  await desk.waitForFunction(() => calls.some((c) => c.method === "POST" && c.path === "/api/decisions/D-2/approve"));
  await desk.click('[data-dstate="unapproved"]');
  await desk.waitForFunction(() => calls.some((c) => /state=unapproved/.test(c.path)));
  await desk.waitForSelector('#list [data-decision="D-2"]');
  assert.equal(await desk.$('#list [data-decision="D-1"]'), null, "the filter lists only the ones waiting");

  // A request with no options that goes against a decision builds only knowingly.
  await desk.goto(`${base}#C-7`);
  await desk.waitForSelector('#detail [data-act="build"]');
  await desk.click('#detail [data-act="build"]');
  await desk.waitForSelector("#confirm-dialog[open]");
  assert.match(await desk.textContent("#confirm-dialog"), /It goes against D-2/);
  const ok = desk.locator("#confirm-dialog .actions button", { hasText: "Build it" });
  await ok.click();
  await desk.waitForSelector("#confirm-dialog[open] .toast", { state: "attached" });
  assert.equal(await desk.evaluate(() => calls.filter((c) => c.method === "POST" && c.path === "/api/cards/C-7/actions").length), 0, "nothing goes while the box is unticked");
  await desk.check("#confirm-form [name=check2]");
  await ok.click();
  await desk.waitForFunction(() => calls.some((c) => c.method === "POST" && c.path === "/api/cards/C-7/actions"));
  assert.equal(await desk.evaluate(() => JSON.parse(calls.find((c) => c.method === "POST" && c.path === "/api/cards/C-7/actions").body).overrule), true);
}));

test("a UI dev owner approves a decision in its status box, and neither revokes nor restores one; its line names who approved it", (t) => open(t, APPROVALS({ role: "ui-dev-owner", email: "lou@example.com", can: { "approve-decision": true, decide: false } }), async (desk) => {
  const base = desk.url().replace(/#.*$/, "");
  await desk.goto(`${base}#D-2`);
  await desk.waitForSelector("#detail [data-approve-decision]");
  assert.equal(await desk.locator("#detail [data-revoke], #detail [data-restore]").count(), 0, "no Revoke…");
  await desk.click("#detail [data-approve-decision]");
  await desk.waitForFunction(() => calls.some((c) => c.method === "POST" && c.path === "/api/decisions/D-2/approve"));
  await desk.goto(`${base}#D-3`);
  await desk.waitForFunction(() => /approved by:/.test(document.querySelector("#detail .status")?.textContent || ""));
  assert.match(await desk.textContent("#detail .status"), /approved by:\s*Lou/);
  assert.equal(await desk.locator("#detail [data-approve-decision], #detail [data-revoke]").count(), 0, "approved: nothing to approve, and revoking is a designer's");
  // Their own decision waits for someone else: no Approve for its author.
  await desk.evaluate(() => { decisions.push({ id: "D-9", text: "Rows stay dense", status: "active", side: "developer", unapproved: true, at: "2026-10-04T00:00:00Z", concepts: ["rows"], author: { email: "LOU@example.com", role: "ui-dev-owner" }, origin: { kind: "desk", label: "Added on the Desk" } }); });
  await desk.goto(`${base}#D-9`);
  await desk.waitForFunction(() => /Rows stay dense/.test(document.querySelector("#detail")?.textContent || ""));
  assert.equal(await desk.locator("#detail [data-approve-decision]").count(), 0, "its author does not approve it");
}));

// An option that names the decisions it rests on, one of them revoked.
const BRIDGE_WHY = BRIDGE_STORIES
  .replace('{ id: "v2", name: "Badge", asset: "A-1", fidelity: "mockup" }] };', `{ id: "v2", name: "Badge", asset: "A-1", fidelity: "mockup" }],
  cited: { "D-3": { text: "Spend always shows per week", status: "active" }, "D-4": { text: "Totals in bold", status: "revoked" } } };
request.variants[0].reasons = [{ decision: "D-3", how: "The column reads per week.", parts: [{ selector: "#spend", label: "Spend column" }] }, { decision: "D-4", how: "The total is bold.", parts: [] }];`);

test("an option says why it looks as it does: its decisions on the request and in the workspace panel", (t) => open(t, BRIDGE_WHY, async (desk) => {
  await desk.click('[data-tab="requests"]');
  await desk.click('[data-card="r7"]');
  await desk.waitForSelector('details[data-sect="why"]');
  assert.equal(await desk.$eval('details[data-sect="why"]', (d) => d.open), false, "the section starts folded");
  assert.match(await desk.textContent('details[data-sect="why"] > summary'), /Why it looks like this\s*2\s*◆ D-3\s*◆ D-4/, "its head names the decisions");
  await desk.click('details[data-sect="why"] > summary');
  assert.match(await desk.textContent(".why-list"), /D-3[\s\S]*Spend always shows per week[\s\S]*The column reads per week[\s\S]*D-4[\s\S]*Totals in bold[\s\S]*No longer in force/);
  assert.equal(await desk.locator('.why-list .dtag.gone').count(), 1, "a revoked decision is crossed out");
  assert.equal(await desk.locator('.why-list [data-why="D-4"]').count(), 0, "a decision that shaped no part offers none to show");
  await desk.click('.why-list [data-why="D-3"]');
  await desk.waitForSelector("#ws-side .why");
  assert.equal(await desk.getAttribute('.reason[data-reason="D-3"]', "aria-current"), "true", "the decision clicked is picked in the workspace");
  assert.match(await desk.textContent("#ws-side .why"), /2 decisions[\s\S]*1 decision no longer in force[\s\S]*Spend column/);
  assert.match(await desk.textContent('.reason[data-reason="D-4"]'), /no longer holds/);
  await desk.click('.reason[data-reason="D-3"]');
  assert.equal(await desk.getAttribute('.reason[data-reason="D-3"]', "aria-current"), "false", "a second click lets it go");
  await desk.click("#ws-side .why [data-ws-why]");
  assert.match(await desk.textContent("#ws-side"), /2 decisions shaped this option/, "hidden, the panel keeps one line to bring it back");
  await desk.click("#ws-side [data-ws-why]");
  assert.equal(await desk.locator("#ws-side .why").count(), 1);
}));

// Two options of one request against the request's elements: one draws both and a part only it
// has, the other leaves one out and says why (docs/requests.md → The same elements in every option).
const BRIDGE_SHARED = BRIDGE_STORIES
  .replace('{ id: "v2", name: "Badge", asset: "A-1", fidelity: "mockup" }] };', `{ id: "v2", name: "Badge", asset: "A-1", fidelity: "mockup" }],
  shared_elements: [{ id: "banner", name: "Limit banner" }, { id: "card", name: "Provider card" }] };
request.variants[0].elements = [{ id: "banner", name: "Limit banner", change: "new", selector: "#spend" }, { id: "card", name: "Provider card", change: "changed", selector: "#spend" }, { id: "chart", name: "Trend chart", change: "new", selector: "#spend", only_here: "Only this option draws the trend." }];
request.variants[1].elements = [{ id: "card", name: "Provider card", change: "changed", selector: "#spend" }];
request.variants[1].left_out = [{ id: "banner", why: "The limit sits in each row instead." }];
request.variants[1].states = [{ id: "near", name: "Close to the limit", part: "Limit banner", element: "banner", asset: "A-1", selector: "#spend", version: 1, of: 1 }, { id: "hover", name: "Hovered", part: "Limit banner", asset: "A-1", selector: "#spend", version: 1, of: 1 }];`);

test("the options of a request line up: the same elements in one order, a part left out keeps its place and says why", (t) => open(t, BRIDGE_SHARED, async (desk) => {
  await desk.click('[data-tab="requests"]');
  await desk.click('[data-card="r7"]');
  await desk.waitForSelector("#detail .elements .eltile");
  const tiles = () => desk.$$eval("#detail .elements .eltile", (ts) => ts.map((t) => t.querySelector(".elname").textContent + (t.classList.contains("elgap") ? " ✕" : "")));
  assert.deepEqual(await tiles(), ["Limit banner", "Provider card", "Trend chart"]);
  assert.equal(await desk.textContent('#detail [data-el="chart"] .elmeta [data-tip="Only this option has it: Only this option draws the trend."]'), "Only in this option");
  assert.equal(await desk.locator('#detail [data-el="card"] .elmeta [data-tip^="Only this option"]').count(), 0, "a part of the request says nothing");
  assert.match(await desk.textContent("#detail .elements > summary"), /All elements\s*3/);
  await desk.click('.vtabs [data-variant="v2"]');
  await desk.waitForFunction(() => document.querySelectorAll("#detail .elements .eltile").length === 2);
  assert.deepEqual(await tiles(), ["Limit banner ✕", "Provider card"], "the part left out keeps its place, and states drawn of it before show no second tile");
  assert.match(await desk.textContent("#detail .elements .elgap"), /Not in this option\s*Limit banner\s*The limit sits in each row instead\./);
  assert.equal(await desk.locator("#detail .elements .elgap button").count(), 0, "it opens nothing");
  assert.match(await desk.textContent("#detail .elements > summary"), /All elements\s*1/, "the count is of the parts drawn");
}));

// The same option with nested parts: D-3 shaped the table and its Spend cell, the revoked D-4 its row.
const BRIDGE_WHY_NESTED = BRIDGE_WHY.replace('parts: [{ selector: "#spend", label: "Spend column" }] }, { decision: "D-4", how: "The total is bold.", parts: [] }',
  'parts: [{ selector: "#spend", label: "Spend column" }, { selector: "table", label: "Table" }] }, { decision: "D-4", how: "The total is bold.", parts: [{ selector: "tr", label: "Row" }] }');

test("the design tags the parts a decision shaped: the picked one framed solid, a nested part without a repeat, a revoked one red; a selected part names every decision it sits in", (t) => open(t, BRIDGE_WHY_NESTED, async (desk) => {
  await desk.click('[data-tab="requests"]');
  await desk.click('[data-card="r7"]');
  await desk.$eval('details[data-sect="why"]', (d) => { d.open = true; });
  await desk.click('.why-list [data-why="D-3"]');
  const frame = await (await desk.waitForSelector("#ws-frame")).contentFrame();
  await frame.waitForSelector("#spend");
  const tags = () => frame.evaluate(() => [...document.querySelectorAll("div")].filter((d) => /^rgb\((13, 125, 120|179, 38, 30)\)/.test(d.style.borderColor))
    .map((d) => ({ red: d.style.borderColor.startsWith("rgb(179"), solid: d.style.borderStyle === "solid", faint: d.style.opacity === "0.3", label: d.textContent })));
  await frame.waitForFunction(() => [...document.querySelectorAll("div")].filter((d) => /^rgb\((13, 125, 120|179, 38, 30)\)/.test(d.style.borderColor)).length === 3);
  assert.deepEqual(await tags(), [
    { red: false, solid: true, faint: false, label: "" },
    { red: false, solid: true, faint: false, label: "◆ D-3" },
    { red: true, solid: false, faint: true, label: "" },
  ], "D-3 picked: its table framed solid with its number, the Spend cell inside without a repeat, the revoked row red and faint");
  await desk.click('[data-ws-mode="select"]');
  await frame.waitForFunction(() => [...document.querySelectorAll("style")].some((x) => /cursor:[^}]*!important/.test(x.textContent))); // the tool's pointer reached the frame
  // On CI a pick sometimes never reaches the side panel (2 runs of many; the cause is not found):
  // a pick that did not arrive is clicked once or twice more. Clicking a part again only picks it again.
  for (let i = 0; i < 3 && !(await desk.$("#ws-side .why-sel")); i++) {
    await frame.click("#spend");
    await desk.waitForSelector("#ws-side .why-sel", { timeout: 5000 }).catch(() => {});
  }
  await desk.waitForSelector("#ws-side .why-sel");
  assert.match(await desk.textContent("#ws-side .why-sel"), /Why it is like this[\s\S]*D-3[\s\S]*Spend always shows per week[\s\S]*D-4[\s\S]*Totals in bold/,
    "the Spend cell names D-3 and the D-4 of the row it sits in");
  // A decision opens the workspace in Click through, though Select was used last.
  await desk.click("[data-ws-close]");
  await desk.$eval('details[data-sect="why"]', (d) => { d.open = true; });
  await desk.click('.why-list [data-why="D-3"]');
  await desk.waitForSelector('[data-ws-mode="off"][aria-pressed="true"]');
  assert.equal(await desk.locator('[data-ws-mode="select"][aria-pressed="true"]').count(), 0, "a decision opens the workspace in Click through");
}));

test("Draw design options asks how many, starting at the request's own count, and sends the one picked", async (t) => {
  const bridge = BRIDGE_STORIES.replace('status: "feedback"', 'status: "triage"').replace("can: { vote: true, comment: true }", "can: { vote: true, comment: true, explore: true }")
    .replace("calls.push({ method, path });", "calls.push({ method, path, body });").replace("async request({ method, path })", "async request({ method, path, body })");
  const run = await launch(t, bridge);
  if (!run) return;
  const { desk, posts, settled } = run;
  try {
    await desk.click('[data-tab="requests"]');
    // The frame keeps no storage, so Requests open on Your turn; this request is under Open.
    await desk.click('[data-filter="reqFilter:open"]');
    await desk.click('[data-card="r7"]');
    await desk.click('[data-act="explore"]');
    assert.equal(await desk.isChecked('#confirm-form input[name=choice][value="2"]'), true, "the request asked for two");
    const cf = (name) => desk.locator("#confirm-dialog .actions button", { hasText: name });
    await cf("Cancel").click();
    await settled("/api/cards/r7/actions", 0, "Cancel draws nothing");
    await desk.click('[data-act="explore"]');
    await desk.check('#confirm-form input[name=choice][value="4"]');
    await cf("Draw them").click();
    await desk.waitForFunction(() => calls.some((c) => c.method === "POST" && c.path === "/api/cards/r7/actions"));
    assert.deepEqual(JSON.parse((await posts("/api/cards/r7/actions"))[0].body), { action: "explore", note: "", count: 4 });
  } finally { await run.close(); }
});

// A designer's request from Slack with two options and three comments on the first: one done.
const BRIDGE_NOTES = `<script>
window.calls = [];
const at = new Date().toISOString();
const by = { email: "pat@example.com", role: "pm" };
const note = (id, kind, state, text, more = {}) => ({ id, kind, state, anchor: { variant: "v1", selector: "button", label: "Button “Save”", view: "2", view_name: "Billing" }, messages: [{ by, at, text }], ...more });
const request = { id: "r5", kind: "request", title: "Plans page", status: "feedback", created: at, triage: { verdict: "design", reasons: [] }, prototype: { state: "none" },
  origin: { channel: "slack", reporter: "Carla", url: "https://acme.slack.com/archives/C0123ABCD/p1" },
  variants: [{ id: "v1", name: "Tabs", asset: "A-1", fidelity: "wireframe" }, { id: "v2", name: "One page", asset: "A-1", fidelity: "wireframe" }],
  threads: [note("t1", "comment", "open", "Save is easy to miss", { messages: [{ by, at, text: "Save is easy to miss" }, { by: { email: "alice@example.com", role: "designer" }, at, text: "Agreed" }] }),
    note("t2", "concern", "open", "Too many tabs"),
    // Worked in: Design Desk's answer carries the place before and after, the change outlined on both.
    note("t3", "comment", "resolved", "Typo in the title", { messages: [{ by, at, text: "Typo in the title" }, { by: { agent: true }, at, text: "Fixed the title.",
      shots: [{ asset: "A-8", stage: "before", pair: "Title", caption: "", marks: [{ x: 0.25, y: 0, w: 0.5, h: 0.5 }] }, { asset: "A-9", stage: "after", pair: "Title", caption: "", marks: [{ x: 0.25, y: 0, w: 0.5, h: 0.5 }] }] }] })] };
const pic = (c) => ({ contentType: "image/svg+xml", encoding: "utf8", data: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"><rect width="4" height="3" fill="' + c + '"/></svg>' });
window.platform = { async request({ method, path, body }) {
  calls.push({ method, path, body });
  const answer = path === "/api/me" ? { role: "designer", email: "alice@example.com", slack_send: false, can: { comment: true, change: true, choose: true, share: true, vote: true } }
    : path === "/api/cards" ? { cards: [{ ...request, variants: 2, threads: undefined }] } : path === "/api/agenda" ? { agenda: [] }
    : path === "/api/cards/r5" ? { card: request }
    : path === "/api/cards/r5/work-in" ? { threads: JSON.parse(body).threads.map((id) => ({ id })), inbox: { id: "I-1" } }
    : path === "/api/cards/r5/drafts" ? { drafts: (window.drafts = method === "POST" ? [...(window.drafts || []), { id: "d" + calls.length, ...JSON.parse(body) }] : window.drafts || []) }
    : path === "/api/assets/A-1" ? { contentType: "text/html", encoding: "utf8", data: '<body><div data-view="1"><button>Next</button></div><div data-view="2"><button>Save</button></div></body>' }
    : path === "/api/assets/A-8" ? pic("red") : path === "/api/assets/A-9" ? pic("blue") : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("a worked-in note shows the place before and after, outlined, in the thread and in the workspace notes", async (t) => {
  const run = await launch(t, BRIDGE_NOTES);
  if (!run) return;
  const { desk } = run;
  // Both pictures of the answer: their labels, a loaded image each, and the after one's marks on both.
  const pictures = (root) => desk.$$eval(`${root} .changed figure`, (fs) => fs.map((f) => ({
    label: f.querySelector("figcaption b")?.textContent, loaded: Boolean(f.querySelector("img")?.src), marks: f.querySelectorAll(".mark").length })));
  const both = [{ label: "Before", loaded: true, marks: 1 }, { label: "After", loaded: true, marks: 1 }];
  const loaded = (root) => desk.waitForFunction((r) => { const imgs = [...document.querySelectorAll(`${r} .changed img`)]; return imgs.length === 2 && imgs.every((i) => i.src); }, root);
  try {
    await desk.click('[data-tab="requests"]');
    await desk.click('[data-card="r5"]');
    await desk.click("[data-convo] > summary");
    // Marked done, it folds to one line: who and their first words.
    assert.match(await desk.textContent("#th-t3 > summary"), /^Comment\s*pat@example\.com — Typo in the title\s*done$/, "a done conversation folds to who and its first words");
    await desk.click("#th-t3 > summary");
    await desk.waitForSelector("#th-t3 .changed");
    // Opened, it names its option and jumps to the part, as an open note does.
    assert.match(await desk.textContent("#th-t3 .head .chip"), /Option 1: Tabs/, "the option it is on");
    assert.equal(await desk.locator('#th-t3 .head [data-goto="t3"]').count(), 1, "the jump to the part");
    await loaded("#th-t3");
    assert.match(await desk.textContent("#th-t3 .changed"), /Title/, "the pair names the place");
    assert.deepEqual(await pictures("#th-t3"), both, "the thread shows before and after");
    assert.equal(await desk.locator("#th-t1 .changed").count(), 0, "a message without pictures shows none");

    // The jump to the part opens the workspace in Click through, though Select was used last.
    await desk.click('[data-act="workspace"]');
    await desk.click('[data-ws-mode="select"]');
    await desk.click("[data-ws-close]");
    if (!(await desk.isVisible('#th-t3 .head [data-goto="t3"]'))) await desk.click("#th-t3 > summary");
    await desk.click('#th-t3 .head [data-goto="t3"]');
    await desk.waitForSelector('[data-ws-mode="off"][aria-pressed="true"]');
    assert.equal(await desk.locator('[data-ws-mode="select"][aria-pressed="true"]').count(), 0, "a note's part opens the workspace in Click through");
    await desk.click("[data-ws-close]");

    await desk.click('[data-act="workspace"]');
    await desk.waitForSelector("#ws-side .notes");
    await desk.click('[data-ws-filter="done"]');
    await desk.click('[data-ws-note="t3"]');
    await desk.waitForSelector("#ws-pop .changed");
    await loaded("#ws-pop");
    assert.deepEqual(await pictures("#ws-pop"), both, "the comment opened in place shows before and after");
  } finally {
    await run.close();
  }
});

test("notes in the workspace: open and done, a whole conversation, added to the feedback together; no winner to pick; designs go to the Slack thread", async (t) => {
  const run = await launch(t, BRIDGE_NOTES);
  if (!run) return;
  const { desk, posts } = run;
  const sent = async (path, n) => { await desk.waitForFunction(([p, k]) => calls.filter((c) => c.method === "POST" && c.path === p).length === k, [path, n]); return JSON.parse((await posts(path))[n - 1].body); };
  try {
    await desk.click('[data-tab="requests"]');
    await desk.click('[data-card="r5"]');
    await desk.waitForSelector('[data-act="workspace"]');
    assert.equal(await desk.locator("[data-choose]").count(), 0, "no option is picked as the winner");
    assert.deepEqual(await desk.locator(".vbar [data-vote]").evaluateAll((xs) => xs.map((x) => x.dataset.vote)), ["prefer", "dislike", "concern"], "at Team feedback people vote for, against or with a concern");
    assert.equal(await desk.locator('[data-work-in="t1"]').count(), 1, "a comment on an option can be worked in from the thread");
    assert.match(await desk.textContent('[data-goto="t1"]'), /Billing/, "a note names the view it is on");

    // One Slack button, under the request's ⋯; without the Slack app for votes, its dialog only sends the designs.
    assert.equal(await desk.locator('#detail [data-act="slack"]').count(), 1, "Send to Slack is in one place on the request");
    await desk.evaluate(() => { document.querySelector("#detail details.more").open = true; });
    await desk.click('#detail details.more [data-act="slack"]');
    assert.match(await desk.textContent("#sl-send-hint"), /Slack thread this request came from/);
    assert.equal(await desk.locator("#sl-mode").isHidden(), true, "a vote is not offered without the Slack app");
    await desk.locator("#slack-dialog .actions button", { hasText: "Send" }).click();
    assert.deepEqual(await sent("/api/cards/r5/actions", 1), { action: "slack-send", note: JSON.stringify({ variants: "all", note: "" }) });

    await desk.waitForSelector('[data-act="workspace"]');
    await desk.click('[data-act="workspace"]');
    await desk.waitForSelector("#ws-side .notes");
    const shown = () => desk.$$eval("#ws-side [data-ws-note]", (ns) => ns.map((n) => n.dataset.wsNote));
    assert.deepEqual(await shown(), ["t1", "t2"], "Open lists what is not done");
    await desk.click('[data-ws-filter="done"]');
    assert.deepEqual(await shown(), ["t3"]);
    await desk.click('[data-ws-note="t3"]');
    await desk.click('#ws-pop [data-reopen="t3"]');
    await desk.waitForFunction(() => calls.some((c) => c.method === "POST" && c.path === "/api/threads/t3/reopen"));
    await desk.click('[data-ws-filter="open"]');
    await desk.click('[data-ws-note="t1"]');
    await desk.waitForSelector("#ws-pop:not([hidden])");
    assert.match(await desk.textContent("#ws-pop"), /Save is easy to miss[\s\S]*Agreed/, "a picked note opens its whole conversation in place");
    await desk.fill('#ws-pop [data-reply="t1"]', "Make it primary");
    await desk.click('#ws-pop [data-send-reply="t1"]');
    assert.deepEqual(await sent("/api/threads/t1/messages", 1), { text: "Make it primary" });
    // Add all to my feedback: each comment waits there, worked in when the feedback goes with Request changes.
    await desk.waitForSelector('#ws-side [data-work-in="t1,t2"]');
    assert.match(await desk.textContent('#ws-side [data-work-in="t1,t2"]'), /Add all 2 to my feedback/);
    await desk.click('#ws-side [data-work-in="t1,t2"]');
    await sent("/api/cards/r5/drafts", 2);
    assert.deepEqual((await posts("/api/cards/r5/drafts")).map((x) => JSON.parse(x.body)), [{ work_in: "t1" }, { work_in: "t2" }]);
    assert.equal((await posts("/api/cards/r5/work-in")).length, 0, "nothing worked in at once");
  } finally {
    await run.close();
  }
});

// The review bar a build puts into every design (toolkit/chrome/review-bar.html), in the
// workspace's frame: it acts in Select mode, and only a click on the design picks.
const BAR = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "toolkit", "chrome", "review-bar.html"), "utf8");
const WITH_BAR = `<body>${BAR}<div data-view="1" data-view-name="Start"><button data-clickable>Next</button></div><div data-view="2" data-view-name="Billing"><button>Save</button></div></body>`;
// The second option has the same Billing screen under another number, and a Plans screen the first lacks.
const WITH_BAR_2 = `<body>${BAR}<div data-view="1" data-view-name="Start"><button>Next</button></div><div data-view="2" data-view-name="Plans"><button>Pick</button></div><div data-view="3" data-view-name="Billing"><button>Pay</button></div></body>`;
const BRIDGE_BAR = `<script>
window.calls = [];
const at = new Date().toISOString();
const request = { id: "r6", kind: "request", title: "Plans page", status: "feedback", created: at, triage: { verdict: "design", reasons: [] }, prototype: { state: "none" },
  variants: [{ id: "v1", name: "Tabs", asset: "A-1", fidelity: "wireframe", elements: [{ id: "save", name: "Save button", change: "new", selector: '[data-view="2"] button', view: "2", view_name: "Billing" }] }, { id: "v2", name: "One page", asset: "A-2", fidelity: "wireframe" }], threads: [] };
window.platform = { async request({ method, path, body }) {
  calls.push({ method, path, body });
  const answer = path === "/api/me" ? { role: "designer", email: "alice@example.com", can: { comment: true, change: true, choose: true } }
    : path === "/api/cards" ? { cards: [{ ...request, variants: 2, threads: undefined }] } : path === "/api/agenda" ? { agenda: [] }
    : path === "/api/cards/r6" ? { card: request }
    : path === "/api/assets/A-1" ? { contentType: "text/html", encoding: "utf8", data: ${JSON.stringify(WITH_BAR).replace(/</g, "\\u003c")} }
    : path === "/api/assets/A-2" ? { contentType: "text/html", encoding: "utf8", data: ${JSON.stringify(WITH_BAR_2).replace(/</g, "\\u003c")} } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("in Select mode the review bar acts: a hover or a click on it picks nothing, a click on the design picks; an element of the option has every state drawn", async (t) => {
  // Tabs has an earlier version, to pick in the version picker.
  const run = await launch(t, BRIDGE_BAR.replace("can: { comment: true,", "can: { revise: true, comment: true,").replace('name: "Tabs", asset: "A-1",', 'name: "Tabs", asset: "A-1", version: 2, history: [{ version: 1, asset: "A-1" }],'));
  if (!run) return;
  const { top, desk, posts } = run;
  try {
    await desk.click('[data-tab="requests"]');
    await desk.click('[data-card="r6"]');
    await desk.click('[data-act="workspace"]');
    const frame = await (await desk.waitForSelector("#ws-frame")).contentFrame();
    await frame.waitForSelector('#review [data-review-view="2"]', { state: "attached" });
    // The workspace opens in Click through: the design acts as it is until Select is pressed.
    assert.equal(await desk.getAttribute('[data-ws-mode="off"]', "aria-pressed"), "true", "Click through is the tool picked on opening");
    const tool = () => frame.evaluate(() => [...document.querySelectorAll("style")].some((x) => /cursor:[^}]*!important/.test(x.textContent)));
    assert.equal(await tool(), false, "the design keeps its own pointer");
    // The design's own bar is hidden in the workspace: its pages are in the Desk's bar above the design.
    assert.equal(await frame.isHidden("#review"), true, "the design's own bar is hidden");
    await desk.waitForSelector('[data-ws-page="2"]');
    assert.match(await desk.textContent(".ws-pages"), /Pages[\s\S]*Start[\s\S]*Billing/, "the design's pages are named above it");
    await desk.click('[data-ws-mode="select"]');
    await frame.waitForFunction(() => [...document.querySelectorAll("style")].some((x) => /cursor:[^}]*!important/.test(x.textContent))); // Select mode reached the frame
    await desk.click('[data-ws-panel="props"]');
    // The frame tints and outlines what the pointer is on.
    await frame.hover('[data-view="1"] button');
    await frame.waitForFunction(() => [...document.querySelectorAll("div")].some((d) => d.style.zIndex === "2147483646" && d.style.opacity === "1"));

    await desk.click('[data-ws-page="2"]');
    await frame.waitForFunction(() => /review-shown/.test(document.querySelector('[data-view="2"]').className));
    assert.equal(await desk.getAttribute('[data-ws-page="2"]', "aria-selected"), "true", "the page picked shows as picked");
    assert.equal(await desk.textContent("#ws-side .sel b"), "Nothing selected", "a move to another page picks nothing");

    await frame.click('[data-view="2"] button');
    await desk.waitForFunction(() => /Save/.test(document.querySelector("#ws-side .sel b")?.textContent || ""));
    assert.match(await desk.textContent("#ws-side .sel"), /on Billing/, "a click on the design picks it, with its view");

    // The part picked is let go once it no longer shows, and by Click through.
    const solid = () => frame.evaluate(() => [...document.querySelectorAll("div")].some((d) => d.style.borderStyle === "solid" && d.textContent === "Button"));
    assert.equal(await solid(), true, "the part picked is framed, named by its kind");
    await desk.click('[data-ws-page="1"]');
    await desk.waitForFunction(() => document.querySelector("#ws-side .sel b")?.textContent === "Nothing selected");
    assert.equal(await solid(), false, "another page of the design lets the part go");
    // Closed by the design itself, as a menu closes: hidden or fully transparent, it or a box round it.
    const picked = () => desk.waitForFunction(() => document.querySelector("#ws-side .sel b")?.textContent !== "Nothing selected");
    const cleared = () => desk.waitForFunction(() => document.querySelector("#ws-side .sel b")?.textContent === "Nothing selected");
    for (const [what, css] of [["opacity", "opacity:0"], ["visibility", "visibility:hidden"], ["display", "display:none"]]) {
      await frame.click('[data-view="1"] button');
      await picked();
      await frame.evaluate((c) => { document.querySelector('[data-view="1"]').style.cssText = c; }, css);
      await cleared();
      assert.equal(await solid(), false, `a part closed by ${what} is let go`);
      await frame.evaluate(() => { document.querySelector('[data-view="1"]').style.cssText = ""; });
    }
    // A part the design draws again stays selected: it is found again by its path.
    await frame.click('[data-view="1"] button');
    await picked();
    await frame.evaluate(() => { const b = document.querySelector('[data-view="1"] button'); b.replaceWith(b.cloneNode(true)); });
    await top.waitForTimeout(1000);
    assert.notEqual(await desk.textContent("#ws-side .sel b"), "Nothing selected", "a part drawn again keeps its selection");
    assert.equal(await solid(), true, "and its frame");
    // Another version lets the part go.
    await desk.selectOption("#ws-version", "1");
    await cleared();
    await frame.waitForFunction(() => ![...document.querySelectorAll("div")].some((d) => d.style.borderStyle === "solid" && d.textContent === "Button"));
    await desk.selectOption("#ws-version", "2");
    await frame.click('[data-view="1"] button');
    await picked();
    await desk.click('[data-ws-mode="off"]');
    assert.equal(await desk.textContent("#ws-side .sel b"), "Nothing selected", "Click through lets the part go");
    await frame.waitForFunction(() => ![...document.querySelectorAll("style")].some((x) => /cursor:[^}]*!important/.test(x.textContent)));
    assert.equal(await solid(), false, "and its frame leaves the design");

    // Draw every state is an element's, under the option: the workspace has none; the element's
    // dialog sends the option, the element and its part.
    assert.equal(await desk.locator('#ws-side [data-act="states"]').count(), 0, "the workspace has no Draw every state");
    await desk.click("[data-ws-close]");
    await desk.click('#detail [data-el="save"]');
    await desk.waitForSelector("#element-dialog[open] [data-el-states]");
    assert.match(await desk.textContent("#element-dialog"), /Save button[\s\S]*New[\s\S]*Tabs · version 2[\s\S]*Open in design workspace[\s\S]*New[\s\S]*As Tabs draws it, version 2/);
    assert.equal(await desk.textContent("#element-dialog [data-el-states]"), "Draw all states", "none is drawn yet");
    await desk.click("#element-dialog [data-el-states]");
    await desk.fill("#confirm-form [name=note]", "The error first.");
    await desk.locator("#confirm-dialog .actions button", { hasText: "Draw the states" }).click();
    await desk.waitForFunction(() => calls.some((c) => c.method === "POST" && c.path === "/api/cards/r6/actions"));
    const body = JSON.parse((await posts("/api/cards/r6/actions"))[0].body);
    assert.deepEqual([body.action, body.note, body.variant, body.element, body.part.text, body.part.label, body.part.view, body.part.view_name, body.part.selector], ["states", "The error first.", "v1", "save", "Save button", "Save button", "2", "Billing", '[data-view="2"] button']);
  } finally {
    await run.close();
  }
});

// An element's dialog: the part before (from the product, else cut from how it looks today) beside
// after, one picture for a new part, the button that takes it from the product, and the way into
// the design workspace at the part (docs/desk-page.md → The element dialog).
const BEFORE_PAGE = `<!doctype html><html><body><div data-view="1" data-view-name="Agents"><div id="card" style="width:300px;height:80px;background:#36c">Agent</div><p id="label">Limit</p><p id="added">New</p></div></body></html>`;
const NOW_PAGE = `<!doctype html><html><body><div data-view="1"><div id="card" style="width:300px;height:80px;background:#999">Agent today</div><p id="label">Limit today</p></div></body></html>`;
const SHOT = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="#000"/></svg>`;
const bridgeBefore = ({ me = 'role: "designer", email: "alice@example.com", screens: true, can: { comment: true, change: true, before: true }', states = "[]", threads = "" } = {}) => `<script>
window.calls = [];
const at = new Date().toISOString();
const request = { id: "r7", kind: "request", title: "Agent card", status: "feedback", created: at, triage: { verdict: "design", reasons: [] }, prototype: { state: "none" },
  shared_elements: [{ id: "card", name: "Agent card" }, { id: "label", name: "Limit label" }, { id: "added", name: "Added note" }],
  now: { asset: "A-now", name: "Agents", at, elements: [{ id: "card", selector: "#card", view: 1, view_name: "Agents" }, { id: "label", selector: "#label", view: 1, view_name: "Agents" }] },
  before_shots: [{ id: "card", asset: "A-shot", source: "instance", ref: "main", commit: "4286de5", at }],
  variants: [{ id: "v1", name: "Calm", asset: "A-1", fidelity: "mockup", version: 2, states: ${states}, elements: [
    { id: "card", name: "Agent card", change: "changed", how: "Calmer.", selector: "#card", view: "1", view_name: "Agents" },
    { id: "label", name: "Limit label", change: "changed", how: "Shorter.", selector: "#label", view: "1", view_name: "Agents" },
    { id: "added", name: "Added note", change: "new", how: "Says which limit stops first.", selector: "#added", view: "1", view_name: "Agents" }] }],
  threads: [
    { id: "T-1", kind: "comment", state: "open", anchor: { variant: "v1", selector: "#label", label: "Limit label" }, messages: [{ by: { name: "Pat Lee" }, at, text: "Shorter still?" }, { by: { agent: true }, at, text: "Yes." }] },
    { id: "T-2", kind: "comment", state: "open", anchor: { variant: "v1", selector: "#card", label: "Agent card" }, messages: [{ by: { name: "Pat Lee" }, at, text: "On the card." }] },
    { id: "T-3", kind: "comment", state: "resolved", anchor: { variant: "v1", selector: "#label", label: "Limit label" }, messages: [{ by: { name: "Pat Lee" }, at, text: "Done long ago." }] }${threads}],
  waiting: [] };
window.platform = { async request({ method, path, body }) {
  calls.push({ method, path, body });
  const answer = path === "/api/me" ? { ${me} }
    : path === "/api/cards" ? { cards: [{ ...request, variants: 1, threads: undefined }] } : path === "/api/agenda" ? { agenda: [] }
    : path === "/api/cards/r7" ? { card: request }
    : path === "/api/cards/r7/actions" ? { inbox: { kind: "explore", scope: "before" } }
    : path === "/api/cards/r7/drafts" ? { drafts: (window.drafts = method === "POST" ? [...(window.drafts || []), { id: "d" + calls.length, ...JSON.parse(body), at: "2026-11-18T10:00:00Z" }] : window.drafts || []) }
    : path === "/api/assets/A-1" ? { contentType: "text/html", encoding: "utf8", data: ${JSON.stringify(BEFORE_PAGE).replace(/</g, "\\u003c")} }
    : path === "/api/assets/A-now" ? { contentType: "text/html", encoding: "utf8", data: ${JSON.stringify(NOW_PAGE).replace(/</g, "\\u003c")} }
    : path === "/api/assets/A-shot" ? { contentType: "image/svg+xml", encoding: "utf8", data: ${JSON.stringify(SHOT).replace(/</g, "\\u003c")} } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("an element's dialog shows the part before and after, says where before came from, and opens the workspace at the part", async (t) => {
  const run = await launch(t, bridgeBefore());
  if (!run) return;
  const { desk, posts } = run;
  try {
    await desk.click('[data-card="r7"]');
    // A part with a picture from the product: that picture, where it came from, and Take it again.
    await desk.click('#detail [data-el="card"]');
    await desk.waitForSelector("#element-dialog[open] .el-pair");
    const card = await desk.textContent("#element-dialog");
    assert.match(card, /Before[\s\S]*The product at main \(4286de5\), with made-up data[\s\S]*Take it again[\s\S]*After[\s\S]*As Calm draws it, version 2/);
    assert.equal(await desk.locator("#element-dialog .el-col:first-child img[data-asset='A-shot']").count(), 1);
    // After is drawn wide and scaled into its box, so the part is laid out as on a screen.
    await desk.waitForFunction(() => /scale\(/.test(document.querySelector("#element-dialog .el-col:last-child iframe[data-snip-wide]")?.style.transform || ""));
    await desk.click("[data-el-close]");
    // A part with only how it looks today: cut from that drawing, said to be redrawn.
    await desk.click('#detail [data-el="label"]');
    await desk.waitForSelector("#element-dialog[open] .el-pair");
    assert.match(await desk.textContent("#element-dialog"), /Before[\s\S]*Redrawn from the code by Design Desk[\s\S]*Take it from the product/);
    assert.deepEqual(await desk.$eval("#element-dialog .el-col:first-child iframe", (f) => [f.dataset.snipAsset, f.dataset.snipSel, f.hasAttribute("data-snip-wide")]), ["A-now", "#label", true]);
    await desk.click('#element-dialog [data-act="take-before"]');
    await desk.waitForFunction(() => calls.some((c) => c.method === "POST" && c.path === "/api/cards/r7/actions"));
    const body = JSON.parse((await posts("/api/cards/r7/actions"))[0].body);
    assert.deepEqual([body.action, body.element], ["take-before", "label"]);
    // A part the option adds: one picture, New, nothing to take.
    if (await desk.locator("#element-dialog[open]").count()) await desk.click("[data-el-close]");
    await desk.click('#detail [data-el="added"]');
    await desk.waitForSelector("#element-dialog[open] .el-pair.one");
    // Its one picture spans the dialog, so its head ends where a pair's does.
    const [pairRight, headRight] = await desk.$eval("#element-dialog", (d) => [d.querySelector(".el-pair.one").getBoundingClientRect().right, d.querySelector(".elbar [data-el-close]").getBoundingClientRect().right]);
    assert.ok(Math.abs(pairRight - headRight) < 2, `it ends where the header does: ${pairRight} and ${headRight}`);
    const added = await desk.textContent("#element-dialog .el-pair");
    assert.match(added, /New/);
    assert.doesNotMatch(added, /Before|Take it/);
    // Open in design workspace: the option, the part selected.
    await desk.click("#element-dialog [data-el-ws]");
    await desk.waitForSelector("#ws-frame");
    assert.equal(await desk.locator("#element-dialog[open]").count(), 0, "the dialog closes");
    await desk.waitForFunction(() => /Selected\s*Added note/.test(document.querySelector("#ws-side")?.textContent || ""));
  } finally {
    await run.close();
  }
});

// A part with no picture of its own is cut live from its option's page, in All elements, in the
// element dialog and enlarged alike: on its own view (the review bar makes the view buttons only once
// the page has loaded) and laid out wide, so a part only a wide screen shows has its size
// (docs/desk-page.md → The element dialog).
const PART_VIEWS_PAGE = `<!doctype html><html><head><style>@media (max-width: 1279px) { .wide-only { display: none } }</style></head><body>${BAR}
<div data-view="1" data-view-name="Closed"><header class="wide-only"><span id="tip" style="display:inline-block;padding:8px">Notifications</span></header><p>Home</p></div>
<div data-view="2" data-view-name="Open"><h2 id="panel-title">Notifications</h2><button id="deny">Deny all</button></div></body></html>`;
const bridgePartViews = `<script>
window.calls = [];
const at = new Date().toISOString();
const request = { id: "r8", kind: "request", title: "Notifications panel", status: "feedback", created: at, triage: { verdict: "design", reasons: [] }, prototype: { state: "none" },
  variants: [{ id: "v1", name: "Panel", asset: "A-1", fidelity: "mockup", version: 1, elements: [
    { id: "tip", name: "Bell tooltip", change: "new", selector: "#tip", view: "1", view_name: "Closed" },
    { id: "title", name: "Panel title", change: "new", selector: "#panel-title", view: "2", view_name: "Open" },
    { id: "deny", name: "Deny all", change: "new", selector: "#deny", view: "2", view_name: "Open" }] }],
  threads: [], waiting: [] };
window.platform = { async request({ method, path, body }) {
  calls.push({ method, path, body });
  const answer = path === "/api/me" ? { role: "designer", email: "alice@example.com", can: { comment: true, change: true } }
    : path === "/api/cards" ? { cards: [{ ...request, variants: 1, threads: undefined }] } : path === "/api/agenda" ? { agenda: [] }
    : path === "/api/cards/r8" ? { card: request }
    : path === "/api/assets/A-1" ? { contentType: "text/html", encoding: "utf8", data: ${JSON.stringify(PART_VIEWS_PAGE).replace(/</g, "\\u003c")} } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("a part cut from its option shows on its own view and at a desktop width, in All elements, its dialog and enlarged", async (t) => {
  const run = await launch(t, bridgePartViews);
  if (!run) return;
  const { desk } = run;
  // The part in a frame: shown, with a size, and the design scaled to it.
  const drawn = async (f, sel) => {
    const frame = await (await desk.waitForSelector(f)).contentFrame();
    await frame.waitForFunction((s) => { const e = document.querySelector(s), r = e?.getBoundingClientRect();
      return !!r && r.width > 0 && r.height > 0 && /scale\(/.test(document.body.style.transform); }, sel, { timeout: 5000 })
      .catch(() => assert.fail(`${sel} has no size in ${f}`));
  };
  try {
    await desk.click('[data-card="r8"]');
    await desk.waitForSelector("#detail .elgrid");
    for (const [id, sel] of [["tip", "#tip"], ["title", "#panel-title"], ["deny", "#deny"]]) await drawn(`#detail [data-el="${id}"] iframe`, sel);
    // The dialog's picture is the same cut, and so is the part enlarged.
    await desk.click('#detail [data-el="deny"]');
    await drawn("#element-dialog[open] .el-col iframe", "#deny");
    await desk.click("[data-el-close]");
    await desk.click('#detail [data-el="tip"]');
    await drawn("#element-dialog[open] .el-col iframe", "#tip");
    await desk.click("#element-dialog[open] .el-pic[data-zoom-snip]");
    await drawn(".zoom .zoomframe", "#tip");
  } finally {
    await run.close();
  }
});

test("an element's dialog lists the part's open comments and comments on the part", async (t) => {
  const run = await launch(t, bridgeBefore());
  if (!run) return;
  const { desk, posts } = run;
  try {
    await desk.click('[data-card="r7"]');
    await desk.click('#detail [data-el="label"]');
    await desk.waitForSelector("#element-dialog[open] .el-talk");
    const talk = await desk.textContent("#element-dialog .el-talk");
    assert.match(talk, /Comments · 1[\s\S]*Pat Lee[\s\S]*Shorter still\?[\s\S]*1 reply/);
    assert.doesNotMatch(talk, /On the card|Done long ago/, "not another part's, nor one marked done");
    // One primary action in the dialog (desk/guidelines.html → Buttons): Add to feedback, as in the workspace.
    assert.deepEqual(await desk.$$eval("#element-dialog .btn.primary", (bs) => bs.map((b) => b.textContent.trim())), ["Add to feedback"]);
    await desk.click("#element-dialog [data-el-comment]");
    assert.equal((await posts("/api/cards/r7/threads")).length, 0, "nothing written, nothing sent");
    await desk.fill("#el-text", "Make the label shorter");
    await desk.click("#element-dialog [data-el-comment]");
    await desk.waitForFunction(() => calls.some((c) => c.method === "POST" && c.path === "/api/cards/r7/threads"));
    const body = JSON.parse((await posts("/api/cards/r7/threads"))[0].body);
    assert.deepEqual([body.kind, body.text, body.anchor.variant, body.anchor.selector, body.anchor.label, body.anchor.view, body.anchor.view_name], ["comment", "Make the label shorter", "v1", "#label", "Limit label", "1", "Agents"]);
    // Add to feedback keeps a note on the part, with the same anchor, until the feedback is sent.
    await desk.fill("#el-text", "Bigger, too");
    await desk.click("#element-dialog [data-el-draft]");
    await desk.waitForSelector("#element-dialog .el-drafts .dbub");
    const draft = JSON.parse((await posts("/api/cards/r7/drafts"))[0].body);
    assert.deepEqual([draft.text, draft.anchor.variant, draft.anchor.selector, draft.anchor.label], ["Bigger, too", "v1", "#label", "Limit label"]);
    assert.match(await desk.textContent("#element-dialog .el-drafts"), /Not sent yet[\s\S]*Bigger, too/);
    assert.equal(await desk.inputValue("#el-text"), "", "the box is empty again");
    // A note in the list opens the design workspace at it.
    await desk.click('#element-dialog [data-goto="T-1"]');
    await desk.waitForSelector("#ws-frame");
    assert.equal(await desk.locator("#element-dialog[open]").count(), 0, "the dialog closes");
  } finally {
    await run.close();
  }
});

// An element's states in its dialog (docs/desk-page.md → The element dialog): a switcher over After,
// All states folded under the pictures, and the button that draws them beside the switcher.
const CARD_STATES = (hoverOf = 2) => JSON.stringify([
  { id: "hover", element: "card", part: "Agent card", name: "Hovered", how: "The pointer rests on it.", asset: "A-1", selector: "#card", of: hoverOf },
  { id: "error", element: "card", part: "Agent card", name: "Failed", how: "It could not load.", shot: "A-shot", of: 2 }]);
const REVISER = 'role: "designer", email: "alice@example.com", screens: true, can: { comment: true, change: true, before: true, revise: true }';

test("an element's dialog steps through its states over After, and All states shows them all at once", async (t) => {
  const run = await launch(t, bridgeBefore({ me: REVISER, states: CARD_STATES(1) }));
  if (!run) return;
  const { desk } = run;
  try {
    await desk.click('[data-card="r7"]');
    await desk.click('#detail [data-el="card"]');
    await desk.waitForSelector("#element-dialog[open] #el-state");
    const after = () => desk.$eval("#element-dialog .el-col:last-child", (x) => ({ note: x.querySelector(".el-from").textContent, frame: x.querySelector("iframe")?.dataset.snipAsset || null, img: x.querySelector("img")?.dataset.asset || null }));
    assert.equal(await desk.inputValue("#el-state"), "", "it opens as designed");
    assert.deepEqual(await desk.$$eval("#el-state option", (os) => os.map((o) => o.textContent)), ["As designed", "Hovered", "Failed"], "As designed first, then the option's order");
    assert.match((await after()).note, /As Calm draws it, version 2/);
    // The arrows step, and go round; only After changes.
    await desk.click('#element-dialog [data-el-step="1"]');
    assert.equal(await desk.inputValue("#el-state"), "hover");
    assert.deepEqual(await after(), { note: "Hovered · The pointer rests on it. drawn for an earlier version", frame: "A-1", img: null });
    await desk.click('#element-dialog [data-el-step="1"]');
    assert.deepEqual(await after(), { note: "Failed · It could not load.", frame: null, img: "A-shot" });
    assert.equal(await desk.locator("#element-dialog .el-col:first-child img[data-asset='A-shot']").count(), 1, "Before stays the product's");
    await desk.click('#element-dialog [data-el-step="1"]');
    assert.equal(await desk.inputValue("#el-state"), "", "past the last state, back to As designed");
    await desk.click('#element-dialog [data-el-step="-1"]');
    assert.equal(await desk.inputValue("#el-state"), "error", "and back round the other way");
    await desk.selectOption("#el-state", "hover");
    assert.match((await after()).note, /^Hovered/);
    // All states starts folded; opened, full mode shows a card per state with its use case; the one shown is ringed.
    assert.equal(await desk.$eval("#element-dialog [data-el-all]", (d) => d.open), false, "it starts folded");
    await desk.click("#element-dialog .el-all > summary");
    assert.deepEqual(await desk.$$eval("#element-dialog .el-all [data-el-pick]", (bs) => bs.map((b) => [b.dataset.elPick, b.getAttribute("aria-pressed")])), [["", "false"], ["hover", "true"], ["error", "false"]]);
    assert.match(await desk.textContent("#element-dialog .el-all"), /As designed[\s\S]*Hovered[\s\S]*Not tied to a use case[\s\S]*Failed/);
    await desk.click('#element-dialog .el-all [data-el-pick="error"]');
    assert.equal(await desk.inputValue("#el-state"), "error", "a card picked shows in After, and the switcher agrees");
    assert.equal(await desk.locator("#element-dialog .el-all .el-shown.on [data-el-pick='error']").count(), 1);
    // Some states are of an earlier version: Redraw states, beside the switcher.
    assert.equal(await desk.textContent("#element-dialog .el-head [data-el-states]"), "Redraw states");
    // Opened, it stays open for the next part opened; folded again, folded.
    await desk.click("[data-el-close]");
    await desk.click('#detail [data-el="card"]');
    await desk.waitForSelector("#element-dialog[open] #el-state");
    assert.equal(await desk.$eval("#element-dialog [data-el-all]", (d) => d.open), true, "the fold keeps its choice while the page is open");
    await desk.click("#element-dialog .el-all > summary");
    await desk.click("[data-el-close]");
    await desk.click('#detail [data-el="card"]');
    await desk.waitForSelector("#element-dialog[open] #el-state");
    assert.equal(await desk.$eval("#element-dialog [data-el-all]", (d) => d.open), false, "and folded again");
    assert.equal(await desk.inputValue("#el-state"), "", "a dialog opened anew shows the part as designed");
  } finally {
    await run.close();
  }
});

test("in simple mode All states is tiles; the button draws all states, or is gone once all are current", async (t) => {
  const run = await launch(t, bridgeBefore({ me: `${REVISER}, simple: true`, states: CARD_STATES(2) }));
  if (!run) return;
  const { desk } = run;
  try {
    await desk.click('[data-card="r7"]');
    await desk.click('#detail [data-el="card"]');
    await desk.waitForSelector("#element-dialog[open] #el-state");
    assert.equal(await desk.$eval("#element-dialog [data-el-all]", (d) => d.open), false, "it starts folded");
    assert.equal(await desk.locator("#element-dialog .el-all .catalog").count(), 0, "no catalogue cards");
    assert.deepEqual(await desk.$$eval("#element-dialog .el-grid .el-tile", (bs) => bs.map((b) => b.textContent.trim())), ["As designed", "Hovered", "Failed"]);
    assert.equal(await desk.locator("#element-dialog [data-el-states]").count(), 0, "every state is current: nothing to draw");
    await desk.click("#element-dialog .el-all > summary");
    await desk.click('#element-dialog .el-tile[data-el-pick="error"]');
    assert.equal(await desk.inputValue("#el-state"), "error");
    assert.equal(await desk.getAttribute('#element-dialog .el-tile[data-el-pick="error"]', "aria-pressed"), "true");
    await desk.click("[data-el-close]");
    // A part with no state drawn: no switcher, no fold, Draw all states.
    await desk.click('#detail [data-el="label"]');
    await desk.waitForSelector("#element-dialog[open] [data-el-states]");
    assert.equal(await desk.textContent("#element-dialog .el-head [data-el-states]"), "Draw all states");
    assert.equal(await desk.locator("#element-dialog #el-state, #element-dialog [data-el-all]").count(), 0);
  } finally {
    await run.close();
  }
});

// The element dialog's header stays while it scrolls, and steps through the option's elements in
// the order of the All elements tiles, round; another element opens as designed, and what was
// being written stays with its element (docs/desk-page.md → The element dialog).
test("an element's dialog keeps its header and steps to the option's other elements", async (t) => {
  const run = await launch(t, bridgeBefore({ states: CARD_STATES(2) }));
  if (!run) return;
  const { desk } = run;
  try {
    await desk.click('[data-card="r7"]');
    await desk.click('#detail [data-el="card"]');
    await desk.waitForSelector("#element-dialog[open] .el-nav");
    assert.equal(await desk.evaluate(() => document.activeElement?.id), "el-text", "it opens with the cursor in its comment box");
    assert.equal(await desk.locator('#element-dialog .elbar [data-fb="dlg"]').count(), 1, "Submit feedback in its head: the feedback is sent from the dialog");
    const head = () => desk.$eval("#element-dialog .elbar", (b) => [b.querySelector("h2").textContent, b.querySelector(".el-nav .pl-v").textContent, b.querySelector('[data-el-nav="-1"]').dataset.tip, b.querySelector('[data-el-nav="1"]').dataset.tip]);
    assert.equal(await desk.$eval("#element-dialog .elbar", (b) => getComputedStyle(b).position), "sticky", "the header stays while the dialog scrolls");
    // Its controls are one height; the way into the workspace has its fill and no border there.
    assert.deepEqual(await desk.$eval("#element-dialog .el-acts", (a) => [...a.children].map((x) => Math.round(x.getBoundingClientRect().height))), [32, 32, 32, 32], "Submit feedback among them");
    assert.equal(await desk.$eval("#element-dialog .el-acts .ws-way", (x) => getComputedStyle(x).borderTopWidth), "0px");
    assert.deepEqual(await head(), ["Agent card", "1 of 3", "Previous: Added note", "Next: Limit label"]);
    await desk.selectOption("#el-state", "hover");
    await desk.fill("#el-text", "Half a thought");
    await desk.click('#element-dialog [data-el-nav="1"]');
    assert.deepEqual(await head(), ["Limit label", "2 of 3", "Previous: Agent card", "Next: Added note"]);
    assert.equal(await desk.inputValue("#el-text"), "", "another part's box is its own");
    assert.equal(await desk.locator("#element-dialog #el-state").count(), 0, "it has no states");
    await desk.click('#element-dialog [data-el-nav="1"]');
    assert.equal((await head())[0], "Added note");
    await desk.click('#element-dialog [data-el-nav="1"]');
    assert.deepEqual((await head()).slice(0, 2), ["Agent card", "1 of 3"], "past the last, the first");
    assert.equal(await desk.inputValue("#el-state"), "", "it opens as designed");
    assert.equal(await desk.inputValue("#el-text"), "Half a thought", "what was written on it is back");
    await desk.click('#element-dialog [data-el-nav="-1"]');
    assert.equal((await head())[0], "Added note", "and back round the other way");
    // Close is ✕ alone in the header; Esc closes it too, and a comment half written stays with its part.
    assert.deepEqual(await desk.$eval("#element-dialog .elbar [data-el-close]", (b) => [b.textContent, b.getAttribute("aria-label")]), ["✕", "Close"]);
    await desk.fill("#el-text", "Kept on closing");
    await desk.press("#el-text", "Escape");
    assert.equal(await desk.locator("#element-dialog[open]").count(), 0, "Esc closes it");
    await desk.click('#detail [data-el="added"]');
    await desk.waitForSelector("#element-dialog[open] #el-text");
    assert.equal(await desk.inputValue("#el-text"), "Kept on closing", "back when it opens on that part again");
    // Closed with ✕ and another part opened: its box is its own, and the first part's text waits for it.
    await desk.click("#element-dialog [data-el-close]");
    await desk.click('#detail [data-el="label"]');
    await desk.waitForSelector("#element-dialog[open] #el-text");
    assert.equal(await desk.inputValue("#el-text"), "", "never another part's text");
    await desk.click("#element-dialog [data-el-close]");
    await desk.click('#detail [data-el="added"]');
    await desk.waitForSelector("#element-dialog[open] #el-text");
    assert.equal(await desk.inputValue("#el-text"), "Kept on closing", "still kept for its own part");
  } finally {
    await run.close();
  }
});

// A comment written while a state is shown in After is about that state, and says so; the design
// workspace opens at it, and its Every state opens the dialog at the workspace's (docs/desk-page.md → The element dialog).
test("an element's dialog comments on the state shown, and the workspace opens at it", async (t) => {
  const run = await launch(t, bridgeBefore({ states: CARD_STATES(2), threads: ',\n    { id: "T-4", kind: "comment", state: "open", anchor: { variant: "v1", state: "hover", selector: "#card", label: "Agent card · Hovered" }, messages: [{ by: { name: "Pat Lee" }, at, text: "Darker on hover." }] }' }));
  if (!run) return;
  const { desk, posts } = run;
  try {
    await desk.click('[data-card="r7"]');
    await desk.click('#detail [data-el="card"]');
    await desk.waitForSelector("#element-dialog[open] #el-state");
    assert.match(await desk.textContent("#element-dialog .el-said"), /Hovered\s*Pat Lee[\s\S]*Darker on hover/, "a comment about a state shows its name before its author");
    assert.equal(await desk.locator("#element-dialog .el-about").count(), 0, "as designed, the box names no state");
    await desk.selectOption("#el-state", "error");
    assert.equal(await desk.textContent("#element-dialog .el-about"), "Your comment is about Failed.");
    assert.deepEqual(await desk.$eval("#el-text", (x) => [x.placeholder, x.getAttribute("aria-label")]), ["What should change in Failed?", "Comment on Agent card, Failed"]);
    await desk.fill("#el-text", "Say what failed");
    await desk.click("#element-dialog [data-el-comment]");
    await desk.waitForFunction(() => calls.some((c) => c.method === "POST" && c.path === "/api/cards/r7/threads"));
    const body = JSON.parse((await posts("/api/cards/r7/threads"))[0].body);
    assert.deepEqual([body.anchor.state, body.anchor.selector, body.anchor.label], ["error", "#card", "Agent card · Failed"]);
    await desk.fill("#el-text", "And how to retry");
    await desk.click("#element-dialog [data-el-draft]");
    await desk.waitForSelector("#element-dialog .el-drafts .dbub");
    const draft = JSON.parse((await posts("/api/cards/r7/drafts"))[0].body);
    assert.deepEqual([draft.anchor.state, draft.anchor.label], ["error", "Agent card · Failed"]);
    assert.match(await desk.textContent("#element-dialog .el-drafts"), /Not sent yet · Failed[\s\S]*And how to retry/);
    // Open in design workspace: at the state shown.
    await desk.selectOption("#el-state", "hover");
    await desk.click("#element-dialog [data-el-ws]");
    await desk.waitForSelector("#ws-frame");
    await desk.waitForFunction(() => /Hovered/.test(document.querySelector(".ws-pick")?.textContent || ""));
    // Every state, from the workspace: the dialog opens on the state the workspace shows.
    await desk.waitForSelector("[data-ws-states-of]");
    await desk.click("[data-ws-states-of]");
    await desk.waitForSelector("#element-dialog[open] #el-state");
    assert.equal(await desk.inputValue("#el-state"), "hover");
  } finally {
    await run.close();
  }
});

test("only a member takes a part from the product, and only with Design Desk's copy of the product", async (t) => {
  for (const [me, why] of [['role: "designer", email: "alice@example.com", screens: true, can: { comment: true }', "without the ability (a guest's)"], ['role: "designer", email: "alice@example.com", screens: false, can: { comment: true, before: true }', "screens off"]]) {
    const run = await launch(t, bridgeBefore({ me }));
    if (!run) return;
    const { desk } = run;
    try {
      await desk.click('[data-card="r7"]');
      await desk.click('#detail [data-el="label"]');
      await desk.waitForSelector("#element-dialog[open] .el-pair");
      assert.match(await desk.textContent("#element-dialog"), /Redrawn from the code/, why);
      assert.equal(await desk.locator('#element-dialog [data-act="take-before"]').count(), 0, why);
    } finally {
      await run.close();
    }
  }
});

// A change sent from the part selected: the part is let go, the new comment shows under Comments,
// and the pill above says what is worked on, breathing while it waits in the queue.
const BRIDGE_SEND = `<script>
window.calls = [];
const at = new Date().toISOString();
const request = { id: "r8", kind: "request", title: "Plans page", status: "feedback", created: at, triage: { verdict: "design", reasons: [] }, prototype: { state: "none" },
  variants: [{ id: "v1", name: "Tabs", asset: "A-1", fidelity: "wireframe" }], threads: [], waiting: [] };
window.platform = { async request({ method, path, body }) {
  calls.push({ method, path, body });
  let answer = {};
  if (method === "POST" && path === "/api/cards/r8/threads") {
    const b = JSON.parse(body), thread = { id: "t" + (request.threads.length + 1), kind: b.kind, state: "open", anchor: b.anchor, messages: [{ by: { email: "alice@example.com", role: "designer" }, at, text: b.text }] };
    request.threads.push(thread);
    if (b.kind === "change") request.waiting = [{ kind: "revise", variant: b.anchor.variant, state: "queued", created: at }];
    answer = { thread };
  } else if (path === "/api/cards/r8/drafts") {
    // Feedback (docs/desk.md → Reviews): notes kept, then sent; Request changes makes change notes and queues the revise.
    if (method === "POST") { const b = JSON.parse(body); (window.drafts ||= []).push({ id: "d" + calls.length, text: b.text, anchor: b.anchor || null, at }); }
    answer = { drafts: window.drafts || [] };
  } else if (method === "POST" && path === "/api/cards/r8/reviews") {
    const b = JSON.parse(body), changes = b.verdict === "request-changes";
    for (const d of window.drafts || []) request.threads.push({ id: "t" + (request.threads.length + 1), kind: changes ? "change" : "comment", state: "open", anchor: d.anchor, messages: [{ by: { email: "alice@example.com", role: "designer" }, at, text: d.text }] });
    if (changes) request.waiting = [{ kind: "revise", variant: "v1", state: "queued", created: at }];
    window.drafts = [];
    answer = { review: { id: "U-" + calls.length }, inbox: changes ? { kind: "revise" } : null };
  } else answer = path === "/api/me" ? { role: "designer", email: "alice@example.com", can: { comment: true, change: true, choose: true } }
    : path === "/api/cards" ? { cards: [{ ...request, variants: 1, threads: undefined }] } : path === "/api/agenda" ? { agenda: [] }
    : path === "/api/cards/r8" ? { card: request }
    : path === "/api/assets/A-1" ? { contentType: "text/html", encoding: "utf8", data: '<body><div data-view="1"><button>Next</button></div></body>' } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("a comment from the part selected lets the part go and shows; feedback sent from the workspace queues the work, the pill names it and breathes", async (t) => {
  // Design Desk already at work on the option, for no comment: the pill names the work and stays still.
  const run = await launch(t, BRIDGE_SEND.replace("threads: [], waiting: []", 'threads: [], waiting: [{ kind: "revise", variant: "v1", state: "claimed", created: at, started: at }]'));
  if (!run) return;
  const { desk } = run;
  const pill = async () => (await desk.textContent(".ws-agent")).trim();
  try {
    await desk.click('[data-tab="requests"]');
    await desk.click('[data-card="r8"]');
    await desk.click('[data-act="workspace"]');
    const frame = await (await desk.waitForSelector("#ws-frame")).contentFrame();
    await frame.waitForSelector('[data-view="1"] button');
    await desk.waitForSelector(".ws-agent");
    assert.equal(await pill(), "Working on a change · Tabs", "work for no comment, without Design Desk before it");
    assert.equal(await desk.$eval(".ws-agent", (p) => p.classList.contains("on")), true);
    assert.equal(await desk.$eval(".ws-agent", (p) => getComputedStyle(p).animationName), "none", "a pill at work stays still");

    // The comments on Done; a part selected in Properties; a comment posted from it.
    await desk.click('[data-ws-filter="done"]');
    await desk.click('[data-ws-mode="select"]');
    await frame.waitForFunction(() => [...document.querySelectorAll("style")].some((x) => /cursor:[^}]*!important/.test(x.textContent)));
    await desk.click('[data-ws-panel="props"]');
    await frame.click('[data-view="1"] button');
    await desk.waitForSelector("#ws-part");
    assert.deepEqual(await desk.locator("#ws-side .ws-wholebox .bar button").allTextContents(), ["Comment", "Add to feedback"], "no Send to Design Desk: a change goes through the feedback");
    await desk.fill("#ws-part", "Is this the main action?");
    await desk.click("#ws-side [data-ws-send-part=comment]");
    await desk.waitForSelector('#ws-side [data-ws-note="t1"]');
    assert.equal(await desk.getAttribute('[data-ws-panel="comments"]', "aria-selected"), "true", "the side panel turns to Comments");
    assert.equal(await desk.getAttribute('[data-ws-filter="open"]', "aria-pressed"), "true", "Done turns to Open, which lists the new comment");
    assert.equal(await desk.locator('[data-ws-panel="props"] .dot').count(), 0, "the part is let go");
    await frame.waitForFunction(() => ![...document.querySelectorAll("div")].some((d) => d.style.borderStyle === "solid" && d.textContent === "Button"));
    assert.match(await desk.getAttribute('#ws-side [data-ws-note="t1"]', "class"), /\bspot\b/, "the new comment is lit");

    // Feedback from the workspace: the note waits under Your feedback, three lines at most, and in
    // Submit feedback on the bar on top, as in every dialog's head; it goes with Request changes from there.
    const long = `Make it a   secondary button ${"and quieter ".repeat(30)}`;
    await desk.click('[data-ws-panel="comments"]');
    await desk.fill("#ws-whole", long);
    await desk.click("#ws-side [data-ws-send-whole=draft]");
    await desk.waitForFunction(() => /Submit feedback\s*1/.test(document.querySelector('#ws-top [data-fb="ws"]')?.textContent || ""));
    assert.equal(await desk.getAttribute('[data-ws-panel="feedback"]', "aria-selected"), "true", "the side panel shows Your feedback");
    assert.match(await desk.textContent('[data-ws-panel="feedback"]'), /Your feedback\s*1/);
    assert.match(await desk.textContent("#ws-side .ws-fb-items"), /the whole option[\s\S]*Make it a/);
    await desk.waitForSelector("#ws-side .dtx-more:not([hidden])");
    assert.equal(await desk.$eval("#ws-side .dtx", (t) => t.scrollHeight > t.clientHeight), true, "a long note shows three lines");
    await desk.click("#ws-side .dtx-more");
    assert.equal(await desk.$eval("#ws-side .dtx", (t) => t.scrollHeight <= t.clientHeight + 1), true, "Show all shows the rest");
    assert.equal(await desk.textContent("#ws-side .dtx-more"), "Show less");
    assert.equal(await desk.getAttribute('#ws-top [data-fb="ws"]', "data-v"), "rc", "it sends Request changes, as a note waits");
    // The tab's Submit feedback… opens the panel on the bar on top: the same notes, then the verdict.
    await desk.click('#ws-side [data-fb="ws"]');
    assert.match(await desk.textContent("#ws-top .fb-pop"), /the whole option[\s\S]*Make it a/);
    await desk.click('#ws-top .fb-pop [data-fb-v="request-changes"]');
    await desk.click("#ws-top .fb-pop [data-fb-send]");
    await desk.waitForFunction(() => calls.some((c) => c.method === "POST" && c.path === "/api/cards/r8/reviews"));
    // Queued: the pill names the comment by its first words, on one line, and breathes.
    const words = long.replace(/\s+/g, " ").trim().slice(0, 79).trimEnd();
    await desk.waitForFunction(() => !document.querySelector(".ws-agent")?.classList.contains("on"));
    assert.equal(await pill(), `Working on a comment: “${words}…” · Tabs`, "a long comment is cut to its first words");
    assert.match(await desk.$eval(".ws-agent", (p) => p.title || p.dataset.tip), /^Tabs: Working on a comment: “Make it a secondary button and quieter .*…” \(in the queue/, "nor does its tooltip say Design Desk");
    assert.equal(await desk.$eval(".ws-agent", (p) => getComputedStyle(p).animationName), "ws-wait", "a queued pill breathes");
    assert.equal(await desk.$eval(".ws-agent .dd-spin", (p) => getComputedStyle(p).animationName), "ws-wait-dd");

    // A second change, on the whole option: the pill counts them.
    await desk.click('[data-ws-panel="comments"]');
    await desk.fill("#ws-whole", "A bigger title");
    await desk.click("#ws-side [data-ws-send-whole=draft]");
    await desk.waitForFunction(() => /Submit feedback\s*1/.test(document.querySelector('#ws-top [data-fb="ws"]')?.textContent || ""));
    await desk.click('#ws-top [data-fb="ws"]');
    await desk.click("#ws-top .fb-pop [data-fb-send]");
    await desk.waitForFunction(() => /^Working on 2 comments · Tabs$/.test(document.querySelector(".ws-agent")?.textContent.trim() || ""));
  } finally {
    await run.close();
  }
});

// Two views of one design with the same markup (#163): a note's place is looked for only inside the
// view it was written on, however its path was cut, and one that view no longer has never opens another.
const SAME = (word, a, b) => `<main><section><div><div><div><ul><li>${word} ${a}</li><li>${word} ${b}</li></ul></div></div></div></section></main>`;
const TWO_VIEWS = `<body>${BAR}<div data-view="1" data-view-name="Home">${SAME("Spent on", "rent", "food")}</div><div data-view="2" data-view-name="Chat">${SAME("File", "a.pdf", "b.pdf")}</div></body>`;
const bridgeViews = (design, old = design) => `<script>
window.calls = [];
const at = new Date().toISOString();
const by = { email: "pat@example.com", role: "pm" };
// Paths as a Desk before 1.97.0 stored them: seven steps, short of the view, so each matches in both views.
const note = (id, n, selector, text) => ({ id, n, kind: "comment", state: "open", anchor: { variant: "v1", selector, label: "List item", view: "2", view_name: "Chat" }, messages: [{ by, at, text }] });
const request = { id: "r8", kind: "request", title: "Files", status: "feedback", created: at, triage: { verdict: "design", reasons: [] }, prototype: { state: "none" },
  variants: [{ id: "v1", name: "Lists", asset: "A-1", fidelity: "wireframe" }],
  threads: [note("t1", 1, "main > section > div > div > div > ul > li:nth-of-type(2)", "Show the file's size"), note("t2", 2, "main > section > div > div > div > ol > li", "Group the files")] };
window.platform = { async request({ method, path, body }) {
  calls.push({ method, path, body });
  const answer = path === "/api/me" ? { role: "designer", email: "alice@example.com", can: { comment: true } }
    : path === "/api/cards" ? { cards: [{ ...request, variants: 1, threads: undefined }] } : path === "/api/agenda" ? { agenda: [] }
    : path === "/api/cards/r8" ? { card: request }
    : path === "/api/assets/A-1" ? { contentType: "text/html", encoding: "utf8", data: ${JSON.stringify(design).replace(/</g, "\\u003c")} }
    : path === "/api/assets/A-0" ? { contentType: "text/html", encoding: "utf8", data: ${JSON.stringify(old).replace(/</g, "\\u003c")} } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;
const BRIDGE_VIEWS = bridgeViews(TWO_VIEWS);

test("a note opens on the view it was written on: two views alike, a path cut short, a place the view no longer has", async (t) => {
  const run = await launch(t, BRIDGE_VIEWS);
  if (!run) return;
  const { desk, posts } = run;
  try {
    await desk.click('[data-tab="requests"]');
    await desk.click('[data-card="r8"]');
    await desk.click('[data-act="workspace"]');
    const frame = await (await desk.waitForSelector("#ws-frame")).contentFrame();
    await frame.waitForSelector('#review [data-review-view="2"]', { state: "attached" });
    const shown = () => frame.evaluate(() => document.querySelector("[data-view].review-shown")?.dataset.view);
    await frame.waitForFunction(() => document.querySelector("[data-view].review-shown")?.dataset.view === "1");

    // The note on Chat's second file opens Chat, and its pin is drawn on that file, not on Home's second row.
    await desk.click('[data-ws-note="t1"]');
    await frame.waitForFunction(() => document.querySelector("[data-view].review-shown")?.dataset.view === "2");
    await frame.waitForSelector('[data-note-pin="t1"]');
    const at = await frame.evaluate(() => { const p = document.querySelector('[data-note-pin="t1"]').getBoundingClientRect(), li = document.querySelector('[data-view="2"] li:nth-of-type(2)').getBoundingClientRect(); return Math.abs(p.bottom - li.top) < 30 && Math.abs(p.left - li.left) < 30; });
    assert.equal(at, true, "the pin sits on Chat's second file");
    assert.equal(await desk.locator("#ws-pop .ws-gone").count(), 0, "a place found says nothing more");

    // A place its view no longer has: the note says so, and the design stays on Chat; Home is never opened for it.
    await desk.click('[data-ws-page="1"]');
    await frame.waitForFunction(() => document.querySelector("[data-view].review-shown")?.dataset.view === "1");
    await desk.click('[data-ws-note="t2"]');
    await desk.waitForSelector("#ws-pop .ws-gone");
    assert.match(await desk.textContent("#ws-pop"), /This place no longer exists in this version\.[\s\S]*Group the files/, "the note's words, under what happened to its place");
    await frame.waitForFunction(() => document.querySelector("[data-view].review-shown")?.dataset.view === "2");
    assert.equal(await shown(), "2", "the note's own view opens");
    assert.equal(await frame.locator('[data-note-pin="t2"]').count(), 0, "and no pin is drawn for it");

    // A part picked deep in a view: its path reaches the view, however many steps that takes.
    await desk.click("[data-ws-pop-close]");
    await desk.click('[data-ws-mode="comment"]');
    await frame.waitForFunction(() => [...document.querySelectorAll("style")].some((x) => /cursor:[^}]*!important/.test(x.textContent)));
    await frame.click('[data-view="2"] li:nth-of-type(1)');
    await desk.waitForSelector("#ws-text");
    await desk.fill("#ws-text", "Newest first");
    await desk.click("#ws-pop [data-ws-send]");
    await desk.waitForFunction(() => calls.some((c) => c.method === "POST" && c.path === "/api/cards/r8/threads"));
    const { anchor } = JSON.parse((await posts("/api/cards/r8/threads"))[0].body);
    assert.equal(anchor.selector, 'div[data-view="2"] > main > section > div > div > div > ul > li:nth-of-type(1)', "the path climbs past seven steps to its view");
    assert.deepEqual([anchor.view, anchor.view_name], ["2", "Chat"]);
  } finally {
    await run.close();
  }
});

// A part the design names (data-anchor) ends its path, under its view: the path outlives a
// rebuild that changes what is round it.
test("a part inside a named one is found by the name, under its view", async (t) => {
  const run = await launch(t, bridgeViews(TWO_VIEWS.replace("<ul><li>File", '<ul data-anchor="files"><li>File')));
  if (!run) return;
  const { desk, posts } = run;
  try {
    await desk.click('[data-tab="requests"]');
    await desk.click('[data-card="r8"]');
    await desk.click('[data-act="workspace"]');
    const frame = await (await desk.waitForSelector("#ws-frame")).contentFrame();
    await frame.waitForSelector('#review [data-review-view="2"]', { state: "attached" });
    await desk.click('[data-ws-page="2"]');
    await desk.click('[data-ws-mode="comment"]');
    await frame.waitForFunction(() => [...document.querySelectorAll("style")].some((x) => /cursor:[^}]*!important/.test(x.textContent)));
    for (const [n, word] of [[1, "First"], [2, "Second"]]) {
      await frame.click(`[data-view="2"] li:nth-of-type(${n})`);
      await desk.waitForSelector("#ws-text");
      await desk.fill("#ws-text", word);
      await desk.click("#ws-pop [data-ws-send]");
      await desk.waitForFunction((k) => calls.filter((c) => c.method === "POST" && c.path === "/api/cards/r8/threads").length === k, n);
    }
    const sent = (await posts("/api/cards/r8/threads")).map((x) => JSON.parse(x.body).anchor.selector);
    assert.deepEqual(sent, ['[data-view="2"] [data-anchor="files"] > li:nth-of-type(1)', '[data-view="2"] [data-anchor="files"] > li:nth-of-type(2)']);
  } finally {
    await run.close();
  }
});

// A part gets a name when it is first picked (#163): made from what it is and says, unique in its
// view; a name a note already has goes back on its part when the design loads, and the next note
// on that part keeps it.
test("a note names its part: a new name unique in its view, a stored one put back and kept", async (t) => {
  const list = (items) => `<main><section><div><div><div><ul>${items.map((x) => `<li>${x}</li>`).join("")}</ul></div></div></div></section></main>`;
  const design = `<body>${BAR}<div data-view="1" data-view-name="Home">${list(["File a.pdf", "File c.pdf"])}</div><div data-view="2" data-view-name="Chat">${list(["File a.pdf", "File b.pdf", "File a.pdf"])}</div></body>`;
  const bridge = bridgeViews(design).replace('note("t1", 1, "main > section > div > div > div > ul > li:nth-of-type(2)", "Show the file\'s size")',
    'Object.assign(note("t1", 1, \'div[data-view="2"] > main > section > div > div > div > ul > li:nth-of-type(2)\', "Show the file\'s size"), { anchor: { variant: "v1", selector: \'div[data-view="2"] > main > section > div > div > div > ul > li:nth-of-type(2)\', name: "files-row", label: "List item", view: "2", view_name: "Chat" } })');
  assert.notEqual(bridge, bridgeViews(design), "the stored note is named");
  const run = await launch(t, bridge);
  if (!run) return;
  const { desk, posts } = run;
  try {
    await desk.click('[data-tab="requests"]');
    await desk.click('[data-card="r8"]');
    await desk.click('[data-act="workspace"]');
    const frame = await (await desk.waitForSelector("#ws-frame")).contentFrame();
    await frame.waitForSelector('#review [data-review-view="2"]', { state: "attached" });
    // The stored name is back on its part, though the markup has none.
    await frame.waitForSelector('[data-view="2"] li:nth-of-type(2)[data-anchor="files-row"]', { state: "attached" });
    await desk.click('[data-ws-mode="comment"]');
    await frame.waitForFunction(() => [...document.querySelectorAll("style")].some((x) => /cursor:[^}]*!important/.test(x.textContent)));
    const say = async (view, n, word) => {
      await desk.click(`[data-ws-page="${view}"]`);
      await frame.click(`[data-view="${view}"] li:nth-of-type(${n})`);
      await desk.waitForSelector("#ws-text");
      await desk.fill("#ws-text", word);
      const k = (await posts("/api/cards/r8/threads")).length + 1;
      await desk.click("#ws-pop [data-ws-send]");
      await desk.waitForFunction((x) => calls.filter((c) => c.method === "POST" && c.path === "/api/cards/r8/threads").length === x, k);
      return JSON.parse((await posts("/api/cards/r8/threads"))[k - 1].body).anchor;
    };
    assert.equal((await say(2, 2, "Bigger")).name, "files-row", "a second note on a named part keeps its name");
    const a = await say(2, 1, "Icon");
    assert.equal(a.name, "list-item-file-a-pdf", "a name from what the part is and says");
    assert.equal(a.selector, 'div[data-view="2"] > main > section > div > div > div > ul > li:nth-of-type(1)', "its path is the markup's, without the name");
    assert.equal((await say(2, 3, "Same")).name, "list-item-file-a-pdf-2", "the same words twice in a view: two names");
    assert.equal((await say(2, 1, "Again")).name, "list-item-file-a-pdf", "the part named a moment ago keeps its name");
    assert.equal((await say(1, 1, "Here too")).name, "list-item-file-a-pdf", "another view has names of its own");
  } finally {
    await run.close();
  }
});

// A redraw that has no place for a note's part (#163): the note is in the list on every version, its
// pin only on the versions that still have the part.
test("a note whose part a redraw left out pins only on the versions before, and says so on the others", async (t) => {
  const was = TWO_VIEWS.replace("<li>File b.pdf</li>", '<li data-anchor="files-b">File b.pdf</li>');
  // Another file where it was: its old path would land on that one.
  const now = TWO_VIEWS.replace("<li>File b.pdf</li>", "<li>File z.pdf</li>");
  const bridge = bridgeViews(now, was).replace('variants: [{ id: "v1", name: "Lists", asset: "A-1", fidelity: "wireframe" }]', 'variants: [{ id: "v1", name: "Lists", asset: "A-1", fidelity: "wireframe", version: 2, history: [{ version: 1, asset: "A-0" }] }]')
    .replace('threads: [note("t1", 1, "main > section > div > div > div > ul > li:nth-of-type(2)", "Show the file\'s size"),',
      'threads: [Object.assign(note("t1", 1, "x", "Show the file\'s size"), { anchor: { variant: "v1", selector: \'div[data-view="2"] > main > section > div > div > div > ul > li:nth-of-type(2)\', name: "files-b", gone: 2, label: "List item", view: "2", view_name: "Chat" } }),');
  assert.match(bridge, /gone: 2/);
  const run = await launch(t, bridge);
  if (!run) return;
  const { desk } = run;
  try {
    await desk.click('[data-tab="requests"]');
    await desk.click('[data-card="r8"]');
    await desk.click('[data-act="workspace"]');
    let frame = await (await desk.waitForSelector("#ws-frame")).contentFrame();
    await frame.waitForSelector('#review [data-review-view="2"]', { state: "attached" });
    await desk.waitForSelector('[data-ws-note="t1"]');
    assert.match(await desk.textContent('[data-ws-note="t1"]'), /not in this version/, "listed, and saying where it is not");
    await desk.click('[data-ws-note="t1"]');
    await desk.waitForSelector("#ws-pop .ws-gone");
    await frame.waitForFunction(() => document.querySelector("[data-view].review-shown")?.dataset.view === "2");
    await desk.waitForTimeout(800);
    assert.equal(await frame.locator('[data-note-pin="t1"]').count(), 0, "no pin where the part is gone");
    assert.equal(await frame.locator('[data-anchor="files-b"]').count(), 0, "and its name is put on nothing");
    // The version before still has the part: the pin is there, on it.
    await desk.click("[data-ws-pop-close]");
    await desk.selectOption("#ws-version", "1");
    frame = await (await desk.waitForSelector("#ws-frame")).contentFrame();
    await desk.click('[data-ws-page="2"]');
    await frame.waitForSelector('[data-note-pin="t1"]');
    assert.doesNotMatch(await desk.textContent('[data-ws-note="t1"]'), /not in this version/);
  } finally {
    await run.close();
  }
});

const LOOK_DESIGN = `<!doctype html><html><head><style>:root { --brand: #3b5bdb; --danger: #d6336c; }
  body { margin: 0; font: 15px system-ui; } .row { display: flex; gap: 8px; padding: 16px; }
  button { font-size: 14px; padding: 8px 16px; border-radius: 6px; } .primary { background: var(--brand); color: #fff; }</style></head>
  <body><div class="row"><button class="primary">Save</button><button>Cancel</button><a id="more" class="link">More</a></div>
  <template data-desk-option="more-button"><button id="more" class="primary">More ✓</button></template></body></html>`;
const BRIDGE_LOOK = `<script>
window.calls = [];
const at = new Date().toISOString();
const request = { id: "r7", kind: "request", title: "Save bar", status: "variants", created: at, triage: { verdict: "design", reasons: [] }, prototype: { state: "none" },
  variants: [{ id: "v1", name: "Bold", asset: "A-7", fidelity: "wireframe", elements: [{ id: "more", name: "More link", change: "new", selector: "#more", controls: [
    { id: "kind", label: "Type", kind: "choice", current: "link", source: "web/src/ui/button.tsx", options: [
      { id: "link", label: "Link", apply: { class: { add: "link", remove: "" } } }, { id: "button", label: "Button", apply: { template: "more-button" } }] },
    { id: "shape", label: "Corners", kind: "scale", current: "none", source: "web/src/app.css", options: [
      { id: "none", label: "None", apply: { style: { "border-radius": "0" } } }, { id: "round", label: "Round", token: "--radius", apply: { style: { "border-radius": "12px" } } }] }] }] }], threads: [] };
window.platform = { async request({ method, path, body }) {
  calls.push({ method, path, body });
  const answer = path === "/api/me" ? { role: window.ROLE || "admin", email: "alice@example.com", can: { comment: true, change: true, revise: true } }
    : path === "/api/cards" ? { cards: [{ ...request, variants: 1, threads: undefined }] } : path === "/api/agenda" ? { agenda: [] }
    : path === "/api/cards/r7" ? { card: request }
    : path === "/api/cards/r7/drafts" ? { drafts: (window.drafts = method === "POST" ? [...(window.drafts || []), { id: "d" + calls.length, ...JSON.parse(body) }] : window.drafts || []) }
    : path === "/api/cards/r7/reviews" ? (window.drafts = [], { review: { id: "U-1" }, inbox: { kind: "revise" } })
    : path === "/api/assets/A-7" ? { contentType: "text/html", encoding: "utf8", data: ${JSON.stringify(LOOK_DESIGN).replace(/</g, "\\u003c")} } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("the look palette: in the side panel under the part picked, a preview only, the product's colors first, added to the feedback and sent with it", async (t) => {
  const run = await launch(t, BRIDGE_LOOK);
  if (!run) return;
  const { desk, posts } = run;
  try {
    await desk.click('[data-tab="requests"]');
    await desk.click('[data-card="r7"]');
    await desk.click('[data-act="workspace"]');
    const frame = await (await desk.waitForSelector("#ws-frame")).contentFrame();
    await frame.waitForSelector("button.primary");
    assert.equal(await desk.locator("#ws-palette:not([hidden])").count(), 0, "no palette in Click through");
    await desk.click('[data-ws-mode="select"]');
    await frame.waitForFunction(() => [...document.querySelectorAll("style")].some((x) => /cursor:[^}]*!important/.test(x.textContent))); // the tool's pointer reached the frame
    await frame.click("button.primary");
    await desk.waitForSelector("#ws-palette:not([hidden]) [data-pl-tab]");
    assert.deepEqual(await desk.$$eval("#ws-palette [data-pl-tab]", (b) => b.map((x) => x.textContent)), ["Text", "Fill", "Spacing", "Size"], "a button that is no flex box has no Layout");
    const style = (p) => frame.evaluate((k) => getComputedStyle(document.querySelector("button.primary"))[k], p);

    // A step shows at once in the design; ↺ puts it back.
    await desk.click('#ws-palette [data-pl-step="font-size|1"]');
    await frame.waitForFunction(() => getComputedStyle(document.querySelector("button.primary")).fontSize !== "14px");
    await desk.waitForSelector('#ws-palette [data-pl-reset="font-size"]');
    await desk.click('#ws-palette [data-pl-reset="font-size"]');
    await frame.waitForFunction(() => getComputedStyle(document.querySelector("button.primary")).fontSize === "14px");

    // The design's named colors come first; one picked is kept by its name.
    await desk.click('#ws-palette [data-pl-tab="fill"]');
    await desk.click('#ws-palette [data-pl-colors="background-color"]');
    await desk.waitForSelector('#ws-palette [data-pl-set="background-color|var(--danger)"]');
    assert.match(await desk.textContent("#ws-palette .pl-swatches"), /The product's colors/);
    await desk.click('#ws-palette [data-pl-set="background-color|var(--danger)"]');
    await frame.waitForFunction(() => getComputedStyle(document.querySelector("button.primary")).backgroundColor === "rgb(214, 51, 108)");
    assert.equal((await posts("/api/cards/r7/threads")).length, 0, "nothing is sent before Send");

    await desk.waitForSelector("#ws-palette .pl-sum");
    assert.equal(await desk.$eval("#ws-palette", (p) => Boolean(p.closest("#ws-side") && p.previousElementSibling?.matches(".sel"))), true, "the palette is in the side panel, under the part selected and its note");
    assert.match(await desk.textContent("#ws-palette .pl-sum"), /background --brand \(#3b5bdb\) → --danger \(#d6336c\)/, "the palette says what changed");
    assert.equal(await desk.locator(".ws-looks").count(), 0, "the part selected is not listed again under the palette");

    // Add to feedback: the edit waits in the feedback, in this browser; nothing is sent yet.
    await desk.click("#ws-palette [data-pl-send]");
    await desk.waitForSelector("#ws-palette .chip");
    assert.match(await desk.textContent("#ws-palette .pl-foot"), /In your feedback/);
    assert.equal((await posts("/api/cards/r7/threads")).length + (await posts("/api/cards/r7/drafts")).length, 0, "nothing sent before the feedback is");
    assert.match(await desk.textContent('[data-ws-panel="feedback"]'), /Your feedback\s*1/);
    assert.match(await desk.textContent('#ws-top [data-fb="ws"]'), /Submit feedback\s*1/);
    assert.equal(await style("backgroundColor"), "rgb(214, 51, 108)", "the design keeps showing it");

    // A flex box has Layout.
    await frame.click(".row", { position: { x: 300, y: 10 } });
    await desk.waitForFunction(() => [...document.querySelectorAll("#ws-palette [data-pl-tab]")].some((b) => b.textContent === "Layout"));

    // An element with smart controls opens on Suggested: the product's choices, a variant drawn in full swapped in.
    await frame.click("#more");
    await desk.waitForSelector('#ws-palette [data-pl-tab="smart"][aria-selected="true"]');
    assert.match(await desk.textContent("#ws-palette .pl-body"), /More link: only what the product already has, from web\/src\/ui\/button\.tsx, web\/src\/app\.css/);
    await desk.click('#ws-palette [data-pl-pick="kind|button"]');
    await frame.waitForFunction(() => document.querySelector("#more")?.tagName === "BUTTON" && document.querySelector("#more").textContent === "More ✓");
    await desk.click('#ws-palette [data-pl-pick="shape|round"]');
    await frame.waitForFunction(() => getComputedStyle(document.querySelector("#more")).borderTopLeftRadius === "12px");
    await desk.click('#ws-palette [data-pl-pick="kind|link"]');
    await frame.waitForFunction(() => document.querySelector("#more")?.tagName === "A" && getComputedStyle(document.querySelector("#more")).borderTopLeftRadius === "12px");
    assert.equal(await desk.locator('#ws-palette .pl-reset[data-pl-pick="kind|link"]').count(), 0, "back to the option drawn: nothing to undo there");
    await desk.click('#ws-palette [data-pl-pick="kind|button"]');
    await desk.click("#ws-palette [data-pl-send]");
    await desk.waitForFunction(() => /Submit feedback\s*2/.test(document.querySelector('#ws-top [data-fb="ws"]')?.textContent || ""));
    // Sent with Request changes, each edit becomes a note with its values, then the feedback goes.
    await desk.click('#ws-top [data-fb="ws"]');
    assert.match(await desk.textContent("#ws-top .fb-pop .fb-items"), /Look of Button “Save” · this browser[\s\S]*Look of More link · this browser/);
    assert.match(await desk.textContent("#ws-top .fb-pop"), /drawn only with Request changes/);
    assert.equal(await desk.locator('[data-ws-panel="props"] .dot').count(), 1, "a part is selected while the feedback is written");
    await desk.click('#ws-top .fb-pop [data-fb-v="request-changes"]');
    await desk.click("#ws-top .fb-pop [data-fb-send]");
    await desk.waitForFunction(() => calls.some((c) => c.method === "POST" && c.path === "/api/cards/r7/reviews"));
    await desk.waitForFunction(() => !document.querySelector('[data-ws-panel="props"] .dot'));
    // The toast says it in the top right corner, a box with ✕ that closes it.
    const tb = await desk.$eval(".toasts .toast", (t) => { const r = t.getBoundingClientRect(); return { right: innerWidth - r.right, top: r.top, x: Boolean(t.querySelector(".t-x[aria-label]")) }; });
    assert.ok(tb.right < 40 && tb.top < 40 && tb.x, `the toast at the top right with its ✕: ${JSON.stringify(tb)}`);
    assert.equal(await desk.$eval(".toasts .toast .t-m", (m) => getComputedStyle(m).pointerEvents), "none", "a click on its words reaches the bar under it");
    const before = await desk.locator(".toasts .toast").count();
    await desk.click(".toasts .toast .t-x");
    assert.equal(await desk.locator(".toasts .toast").count(), before - 1, "✕ closes it");
    const [body, smart] = (await posts("/api/cards/r7/drafts")).map((x) => JSON.parse(x.body));
    assert.deepEqual(body.anchor.style, [{ prop: "background-color", from: "rgb(59, 91, 219)", to: "var(--danger)" }]);
    assert.equal(body.anchor.variant, "v1");
    assert.match(body.text, /^Change the look of Button “Save”: background --brand \(#3b5bdb\) → --danger \(#d6336c\)\.$/);
    assert.equal(JSON.parse((await posts("/api/cards/r7/reviews"))[0].body).verdict, "request-changes");
    assert.deepEqual(smart.anchor.controls, [{ control: "shape", label: "Corners", from: "None", to: "Round", source: "web/src/app.css" }, { control: "kind", label: "Type", from: "Link", to: "Button", source: "web/src/ui/button.tsx" }]);
    assert.equal(smart.anchor.selector, "#more");
    assert.match(smart.text, /^Change the look of More link: Corners None → Round \(from web\/src\/app\.css\); Type Link → Button \(from web\/src\/ui\/button\.tsx\)\.$/);
  } finally {
    await run.close();
  }
});

test("the look palette is for admins, designers and UI dev owners: a PM selects a part and gets none", async (t) => {
  const run = await launch(t, `<script>window.ROLE = "pm";</script>` + BRIDGE_LOOK);
  if (!run) return;
  const { desk } = run;
  try {
    await desk.click('[data-tab="requests"]');
    await desk.click('[data-card="r7"]');
    await desk.click('[data-act="workspace"]');
    const frame = await (await desk.waitForSelector("#ws-frame")).contentFrame();
    await frame.waitForSelector("button.primary");
    await desk.click('[data-ws-mode="select"]');
    await frame.waitForFunction(() => [...document.querySelectorAll("style")].some((x) => /cursor:[^}]*!important/.test(x.textContent))); // the tool's pointer reached the frame
    await frame.click("button.primary");
    await desk.waitForFunction(() => /Save/.test(document.querySelector("#ws-side .sel b")?.textContent || ""));
    assert.equal(await desk.locator("#ws-palette:not([hidden])").count(), 0, "no palette for a PM");
  } finally {
    await run.close();
  }
});

test("a decision: what goes against it warns with a link to it; a designer revokes it with a reason", async (t) => {
  const decision = `const decision = { id: "D-1", concepts: ["header"], text: "The header stays one line", why: "", author: { name: "Dana", login: "dana" }, origin: { kind: "pr", label: "PR #40", url: "https://github.com/acme/widgets/pull/40" }, at: "2026-10-01T00:00:00Z", status: "active", side: "developer" };`;
  const bridge = BRIDGE.replace("const digest =", `${decision}\nchange.conflicts = [{ decision: "D-1", why: "It wraps the header to two lines.", text: decision.text, status: "active" }];\nchange.against = ["D-1"]; earlier.against = ["D-1"];\nchange.decisions = ["D-2"]; change.cited = { "D-2": { text: "Headers use the brand colour", status: "revoked" } };\nchange.impact = { concept: "the header", places: [], decisions: [{ id: "D-2", when: "2026-09-01" }] };\nconst digest =`)
    // The requests are declared after the digest: what they go against is set once they are.
    .replace("window.platform = { async request({ method, path, body }) {", 'requests[1].against = ["D-10", "D-11", "D-12", "D-13"];\nwindow.platform = { async request({ method, path, body }) {')
    .replace("can: { request: true,", "can: { decide: true, request: true,")
    .replace(': path === "/api/cards/ch1"', ': path === "/api/decisions/D-1" ? { decision, refs: [{ id: "ch1", kind: "change", title: "A new header", how: "conflicts" }] }\n    : path.startsWith("/api/decisions?") ? { decisions: [decision] }\n    : path === "/api/cards/ch1"');
  const run = await launch(t, bridge);
  if (!run) return;
  const { desk, posts } = run;
  try {
    await desk.click('[data-tab="new"]');
    assert.equal(await desk.textContent('.row.item:has([data-card="ch1"]) .vdot'), "Goes against D-1", "the list row has a red ! that unfolds into it");
    assert.equal(await desk.locator(".row.item .vdot").count(), 1, "only on what goes against a decision");
    await desk.click('[data-tab="requests"]');
    const many = '.row.item:has([data-card="r3"]) .vdot';
    assert.equal(await desk.textContent(many), "Goes against D-10, D-11, D-12 +1", "the label names three, then +N");
    assert.match(await desk.getAttribute(`${many} .tag`, "data-tip") || await desk.getAttribute(`${many} .tag`, "title"), /D-10, D-11, D-12, D-13/, "the hint names them all");
    // A week whose digest goes against a decision says so on its tile in Product → History.
    await desk.click('[data-tab="product"]');
    await desk.click('[data-filter="productFilter:history"]');
    await desk.click('[data-hist-by="weeks"]');
    assert.equal(await desk.textContent('.row.item:has([data-hist="2026-W44"]) .vdot'), "Goes against D-1", "the week's tile carries its digest's red !");
    await desk.click('[data-tab="new"]');
    await desk.click('[data-card="ch1"]');
    await desk.waitForSelector("#detail .against");
    assert.match(await desk.textContent("#detail .against"), /Goes against D-1: The header stays one line[\s\S]*wraps the header/);
    assert.match(await desk.textContent("#detail"), /Follows D-2 revoked/, "a cited decision no longer in force says so");
    assert.equal(await desk.locator('#detail .impact [data-ref="D-2"]').count(), 1, "the impact cites a decision by its number");
    await desk.click('#detail .against [data-ref="D-1"]');
    await desk.waitForSelector("#detail .status .s-meta");
    assert.match(await desk.textContent("#detail .status .s-meta"), /by:\s*Dana \(dana\)[\s\S]*from:\s*Pull request — PR #40/, "the status box says who decided it and where, on its line");
    assert.equal(await desk.locator('#detail .status .s-meta .role-ic').getAttribute("data-tip") ?? await desk.locator('#detail .status .s-meta .role-ic').getAttribute("title"), "A developer", "a developer's icon by the name");
    assert.match(await desk.textContent("#detail"), /A new header ch1[\s\S]*goes against it/);
    assert.match(await desk.textContent('.row.item:has([data-decision="D-1"])'), /The header stays one line[\s\S]*In force[\s\S]*decided:[\s\S]*from: PR #40[\s\S]*by: Dana/, "a decision's row is drawn as every list's");
    assert.equal(await desk.locator("#list .side-head").count(), 0, "one list, not kept apart by who decided");
    await desk.locator('.row.item:has([data-decision="D-1"]) .prov > span', { hasText: "by:" }).click();
    assert.match(await desk.textContent("#list .pf-bar"), /Filtered by\s*by:\s*Dana/, "a value in a row filters the list by it");
    await desk.click("#list [data-pf-clear]");
    assert.equal(await desk.locator("#list .pf-bar").count(), 0, "its × shows every row again");
    await desk.click('[data-revoke="D-1"]');
    await desk.fill("#confirm-form [name=note]", "Two lines are fine now");
    await desk.locator("#confirm-dialog .actions button", { hasText: "Revoke it" }).click();
    await desk.waitForFunction(() => calls.some((c) => c.method === "POST" && c.path === "/api/decisions/D-1/revoke"));
    assert.deepEqual(JSON.parse((await posts("/api/decisions/D-1/revoke"))[0].body), { reason: "Two lines are fine now", replaced_by: null });
  } finally { await run.close(); }
});

test("the screen shown stays when the person switches options, where the other option has it", async (t) => {
  const run = await launch(t, BRIDGE_BAR);
  if (!run) return;
  const { desk } = run;
  const frameShows = async (view) => {
    const frame = await (await desk.waitForSelector("#ws-frame")).contentFrame();
    await frame.waitForFunction((v) => document.querySelector("[data-view].review-shown")?.dataset.view === v, view);
    return frame;
  };
  try {
    await desk.click('[data-tab="requests"]');
    await desk.click('[data-card="r6"]');
    await desk.click('[data-act="workspace"]');
    await frameShows("1");
    // The design's pages are in the Desk's bar above it; its own bar is hidden in the workspace.
    await desk.click('[data-ws-page="2"]');
    await desk.click('[data-ws-variant="v2"]');
    await frameShows("3"); // Billing, under its own number in this option
    await desk.click('[data-ws-variant="v1"]');
    await frameShows("2");
    await desk.click('[data-ws-page="1"]');
    await desk.click('[data-ws-variant="v2"]');
    await frameShows("1");
  } finally {
    await run.close();
  }
});

// For Developers (docs/desk.md → For Developers or For Designers): who sees which button, and what the card says.
const SMALL = `<script>
window.calls = [];
const as = new URLSearchParams(location.search).get("as") || "lou";
const ME = { lou: { role: "ui-dev-owner", can: { size: true, explore: true } }, dana: { role: "developer", can: { explore: true } }, bob: { role: "developer", can: { explore: true } } }[as];
const bob = { email: "bob@example.com", role: "developer" }, lou = { email: "lou@example.com", role: "ui-dev-owner" }, dana = { email: "dana@example.com", role: "developer" };
const at = "2026-11-03T10:00:00Z", live = { state: "live", url: "https://example.com/p" }, triage = { verdict: "design", reasons: [] };
const cards = [
  { id: "C-1", kind: "request", title: "Not sized", status: "testing", prototype: live, triage, created_by: bob },
  { id: "C-2", kind: "request", title: "Small", status: "testing", prototype: live, triage, created_by: bob, size: { small: true, by: lou, at } },
  { id: "C-3", kind: "request", title: "Small, approved", status: "spec", triage, created_by: bob, size: { small: true, by: lou, at }, approved: { by: dana, at, small: true } },
  { id: "C-4", kind: "request", title: "Small, against a decision", status: "testing", prototype: live, triage, created_by: bob, size: { small: true, by: lou, at },
    conflicts: [{ decision: "D-1", why: "It tightens them.", text: "Rows stay roomy", status: "active" }] },
  { id: "C-5", kind: "request", title: "Small, filed from Slack", status: "testing", prototype: live, triage, created_by: { agent: true }, size: { small: true, by: lou, at },
    origin: { channel: "slack", reporter: "Dana", email: "dana@example.com" } },
  { id: "C-7", kind: "request", title: "Sent", status: "handed-off", updated: at, triage, created_by: bob, spec: { issue_url: "https://github.com/acme/w/issues/31" }, sent_card: "C-8" },
  { id: "C-8", kind: "issue", title: "Build the spend column", status: "open", bucket: "sprint", designed: { card: "C-7", title: "Sent", at } },
  { id: "C-9", kind: "issue", title: "Still open", status: "open", bucket: "sprint" },
  { id: "C-6", kind: "request", title: "Spec with a question", status: "spec", triage, created_by: bob, approved: { by: bob, at }, spec: { asset: "A-9", review: "draft" },
    threads: [{ id: "T-1", kind: "asks", state: "open", step: "handoff", messages: [{ by: { agent: true }, at, text: "The spec waits for one answer." }],
      questions: [{ text: "What does an empty list show?", why: "No option shows it.", options: ["A short hint", "Nothing"], suggested: "A short hint" }] }] },
];
window.platform = { async request({ method, path, body }) {
  calls.push({ method, path, body });
  const one = path.startsWith("/api/cards/") && cards.find((c) => c.id === decodeURIComponent(path.slice(11)));
  const answer = path === "/api/me" ? { ...ME, email: as + "@example.com" }
    : path === "/api/cards" ? { cards } : path === "/api/agenda" ? { agenda: [] } : one ? { card: one } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("For Developers: the UI dev owner moves it there, a developer but its author approves, the card says who", (t) => open(t, SMALL, async (desk) => {
  const base = desk.url().replace(/[?#].*$/, "");
  const card = async (who, id) => {
    await desk.goto(`${base}?as=${who}#${id}`);
    await desk.waitForFunction((n) => document.querySelector("#detail h2 .num")?.textContent === n, id);
    return desk.textContent("#detail");
  };
  const count = (sel) => desk.locator(`#detail ${sel}`).count();

  await card("lou", "C-1");
  assert.equal(await count('details.more [data-size="small"]'), 1, "the UI dev owner marks an open request, under More");
  assert.equal(await count('[data-act="approve"]'), 0, "and approves no request that is not For Developers");
  await desk.click("#detail details.more > summary");
  await desk.click('#detail [data-size="small"]');
  await desk.click("#cf-ok");
  await desk.waitForFunction(() => calls.some((c) => c.method === "POST" && c.path === "/api/cards/C-1/size"));
  assert.deepEqual(JSON.parse(await desk.evaluate(() => calls.find((c) => c.path === "/api/cards/C-1/size").body)), { small: true });

  const small = await card("dana", "C-2");
  assert.match(small, /For Developers — a developer approves[\s\S]*lou@example\.com/, "the card names who marked it");
  assert.equal(await count('.btn[data-act="approve"]'), 1, "another developer approves a request For Developers");
  assert.equal(await count("[data-size]"), 0, "a developer does not mark it");

  assert.match(await card("bob", "C-2"), /not bob@example\.com who filed it/);
  assert.equal(await count('[data-act="approve"]'), 0, "its author does not approve it");

  assert.match(await card("dana", "C-4"), /A designer approves it/, "the hint names a designer");
  assert.equal(await count('[data-act="approve"]'), 0, "For Developers against a decision in force is a designer's");
  assert.match(await card("dana", "C-5"), /not dana@example\.com who filed it/);
  assert.equal(await count('[data-act="approve"]'), 0, "the reporter of a request filed for them does not approve it");
  await card("bob", "C-5");
  assert.equal(await count('.btn[data-act="approve"]'), 1, "another developer does");

  await card("lou", "C-3");
  assert.match(await desk.$eval("#detail .line5 li:nth-child(4)", (e) => e.dataset.tip || e.title), /^Approved: .*dana@example\.com for developers/, "the stage line names who approved it");
  assert.equal(await count("[data-size]"), 0, "an approved request keeps its size");

  // docs/handoff.md step 2: a question the spec leaves open is asked on the Desk, next to the spec.
  assert.match(await card("dana", "C-6"), /Before Design Desk writes the spec, it needs your answers/);
  assert.equal(await count(".spec-banner[data-s=asks] [data-specq-step]"), 1, "the question is asked in the spec's banner, one at a time");
  assert.equal((await desk.textContent("#detail .line5 li:nth-child(4) .l5-q")).trim(), "1 question", "the strip's Approved step says a question waits");
  assert.match(await desk.getAttribute("#detail .line5", "aria-label"), /^Stage 4 of 5: Approved, a question waits for your answers$/);
  assert.equal(await count("[data-send-form]"), 0, "and not a second time as a form below");
  assert.equal(await count(".spec-banner [data-spec-read]"), 1, "a spec written before it asked still reads");

  // docs/issues.md → On the Desk: the sent issue is linked both ways and leaves the open lists.
  assert.match(await card("dana", "C-7"), /With developers[\s\S]*Sent [\s\S]*Issue #31 ↗[\s\S]*see it in Issues\s*C-8/);
  assert.equal(await count('.follow-prs [data-card="C-8"]'), 1, "the issue's row links its card on Issues");
  assert.match(await card("dana", "C-8"), /Already through Design Desk[\s\S]*Sent/);
  assert.equal(await count('[data-act="draw"]'), 0, "a designed issue is not drawn");
  await desk.click('[data-tab="issues"]');
  await desk.click('[data-filter="issueFilter:sprint"]');
  assert.deepEqual(await desk.$$eval("#list button.open[data-card]", (xs) => xs.map((x) => x.dataset.card)), ["C-9"], "not among the plan's");
  await desk.click('[data-filter="issueFilter:all"]');
  assert.deepEqual((await desk.$$eval("#list button.open[data-card]", (xs) => xs.map((x) => x.dataset.card))).sort(), ["C-8", "C-9"], "All keeps it, with its Designed dot");
  assert.equal(await desk.locator('.row.item:has([data-card="C-8"]) .sdot[data-s="issue-designed"]').count(), 1);
}));

// docs/desk.md → GitHub on the Desk: the sent box's rows, and a pull request's card back to the request.
const FOLLOW = `<script>
const at = "2026-11-03T10:00:00Z", triage = { verdict: "design", reasons: [] }, bob = { email: "bob@example.com", role: "designer" };
const cards = [
  { id: "C-1", kind: "request", title: "Waiting", status: "handed-off", updated: at, triage, created_by: bob, spec: { issue_url: "https://github.com/acme/w/issues/31" } },
  { id: "C-2", kind: "request", title: "Being built", status: "handed-off", updated: at, triage, created_by: bob, spec: { issue_url: "https://github.com/acme/w/issues/32" } },
  { id: "C-3", kind: "change", title: "Spend column", status: "new", source: { repo: "acme/w", pr: 50, url: "https://github.com/acme/w/pull/50" },
    builds: { card: "C-2", title: "Being built", at, url: "https://github.com/acme/w/issues/32" } },
];
const records = [
  { key: "acme/w#31", kind: "issue", state: "open", assignees: [], labels: [], linked: [] },
  { key: "acme/w#32", kind: "issue", state: "open", assignees: ["dana"], labels: [], linked: [{ title: "Spend column", url: "https://github.com/acme/w/pull/50", state: "merged", author: "dana" }] },
];
window.platform = { async request({ method, path }) {
  const one = path.startsWith("/api/cards/") && cards.find((c) => c.id === decodeURIComponent(path.slice(11)));
  const answer = path === "/api/me" ? { role: "designer", email: "bob@example.com", can: {} }
    : path === "/api/cards" ? { cards } : path === "/api/agenda" ? { agenda: [] } : path.startsWith("/api/github") ? { records } : one ? { card: one } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("Sent to developers: one row per issue and pull request; a pull request's card links its request", (t) => open(t, FOLLOW, async (desk) => {
  const base = desk.url().replace(/[?#].*$/, "");
  const rows = async (id) => {
    await desk.goto(`${base}#${id}`);
    await desk.waitForFunction((n) => document.querySelector("#detail h2 .num")?.textContent === n && document.querySelectorAll("#detail .follow-prs li").length > (n === "C-1" ? 0 : 1) && !/…/.test(document.querySelector("#detail .follow-prs")?.textContent || "…"), id);
    return desk.$$eval("#detail .follow-prs li", (xs) => xs.map((x) => [x.firstElementChild, x.lastElementChild].map((e) => e.textContent.replace(/\s+/g, " ").trim()).join(" | ")));
  };
  assert.deepEqual(await rows("C-1"), ["Open | Issue #31 ↗"], "the issue's row; no read time");
  assert.match((await desk.textContent("#detail .build-sec")).trim(), /^Build\s*None yet$/, "no pull request yet: Build says None yet");
  assert.doesNotMatch(await desk.textContent("#detail .sent"), /When it ships|No pull request builds it yet|on GitHub ↗/, "the old lines are gone from the box");
  assert.deepEqual(await rows("C-2"), ["Open | Issue #32 ↗·assigned to dana", "Merged | PR #50 ↗·Spend column·by dana·see it in PR ChangesC-3"], "each pull request on its own row, linked to its card");
  assert.equal(await desk.getAttribute('#detail .follow-prs a[href$="/pull/50"]', "href"), "https://github.com/acme/w/pull/50");
  await desk.click('#detail .follow-prs [data-card="C-3"]');
  await desk.waitForFunction(() => document.querySelector("#detail h2 .num")?.textContent === "C-3");
  assert.match(await desk.textContent("#detail"), /Builds C-2[\s\S]*Being built[\s\S]*Issue #32 ↗/, "the change card links the request it builds");
  assert.equal(await desk.locator('#detail .sent [data-card="C-2"]').count(), 1);
}));

// docs/desk-page.md → Designs, A request's state in the list: a request's Build section and its Build
// state; a change's Builds R-<n> line and a suggestion with Link / Not this one.
const LINKED = (me) => `<script>
window.posts = [];
const at = "2026-11-03T10:00:00Z", triage = { verdict: "design", reasons: [] }, bob = { email: "bob@example.com", role: "designer" };
const cards = [
  { id: "R-1", kind: "request", title: "Being built", status: "handed-off", for: "developers", building: true, updated: at, triage, created_by: bob, approved: { by: bob, at }, design_id: "G-1", spec: { issue_url: "https://github.com/acme/w/issues/32" },
    build_prs: [{ card: "P-1", title: "Spend column", pr: 50, repo: "acme/w", url: "https://github.com/acme/w/pull/50", state: "open", how: "confirmed", verdict: "differs", differences: 2 },
      { card: "P-3", title: "Spend, part two", pr: 52, repo: "acme/w", url: "https://github.com/acme/w/pull/52", state: "draft", how: "explicit", verdict: "matches", differences: 0 }] },
  { id: "R-2", kind: "request", title: "Waiting", status: "handed-off", for: "developers", building: false, updated: at, triage, created_by: bob, approved: { by: bob, at }, design_id: "G-2", spec: { issue_url: "https://github.com/acme/w/issues/33" }, build_prs: [],
    may_build_prs: [{ card: "P-2", title: "Agents table", pr: 51, repo: "acme/w", url: "https://github.com/acme/w/pull/51", state: "open", reason: "It changes the agents table, which the design changes." }] },
  { id: "P-1", kind: "change", title: "Spend column", status: "new", updated: at, source: { repo: "acme/w", pr: 50, url: "https://github.com/acme/w/pull/50" },
    builds: { card: "R-1", title: "Being built", at, url: "https://github.com/acme/w/issues/32", how: "confirmed" }, build_link: { request: "R-1", by: { email: "lou@example.com", name: "Lou" }, at } },
  { id: "P-2", kind: "change", title: "Agents table", status: "new", updated: at, source: { repo: "acme/w", pr: 51, url: "https://github.com/acme/w/pull/51" }, builds: null,
    may_build: [{ request: "R-2", reason: "It changes the agents table, which the design changes." }] },
  { id: "P-3", kind: "change", title: "Spend, part two", status: "new", updated: at, source: { repo: "acme/w", pr: 52, url: "https://github.com/acme/w/pull/52", draft: true } },
];
const records = [{ key: "acme/w#32", kind: "issue", state: "open", assignees: [], labels: [], linked: [{ title: "Spend column", url: "https://github.com/acme/w/pull/50", state: "open" }] },
  { key: "acme/w#33", kind: "issue", state: "open", assignees: [], labels: [], linked: [] }];
window.platform = { async request({ method, path, body }) {
  if (method === "POST") { posts.push({ path, body: body && JSON.parse(body) }); return { status: 200, contentType: "application/json", body: "{}" }; }
  const one = path.startsWith("/api/cards/") && cards.find((c) => c.id === decodeURIComponent(path.slice(11)));
  const answer = path === "/api/me" ? ${JSON.stringify(me)}
    : path === "/api/cards" ? { cards } : path === "/api/agenda" ? { agenda: [] } : path.startsWith("/api/github") ? { records } : one ? { card: one } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;
const LINKER = { role: "ui-dev-owner", email: "lou@example.com", simple: false, can: { "handle-small": true, designs: true, built: true } };

test("linked builds: the request's Build section and Build state, the change's Builds line, Link and Not this one", (t) => open(t, LINKED(LINKER), async (desk) => {
  const base = desk.url().replace(/[?#].*$/, "");
  const go = async (id, ready) => { await desk.goto(`${base}#${id}`); await desk.waitForFunction(([n, sel]) => document.querySelector("#detail h2 .num")?.textContent === n && (!sel || document.querySelector(sel)), [id, ready]); };
  const lines = (sel) => desk.$$eval(sel, (xs) => xs.map((x) => [x.firstElementChild, x.lastElementChild].map((e) => e.textContent.replace(/\s+/g, " ").trim()).join(" | ")));
  await go("R-1", "#detail .build-prs li");
  assert.deepEqual(await lines("#detail .build-prs li"), ["Open | PR #50 ↗·Spend column·2 differences·see it in PR ChangesP-1", "Draft | PR #52 ↗·Spend, part two·Matches the design·see it in PR ChangesP-3"],
    "one line per pull request that builds it, its verdict and its card; the issue's own copy of PR #50 is not a second line");
  assert.match(await desk.textContent("#detail .status"), /Build: a pull request is ready/, "its state says Build");
  await go("R-2", "#detail .build-sec");
  assert.match((await desk.textContent("#detail .build-sec")).trim(), /^Build\s*None yet\s*May build R-2/, "a suggestion is no line of its own, and None yet stays");
  assert.equal((await desk.textContent("#detail .build-sec .maybe-build p")).replace(/\s+/g, " ").trim(), "May build R-2: PR #51 ↗ Agents table, see it in PR ChangesP-2. It changes the agents table, which the design changes.", "the request shows the suggestion too, with its reason");
  assert.doesNotMatch(await desk.textContent("#detail .status"), /Build: a pull request/);
  await desk.click('#detail .build-sec [data-build-link="R-2"]');
  await desk.waitForFunction(() => window.posts.length === 1);
  await desk.click('#detail .build-sec [data-not-builds="R-2"]');
  await desk.waitForFunction(() => window.posts.length === 2);
  assert.deepEqual(await desk.evaluate(() => window.posts.splice(0)), [{ path: "/api/cards/P-2/build-link", body: { request: "R-2", link: true } }, { path: "/api/cards/P-2/build-link", body: { request: "R-2", link: false } }], "Link and Not this one on the request act on its pull request's change");

  assert.equal(await desk.evaluate(() => [...document.querySelectorAll("#list .row")].find((r) => r.querySelector('[data-card="R-1"]'))?.querySelector(".sdot .w")?.textContent ?? "not listed"), "Build", "the list's state word");

  await go("P-1");
  assert.match(await desk.textContent("#detail .builds"), /^Builds R-1\s*This pull request builds Being built\s*R-1, sent to developers as Issue #32 ↗; its design and spec are there\. Linked by you\. Not this one$/, "who linked it, and Not this one to take it back");
  await go("P-2", "#detail .maybe-build");
  assert.equal((await desk.textContent("#detail .maybe-build p")).replace(/\s+/g, " ").trim(), "May build R-2 (WaitingR-2): It changes the agents table, which the design changes.");
  assert.equal(await desk.locator("#detail .builds").count(), 0, "a suggestion is no Builds line");
  await desk.click('#detail [data-build-link="R-2"]');
  await desk.waitForFunction(() => window.posts.length === 1);
  await desk.click('#detail .maybe-build [data-not-builds="R-2"]');
  await desk.waitForFunction(() => window.posts.length === 2);
  assert.deepEqual(await desk.evaluate(() => window.posts), [{ path: "/api/cards/P-2/build-link", body: { request: "R-2", link: true } }, { path: "/api/cards/P-2/build-link", body: { request: "R-2", link: false } }]);

  await desk.click('[data-tab="designs"]');
  await desk.waitForSelector('#list [data-card="R-1"]');
  assert.deepEqual(await desk.$$eval("#list .row .open", (xs) => xs.map((x) => [x.dataset.card, x.querySelector(".bchip")?.textContent || ""])), [["R-1", "Build"], ["R-2", ""]], "To build says Build on its row");
}));

// docs/desk-page.md → Designs: a request approved and not sent shows a suggestion once, in its
// status box; one no longer approved offers no Link, which the store would refuse.
const NOT_SENT = (me) => LINKED(me).replace('  { id: "P-1", kind: "change", title: "Spend column"', `  { id: "R-3", kind: "request", title: "Not sent", status: "spec", updated: at, triage, created_by: bob, approved: { by: bob, at }, build_prs: [],
    may_build_prs: [{ card: "P-2", title: "Agents table", pr: 51, repo: "acme/w", url: "https://github.com/acme/w/pull/51", state: "open", reason: "Same table." }] },
  { id: "R-4", kind: "request", title: "Reopened", status: "variants", updated: at, triage, created_by: bob, build_prs: [],
    may_build_prs: [{ card: "P-2", title: "Agents table", pr: 51, repo: "acme/w", url: "https://github.com/acme/w/pull/51", state: "open", reason: "Same table." }] },
  { id: "P-1", kind: "change", title: "Spend column"`);
test("linked builds: a request not sent shows its suggestion once; one no longer approved offers no Link", (t) => open(t, NOT_SENT(LINKER), async (desk) => {
  const base = desk.url().replace(/[?#].*$/, "");
  const go = async (id, ready) => { await desk.goto(`${base}#${id}`); await desk.waitForFunction(([n, sel]) => document.querySelector("#detail h2 .num")?.textContent === n && (!sel || document.querySelector(sel)), [id, ready]); };
  await go("R-3", "#detail .build-sec");
  assert.deepEqual([await desk.locator("#detail .build-sec").count(), await desk.locator('#detail [data-build-link="R-3"]').count()], [1, 1], "approved and not sent: one Build section, with the suggestion alone");
  assert.doesNotMatch(await desk.textContent("#detail .build-sec"), /None yet/);
  await go("R-4", "#detail .maybe-build");
  assert.equal(await desk.locator("#detail [data-build-link], #detail [data-not-builds]").count(), 0, "a request no longer approved offers no Link");
}));

// docs/desk-page.md → A change's differences from its design: one row each, its state, the three
// actions for who may; the fixed ones folded.
const DIFFS = (me, conflicts = []) => `<script>
window.posts = [];
const at = "2026-11-03T10:00:00Z", lou = { email: "lou@example.com", name: "Lou", role: "ui-dev-owner" }, bob = { email: "bob@example.com", role: "designer" };
const cards = [
  { id: "R-1", kind: "request", title: "Calmer spend", status: "handed-off", for: "developers", building: true, updated: at, triage: { verdict: "design", reasons: [] }, created_by: bob, approved: { by: bob, at }, design_id: "G-1",
    build_prs: [{ card: "P-1", title: "Spend column", pr: 50, repo: "acme/w", url: "https://github.com/acme/w/pull/50", state: "open", how: "explicit", verdict: "differs", differences: 3, accepted: 1 }] },
  { id: "P-1", kind: "change", title: "Spend column", status: "new", updated: at, for: "developers", conflicts: ${JSON.stringify(conflicts)}, source: { repo: "acme/w", pr: 50, url: "https://github.com/acme/w/pull/50" },
    builds: { card: "R-1", title: "Calmer spend", at, url: null, how: "explicit" },
    design_check: { request: "R-1", verdict: "differs", sha: "9c1e7a4f2b", summary: "A label reads otherwise.", differences: [
      { key: "spend label", element: "Spend label", what: "It says of.", new_in: "9c1e7a4f2b" },
      { key: "E-4", element: "Spend pill", card: "E-4", what: "It is blue.", asked: { by: lou, at } },
      { key: "icon", element: "Icon", what: "Missing.", fix: { by: lou, at } },
      { key: "width", element: "Width", what: "Wider.", accepted: { by: lou, at, decision: "D-9" } },
      { key: "line", element: "Limit line", what: "Gone.", fixed: { sha: "9c1e7a4f2b", at } }] } },
];
window.platform = { async request({ method, path, body }) {
  if (method === "POST") { posts.push({ path, body: body && JSON.parse(body) }); return { status: 200, contentType: "application/json", body: "{}" }; }
  const one = path.startsWith("/api/cards/") && cards.find((c) => c.id === decodeURIComponent(path.slice(11)));
  const answer = path === "/api/me" ? ${JSON.stringify(me)} : path === "/api/cards" ? { cards } : path === "/api/agenda" ? { agenda: [] } : one ? { card: one } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;
const OWNER = { role: "ui-dev-owner", email: "lou@example.com", simple: false, can: { "handle-small": true, comment: true, designs: true } };

test("differences from the approved design: a table with each one's state; Fix in code, Fine as built, Ask the designer for who may", (t) => open(t, DIFFS(OWNER), async (desk) => {
  const base = desk.url().replace(/[?#].*$/, "");
  await desk.goto(`${base}#P-1`);
  await desk.waitForSelector("#detail .dcheck .dtab");
  const rows = () => desk.$$eval("#detail .dcheck > .dtab .ft-r", (xs) => xs.map((x) => [x.querySelector(".ft-s").textContent.trim(), x.querySelector(".ft-d p").textContent.trim(), [...x.querySelectorAll("[data-dd-act]")].map((b) => b.textContent.trim())]));
  assert.deepEqual(await rows(), [
    ["New", "Spend label: It says of.", ["Fix in code", "Fine as built", "Ask the designer"]],
    ["Asked a designer · you", "Spend pill E-4: It is blue.", ["Fix in code", "Fine as built", "Undo"]],
    ["Fix asked · you", "Icon: Missing.", ["Fine as built", "Ask the designer", "Undo"]],
    ["Fine as built · you D-9", "Width: Wider.", ["Fix in code", "Ask the designer", "Undo"]]], "one row per difference not fixed, its state and what may be done");
  assert.equal(await desk.getAttribute('#detail .dcheck .ft-s a[data-ref="D-9"]', "href"), "#D-9", "an accepted one links the decision it recorded");
  assert.equal(await desk.locator("#detail .dcheck > .dtab .ft-r").first().locator("figure, .hint").count(), 2, "both sides, a picture or No picture");
  assert.match(await desk.textContent("#detail .dc-fixed > summary"), /^Fixed · 1$/);
  assert.match(await desk.textContent("#detail .dc-fixed .ft-s"), /^Fixed in 9c1e7a4$/);
  assert.equal(await desk.locator("#detail .dc-fixed [data-dd-act]").count(), 0, "nothing to do on a fixed one");
  const hint = await desk.textContent("#detail .dcheck");
  assert.match(hint, /The UI dev owner settles each one first: fix it in code, keep it as built, or ask a designer about a bigger one\./);
  assert.doesNotMatch(hint, /A designer decides whether it stays/);

  // Fix in code opens a box; its words become the draft.
  await desk.click('#detail [data-dd-act="fix"][data-dd-key="spend label"]');
  await desk.waitForSelector("#detail [data-dc-text]");
  assert.equal(await desk.inputValue("#detail [data-dc-text]"), "It says of.");
  await desk.fill("#detail [data-dc-text]", "Use the slash.");
  await desk.click('#detail [data-dc-add="spend label"]');
  await desk.waitForFunction(() => window.posts.length === 1);
  await desk.click('#detail [data-dd-act="fine"][data-dd-key="E-4"]');
  await desk.waitForFunction(() => window.posts.length === 2);
  await desk.click('#detail [data-dd-act="none"][data-dd-key="width"]');
  await desk.waitForFunction(() => window.posts.length === 3);
  await desk.click('#detail [data-dd-act="ask"][data-dd-key="icon"]');
  await desk.waitForFunction(() => window.posts.length === 4);
  assert.deepEqual(await desk.evaluate(() => window.posts), [
    { path: "/api/cards/P-1/design-difference", body: { key: "spend label", action: "fix", text: "Use the slash." } },
    { path: "/api/cards/P-1/design-difference", body: { key: "E-4", action: "fine" } },
    { path: "/api/cards/P-1/design-difference", body: { key: "width", action: "none" } },
    { path: "/api/cards/P-1/design-difference", body: { key: "icon", action: "ask" } }]);

  await desk.goto(`${base}#R-1`);
  await desk.waitForSelector("#detail .build-prs li");
  assert.match(await desk.textContent("#detail .build-prs li"), /3 differences, 1 fine as built/, "the Build line counts open ones");
}));

test("differences from the approved design: no actions for a developer, nor for a UI dev owner on a change against a decision in force", async (t) => {
  for (const [me, conflicts] of [[{ role: "developer", email: "dev@example.com", simple: false, can: { comment: true } }, []], [OWNER, [{ decision: "D-1", why: "x", status: "active", text: "Pills stay green" }]]]) {
    await open(t, DIFFS(me, conflicts), async (desk) => {
      const base = desk.url().replace(/[?#].*$/, "");
      await desk.goto(`${base}#P-1`);
      await desk.waitForSelector("#detail .dcheck .dtab");
      assert.equal(await desk.locator("#detail .dcheck .ft-r").count(), 5, me.role);
      assert.equal(await desk.locator("#detail [data-dd-act]").count(), 0, `${me.role}: sees them, settles none`);
      assert.match(await desk.textContent("#detail .dcheck .ft-s"), /New/);
    });
  }
});

test("linked builds: who may not mark a change For Developers handled sees no Link; simple mode's pill reads Build, kept In dev", (t) => open(t, LINKED({ role: "developer", email: "dev@example.com", simple: true, can: {} }), async (desk) => {
  const base = desk.url().replace(/[?#].*$/, "");
  await desk.goto(`${base}#P-2`);
  await desk.waitForSelector("#detail .maybe-build");
  assert.equal(await desk.locator("#detail [data-build-link], #detail [data-not-builds]").count(), 0);
  await desk.goto(`${base}#R-1`);
  await desk.waitForFunction(() => document.querySelector("#detail .sh-line .spill")?.textContent === "Build");
  assert.equal(await desk.getAttribute("#detail .sh-line .spill", "data-s"), "build");
  await desk.goto(`${base}#R-2`);
  await desk.waitForFunction(() => document.querySelector("#detail .sh-line .spill")?.textContent === "In dev");
  await desk.click("details.sf > summary");
  await desk.click('[data-simf="states:dev"]');
  await desk.waitForFunction(() => document.querySelector('#list [data-card="R-1"] .spill'));
  assert.deepEqual(await desk.$$eval("#list [data-card]", (xs) => xs.filter((x) => x.dataset.card.startsWith("R-")).map((x) => [x.dataset.card, x.querySelector(".spill").textContent])), [["R-1", "Build"], ["R-2", "In dev"]], "in the In dev group");
}));

// Deciding straight away (docs/desk.md → Deciding straight away): the UI dev owner's buttons,
// the options folded under a live prototype, and Approve taking the prototype's option.
const SKIP = `<script>
window.calls = [];
const lou = { email: "lou@example.com", role: "ui-dev-owner" }, bob = { email: "bob@example.com", role: "developer" };
const triage = { verdict: "design", reasons: [] }, variants = [{ id: "v1", name: "Quiet" }, { id: "v2", name: "Bold" }];
const cards = [
  { id: "C-1", kind: "request", title: "Checked", status: "triage", triage, created_by: bob },
  { id: "C-2", kind: "request", title: "Live", status: "testing", prototype: { state: "live", url: "https://example.com/p" }, triage, variants, live_pick: { variant: "v2", name: "Bold", version: 2, states: [], by: lou, at: "2026-11-03T10:00:00Z" }, created_by: bob },
  { id: "C-3", kind: "request", title: "Failed", status: "prototype", prototype: { state: "failed" }, triage, variants, created_by: bob },
  { id: "C-4", kind: "request", title: "Expired", status: "testing", prototype: { state: "expired" }, triage, variants, created_by: bob },
  { id: "C-5", kind: "request", title: "Against", status: "triage", triage, created_by: bob, conflicts: [{ decision: "D-1", why: "x", text: "Rows stay roomy", status: "active" }] },
  { id: "C-6", kind: "request", title: "Adjust", status: "triage", triage, created_by: bob, request: { type: "adjustment" } },
];
window.platform = { async request({ method, path, body }) {
  calls.push({ method, path, body });
  const one = path.startsWith("/api/cards/") && cards.find((c) => c.id === decodeURIComponent(path.slice(11)));
  const answer = path === "/api/me" ? { ...lou, can: { size: true, explore: true, skip: true, build: true, revise: true }, handoff: { idea: "desk", adjustment: "coding-agent" } }
    : path === "/api/cards" ? { cards } : path === "/api/agenda" ? { agenda: [] } : one ? { card: one } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("deciding straight away: a UI dev owner approves or decides; a live prototype folds the options and approves its own", (t) => open(t, SKIP, async (desk) => {
  const base = desk.url().replace(/[?#].*$/, "");
  const card = async (id) => {
    await desk.goto(`${base}#${id}`);
    await desk.waitForFunction((n) => document.querySelector("#detail h2 .num")?.textContent === n, id);
  };
  await card("C-1");
  assert.equal(await desk.locator('#detail .btn[data-act="approve"]').count(), 1, "send to developers before any option");
  assert.equal(await desk.locator('#detail [data-act="close"]').count(), 1, "or close it with a decision");
  await desk.click('#detail [data-act="close"]');
  assert.equal(await desk.locator("#cf-choices input").count(), 0, "a UI dev owner only closes with a decision");
  await desk.fill("#confirm-form [name=note]", "Headers stay as they are.");
  await desk.click("#cf-ok");
  await desk.waitForFunction(() => calls.some((c) => c.method === "POST" && c.path === "/api/cards/C-1/decide"));
  assert.deepEqual(JSON.parse(await desk.evaluate(() => calls.find((c) => c.path === "/api/cards/C-1/decide").body)), { text: "Headers stay as they are." });

  await card("C-2");
  assert.equal(await desk.locator("#detail details.fold:not(.sect):has(#variant-frame)").evaluate((x) => x.open), false, "the options fold while the prototype is live");
  assert.equal(await desk.locator('#detail details.fold [data-act="build"]').count(), 1, "building again sits with them");
  await desk.click('#detail .next [data-act="approve"]');
  assert.match(await desk.textContent("#cf-body"), /Bold\*?\*?, version 2/, "the dialog names the prototype's option and version");
  assert.equal(await desk.locator("#cf-choices input").count(), 0, "and offers no other");
  assert.equal(await desk.locator("#cf-check2-wrap").isHidden(), true, "an idea's spec stays on the Desk: no straight to implementation");
  await desk.click("#cf-ok");
  await desk.waitForFunction(() => calls.some((c) => c.method === "POST" && c.path === "/api/cards/C-2/actions"));
  assert.equal(JSON.parse(await desk.evaluate(() => calls.find((c) => c.path === "/api/cards/C-2/actions").body)).note, "v2");

  for (const id of ["C-3", "C-4"]) {
    await card(id);
    assert.equal(await desk.locator("#detail details.fold:not(.sect):has(#variant-frame)").count(), 0, `${id}: no live prototype, the options stay open`);
    assert.equal(await desk.locator('#detail .next [data-act="close"]').count(), 1, `${id}: close with a decision on a switched-off prototype`);
  }
  await card("C-5");
  assert.equal(await desk.locator('#detail [data-act="approve"]').count(), 0, "against a decision in force a UI dev owner does not send it");
  assert.equal(await desk.locator('#detail [data-act="close"]').count(), 1);
  await card("C-6");
  await desk.click('#detail [data-act="approve"]');
  assert.equal(await desk.locator("#cf-check2-wrap").isVisible(), true, "an adjustment reaches the coding agent: the box is offered");
  await desk.check("#confirm-form [name=check2]");
  await desk.click("#cf-ok");
  await desk.waitForFunction(() => calls.some((c) => c.method === "POST" && c.path === "/api/cards/C-6/actions"));
  assert.equal(JSON.parse(await desk.evaluate(() => calls.find((c) => c.path === "/api/cards/C-6/actions").body)).implement, true);
}));

test("the Desk opens on Requests, a first visit too", (t) => open(t, SKIP.replace(`try { localStorage.setItem("desk-guide-seen", "1"); } catch {}`, `try { localStorage.clear(); } catch {}`), async (desk) => {
  await desk.waitForSelector('[data-tab="requests"][aria-current="true"]');
  assert.equal(await desk.getAttribute("#help", "aria-current"), "false", "How it works waits under the question mark");
}));

// One request with a public comment; the viewer's own private ask answered about it.
const PRIVATE = `<script>
const card = { id: "C-5", kind: "request", title: "Show limits", status: "variants", variants: [], threads: [
  { id: "T-1", kind: "comment", state: "open", messages: [{ by: { email: "d@example.com" }, at: "2026-11-04T10:00:00Z", text: "A public note." }] }] };
const asks = [{ id: "T-9", kind: "private", owner: "d@example.com", state: "answered", context: { page: "product", label: "Product page" }, created: "2026-11-04T09:00:00Z",
  messages: [{ by: { email: "d@example.com" }, at: "2026-11-04T09:00:00Z", text: "Asked on another page" }] }, { id: "T-2", kind: "private", created: "2026-11-04T10:00:00Z", owner: "d@example.com", state: "answered", context: { card: "C-5", label: "C-5 Show limits" },
  messages: [{ by: { email: "d@example.com" }, at: "2026-11-04T10:00:00Z", text: "Why does it look like this today?" }, { by: { agent: true }, at: "2026-11-04T10:01:00Z", text: "Like a fuel gauge. It shows one total." }] }];
const posted = [];
window.platform = { async request({ path, method, body }) {
  if (method === "POST") posted.push({ path, body: JSON.parse(body || "{}") });
  const answer = path === "/api/me" ? { role: "designer", email: "d@example.com", can: { ask: true, comment: true } }
    : path === "/api/cards" ? { cards: [card] } : path === "/api/private" && method !== "POST" ? { asks } : path.startsWith("/api/cards/C-5") && method !== "POST" ? { card } : path === "/api/agenda" ? { agenda: [] } : path === "/api/people" ? ${PEOPLE} : { inbox: { id: "I-1" } };
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("a private ask: a corner chat that names its context, says only you see it, starters and own text send, a brief goes public only by hand", (t) => open(t, PRIVATE, async (desk) => {
  await desk.goto(desk.url().replace(/#.*$/, "") + "#C-5");
  await desk.waitForSelector("#detail h2");
  assert.equal(await desk.$$eval("#detail .thread", (x) => x.length), 1, "the card shows only the public comment");
  assert.match(await desk.textContent("[data-ask-open]"), /Ask privately about this request/, "the button names what is open");
  await desk.click("[data-ask-open]");
  await desk.waitForSelector('.ask-panel [data-brief="T-2"]');
  assert.deepEqual(await desk.$$eval(".ask-msg", (x) => x.map((n) => [...n.classList].pop())), ["me", "agent"], "one chat: the question on the right, the answer on the left");
  assert.doesNotMatch(await desk.textContent(".ask-body"), /Asked on another page/, "each item has its own chat");
  assert.equal(await desk.$$eval("#ask [data-reply]", (x) => x.length), 0, "no follow-up box: the chat is one line");
  assert.match(await desk.textContent(".ask-ctx"), /About: C-5 Show limits/, "the chat says what it is about");
  assert.match(await desk.$eval(".ask-panel header .chip", (c) => c.title || c.dataset.tip || ""), /Only you and Design Desk see these.*nothing goes to Slack/, "it says only you see it");
  assert.equal(await desk.$eval(".ask-body", (b) => Math.round(b.scrollTop + b.clientHeight) >= b.scrollHeight - 1), true, "it opens on the newest message");
  assert.equal(await desk.$$eval("[data-ask-starter]", (x) => x.length), 5, "five starters");
  // One size for both sides: the person's bubble once inherited 12px from the header's `.me` chip
  // while the answer read at 14px.
  const sizes = await desk.$$eval(".ask-msg", (x) => x.map((n) => getComputedStyle(n).fontSize));
  assert.deepEqual(sizes, ["14px", "14px"], "a question and its answer read at the same size");
  await desk.click('[data-ask-starter="fixed"]');
  await desk.waitForFunction(() => posted.length === 1);
  assert.deepEqual(await desk.evaluate(() => posted[0]), { path: "/api/private", body: { text: "What can't change, and why?", starter: "fixed", context: { card: "C-5", label: "C-5 Show limits" } } });
  await desk.fill("#ask-text", "Is the bar too thin?");
  await desk.click("[data-ask-send]");
  await desk.waitForFunction(() => posted.length === 2);
  assert.deepEqual(await desk.evaluate(() => [posted[1].body.text, posted[1].body.starter]), ["Is the bar too thin?", null], "a question of their own");
  // A redraw replaces the box; it keeps the caret and the focus of whoever was typing in it. The
  // card redraws on a hashchange, as when an answer lands; the box must be a new one after it.
  await desk.fill("#ask-text", "Typing while an answer lands");
  await desk.focus("#ask-text");
  await desk.evaluate(() => { const t = document.querySelector("#ask-text"); t.setSelectionRange(9, 9); t.dataset.before = "1"; });
  await desk.evaluate(() => window.dispatchEvent(new HashChangeEvent("hashchange")));
  await desk.waitForFunction(() => { const t = document.querySelector("#ask-text"); return t && !t.dataset.before; });
  assert.equal(await desk.evaluate(() => document.activeElement?.id), "ask-text", "the box keeps the focus");
  assert.equal(await desk.evaluate(() => document.querySelector("#ask-text").selectionStart), 9, "and the caret");
  assert.equal(await desk.inputValue("#ask-text"), "Typing while an answer lands", "and what was typed");
  await desk.click('[data-brief="T-2"]');
  assert.match(await desk.inputValue("#composer-text"), /fuel gauge/, "the brief lands as text in the page's public comments box");
  assert.equal(await desk.evaluate(() => posted.length), 2, "nothing is sent until the person sends it from the public box");
}));

// Close is ✕ alone in the private ask's header, and Esc closes it too (desk/guidelines.html → Dialogs and forms).
test("a private ask closes with its ✕ and with Esc", (t) => open(t, PRIVATE, async (desk) => {
  await desk.goto(desk.url().replace(/#.*$/, "") + "#C-5");
  await desk.waitForSelector("[data-ask-open]");
  await desk.click("[data-ask-open]");
  await desk.waitForSelector(".ask-panel");
  assert.equal(await desk.textContent(".ask-panel header .dlg-x"), "✕");
  await desk.click(".ask-panel header .dlg-x");
  assert.equal(await desk.locator(".ask-panel").count(), 0, "✕ closes it");
  await desk.click("[data-ask-open]");
  await desk.waitForSelector(".ask-panel");
  await desk.press("#ask-text", "Escape");
  assert.equal(await desk.locator(".ask-panel").count(), 0, "Esc closes it");
}));

// The answer once stayed behind the three dots until the person left the box or sent again: the
// poll skipped the redraw while the focus was in the chat, where it is right after a send.
test("a private ask's answer shows as it lands, with the person still in the box", (t) => open(t, PRIVATE, async (desk) => {
  await desk.goto(desk.url().replace(/#.*$/, "") + "#C-5");
  await desk.waitForSelector("[data-ask-open]");
  await desk.click("[data-ask-open]");
  await desk.waitForSelector(".ask-panel");
  await desk.evaluate(() => asks.push({ id: "T-3", kind: "private", owner: "d@example.com", state: "open", needs_agent: true, context: { card: "C-5", label: "C-5 Show limits" }, created: "2026-11-04T11:00:00Z",
    messages: [{ by: { email: "d@example.com" }, at: "2026-11-04T11:00:00Z", text: "Is this still relevant?" }] }));
  await desk.fill("#ask-text", "Is this still relevant?");
  await desk.press("#ask-text", "Enter");
  await desk.waitForSelector(".ask-msg.typing");
  // The person already writes the next question when the answer lands.
  await desk.fill("#ask-text", "And one more");
  await desk.evaluate(() => { const th = asks.at(-1); th.needs_agent = false; th.state = "answered"; th.messages.push({ by: { agent: true }, at: "2026-11-04T11:01:00Z", text: "It was redesigned last week." }); });
  await desk.waitForFunction(() => /It was redesigned last week/.test(document.querySelector(".ask-body")?.textContent || ""), null, { timeout: 12000 });
  assert.equal(await desk.$$eval(".ask-msg.typing", (x) => x.length), 0, "the three dots leave with the answer");
  assert.equal(await desk.evaluate(() => document.activeElement?.id), "ask-text", "the box keeps the focus");
  assert.equal(await desk.inputValue("#ask-text"), "And one more", "and what was typed");
  // Nothing new: the next polls leave the chat as it is. The wait counts the polls that read the asks.
  await desk.evaluate(() => { document.querySelector(".ask-panel").dataset.before = "1";
    const ask = platform.request; window.reads = 0; platform.request = async (r) => { const a = await ask(r); if (r.path === "/api/private" && r.method !== "POST") setTimeout(() => reads++, 50); return a; }; });
  await desk.waitForFunction(() => reads >= 1, null, { timeout: 20000 });
  assert.equal(await desk.$eval(".ask-panel", (p) => p.dataset.before), "1", "a poll with nothing new does not redraw the chat");
}));

// A redraw for a new answer keeps a keyboard user's place on the panel's buttons, not only in the box.
test("a private ask's answer lands with the focus on the send button, and the focus stays there", (t) => open(t, PRIVATE, async (desk) => {
  await desk.goto(desk.url().replace(/#.*$/, "") + "#C-5");
  await desk.waitForSelector("[data-ask-open]");
  await desk.click("[data-ask-open]");
  await desk.waitForSelector(".ask-panel");
  await desk.evaluate(() => asks.push({ id: "T-4", kind: "private", owner: "d@example.com", state: "open", needs_agent: true, context: { card: "C-5", label: "C-5 Show limits" }, created: "2026-11-04T11:00:00Z",
    messages: [{ by: { email: "d@example.com" }, at: "2026-11-04T11:00:00Z", text: "Is this still relevant?" }] }));
  await desk.fill("#ask-text", "Is this still relevant?");
  await desk.press("#ask-text", "Enter");
  await desk.waitForSelector(".ask-msg.typing");
  await desk.focus("[data-ask-send]");
  await desk.evaluate(() => { const th = asks.at(-1); th.needs_agent = false; th.state = "answered"; th.messages.push({ by: { agent: true }, at: "2026-11-04T11:01:00Z", text: "It was redesigned last week." }); });
  await desk.waitForFunction(() => /It was redesigned last week/.test(document.querySelector(".ask-body")?.textContent || ""), null, { timeout: 12000 });
  assert.equal(await desk.evaluate(() => document.activeElement?.hasAttribute("data-ask-send")), true, "the send button keeps the focus");
}));

// docs/desk-page.md → Lists and Folds stay folded; docs/requests.md → Triage. The page runs where local
// storage throws, as in its sandboxed frame.
const FOLD = `<script>
Object.defineProperty(window, "localStorage", { get() { throw new DOMException("denied", "SecurityError"); } });
window.calls = [];
const at = (d) => "2026-11-0" + d + "T10:00:00Z";
const triage = { verdict: "needs-developer", reasons: ["The price per seat is not in the data."], cannot: ["Show the price per seat: the screen has no such number."] };
const full = { id: "C-2", kind: "request", title: "Clearer plan cards", status: "feedback", created: at(2), updated: at(9), triage, prototype: { state: "none" }, threads: [],
  request: { type: "idea", problem: "The plan cards are hard to compare. It uses the brightest colour of the product and a big illustration, so people who have nothing to do yet think something broke. Two of them said so in last week's interviews, and support hears it every month. We would like it calm, small and plain, with one quiet line on what comes next." },
  research: { verdict: "deliberate", summary: "The cards were made so on purpose. It uses the brightest colour of the product and a big illustration, so people who have nothing to do yet think something broke. Two of them said so in last week's interviews, and support hears it every month. We would like it calm, small and plain, with one quiet line on what comes next.", links: [] },
  variants: [{ id: "v1", name: "Quiet", asset: "A-1" }, { id: "v2", name: "Bold", asset: "A-1" }] };
const plain = { id: "C-6", kind: "request", title: "Softer colours", status: "feedback", created: "2026-10-31T10:00:00Z", updated: at(7), triage: { verdict: "design", reasons: [] },
  prototype: { state: "none" }, threads: [], request: { type: "idea", problem: "Softer colours." } };
const cards = [
  { id: "C-1", kind: "request", title: "Oldest", status: "feedback", created: at(1), updated: at(8) },
  { ...full, triage: "needs-developer", variants: 2 },
  { id: "C-3", kind: "request", title: "Newest", status: "feedback", created: at(3), updated: at(4) },
  { ...plain, triage: "design" },
  { id: "C-4", kind: "change", title: "Shipped first", created: at(6), updated: at(6), source: { pr: 1, merged_at: at(1) } },
  { id: "C-5", kind: "change", title: "Shipped last", created: at(5), updated: at(5), source: { pr: 2, merged_at: at(4) } },
];
window.platform = { async request({ method, path, body }) {
  calls.push({ method, path, body });
  const answer = path === "/api/me" ? { role: "admin", email: "lead@example.com", can: { explore: true, choose: true, vote: true } }
    : path === "/api/cards" ? { cards } : path === "/api/agenda" ? { agenda: [] } : path === "/api/cards/C-2" ? { card: full } : path === "/api/cards/C-6" ? { card: plain }
    : path.startsWith("/api/assets/") ? { id: "A-1", kind: "variant", content: "<p>An option</p>" } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
</script>`;

test("lists show the newest first; a folded box stays folded on another option; neither Design only nor Needs a developer is a label by the title, every verdict is in the steps", (t) => open(t, FOLD, async (desk) => {
  const base = desk.url().replace(/[?#].*$/, "");
  await desk.goto(`${base}#C-2`);
  await desk.waitForFunction(() => document.querySelector("#detail h2 .num")?.textContent === "C-2");
  const rows = () => desk.$$eval("#list button.open[data-card]", (xs) => xs.map((x) => x.dataset.card));
  assert.deepEqual(await rows(), ["C-3", "C-2", "C-1", "C-6"], "requests by the day they came, not by their last update");
  assert.equal(await desk.locator("#list .chip", { hasText: "Design only" }).count(), 0, "no Design only label in the list");

  assert.equal(await desk.locator("#detail .sub .chip", { hasText: "Needs a developer" }).count(), 0, "no Needs a developer label beside the title");
  assert.match(await desk.$eval("#detail .line5 li:first-child", (e) => e.dataset.tip || e.title), /^Checking: Needs a developer/, "the stage line names it");
  assert.equal(await desk.locator(".made-col h4", { hasText: "What can be done" }).count(), 0, "no What can be done in the box");
  assert.doesNotMatch(await desk.textContent(".made-col"), /deliberate decision/, "no label on what is already known");
  assert.match(await desk.textContent(".standing details.fold summary"), /1 part needs a developer/, "what design cannot do folds under the status");
  await desk.click(".moves [data-dev-ask]");
  assert.equal(await desk.$eval("#dev-parts", (d) => d.open), true, "Contact a developer opens what design cannot do");
  assert.equal(await desk.locator(".moves [data-dev-ask]").count(), 0, "once opened, it leaves the row");
  assert.equal(await desk.locator("#dev-parts [data-dev-copy]").count(), 1, "with a question for a developer to copy");

  await desk.click('[data-brief-toggle="made"]');
  assert.equal(await desk.locator(".made-col.clamped").count(), 1, "folded");
  await desk.click('[data-variant="v2"]');
  await desk.waitForFunction(() => document.querySelector('[data-variant="v2"]')?.getAttribute("aria-pressed") === "true");
  assert.equal(await desk.locator(".made-col.clamped").count(), 1, "still folded on another option");

  await desk.goto(`${base}#C-6`);
  await desk.waitForFunction(() => document.querySelector("#detail h2 .num")?.textContent === "C-6");
  assert.equal(await desk.locator(".top2 > .brief:not(.made-col) .brief-toggle:not([hidden])").count(), 0, "a request of one short line has nothing to fold: no Show or Hide");
  assert.equal(await desk.locator(".top2 > .brief.clamped").count(), 0, "and it is never folded");
  assert.equal(await desk.locator("#detail .sub .chip", { hasText: "Design only" }).count(), 0, "no Design only label by the title");
  assert.match(await desk.$eval("#detail .line5 li:first-child", (e) => e.dataset.tip || e.title), /^Checking: Design only/, "the stage line names the verdict");

  await desk.click('[data-tab="new"]');
  await desk.click('[data-filter="newFilter:open"]');
  assert.deepEqual(await rows(), ["C-5", "C-4"], "changes by the day they shipped");
}));

// A preview of a part (the hover peek, All elements, the enlarged part) hides the review bar,
// and with it the outline its Show hotspots switch draws from the start.
test("a preview of a design shows neither the review bar nor the hotspots' outline", async (t) => {
  const browser = chromium();
  if (!browser) return t.skip("no browser here");
  let pw;
  try { pw = req("playwright-core"); } catch (e) { if (e.code === "MODULE_NOT_FOUND") return t.skip("toolkit dependencies are not installed"); throw e; }
  Object.assign(process.env, browser.env);
  const src = (re) => { const m = page.match(re); assert.ok(m, `the page has ${re}`); return m[0]; };
  const { SNIP_SCRIPT, ZOOM_SCRIPT } = new Function(`${src(/const js = \(v\) => [^\n]+;/)}
    ${src(/const OPEN_VIEW = [^\n]+;/)}
    ${src(/const SNIP_SCRIPT = [\s\S]*?<\\\/script>`;/)}
    ${src(/const ZOOM_SCRIPT = [\s\S]*?<\\\/script>`;/)}
    return { SNIP_SCRIPT, ZOOM_SCRIPT };`)();
  const sel = '[data-view="2"] button';
  const chrome = await pw.chromium.launch({ executablePath: browser.executablePath, args: ["--no-sandbox", "--disable-gpu"] });
  try {
    const pg = await chrome.newPage();
    const state = () => pg.evaluate(() => ({ bar: getComputedStyle(document.getElementById("review")).display,
      hot: document.documentElement.classList.contains("review-hot"), checked: document.querySelector("#review [data-hot]").getAttribute("aria-checked") }));
    await pg.setContent(WITH_BAR);
    const own = await state();
    assert.deepEqual([own.hot, own.checked], [true, "true"], "the design itself starts with Show hotspots on");
    for (const [name, sc] of [["a part's preview", SNIP_SCRIPT(sel, "", false)], ["the whole design's preview", SNIP_SCRIPT("", "", false)], ["an enlarged part", ZOOM_SCRIPT(sel)]]) {
      await pg.setContent(WITH_BAR.replace("</body>", `${sc}</body>`));
      assert.deepEqual(await state(), { bar: "none", hot: false, checked: "false" }, name);
      // The part is on view 2: it opens, though the bar makes its buttons only once the page is parsed.
      if (name !== "the whole design's preview") assert.equal(await pg.evaluate(() => document.querySelector("[data-view].review-shown")?.dataset.view), "2", `${name} opens the part's view`);
    }
  } finally {
    await chrome.close();
  }
});

// Differences from Figma (docs/desk.md → Differences from Figma): a screen and a request
// compared with their frames, an admin with Figma on for the Desk.
const FIGMA = `<script>
window.posts = [];
const frame = { url: "https://www.figma.com/design/AbC123/App?node-id=12-40", name: "Agents list", version: "9f2c", edited: "2026-11-04T10:00:00Z" };
const diffs = [{ part: "Rows", what: "less space between rows", severity: "minor", figma: "gap 16px", product: "gap 12px" },
  { part: "Header", what: "the title is smaller", severity: "major", figma: "24 / 500", product: "20 / 500" }];
const row = { verdict: "differs", count: 2, frame: "Agents list", checked: "2026-11-05T10:00:00Z" };
const cards = [
  { id: "C-1", kind: "screen", title: "Agents list", status: "current", path: "/agents", figma: { ...row }, figma_check: { verdict: "differs", frame: { ...frame, shot: "A-2" }, checked: "2026-11-05T10:00:00Z", differences: diffs } },
  { id: "C-2", kind: "request", title: "Bigger send button", status: "feedback", request: { problem: "Too small.", figma: frame.url }, triage: { verdict: "design" },
    variants: [{ id: "v1", name: "Calm", asset: "A-1", version: 1 }], figma: row,
    figma_check: { verdict: "differs", variant: "v1", frame, checked: "2026-11-05T10:00:00Z", differences: diffs } },
];
window.platform = { async request({ method, path, body }) {
  if (method === "POST") {
    posts.push({ path, body: JSON.parse(body || "{}") });
    // The Desk keeps the person's choice: /api/me answers it from then on, as the server does.
    if (path === "/api/prefs") window.figmaPref = JSON.parse(body).figma;
    // Close keeps its state, as the store does: the list and the page read it back.
    if (path === "/api/cards/C-1/figma-close") { const on = JSON.parse(body).on; cards[0].figma.closed = on; if (on) cards[0].figma_check.closed = { by: { email: "a@example.com" }, at: "2026-11-06T10:00:00Z" }; else delete cards[0].figma_check.closed; }
    return { status: 200, contentType: "application/json", body: JSON.stringify(path === "/api/prefs" ? { figma: window.figmaPref } : { figma_check: {} }) };
  }
  const one = path.startsWith("/api/cards/") && cards.find((c) => c.id === decodeURIComponent(path.slice(11)));
  const answer = path === "/api/me" ? { role: "admin", email: "a@example.com", key: "a@example.com", figma: true, figma_pref: window.figmaPref ?? true, can: { handle: true, revise: true, figma: true, request: true, queue: true } }
    : path === "/api/cards" ? { cards } : path === "/api/agenda" ? { agenda: [] } : path === "/api/people" ? ${PEOPLE}
    : path === "/api/assets/A-1" ? { id: "A-1", contentType: "text/html", encoding: "utf8", data: "<body><button>Send</button></body>" }
    : path === "/api/assets/A-2" ? { id: "A-2", contentType: "image/png", encoding: "base64", data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=" }
    : one ? { card: one } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("Differences from Figma: the Product page lists what is in the product, a box folds to one line, × and Work into the design send, the menu switch hides it", (t) => open(t, FIGMA, async (desk) => {
  const base = desk.url().replace(/#.*$/, "");
  await desk.goto(`${base}#product`);
  await desk.click('[data-filter="productFilter:differences"]');
  await desk.waitForSelector("#list .row");
  assert.deepEqual(await desk.$$eval("#list .row [data-card]", (xs) => xs.map((x) => x.dataset.card)), ["C-1"], "a screen is listed; a request is not");
  assert.match(await desk.textContent("#list .row"), /2 differences[\s\S]*Screen[\s\S]*Agents list/);
  // A row opens its comparison: the status box, then the table with the major one first.
  await desk.click('#list [data-card="C-1"]');
  await desk.waitForSelector("#detail .status");
  assert.match(await desk.textContent("#detail .status"), /2 differences from Figma[\s\S]*Open in Figma[\s\S]*Open the screen/);
  assert.deepEqual(await desk.$$eval("#detail .ft-r .ft-d b", (xs) => xs.map((x) => x.textContent)), ["Header", "Rows"], "major first");
  // The row's red !: its words open on hover, its tooltip one whole sentence.
  assert.equal(await desk.textContent('#list [data-card="C-1"] .vdot .w'), "2 differences from Figma");
  assert.equal(await desk.getAttribute('#list [data-card="C-1"] .vdot .tag', "data-tip"), "It differs from its frame in Figma in 2 places", "the title becomes the Desk's own tooltip");
  assert.match(await desk.textContent("#list .row .prov"), /checked:[\s\S]*type:[\s\S]*Screen[\s\S]*frame:[\s\S]*Agents list/, "the line under the title reads like a request's");
  // A side with no picture: an empty box, its caption under it as under a picture.
  assert.deepEqual(await desk.$$eval("#detail .figdiffs figcaption", (xs) => xs.map((x) => x.textContent)), ["In Figma", "In the product"]);
  assert.equal(await desk.textContent("#detail .figdiffs .nopic-f .nopic-box"), "No picture");
  // Under ⋯: Close and Add to presentation. Close moves it to Closed; Reopen the last one goes back to Differs.
  await desk.click("#detail .status .more summary");
  assert.equal(await desk.locator('#detail .status .menu [data-act="queue"]').count(), 1, "Add to presentation is under ⋯");
  await desk.click('#detail .status [data-fig-close="1"]');
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/cards/C-1/figma-close"));
  assert.deepEqual(await desk.evaluate(() => posts.find((p) => p.path === "/api/cards/C-1/figma-close").body), { on: true });
  await desk.waitForFunction(() => [...document.querySelectorAll(".toast")].some((t) => t.textContent.startsWith("Closed for everyone")));
  await desk.waitForSelector('[data-filter="figFilter:closed"]');
  assert.equal(await desk.locator('#list [data-card="C-1"]').count(), 0, "off Differs");
  await desk.click('[data-filter="figFilter:closed"]');
  await desk.waitForSelector('#list [data-card="C-1"]');
  assert.equal(await desk.locator('#list [data-card="C-1"] .vdot').count(), 0, "a closed one keeps no !");
  await desk.click('#list [data-card="C-1"]');
  await desk.waitForSelector('#detail .status[data-o="closed"]');
  await desk.click("#detail .status .more summary");
  await desk.click('#detail .status [data-fig-close="0"]');
  await desk.waitForFunction(() => posts.filter((p) => p.path === "/api/cards/C-1/figma-close").length === 2);
  assert.deepEqual(await desk.evaluate(() => posts.filter((p) => p.path === "/api/cards/C-1/figma-close")[1].body), { on: false }, "Reopen sends on: false");
  await desk.waitForFunction(() => [...document.querySelectorAll(".toast")].some((t) => t.textContent === "Back on Product → Differences."));
  await desk.waitForFunction(() => !document.querySelector('[data-filter="figFilter:closed"]'));
  assert.equal(await desk.getAttribute('[data-filter="figFilter:differs"]', "aria-pressed"), "true", "back on Differs, a lit filter");

  // On the screen itself: folded to one line with the counts; × takes one off for everyone.
  // The address already reads #C-1 (the page keeps it): another place first, so the link opens anew.
  await desk.goto(`${base}#product`);
  await desk.goto(`${base}#C-1`);
  await desk.waitForSelector("[data-figbox]");
  assert.equal(await desk.$eval("[data-figbox]", (x) => x.open), false, "folded at first");
  assert.match(await desk.textContent("[data-figbox] summary"), /2 differences from Figma: Agents list[\s\S]*1 major[\s\S]*1 minor/);
  await desk.click("[data-figbox] summary");
  await desk.click('[data-figbox] [data-fig-dismiss="Rows"]');
  await desk.waitForFunction(() => posts.some((p) => p.path.endsWith("/figma-dismiss")));
  assert.deepEqual(await desk.evaluate(() => posts.find((p) => p.path.endsWith("/figma-dismiss"))), { path: "/api/cards/C-1/figma-dismiss", body: { part: "Rows", on: true } });

  // On a request: tick the differences to work in; only the ticked ones go, on the option.
  await desk.goto(`${base}#C-2`);
  await desk.waitForSelector("[data-figbox]");
  await desk.click("[data-figbox] summary");
  await desk.click("[data-fig-pick]");
  await desk.waitForSelector("[data-fig-d]");
  await desk.uncheck('[data-fig-d="0"]');
  await desk.click("[data-fig-send]");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/cards/C-2/threads"));
  const note = await desk.evaluate(() => posts.find((p) => p.path === "/api/cards/C-2/threads").body);
  assert.deepEqual([note.kind, note.anchor.variant], ["change", "v1"]);
  assert.match(note.text, /Header: the title is smaller/);
  assert.doesNotMatch(note.text, /Rows/, "an unticked one stays out");

  // The Figma switch in the menu: off, no Differences page and no box, saved for this person.
  await desk.click("#me");
  assert.equal(await desk.getAttribute("#figma", "aria-pressed"), "true", "on: this person turned it on");
  await desk.click("#figma");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/prefs"));
  assert.deepEqual(await desk.evaluate(() => posts.find((p) => p.path === "/api/prefs").body), { figma: false });
  assert.equal(await desk.locator("[data-figbox]").count(), 0, "no box");
  // The new request form has no Figma link while Figma is off for this person.
  await desk.click("#new-request");
  assert.equal(await desk.locator("#rq-figma").isHidden(), true, "no Figma link with Figma off");
  await desk.keyboard.press("Escape");
  await desk.goto(`${base}#product`);
  await desk.waitForSelector('[data-filter="productFilter:screens"]');
  assert.equal(await desk.locator('[data-filter="productFilter:differences"]').count(), 0, "no Differences page");
}));

// Close is for whoever may mark items handled: without it, ⋯ holds no Close.
const FIGMA_NO_HANDLE = FIGMA.replace("can: { handle: true, ", "can: { ");
test("Differences from Figma: Close is only for whoever may mark items handled", (t) => open(t, FIGMA_NO_HANDLE, async (desk) => {
  const base = desk.url().replace(/#.*$/, "");
  await desk.goto(`${base}#product`);
  await desk.click('[data-filter="productFilter:differences"]');
  await desk.click('#list [data-card="C-1"]');
  await desk.waitForSelector("#detail .status");
  assert.equal(await desk.locator("#detail .status [data-fig-close]").count(), 0, "no Close without handle");
  assert.equal(await desk.locator('#detail .status [data-act="queue"]').count(), 1, "Add to presentation stays");
}));

// A person who never chose: /api/me answers no choice (null), and Figma is off for them.
const FIGMA_UNSET = FIGMA.replace("figma_pref: window.figmaPref ?? true", "figma_pref: window.figmaPref ?? null");
test("Figma with no choice saved: the switch is off, no Differences page, until the person turns it on", (t) => open(t, FIGMA_UNSET, async (desk) => {
  const base = desk.url().replace(/#.*$/, "");
  await desk.goto(`${base}#product`);
  await desk.waitForSelector('[data-filter="productFilter:screens"]');
  assert.equal(await desk.locator('[data-filter="productFilter:differences"]').count(), 0, "no Differences page");
  await desk.click("#me");
  assert.equal(await desk.getAttribute("#figma", "aria-pressed"), "false", "off: no choice saved");
  await desk.click("#figma");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/prefs"));
  assert.deepEqual(await desk.evaluate(() => posts.find((p) => p.path === "/api/prefs").body), { figma: true });
  await desk.waitForSelector('[data-filter="productFilter:differences"]');
}));

// The bell: a comment For you and a new request for everyone; a click on a row reads it.
const BELL = `<script>
window.posts = [];
const ago = (m) => new Date(Date.now() - m * 60e3).toISOString().replace(/\\.\\d{3}Z$/, "Z");
const thread = { id: "t1", card: "C-1", kind: "comment", state: "open", messages: [{ by: { email: "pat@example.com" }, at: ago(5), text: "Looks good" }] };
const cards = [{ id: "C-1", kind: "change", title: "A new header", status: "open", summary: "The header changed.", source: { repo: "acme/widgets", pr: 45 }, threads: [thread] },
  { id: "C-2", kind: "request", title: "Calmer list", status: "triage", request: { problem: "Too loud." } },
  { id: "C-3", kind: "request", title: "Quieter rows", status: "feedback", triage: { verdict: "design", reasons: [] }, prototype: { state: "none" }, request: { problem: "Rows shout." },
    variants: [{ id: "v1", name: "Calm", asset: "A-1", version: 1 }],
    threads: [{ id: "t2", card: "C-3", kind: "comment", state: "open", anchor: { variant: "v1", selector: "button", text: "Send", label: "The send button" },
      messages: [{ by: { email: "pat@example.com" }, at: ago(3), text: "Too big" }] }] }];
const items = [
  { id: "n3", at: ago(3), event: "comment", item: "C-3", kind: "request", title: "Quieter rows", by: { email: "pat@example.com" }, detail: "Too big", thread: "t2", msg: 0, for_you: false, count: 1, people: [{ email: "pat@example.com" }], marks: [["t2", 0]] },
  { id: "n1", at: ago(5), event: "comment", item: "C-1", kind: "change", title: "A new header", by: { email: "pat@example.com" }, detail: "Looks good", thread: "t1", msg: 0, for_you: true, count: 1, people: [{ email: "pat@example.com" }], marks: [["t1", 0]] },
  { id: "n2", at: ago(9), event: "new-request", item: "C-2", kind: "request", title: "Calmer list", by: { email: "pat@example.com" }, for_you: false, count: 1, people: [{ email: "pat@example.com" }] }];
window.platform = { async request({ method, path }) {
  if (method === "POST") { posts.push(path); return { status: 200, contentType: "application/json", body: JSON.stringify(path === "/api/notifications/seen" ? { seen: items[0].at } : {}) }; }
  const answer = path === "/api/me" ? { role: "designer", email: "a@example.com", key: "a@example.com", can: { comment: true } }
    : path === "/api/cards" ? { cards } : path === "/api/agenda" ? { agenda: [] } : path === "/api/people" ? ${PEOPLE}
    : path === "/api/notifications" ? { items, seen: null, unread: 1 }
    : path === "/api/cards/C-1" ? { card: cards[0] } : path === "/api/cards/C-2" ? { card: cards[1] } : path === "/api/cards/C-3" ? { card: cards[2] }
    : path === "/api/assets/A-1" ? { id: "A-1", contentType: "text/html", encoding: "utf8", data: "<body><button>Send</button></body>" } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;
// Simple mode and the bell: a row about a page simple mode hides (Issues) leaves the list and
// the count, one about Product's screens, elements and decisions stays; switching simple mode off brings them back.
const SIMPLE_BELL = `<script>
window.posts = [];
const ago = (m) => new Date(Date.now() - m * 60e3).toISOString().replace(/\\.\\d{3}Z$/, "Z");
const row = (m, event, item, kind, title) => ({ at: ago(m), event, item, kind, title, by: { email: "pat@example.com" }, for_you: true, count: 1, people: [{ email: "pat@example.com" }] });
const items = [row(1, "new-issue", "C-7", "issue", "An issue"), row(2, "comment", "C-8", "screen", "A screen"), row(3, "comment", "C-9", "element", "An element"),
  row(4, "new-decision", "D-1", "decision", "A decision"), row(5, "new-request", "C-2", "request", "A request")];
window.platform = { async request({ method, path, body }) {
  if (method === "POST") { posts.push(path); return { status: 200, contentType: "application/json", body: JSON.stringify(path === "/api/prefs" ? { theme: null, simple: JSON.parse(body).simple } : path === "/api/notifications/seen" ? { seen: items[0].at } : {}) }; }
  const answer = path === "/api/me" ? { role: "designer", email: "a@example.com", key: "a@example.com", simple: true, can: { comment: true } }
    : path === "/api/cards" ? { cards: [] } : path === "/api/agenda" ? { agenda: [] } : path === "/api/people" ? ${PEOPLE}
    : path === "/api/notifications" ? { items, seen: null, unread: items.length } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;
test("in simple mode the bell leaves out issues, in its rows and its count, and keeps Product's screens, elements and decisions; switching simple mode off brings them back", (t) => open(t, SIMPLE_BELL, async (desk) => {
  await desk.waitForFunction(() => document.querySelector("#bell-count")?.hidden === false);
  assert.equal(await desk.textContent("#bell-count"), "4", "simple mode counts all but the issue");
  await desk.click("#me");
  await desk.click("#simple");
  await desk.waitForFunction(() => document.querySelector("#bell-count")?.textContent === "5");
  await desk.click("#me");
  await desk.click("#simple");
  await desk.waitForFunction(() => document.querySelector("#bell-count")?.textContent === "4");
  await desk.click("#bell-btn");
  for (const only of ["1", "0"]) {
    await desk.click(`#notes [data-only="${only}"]`);
    assert.deepEqual(await desk.$$eval("#notes [data-note] .ti .num", (els) => els.map((e) => e.textContent)), ["C-8", "C-9", "D-1", "C-2"], `all but the issue, ${only === "1" ? "For you" : "All"}`);
  }
  // The switch sits in another menu, so the bell closes on its click; open again, every row is back.
  await desk.click("#me");
  await desk.click("#simple");
  await desk.waitForFunction(() => !document.querySelector("#bell").open);
  await desk.click("#bell-btn");
  await desk.click('#notes [data-only="0"]');
  assert.deepEqual(await desk.$$eval("#notes [data-note] .ti .num", (els) => els.map((e) => e.textContent)), ["C-7", "C-8", "C-9", "D-1", "C-2"], "full mode shows every row again");
}));

// A decision someone not on the design side approved: the bell's row says so (docs/desk-page.md → Notifications).
test("the bell names a decision a UI dev owner approved: Decision approved", (t) => open(t, SIMPLE_BELL.replace('row(4, "new-decision", "D-1", "decision", "A decision")', 'row(4, "decision-approved", "D-1", "decision", "Limits reset weekly")').replace("simple: true,", "simple: false,"), async (desk) => {
  await desk.waitForFunction(() => document.querySelector("#bell-count")?.hidden === false);
  await desk.click("#bell-btn");
  // The rows are drawn after the click: wait for its row, never read the list before it is there.
  await desk.waitForFunction(() => [...document.querySelectorAll("#notes [data-note]")].some((e) => /D-1/.test(e.textContent)));
  const text = await desk.$$eval("#notes [data-note]", (els) => els.map((e) => e.textContent).find((x) => /D-1/.test(x)) || "");
  assert.match(text, /Decision approved/);
  assert.doesNotMatch(text, /decision-approved/, "its words, not its event");
}));

test("the bell counts what is For you, opens on it, reads a row only on its click, shows All on a click, and a row lands on its message; a menu button without data-keep still closes its menu", (t) => open(t, BELL, async (desk) => {
  await desk.waitForFunction(() => document.querySelector("#bell-count")?.hidden === false);
  assert.equal(await desk.textContent("#bell-count"), "1", "the count is what is For you");
  await desk.click("#bell-btn");
  assert.equal(await desk.textContent("#bell-count"), "1", "opening it reads nothing");
  assert.equal(await desk.evaluate(() => posts.length), 0, "and writes nothing");
  await desk.waitForSelector("#notes [data-note]");
  assert.equal(await desk.locator("#notes [data-mark-read]").count(), 1, "Mark as read in the header while a row is unread");
  await desk.click("#notes [data-mark-read]");
  await desk.waitForFunction(() => posts.includes("/api/notifications/seen"));
  assert.equal(await desk.evaluate(() => document.querySelector("#bell").open), true, "Mark as read keeps the panel open");
  assert.equal(await desk.getAttribute('#notes [data-only="1"]', "aria-pressed"), "true", "it opens on For you");
  assert.equal(await desk.locator("#notes [data-note]").count(), 1);
  assert.match(await desk.textContent("#notes [data-note]"), /New comment[\s\S]*PR change:[\s\S]*A new header/, "what happened, the kind in grey, the title");
  await desk.click('#notes [data-only="0"]');
  assert.equal(await desk.locator("#notes [data-note]").count(), 3, "All shows the rest too");
  assert.equal(await desk.evaluate(() => document.querySelector("#bell").open), true, "a tab keeps the panel open");
  await desk.click('#notes [data-only="1"]');
  await desk.click("#notes [data-note]");
  await desk.waitForSelector('#th-t1 [data-m="0"].spot');
  assert.ok(await desk.evaluate(() => posts.includes("/api/notifications/read?id=n1")), "the click reads that row");
  assert.equal(await desk.locator("#bell-count").isHidden(), true, "and the count drops");
  assert.equal(await desk.evaluate(() => document.querySelector("#bell").open), false, "the panel closes");
  assert.equal(await desk.evaluate(() => document.querySelector("[data-convo]").open), true, "the conversation is unfolded");
  // A note from the design workspace opens the workspace on its option, its note picked and lit;
  // the bell's row styles stay in the bell.
  await desk.click("#bell-btn");
  await desk.click('#notes [data-only="0"]');
  await desk.click('#notes [data-note="0"]');
  await desk.waitForSelector('[data-ws-note="t2"][aria-current="true"]');
  await desk.waitForSelector("#ws-pop .m.spot");
  assert.notEqual(await desk.$eval('[data-ws-note="t2"]', (li) => getComputedStyle(li).display), "grid", "a workspace note is not drawn as a bell row");
  await desk.click("[data-ws-close]");
  // The shared click-away rule: a menu button without data-keep closes its menu.
  await desk.click("#me");
  assert.equal(await desk.evaluate(() => document.querySelector(".me-menu").open), true);
  await desk.click("#theme");
  await desk.waitForFunction(() => !document.querySelector(".me-menu").open);
}));

// Every landing of a notification (docs/desk-page.md → Notifications): its option's tab, its votes,
// the spec, a revoked decision's why, a private answer in the chat, every message a row folds.
const LANDINGS = `<script>
window.posts = [];
const ago = (m) => new Date(Date.now() - m * 60e3).toISOString().replace(/\\.\\d{3}Z$/, "Z");
const card = { id: "C-3", kind: "request", title: "Quieter rows", status: "feedback", triage: { verdict: "design", reasons: [] }, prototype: { state: "none" }, request: { problem: "Rows shout." },
  variants: [{ id: "v1", name: "Calm", asset: "A-1", version: 1 }, { id: "v2", name: "Bold", asset: "A-1", version: 1 }],
  votes: { v2: { "pat@example.com": { vote: "prefer", role: "designer", at: ago(8) } } },
  spec: { asset: "A-2", at: ago(7), by: { agent: true } },
  threads: [{ id: "t3", card: "C-3", kind: "comment", state: "open", messages: [{ by: { email: "pat@example.com" }, at: ago(4), text: "First" }, { by: { email: "kim@example.com" }, at: ago(3), text: "Second" }] }] };
const ask = { id: "p1", kind: "private", state: "answered", created: ago(6), context: { card: "C-3", variant: "v2", label: "C-3 Quieter rows · Bold" },
  messages: [{ by: { email: "a@example.com" }, at: ago(6), text: "Why bold?" }, { by: { agent: true }, at: ago(5), text: "It reads at a glance." }] };
const decision = { id: "D-1", text: "Soft badges", status: "revoked", at: ago(60), concepts: [], revoked: { by: { email: "pat@example.com" }, at: ago(2), reason: "Changed our mind" } };
const row = (x) => ({ kind: "request", item: "C-3", title: "Quieter rows", by: { email: "pat@example.com" }, for_you: false, count: 1, people: [{ email: "pat@example.com" }], ...x });
const items = [row({ at: ago(9), event: "options-drawn", variant: "v2", by: { agent: true } }), row({ at: ago(8), event: "vote", variant: "v2" }), row({ at: ago(7), event: "spec", by: { agent: true } }),
  { at: ago(2), event: "revoked", item: "D-1", kind: "decision", title: "Soft badges", by: { email: "pat@example.com" }, detail: "Changed our mind", for_you: false, count: 1, people: [] },
  row({ at: ago(5), event: "answer", by: { agent: true }, thread: "p1", msg: 1, private: true, for_you: true }),
  row({ at: ago(3), event: "reply", thread: "t3", msg: 1, count: 2, marks: [["t3", 1], ["t3", 0]] })];
window.platform = { async request({ method, path }) {
  if (method === "POST") { posts.push(path); return { status: 200, contentType: "application/json", body: JSON.stringify(path === "/api/notifications/seen" ? { seen: ago(0) } : {}) }; }
  const answer = path === "/api/me" ? { role: "designer", email: "a@example.com", key: "a@example.com", can: { comment: true, ask: true, vote: true } }
    : path === "/api/cards" ? { cards: [card] } : path === "/api/agenda" ? { agenda: [] } : path === "/api/people" ? ${PEOPLE}
    : path === "/api/notifications" ? { items, seen: null, unread: 1 } : path === "/api/private" ? { asks: [ask] }
    : path === "/api/cards/C-3" ? { card } : path === "/api/decisions/D-1" ? { decision, refs: [] } : path.startsWith("/api/decisions") ? { decisions: [decision] }
    : path === "/api/assets/A-1" ? { id: "A-1", contentType: "text/html", encoding: "utf8", data: "<body><button>Send</button></body>" }
    : path === "/api/assets/A-2" ? { id: "A-2", contentType: "text/markdown", encoding: "utf8", data: "# The spec" } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;
test("a notification lands on its source: the option's tab, the votes, the spec (lit again after a redraw, dark after 3 s), a revoked decision's why, a private answer, every message of a folded row", (t) => open(t, LANDINGS, async (desk) => {
  await desk.waitForFunction(() => document.querySelector("#bell-count")?.hidden === false);
  const land = async (i) => {
    if (!(await desk.evaluate(() => document.querySelector("#bell").open))) await desk.click("#bell-btn");
    await desk.click('#notes [data-only="0"]');
    await desk.click(`#notes [data-note="${i}"]`);
  };
  await land(0);
  await desk.waitForSelector('.vtabs [data-variant="v2"].spot');
  assert.equal(await desk.getAttribute('.vtabs [data-variant="v2"]', "aria-pressed"), "true", "options drawn: their tab is picked");
  await land(1);
  await desk.waitForSelector(".vbar .votes.spot");
  await land(2);
  await desk.waitForSelector("#spec.spot");
  assert.equal(await desk.$eval("#spec", (d) => d.open), true, "the spec unfolds");
  // The page draws again: the glow finds the spec anew; then it ends.
  await desk.evaluate(() => { document.querySelector("#spec").dataset.old = "1"; });
  await desk.click('[data-variant="v1"]');
  await desk.waitForSelector("#spec.spot:not([data-old])");
  await desk.waitForFunction(() => !document.querySelector(".spot"), null, { timeout: 6000 });
  await land(3);
  await desk.waitForSelector(".against.spot");
  assert.match(await desk.textContent(".against.spot"), /Changed our mind/, "a revoked decision: why it was revoked");
  await land(4);
  await desk.waitForSelector('#ask [data-m="p1:1"].spot');
  await land(5);
  await desk.waitForSelector('#th-t3 [data-m="1"].spot');
  assert.equal(await desk.locator('#th-t3 [data-m="0"].spot').count(), 1, "a folded row lights every message it holds");
  assert.equal(await desk.locator("#ask .ask-panel").count(), 0, "a public notification closes the private chat");
}));

// Designs (docs/desk-page.md → Designs): a developer's tab of approved designs; a designer reaches one only from a notification.
const designsBridge = (role) => `<script>
window.posts = [];
const ask = { id: "T-1", card: "C-1", kind: "comment", dev: true, state: "open", messages: [{ by: { email: "bob@example.com", role: "developer" }, at: "2026-11-07T10:00:00Z", text: "Is the banner sticky?" }] };
const done = { id: "T-2", card: "C-1", kind: "comment", dev: true, state: "resolved", messages: [{ by: { email: "dana@example.com", role: "developer" }, at: "2026-11-06T10:00:00Z", text: "Which grey is the border? ${"It reads lighter than the rest of the page. ".repeat(4)}" }] };
const sent = { id: "C-1", kind: "request", title: "Daily limit banner", status: "handed-off", built: null, from: "C-4", by: { email: "alice@example.com" } };
const change = { id: "C-4", kind: "change", title: "Widgets reorder", status: "new", source: { repo: "acme/widgets", pr: 318, url: "https://github.com/acme/widgets/pull/318" } };
const open = { id: "C-3", kind: "request", title: "Still open", status: "triage" };
const card = { ...sent, request: { problem: "Limits are missed.", from: "C-4", figma: "https://www.figma.com/design/abc/Limits" }, variants: [{ id: "v1", name: "Banner", asset: "A-1" }, { id: "v2", name: "Inline", asset: "A-2" }],
  approved: { by: { email: "alice@example.com", role: "designer" }, at: "2026-11-05T09:00:00Z", variant: "v1" }, spec: { asset: "A-3", review: "sent", issue_url: "https://github.com/acme/widgets/issues/142" },
  dev_summary: { text: "- Above the widgets, not a toast (Alice).", at: "2026-11-05T09:00:00Z" }, threads: [done, ask] };
window.platform = { async request({ method, path, body }) {
  if (method === "POST") { posts.push({ path, body: JSON.parse(body || "{}") }); return { status: 200, contentType: "application/json", body: JSON.stringify(path.endsWith("/built") ? { card: { ...card, built: { by: { email: "bob@example.com" }, at: "2026-11-07T11:00:00Z" } } } : {}) }; }
  const answer = path === "/api/me" ? { role: "${role}", email: "${role}@example.com", key: "${role}@example.com", simple: false, names: { "alice@example.com": "Alice", "dana@example.com": "Dana" },
      can: ${role === "developer" ? `{ comment: true, ask: true, designs: true, built: true }` : `{ comment: true, ask: true, approve: true }`} }
    : path === "/api/cards" ? { cards: [sent, change, open] } : path === "/api/agenda" ? { agenda: [] } : path === "/api/private" ? { asks: [] }
    : path === "/api/cards/C-1" ? { card } : path === "/api/cards/C-4" ? { card: change } : path === "/api/cards/C-3" ? { card: { ...open, threads: [] } }
    : path === "/api/notifications" ? { seen: null, unread: 1, items: [{ at: "2026-11-07T10:00:00Z", event: "dev-question", item: "C-1", kind: "request", title: "Daily limit banner", status: "handed-off",
        by: { email: "bob@example.com", role: "developer" }, people: [{ email: "bob@example.com" }], count: 1, for_you: true, designs: true, thread: "T-1", msg: 0, marks: [["T-1", 0]], detail: "Is the banner sticky?" }] } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
</script>`;

test("Designs: a developer opens an approved design from its own tab, read-only, marks it done and asks its designer", (t) => open(t, designsBridge("developer"), async (desk) => {
  await desk.waitForSelector('[data-tab="designs"]');
  assert.equal(await desk.textContent('[data-tab="designs"] .count'), "1", "the tab counts what is still to build");
  await desk.click('[data-tab="designs"]');
  assert.deepEqual(await desk.locator("#list .row.item .t > span:first-child").allInnerTexts(), ["Daily limit banner"], "only a request sent to developers");
  // A private ask from the Designs list names the Designs page and its filter.
  await desk.click('[data-filter="designFilter:done"]');
  await desk.click("[data-ask-open]");
  await desk.fill("#ask-text", "What goes here?");
  await desk.click("[data-ask-send]");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/private"));
  assert.deepEqual(await desk.evaluate(() => posts.find((p) => p.path === "/api/private").body.context), { page: "designs", filter: "done", label: "Designs page · done" });
  await desk.click("[data-ask-close]");
  await desk.waitForSelector("#ask .ask-panel", { state: "detached" });
  await desk.click('[data-filter="designFilter:todo"]');
  await desk.click("#list .row.item .open");
  await desk.waitForSelector("#detail .status");
  assert.equal(await desk.getAttribute('[data-tab="designs"]', "aria-current"), "true", "a row opens on Designs, not on Requests");
  assert.match(await desk.textContent("#detail .status"), /Approved\s*approved by Alice/);
  assert.deepEqual(await desk.locator("#detail .status a.btn").allInnerTexts(), ["Issue ↗", "PR ↗", "Figma ↗"], "the issue, the PR it comes from, Figma; no numbers");
  assert.equal(await desk.getAttribute('#detail .status a.btn:has-text("PR")', "href"), "https://github.com/acme/widgets/pull/318");
  assert.equal(await desk.locator("#detail .vtabs, #detail [data-act], #detail .votes").count(), 0, "read-only: no options to pick, no actions, no votes");
  assert.match(await desk.textContent("#detail"), /UX decisions\s*AI\s*Above the widgets, not a toast/);
  // The open question leads; the done one folds to one line: its asker — its first words.
  assert.deepEqual(await desk.locator("#detail .design-asks > *").evaluateAll((els) => els.map((e) => e.tagName)), ["ARTICLE", "DETAILS"]);
  assert.match(await desk.textContent("#detail .thread.mini > summary"), /Developer asks\s*Dana — Which grey/);
  // Document order: the list, then the folded question inside it.
  const [list, box] = await desk.$$eval("#detail .thread.mini, #detail .design-asks", (els) => els.map((e) => e.getBoundingClientRect().width));
  assert.ok(box <= list + 1, "a long folded question keeps to the column");
  const bare = await desk.$$eval("#detail button, #detail a.btn, #detail .chip", (els) => els.filter((e) => e.getClientRects().length && !e.title && !e.dataset.tip && !e.getAttribute("aria-label")).map((e) => e.outerHTML.slice(0, 120)));
  assert.deepEqual(bare, [], "everything says on hover what it does");
  await desk.click("[data-built]");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/cards/C-1/built"));
  assert.deepEqual(await desk.evaluate(() => posts.find((p) => p.path === "/api/cards/C-1/built").body), { built: true });
  await desk.fill("#composer-text", "Does it show on mobile?");
  await desk.click('[data-post="designer"]');
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/cards/C-1/threads"));
  assert.deepEqual(await desk.evaluate(() => posts.find((p) => p.path === "/api/cards/C-1/threads").body), { kind: "comment", text: "Does it show on mobile?", dev: true });
  // The design and its request open each other: Open the request, then the state row's Show the design.
  await desk.click("[data-show-request]");
  await desk.waitForSelector("#detail .moves [data-show-design]");
  assert.equal(await desk.getAttribute('[data-tab="requests"]', "aria-current"), "true", "the request opens on Requests");
  assert.equal(await desk.textContent("#detail .moves .way.btn.primary"), "Show the design");
  await desk.click("[data-show-design]");
  await desk.waitForSelector("#detail [data-show-request]");
  assert.equal(await desk.getAttribute('[data-tab="designs"]', "aria-current"), "true", "back on Designs");
}));

test("Designs: a designer has no tab, opens a design from its notification or its link, without the box to ask or Mark as done", (t) => open(t, designsBridge("designer"), async (desk) => {
  await desk.waitForSelector('[data-tab="requests"]');
  assert.equal(await desk.locator('[data-tab="designs"]').count(), 0);
  // A request's comment box: Comment leads, Ask Design Desk is the second button.
  await desk.evaluate(() => { location.hash = "#C-3"; });
  await desk.waitForSelector("#composer .bar");
  assert.deepEqual(await desk.locator("#composer .bar button").allInnerTexts(), ["Comment", "Ask Design Desk"]);
  assert.deepEqual(await desk.locator("#composer .bar button.primary").evaluateAll((els) => els.map((e) => e.dataset.post)), ["comment"]);
  // A developer's question lands on Designs, its message lit.
  await desk.click("#bell-btn");
  await desk.click('#notes [data-note="0"]');
  await desk.waitForSelector('#th-T-1 [data-m="0"].spot');
  assert.ok(await desk.locator("#detail .status").count(), "the design's page, not the request's");
  assert.equal(await desk.locator("#detail .vtabs").count(), 0);
  // Its link opens it too: the hash is still the request's from above.
  await desk.click('[data-tab="requests"]');
  await desk.evaluate(() => { location.hash = "#designs/C-1"; });
  await desk.waitForSelector("#detail .design-asks");
  assert.equal(await desk.locator("#detail [data-built], #detail [data-post]").count(), 0, "the designer answers in the thread");
  assert.equal(await desk.locator("#detail .design-asks article [data-send-reply]").count(), 1);
  // Its request is a click away; the request's state row has no Show the design without Designs.
  await desk.click("[data-show-request]");
  await desk.waitForSelector("#detail .status .line5");
  assert.equal(await desk.locator("#detail [data-show-design]").count(), 0);
}));

// A request sent, reopened and sent again (docs/desk-page.md → Designs, docs/handoff.md step 6); a live prototype switched off (docs/prototype.md → Teardown).
const sendsBridge = (role, over) => `<script>
window.posts = [];
const closed = { by: { email: "lee@example.com", role: "admin" }, at: "2026-11-07T12:00:00Z" };
const card = { id: "C-1", kind: "request", title: "Daily limit banner", by: { email: "alice@example.com" }, triage: { verdict: "design", reasons: ["Look only."] }, request: { problem: "Limits are missed." },
  variants: [{ id: "v1", name: "Banner", asset: "A-1" }], threads: [],
  sends: [{ approved: { by: { email: "alice@example.com", role: "designer" }, at: "2026-11-01T09:00:00Z", variant: "v1" }, spec: { issue_url: "https://github.com/acme/widgets/issues/99" }, dev_summary: { text: "- The first try." }, built: null, threads: [], closed }],
  ...${JSON.stringify(over)} };
window.platform = { async request({ method, path, body }) {
  if (method === "POST") { posts.push({ path, body: JSON.parse(body || "{}") }); return { status: 200, contentType: "application/json", body: JSON.stringify({ card }) }; }
  const answer = path === "/api/me" ? { role: "${role}", email: "${role}@example.com", key: "${role}@example.com", simple: false, spec_review: true, handoff: { idea: "issue" }, names: {},
      can: { comment: true, ask: true, designs: true, built: true, build: true, approve: true, skip: true, reopen: true, close: true } }
    : path === "/api/cards" ? { cards: [{ id: "C-1", kind: "request", title: card.title, status: card.status, built: null, sends: card.sends.map((s) => ({ closed: s.closed, built: null })), by: card.by }] }
    : path === "/api/agenda" ? { agenda: [] } : path === "/api/private" ? { asks: [] } : path === "/api/notifications" ? { seen: null, unread: 0, items: [] }
    : path === "/api/cards/C-1" ? { card }
    : path.startsWith("/api/github") ? { records: [{ key: "acme/widgets#99", kind: "issue", state: "open", assignees: ["dana-dev"], labels: [] }] } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
</script>`;

test("Designs: an earlier send of a reopened request is its own closed row under Done, read-only", (t) => open(t, sendsBridge("developer", { status: "variants", team_feedback: { state: "waiting" } }), async (desk) => {
  await desk.waitForSelector('[data-tab="designs"]');
  await desk.click('[data-tab="designs"]');
  await desk.click('[data-filter="designFilter:done"]');
  assert.match(await desk.textContent("#list .row.item"), /Daily limit banner\s*C-1 · earlier send/);
  await desk.click("#list .row.item .open");
  await desk.waitForSelector("#detail .status");
  assert.match(await desk.textContent("#detail .status"), /Closed[\s\S]*reopened by/);
  assert.equal(await desk.getAttribute('#detail .status a.btn:has-text("Issue")', "href"), "https://github.com/acme/widgets/issues/99", "the earlier send's issue");
  assert.equal(await desk.locator("#detail [data-built], #detail #composer").count(), 0, "no Mark as done, no box to ask");
  // The page writes the record into its address, and a reload reads it back.
  await desk.waitForFunction(() => location.hash === "#designs/C-1~1");
  await desk.reload();
  await desk.waitForFunction(() => /Closed[\s\S]*reopened by/.test(document.querySelector("#detail .status")?.textContent || ""));
  assert.match(await desk.textContent("#list .row.item[aria-current], #list .row.item"), /C-1 · earlier send/, "a reload opens the same earlier send");
}));

test("a send after a reopen shows the earlier issue's state and assignee, and closes it only when ticked", (t) => open(t, sendsBridge("designer", { status: "spec", approved: { by: { email: "designer@example.com", role: "designer" }, at: "2026-11-07T13:00:00Z", variant: "v1" }, spec: { asset: "A-3", review: "draft" } }), async (desk) => {
  await desk.evaluate(() => { location.hash = "#C-1"; });
  await desk.click("[data-spec-send]");
  await desk.waitForSelector("#cf-check3-wrap:not([hidden])");
  assert.match(await desk.textContent("#confirm-dialog"), /The earlier send:\s*Issue #99 · Open · assignee: dana-dev/);
  assert.match(await desk.textContent("#cf-check3-label"), /Close Issue #99 on GitHub/);
  assert.equal(await desk.isChecked('[name="check3"]'), false, "off until ticked");
  await desk.check('[name="check3"]');
  await desk.click("#cf-ok");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/cards/C-1/spec"));
  assert.equal(await desk.evaluate(() => posts.find((p) => p.path === "/api/cards/C-1/spec").body.close_earlier), true);
}));

test("only an admin reopens a sent request, from ⋯, behind a confirmation", (t) => open(t, sendsBridge("admin", { status: "handed-off", sends: [], approved: { by: { email: "alice@example.com", role: "designer" }, at: "2026-11-05T09:00:00Z", variant: "v1" }, spec: { issue_url: "https://github.com/acme/widgets/issues/142", review: "sent" } }), async (desk) => {
  await desk.evaluate(() => { location.hash = "#C-1"; });
  await desk.click("#detail .status details.more > summary");
  await desk.click('#detail .status [data-act="reopen"]');
  assert.match(await desk.textContent("#confirm-dialog"), /Reopen a request sent to developers\?[\s\S]*before the team's vote[\s\S]*stays as it is/);
  await desk.click("#cf-ok");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/cards/C-1/actions"));
  assert.equal(await desk.evaluate(() => posts.find((p) => p.path === "/api/cards/C-1/actions").body.action), "reopen");
}));

test("a live prototype is switched off behind a confirmation; the demo hint and a passed check do not show", (t) => open(t, sendsBridge("designer", { status: "testing", sends: [], live_pick: { variant: "v1", name: "Banner", version: 1 }, prototype: { state: "live", url: "https://example.com/p", expires: "2030-12-01T10:00:00Z", login: { user: "designer", password: "x", hint: "A demo account of this prototype only." }, guard: { ok: true } } }), async (desk) => {
  await desk.evaluate(() => { location.hash = "#C-1"; });
  await desk.waitForSelector("[data-switch-off]");
  assert.doesNotMatch(await desk.textContent("#detail"), /A demo account of this prototype only|Look-only check/, "no hint, no passed check");
  await desk.click("[data-switch-off]");
  await desk.click("#cf-ok");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/cards/C-1/actions"));
  assert.equal(await desk.evaluate(() => posts.find((p) => p.path === "/api/cards/C-1/actions").body.action), "switch-off");
}));

test("a prototype switched off before its expiry names no date and no cause", (t) => open(t, sendsBridge("designer", { status: "testing", sends: [], prototype: { state: "torn-down", expires: "2030-12-01T10:00:00Z" } }), async (desk) => {
  await desk.evaluate(() => { location.hash = "#C-1"; });
  await desk.waitForSelector("#detail .status");
  const text = await desk.textContent("#detail .status");
  assert.match(text, /This prototype was switched off\./);
  assert.doesNotMatch(text, /2030|free its place/);
}));

// What's already known: every source starts with what it is; a page previews its section and
// words as text; a link to code is left out, any other saved earlier shows as a plain Link
// (docs/requests.md → Research, step 6).
const SOURCES = `<script>
const req = { id: "C-2", kind: "request", title: "Pick a harness", status: "triage", request: { problem: "The harness menu is hard to find." },
  research: { verdict: "clear", summary: "Asked before.", links: [
    { label: "Issue #5", url: "https://github.com/acme/widgets/issues/5" },
    { label: "Menu #6", url: "https://github.com/acme/widgets/pull/6" },
    { ref: "C-1", label: "A new header" },
    { ref: "D-1", label: "Search sits in the header" },
    { label: "Terminals guide", url: "https://github.com/acme/widgets/blob/main/docs/terminals.md#start", section: "Start", excerpt: "Press <b>New</b> & pick one." },
    { label: "0012 Harness", url: "https://github.com/acme/widgets/blob/main/docs/adr/0012-harness.md#decision", section: "Decision", excerpt: "The default starts first." },
    { label: "menu.tsx", url: "https://github.com/acme/widgets/blob/main/src/menu.tsx" },
    { label: "Design note", url: "https://www.figma.com/design/abc/Notes" },
    { label: "Old guide", url: "https://github.com/acme/widgets/blob/main/docs/old.md" },
    { ref: "C-99" },
    { label: "a1b2c3", url: "https://github.com/acme/widgets/commit/a1b2c3" },
    { label: "raw.ts", url: "https://raw.githubusercontent.com/acme/widgets/main/src/a.ts" },
    { label: "Menu.TSX", url: "https://github.com/acme/widgets/tree/main/src/Menu.TSX" },
    { label: "build.kts", url: "https://github.com/acme/widgets/raw/main/build.kts" },
  ] } };
const cards = [{ id: "C-1", kind: "change", title: "A new header", source: { repo: "acme/widgets", pr: 45 } }, req];
window.platform = { async request({ path }) {
  const one = path.startsWith("/api/cards/") && cards.find((c) => c.id === decodeURIComponent(path.slice(11)));
  const answer = path === "/api/me" ? { role: "designer", email: "d@example.com", can: {} }
    : path === "/api/cards" ? { cards } : path === "/api/agenda" ? { agenda: [] }
    : path.startsWith("/api/decisions/") ? { decision: { id: "D-1", text: "Search sits in the header", status: "active", concepts: [] } }
    : path.startsWith("/api/github") ? { records: [] } : one ? { card: one } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("research sources say what they are; a page previews its section; code links are left out, older links show plainly", (t) => open(t, SOURCES, async (desk) => {
  const base = desk.url().replace(/#.*$/, "");
  await desk.goto(`${base}#C-2`);
  await desk.waitForSelector(".made-sec details.srcs:not([open])");
  assert.equal((await desk.textContent(".made-sec .srcs > summary")).trim(), "9 sources · Issue, PR, PR Change, Decision, 2× Doc, ADR, Link, Item", "the sources start folded, counted by kind");
  await desk.click(".made-sec .srcs > summary");
  await desk.waitForSelector(".made-sec ul li");
  const rows = await desk.$$eval(".made-sec ul li", (els) => els.map((e) => e.textContent.replace(/\s+/g, " ").trim()));
  assert.deepEqual(rows, ["Issue · #5", "PR · Menu #6", "PR Change · C-1 A new header", "Decision · D-1 Search sits in the header",
    "Doc · Terminals guide", "ADR · 0012 Harness", "Link · Design note", "Doc · Old guide", "Item · C-99"],
    "each starts with its kind; a commit and every code file (blob, tree, raw, any case) are left out; the older link and a number no longer on the Desk stay");
  assert.equal(await desk.$$eval(".made-sec a[data-doc]", (els) => els.map((e) => e.textContent).join("|")), "Terminals guide|0012 Harness", "a page saved with no excerpt previews nothing");
  await desk.hover(".made-sec a[data-doc-kind='Doc']");
  await desk.waitForSelector("#peek");
  assert.match(await desk.textContent("#peek"), /Terminals guide[\s\S]*Doc[\s\S]*§ Start[\s\S]*“Press <b>New<\/b> & pick one\.”/, "a page previews its section and its words");
  assert.equal(await desk.$("#peek b b"), null, "the words are text, never markup");
}));

// Questions and comments folds under its heading: open for everyone at first, as the person
// left it while the page is open, and open again wherever the page writes into it or points at
// a thread in it (a post, a concern vote, a brief from a private ask, a thread's notification).
test("Questions and comments starts open, keeps how it was left, and reopens where the page needs it", async (t) => {
  const fold = /<details class="talk" data-sect="talk"\$\{S\.sect\.talk === false \? "" : " open"\}><summary><h3>Questions and comments<\/h3><\/summary>/;
  assert.match(page, fold, "the part is a fold, open unless the person shut it");
  assert.match(page, /if \(ds\.post\) \{ S\.convoOpen = true; S\.sect\.talk = true;/, "a post opens it");
  assert.match(page, /const talk = t\.closest\("details\.talk"\); S\.sect\.talk = true; if \(talk\) talk\.open = true;\s*S\.concern = /, "a concern opens it before the box is filled");
  assert.match(page, /const talk = pub\.closest\("details\.talk"\); S\.sect\.talk = true; if \(talk\) talk\.open = true;\s*pub\.value = briefFrom\(th\)/, "a brief opens it before the box is filled");
  assert.match(page, /if \(\(x\.thread \|\| x\.review\) && !x\.private\) \{ S\.convoOpen = true; S\.sect\.talk = true; \}/, "a thread's or a review's notification opens it");
  const run = await launch(t, BRIDGE);
  if (!run) return;
  const { desk, close } = run;
  try {
    await desk.waitForSelector('[data-tab="new"]');
    await desk.click('[data-tab="new"]');
    await desk.click('[data-card="ch1"]');
    await desk.waitForSelector("details.talk");
    assert.equal(await desk.evaluate(() => document.querySelector("details.talk").open), true, "open at first");
    await desk.click("details.talk > summary");
    await desk.waitForFunction(() => !document.querySelector("details.talk").open);
    await desk.click('[data-tab="requests"]');
    await desk.click('[data-tab="new"]');
    await desk.click('[data-card="ch1"]');
    await desk.waitForSelector("details.talk");
    assert.equal(await desk.evaluate(() => document.querySelector("details.talk").open), false, "shut, it stays shut on the item's next open");
  } finally { await close(); }
});

// A Desk for the help, the poll and the request work line: one bridge, the person and the cards
// as each test needs them. `window.more` adds a request, `window.rename` renames one, so a poll
// redraws the menu or the list.
const DESK = (me, cards) => `<script>
const cards = ${JSON.stringify(cards)};
window.platform = { async request({ path }) {
  const all = () => [...cards.map((c) => window.rename && c.id === "r2" ? { ...c, title: "Renamed" } : c), ...(window.more ? [{ id: "r9", kind: "request", title: "One more", status: "triage" }] : [])];
  const answer = path === "/api/me" ? ${JSON.stringify(me)}
    : path === "/api/cards" ? { cards: all() } : path.startsWith("/api/cards/") ? { card: all().find((c) => c.id === path.split("/")[3]) }
    : path === "/api/agenda" ? { agenda: [] } : path === "/api/people" ? ${PEOPLE}
    : path.startsWith("/api/assets/") ? { contentType: "image/svg+xml", encoding: "utf8", data: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"/>' } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;
const DESIGNER = { role: "designer", email: "d@example.com", simple: false, can: { request: true } };
// A request Design Desk is drawing for: the page polls every 4 seconds while it is open.
const BUSY = { id: "r1", kind: "request", title: "Busy", status: "triage", waiting: [{ kind: "explore", state: "open", created: "2026-11-01T00:00:00Z" }] };

test("a poll redraw keeps keyboard focus, and an unchanged menu is left as it is", (t) => open(t, DESK(DESIGNER, [BUSY, { id: "r2", kind: "request", title: "Other", status: "triage" }]), async (desk) => {
  await desk.waitForSelector('#list [data-card="r1"]');
  await desk.click('#list [data-card="r1"]');
  await desk.waitForSelector("#detail .crumb", { state: "attached" });
  const focused = () => desk.evaluate(() => ({ tab: document.activeElement?.dataset.tab || null, card: document.activeElement?.dataset.card || null }));
  // Nothing changed: the menu stays the same element, focus with it.
  await desk.focus('#nav [data-tab="product"]');
  const before = await desk.$('#nav [data-tab="product"]');
  await desk.waitForTimeout(6000);
  assert.equal(await before.evaluate((e) => document.contains(e)), true, "an unchanged menu is not redrawn");
  assert.equal((await focused()).tab, "product");
  // A new request changes the count: the menu is drawn anew, and focus comes back to the same tab.
  await desk.evaluate(() => { window.navProbe = document.querySelector('#nav [data-tab="product"]'); window.more = true; });
  await desk.waitForFunction(() => !document.contains(window.navProbe), null, { timeout: 10000 });
  assert.equal((await focused()).tab, "product", "a redrawn menu focuses the same tab again");
  // A renamed request redraws the list: focus stays on its row.
  await desk.focus('#list [data-card="r2"]');
  const row = await desk.$('#list [data-card="r2"]');
  await desk.evaluate(() => { window.rename = true; });
  await desk.waitForFunction(() => document.querySelector('#list [data-card="r2"]')?.textContent.includes("Renamed"), null, { timeout: 10000 });
  assert.equal(await row.evaluate((e) => document.contains(e)), false, "the list was drawn anew");
  assert.equal((await focused()).card, "r2", "a redrawn list focuses the same row again");
}));

// A request whose options were drawn after its item was filed: that item's work is done for the
// person. One reopened and checked again, its item filed after its options: it still checks.
const OPTION = { id: "v1", name: "Calm", asset: "A-1", version: 1, drawn: "2026-11-02T00:00:00Z" };
const CHECKED = { kind: "request", status: "feedback", triage: { verdict: "design", reasons: ["Look only."] }, variants: [OPTION] };
test("a request's own work line leaves once its options are drawn, and shows again when it is reopened", (t) => open(t, DESK(DESIGNER, [
  { ...CHECKED, id: "r1", title: "Drawn", waiting: [{ kind: "request", state: "claimed", created: "2026-11-01T00:00:00Z" }] },
  { ...CHECKED, id: "r2", title: "Reopened", waiting: [{ kind: "request", state: "open", created: "2026-11-05T00:00:00Z" }] }]), async (desk) => {
  const lines = () => desk.$$eval("#detail .working, #detail .s-work", (els) => els.map((e) => e.textContent).join(" "));
  await desk.click('#list [data-card="r1"]');
  await desk.waitForSelector("#detail .crumb", { state: "attached" });
  assert.doesNotMatch(await lines(), /Reading the screen/, "options drawn after the item: no Checking line");
  await desk.click('#list [data-card="r2"]');
  await desk.waitForFunction(() => document.querySelector("#detail h2")?.textContent.includes("Reopened"));
  assert.match(await lines(), /Reading the screen/, "a reopened request, checked again, says so");
}));

test("a caption that only repeats its stage is not said twice", (t) => open(t, DESK(DESIGNER, [{ id: "ch1", kind: "change", title: "Pairs", source: { repo: "acme/widgets", pr: 3 },
  screens: [{ asset: "A-1", caption: "Before", stage: "before", pair: "home" }, { asset: "A-2", caption: "After the redesign", stage: "after", pair: "home" }] }]), async (desk) => {
  await desk.click('[data-tab="new"]');
  await desk.click('#list [data-card="ch1"]');
  await desk.click('#detail [data-chg-open="home"]');
  await desk.waitForSelector("#element-dialog figcaption");
  const caps = await desk.$$eval("#element-dialog .cv-col", (els) => els.map((e) => e.textContent.replace(/\s+/g, " ").trim()));
  assert.doesNotMatch(caps[0], /Before Before/, "Before under Before is said once");
  assert.match(caps[1], /^After ?After the redesign/, "a caption that says more stays");
}));

test("How it works and Designs show the developer's process; simple mode leaves out its steps", (t) => open(t, DESK({ role: "developer", email: "dev@example.com", simple: false, can: { request: true, designs: true, built: true } }, []), async (desk) => {
  await desk.waitForSelector('[data-tab="designs"]');
  await desk.click('[data-tab="designs"]');
  await desk.waitForSelector('#detail [data-intro="designs"] ol.steps');
  assert.match(await desk.textContent('#detail [data-intro="designs"] .acts'), /Ask the designer/, "Designs has its own steps, with the developer's buttons");
  await desk.click("#me");
  await desk.click("#help");
  await desk.waitForSelector("#detail > .guide");
  const heads = await desk.$$eval("#detail .guide h3", (els) => els.map((e) => e.textContent));
  assert.ok(heads.includes("Sent to developers"), "a role that sees Designs gets its process in How it works");
  assert.match(await desk.textContent("#detail .guide"), /Mark as done/);
}));

test("simple mode leaves the live prototype step out of the help", (t) => open(t, DESK({ ...DESIGNER, simple: true, can: { request: true, build: true } }, [BUSY]), async (desk) => {
  await desk.waitForSelector("#detail .sboxes");
  assert.equal(await desk.locator('#detail [data-intro="requests"]').count(), 0, "the list's overview stands where the intro was");
  await desk.click("#me");
  await desk.click("#help");
  await desk.waitForSelector("#detail > .guide");
  const steps = await desk.textContent("#detail > .guide");
  assert.match(steps, /New request/);
  assert.doesNotMatch(steps, /live prototype/i, "a step only about what simple mode hides leaves with it");
  assert.match(steps, /updates Product/, "Product stays in simple mode, and so does what the help says of it");
  assert.match(steps, /Product is updated/, "the shipped change's drawing keeps Product");
}));

// A dialog with something typed or picked asks before Escape or a click outside closes it;
// its own Cancel closes it at once. The For Designers / For Developers switch is a lead
// developer's and an admin's (docs/desk.md → Where it works, For Developers or For Designers).
test("a dialog with work in it asks before Escape or a click outside closes it; Cancel closes it at once", (t) => open(t, DESK(DESIGNER, [BUSY]), async (desk) => {
  const isOpen = (id) => desk.evaluate((i) => document.getElementById(i).open, id);
  await desk.waitForSelector("#new-request");
  await desk.click("#new-request");
  await desk.keyboard.press("Escape");
  assert.equal(await isOpen("request-dialog"), false, "an empty dialog closes on Escape");

  await desk.click("#new-request");
  await desk.fill("#request-dialog textarea[name=problem]", "Make the list calmer");
  await desk.keyboard.press("Escape");
  await desk.waitForSelector("#confirm-dialog[open]");
  assert.match(await desk.textContent("#cf-title"), /Close without sending/);
  assert.equal(await isOpen("request-dialog"), true, "Escape keeps what was typed until the person says so");
  await desk.click("#confirm-dialog .actions button:has-text('Cancel')");
  assert.deepEqual([await isOpen("confirm-dialog"), await isOpen("request-dialog")], [false, true], "Cancel in the question goes back to the dialog");
  await desk.mouse.click(4, 4);
  await desk.waitForSelector("#confirm-dialog[open]");
  assert.equal(await isOpen("request-dialog"), true, "a click outside asks too");
  await desk.click("#cf-ok");
  await desk.waitForFunction(() => !document.getElementById("confirm-dialog").open && !document.getElementById("request-dialog").open, null, { timeout: 5000 });

  await desk.click("#new-request");
  await desk.click("#request-dialog #type-choice button[data-type=bug]");
  await desk.keyboard.press("Escape");
  await desk.waitForSelector("#confirm-dialog[open]");
  assert.equal(await isOpen("request-dialog"), true, "a picked choice counts as work too");
  await desk.click("#cf-ok");
  await desk.waitForFunction(() => !document.getElementById("request-dialog").open, null, { timeout: 5000 });

  await desk.click("#new-request");
  await desk.fill("#request-dialog textarea[name=problem]", "Make the list calmer");
  await desk.click("#request-dialog .actions button:has-text('Cancel')");
  assert.deepEqual([await isOpen("confirm-dialog"), await isOpen("request-dialog")], [false, false], "the dialog's own Cancel closes it at once");
}));

// A UI dev owner's request starts as a draft, which takes its tab when it opens (docs/desk.md → Draft and Proposal).
test("a UI dev owner files a draft, with no For Designers or For Developers switch", (t) => open(t, DESK({ ...DESIGNER, role: "ui-dev-owner", can: { request: true, size: true } }, [BUSY]), async (desk) => {
  await desk.waitForSelector("#new-request");
  await desk.click("#new-request");
  assert.equal(await desk.locator("#rq-for, #for-choice").count(), 0, "no side to pick");
  assert.equal((await desk.textContent("#request-form [data-close=send]")).trim(), "Create draft");
}));

// A picture dropped anywhere on a dialog is added as if chosen with "choose a file".
test("a picture dropped on a dialog is added to it", (t) => open(t, DESK(DESIGNER, [BUSY]), async (desk) => {
  await desk.waitForSelector("#new-request");
  await desk.click("#new-request");
  await desk.evaluate(async () => {
    const c = Object.assign(document.createElement("canvas"), { width: 40, height: 30 });
    c.getContext("2d").fillRect(0, 0, 40, 30);
    const blob = await new Promise((r) => c.toBlob(r, "image/png"));
    const dt = new DataTransfer(); dt.items.add(new File([blob], "shot.png", { type: "image/png" }));
    const on = document.querySelector("#rq-problem-label");
    on.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
    on.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  await desk.waitForSelector("#rq-thumbs img");
  assert.equal(await desk.locator("#rq-thumbs img").count(), 1);
  assert.match(await desk.textContent("#rq-drop"), /drop it here/);
}));

// The step pill's next move: Wait while Design Desk works, with a few words on what it does;
// Answer while it waits on a person, when nothing pulses.
const ASKING = { id: "r3", kind: "request", title: "Asking", status: "triage", asks: true,
  threads: [{ id: "t9", kind: "asks", state: "open", step: "request", messages: [{ by: { agent: true }, at: "2026-11-01T00:00:00Z", text: "One question first." }],
    questions: [{ text: "Which one?", options: ["A", "B"], suggested: "A" }] }] };
test("the state row says there is nothing to do while Design Desk works, and to answer while it waits on a person", (t) => open(t, DESK(DESIGNER, [BUSY, ASKING]), async (desk) => {
  await desk.waitForSelector('#list [data-card="r1"]');
  await desk.click('#list [data-card="r1"]');
  await desk.waitForSelector("#detail .moves .way");
  assert.equal(await desk.textContent("#detail .moves .way"), "Nothing for you to do yet.");
  assert.match(await desk.textContent("#detail .status .turn"), /Turn:\s*Design Desk/, "the turn is Design Desk's");
  assert.equal(await desk.textContent("#detail .status .s-work"), "Drawing the options", "a few words on what it does");
  assert.equal(await desk.textContent("#detail .status .s-eta"), "· in the queue, starts within 10 minutes", "and how long: not picked up yet");
  assert.equal(await desk.locator("#detail .status > .working").count(), 0, "no second working line");
  await desk.click('#list [data-card="r3"]');
  await desk.waitForFunction(() => document.querySelector("#detail .moves .way")?.textContent === "Answer the question below");
  assert.equal(await desk.getAttribute("#detail .status", "data-o"), "turn", "a person's move, not checking");
  assert.match(await desk.textContent("#detail .status .turn"), /Turn:\s*you/, "the turn is the viewer's");
  assert.equal(await desk.$eval("#detail .status .s-mark", (m) => getComputedStyle(m).animationName), "none", "nothing pulses");
}));

// The state's mark pulses only while Design Desk works: a checked request that waits for a
// person to start the options reads Checking, done, in a person's ink, and its mark stays still.
const STILL = { id: "r5", kind: "request", title: "Checked", status: "triage", triage: { verdict: "design", reasons: ["Look only."] } };
test("the state's mark pulses while Design Desk works and stays still while it waits on a person", (t) => open(t, DESK({ ...DESIGNER, can: { request: true, explore: true } }, [BUSY, STILL]), async (desk) => {
  await desk.waitForSelector('#list [data-card="r1"]');
  await desk.click('#list [data-card="r1"]');
  await desk.waitForSelector("#detail .status[data-busy]");
  assert.equal(await desk.$eval("#detail .status .s-mark", (m) => getComputedStyle(m).animationName), "pulse", "it works: the mark pulses");
  await desk.click('#list [data-card="r5"]');
  await desk.waitForFunction(() => document.querySelector("#detail .status") && !document.querySelector("#detail .status[data-busy]"));
  assert.equal(await desk.getAttribute("#detail .status", "data-o"), "turn", "a person's move");
  assert.match(await desk.textContent("#detail .s-word .s-sub"), /^done, no options yet/, "checked: the stage says it is done");
  assert.equal(await desk.$eval("#detail .status .s-mark", (m) => getComputedStyle(m).animationName), "none", "it waits: nothing pulses");
}));

// What's already known: each part of Design Desk's short report is its own paragraph; a
// request that asked for no options keeps the options box, with its one line in it.
const KNOWN = { id: "r4", kind: "request", title: "Known", status: "feedback", request: { problem: "Calmer.", options: 0 }, triage: { verdict: "design", reasons: ["Look only."] },
  research: { verdict: "clear", summary: "Nothing in the way. Where it lives: the Agents list. Already asked for: none found. History: spaced out in May.", links: [] } };
test("the research summary splits into its parts; no options asked for keeps the options box", (t) => open(t, DESK({ ...DESIGNER, can: { request: true, explore: true } }, [KNOWN]), async (desk) => {
  await desk.waitForSelector('#list [data-card="r4"]');
  await desk.click('#list [data-card="r4"]');
  await desk.waitForSelector("#detail .made-sec");
  const ps = await desk.$$eval("#detail .made-sec .md p", (els) => els.map((e) => e.textContent.trim()));
  assert.deepEqual(ps, ["Nothing in the way.", "Where it lives: the Agents list.", "Already asked for: none found.", "History: spaced out in May."]);
  assert.deepEqual(await desk.$$eval("#detail .made-sec .md p b", (els) => els.map((e) => e.textContent)), ["Where it lives:", "Already asked for:", "History:"]);
  assert.match(await desk.textContent("#detail .vpanel .frame.vempty"), /No options were asked for/);
}));

const KIT = { repo: "acme/widgets", commit: "3f9c2ab71d", at: "2026-11-11T10:00:00Z",
  tokens: { color: [{ name: "--primary", value: "#3b5bdb", file: "web/src/app.css", used_in: ["web/src/components/agent-row.tsx", "web/src/pages/settings.tsx"] }, { name: "--ring", value: "var(--primary)", file: "web/src/app.css" }, { name: "--odd", value: "url(x)", file: "web/src/app.css" }],
    shadow: [{ name: "--shadow-sm", value: "0 1px 2px rgba(0,0,0,.08)", file: "web/src/app.css" }], space: [{ name: "--spacing", value: "4px", file: "web/src/app.css" }] },
  components: [{ name: "Button", file: "web/src/components/ui/button.tsx", prop: "variant", how: "cva", default: "default", base: "inline-flex rounded-md", used_in: ["web/src/pages/settings.tsx"], options: [{ name: "ghost", classes: "hover:underline", used_in: [] }, { name: "default", classes: "bg-primary h-10 px-4", used_in: ["web/src/pages/settings.tsx"], uses: 41 }] }] };
const withKit = (me) => DESK(me, [{ id: "e1", kind: "element", title: "Agent row", status: "current", source: { file: "web/src/components/agent-row.tsx", export: "AgentRow" } }]).replace('path === "/api/agenda"', `path === "/api/kit" ? { kit: ${JSON.stringify(KIT)} } : path === "/api/agenda"`);

test("Product → Kit is an admin's: its named values and its components' variants, a tile each, drawn only when safe", (t) => open(t, withKit({ ...DESIGNER, role: "admin" }), async (desk) => {
  await desk.click('[data-tab="product"]');
  await desk.click('[data-filter="productFilter:kit"]');
  await desk.waitForSelector('[data-kit="t:color"]');
  assert.deepEqual(await desk.$$eval("#list .row .t", (r) => r.map((x) => x.textContent)), ["Colors", "Shadows", "Spacing", "Button · variant"]);
  assert.match(await desk.textContent("#list .row"), /3 named values\s*from: web\/src\/app\.css/);
  await desk.click('[data-kit="t:color"]');
  await desk.waitForSelector("#detail .kit-grid");
  assert.match(await desk.textContent("#detail .sub"), /Read from acme\/widgets at 3f9c2ab/);
  assert.deepEqual(await desk.$$eval("#detail .kit-tile", (ts) => ts.map((x) => x.querySelector(".kit-pic i")?.style.backgroundColor || x.querySelector(".kit-pic").textContent)),
    ["rgb(59, 91, 219)", "rgb(59, 91, 219)", "no preview"], "a value naming another is drawn as that one; one the Desk cannot draw says so");
  assert.equal(await desk.getAttribute("#detail .kit-tile .hint a", "href"), "https://github.com/acme/widgets/blob/3f9c2ab71d/web/src/app.css", "its file opens on GitHub at the commit read");
  assert.equal(await desk.textContent('#detail .kit-tile .kit-used [data-card="e1"]'), "Agent row", "an element drawn from a file that uses it is named first");
  assert.match(await desk.textContent("#detail .kit-tile .kit-used"), /used in 2 files, as:/);
  assert.match(await desk.textContent("#detail .kit-tile .kit-used details summary"), /Files/);
  assert.equal(await desk.getAttribute("#detail .kit-tile .kit-used details a", "href"), "https://github.com/acme/widgets/blob/3f9c2ab71d/web/src/pages/settings.tsx");
  assert.equal(await desk.locator("#detail .kit-tile").nth(1).locator(".kit-used").count(), 0, "a kit read without uses says nothing of them");
  // A wide Desk keeps the list beside the tiles: the next row opens from there, no Back needed.
  await desk.click('[data-kit="c:0"]');
  await desk.waitForFunction(() => /Button comes in 2 variants, the most used first\. When someone changes how a Button looks, Design Desk offers only these\./.test(document.querySelector("#detail")?.textContent || ""));
  assert.match(await desk.textContent("#detail"), /Made in web\/src\/components\/ui\/button\.tsx\s↗ · used in 1 file/);
  // Each variant drawn in the product's colors, said in words, its classes folded; the most used first.
  const first = desk.locator("#detail .kit-tile").nth(0);
  assert.match(await first.textContent(), /default\s*default\s*Fill primary, height 40px, side padding 16px\./);
  assert.equal(await first.locator(".kit-el").evaluate((e) => getComputedStyle(e).backgroundColor), "rgb(59, 91, 219)", "a variant is drawn in the product's own color");
  assert.equal(await first.locator(".kit-el").evaluate((e) => getComputedStyle(e).height), "40px");
  assert.equal(await first.locator("details.kcls[open]").count(), 0, "its classes are folded");
  assert.match(await first.locator(".kit-used").textContent(), /Used in 41 files/, "the count is every file, not the 30 it lists");
  const ghost = desk.locator("#detail .kit-tile").nth(1);
  assert.match(await ghost.textContent(), /On hover: underlined\./);
  assert.deepEqual(await ghost.locator(".kit-look small").allTextContents(), ["normal", "on hover"], "what changes on hover is drawn beside it");
  assert.equal(await ghost.locator(".kit-el").nth(1).evaluate((e) => getComputedStyle(e).textDecorationLine), "underline");
  assert.equal(await first.locator(".kit-el").first().evaluate((e) => getComputedStyle(e).borderTopLeftRadius), "0px", "a corner the kit does not name is left out, not guessed");
  assert.match(await ghost.textContent(), /Not used in the code it read/);
  await desk.hover('[data-filter="productFilter:kit"]');
  await desk.waitForSelector("#tip");
  assert.match(await desk.textContent("#tip"), /read from its code/, "the Kit tab says on hover what it is");
}));

test("Product → Kit that could not be read says so, not that there is no kit", (t) => open(t, DESK({ ...DESIGNER, role: "admin" }, []).replace('path === "/api/agenda"', `path === "/api/kit" ? (() => { throw new Error("HTTP 500"); })() : path === "/api/agenda"`), async (desk) => {
  await desk.click('[data-tab="product"]');
  await desk.click('[data-filter="productFilter:kit"]');
  await desk.waitForFunction(() => /could not be read/.test(document.querySelector("#list")?.textContent || ""));
  assert.doesNotMatch(await desk.textContent("#list"), /No kit yet/);
}));

for (const role of ["designer", "ui-dev-owner"]) test(`Product → Kit is on the page for a ${role}`, (t) => open(t, withKit({ ...DESIGNER, role }), async (desk) => {
  await desk.click('[data-tab="product"]');
  await desk.waitForSelector('[data-filter="productFilter:decisions"]');
  assert.equal(await desk.locator('[data-filter="productFilter:kit"]').count(), 1);
}));

test("Product → Kit is not on the page for a PM", (t) => open(t, withKit({ ...DESIGNER, role: "pm" }), async (desk) => {
  await desk.click('[data-tab="product"]');
  await desk.waitForSelector('[data-filter="productFilter:decisions"]');
  assert.equal(await desk.locator('[data-filter="productFilter:kit"]').count(), 0);
}));

// Simple mode's one list (docs/desk-page.md → A request's state in the list): every request and pull
// request change, whatever its side, each Dev review, Design review, In dev or Closed, a closed one saying how it ended.
const at = (h) => `2026-11-18T${String(h).padStart(2, "0")}:00:00Z`;
const merged = { kind: "pr", pr: 7, url: "https://github.com/o/r/pull/7", merged_at: at(1) };
const SIMPLE_CARDS = [
  { id: "r-check", kind: "request", title: "Checking", status: "triage", updated: at(20) },
  { id: "r-busy", kind: "request", title: "Drawing", status: "variants", busy: true, updated: at(19) },
  { id: "r-draft", kind: "request", title: "Spec draft", status: "spec", spec: { review: "draft" }, updated: at(18) },
  { id: "r-spec", kind: "request", title: "Approved", status: "spec", spec: { review: "sent" }, updated: at(17) },
  { id: "r-sent", kind: "request", title: "Sent", status: "handed-off", updated: at(16) },
  { id: "r-built", kind: "request", title: "Built", status: "handed-off", built: at(15), updated: at(15) },
  { id: "r-declined", kind: "request", title: "Declined", status: "declined", updated: at(14) },
  { id: "r-decided", kind: "request", title: "Decided", status: "declined", decided: at(13), updated: at(13) },
  { id: "r-small", kind: "request", title: "For developers", status: "triage", for: "developers", updated: at(12) },
  { id: "c-open", kind: "change", title: "To review", status: "new", attention: { level: "designer", reasons: ["New"] }, source: merged, updated: at(11) },
  { id: "c-review", kind: "change", title: "Reviewed, not merged", status: "handled", handled: at(10), source: { ...merged, merged_at: null }, updated: at(10) },
  { id: "c-shipped", kind: "change", title: "Reviewed, merged", status: "handled", handled: at(9), source: merged, updated: at(9) },
  { id: "c-auto", kind: "change", title: "Nothing to review", status: "new", attention: { level: "fyi", reasons: [] }, source: merged, updated: at(8) },
  { id: "c-gone", kind: "change", title: "Archived", status: "archived", source: merged, updated: at(7) },
  { id: "c-small", kind: "change", title: "For a UI dev owner", status: "new", attention: { level: "developer", reasons: ["Copy"] }, source: merged, updated: at(6) },
];
const SIMPLE_ME = { role: "designer", email: "d@example.com", simple: true, spec_review: true, can: { request: true } };
const rows = (desk) => desk.$$eval("#list [data-card]", (xs) => xs.map((x) => [x.dataset.card, x.querySelector(".spill")?.textContent || ""]));
// What simple mode's filter lets through, as its menu ticks it: the states, and a kind only while one alone is.
const ticked = (desk) => desk.$eval(".sf .menu", (m) => { const on = (g) => [...m.querySelectorAll(`[data-simf^="${g}:"][aria-checked="true"]`)].map((x) => x.children[1].textContent.trim());
  const k = on("kinds"); return [...on("states"), ...(k.length < m.querySelectorAll('[data-simf^="kinds:"]').length ? k : [])]; });

test("simple mode lists every request and change in one list, each in one state, and its menu has one entry for them", (t) => open(t, DESK(SIMPLE_ME, SIMPLE_CARDS), async (desk) => {
  await desk.waitForSelector('#list [data-card="r-check"]');
  assert.equal((await desk.textContent('#nav [data-tab="requests"]')).replace(/\d+$/, "").trim(), "Requests & PRs", "one entry, no PR Changes");
  assert.deepEqual(await rows(desk), [["r-check", "Design review"], ["r-busy", "Design review"], ["r-draft", "Spec ready"], ["c-open", "Design review"]], "Design review by default, newest change first, the pill on every row even with one state; a spec draft waiting names it");
  assert.equal(await desk.locator('#list [data-card="r-busy"] .dd-spin').count(), 1, "Design Desk at work: the spinner, still Open");
  // On a phone (under 400px) the row has two columns: the spinner and the pill share its third line.
  await desk.setViewportSize({ width: 360, height: 800 });
  const busy = await desk.$eval('#list [data-card="r-busy"]', (el) => { const r = el.getBoundingClientRect(), t = el.querySelector(".t").getBoundingClientRect(), pill = el.querySelector(".spill").getBoundingClientRect();
    return { cols: getComputedStyle(el).gridTemplateColumns.split(" ").length, title: t.width / r.width, pillIn: pill.left >= r.left && pill.right <= r.right }; });
  assert.deepEqual(busy, { ...busy, cols: 2, pillIn: true }, "a row at work keeps the phone's two columns, its pill inside it");
  assert.ok(busy.title > 0.7, "and its title keeps the width");
  await desk.setViewportSize({ width: 1280, height: 720 });
  await desk.click("details.sf > summary");
  await desk.click('[data-simf="states:proposal"]');
  await desk.click('[data-simf="states:dev"]');
  await desk.click('[data-simf="states:closed"]');
  assert.deepEqual(await rows(desk), [["r-check", "Design review"], ["r-busy", "Design review"], ["r-draft", "Spec ready"], ["r-spec", "In dev"], ["r-sent", "In dev"], ["r-built", "Shipped"],
    ["r-declined", "Closed"], ["r-decided", "Closed"], ["r-small", "Proposal"], ["c-open", "Design review"], ["c-review", "In dev"], ["c-shipped", "Shipped"], ["c-auto", "No review needed"], ["c-small", "Dev review"]],
    "every item one state, whatever its side; only an archived change is not listed");
  assert.equal(await desk.locator("details.sf[open]").count(), 1, "the menu stays open while ticking");
}));

test("a simple mode row says when it last changed, then its number: a change its pull request's, a request its own", (t) => open(t, DESK(SIMPLE_ME, SIMPLE_CARDS), async (desk) => {
  await desk.waitForSelector('#list [data-card="r-check"]');
  const line = (id) => desk.$eval(`#list [data-card="${id}"] .sdate`, (l) => {
    const n = l.querySelector(".snum"), w = l.querySelector(".when"), font = (x) => { const s = getComputedStyle(x); return [s.fontFamily, s.fontSize, s.fontWeight, s.color].join(); };
    return { order: [...l.children].map((x) => x.className), num: n.textContent, title: n.title || n.dataset.tip, same: font(n) === font(w) };
  });
  const change = await line("c-open"), request = await line("r-check");
  assert.equal(change.num, "PR#7", "a change: PR and its pull request's number");
  assert.match(change.title, /pull request/);
  const ink = (id) => desk.$eval(`#list [data-card="${id}"] .kic`, (k) => [k.dataset.s || "", getComputedStyle(k).color]);
  const [mergedInk, mergedColor] = await ink("c-open"), [, requestColor] = await ink("r-check");
  assert.equal(mergedInk, "pr-merged", "its icon wears its pull request's state, merged in purple");
  assert.notEqual(mergedColor, requestColor, "a request's icon stays grey");
  await desk.click("details.sf > summary");
  await desk.click('[data-simf="states:dev"]');
  await desk.keyboard.press("Escape");
  assert.equal((await ink("c-review"))[0], "pr-open", "an open one in green");
  assert.equal(request.num, "r-check", "a request: its number on the Desk");
  assert.match(request.title, /number on the Desk/);
  assert.doesNotMatch(request.title, /pull request/);
  assert.deepEqual(request.order.slice(0, 3), ["when", "ssep", "snum"], "the number after when it last changed");
  assert.ok(change.same && request.same, "in the date's font, size and grey");
}));

// A list row's title: two lines at most, then an ellipsis, in both modes; its tooltip has it all.
const LONG_TITLE = { id: "r-long-title", kind: "request", title: "A request whose title goes on and on about the limits banner on the agents page, the spend panel, the bell and every other place it shows up", status: "triage", updated: at(21) };
for (const [mode, me] of [["simple", SIMPLE_ME], ["full", { ...SIMPLE_ME, simple: false }]])
  test(`${mode} mode: a list row's title stops at two lines with an ellipsis, and its tooltip has it all`, (t) => open(t, DESK(me, [LONG_TITLE]), async (desk) => {
    await desk.setViewportSize({ width: 1024, height: 700 });
    await desk.waitForSelector('#list [data-card="r-long-title"]');
    const box = await desk.$eval('#list [data-card="r-long-title"] .t > span', (x) => {
      const s = getComputedStyle(x); return { lines: Math.round(x.getBoundingClientRect().height / parseFloat(s.lineHeight)), cut: x.scrollHeight > x.clientHeight + 1, title: x.title || x.dataset.tip };
    });
    assert.equal(box.lines, 2, "two lines");
    assert.ok(box.cut, "the rest is cut");
    assert.equal(box.title, LONG_TITLE.title);
  }));

// Every state ticked reads All states; a red dot on a row's icon while an unread notification for
// the viewer is about it; the head's pull request pill as tall as its state's.
test("simple mode's filter is its icon on the right, with no dot once every state and kind is ticked", (t) => open(t, DESK(SIMPLE_ME, SIMPLE_CARDS), async (desk) => {
  await desk.waitForSelector('#list [data-card="r-check"]');
  const right = await desk.evaluate(() => { const b = document.querySelector("details.sf > summary").getBoundingClientRect(), l = document.querySelector("#list").getBoundingClientRect(); return l.right - b.right < 24; });
  assert.ok(right, "at the list's right edge");
  await desk.click("details.sf > summary");
  for (const k of ["proposal", "dev", "closed"]) await desk.click(`[data-simf="states:${k}"]`);
  assert.equal(await desk.locator("details.sf > summary.filtered").count(), 0, "everything shown: no dot");
  assert.match(await desk.getAttribute("details.sf > summary", "aria-label"), /Shown: everything/);
  const inside = await desk.evaluate(() => { const m = document.querySelector("details.sf .menu").getBoundingClientRect(), l = document.querySelector("#list").getBoundingClientRect(); return m.left >= l.left && m.right <= l.right; });
  assert.ok(inside, "its menu opens inside the list");
  await desk.click('[data-simf="kinds:change"]');
  assert.equal(await desk.locator("details.sf > summary.filtered").count(), 1, "one kind alone: the dot again");
}));

const NOTE_DESK = (notes) => DESK(SIMPLE_ME, SIMPLE_CARDS).replace(': path === "/api/agenda" ? { agenda: [] }', `: path === "/api/notifications" ? { seen: null, unread: 1, items: ${JSON.stringify(notes)} } : path === "/api/agenda" ? { agenda: [] }`);
test("simple mode: a row has a red dot on its icon while an unread notification for the viewer is about it", (t) => open(t, NOTE_DESK([
  { id: "n1", at: at(22), event: "comment", item: "r-check", kind: "request", title: "Checking", for_you: true, read: false, by: { email: "x@example.com" } },
  { id: "n2", at: at(22), event: "comment", item: "r-busy", kind: "request", title: "Drawing", for_you: true, read: true, by: { email: "x@example.com" } },
  { id: "n3", at: at(22), event: "comment", item: "c-open", kind: "change", title: "To review", for_you: false, read: false, by: { email: "x@example.com" } }]), async (desk) => {
  await desk.waitForSelector('#list [data-card="r-check"] .kic .kdot');
  assert.deepEqual(await desk.$$eval("#list [data-card]:has(.kdot)", (xs) => xs.map((x) => x.dataset.card)), ["r-check"], "only an unread one for the viewer");
  const corner = await desk.$eval('#list [data-card="r-check"] .kic', (k) => { const i = k.querySelector("svg").getBoundingClientRect(), d = k.querySelector(".kdot").getBoundingClientRect();
    return d.left > i.left + i.width / 2 && d.left < i.right && d.top <= i.top + 2; });
  assert.ok(corner, "on the icon's upper right corner, partly over it");
}));

// A change with no pull request, and a date as long as they get, in a list as narrow as a small
// phone's: at 280 px the date breaks without the row's own style, at 320 px it still fits.
const NARROW_CARDS = [
  { id: "c-nopr", kind: "change", title: "A change with a long enough title to wrap", status: "new", attention: { level: "designer", reasons: ["New"] }, source: { kind: "commit" }, updated: "2025-10-15T14:11:00Z" },
  { id: "r-long", kind: "request", title: "A request", status: "triage", updated: "2025-10-14T14:11:00Z", origin: { channel: "slack", email: "a.very.long.person.name.here@example.com" } },
];
test("on a phone-wide list a simple mode row keeps its date and number on one line, its pill on a line of its own under them; a change with no pull request shows its Desk number", (t) => open(t, DESK(SIMPLE_ME, NARROW_CARDS), async (desk) => {
  await desk.setViewportSize({ width: 280, height: 640 });
  await desk.waitForSelector('#list [data-card="c-nopr"]');
  await desk.click("details.sf > summary");
  await desk.click('[data-simf="states:dev"]');
  await desk.keyboard.press("Escape");
  const box = (id) => desk.$eval(`#list [data-card="${id}"] .sline`, (l) => {
    const r = (x) => x.getBoundingClientRect(), w = l.querySelector(".when"), n = l.querySelector(".snum");
    const row = l.closest(".open"), p = row.querySelector(":scope > .spill"), title = row.querySelector(".t");
    return { num: n.textContent, oneLine: r(w).height <= parseFloat(getComputedStyle(w).lineHeight) + 1 && Math.abs(r(n).top - r(w).top) < 2,
      pill: Boolean(p) && !l.contains(p) && r(p).top >= r(l).bottom - 1 && Math.abs(r(p).right - r(l).right) < 2 };
  });
  const change = await box("c-nopr"), request = await box("r-long");
  assert.equal(change.num, "c-nopr", "no pull request: its number on the Desk");
  assert.ok(change.oneLine && request.oneLine, "the date and the number stay on one line");
  assert.ok(change.pill && request.pill, "under 400 px the pill takes a line of its own under the date, at the row's right end");
  const by = await desk.$eval('#list [data-card="r-long"]', (b) => { const s = b.querySelector(".sby"), l = b.querySelector(".sline");
    return { inside: s.getBoundingClientRect().right <= l.getBoundingClientRect().right + 1, cut: getComputedStyle(s).textOverflow === "ellipsis" && s.scrollWidth > s.clientWidth }; });
  assert.ok(by.inside && by.cut, "a long name is cut with an ellipsis inside its line");
}));

test("simple mode's filter shows only what narrows the list, keeps one of each group and is kept in the browser", (t) => open(t, DESK(SIMPLE_ME, SIMPLE_CARDS), async (desk) => {
  await desk.waitForSelector('#list [data-card="r-check"]');
  assert.deepEqual(await ticked(desk), ["Design review"], "the default: one state, no kind");
  assert.equal((await desk.textContent("details.sf > summary")).trim(), "", "the filter is its icon alone");
  assert.equal(await desk.locator("details.sf > summary.filtered").count(), 1, "a dot on it: it hides something");
  assert.match(await desk.getAttribute("details.sf > summary", "aria-label"), /Shown: Design review$/, "its name says what it shows");
  assert.equal(await desk.locator(".sf-chip, .sf-shown").count(), 0, "nothing beside it");
  await desk.click("details.sf > summary");
  assert.equal(await desk.getAttribute('[data-simf="states:open"]', "disabled"), "", "the last state cannot be unticked");
  assert.match(await desk.textContent('[data-simf="states:closed"]'), /Closed\s*5/, "a count by what the kinds let through");
  await desk.click('[data-simf="states:dev"]');
  await desk.click('[data-simf="kinds:change"]');
  assert.deepEqual(await ticked(desk), ["Design review", "In dev", "Requests"], "a kind shows once it narrows");
  assert.deepEqual((await rows(desk)).map(([id]) => id), ["r-check", "r-busy", "r-draft", "r-spec", "r-sent"]);
  await desk.click('[data-simf="states:open"]');
  await desk.keyboard.press("Escape");
  assert.deepEqual((await rows(desk)).map(([id]) => id), ["r-spec", "r-sent"], "unticked in the menu");
  assert.equal(await desk.locator("details.sf > summary.filtered").count(), 1);
  await desk.reload();
  await desk.waitForSelector('#list [data-card="r-spec"]');
  assert.deepEqual((await rows(desk)).map(([id]) => id), ["r-spec", "r-sent"], "kept in this browser");
  await desk.click("details.sf > summary");
  await desk.click("[data-simf-reset]");
  assert.deepEqual((await rows(desk)).map(([id]) => id), ["r-check", "r-busy", "r-draft", "c-open"], "Reset goes back to Design review");
}));

test("a developer's simple mode starts at Dev review, and Design review holds the designers' items", (t) => open(t, DESK({ ...SIMPLE_ME, role: "developer" }, SIMPLE_CARDS), async (desk) => {
  await desk.waitForSelector('#list [data-card="r-small"]');
  assert.deepEqual((await rows(desk)).map(([id]) => id), ["r-small", "c-small"]);
  assert.equal((await desk.textContent("#nav .count")).trim(), "2", "the menu counts what Dev review holds");
  await desk.click("details.sf > summary");
  await desk.click('[data-simf="states:open"]');
  assert.deepEqual(await rows(desk), [["r-check", "Design review"], ["r-busy", "Design review"], ["r-draft", "Spec ready"], ["r-small", "Proposal"], ["c-open", "Design review"], ["c-small", "Dev review"]],
    "nothing is left out by its side");
}));

// R-6's case: a For Developers request at the team's feedback is in Dev review for everyone, a
// designer included; approved and building, it is In dev.
test("a For Developers request in feedback is in Dev review for a designer too, In dev once approved", (t) => open(t, DESK(SIMPLE_ME, [
  { id: "R-6", kind: "request", title: "Feedback, For Developers", status: "feedback", for: "developers", updated: at(5) },
  { id: "R-7", kind: "request", title: "Approved, For Developers", status: "spec", spec: { review: "sent" }, for: "developers", updated: at(4) },
  { id: "R-8", kind: "request", title: "Spec draft waits, For Developers", status: "spec", spec: { review: "draft" }, for: "developers", updated: at(3) },
]), async (desk) => {
  await desk.waitForSelector(".sf");
  await desk.click("details.sf > summary");
  assert.match(await desk.textContent('[data-simf="states:proposal"]'), /Dev review\s*2/);
  await desk.click('[data-simf="states:proposal"]');
  await desk.click('[data-simf="states:dev"]');
  assert.deepEqual(await rows(desk), [["R-6", "Proposal"], ["R-7", "In dev"], ["R-8", "Spec ready"]], "in Dev review a request not yet approved says Proposal; a spec draft waiting, Spec ready");
}));

// Simple mode's head of an item (docs/desk-page.md → Simple mode): what it is, where it stands,
// who and when, at most two moves and ⋯ for the rest.
const HEAD_DESK = (me, cards, asks = []) => `<script>
window.posts = [];
const cards = ${JSON.stringify(cards)};
window.platform = { async request({ method, path, body }) {
  if (method === "POST") { posts.push({ path, body: JSON.parse(body || "{}") }); return { status: 200, contentType: "application/json", body: JSON.stringify({ thread: { id: "T-9" } }) }; }
  const answer = path === "/api/me" ? ${JSON.stringify(me)}
    : path === "/api/cards" ? { cards } : path.endsWith("/drafts") ? { drafts: [] } : path.startsWith("/api/cards/") ? { card: cards.find((c) => c.id === decodeURIComponent(path.split("/")[3])) }
    : path === "/api/agenda" ? { agenda: [] } : path === "/api/notifications" ? { seen: null, unread: 0, items: [] } : path === "/api/private" ? { asks: ${JSON.stringify(asks)} } : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;
const HEAD_ME = { role: "designer", email: "d@example.com", simple: true, spec_review: true, link: "https://desk.example.com/a/x", names: {}, handoff: { idea: "issue" },
  can: { comment: true, approve: true, skip: true, close: true, revise: true, change: true, handle: true, "follow-up": true } };
const drawn = { id: "R-5", kind: "request", title: "Calmer limits", status: "feedback", created: "2026-11-17T09:30:00Z", updated: "2026-11-18T10:00:00Z",
  by: { email: "jana.novak@example.com" }, triage: { verdict: "design", reasons: [] }, request: { problem: "Limits are missed." },
  variants: [{ id: "v1", name: "Calm", asset: "A-1", version: 1 }], threads: [], waiting: [] };
const slackDraft = { ...drawn, id: "R-6", title: "From Slack", status: "spec", approved: { by: { email: "d@example.com" }, at: "2026-11-18T09:00:00Z" },
  origin: { channel: "slack", email: "sam@example.com" }, spec: { review: "draft", asset: "A-2" } };
const prChange = { id: "P-3", kind: "change", title: "A new toggle row", status: "new", created: "2026-11-18T08:00:00Z", updated: "2026-11-18T08:00:00Z",
  source: { kind: "pr", pr: 812, url: "https://github.com/o/r/pull/812", draft: true, author: "dana-dev" }, attention: { level: "designer", reasons: ["New"] }, threads: [], waiting: [], screens: [] };

const shActs = (desk) => desk.$$eval("#detail .sh-acts > .btn, #detail .sh-acts > .fbw > .btn", (xs) => xs.map((x) => x.childNodes.length ? [...x.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim() : ""));
// Submit feedback's panel (docs/desk-page.md → Submit feedback): opened from where it stands, its verdicts by id.
const openFeedback = async (desk, where = "head") => { await desk.click(`[data-fb="${where}"]`); await desk.waitForSelector(".fb-pop"); };
const verdicts = (desk) => desk.$$eval(".fb-pop [data-fb-v]", (xs) => xs.map((x) => x.dataset.fbV));
const picked = (desk) => desk.$eval('.fb-pop [data-fb-v][aria-checked="true"]', (x) => x.dataset.fbV);

test("simple mode heads a request with its number, link, state, author and Submit feedback; its Approve leaves the spec to read and send", (t) => open(t, HEAD_DESK(HEAD_ME, [drawn, slackDraft, prChange]), async (desk) => {
  await desk.waitForSelector('#list [data-card="R-5"]');
  await desk.click('#list [data-card="R-5"]');
  await desk.waitForSelector("#detail .shead");
  assert.match(await desk.textContent("#detail .shead h2"), /Calmer limits\s*R-5/, "the title with its number");
  assert.equal(await desk.locator("#detail .shead h2 [data-copy-link]").count(), 1, "and the link icon that copies its link");
  assert.match(await desk.textContent("#detail .sh-line"), /Design review[\s\S]*jana\.novak[\s\S]*\d:\d\d [AP]M/, "its state, who (no name: the part before the @) and when");
  assert.doesNotMatch(await desk.textContent("#detail .sh-line"), /@example\.com/, "never a whole address");
  assert.deepEqual(await shActs(desk), ["Submit feedback"], "Request changes and Approve are in Submit feedback");
  assert.equal(await desk.getAttribute('#detail [data-fb="head"]', "data-v"), "ok", "green with nothing drafted: it would approve");
  assert.equal(await desk.locator("#detail .status.req").count(), 0, "no status box in simple mode");
  await openFeedback(desk);
  assert.deepEqual(await verdicts(desk), ["request-changes", "approve", "comment"]);
  assert.equal(await picked(desk), "approve");
  await desk.click(".fb-pop [data-fb-send]");
  await desk.waitForSelector("#confirm-dialog[open]");
  assert.equal(await desk.locator("#cf-check2-wrap").isHidden(), true, "no box to tick: simple mode never sends unread");
  assert.match(await desk.textContent("#cf-body"), /Send to developers/, "the spec waits for Send to developers");
  assert.doesNotMatch(await desk.textContent("#cf-body"), /as soon as it is written|unless you tick/);
  await desk.click("#cf-ok");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/cards/R-5/actions"));
  assert.equal((await desk.evaluate(() => posts.find((p) => p.path === "/api/cards/R-5/actions").body)).auto_send, undefined, "no auto_send");
}));

// Which design an approval is for (docs/desk-page.md → Submit feedback): picked in the panel, the
// option shown on the page first; the dialog after it asks for none. One option, or a verdict that
// is no approval, shows no picker.
const twoOptions = { ...drawn, variants: [{ id: "v1", name: "Calm", asset: "A-1", version: 1 }, { id: "v2", name: "Bold", asset: "A-1", version: 1 }] };
test("simple mode: Submit feedback asks which design an approval is for, the shown option first; the dialog asks for none", (t) => open(t, HEAD_DESK(HEAD_ME, [twoOptions, slackDraft]), async (desk) => {
  await desk.waitForSelector('#list [data-card="R-5"]');
  await desk.click('#list [data-card="R-5"]');
  await desk.waitForSelector("#detail .shead");
  await openFeedback(desk);
  assert.equal(await picked(desk), "approve");
  assert.equal((await desk.textContent(".fb-pop .fb-opt > b")).trim(), "Which design?");
  const opts = () => desk.$$eval(".fb-pop [data-fb-opt]", (xs) => xs.map((x) => [x.dataset.fbOpt, x.textContent.trim(), x.getAttribute("aria-checked")]));
  assert.deepEqual(await opts(), [["v1", "1Calm", "true"], ["v2", "2Bold", "false"]], "each option by its number and name, the one shown picked");
  await desk.click('.fb-pop [data-fb-v="request-changes"]');
  assert.equal(await desk.locator(".fb-pop [data-fb-opt]").count(), 0, "Request changes asks for no design");
  await desk.click('.fb-pop [data-fb-v="comment"]');
  assert.equal(await desk.locator(".fb-pop [data-fb-opt]").count(), 0, "nor does Comment only");
  await desk.click('.fb-pop [data-fb-v="approve"]');
  await desk.click('.fb-pop [data-fb-opt="v2"]');
  assert.deepEqual((await opts()).map((x) => x[2]), ["false", "true"], "the pick moves");
  await desk.click(".fb-pop [data-fb-send]");
  await desk.waitForSelector("#confirm-dialog[open]");
  assert.equal(await desk.locator("#cf-choices input").count(), 0, "the dialog asks for no option again");
  assert.match(await desk.textContent("#cf-body"), /option 2, Bold/, "it names the one picked");
  await desk.click("#cf-ok");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/cards/R-5/actions"));
  const sent = await desk.evaluate(() => posts.find((p) => p.path === "/api/cards/R-5/actions").body);
  assert.equal(sent.action, "approve");
  assert.equal(sent.note, "v2", "the option picked is the one approved");
}));

test("simple mode: a request with one option shows no design picker in Submit feedback", (t) => open(t, HEAD_DESK(HEAD_ME, [drawn]), async (desk) => {
  await desk.waitForSelector('#list [data-card="R-5"]');
  await desk.click('#list [data-card="R-5"]');
  await desk.waitForSelector("#detail .shead");
  await openFeedback(desk);
  assert.equal(await picked(desk), "approve");
  assert.equal(await desk.locator(".fb-pop .fb-opt").count(), 0);
}));

// Opening, closing or changing Submit feedback's panel draws only the button and its panel again
// (docs/desk-page.md → Submit feedback): answers typed in a question form stay, and so does the form itself.
const asking = { ...drawn, threads: [{ id: "t1", kind: "asks", state: "open", step: "spec", messages: [{ by: { agent: true }, at: "2026-11-18T10:00:00Z", text: "Two things first." }],
  questions: [{ text: "Empty list?", options: ["A hint", "Nothing"], suggested: "A hint" }, { text: "Button words?", options: ["Send", "Send message"] }] }] };
test("Submit feedback opens, changes and closes without drawing the rest of the request again: typed answers stay", (t) => open(t, HEAD_DESK(HEAD_ME, [asking]), async (desk) => {
  await desk.waitForSelector('#list [data-card="R-5"]');
  await desk.click('#list [data-card="R-5"]');
  await desk.waitForSelector("#form-t1");
  await desk.check('#form-t1 [data-q="0"] input[value="Nothing"]');
  await desk.fill('#form-t1 [data-q="1"] [data-q-note]', "Shorter is better");
  await desk.evaluate(() => { document.querySelector("#form-t1").kept = true; });
  const answers = () => desk.evaluate(() => ({ kept: document.querySelector("#form-t1")?.kept === true, picked: document.querySelector('#form-t1 [data-q="0"] input:checked')?.value,
    note: document.querySelector('#form-t1 [data-q="1"] [data-q-note]')?.value }));
  const same = { kept: true, picked: "Nothing", note: "Shorter is better" };
  await openFeedback(desk);
  assert.deepEqual(await answers(), same, "opening it keeps the form and its answers");
  await desk.click('.fb-pop [data-fb-v="comment"]');
  assert.equal(await picked(desk), "comment");
  assert.deepEqual(await answers(), same, "picking a verdict too");
  assert.equal(await desk.evaluate(() => document.activeElement?.dataset.fbV), "comment", "the verdict picked keeps the focus");
  await desk.click(".fb-pop [data-fb-close]");
  assert.equal(await desk.locator(".fb-pop").count(), 0, "Keep drafting closes it");
  assert.deepEqual(await answers(), same, "and keeps them");
  await openFeedback(desk);
  await desk.keyboard.press("Escape");
  assert.equal(await desk.locator(".fb-pop").count(), 0, "Esc closes it");
  await openFeedback(desk);
  await desk.click('#form-t1 [data-q="1"] [data-q-note]');
  assert.equal(await desk.locator(".fb-pop").count(), 0, "a click outside closes it");
  assert.deepEqual(await answers(), same, "and none of them loses an answer");
  await openFeedback(desk);
  assert.equal(await picked(desk), "comment", "the verdict picked is still the one it sends");
}));

// Submit feedback's buttons are a footer fixed to the panel's bottom, as tall as Submit feedback.
test("Submit feedback's buttons stay in view while many notes scroll, as tall as Submit feedback", (t) => open(t, REVIEW_DESK(HEAD_ME, [drawn]), async (desk) => {
  await desk.setViewportSize({ width: 1200, height: 600 });
  await desk.waitForSelector('#list [data-card="R-5"]');
  await desk.evaluate(() => { drafts["R-5"] = Array.from({ length: 14 }, (_, i) => ({ id: `d${i}`, text: `Note ${i + 1}: a longer line about the design so the panel has to scroll.`, anchor: { variant: "v1" }, at: "2026-11-18T10:00:00Z" })); });
  await desk.click('#list [data-card="R-5"]');
  await desk.waitForSelector('#detail [data-fb="head"] .cnt');
  await openFeedback(desk);
  const look = () => desk.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), pop = r(".fb-pop"), send = r(".fb-pop .fb-send");
    return { scrolls: document.querySelector(".fb-pop").scrollHeight > document.querySelector(".fb-pop").clientHeight, inView: send.bottom <= pop.bottom + 1 && send.top >= pop.top,
      heights: [r('#detail [data-fb="head"]').height, r(".fb-pop [data-fb-send]").height, r(".fb-pop [data-fb-close]").height] }; });
  const top = await look();
  assert.ok(top.scrolls, "the notes are more than the panel holds");
  assert.ok(top.inView, "the buttons are in view before scrolling");
  await desk.evaluate(() => { const p = document.querySelector(".fb-pop"); p.scrollTop = p.scrollHeight / 2; });
  assert.ok((await look()).inView, "and while the notes scroll");
  assert.equal(new Set(top.heights.map(Math.round)).size, 1, `the send button and Keep drafting are as tall as Submit feedback: ${top.heights}`);
}));

// Dev review after design opened: a For Developers request or change has the proposal's two moves,
// Approve for dev (a change: Approve) and Send to design, the move to For Designers.
test("simple mode: a For Developers item in Dev review offers Send to design, and Approve for dev in Submit feedback", (t) => open(t, HEAD_DESK({ ...HEAD_ME, role: "ui-dev-owner",
  can: { comment: true, change: true, size: true, "handle-small": true } }, [{ ...drawn, size: { small: true } }, { ...prChange, attention: { level: "developer", reasons: ["Copy"] } }]), async (desk) => {
  await desk.waitForSelector('#list [data-card="R-5"]');
  await desk.click('#list [data-card="R-5"]');
  await desk.waitForSelector("#detail .shead");
  assert.match(await desk.textContent("#detail .sh-line .spill"), /Proposal/);
  assert.deepEqual(await shActs(desk), ["Send to design", "Submit feedback"]);
  assert.equal(await desk.locator('#detail .sh-acts > [data-size="designer"] svg.ico').count(), 1, "Send to design carries its paper plane");
  await openFeedback(desk);
  assert.deepEqual(await desk.locator(".fb-pop [data-fb-v]").allTextContents(), ["Request changes", "Approve for dev", "Comment only"], "its approval is Approve for dev");
  await desk.keyboard.press("Escape");
  await desk.waitForFunction(() => !document.querySelector(".fb-pop"));
  await desk.click('#detail .sh-acts > [data-size="designer"]');
  await desk.waitForSelector("#confirm-dialog[open]");
  assert.equal(await desk.textContent("#cf-title"), "Send it to design?");
  assert.match(await desk.textContent("#cf-body"), /Design review/);
  await desk.click("#cf-ok");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/cards/R-5/size"));
  assert.deepEqual(await desk.evaluate(() => posts.find((p) => p.path === "/api/cards/R-5/size").body), { small: false });
  await desk.evaluate(() => { location.hash = "#P-3"; });
  await desk.waitForFunction(() => /A new toggle row/.test(document.querySelector("#detail .shead h2")?.textContent || ""));
  assert.match(await desk.textContent("#detail .sh-line .spill"), /Dev review/, "a change is no proposal");
  assert.equal(await desk.$eval("#detail .sh-line", (l) => l.querySelector(".sh-pr").getBoundingClientRect().height === l.querySelector(".spill").getBoundingClientRect().height), true, "its pull request's pill as tall as its state's");
  assert.deepEqual(await shActs(desk), ["Send to design", "Submit feedback"]);
  // A change's Approve with nothing drafted marks it handled, without a review.
  await openFeedback(desk);
  assert.equal(await picked(desk), "approve");
  await desk.click(".fb-pop [data-fb-send]");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/cards/P-3/handled"));
  assert.deepEqual(await desk.evaluate(() => posts.find((p) => p.path === "/api/cards/P-3/handled").body), { handled: true });
  assert.equal(await desk.evaluate(() => posts.some((p) => /reviews$/.test(p.path))), false);
}));

test("simple mode's Submit feedback: Request changes with a note alone is sent with the verdict; nothing to send says so; ⋯ holds Close", (t) => open(t, HEAD_DESK(HEAD_ME, [drawn]), async (desk) => {
  await desk.waitForSelector('#list [data-card="R-5"]');
  await desk.click('#list [data-card="R-5"]');
  await desk.waitForSelector("#detail .shead");
  await desk.click("#detail details.sh-more > summary");
  assert.deepEqual(await desk.$$eval("#detail .sh-more .menu > *", (xs) => xs.map((x) => x.textContent.trim())), ["Close…"]);
  await desk.keyboard.press("Escape");
  await openFeedback(desk);
  assert.match(await desk.textContent(".fb-pop"), /Your feedback[\s\S]*nothing yet/);
  await desk.click('.fb-pop [data-fb-v="request-changes"]');
  assert.equal(await picked(desk), "request-changes");
  assert.equal(await desk.getAttribute('#detail [data-fb="head"]', "data-v"), "rc", "the button takes the verdict's colour");
  await desk.click(".fb-pop [data-fb-send]");
  await desk.waitForSelector(".toast");
  assert.match(await desk.textContent(".toast"), /Write a comment or a note first/, "nothing to send");
  assert.equal(await desk.evaluate(() => posts.some((p) => /reviews$/.test(p.path))), false);
  await desk.fill("#fb-note", "Make the bar thicker.");
  await desk.click(".fb-pop [data-fb-send]");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/cards/R-5/reviews"));
  assert.deepEqual(await desk.evaluate(() => posts.find((p) => p.path === "/api/cards/R-5/reviews").body), { verdict: "request-changes", note: "Make the bar thicker.", variant: "v1" }, "the option shown, for a note about no option");
}));

// A review in the making (docs/desk.md → Reviews): the Desk keeps the drafts; this stand-in does too.
const REVIEW_DESK = (me, cards) => `<script>
window.posts = []; window.drafts = {};
const cards = ${JSON.stringify(cards)};
window.platform = { async request({ method, path, body }) {
  const b = JSON.parse(body || "{}"), id = decodeURIComponent(path.split("/")[3] || ""), json = (x, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(x) });
  if (method !== "GET") posts.push({ method, path, body: b });
  if (/\\/drafts$/.test(path) && method === "GET") return window.failDrafts ? json({ error: "down" }, 503) : json({ drafts: drafts[id] || [] });
  if (/\\/drafts$/.test(path)) { drafts[id] = [...(drafts[id] || []), b.ok ? { id: "d" + posts.length, ok: true, change: b.change, at: "2026-11-18T10:00:00Z" } : { id: "d" + posts.length, text: b.text, anchor: b.anchor || null, ...(b.change ? { change: b.change } : {}), at: "2026-11-18T10:00:00Z" }]; return json({ drafts: drafts[id] }, 201); }
  if (/\\/drafts\\//.test(path)) { drafts[id] = (drafts[id] || []).filter((d) => d.id !== path.split("/")[5]); return json({ drafts: drafts[id] }); }
  if (/\\/reviews$/.test(path)) { if (!(drafts[id] || []).length && !b.note) return json({ error: "Write a comment or a note first." }, 400); drafts[id] = []; return json({ review: { id: "U-1" }, inbox: cards.find((c) => c.id === id)?.kind === "change" ? { kind: "review" } : { kind: "revise" } }, 201); }
  if (method !== "GET") return json({ thread: { id: "T-9" } });
  const answer = path === "/api/me" ? ${JSON.stringify(me)}
    : path === "/api/cards" ? { cards } : path.startsWith("/api/cards/") ? { card: cards.find((c) => c.id === id) }
    : path === "/api/agenda" ? { agenda: [] } : path === "/api/notifications" ? { seen: null, unread: 0, items: [] } : path === "/api/private" ? { asks: [] } : {};
  return json(answer);
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;

test("simple mode: no comment box under the designs; Submit feedback counts, lists and removes what waits in the feedback; no box under the head", (t) => open(t, REVIEW_DESK(HEAD_ME, [drawn, prChange]), async (desk) => {
  await desk.waitForSelector('#list [data-card="R-5"]');
  // Comments for the feedback come from the design workspace and an element's dialog; here they wait already.
  await desk.evaluate(() => { drafts["R-5"] = [{ id: "d1", text: "Tighter rows.", anchor: { variant: "v1" }, at: "2026-11-18T10:00:00Z" }, { id: "d2", text: "Second.", anchor: { variant: "v1" }, at: "2026-11-18T10:01:00Z" }]; });
  await desk.click('#list [data-card="R-5"]');
  await desk.waitForSelector('#detail [data-fb="head"] .cnt');
  assert.equal(await desk.locator("#detail .rbox").count(), 0, "no comment box under the designs");
  assert.equal(await desk.locator("#detail .yreview").count(), 0, "no box under the head: nothing moves the page");
  assert.match(await desk.textContent('#detail [data-fb="head"]'), /Submit feedback\s*2/, "the head counts the notes");
  assert.equal(await desk.getAttribute('#detail [data-fb="head"]', "data-v"), "rc", "amber: it asks for changes");
  await openFeedback(desk);
  assert.match(await desk.textContent(".fb-pop"), /Option 1 · Calm[\s\S]*Tighter rows\.[\s\S]*Second\./);
  await desk.click(".fb-pop .dbub:last-child [data-draft-del]");
  await desk.waitForFunction(() => document.querySelectorAll(".fb-pop .dbub").length === 1);
  assert.ok(await desk.evaluate(() => posts.some((p) => p.method === "DELETE" && /\/drafts\/d/.test(p.path))), "removed, and the panel stays open");
  await desk.click(".fb-pop [data-fb-close]");
  await desk.waitForFunction(() => !document.querySelector(".fb-pop"));
  // Send: the drafts go as one review.
  await openFeedback(desk);
  assert.equal(await picked(desk), "request-changes", "with notes waiting, Request changes is picked");
  assert.match(await desk.textContent(".fb-pop [data-fb-send]"), /Request changes · 1/);
  await desk.click(".fb-pop [data-fb-send]");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/cards/R-5/reviews"));
  assert.equal((await desk.evaluate(() => posts.find((p) => p.path === "/api/cards/R-5/reviews").body)).verdict, "request-changes");
  await desk.waitForFunction(() => !document.querySelector('#detail [data-fb="head"] .cnt'));
}));

test("simple mode: a change's review offers Request changes and Approve to who may mark it handled, Comment only to everyone; with review_post it goes to the pull request", (t) => open(t, REVIEW_DESK({ ...HEAD_ME, review_post: true }, [prChange]), async (desk) => {
  await desk.waitForSelector('#list [data-card="P-3"]');
  await desk.click('#list [data-card="P-3"]');
  await desk.waitForSelector("#detail .rbox");
  await desk.fill("#detail .rbox textarea", "The toggle is too loud.");
  await desk.click("#detail .rbox [data-draft-add]");
  await desk.waitForSelector('#detail [data-fb="head"] .cnt');
  await openFeedback(desk);
  assert.deepEqual(await verdicts(desk), ["request-changes", "approve", "comment"]);
  assert.equal(await picked(desk), "request-changes");
  assert.match(await desk.textContent(".fb-pop"), /pull request on GitHub/);
  await desk.click('.fb-pop [data-fb-v="comment"]');
  assert.equal(await desk.getAttribute('#detail [data-fb="head"]', "data-v"), "c", "ink for Comment only");
  await desk.click(".fb-pop [data-fb-send]");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/cards/P-3/reviews"));
  assert.equal((await desk.evaluate(() => posts.find((p) => p.path === "/api/cards/P-3/reviews").body)).verdict, "comment");
}));

// A change merged before anyone approved it (docs/desk.md → Reviews): Approve closes it out, Request changes is gone.
const mergedChange = { ...prChange, id: "P-12", title: "Merged before review", source: { ...prChange.source, draft: false, merged_at: "2026-11-18T09:00:00Z" } };

test("simple mode: a merged change nobody handled offers Approve, never Request changes, and Approve with nothing drafted marks it handled", (t) => open(t, REVIEW_DESK({ ...HEAD_ME, review_post: true }, [mergedChange]), async (desk) => {
  await desk.waitForSelector('#list [data-card="P-12"]');
  await desk.click('#list [data-card="P-12"]');
  await desk.waitForSelector('#detail [data-fb="head"]');
  assert.equal(await desk.getAttribute('#detail [data-fb="head"]', "data-v"), "ok", "with nothing drafted, it approves");
  await openFeedback(desk);
  assert.deepEqual(await verdicts(desk), ["approve", "comment"]);
  assert.equal(await picked(desk), "approve");
  assert.equal((await desk.textContent(".fb-pop .fb-hint")).trim(), "Design is done with this change.");
  assert.doesNotMatch(await desk.textContent(".fb-pop"), /pull request on GitHub/, "nothing goes to a merged pull request");
  await desk.click(".fb-pop [data-fb-send]");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/cards/P-12/handled"));
  assert.deepEqual((await desk.evaluate(() => posts.find((p) => p.path === "/api/cards/P-12/handled").body)), { handled: true });
}));

test("simple mode: Approve with notes on a merged change sends them as one review", (t) => open(t, REVIEW_DESK(HEAD_ME, [mergedChange]), async (desk) => {
  await desk.waitForSelector('#list [data-card="P-12"]');
  await desk.evaluate(() => { drafts["P-12"] = [{ id: "d1", text: "Label a bit long.", anchor: null, at: "2026-11-18T10:00:00Z" }]; });
  await desk.click('#list [data-card="P-12"]');
  await desk.waitForSelector('#detail [data-fb="head"] .cnt');
  await openFeedback(desk);
  assert.deepEqual(await verdicts(desk), ["approve", "comment"]);
  assert.equal(await picked(desk), "approve", "with notes waiting and no Request changes, the approval is picked");
  await desk.click(".fb-pop [data-fb-send]");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/cards/P-12/reviews"));
  assert.equal((await desk.evaluate(() => posts.find((p) => p.path === "/api/cards/P-12/reviews").body)).verdict, "approve");
}));

test("simple mode: a merged change already handled offers no Approve", (t) => open(t, REVIEW_DESK({ ...HEAD_ME, simFilter: null }, [{ ...mergedChange, status: "handled", handled: { by: { email: "d@example.com" }, at: "2026-11-18T10:00:00Z" } }]), async (desk) => {
  await desk.evaluate(() => localStorage.setItem("desk-simFilter", JSON.stringify({ states: ["open", "dev", "closed"], kinds: ["request", "change"] })));
  await desk.reload();
  await desk.waitForSelector('#list [data-card="P-12"]');
  await desk.click('#list [data-card="P-12"]');
  await desk.waitForSelector("#detail .sh-line");
  assert.equal(await desk.locator('#detail [data-fb="head"]').count(), 0, "nothing of theirs waits, and Comment only alone shows no Submit feedback");
}));

// A sent review (docs/desk.md → Reviews): one block, its comments under it, in both modes.
const reviewed = { ...prChange, id: "P-8", title: "Reviewed", responsible: { who: "developer", review: "U-1", since: "2026-11-18T10:00:00Z" },
  reviews: [{ id: "U-1", by: { email: "d.k@example.com", name: "Dana Kim", role: "designer" }, at: "2026-11-18T10:00:00Z", verdict: "request-changes", note: "Two things.", threads: ["T-21", "T-22"], posted: { url: "https://github.com/o/r/pull/812#pullrequestreview-1" } }],
  threads: [
    { id: "T-21", kind: "comment", review: "U-1", state: "open", may: { reply: true, resolve: true }, messages: [{ by: { email: "d.k@example.com", role: "designer" }, at: "2026-11-18T10:00:00Z", text: "Toggle too loud." }] },
    { id: "T-22", kind: "comment", review: "U-1", state: "open", may: { reply: true, resolve: true }, messages: [{ by: { email: "d.k@example.com", role: "designer" }, at: "2026-11-18T10:00:00Z", text: "Label shorter." }] },
    { id: "T-23", kind: "comment", state: "open", may: { reply: true, resolve: true }, messages: [{ by: { email: "pat@example.com", role: "pm" }, at: "2026-11-18T09:00:00Z", text: "Unrelated." }] }] };

test("simple mode: a sent review is one block with its comments; a change that waits for its developer is In dev and says so", (t) => open(t, REVIEW_DESK({ ...HEAD_ME, simFilter: null }, [reviewed]), async (desk) => {
  await desk.evaluate(() => localStorage.setItem("desk-simFilter", JSON.stringify({ states: ["open", "dev", "closed"], kinds: ["request", "change"] })));
  await desk.reload();
  await desk.waitForSelector('#list [data-card="P-8"]');
  await desk.click('#list [data-card="P-8"]');
  await desk.waitForSelector("#detail .rvw");
  assert.match(await desk.textContent("#detail .sh-line .spill"), /In dev/);
  assert.match(await desk.textContent("#detail .sh-line"), /Changes requested · developer/);
  assert.deepEqual(await shActs(desk), ["Submit feedback"], "a designer still approves it while it waits");
  assert.equal(await desk.locator("#detail .rvw .sthread").count(), 2, "its two comments inside it");
  assert.match(await desk.textContent("#detail .rvw .rv-h"), /Dana Kim[\s\S]*Changes requested[\s\S]*On GitHub/);
  assert.match(await desk.textContent("#detail .rvw .rv-note"), /Two things\./);
  assert.equal(await desk.locator("#detail .sthreads > .sthread").count(), 1, "the other comment stays on its own");
}));

// Request changes with a note alone: the note is the change note, its words shown once (#221).
const noteAlone = { ...drawn, id: "R-9", title: "Note alone",
  reviews: [{ id: "U-2", by: { email: "d.k@example.com", name: "Dana Kim", role: "designer" }, at: "2026-11-18T10:00:00Z", verdict: "request-changes", note: "Remove the coloured bars.\n\nTone down the warning.", threads: ["T-31"] }],
  threads: [{ id: "T-31", kind: "change", review: "U-2", state: "resolved", anchor: { variant: "v1" }, may: { reply: true, resolve: true }, messages: [{ by: { email: "d.k@example.com", role: "designer" }, at: "2026-11-18T10:00:00Z", text: "Remove the coloured bars.\n\nTone down the warning." }] }] };

for (const simple of [true, false])
  test(`${simple ? "simple" : "full"} mode shows a Request changes note sent alone once, as its change note; a note with comments stays above them`, (t) => open(t, REVIEW_DESK({ ...HEAD_ME, simple, simFilter: null }, [noteAlone, reviewed]), async (desk) => {
    await desk.evaluate(() => localStorage.setItem("desk-simFilter", JSON.stringify({ states: ["open", "dev", "closed"], kinds: ["request", "change"] })));
    await desk.evaluate(() => { location.hash = "#R-9"; });
    await desk.waitForSelector("#detail .rvw", { state: "attached" });
    assert.equal(await desk.locator("#detail .rvw .rv-note").count(), 0, "no note above its own change note");
    assert.equal(await desk.locator("#detail .rvw :is(.sthread, .thread)").count(), 1, "its change note");
    assert.match(await desk.textContent("#detail .rvw :is(.sthread, .thread)"), /Remove the coloured bars/, "the words in the change note");
    await desk.evaluate(() => { location.hash = "#P-8"; });
    await desk.waitForFunction(() => document.querySelector("#detail .rvw")?.id === "rv-U-1");
    assert.match(await desk.textContent("#detail .rvw .rv-note"), /Two things\./, "a note with its own comments stays");
  }));

test("full mode shows a sent review as one block in the conversation", (t) => open(t, REVIEW_DESK({ ...HEAD_ME, simple: false }, [{ ...reviewed, status: "new" }]), async (desk) => {
  await desk.evaluate(() => { location.hash = "#P-8"; });
  await desk.waitForSelector("#detail .rvw", { state: "attached" });
  assert.equal(await desk.locator("#detail .rvw .thread").count(), 2);
  assert.match(await desk.textContent("#detail .rvw .rv-v"), /Changes requested/);
  assert.match(await desk.textContent("#detail .sh-resp"), /Changes requested · developer/, "full mode says who makes the next version too");
}));

test("full mode collects drafts under an option and sends them from Your feedback with Submit feedback", (t) => open(t, REVIEW_DESK({ ...HEAD_ME, simple: false }, [drawn]), async (desk) => {
  await desk.evaluate(() => { location.hash = "#R-5"; });
  await desk.waitForSelector("#detail .rbox");
  await desk.fill("#detail .rbox textarea", "Calmer bar.");
  await desk.click("#detail .rbox [data-draft-add]");
  await desk.waitForSelector("#detail .talk .yreview .dbub");
  assert.match(await desk.textContent("#detail .talk .yreview"), /Your feedback · 1[\s\S]*Calmer bar\./);
  await openFeedback(desk, "talk");
  assert.deepEqual(await verdicts(desk), ["request-changes", "approve", "comment"]);
  await desk.click('.fb-pop [data-fb-v="comment"]');
  await desk.click(".fb-pop [data-fb-send]");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/cards/R-5/reviews"));
  assert.equal((await desk.evaluate(() => posts.find((p) => p.path === "/api/cards/R-5/reviews").body)).verdict, "comment");
}));

test("a review is never sent from drafts the page could not read", (t) => open(t, REVIEW_DESK(HEAD_ME, [drawn]), async (desk) => {
  await desk.waitForSelector('#list [data-card="R-5"]');
  await desk.click('#list [data-card="R-5"]');
  await desk.waitForSelector("#detail .shead");
  await desk.evaluate(() => { window.failDrafts = true; });
  await openFeedback(desk);
  await desk.click('.fb-pop [data-fb-v="comment"]');
  await desk.fill("#fb-note", "A note.");
  await desk.click(".fb-pop [data-fb-send]");
  await desk.waitForSelector(".toast");
  assert.match(await desk.textContent(".toast"), /could not be read/);
  assert.equal(await desk.evaluate(() => posts.some((p) => /reviews$/.test(p.path))), false, "nothing sent");
}));

test("without review_post, a change's review says nothing of GitHub", (t) => open(t, REVIEW_DESK(HEAD_ME, [prChange]), async (desk) => {
  await desk.waitForSelector('#list [data-card="P-3"]');
  await desk.click('#list [data-card="P-3"]');
  await desk.waitForSelector("#detail .shead");
  await openFeedback(desk);
  assert.doesNotMatch(await desk.textContent(".fb-pop"), /GitHub|pull request/);
}));

test("simple mode: a guest's review is Comment only, Submit feedback only once something of theirs waits", (t) => open(t, REVIEW_DESK({ ...HEAD_ME, role: "guest", can: { comment: true } }, [prChange]), async (desk) => {
  await desk.waitForSelector('#list [data-card="P-3"]');
  await desk.click('#list [data-card="P-3"]');
  await desk.waitForSelector("#detail .rbox");
  assert.equal(await desk.locator("#detail [data-fb]").count(), 0, "no verdict in the head");
  await desk.fill("#detail .rbox textarea", "Hm.");
  await desk.click("#detail .rbox [data-draft-add]");
  await desk.waitForSelector('#detail [data-fb="head"]');
  assert.equal(await desk.getAttribute('#detail [data-fb="head"]', "data-v"), "c");
  await openFeedback(desk);
  assert.deepEqual(await verdicts(desk), ["comment"]);
}));

test("simple mode: a spec draft that cannot go by itself is Open with Send to developers", (t) => open(t, HEAD_DESK(HEAD_ME, [slackDraft]), async (desk) => {
  await desk.waitForSelector('#list [data-card="R-6"]');
  await desk.click('#list [data-card="R-6"]');
  await desk.waitForSelector("#detail .shead");
  assert.match(await desk.textContent("#detail .sh-line .spill"), /Spec ready/, "in Design review, its pill naming where the spec stands");
  assert.deepEqual(await shActs(desk), ["Send to developers"], "approved: nothing but comments to send, and none waits");
}));

test("simple mode heads a change with its pull request, Approve and Turn into a design request", (t) => open(t, HEAD_DESK(HEAD_ME, [prChange]), async (desk) => {
  await desk.waitForSelector('#list [data-card="P-3"]');
  await desk.click('#list [data-card="P-3"]');
  await desk.waitForSelector("#detail .shead");
  assert.match(await desk.textContent("#detail .sh-pr"), /#812 Draft/);
  assert.equal(await desk.getAttribute("#detail .sh-pr", "href"), "https://github.com/o/r/pull/812");
  assert.match(await desk.textContent("#detail .sh-line"), /dana-dev/);
  assert.deepEqual(await shActs(desk), ["Submit feedback"], "Request changes and Approve, which marks it handled, are in Submit feedback");
  assert.deepEqual(await desk.$$eval("#detail .sh-more .menu > *", (xs) => xs.map((x) => x.textContent.trim())), ["Turn into a design request", "Open on GitHub ↗"]);
  await openFeedback(desk);
  await desk.click(".fb-pop [data-fb-send]");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/cards/P-3/handled"));
}));

// Simple mode's page under the head (docs/desk-page.md → Simple mode): a short lead, the designs,
// what Design Desk found, the long reads folded, then the comments in threads.
const talked = { ...drawn, id: "R-7", title: "Talked about", request: { problem: "First paragraph.\n\nSecond paragraph." },
  conflicts: [{ decision: "D-3", status: "active", text: "One primary button per screen.", why: "Two primaries." }],
  impact: { concept: "the limit", places: [{ where: "Usage", kind: "screen", how: "Shows the same limit." }] },
  threads: [
    { id: "T-1", kind: "comment", state: "open", may: { reply: true, resolve: true }, messages: [{ by: { email: "pat.lee@example.com", role: "designer" }, at: "2026-11-18T09:00:00Z", text: "Bigger?" },
      { by: { agent: true }, at: "2026-11-18T09:10:00Z", text: "It follows D-3." }] },
    { id: "T-2", kind: "comment", state: "resolved", resolved: { by: { email: "d@example.com" }, at: "2026-11-18T10:00:00Z" }, may: { reply: true, resolve: true },
      messages: [{ by: { email: "dana@example.com", name: "Dana Kim", role: "developer" }, at: "2026-11-18T08:00:00Z", text: "Title a bit smaller?" }] },
    { id: "T-3", kind: "comment", state: "open", anchor: { variant: "v1", label: "Title" }, may: { reply: true, resolve: true }, messages: [{ by: { email: "pat.lee@example.com", role: "designer" }, at: "2026-11-18T07:00:00Z", text: "Warmer title?" }] }] };

test("simple mode's request page with no summary: the request in full, designs, what Design Desk found, folds, then threaded comments", (t) => open(t, HEAD_DESK(HEAD_ME, [talked, drawn]), async (desk) => {
  await desk.waitForSelector('#list [data-card="R-7"]');
  await desk.click('#list [data-card="R-7"]');
  await desk.waitForSelector("#detail .sthreads");
  const order = await desk.$$eval("#detail .slead, #detail .vtabs, #detail details.fold.big:not(.vpanel details), #detail .sthreads", (xs) => xs.map((x) => x.className.split(" ")[0] === "fold" ? x.querySelector("summary h3").textContent.trim() : x.className.split(" ").find((k) => ["slead", "vtabs", "sthreads"].includes(k))));
  assert.deepEqual(order, ["vtabs", "What Design Desk found", "Where else this shows up", "sthreads"], "no summary yet: no lead and no Original request; what Design Desk found is the first fold");
  assert.match(await desk.textContent("#detail .sfull"), /First paragraph\.[\s\S]*Second paragraph\./, "the request in full leads instead, open");
  // What Design Desk found: a fold, its answer in its head, open while there is something to check.
  assert.equal(await desk.locator("#detail details.sfound.sfold[open]").count(), 1, "open: it goes against a decision");
  assert.equal((await desk.textContent("#detail details.sfound > summary .sf-say")).trim(), "1 thing to check");
  assert.equal(await desk.getAttribute("#detail details.sfound > summary .sf-say", "data-k"), "warn");
  assert.match(await desk.textContent("#detail .sfound .section"), /Goes against D-3/);
  assert.equal(await desk.locator("#detail .votes .vote").count(), 0, "no vote pills in simple mode, not even as counts");
  assert.equal(await desk.locator("#detail .rbox").count(), 0, "no comment box under the designs: the workspace, an element and Submit feedback take comments");
  // Comments: their count, oldest first, the resolved one where it falls; the moves are words.
  assert.match(await desk.textContent("#detail .sthreads > h3"), /^Comments\s*3$/);
  assert.deepEqual(await desk.$$eval("#detail .sthreads > .sthread", (xs) => xs.map((x) => x.id)), ["th-T-3", "th-T-2", "th-T-1"], "oldest first, the newest above the box");
  assert.deepEqual(await desk.locator("#th-T-1 .sacts button").allTextContents(), ["Reply", "Resolve"], "Reply and Resolve, as words");
  assert.equal(await desk.locator("#th-T-1 .sreply").isHidden(), true, "the reply box waits for Reply");
  await desk.click("#th-T-1 [data-reply-open]");
  assert.equal(await desk.evaluate(() => document.activeElement?.dataset.reply), "T-1", "Reply opens the box, the cursor in it");
  assert.equal(await desk.locator("#th-T-1 [data-reply-open]").isHidden(), true);
  await desk.click("#th-T-1 [data-reply-close]");
  assert.equal(await desk.locator("#th-T-1 .sreply").isHidden(), true, "Cancel folds it away");
  // One box at a time: Reply on another conversation folds the one open before.
  await desk.click("#th-T-1 [data-reply-open]");
  await desk.click("#th-T-3 [data-reply-open]");
  assert.equal(await desk.locator("#detail .sreply:visible").count(), 1, "one reply box open");
  assert.equal(await desk.locator("#th-T-1 [data-reply-open]").isVisible(), true, "the first conversation's Reply is back");
  // What is typed in the open box stays through a redraw (Submit feedback's panel redraws the page).
  await desk.fill("#th-T-3 [data-reply]", "Warmer, yes.");
  await desk.click('#detail [data-fb="head"]');
  await desk.waitForSelector(".fb-pop");
  assert.equal(await desk.inputValue("#th-T-3 [data-reply]"), "Warmer, yes.", "the reply's words survive the redraw");
  assert.equal(await desk.locator("#th-T-3 .sreply").isVisible(), true, "and its box stays open");
  await desk.keyboard.press("Escape");
  assert.match(await desk.textContent("#th-T-1 .smsg:not(.re) .who"), /pat\.lee[\s\S]*designer/i, "who by name (the part before the @) and role");
  assert.equal(await desk.locator("#th-T-1 .sreplies > .smsg.re").count(), 1, "a reply hangs under the first message, on its line");
  assert.equal(await desk.locator('#th-T-1 .smsg.re[data-k="agent"]').count(), 1, "Design Desk's reply is told apart");
  assert.equal(await desk.locator('#th-T-1 .smsg:not(.re)[data-k]').count(), 0, "someone else's message is on no tint");
  assert.doesNotMatch(await desk.textContent("#th-T-2 .smsg .who"), /developer/i, "only a designer's role is named");
  assert.equal(await desk.locator("#th-T-1 .smsg.re .sav.mk-on-ink svg.dd-mark").count(), 1, "Design Desk's avatar is its mark (#215)");
  assert.doesNotMatch(await desk.textContent("#th-T-1 .smsg.re .sav"), /\S/, "never letters");
  assert.equal(await desk.locator("#th-T-3 [data-work-in]").count(), 1, "a comment on a design can be worked in");
  assert.match(await desk.textContent("#th-T-3 .sjump"), /Option 1: Calm · Title/, "its option and part, a jump to them");
  assert.equal(await desk.locator("#th-T-1 [data-work-in]").count(), 0, "one on no design cannot");
  assert.equal(await desk.locator("#th-T-2[open]").count(), 0, "a resolved thread is one line");
  assert.match(await desk.textContent("#th-T-2 summary"), /Dana Kim: Title a bit smaller\?[\s\S]*Resolved by you/);
  await desk.click("#th-T-2 summary");
  assert.equal(await desk.locator("#th-T-2[open]").count(), 1, "and opens on a click");
}));

test("in full mode Design Desk's messages carry its mark, people's none", (t) => open(t, HEAD_DESK({ ...HEAD_ME, simple: false }, [talked, drawn]), async (desk) => {
  await desk.waitForSelector('#list [data-card="R-7"]');
  await desk.click('#list [data-card="R-7"]');
  await desk.waitForSelector("#th-T-1", { state: "attached" });
  assert.equal(await desk.locator("#th-T-1 .msg.agent .who .msg-av.mk-on-ink svg.dd-mark").count(), 1, "the agent's message opens with the mark");
  assert.equal(await desk.locator("#th-T-1 .msg:not(.agent) .msg-av").count(), 0, "a person's message keeps its name alone");
}));

// Design Desk's mark (#215): one drawing, desk/brand/build.mjs, wherever it stands.
test("the mark on the page is desk/brand/mark.svg, and the spark is Draw options' icon outside it", async () => {
  const brand = await import("../brand/build.mjs");
  const brandFile = (name) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "brand", name), "utf8");
  assert.equal(brandFile("mark.svg"), brand.MARK_SVG, "desk/brand/mark.svg is stale: run node desk/brand/build.mjs");
  const head = page.match(/<template id="dd-mark">(<svg class="dd-mark"[\s\S]*?<\/svg>)<\/template>/);
  assert.ok(head, "the page keeps the mark in a template");
  assert.equal(head[1], brand.MARK_INLINE, "its copy is build.mjs's");
  assert.doesNotMatch(page, /<a class="brand"/, "the head carries no mark");
  assert.ok(head[1].includes(`d="${brand.D_PATH}"`) && brand.MARK_SVG.includes(`d="${brand.D_PATH}"`), "the same DD and spark as mark.svg");
  assert.equal(page.match(/<svg class="dd-mark"/g).length, 1, "one inline copy; the script reuses it");
  assert.ok(page.includes(`<link rel="icon" href="${brand.FAVICON_HREF}" />`), "the favicon is the mark");
  // The review bar's and the walkthrough's credits carry the mark in fixed colours: the same drawing.
  for (const chrome of ["review-bar.html", "tour.html"]) {
    const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "toolkit", "chrome", chrome), "utf8");
    assert.ok(html.includes(`d="${brand.D_PATH}"`) && html.includes(`fill="${brand.COLORS.light.disc}"`), `toolkit/chrome/${chrome}'s credit is build.mjs's mark`);
  }
  assert.match(page, /\.dd-spin \{[^}]*color: var\(--mk-disc\)/, "the spinner is the DD pair in the mark's colour");
  assert.deepEqual([...page.matchAll(/["']spark["']|ICON_PATH\.spark/g)].map((m) => m[0]), ['"spark"'], "the Desk's spark icon only for Draw options (BTN_ICON explore); the mark's own is drawn in it");
  assert.doesNotMatch(page, /data-r="agent">DD</, "no letters stand for Design Desk");
});

// Who asked, a short summary first, and the request as asked folded under it (docs/desk-page.md →
// Simple mode): a request from Slack written in Czech, with Design Desk's English and its gist.
const czech = { ...drawn, id: "R-8", title: "Prázdný seznam providerů u nového agenta", origin: { channel: "slack", email: "sam@example.com" },
  request: { problem: "Nový agent ukáže prázdnou stránku." },
  translation: { lang: "cs", title: "Empty provider list for a new agent that has no provider turned on yet", problem: "A new agent shows an empty page." },
  gist: "A new agent has no providers. Its Providers page is empty. The design adds a short text and a button." };

test("a simple mode row says who asked and where from, in the date's words, and its title in English", (t) => open(t, HEAD_DESK(HEAD_ME, [czech, drawn, prChange]), async (desk) => {
  await desk.waitForSelector('#list [data-card="R-8"]');
  const row = (id) => desk.$eval(`#list [data-card="${id}"]`, (b) => {
    const by = b.querySelector(".sby"), w = b.querySelector(".when"), font = (x) => { const s = getComputedStyle(x); return [s.fontFamily, s.fontSize, s.fontWeight, s.color].join(); };
    return { title: b.querySelector(".t").textContent, by: by?.textContent || "", same: Boolean(by) && font(by) === font(w), links: by ? by.querySelectorAll("a, button, svg").length : 0 };
  });
  const slack = await row("R-8"), here = await row("R-5"), change = await row("P-3");
  assert.equal(slack.title, czech.translation.title, "Design Desk's English title");
  assert.equal(slack.by, "by sam, from Slack", "the person behind the Slack message, not the Desk");
  assert.equal(here.by, "by jana.novak", "filed on the Desk: the name alone, never a whole address");
  assert.equal(change.by, "by dana-dev", "a change: its pull request's author");
  assert.ok(slack.same && here.same && change.same, "in the date's font, size and grey");
  assert.equal(slack.links + here.links + change.links, 0, "only words: no link, no icon");
  const column = await desk.$$eval("#list .srow .open", (os) => os.every((o) => { const r = (x) => x.getBoundingClientRect(), p = o.querySelector(":scope > .spill"), l = o.querySelector(".sline"), t = o.querySelector(".t");
    return p && r(p).left >= Math.max(r(l).right, r(t).right) - 1 && r(p).top >= r(t).top - 1 && r(p).bottom <= r(l).bottom + 1; }));
  assert.ok(column, "the pill keeps a column of its own on the right, beside the title and its line");
}));

test("simple mode's head keeps the English title on one line with an ellipsis and a bigger pill; the page leads with the gist, the request as asked folded with its language", (t) => open(t, HEAD_DESK(HEAD_ME, [czech, drawn]), async (desk) => {
  await desk.setViewportSize({ width: 1000, height: 800 });
  await desk.waitForSelector('#list [data-card="R-8"]');
  await desk.click('#list [data-card="R-8"]');
  await desk.waitForSelector("#detail .shead .sh-t");
  const head = await desk.$eval("#detail .shead", (h) => {
    const t = h.querySelector(".sh-t"), h2 = h.querySelector("h2"), r = (x) => x.getBoundingClientRect();
    return { text: t.textContent, tip: t.title || t.dataset.tip, cut: t.scrollWidth > t.clientWidth && getComputedStyle(t).textOverflow === "ellipsis",
      oneLine: r(h2).height < 2 * parseFloat(getComputedStyle(h2).fontSize) * 1.2, numNear: r(h2.querySelector(".num")).left - r(t).right < 10,
      line: h.querySelector(".sh-line").textContent, lineWide: r(h.querySelector(".sh-line")).right > r(h.querySelector(".sh-acts")).left,
      pill: parseFloat(getComputedStyle(h.querySelector(".spill")).fontSize) };
  });
  const rowPill = await desk.$eval('#list [data-card="R-8"] .spill', (p) => parseFloat(getComputedStyle(p).fontSize));
  assert.equal(head.text, czech.translation.title, "the title in English");
  assert.ok(head.cut && head.oneLine, "on one line, cut with an ellipsis");
  assert.equal(head.tip, czech.translation.title, "its full words on hover");
  assert.ok(head.numNear, "the number close after the title");
  assert.match(head.line, /by sam, from Slack/);
  assert.ok(head.lineWide, "the state's line runs under the buttons, across the whole width");
  assert.ok(head.pill > rowPill, "the head's pill is larger than a row's");
  assert.equal((await desk.textContent("#detail .slead")).trim(), czech.gist, "the gist leads");
  assert.equal(await desk.locator("#detail details.sorig[open]").count(), 0, "the request as asked is folded");
  const summary = await desk.textContent("#detail details.sorig > summary");
  assert.match(summary, /Original request\s*From Slack/, "where it came from");
  assert.doesNotMatch(summary, /sam/, "no name: the head has it");
  await desk.click("#detail details.sorig > summary");
  assert.match(await desk.textContent("#detail .tr-bar"), /Written in Czech\s*Show in English/);
  assert.match(await desk.textContent("#detail .so-body"), /Nový agent ukáže prázdnou stránku\./, "in their own words first");
  await desk.click("#detail .tr-btn");
  await desk.waitForSelector('#detail .tr-btn[aria-pressed="true"]');
  assert.equal(await desk.locator("#detail details.sorig[open]").count(), 1, "the button leaves the fold open");
  assert.match(await desk.textContent("#detail .tr-bar"), /Translated from Czech by Design Desk\s*Show original/);
  assert.match(await desk.textContent("#detail .so-body"), /A new agent shows an empty page\./);
}));

test("simple mode's words keep one readable width on a wide screen, every fold and the comments alike; the designs take the whole width", (t) => open(t, HEAD_DESK(HEAD_ME, [{ ...czech, impact: talked.impact }, drawn]), async (desk) => {
  await desk.setViewportSize({ width: 2000, height: 900 });
  await desk.waitForSelector('#list [data-card="R-8"]');
  await desk.click('#list [data-card="R-8"]');
  await desk.waitForSelector("#detail .slead");
  const w = (sel) => desk.$eval(sel, (x) => x.getBoundingClientRect().width);
  for (const sel of ["#detail .slead", "#detail details.sorig", "#detail .sfound", "#detail .sthreads"]) assert.ok(await w(sel) <= 800, `${sel} keeps to 800 px`);
  const folds = await desk.$$eval("#detail details.fold.big:not(.vpanel details)", (xs) => xs.map((x) => [x.querySelector("summary h3").textContent.trim(), Math.round(x.getBoundingClientRect().width)]));
  assert.ok(folds.some(([t]) => t === "Where else this shows up"), "the impact's folds are there");
  assert.deepEqual(folds.map(([, x]) => x), folds.map(() => 800), `every fold is as wide as the others: ${JSON.stringify(folds)}`);
  assert.ok(await w("#detail .vtabs") > 900, "the designs are wider");
}));

test("simple mode's change page: lead, the changes, what to look at, comments; Nothing to flag without findings", (t) => open(t, HEAD_DESK(HEAD_ME, [prChange, { ...prChange, id: "P-4", title: "Quiet", attention: { level: "fyi", reasons: [] }, source: { ...prChange.source, draft: false } }]), async (desk) => {
  await desk.waitForSelector('#list [data-card="P-3"]');
  await desk.click('#list [data-card="P-3"]');
  await desk.waitForSelector("#detail .sfound");
  assert.match(await desk.textContent("#detail .sfound"), /What to look at[\s\S]*New/);
  assert.equal(await desk.locator("#detail .sthreads").count(), 1);
  await desk.evaluate(() => { location.hash = "#P-4"; });
  await desk.waitForFunction(() => /Quiet/.test(document.querySelector("#detail .shead h2")?.textContent || ""));
  assert.match(await desk.textContent("#detail .sfound"), /Nothing to flag/);
}));

// What Design Desk found counts what its body shows, and nothing it does not.
test("simple mode: What Design Desk found counts the check holding a pull request, and never a decision on an option that is gone", (t) => open(t, HEAD_DESK(HEAD_ME, [
  { ...prChange, id: "P-5", title: "Held", attention: { level: "fyi", reasons: [] }, ci: { state: "failing" } },
  { ...drawn, id: "R-9", title: "Option gone", conflicts: [{ decision: "D-3", status: "active", variant: "v9", text: "Two primaries.", why: "One primary button per screen." }] }]), async (desk) => {
  await desk.waitForSelector("#list .row");
  await desk.evaluate(() => { location.hash = "#P-5"; });
  await desk.waitForFunction(() => /Held/.test(document.querySelector("#detail .shead h2")?.textContent || ""));
  assert.equal((await desk.textContent("#detail details.sfound > summary .sf-say")).trim(), "1 thing to check", "the check holding the pull request is one");
  assert.match(await desk.textContent("#detail details.sfound .section"), /holds the pull request/);
  assert.equal(await desk.locator("#detail details.sfound[open]").count(), 1);
  await desk.evaluate(() => { location.hash = "#R-9"; });
  await desk.waitForFunction(() => /Option gone/.test(document.querySelector("#detail .shead h2")?.textContent || ""));
  assert.equal((await desk.textContent("#detail details.sfound > summary .sf-say")).trim(), "Nothing to flag", "a decision on a removed option is not shown, so not counted");
  assert.match(await desk.textContent("#detail details.sfound .section"), /goes against no decision in force/);
}));

// The options' tabs (docs/desk-page.md → the options' tabs): one row that never scrolls sideways;
// a name cut with an ellipsis, what still does not fit folded into +n, the one shown always out.
test("simple mode: five options with long names stay in one row that never scrolls; the rest fold into +n", (t) => open(t, HEAD_DESK(HEAD_ME, [{ ...drawn, variants: [
  "Spinner in the badge, a panel on click", "A progress bar under the agent's name", "A banner across the tile while it updates", "A quiet dot, the details in its tooltip", "A full-width strip with a Continue button",
].map((name, i) => ({ id: `v${i + 1}`, name, asset: "A-1", version: 1 })) }]), async (desk) => {
  await desk.setViewportSize({ width: 1100, height: 900 });
  await desk.waitForSelector('#list [data-card="R-5"]');
  await desk.click('#list [data-card="R-5"]');
  const row = '#detail [aria-label="Design options"] .vscroll';
  await desk.waitForSelector(row);
  const fit = () => desk.$eval(row, (r) => ({ over: r.scrollWidth - r.clientWidth, shown: [...r.querySelectorAll(":scope > button[data-variant]:not([hidden])")].map((b) => b.dataset.variant), more: r.querySelector(":scope > .vmore > summary")?.textContent || "" }));
  let f = await fit();
  assert.ok(f.over <= 1, `the row does not scroll sideways (${f.over} px over)`);
  assert.equal(await desk.$eval(row, (r) => [...r.querySelectorAll(":scope > button[data-variant]:not([hidden])")].every((b) => b.scrollWidth <= b.clientWidth + 1)), true, "no tab is squeezed below its parts");
  assert.ok(f.shown.includes("v1"), "the option shown stays out");
  assert.equal(f.more, `+${5 - f.shown.length}`, "+n counts what it holds");
  assert.equal(await desk.$eval(`${row} button[data-variant="v1"] .vname`, (n) => getComputedStyle(n).textOverflow), "ellipsis", "a long name is cut with an ellipsis");
  // Picked from +n, it comes out; the row still fits.
  await desk.click(`${row} .vmore > summary`);
  const last = await desk.$eval(`${row} .vmore .menu [data-variant]:last-child`, (b) => b.dataset.variant);
  await desk.click(`${row} .vmore .menu [data-variant="${last}"]`);
  await desk.waitForFunction(([r, v]) => document.querySelector(`${r} > button[data-variant="${v}"]`)?.getAttribute("aria-pressed") === "true" && !document.querySelector(`${r} > button[data-variant="${v}"]`).hidden, [row, last]);
  f = await fit();
  assert.ok(f.over <= 1 && f.shown.includes(last));
  // A wider pane shows more of them.
  const before = f.shown.length;
  await desk.setViewportSize({ width: 2200, height: 900 });
  await desk.waitForFunction(([r, n]) => document.querySelectorAll(`${r} > button[data-variant]:not([hidden])`).length > n, [row, before]);
  assert.ok((await fit()).over <= 1);
}));

// A pull request's changes, one at a time (docs/desk-page.md → Changes): a pair, then lone screens.
const svgShot = (c) => ({ contentType: "image/svg+xml", encoding: "utf8", data: `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="4"><rect width="8" height="4" fill="${c}"/></svg>` });
const threeChanges = { ...prChange, id: "P-7", title: "Spend in the list", source: { ...prChange.source, draft: false },
  screens: [{ asset: "S-b", stage: "before", pair: "Agents list", source: "instance" }, { asset: "S-a", stage: "after", pair: "Agents list", source: "instance", marks: [{ x: 0.5, y: 0, w: 0.5, h: 0.5 }] },
    { asset: "S-d", stage: "diff", pair: "Agents list" }, { asset: "S-1", caption: "The limit dialog", source: "instance" }, { asset: "S-2", caption: "The usage page", source: "pr" }] };
const CHANGES_DESK = (me) => REVIEW_DESK(me, [threeChanges, { ...prChange, id: "P-8", title: "Nothing yet" }]).replace("const answer = path ===",
  `if (path.startsWith("/api/assets/S-")) return json(${JSON.stringify(svgShot("#36c"))});
  const answer = path ===`);
// The same pull request with a screen Design Desk found unchanged, and one it knows the change adds.
const fourScreens = { ...threeChanges, screens: [...threeChanges.screens.map((x) => (x.asset === "S-1" ? { ...x, new: true } : x)), { asset: "S-3", caption: "The settings page", source: "pr", unchanged: true }] };
// The same pull request compared with its Figma frame: each difference names the change it is on (docs/desk.md → Reviews).
const figChanges = { ...threeChanges, attention: { level: "designer", reasons: ["2 major differences from Figma."] },
  figma_check: { id: "F-1", verdict: "differs", checked: "2026-11-18T09:00:00Z", frame: { url: "https://www.figma.com/design/abc/Agents?node-id=1-2", name: "Agents" },
    differences: [{ part: "Spend label", change: "Agents list", severity: "major", what: "A slash in Figma.", figma: "$4.60 / $5.00", product: "$4.60 of $5" },
      { part: "Pill colour", change: "Agents list", severity: "minor", what: "Green in Figma.", figma: "#1f7a4d", product: "#2f5bd3" },
      { part: "Save button", change: "S-1", severity: "major", what: "Filled in Figma.", figma: "Filled", product: "" },
      { part: "Footer", severity: "minor", what: "On no change.", figma: "8px", product: "4px" },
      { part: "Old picture", change: "S-gone", severity: "major", what: "On a screenshot replaced since.", figma: "a", product: "b" }] } };
// Its drafts keep what the page sends: a difference taken (its words) or marked fine.
const FIG_DESK = (me) => CHANGES_DESK(me).replace(JSON.stringify(threeChanges), JSON.stringify(figChanges))
  .replace("drafts[id] = [...(drafts[id] || []), b.ok ?", "drafts[id] = [...(drafts[id] || []).filter((d) => !b.figma || d.figma !== b.figma), b.figma ? { id: \"d\" + posts.length, ...b, at: \"2026-11-18T10:00:00Z\" } : b.ok ?");
const FIG_ME = { ...HEAD_ME, figma: true, figma_pref: true };
test("differences from Figma wait on their changes for whoever may mark them handled: taken as they are or in one's own words, or marked fine", (t) => open(t, FIG_DESK(FIG_ME), async (desk) => {
  await desk.waitForSelector("#list");
  await desk.evaluate(() => { location.hash = "#P-7"; });
  await desk.waitForSelector("#detail .chg-tiles");
  assert.deepEqual(await desk.locator("#detail .chg-tiles .fig-chip").allTextContents(), ["2 from Figma", "1 from Figma"], "each change counts what is still to decide on it");
  await desk.click('#detail [data-chg-open="Agents list"]');
  await desk.waitForSelector("#element-dialog[open] .figprop");
  assert.equal(await desk.locator("#element-dialog .figprop .fp-r").count(), 2, "only this change's differences");
  assert.match(await desk.textContent("#element-dialog .figprop"), /2 differences from Figma[\s\S]*2 to decide[\s\S]*Spend label[\s\S]*\$4\.60 \/ \$5\.00[\s\S]*\$4\.60 of \$5/);
  await desk.click('#element-dialog [data-fig-take="Spend label"]');
  await desk.waitForSelector("#element-dialog .fp-r.done");
  assert.deepEqual(await desk.evaluate(() => posts.filter((p) => /drafts$/.test(p.path)).at(-1).body),
    { figma: "Spend label", change: "Agents list", text: "Spend label: A slash in Figma. In Figma: $4.60 / $5.00; in the product: $4.60 of $5.", edited: false });
  assert.match(await desk.textContent("#element-dialog .fp-r.done"), /In your feedback/);
  assert.equal(await desk.locator("#element-dialog .chg-foot .dbub").count(), 0, "shown once, in its own box");
  assert.equal(await desk.locator("#element-dialog .chg-foot [data-draft-ok]").count(), 0, "a note: no Looks good beside it");
  await desk.click('#element-dialog [data-fig-fine="Pill colour"]');
  await desk.waitForSelector("#element-dialog .fp-r.fine");
  assert.deepEqual(await desk.evaluate(() => posts.filter((p) => /drafts$/.test(p.path)).at(-1).body), { figma: "Pill colour", change: "Agents list", fine: true });
  assert.match(await desk.textContent("#element-dialog .figprop .fp-top"), /All decided/);
  // The next change: in one's own words.
  await desk.click('#element-dialog [data-chg-nav="1"]');
  await desk.waitForFunction(() => document.querySelector("#element-dialog .elbar h2")?.textContent === "The limit dialog");
  await desk.click('#element-dialog [data-fig-edit="Save button"]');
  await desk.waitForSelector("#element-dialog [data-fig-text]");
  assert.equal(await desk.inputValue("#element-dialog [data-fig-text]"), "Save button: Filled in Figma. In Figma: Filled; in the product: —.", "it starts from Design Desk's words, a missing value a dash");
  await desk.fill("#element-dialog [data-fig-text]", "Fill the Save button, as in Figma.");
  await desk.click('#element-dialog [data-fig-edit-add="Save button"]');
  await desk.waitForSelector("#element-dialog .fp-r.done");
  assert.deepEqual(await desk.evaluate(() => posts.filter((p) => /drafts$/.test(p.path)).at(-1).body), { figma: "Save button", change: "S-1", text: "Fill the Save button, as in Figma.", edited: true });
  assert.match(await desk.textContent("#element-dialog .fp-r.done"), /in your words/);
  // Submit feedback: what was taken and marked fine, the quiet amber of Request changes.
  await openFeedback(desk, "dlg");
  assert.match(await desk.textContent(".fb-pop .fb-items"), /From Figma[\s\S]*Spend label: A slash[\s\S]*From Figma · fine as it is[\s\S]*Pill colour/);
  assert.equal(await desk.locator(".fb-pop .fb-fig").count(), 0, "nothing left to decide");
  const bg = await desk.evaluate(() => { const b = document.querySelector(".fb-pop [data-fb-send]"), c = document.createElement("span"); c.className = "chip warn"; document.body.append(c); const r = [b.dataset.v, getComputedStyle(b).backgroundColor, getComputedStyle(c).backgroundColor]; c.remove(); return r; });
  assert.equal(bg[0], "rc");
  assert.equal(bg[1], bg[2], "Request changes is the pale amber, not the solid one");
}));
test("differences from Figma: someone who may not mark the change handled is offered none on its changes", (t) => open(t, FIG_DESK({ ...FIG_ME, can: { ...FIG_ME.can, handle: false } }), async (desk) => {
  await desk.waitForSelector("#list");
  await desk.evaluate(() => { location.hash = "#P-7"; });
  await desk.waitForSelector("#detail .chg-tiles");
  assert.equal(await desk.locator("#detail .fig-chip").count(), 0);
  await desk.click('#detail [data-chg-open="Agents list"]');
  await desk.waitForSelector("#element-dialog[open] .cv-pair");
  assert.equal(await desk.locator("#element-dialog .figprop").count(), 0);
}));
// Feedback sent already: the taken one became a comment, the fine one left the table and the review names it.
const figSent = { ...figChanges, reviews: [{ id: "U-1", by: { email: "d@example.com", role: "designer" }, at: "2026-11-18T11:00:00Z", verdict: "request-changes", note: "", threads: ["T-1"], figma_fine: [{ part: "Pill colour", change: "Agents list" }] }],
  figma_check: { ...figChanges.figma_check, dismissed: [{ part: "Pill colour", by: { email: "d@example.com" }, at: "2026-11-18T11:00:00Z", review: "U-1" }] },
  threads: [{ id: "T-1", kind: "comment", state: "open", review: "U-1", change: "Agents list", figma: "Spend label", may: { reply: true, resolve: true }, messages: [{ by: { email: "d@example.com", role: "designer" }, at: "2026-11-18T11:00:00Z", text: "Use the slash." }] }] };
test("differences from Figma: one sent shows as sent with its comment, tagged; the review names those marked fine", (t) => open(t, FIG_DESK(FIG_ME).replace(JSON.stringify(figChanges), JSON.stringify(figSent)), async (desk) => {
  await desk.waitForSelector("#list");
  await desk.evaluate(() => { location.hash = "#P-7"; });
  await desk.waitForSelector("#detail .chg-tiles");
  assert.deepEqual(await desk.locator("#detail .chg-tiles .fig-chip").allTextContents(), ["1 from Figma"], "nothing left to decide on Agents list");
  assert.match(await desk.textContent("#detail .rvw"), /Fine as it is, from Figma: Pill colour/);
  assert.match(await desk.textContent("#detail .rvw"), /From Figma[\s\S]*Use the slash\./, "the comment carries its tag");
  await desk.click('#detail [data-chg-open="Agents list"]');
  await desk.waitForSelector("#element-dialog[open] .figprop");
  assert.equal(await desk.locator("#element-dialog .figprop .fp-r").count(), 1, "the one marked fine is off the table");
  assert.match(await desk.textContent("#element-dialog .fp-r.done"), /Sent in your feedback[\s\S]*See the comment/);
  assert.equal(await desk.getAttribute("#element-dialog .fp-r.done [data-chg-talk]", "data-chg-talk"), "T-1");
  assert.equal(await desk.locator("#element-dialog .fp-lead").count(), 0, "all decided: no line asking for a judgement");
}));
test("differences from Figma: Submit feedback names the changes with some still to decide, and sends anyway", (t) => open(t, FIG_DESK(FIG_ME), async (desk) => {
  await desk.waitForSelector("#list");
  await desk.evaluate(() => { location.hash = "#P-7"; });
  await desk.waitForSelector("#detail .chg-tiles");
  await desk.click('#detail [data-chg-open="Agents list"]');
  await desk.waitForSelector("#element-dialog[open] .figprop");
  await desk.click('#element-dialog [data-fig-take="Spend label"]');
  await desk.waitForSelector("#element-dialog .fp-r.done");
  await openFeedback(desk, "dlg");
  assert.match(await desk.textContent(".fb-pop .fb-fig"), /2 differences from Figma not taken or marked fine yet[\s\S]*Agents list · 1[\s\S]*The limit dialog · 1/);
}));

for (const simple of [true, false]) {
  test(`${simple ? "simple" : "full"} mode: a pull request's changes are tiles; one opens in the element's dialog with the cursor in its box; Add to feedback and Looks good name the change`, (t) => open(t, CHANGES_DESK({ ...HEAD_ME, simple }).replace(JSON.stringify(threeChanges), JSON.stringify(fourScreens)), async (desk) => {
    await desk.waitForSelector("#list");
    await desk.evaluate(() => { location.hash = "#P-7"; });
    await desk.waitForSelector("#detail .chg-tiles");
    assert.deepEqual(await desk.locator("#detail .chg-tiles .elname").allTextContents(), ["Agents list", "The limit dialog", "The usage page"], "a pair, then each lone screen; the unchanged one is no tile");
    assert.deepEqual(await desk.$$eval("#detail .chg-tiles .elmeta .chip:first-child", (xs) => xs.map((x) => x.textContent)), ["Changed", "New", "No picture from before"], "the elements' words");
    assert.match(await desk.textContent("#detail .chg-h"), /Changes\s*3[\s\S]*0 of 3 looked at/);
    assert.match(await desk.textContent("#detail .chg-same"), /1 more screen the pull request shows looks the same as before: The settings page/);
    assert.equal(await desk.locator("#detail .chg-tabs, #detail .cv-pair").count(), 0, "no tabs, no pictures on the page");
    await desk.click('#detail [data-chg-open="Agents list"]');
    await desk.waitForSelector("#element-dialog[open] .cv-pair");
    assert.equal(await desk.evaluate(() => document.activeElement?.closest(".chg-foot") && document.activeElement.tagName), "TEXTAREA", "the cursor waits in its box");
    assert.equal(await desk.textContent("#element-dialog .elbar h2"), "Agents list");
    assert.equal(await desk.textContent("#element-dialog .pl-v"), "1 of 3");
    assert.equal(await desk.locator('#element-dialog .elbar [data-fb="dlg"]').count(), 1, "Submit feedback in its head");
    assert.deepEqual(await desk.locator("#element-dialog .cv-lab").allTextContents(), ["Before", "After"]);
    assert.equal(await desk.locator('#element-dialog [data-zoom="S-d"]').count(), 0, "no separate What changed picture");
    assert.equal(await desk.locator("#element-dialog .outline-toggle").count(), 1, "its outline still toggles");
    assert.deepEqual(await desk.locator("#element-dialog .chg-foot .bar button").allTextContents(), ["Add to feedback", "Looks good"], "no comment for the team under a change");
    assert.match(await desk.getAttribute("#element-dialog .chg-foot [data-draft-add]", "class"), /\bprimary\b/, "Add to feedback is the primary button");
    await desk.fill("#element-dialog .chg-foot textarea", "Show the limit only when set.");
    await desk.click("#element-dialog .chg-foot [data-draft-add]");
    await desk.waitForSelector("#element-dialog .chg-foot .dbub");
    assert.deepEqual(await desk.evaluate(() => posts.find((p) => /drafts$/.test(p.path)).body), { text: "Show the limit only when set.", change: "Agents list" });
    assert.deepEqual(await desk.locator("#element-dialog .chg-foot .bar button").allTextContents(), ["Add to feedback"], "no Looks good while a note on it waits");
    await desk.click('#element-dialog [data-chg-nav="1"]');
    await desk.waitForFunction(() => document.querySelector("#element-dialog .elbar h2")?.textContent === "The limit dialog");
    assert.deepEqual(await desk.locator("#element-dialog .cv-lab").allTextContents(), ["After"], "a lone screen: after only");
    await desk.click("#element-dialog .chg-foot [data-draft-ok]");
    await desk.waitForFunction(() => document.querySelector("#element-dialog .elbar h2")?.textContent === "The usage page");
    assert.deepEqual(await desk.evaluate(() => posts.filter((p) => /drafts$/.test(p.path)).at(-1).body), { ok: true, change: "S-1" });
    await desk.click('#element-dialog [data-chg-nav="-1"]');
    await desk.waitForSelector("#element-dialog .chg-ok");
    await desk.click("#element-dialog .chg-ok [data-draft-del]");
    await desk.waitForSelector("#element-dialog .chg-foot [data-draft-ok]");
    await desk.click("#element-dialog [data-el-close]");
    // The unchanged screen opens too, with nothing to mark.
    await desk.click('#detail .chg-same [data-chg-open="S-3"]');
    await desk.waitForFunction(() => document.querySelector("#element-dialog .elbar h2")?.textContent === "The settings page");
    assert.match(await desk.textContent("#element-dialog .elbar .sub"), /Looks the same/);
    assert.equal(await desk.locator("#element-dialog [data-draft-ok]").count(), 0, "nothing to mark: no Looks good");
    assert.equal(await desk.locator("#element-dialog .pl-v").count(), 0, "no steps: it is alone");
    await desk.click("#element-dialog [data-el-close]");
    // With no screens: how they come.
    await desk.evaluate(() => { location.hash = "#P-8"; });
    await desk.waitForFunction(() => /No screenshots yet/.test(document.querySelector("#detail")?.textContent || ""));
    assert.equal(await desk.locator("#detail .chg-tiles").count(), 0);
  }));
}

// A change's picture shows whole, in its tile and in the dialog, its outlines on their spots; where it
// came from is one icon with its sentence as the tooltip, never in the caption (docs/desk-page.md → Changes).
const tallShot = { contentType: "image/svg+xml", encoding: "utf8", data: `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="1600"><rect width="200" height="1600" fill="#36c"/></svg>` };
const drawnChanges = { ...threeChanges, id: "P-9", title: "Pinned sessions",
  screens: [{ asset: "S-tb", stage: "before", pair: "Left nav", source: "rebuild", caption: "Before: the nav had no Pinned list. An AI drawing from the code before the change, not a real screen" },
    { asset: "S-ta", stage: "after", pair: "Left nav", source: "rebuild", caption: "AI rebuild from the change's code: the nav, with Pinned above Sessions.", marks: [{ x: 0, y: 0.9, w: 1, h: 0.1 }] },
    { asset: "S-t1", source: "rebuild", caption: "After: a session's menu with Pin session first. An AI drawing from the code, not a real screen" },
    { asset: "S-t2", source: "pr", caption: "The usage page" }, { asset: "S-w", source: "instance", caption: "Real screen, taken on the live product. The usage chart, a year wide." }] };
const wideShot = { contentType: "image/svg+xml", encoding: "utf8", data: `<svg xmlns="http://www.w3.org/2000/svg" width="3200" height="400"><rect width="3200" height="400" fill="#c63"/></svg>` };
const DRAWN_DESK = (me) => REVIEW_DESK(me, [drawnChanges]).replace("const answer = path ===",
  `if (path.startsWith("/api/assets/S-t")) return json(${JSON.stringify(tallShot)});
  if (path === "/api/assets/S-w") return json(${JSON.stringify(wideShot)});
  const answer = path ===`);
test("a change's tall picture shows whole in its tile and its dialog; where it came from is one icon, never in the caption", (t) => open(t, DRAWN_DESK(HEAD_ME), async (desk) => {
  await desk.setViewportSize({ width: 1400, height: 900 });
  await desk.waitForSelector("#list");
  await desk.evaluate(() => { location.hash = "#P-9"; });
  await desk.waitForSelector("#detail .chg-tiles");
  assert.deepEqual(await desk.locator("#detail .chg-tiles .elname").allTextContents(), ["Left nav", "After: a session's menu with Pin session first.", "The usage page", "The usage chart, a year wide."], "a name never says where its picture came from");
  await desk.waitForFunction(() => [...document.querySelectorAll("#detail .chg-tiles img")].every((i) => i.naturalHeight));
  assert.deepEqual(await desk.$$eval("#detail .chg-tiles img", (xs) => [...new Set(xs.map((i) => { const b = i.getBoundingClientRect(), t = i.closest(".elpic").getBoundingClientRect();
    return getComputedStyle(i).objectFit === "contain" && b.top >= t.top && b.bottom <= t.bottom && b.left >= t.left && b.right <= t.right; }))]), [true], "a tile fits its picture inside its box, tall or wide, never crops it");
  // Whole: the picture keeps its shape, inside its figure and the window, and its outline scales with it.
  const whole = () => desk.$$eval("#element-dialog .cv-col .shot", (fs) => fs.map((f) => {
    const i = f.querySelector("img").getBoundingClientRect(), b = f.getBoundingClientRect(), c = f.querySelector(".canvas")?.getBoundingClientRect(), m = f.querySelector(".mark");
    const mk = m && getComputedStyle(m), mt = m ? m.getBoundingClientRect().top + parseFloat(mk.marginTop) * -1 : null;
    const img = f.querySelector("img"), nat = img.naturalHeight / img.naturalWidth;
    // Whole: the box keeps the picture's shape, or the picture is fit inside it.
    return { whole: getComputedStyle(img).objectFit === "contain" || Math.abs(i.height / i.width - nat) < 0.1, inside: i.top >= b.top - 1 && i.bottom <= b.bottom + 1 && i.left >= b.left - 1 && i.right <= b.right + 1, fits: i.height <= innerHeight,
      canvas: c ? Math.abs(c.width - i.width) < 2 && Math.abs(c.height - i.height) < 2 : null, mark: m ? Math.round((mt - i.top) / i.height * 10) / 10 : null };
  }));
  await desk.click('#detail [data-chg-open="Left nav"]');
  await desk.waitForFunction(() => [...document.querySelectorAll("#element-dialog .cv-col img")].length === 2 && [...document.querySelectorAll("#element-dialog .cv-col img")].every((i) => i.naturalHeight));
  assert.deepEqual(await whole(), [{ whole: true, inside: true, fits: true, canvas: null, mark: null }, { whole: true, inside: true, fits: true, canvas: true, mark: 0.9 }]);
  assert.deepEqual(await desk.locator("#element-dialog .cv-col figcaption .cap").allTextContents(), ["The nav had no Pinned list.", "The nav, with Pinned above Sessions."], "no stage said twice, no source in the words");
  assert.deepEqual(await desk.$$eval("#element-dialog .cv-col .src-ico", (xs) => xs.map((x) => [x.dataset.src, x.dataset.tip || x.getAttribute("title"), x.getAttribute("aria-label")])),
    [["rebuild", "AI drawing from the code, not a real screen", "AI drawing from the code, not a real screen"], ["rebuild", "AI drawing from the code, not a real screen", "AI drawing from the code, not a real screen"]], "one icon a picture, its sentence the tooltip");
  assert.doesNotMatch(await desk.textContent("#element-dialog .cv-pair"), /not a real screen/, "the sentence is never text on the page");
  await desk.click('#element-dialog [data-chg-nav="1"]');
  await desk.waitForFunction(() => document.querySelector("#element-dialog .cv-col img")?.naturalHeight && document.querySelectorAll("#element-dialog .cv-col").length === 1);
  assert.deepEqual(await whole(), [{ whole: true, inside: true, fits: true, canvas: null, mark: null }], "a lone tall screen too");
  assert.equal(await desk.textContent("#element-dialog .cv-col figcaption .cap"), "A session's menu with Pin session first.");
  await desk.click('#element-dialog [data-chg-nav="1"]');
  await desk.waitForFunction(() => document.querySelector("#element-dialog .elbar h2")?.textContent === "The usage page");
  assert.equal(await desk.$eval("#element-dialog .src-ico", (x) => x.dataset.tip || x.title), "Screenshot from the pull request");
  assert.equal(await desk.textContent("#element-dialog .cv-col figcaption .cap"), "The usage page", "a caption that names no source stays as it is");
  await desk.click('#element-dialog [data-chg-nav="1"]');
  await desk.waitForFunction(() => document.querySelector("#element-dialog .elbar h2")?.textContent === "The usage chart, a year wide." && document.querySelector("#element-dialog .cv-col img")?.naturalHeight);
  assert.deepEqual(await whole(), [{ whole: true, inside: true, fits: true, canvas: null, mark: null }], "a wide screen too");
  assert.equal(await desk.$eval("#element-dialog .src-ico", (x) => x.dataset.tip || x.title), "Real screen, taken on the live product");
}));

// A slide's caption leaves out where its picture came from, as a change's does; its icon says it, and
// the comments on it stay on the label as stored (docs/desk-page.md → Where a picture came from).
const rawCap = "After: a session's menu with Pin session first. An AI drawing from the code, not a real screen";
const DRAWN_SLIDES = SLIDES.replace(/const cards = \[[\s\S]*?\n\];/, `const cards = ${JSON.stringify([{ id: "C-8", kind: "change", title: "Pinned sessions", source: { pr: 12 }, agenda: { status: "queued", by: { email: "d@example.com" }, at: "2026-12-01T10:00:00Z", brief: "Look." },
  screens: [{ asset: "A-9", source: "rebuild", caption: rawCap }],
  threads: [{ id: "T-1", kind: "comment", state: "open", anchor: { variant: null, asset: "A-9", selector: null, label: rawCap }, messages: [{ by: { email: "d@example.com" }, at: "2026-12-01T10:00:00Z", text: "Pin goes last." }] }] }])};`);
test("a slide's caption leaves out where its picture came from; its icon says it; its comments stay on it", (t) => open(t, DRAWN_SLIDES, async (desk) => {
  assert.notEqual(DRAWN_SLIDES, SLIDES, "the slide's card is in place");
  await desk.goto(desk.url().replace(/#.*$/, "") + "#presentation");
  await desk.reload();
  await desk.click('#detail [data-present="0"]');
  await desk.waitForSelector("#present .pcap .src-ico");
  assert.equal(await desk.textContent("#present .pcap"), "After: a session's menu with Pin session first.");
  assert.equal(await desk.$eval("#present .pcap .src-ico", (x) => x.dataset.tip || x.title), "AI drawing from the code, not a real screen");
  assert.equal(await desk.$eval("#present .pthumb", (x) => x.dataset.tip || x.title), "After: a session's menu with Pin session first.");
  assert.match(await desk.textContent("#present #pside"), /Pin goes last\./, "a comment anchored to the stored label still shows");
  assert.equal(await desk.getAttribute("#pc-text", "placeholder"), "Comment on After: a session's menu with Pin session first.…");
}));

test("a change's tile marks how far the viewer got; Looks good moves on, the last opens Submit feedback in the dialog, Approve picked", (t) => open(t, CHANGES_DESK(HEAD_ME), async (desk) => {
  const marks = () => desk.$$eval("#detail .chg-tile", (bs) => bs.map((b) => b.dataset.m || ""));
  const shown = () => desk.textContent("#element-dialog .elbar h2");
  await desk.waitForSelector("#list");
  await desk.evaluate(() => { location.hash = "#P-7"; });
  await desk.waitForSelector("#detail .chg-tiles");
  assert.deepEqual(await marks(), ["", "", ""]);
  await desk.click('#detail [data-chg-open="Agents list"]');
  await desk.waitForSelector("#element-dialog[open]");
  await desk.click("#element-dialog .chg-foot [data-draft-ok]");
  await desk.waitForFunction(() => document.querySelector("#element-dialog .elbar h2")?.textContent === "The limit dialog");
  assert.deepEqual(await marks(), ["ok", "", ""], "green, and the next change shown");
  await desk.fill("#element-dialog .chg-foot textarea", "Say the limit in words.");
  await desk.click("#element-dialog .chg-foot [data-draft-add]");
  await desk.waitForFunction(() => document.querySelectorAll('#detail .chg-tile[data-m="changes"]').length === 1);
  assert.deepEqual(await marks(), ["ok", "changes", ""], "amber with a note");
  assert.match(await desk.textContent('#element-dialog [data-fb="dlg"]'), /Submit feedback\s*1\s*1/, "the note and the mark, counted apart");
  assert.equal(await desk.getAttribute('#element-dialog [data-fb="dlg"]', "data-v"), "rc");
  // The panel, from the dialog: how far, what waits, and the change not looked at, which opens.
  await openFeedback(desk, "dlg");
  assert.match(await desk.textContent(".fb-pop .fb-prog"), /2 of 3 changes looked at[\s\S]*The usage page/);
  assert.match(await desk.textContent(".fb-pop .fb-items"), /Agents list[\s\S]*✓ Looks good[\s\S]*The limit dialog[\s\S]*Say the limit in words\./);
  await desk.click('.fb-pop .fb-left [data-chg-open="S-2"]');
  await desk.waitForFunction(() => document.querySelector("#element-dialog .elbar h2")?.textContent === "The usage page" && !document.querySelector(".fb-pop"));
  await desk.click("#element-dialog .chg-foot [data-draft-ok]");
  await desk.waitForSelector("#element-dialog .fb-pop");
  assert.equal(await picked(desk), "request-changes", "a note waits: Request changes stays picked");
  assert.match(await desk.textContent(".fb-pop .fb-prog"), /All looked at/);
  assert.match(await desk.textContent("#detail .chg-h"), /All looked at/);
  assert.equal(await shown(), "The usage page");
  await desk.click(".fb-pop [data-fb-send]");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/cards/P-7/reviews"));
  assert.equal((await desk.evaluate(() => posts.find((p) => p.path === "/api/cards/P-7/reviews").body)).verdict, "request-changes");
  await desk.waitForFunction(() => !document.querySelector("#element-dialog[open]"));
}));

test("on a narrow screen Submit feedback's panel spans it and hangs off no edge", (t) => open(t, REVIEW_DESK(HEAD_ME, [drawn]), async (desk) => {
  await desk.setViewportSize({ width: 360, height: 800 });
  await desk.evaluate(() => { location.hash = "#R-5"; });
  await desk.waitForSelector('#detail [data-fb="head"]');
  await openFeedback(desk);
  const [l, r] = await desk.$eval(".fb-pop", (p) => { const b = p.getBoundingClientRect(); return [b.left, b.right]; });
  assert.ok(l >= 0 && r <= 360, `the panel stays on the screen (${l} to ${r} of 360)`);
}));

test("the last Looks good with no note opens Submit feedback with Approve picked", (t) => open(t, CHANGES_DESK(HEAD_ME), async (desk) => {
  await desk.waitForSelector("#list");
  await desk.evaluate(() => { location.hash = "#P-7"; });
  await desk.waitForSelector("#detail .chg-tiles");
  await desk.click('#detail [data-chg-open="Agents list"]');
  for (const next of ["The limit dialog", "The usage page"]) {
    await desk.click("#element-dialog .chg-foot [data-draft-ok]");
    await desk.waitForFunction((n) => document.querySelector("#element-dialog .elbar h2")?.textContent === n, next);
  }
  await desk.click("#element-dialog .chg-foot [data-draft-ok]");
  await desk.waitForSelector("#element-dialog .fb-pop");
  assert.equal(await picked(desk), "approve");
  assert.equal(await desk.getAttribute('#element-dialog [data-fb="dlg"]', "data-v"), "ok", "green: it approves");
}));

test("sent feedback shows its Looks good; the mark holds on this version; a change the developer owes is Changes asked; a conversation about a change opens it", (t) => open(t, CHANGES_DESK(HEAD_ME).replace(JSON.stringify(threeChanges), JSON.stringify({ ...threeChanges, looks_good: ["S-1"],
  responsible: { who: "developer", review: "U-3", since: "2026-11-18T10:00:00Z" },
  reviews: [{ id: "U-3", by: { email: "d.k@example.com", name: "Dana Kim", role: "designer" }, at: "2026-11-18T10:00:00Z", verdict: "comment", note: "", threads: ["T-31"], looks_good: [{ key: "S-1", name: "The limit dialog" }] }],
  threads: [{ id: "T-31", kind: "comment", review: "U-3", change: "S-2", state: "open", may: { reply: true, resolve: true }, messages: [{ by: { email: "d.k@example.com", role: "designer" }, at: "2026-11-18T10:00:00Z", text: "Bigger numbers." }] }] })), async (desk) => {
  await desk.waitForSelector("#list");
  await desk.evaluate(() => { location.hash = "#P-7"; });
  await desk.waitForSelector("#detail .chg-tiles");
  assert.deepEqual(await desk.$$eval("#detail .chg-tile", (bs) => bs.map((b) => b.dataset.m || "")), ["", "ok", "changes"], "a sent Looks good on this version; a sent note the developer owes");
  assert.match(await desk.textContent('#detail .chg-tile[data-m="changes"] .elmeta'), /Changes asked/, "the amber state is said on the tile");
  assert.match(await desk.textContent("#detail .rvw .rv-ok"), /✓ Looks good: The limit dialog/);
  await desk.click('#detail .rvw [data-chg-open="S-2"]');
  await desk.waitForFunction(() => document.querySelector("#element-dialog .elbar h2")?.textContent === "The usage page");
  assert.match(await desk.textContent("#element-dialog .chg-foot .chg-talk"), /1 comment on this change/);
  await desk.click("#element-dialog .chg-talk");
  await desk.waitForFunction(() => !document.querySelector("#element-dialog[open]"));
}));

// Simple mode with nothing open: how many items are in each state, each box filtering the list.
test("simple mode's overview counts the items in each state, and a box filters the list to its state", (t) => open(t, DESK(SIMPLE_ME, SIMPLE_CARDS), async (desk) => {
  await desk.waitForSelector("#detail .sboxes");
  assert.deepEqual(await desk.$$eval("#detail .sbox .n", (xs) => xs.map((x) => x.textContent)), ["2", "4", "3", "5"], "Dev review, Design review, In dev, Closed");
  assert.match(await desk.textContent('#detail .sbox[data-s="proposal"]'), /1 request, 1 PR change/, "the other side's items count too");
  assert.match(await desk.textContent('#detail .sbox[data-s="open"]'), /3 requests, 1 PR change/);
  await desk.click('#detail .sbox[data-s="dev"]');
  assert.deepEqual((await rows(desk)).map(([id]) => id), ["r-spec", "r-sent", "c-review"], "In dev only");
}));

test("simple mode's head says, muted, who approved it and where it went; a bug says so; a reviewed change can be undone", (t) => open(t, HEAD_DESK(HEAD_ME, [
  { ...drawn, id: "R-8", title: "Sent one", status: "handed-off", type: "bug", request: { type: "bug", problem: "Broken." }, approved: { by: { email: "jana.novak@example.com" }, at: "2026-11-18T09:00:00Z" }, spec: { issue_url: "https://github.com/o/r/issues/123" } },
  { ...prChange, id: "P-5", status: "handled", handled: { by: { email: "d@example.com" }, at: "2026-11-18T10:00:00Z" } }]), async (desk) => {
  await desk.waitForSelector("#list");
  await desk.evaluate(() => { location.hash = "#R-8"; });
  await desk.waitForSelector("#detail .sh-after");
  assert.match(await desk.textContent("#detail .sh-after"), /Approved by jana\.novak[\s\S]*Sent to #123/);
  assert.equal(await desk.getAttribute("#detail .sh-after a", "href"), "https://github.com/o/r/issues/123");
  assert.match(await desk.textContent("#detail .sh-line"), /Bug/);
  await desk.evaluate(() => { location.hash = "#P-5"; });
  await desk.waitForFunction(() => /A new toggle row/.test(document.querySelector("#detail .shead h2")?.textContent || ""));
  assert.match(await desk.textContent("#detail .sh-after"), /Approved by you/);
  assert.equal(await desk.locator('#detail .sh-more [data-handle="0"]').count(), 1, "Undo approval under ⋯");
}));

// An approval is taken back while the spec is still on the Desk (docs/desk.md → Taking an approval back).
const specDraft = { ...drawn, id: "R-7", title: "Spec on the Desk", status: "spec", approved: { by: { email: "jana.novak@example.com", role: "designer" }, at: "2026-11-18T09:00:00Z", variant: "v1" }, spec: { review: "draft", asset: "A-2" } };
const specSent = { ...specDraft, id: "R-9", title: "Spec sent", spec: { review: "sent", asset: "A-2" } };
test("an approved request whose spec is still on the Desk goes back to feedback from ⋯; a sent one does not", (t) => open(t, HEAD_DESK(HEAD_ME, [specDraft, specSent]), async (desk) => {
  await desk.waitForSelector("#list");
  await desk.evaluate(() => { location.hash = "#R-7"; });
  await desk.waitForFunction(() => /Spec on the Desk/.test(document.querySelector("#detail .shead h2")?.textContent || ""));
  assert.equal(await desk.locator('#detail [data-fb="head"]').count(), 0, "with no note waiting the head stays calm: Back to feedback is under ⋯");
  await desk.click("#detail .sh-more > summary");
  assert.equal(await desk.locator('#detail .sh-more [data-act="take-back"] svg.ico').count(), 1, "with Reopen's undo icon, as every item of ⋯ has one");
  await desk.click('#detail .sh-more [data-act="take-back"]');
  assert.match(await desk.textContent("#confirm-dialog"), /Take the approval back\?[\s\S]*jana\.novak approved it and hears of it[\s\S]*next approval's spec starts from it/);
  await desk.click("#cf-ok");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/cards/R-7/actions"));
  assert.equal(await desk.evaluate(() => posts.find((p) => p.path === "/api/cards/R-7/actions").body.action), "take-back");
  await desk.evaluate(() => { location.hash = "#R-9"; });
  await desk.waitForFunction(() => /Spec sent/.test(document.querySelector("#detail .shead h2")?.textContent || ""));
  assert.equal(await desk.locator('#detail [data-act="take-back"]').count(), 0, "sent: only an admin's Reopen goes back");
}));

test("with a note waiting, Submit feedback on an approved request offers Request changes, which takes the approval back first", (t) => open(t, HEAD_DESK(HEAD_ME, [specDraft]).replace("path.endsWith(\"/drafts\") ? { drafts: [] }", "path.endsWith(\"/drafts\") ? { drafts: [{ id: \"d1\", text: \"The empty state is missing.\" }] }"), async (desk) => {
  await desk.waitForSelector("#list");
  await desk.evaluate(() => { location.hash = "#R-7"; });
  await desk.waitForSelector('#detail [data-fb="head"]');
  await openFeedback(desk);
  assert.ok((await verdicts(desk)).includes("request-changes"), "Request changes is offered again");
  assert.equal(await desk.getAttribute('.fb-pop [data-fb-v="request-changes"]', "aria-checked"), "true", "picked: a note waits");
  assert.match(await desk.getAttribute('.fb-pop [data-fb-v="request-changes"]', "data-tip"), /approval and its spec draft are taken back/, "and says what it does first");
}));

test("who may not approve a request is not offered to take its approval back", (t) => open(t, HEAD_DESK({ ...HEAD_ME, role: "developer", can: { comment: true, change: true, revise: true } }, [specDraft]), async (desk) => {
  await desk.waitForSelector("#list");
  await desk.evaluate(() => { location.hash = "#R-7"; });
  await desk.waitForFunction(() => /Spec on the Desk/.test(document.querySelector("#detail .shead h2")?.textContent || ""));
  assert.equal(await desk.locator('#detail [data-act="take-back"]').count(), 0, "no Back to feedback under ⋯");
  if (await desk.locator('[data-fb="head"]').count()) { await openFeedback(desk); assert.ok(!(await verdicts(desk)).includes("request-changes"), "nor Request changes"); }
}));

// A spec sent back with Ask for changes is not with developers yet: it keeps the review it was in,
// For Designers and For Developers alike, its pill saying Writing spec, and its banner says Design Desk
// rewrites it (docs/desk-page.md → The spec banner).
test("a spec sent back for changes keeps its review, not In dev", (t) => open(t, HEAD_DESK(HEAD_ME, [
  { ...drawn, id: "R-7", title: "Rewritten for design", status: "spec", approved: { by: { email: "d@example.com" }, at: "2026-11-18T09:00:00Z" }, spec: { review: "changes", asset: "A-2", asked: { by: { email: "d@example.com" }, at: "2026-11-18T10:00:00Z", note: "Bigger prices." } } },
  { ...drawn, id: "R-8", title: "Rewritten for dev", status: "spec", for: "developers", approved: { by: { email: "d@example.com" }, at: "2026-11-18T09:00:00Z" }, spec: { review: "changes", asset: "A-2" } },
  { ...drawn, id: "R-9", title: "Sent on", status: "spec", approved: { by: { email: "d@example.com" }, at: "2026-11-18T09:00:00Z" }, spec: { review: "sent", asset: "A-2" } },
  { ...drawn, id: "R-10", title: "Asked to go by itself", status: "spec", approved: { by: { email: "d@example.com" }, at: "2026-11-18T09:00:00Z", auto_send: true }, spec: { review: "changes", asset: "A-2" } }]), async (desk) => {
  await desk.waitForSelector("#list");
  const pill = async (id, title) => {
    await desk.evaluate((h) => { location.hash = h; }, `#${id}`);
    await desk.waitForFunction((x) => (document.querySelector("#detail .shead h2")?.textContent || "").includes(x), title);
    return desk.textContent("#detail .sh-line .spill");
  };
  assert.match(await pill("R-8", "Rewritten for dev"), /Writing spec/, "For Developers: still in Dev review, the pill saying where the spec stands");
  assert.equal(await desk.getAttribute("#detail .sh-line .spill", "data-s"), "writing");
  assert.match(await pill("R-9", "Sent on"), /In dev/, "only a sent spec is In dev");
  assert.match(await pill("R-10", "Asked to go by itself"), /Writing spec/, "sent back for changes, whatever its approver asked");
  assert.match(await pill("R-7", "Rewritten for design"), /Writing spec/, "For Designers: still in Design review");
  await desk.waitForSelector('#detail .spec-banner[data-s="rewriting"]');
  assert.match(await desk.textContent("#detail .spec-banner"), /Design Desk is rewriting the spec as you asked\.\s*Asked by you/);
  assert.match(await desk.textContent("#detail .sh-line .spill"), /Writing spec/);
  assert.equal(await desk.locator("#detail [data-spec-send]").count(), 0, "no send while it is rewritten");
  assert.equal(await desk.locator("#detail .spec-banner [data-spec-read]").count(), 1, "the last version still reads");
  assert.equal(await desk.locator('#detail [data-fb="head"]').count(), 0, "no Submit feedback offering Approve again: it is approved, and nothing waits to be sent");
}));

// From Approve to Send an approved request stays in its review (docs/desk-page.md → A request's state
// in the list): its pill says Writing spec, Answers needed or Spec ready, in the list as on its page,
// and it counts with its review, never with In dev, until its spec is sent.
const HANDOFF_FORM = (state = "open", id = "T-5") => [{ id, kind: "asks", step: "handoff", state, may: { reply: true }, messages: [{ by: { agent: true }, at: "2026-11-18T09:05:00Z", text: "Two things the design does not settle." }],
  questions: [{ text: "Empty state?", options: ["A line", "A picture"], suggested: "A line" }, { text: "On a phone?", options: ["Stacked", "Hidden"], suggested: "Stacked" }] }];
const APPROVED = { by: { email: "d@example.com" }, at: "2026-11-18T09:00:00Z" };
test("an approved request names where its spec stands, in its review, until it is sent", (t) => open(t, HEAD_DESK(HEAD_ME, [
  { ...drawn, id: "R-11", title: "Just approved", status: "feedback", approved: APPROVED },
  { ...drawn, id: "R-12", title: "Questions wait", status: "spec", approved: APPROVED, threads: HANDOFF_FORM() },
  { ...drawn, id: "R-13", title: "Questions for dev", status: "spec", for: "developers", approved: APPROVED, threads: HANDOFF_FORM() },
  { ...drawn, id: "R-14", title: "Writing from answers", status: "spec", approved: APPROVED, threads: HANDOFF_FORM("answered"), waiting: [{ kind: "handoff", state: "claimed", created: "2026-11-18T09:10:00Z" }] },
  { ...drawn, id: "R-15", title: "Spec to send", status: "spec", approved: APPROVED, spec: { review: "draft", asset: "A-2" } },
  { ...drawn, id: "R-16", title: "Sent to devs", status: "handed-off", approved: APPROVED, spec: { review: "sent", asset: "A-2" } }]), async (desk) => {
  await desk.evaluate(() => localStorage.setItem("desk-simFilter", JSON.stringify({ states: ["proposal", "open", "dev", "closed"], kinds: ["request", "change"] })));
  await desk.reload();
  await desk.waitForSelector('#list [data-card="R-16"]');
  const row = (id) => desk.$eval(`.row.item:has([data-card="${id}"]) .spill`, (x) => [x.dataset.s, x.textContent.trim()]);
  assert.deepEqual(await row("R-11"), ["writing", "Writing spec"], "approved, its handoff not started: Writing spec");
  assert.deepEqual(await row("R-12"), ["answers", "Answers needed"]);
  assert.deepEqual(await row("R-13"), ["answers", "Answers needed"], "For Developers too");
  assert.deepEqual(await row("R-14"), ["writing", "Writing spec"], "answered: Design Desk writes the spec");
  assert.deepEqual(await row("R-15"), ["specready", "Spec ready"]);
  assert.deepEqual(await row("R-16"), ["dev", "In dev"], "only a sent spec is In dev");
  assert.match(await desk.$eval('.row.item:has([data-card="R-12"]) .spill', (e) => e.dataset.tip || e.title), /questions before it writes the spec/);
  await desk.evaluate(() => { location.hash = "#R-12"; });
  await desk.waitForFunction(() => (document.querySelector("#detail .shead h2")?.textContent || "").includes("Questions wait"));
  assert.match(await desk.textContent("#detail .sh-line .spill"), /Answers needed/, "the head says the same");
}));

// The spec's questions, one at a time in its banner (docs/desk-page.md → The spec banner): Back and
// Next, the picks kept in the browser across a reload, a summary with a way back to each, then one
// send; Leave the rest sends what is picked. Not a second time as a form below; nothing opens by itself.
test("the spec banner asks Design Desk's questions one at a time, then sends them all", (t) => open(t, HEAD_DESK(HEAD_ME, [
  { ...drawn, id: "R-12", title: "Questions wait", status: "spec", approved: APPROVED, threads: HANDOFF_FORM("open", "T-12") },
  { ...drawn, id: "R-13", title: "Leave some", status: "spec", approved: APPROVED, threads: HANDOFF_FORM("open", "T-13").map((th) => ({ ...th, questions: [th.questions[0], { text: "On a phone?", options: ["Stacked", "Hidden"] }] })) }]), async (desk) => {
  await desk.waitForSelector("#list");
  const banner = () => desk.textContent("#detail .spec-banner");
  await desk.evaluate(() => { location.hash = "#R-12"; });
  await desk.waitForSelector('#detail .spec-banner[data-s="asks"] [data-specq-step]');
  assert.match(await banner(), /Before Design Desk writes the spec\s*Question 1 of 2[\s\S]*Two things the design does not settle\.[\s\S]*Empty state\?/);
  assert.doesNotMatch(await banner(), /On a phone\?/, "one question at a time");
  assert.equal(await desk.locator("#detail [data-specq-back]").count(), 0, "no Back on the first");
  assert.match(await desk.textContent('#detail .as-opt:has([value="A line"])'), /recommended/);
  assert.equal(await desk.locator("#detail [data-send-form]").count(), 0, "not a second time as a form below");
  assert.equal(await desk.locator("dialog[open]").count(), 0, "nothing opens by itself");
  await desk.check('#detail [data-specq-opt="T-12|0|1"]');
  await desk.fill('#detail [data-specq-note="T-12|0"]', "Big one.");
  await desk.click('#detail [data-specq-next="T-12"]');
  await desk.waitForFunction(() => /Question 2 of 2/.test(document.querySelector("#detail .spec-banner")?.textContent || ""));
  assert.match(await banner(), /On a phone\?/);
  assert.match(await desk.textContent('#detail [data-specq-next="T-12"]'), /Review your answers/);
  await desk.reload();
  await desk.waitForSelector('#detail .spec-banner[data-s="asks"] [data-specq-step]');
  assert.match(await banner(), /Question 2 of 2/, "a reload lands on the same question");
  await desk.click('#detail [data-specq-next="T-12"]');
  await desk.waitForSelector('#detail [data-specq-send="T-12"]');
  const sum = await banner();
  assert.match(sum, /Your answers, before they go[\s\S]*Empty state\?\s*A picture — Big one\.[\s\S]*On a phone\?\s*Left to Design Desk \(recommended: Stacked\)/);
  assert.match(sum, /you read it before it goes/);
  await desk.click('#detail [data-specq-goto="T-12|0"]');
  await desk.waitForFunction(() => /Question 1 of 2/.test(document.querySelector("#detail .spec-banner")?.textContent || ""));
  assert.equal(await desk.isChecked('#detail [data-specq-opt="T-12|0|1"]'), true, "the pick is kept");
  await desk.click('#detail [data-specq-next="T-12"]');
  await desk.click('#detail [data-specq-next="T-12"]');
  await desk.click('#detail [data-specq-send="T-12"]');
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/threads/T-12/answers"));
  assert.deepEqual((await desk.evaluate(() => posts.find((p) => p.path === "/api/threads/T-12/answers").body)).answers, [{ choice: "A picture", note: "Big one." }, { choice: null, note: "" }]);
  assert.equal(await desk.evaluate(() => localStorage.getItem("desk-asks-T-12")), null, "sent: the draft is gone");
  await desk.evaluate(() => { location.hash = "#R-13"; });
  await desk.waitForSelector('#detail [data-specq-step="T-13"]');
  await desk.check('#detail [data-specq-opt="T-13|0|0"]');
  await desk.click('#detail [data-specq-next="T-13"]');
  await desk.click('#detail [data-specq-next="T-13"]');
  await desk.waitForSelector('#detail [data-specq-send="T-13"]');
  assert.match(await banner(), /On a phone\?\s*Left to Design Desk\s/, "a question with no recommendation is only left to Design Desk");
  assert.doesNotMatch(await banner(), /recommended: Stacked/, "never a recommendation it does not have");
  await desk.click('#detail [data-specq-back="T-13"]');
  await desk.click('#detail [data-specq-rest="T-13"]');
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/threads/T-13/answers"));
  assert.deepEqual((await desk.evaluate(() => posts.find((p) => p.path === "/api/threads/T-13/answers").body)).answers, [{ choice: "A line", note: "" }, { choice: null, note: "" }], "the pick made, the rest left to Design Desk");
}));

// From Approve on the banner says what Design Desk does: reading the design, and maybe asking; then
// writing from the answers, saying who gave them. Questions arriving on the request open here: one toast.
test("the spec banner shows from Approve on, and one toast says when the questions arrive", (t) => open(t, HEAD_DESK(HEAD_ME, [
  { ...drawn, id: "R-11", title: "Just approved", status: "spec", approved: APPROVED, waiting: [{ kind: "handoff", state: "claimed", created: "2026-11-18T09:00:00Z", started: "2026-11-18T09:01:00Z" }] },
  { ...drawn, id: "R-14", title: "Answered elsewhere", status: "spec", approved: APPROVED, waiting: [{ kind: "handoff", state: "queued", created: "2026-11-18T09:10:00Z" }],
    threads: [{ ...HANDOFF_FORM("answered", "T-14")[0], messages: [...HANDOFF_FORM("answered", "T-14")[0].messages, { by: { email: "pat@example.com", name: "Pat Lee" }, at: "2026-11-18T09:09:00Z", text: "**Empty state?**\nA line" }] }] },
  { ...drawn, id: "R-18", title: "Approved again", status: "spec", approved: { ...APPROVED, at: "2026-11-20T09:00:00Z" }, waiting: [{ kind: "handoff", state: "queued", created: "2026-11-20T09:00:00Z" }], threads: HANDOFF_FORM("answered", "T-18") },
  { ...drawn, id: "R-19", title: "Stopped", status: "spec", approved: APPROVED }]), async (desk) => {
  await desk.waitForSelector("#list");
  await desk.evaluate(() => { localStorage.setItem("desk-asks-T-14", JSON.stringify({ step: 1, answers: [{ choice: "A picture", note: "" }] })); location.hash = "#R-14"; });
  await desk.waitForSelector('#detail .spec-banner[data-s="writing"]');
  assert.match(await desk.textContent("#detail .spec-banner"), /Design Desk is writing the spec with the answers\.\s*Answered by (Pat Lee|pat@example\.com) ·[\s\S]*It comes back here to read\./);
  assert.equal(await desk.evaluate(() => localStorage.getItem("desk-asks-T-14")), null, "answered by someone else: the picks made here are dropped");
  // Reopened and approved again: an earlier approval's answers are not this one's.
  await desk.evaluate(() => { location.hash = "#R-18"; });
  await desk.waitForFunction(() => /reading the design and may have a few questions/.test(document.querySelector("#detail .spec-banner")?.textContent || ""));
  assert.doesNotMatch(await desk.textContent("#detail .spec-banner"), /Answered by/);
  // Nothing of Design Desk's queued or at work, and no spec: it says so, with no spinner.
  await desk.evaluate(() => { location.hash = "#R-19"; });
  await desk.waitForFunction(() => /Design Desk has not written the spec yet\./.test(document.querySelector("#detail .spec-banner")?.textContent || ""));
  assert.equal(await desk.locator("#detail .spec-banner .spin").count(), 0);
  await desk.evaluate(() => { location.hash = "#R-11"; });
  await desk.waitForFunction(() => /reading the design and may have a few questions/.test(document.querySelector("#detail .spec-banner")?.textContent || ""));
  assert.equal(await desk.getAttribute("#detail .spec-banner", "data-s"), "writing");
  assert.equal(await desk.locator("#detail .spec-banner [data-spec-send], #detail .spec-banner [data-spec-read]").count(), 0, "nothing to read or send yet");
  await desk.evaluate(() => { const c = cards.find((x) => x.id === "R-11"); c.waiting = []; c.threads = [{ id: "T-11", kind: "asks", step: "handoff", state: "open", may: { reply: true }, messages: [{ by: { agent: true }, at: "2026-11-18T09:05:00Z", text: "One thing." }], questions: [{ text: "Empty state?", options: ["A line", "A picture"], suggested: "A line" }] }]; });
  await desk.waitForSelector('#detail .spec-banner[data-s="asks"]', { timeout: 15000 });
  await desk.waitForFunction(() => [...document.querySelectorAll(".toast")].some((x) => /Design Desk has 1 question before it writes the spec/.test(x.textContent)));
  assert.equal(await desk.locator("dialog[open]").count(), 0, "nothing opens by itself");
}));

// Ask for changes takes a note of any length: the dialog sets no limit, and the note goes whole.
test("Ask for changes to the spec sends a long note whole", (t) => open(t, HEAD_DESK(HEAD_ME, [
  { ...drawn, id: "R-7", title: "Spec to change", status: "spec", approved: { by: { email: "d@example.com" }, at: "2026-11-18T09:00:00Z" }, spec: { review: "draft", asset: "A-2" } }]), async (desk) => {
  await desk.waitForSelector("#list");
  await desk.evaluate(() => { location.hash = "#R-7"; });
  await desk.click("#detail .spec-banner [data-spec-changes]");
  await desk.waitForSelector("#confirm-dialog[open]");
  assert.equal(await desk.$eval("#confirm-form textarea[name=note]", (x) => x.hasAttribute("maxlength")), false, "no limit on the note");
  const long = "Make the prices bigger and the plan names bolder. ".repeat(110).trim();
  await desk.fill("#confirm-form textarea[name=note]", long);
  await desk.click("#cf-ok");
  await desk.waitForFunction(() => posts.some((x) => x.path === "/api/cards/R-7/spec"));
  assert.deepEqual(await desk.evaluate(() => posts.find((x) => x.path === "/api/cards/R-7/spec").body), { action: "changes", note: long });
}));

// The fields people write to Design Desk or the team in carry no limit (the server keeps one generous
// bound); the short records keep theirs: a decision and its why, a line for Slack.
test("no prompt field limits what a person writes", () => {
  const limited = (page.match(/<textarea\b[^>]*maxlength[^>]*>/g) || []).map((x) => `${x.match(/name="(\w+)"/)?.[1]}:${x.match(/maxlength="(\d+)"/)[1]}`);
  assert.deepEqual(limited, ["text:600", "why:1500", "note:500"], "the decision's words, its why, the Slack line");
  assert.doesNotMatch(page, /data-(reply|q-note)[^>]*maxlength/, "replies and answers have none");
  assert.match(page, /if \(noteMax\) f\.note\.maxLength = noteMax; else f\.note\.removeAttribute\("maxlength"\);/, "a dialog's note has none unless it is a short record");
});

// The head keeps to the store's rules (review of #184): an archived change opens, a draft waits
// whatever spec_review says, no send past an open question, Reopen as full mode allows it, a
// send's issue or pull request by its number, and an item's kept name.
test("simple mode's head keeps to the store's rules", (t) => open(t, HEAD_DESK({ ...HEAD_ME, spec_review: false, can: { ...HEAD_ME.can, reopen: true } }, [
  { ...prChange, id: "P-9", title: "Archived one", status: "archived", source: { ...prChange.source, draft: false, merged_at: "2026-11-01T00:00:00Z" } },
  { ...slackDraft, id: "R-9", title: "Draft, no review", origin: { channel: "slack", reporter: "Sam Lee" } },
  { ...slackDraft, id: "R-10", title: "Draft with a question", threads: [{ id: "T-9", kind: "asks", state: "open", may: { reply: true }, messages: [{ by: { agent: true }, at: "2026-11-18T09:00:00Z", text: "Which label?" }] }] },
  { ...drawn, id: "R-11", title: "Sent, built", status: "handed-off", built: { at: "2026-11-18T09:00:00Z" }, approved: { by: { email: "d@example.com" }, at: "2026-11-17T09:00:00Z" }, spec: { pr_url: "https://github.com/o/r/pull/7#issuecomment-123" } },
  { ...drawn, id: "R-12", title: "Declined", status: "declined" }]), async (desk) => {
  await desk.waitForSelector("#list");
  const go = async (id, title) => { await desk.evaluate((h) => { location.hash = h; }, `#${id}`); await desk.waitForFunction((x) => (document.querySelector("#detail .shead h2")?.textContent || "").includes(x), title); };
  await go("P-9", "Archived one");
  assert.match(await desk.textContent("#detail .sh-line .spill"), /No review needed/, "an archived change opens, Closed");
  await go("R-9", "Draft, no review");
  assert.deepEqual(await desk.$$eval("#detail .sh-acts > .btn", (xs) => xs.map((x) => x.textContent.trim())), ["Send to developers"], "a draft waits with spec_review off too");
  assert.match(await desk.textContent("#detail .sh-line"), /Sam Lee/, "the name the request keeps");
  await go("R-10", "Draft with a question");
  assert.equal(await desk.locator("#detail [data-spec-send]").count(), 0, "no send past Design Desk's open question");
  await go("R-11", "Sent, built");
  assert.match(await desk.textContent("#detail .sh-after"), /Sent to #7 /, "the pull request's number, not the comment's");
  assert.equal(await desk.locator('#detail .sh-more [data-act="reopen"]').count(), 0, "a sent request reopens for an admin alone");
  await go("R-12", "Declined");
  assert.equal(await desk.locator('#detail .sh-more [data-act="reopen"]').count(), 1, "a declined one for who may reopen");
}));

// Simple mode's private ask is its lock alone; its tooltip says the rest (docs/desk-page.md → The look).
test("simple mode's Ask privately is its lock alone, named for a screen reader and in its tooltip", (t) => open(t, HEAD_DESK({ ...HEAD_ME, can: { ...HEAD_ME.can, ask: true } }, [drawn],
  [{ id: "T-40", kind: "private", state: "answered", context: { card: "R-5", label: "R-5 Calmer limits" }, messages: [{ by: { email: "d@example.com" }, at: "2026-11-18T09:00:00Z", text: "Why?" }, { by: { agent: true }, at: "2026-11-18T09:01:00Z", text: "Because." }] }]), async (desk) => {
  await desk.waitForSelector('#list [data-card="R-5"]');
  await desk.click('#list [data-card="R-5"]');
  await desk.waitForSelector(".ask-fab.compact");
  await desk.waitForSelector(".ask-fab .ask-count");
  assert.equal(await desk.getAttribute(".ask-fab", "aria-label"), "Ask privately about this request, 2 messages so far", "its name, with its count, for a screen reader");
  assert.equal(await desk.locator(".ask-fab .ask-lbl").isHidden(), true, "only the lock");
  assert.match(await desk.getAttribute(".ask-fab", "data-tip"), /Ask Design Desk privately about R-5/, "its tooltip says what it asks about");
}));

// An option tab's number chip carries its review (desk/guidelines.html → Tabs and switchers):
// amber while changes asked for on it wait for Design Desk's next version, green once approved.
const BRIDGE_MARK = (patch) => BRIDGE_STORIES.replace('threads: [],', `threads: [], ...${JSON.stringify(patch)},`);
const MARKS = [
  ["amber where changes were asked for", { threads: [{ id: "t1", kind: "change", state: "open", anchor: { variant: "v2" }, messages: [{ by: { email: "alice@example.com" }, at: "2026-11-01T00:00:00Z", text: "Make it quieter" }] }] }, { v1: null, v2: "changes" }],
  ["none once Design Desk answered the change", { threads: [{ id: "t1", kind: "change", state: "open", anchor: { variant: "v2" }, messages: [{ by: { email: "alice@example.com" }, at: "2026-11-01T00:00:00Z", text: "Make it quieter" }, { by: { agent: true }, at: "2026-11-01T01:00:00Z", text: "Version 2 is quieter." }] }] }, { v1: null, v2: null }],
  ["green for the approved option", { status: "spec", approved: { variant: "v1", by: { email: "alice@example.com" }, at: "2026-11-01T00:00:00Z" } }, { v1: "ok", v2: null }],
  ["never amber on a declined request, which draws no new version", { status: "declined", threads: [{ id: "t1", kind: "change", state: "open", anchor: { variant: "v2" }, messages: [{ by: { email: "alice@example.com" }, at: "2026-11-01T00:00:00Z", text: "Make it quieter" }] }] }, { v1: null, v2: null }],
  ["never amber on an approved request, which draws no new version", { status: "spec", approved: { variant: "v1", by: { email: "alice@example.com" }, at: "2026-11-01T00:00:00Z" }, threads: [{ id: "t1", kind: "change", state: "open", anchor: { variant: "v2" }, messages: [{ by: { email: "alice@example.com" }, at: "2026-11-01T00:00:00Z", text: "Make it quieter" }] }] }, { v1: "ok", v2: null }],
];
for (const [label, patch, want] of MARKS) {
  test(`an option tab's chip is ${label}`, (t) => open(t, BRIDGE_MARK(patch), async (desk) => {
    await desk.click('[data-tab="requests"]');
    if (patch.status === "declined") await desk.click('[data-filter="reqFilter:closed"]');
    await desk.click('[data-card="r7"]');
    await desk.waitForSelector('#detail .utabs [data-variant="v2"]');
    for (const [v, m] of Object.entries(want))
      assert.equal(await desk.getAttribute(`#detail .utabs [data-variant="${v}"]`, "data-m"), m, `option ${v}`);
  }));
}

// The bell's For you / All is the Desk's segmented control: inside its panel, not a menu row
// stretched to the panel's width (desk/guidelines.html → Segmented control).
test("the bell's For you / All stays inside its panel", (t) => open(t, BELL, async (desk) => {
  await desk.click("#bell-btn");
  await desk.waitForSelector("#notes .filters .btn");
  const { panel, btns } = await desk.evaluate(() => ({ panel: document.querySelector("#notes").getBoundingClientRect().right,
    btns: [...document.querySelectorAll("#notes .filters .btn")].map((b) => b.getBoundingClientRect().right) }));
  assert.equal(btns.length, 2);
  for (const r of btns) assert.ok(r <= panel, `a switch ends at ${r}, past the panel's edge at ${panel}`);
}));

// Draft and Proposal in simple mode (docs/desk-page.md → Simple mode): their own states, for whom
// they can hold anything, and the stage's moves in the head.
const STAGED = [
  { id: "R-20", kind: "request", title: "My draft", status: "triage", stage: "draft", by: { email: "d@example.com" }, updated: at(25) },
  { id: "R-21", kind: "request", title: "A proposal", status: "feedback", stage: "proposal", by: { email: "pat@example.com" }, updated: at(24) },
  { id: "R-22", kind: "request", title: "Open, For Designers", status: "triage", updated: at(23) },
];
const DEV_ME = { ...SIMPLE_ME, role: "developer", can: { request: true, "stage-propose": true } };
test("simple mode: a developer starts at Draft and Dev review, a proposal in Dev review", (t) => open(t, DESK(DEV_ME, [...STAGED, ...SIMPLE_CARDS]), async (desk) => {
  await desk.waitForSelector('#list [data-card="R-20"]');
  assert.deepEqual((await rows(desk)).slice(0, 2), [["R-20", "Draft"], ["R-21", "Proposal"]], "each with its pill");
  assert.deepEqual(await ticked(desk), ["Draft", "Dev review"], "Draft and Dev review by default");
  await desk.click("details.sf > summary");
  assert.deepEqual(await desk.$$eval('[data-simf^="states:"]', (xs) => xs.map((x) => x.dataset.simf.slice(7))), ["draft", "proposal", "open", "dev", "closed"]);
  await desk.keyboard.press("Escape");
  await desk.evaluate(() => { location.hash = ""; });
  await desk.waitForSelector(".sboxes");
  assert.deepEqual(await desk.$$eval(".sbox b", (xs) => xs.map((x) => x.textContent)), ["Draft", "Dev review", "Design review", "In dev", "Closed"], "the boxes, Draft while it holds something");
}));

test("simple mode: a PM has every state and starts at all of them; a designer has no Draft and starts at Design review", async (t) => {
  await open(t, DESK({ ...SIMPLE_ME, role: "pm", can: { request: true, "stage-design": true } }, [STAGED[0], STAGED[2]]), async (desk) => {
    await desk.waitForSelector('#list [data-card="R-20"]');
    assert.deepEqual(await ticked(desk), ["Draft", "Dev review", "Design review", "In dev", "Closed"], "what a PM filed shows through to Shipped (#181)");
    await desk.click("details.sf > summary");
    assert.deepEqual(await desk.$$eval('[data-simf^="states:"]', (xs) => xs.map((x) => x.dataset.simf.slice(7))), ["draft", "proposal", "open", "dev", "closed"]);
  });
  await open(t, DESK(SIMPLE_ME, [STAGED[2]]), async (desk) => {
    await desk.evaluate(() => localStorage.setItem("desk-simFilter", JSON.stringify({ states: ["draft"], kinds: ["request", "change"] })));
    await desk.reload();
    await desk.waitForSelector('#list [data-card="R-22"]');
    assert.deepEqual(await ticked(desk), ["Design review"], "a kept state they cannot see is left out");
  });
});

const stageButtons = (desk) => desk.$$eval("#detail .sh-acts [data-stage], #detail .sh-acts [data-act=approve-dev], #detail .sh-acts [data-act=close]", (xs) => xs.map((x) => `${x.closest(".sh-more") ? "⋯ " : ""}${x.textContent.trim()}`));
for (const [who, me, card, want, dev = false] of [
  ["a developer proposes their draft", DEV_ME, STAGED[0], ["Propose", "⋯ Close…"]],
  ["a PM sends their draft to design", { ...DEV_ME, role: "pm", can: { request: true, "stage-design": true, close: true } }, STAGED[0], ["Send to design", "⋯ Close…"]],
  ["the UI dev owner sends their draft on, proposes it or approves it for developers", { ...DEV_ME, role: "ui-dev-owner", can: { request: true, "stage-propose": true, "stage-design": true, "stage-own": true } }, STAGED[0],
    ["Send to design", "⋯ Propose", "⋯ Close…"], true],
  ["the UI dev owner moves a proposal on", { ...DEV_ME, role: "ui-dev-owner", can: { request: true, "stage-propose": true, "stage-design": true, "stage-own": true } }, STAGED[1],
    ["Send to design", "⋯ Back to draft", "⋯ Close…"], true],
  ["a developer does not move another's proposal", DEV_ME, STAGED[1], []],
  // `dev`: Approve for dev is Submit feedback's approval, the UI dev owner's alone.
]) test(`simple mode's head before design: ${who}`, (t) => open(t, HEAD_DESK({ ...HEAD_ME, ...me }, [{ ...drawn, ...card, variants: drawn.variants }]), async (desk) => {
  await desk.waitForSelector("#list");
  await desk.evaluate((id) => { location.hash = `#${id}`; }, card.id);
  await desk.waitForSelector("#detail .shead");
  assert.deepEqual(await stageButtons(desk), want);
  assert.equal(await desk.locator('#detail [data-review="approve"], #detail [data-act="approve"]').count(), 0, "no Approve before design");
  if (await desk.locator('#detail [data-fb="head"]').count()) {
    await openFeedback(desk);
    assert.equal((await verdicts(desk)).includes("approve-dev"), dev, dev ? "Approve for dev in Submit feedback" : "no Approve for dev");
    assert.equal((await verdicts(desk)).includes("approve"), false);
  } else assert.equal(dev, false);
}));

test("simple mode: Propose moves a draft on at once; Send to design asks first", (t) => open(t, HEAD_DESK({ ...HEAD_ME, role: "ui-dev-owner", can: { ...HEAD_ME.can, request: true, "stage-propose": true, "stage-design": true, "stage-own": true } }, [{ ...drawn, ...STAGED[0] }]), async (desk) => {
  await desk.waitForSelector("#list");
  await desk.evaluate(() => { location.hash = "#R-20"; });
  await desk.waitForSelector('#detail [data-stage="design"]');
  await desk.click('#detail .sh-more > summary');
  await desk.click('#detail [data-stage="proposal"]');
  await desk.waitForFunction(() => window.posts.some((p) => p.path.endsWith("/stage")));
  assert.deepEqual(await desk.evaluate(() => window.posts.filter((p) => p.path.endsWith("/stage"))), [{ path: "/api/cards/R-20/stage", body: { to: "proposal" } }]);
  await desk.click('#detail [data-stage="design"]');
  await desk.waitForSelector("#confirm-dialog[open]");
  assert.match(await desk.textContent("#cf-title"), /Send it to design\?/);
  await desk.click("#cf-ok");
  await desk.waitForFunction(() => window.posts.filter((p) => p.path.endsWith("/stage")).length === 2);
  assert.deepEqual(await desk.evaluate(() => window.posts.filter((p) => p.path.endsWith("/stage")).map((p) => p.body.to)), ["proposal", "design"]);
}));

test("New request makes a draft for anyone but a designer, and says who sees it", async (t) => {
  for (const [me, word] of [[DEV_ME, "Create draft"], [{ ...SIMPLE_ME, can: { request: true } }, "Send"]]) await open(t, DESK(me, []), async (desk) => {
    await desk.click("#new-request");
    assert.equal((await desk.textContent("#request-form [data-close=send]")).trim(), word, me.role);
    // Who sees it is the split button's line under Create draft, not the hint (docs/desk-page.md → New request).
    assert.equal(/only you see it/.test(await desk.textContent("#rq-hint")), false);
    assert.equal(/only you see it/.test(await desk.textContent("#rq-start-menu")), word === "Create draft");
  });
});

// Draft and Proposal in full mode (docs/desk-page.md → A request's state in the list): the stage as
// the row's dot and the page's word, the stage's moves in the state's row, on the viewer's own tab.
test("full mode: a draft and a proposal show their stage, count as Open on the viewer's tab, and offer the stage's moves", (t) => open(t, DESK({ ...DESIGNER, role: "ui-dev-owner", can: { request: true, "stage-propose": true, "stage-design": true, "stage-own": true, vote: true } },
  [{ ...STAGED[0], for: "developers" }, { ...STAGED[1], for: "designers", status: "variants", triage: { verdict: "design", reasons: [] }, variants: [{ id: "v1", name: "Calm", asset: "A-1" }], votes: {} }]), async (desk) => {
  await desk.click('[data-filter="reqFilter:open"]');
  await desk.waitForSelector('#list [data-card="R-21"]');
  assert.deepEqual(await desk.$$eval("#list [data-card] .sdot", (xs) => xs.map((x) => [x.dataset.s, x.textContent.trim()])), [["draft", "Draft"], ["proposal", "Proposal"]], "both on the viewer's own tab, whatever their side");
  await desk.click('#list [data-card="R-21"]');
  await desk.waitForSelector("#detail .status");
  assert.match(await desk.textContent("#detail .status .s-word"), /^Proposal/);
  assert.equal(await desk.textContent('#detail .status .moves [data-stage="design"]'), "Send to design", "the first way on");
  assert.deepEqual(await desk.$$eval('#detail .status .next [data-stage], #detail .status .next [data-act="approve-dev"]', (xs) => xs.map((x) => x.textContent)), ["Approve for dev", "Back to draft"]);
  assert.equal(await desk.locator('#detail [data-act="approve"], #detail [data-act="queue"], #detail [data-size]').count(), 0, "no plain Approve, presentation or side");
}));

test("Submit feedback: one button and one panel; no Approve before design for who may not approve for dev", (t) => open(t, HEAD_DESK({ ...HEAD_ME, role: "developer", can: { ...HEAD_ME.can, approve: false, request: true, "stage-propose": true } },
  [{ ...drawn, ...STAGED[0], status: "feedback", variants: drawn.variants }]).replace("path.endsWith(\"/drafts\") ? { drafts: [] }", "path.endsWith(\"/drafts\") ? { drafts: [{ id: \"d1\", text: \"Fewer columns.\" }] }"), async (desk) => {
  await desk.waitForSelector("#list");
  await desk.evaluate(() => { location.hash = "#R-20"; });
  await desk.waitForSelector('#detail [data-fb="head"] .cnt');
  assert.equal(await desk.locator("#detail .yreview").count(), 0);
  await openFeedback(desk);
  assert.match(await desk.textContent(".fb-pop"), /Fewer columns\./);
  assert.deepEqual(await verdicts(desk), ["request-changes", "comment"], "no Approve before design");
  assert.equal((await desk.textContent(".fb-pop [data-fb-send]")).trim(), "Request changes · 1");
}));

test("a request that went to design folds what was said before it under Before design", (t) => open(t, HEAD_DESK(HEAD_ME, [{ ...drawn, opened_at: "2026-11-18T12:00:00Z", threads: [
  { id: "T-1", kind: "comment", state: "open", created: "2026-11-18T09:00:00Z", messages: [{ by: { email: "bob@example.com", role: "developer" }, at: "2026-11-18T09:00:00Z", text: "Said in the proposal." }] },
  { id: "T-2", kind: "comment", state: "open", created: "2026-11-18T13:00:00Z", messages: [{ by: { email: "jana.novak@example.com", role: "designer" }, at: "2026-11-18T13:00:00Z", text: "Said after." }] }] }]), async (desk) => {
  await desk.waitForSelector("#list");
  await desk.evaluate(() => { location.hash = "#R-5"; });
  await desk.waitForSelector("#detail .sthreads");
  assert.equal((await desk.textContent("#detail details.before-design > summary")).trim(), "Before design · 1");
  assert.equal(await desk.locator("#detail details.before-design #th-T-1").count(), 1, "the earlier one inside the fold");
  assert.equal(await desk.locator("#detail details.before-design #th-T-2").count(), 0, "the later one outside it");
  assert.equal(await desk.getAttribute("#detail details.before-design", "open"), null, "folded");
  // Simple mode runs oldest first, so Before design leads the comments (docs/desk-page.md → Simple mode).
  assert.ok(await desk.$eval("#detail details.before-design", (f) => Boolean(f.compareDocumentPosition(document.querySelector("#th-T-2")) & Node.DOCUMENT_POSITION_FOLLOWING)), "Before design comes first, above what was said after");
}));

test("Close on a draft is a plain close, for its author whatever their role, with no decision", (t) => open(t, HEAD_DESK({ ...HEAD_ME, role: "developer", can: { comment: true, request: true, "stage-propose": true } }, [{ ...drawn, ...STAGED[0], variants: drawn.variants }]), async (desk) => {
  await desk.waitForSelector("#list");
  await desk.evaluate(() => { location.hash = "#R-20"; });
  await desk.waitForSelector('#detail [data-stage="proposal"]');
  await desk.click("#detail .sh-more > summary");
  await desk.click('#detail [data-act="close"]');
  await desk.waitForSelector("#confirm-dialog[open]");
  assert.equal(await desk.textContent("#cf-title"), "Close this draft");
  assert.equal(await desk.locator("#cf-choices input").count(), 0, "no decision to record");
  await desk.click("#cf-ok");
  await desk.waitForFunction(() => window.posts.some((p) => p.path.endsWith("/actions")));
  assert.deepEqual(await desk.evaluate(() => window.posts.filter((p) => p.path.endsWith("/actions")).map((p) => p.body.action)), ["close"]);
}));

test("full mode: a draft's author reopens it once closed, whatever their role", (t) => open(t, DESK({ ...DESIGNER, role: "developer", can: { request: true, "stage-propose": true } }, [{ ...STAGED[0], status: "declined" }]), async (desk) => {
  await desk.click('[data-filter="reqFilter:closed"]');
  await desk.click('#list [data-card="R-20"]');
  await desk.waitForSelector("#detail .status");
  assert.equal(await desk.locator('#detail .status [data-act="reopen"]').count(), 1);
}));

test("simple mode: a PM sees their own request once it is a proposal, in Dev review", (t) => open(t, DESK({ ...SIMPLE_ME, role: "pm", can: { request: true, "stage-design": true } }, [{ ...STAGED[1], by: { email: "d@example.com" } }, STAGED[2]]), async (desk) => {
  await desk.waitForSelector('#list [data-card="R-21"]');
  assert.deepEqual((await rows(desk)).map(([id, pill]) => [id, pill]).find(([id]) => id === "R-21"), ["R-21", "Proposal"]);
  await desk.click("details.sf > summary");
  assert.ok((await desk.$$eval('[data-simf^="states:"]', (xs) => xs.map((x) => x.dataset.simf.slice(7)))).includes("proposal"));
}));

test("Back to draft closes the page for whoever sent it back, who sees it no more", (t) => open(t, HEAD_DESK({ ...HEAD_ME, role: "ui-dev-owner", can: { ...HEAD_ME.can, request: true, "stage-propose": true, "stage-design": true, "stage-own": true } }, [{ ...drawn, ...STAGED[1] }]), async (desk) => {
  await desk.waitForSelector("#list");
  await desk.evaluate(() => { location.hash = "#R-21"; });
  await desk.waitForSelector('#detail [data-stage="design"]');
  await desk.click("#detail .sh-more > summary");
  await desk.click('#detail [data-stage="draft"]');
  await desk.waitForFunction(() => window.posts.some((p) => p.path.endsWith("/stage")));
  await desk.waitForFunction(() => !document.querySelector("#detail .shead"));
  assert.doesNotMatch(await desk.evaluate(() => location.hash), /R-21/, "no link left to a page they cannot open");
}));

test("simple mode's filter: Only shows one state at once and keeps the kinds", (t) => open(t, DESK(DEV_ME, [...STAGED, ...SIMPLE_CARDS]), async (desk) => {
  await desk.waitForSelector('#list [data-card="R-20"]');
  await desk.click("details.sf > summary");
  await desk.click('[data-simf="kinds:change"]');
  await desk.hover('[data-simf="states:proposal"]');
  await desk.click('.sf-row:has([data-simf="states:proposal"]) .sf-only');
  assert.deepEqual(await ticked(desk), ["Dev review", "Requests"], "one state, the kind as it was");
  assert.deepEqual((await rows(desk)).map(([id]) => id), ["R-21", "r-small"], "a proposal and an open For Developers request");
}));

test("Approve for dev is Submit feedback's approval on a proposal: it asks as an approval does, then sends it For Developers; Send to design is outlined", (t) => open(t, HEAD_DESK({ ...HEAD_ME, role: "ui-dev-owner", can: { ...HEAD_ME.can, request: true, "stage-propose": true, "stage-design": true, "stage-own": true } }, [{ ...drawn, ...STAGED[1] }]), async (desk) => {
  await desk.waitForSelector("#list");
  await desk.evaluate(() => { location.hash = "#R-21"; });
  await desk.waitForSelector('#detail .sh-acts [data-stage="design"]');
  assert.deepEqual(await shActs(desk), ["Send to design", "Submit feedback"]);
  assert.equal(await desk.locator('#detail .sh-acts [data-act="approve-dev"]').count(), 0, "Approve for dev is no head button");
  assert.equal(await desk.evaluate(() => getComputedStyle(document.querySelector('#detail [data-stage="design"]')).backgroundColor === getComputedStyle(document.querySelector("#detail .sh-more > summary")).backgroundColor), true, "Send to design is outlined, as ⋯ is");
  assert.equal(await desk.locator('#detail [data-stage="design"] svg.ico').count(), 1, "with its paper plane");
  assert.equal(await desk.getAttribute('#detail [data-fb="head"]', "data-v"), "ok", "the green is the approval's");
  await openFeedback(desk);
  assert.deepEqual(await verdicts(desk), ["request-changes", "approve-dev", "comment"]);
  assert.equal(await picked(desk), "approve-dev");
  await desk.click(".fb-pop [data-fb-send]");
  await desk.waitForSelector("#confirm-dialog[open]");
  assert.equal(await desk.textContent("#cf-title"), "Approve it for developers");
  await desk.click("#cf-ok");
  await desk.waitForFunction(() => window.posts.some((p) => p.path.endsWith("/actions")));
  const sent = await desk.evaluate(() => window.posts.find((p) => p.path.endsWith("/actions")).body);
  assert.deepEqual([sent.action, sent.for_dev], ["approve", true]);
  assert.equal(await desk.evaluate(() => window.posts.some((p) => /reviews$/.test(p.path))), false, "nothing drafted: the approval alone");
}));

test("full mode: a proposal's options go to the dev team's vote with Ask for feedback; a draft's do not", async (t) => {
  const me = { ...DESIGNER, role: "ui-dev-owner", can: { request: true, revise: true, "stage-propose": true, "stage-design": true, "stage-own": true, vote: true } };
  const opts = { status: "variants", triage: { verdict: "design", reasons: [] }, variants: [{ id: "v1", name: "Calm", asset: "A-1" }], votes: {}, team_feedback: { state: "waiting" } };
  for (const [card, want] of [[{ ...STAGED[1], ...opts }, 1], [{ ...STAGED[0], ...opts }, 0]]) await open(t, DESK(me, [card]), async (desk) => {
    await desk.click('[data-filter="reqFilter:open"]');
    await desk.click(`#list [data-card="${card.id}"]`);
    await desk.waitForSelector("#detail .status");
    assert.equal(await desk.locator("#detail .status [data-team-feedback]").count(), want, card.stage);
  });
});

test("simple mode: a designer reads proposals, from a filter that starts at Design review", (t) => open(t, DESK(SIMPLE_ME, [STAGED[1], STAGED[2]]), async (desk) => {
  await desk.waitForSelector('#list [data-card="R-22"]');
  assert.deepEqual(await ticked(desk), ["Design review"], "Design review alone by default");
  assert.equal(await desk.locator('#list [data-card="R-21"]').count(), 0, "a proposal waits under Dev review");
  await desk.click("details.sf > summary");
  assert.deepEqual(await desk.$$eval('[data-simf^="states:"]', (xs) => xs.map((x) => x.dataset.simf.slice(7))), ["proposal", "open", "dev", "closed"], "Dev review to tick, no Draft");
  await desk.click('[data-simf="states:proposal"]');
  assert.equal(await desk.locator('#list [data-card="R-21"]').count(), 1);
}));

test("full mode: a proposal's vote ends with End the vote; one with no options, or still being drawn, offers no vote", async (t) => {
  const me = { ...DESIGNER, role: "ui-dev-owner", can: { request: true, revise: true, "stage-propose": true, "stage-design": true, "stage-own": true, vote: true } };
  const opts = { triage: { verdict: "design", reasons: [] }, variants: [{ id: "v1", name: "Calm", asset: "A-1" }], votes: {} };
  for (const [card, sel, want] of [
    [{ ...STAGED[1], ...opts, status: "feedback" }, "[data-end-vote]", 1],
    [{ ...STAGED[1], ...opts, variants: [], status: "variants", team_feedback: { state: "waiting" } }, "[data-team-feedback]", 0],
    [{ ...STAGED[1], ...opts, status: "variants", team_feedback: { state: "waiting" }, busy: true, waiting: [{ kind: "revise", state: "claimed", created: "2026-11-01T00:00:00Z" }] }, "[data-team-feedback]", 0],
  ]) await open(t, DESK(me, [card]), async (desk) => {
    await desk.click('[data-filter="reqFilter:open"]');
    await desk.click(`#list [data-card="${card.id}"]`);
    await desk.waitForSelector("#detail .status");
    assert.equal(await desk.locator(`#detail .status ${sel}`).count(), want, `${card.status} ${sel}`);
  });
});

// Simple mode for every role (#181; docs/desk-page.md → Simple mode). A stand-in that records what
// is posted, and answers a GitHub username as the server does.
const POSTING = (me, cards) => DESK(me, cards).replace("window.platform = { async request({ path }) {", `window.posts = [];
window.platform = { async request({ method, path, body }) {
  if (method === "POST") { posts.push({ path, body: JSON.parse(body || "{}") }); const b = JSON.parse(body || "{}");
    return { status: 200, contentType: "application/json", body: JSON.stringify(path === "/api/people/github" ? { email: b.email, login: b.login || null } : {}) }; }`);
// The two requests sent to developers, by numbers a link opens.
const SENT = [{ ...SIMPLE_CARDS.find((c) => c.id === "r-sent"), id: "R-31" }, { ...SIMPLE_CARDS.find((c) => c.id === "r-built"), id: "R-32" }];
const navTabs = (desk) => desk.$$eval("#nav [data-tab]", (xs) => xs.map((x) => x.dataset.tab));

for (const role of ["designer", "pm", "developer", "ui-dev-owner", "guest"]) test(`a ${role} with no choice of their own starts in simple mode, its menu Requests & PRs and Product`, (t) => open(t, DESK({ role, email: "x@example.com", simple: null, can: { request: role !== "guest", designs: DEVELOPERS.includes(role) } }, SIMPLE_CARDS), async (desk) => {
  await desk.waitForSelector("#nav [data-tab]");
  assert.deepEqual(await navTabs(desk), ["requests", "product"]);
  assert.equal(await desk.getAttribute("#simple", "aria-pressed"), "true");
}));

test("in simple mode Product shows in the menu, and each of its pages opens as in full mode", (t) => open(t, DESK({ ...SIMPLE_ME, role: "designer" }, SIMPLE_CARDS), async (desk) => {
  await desk.waitForSelector("#nav [data-tab]");
  assert.equal(await desk.getAttribute("#simple", "aria-pressed"), "true");
  assert.deepEqual(await navTabs(desk), ["requests", "product"], "Designs, Issues and People stay hidden");
  await desk.click('#nav [data-tab="product"]');
  await desk.waitForSelector('[data-filter="productFilter:screens"]');
  const pages = await desk.$$eval('[data-filter^="productFilter:"]', (xs) => xs.map((x) => x.dataset.filter.split(":")[1]));
  for (const k of ["screens", "elements", "decisions", "history"]) assert.ok(pages.includes(k), `${k} in Product's bar`);
  for (const k of pages) {
    await desk.click(`[data-filter="productFilter:${k}"]`);
    await desk.waitForSelector(`[data-filter="productFilter:${k}"][aria-current="page"]`);
    assert.equal(await desk.getAttribute('#nav [data-tab="product"]', "aria-current"), "true", `still on Product, on ${k}`);
  }
}));

test("an admin in simple mode keeps every page in the menu, Product's pages included", (t) => open(t, DESK({ role: "admin", email: "lead@example.com", simple: null, can: { request: true, designs: true, people: true } }, SIMPLE_CARDS), async (desk) => {
  await desk.waitForSelector("#nav [data-tab]");
  assert.equal(await desk.getAttribute("#simple", "aria-pressed"), "true", "simple mode, by default");
  assert.deepEqual(await navTabs(desk), ["requests", "designs", "issues", "product", "people"], "Requests & PRs stands for Requests and PR Changes");
  assert.match(await desk.textContent('#nav [data-tab="requests"]'), /^Requests & PRs/);
  await desk.click('#nav [data-tab="product"]');
  await desk.waitForSelector('[data-filter="productFilter:decisions"]');
  await desk.click('#nav [data-tab="people"]');
  await desk.waitForSelector("table.people");
}));

test("a PM's list starts on every state, so what they filed shows through to Shipped", (t) => open(t, DESK({ ...SIMPLE_ME, role: "pm" }, SIMPLE_CARDS), async (desk) => {
  await desk.waitForSelector('#list [data-card="r-built"]');
  await desk.click("details.sf > summary");
  assert.deepEqual(await ticked(desk), ["Draft", "Dev review", "Design review", "In dev", "Closed"]);
}));

test("Mine narrows simple mode's list to the viewer's own items, and the browser keeps it", (t) => open(t, DESK(SIMPLE_ME, SIMPLE_CARDS.map((c) => ["r-check", "c-open", "r-sent"].includes(c.id) ? { ...c, mine: true } : { ...c, mine: false })), async (desk) => {
  await desk.waitForSelector('#list [data-card="r-check"]');
  await desk.click("details.sf > summary");
  assert.equal(await desk.getAttribute('[data-simf="who:all"]', "aria-checked"), "true", "Everyone, by default");
  assert.match(await desk.textContent('[data-simf="who:mine"]'), /Mine\s*2/, "its count, in the states shown");
  const box = (k) => desk.textContent(`#detail .sbox[data-s="${k}"] .n`);
  assert.equal(await box("open"), "4", "the overview counts everyone's");
  await desk.click('[data-simf="who:mine"]');
  assert.deepEqual((await rows(desk)).map(([id]) => id), ["r-check", "c-open"]);
  assert.equal(await box("open"), "2", "and follows Mine at once");
  assert.equal(await desk.locator(".sf-btn.filtered").count(), 1, "the filter's dot says it hides something");
  assert.equal(JSON.parse(await desk.evaluate(() => localStorage.getItem("desk-simFilter"))).who, "mine");
  await desk.click('[data-simf="states:dev"]');
  assert.deepEqual((await rows(desk)).map(([id]) => id), ["r-check", "r-sent", "c-open"], "newest change first");
  await desk.click("[data-simf-reset]");
  assert.equal((await rows(desk)).length, 4, "Reset to default: everyone's again");
}));

test("a pull request a review asked changes of says 'you' to its author, by the GitHub username People keeps", (t) => open(t, DESK({ ...SIMPLE_ME, role: "developer", github: "Bob-Dev" }, [
  { id: "P-41", kind: "change", title: "Mine to fix", status: "new", responsible: { who: "developer" }, source: { kind: "pr", pr: 9, url: "https://github.com/o/r/pull/9", author: "bob-dev", merged_at: null }, updated: at(5) },
  { id: "P-42", kind: "change", title: "Theirs to fix", status: "new", responsible: { who: "developer" }, source: { kind: "pr", pr: 8, url: "https://github.com/o/r/pull/8", author: "zed", merged_at: null }, updated: at(4) }]), async (desk) => {
  await desk.evaluate(() => { location.hash = "#P-41"; });
  await desk.waitForSelector("#detail .shead .sh-resp");
  assert.match(await desk.textContent("#detail .sh-resp"), /Changes requested · you/);
  assert.match(await desk.$eval("#detail .sh-resp", (x) => x.title || x.dataset.tip || ""), /your turn/);
  await desk.evaluate(() => { location.hash = "#P-42"; });
  await desk.waitForFunction(() => /Theirs to fix/.test(document.querySelector("#detail .shead")?.textContent || ""));
  assert.match(await desk.textContent("#detail .sh-resp"), /Changes requested · developer/, "someone else's says who");
}));

test("a request In dev offers Mark as shipped under ⋯ to whoever marks designs done, and a shipped one Not shipped yet", (t) => open(t, POSTING({ ...SIMPLE_ME, role: "developer", can: { request: true, built: true } }, SENT), async (desk) => {
  await desk.evaluate(() => { location.hash = "#R-31"; });
  await desk.waitForSelector("#detail .shead");
  await desk.click("#detail details.sh-more > summary");
  assert.deepEqual(await desk.$$eval("#detail .sh-more .menu > *", (xs) => xs.map((x) => x.textContent.trim())), ["Mark as shipped"]);
  await desk.click('#detail .sh-more [data-built="1"]');
  await desk.waitForFunction(() => posts.some((p) => p.path.endsWith("/built")));
  assert.deepEqual(await desk.evaluate(() => posts.filter((p) => p.path.endsWith("/built"))), [{ path: "/api/cards/R-31/built", body: { built: true } }]);
  await desk.evaluate(() => { location.hash = "#R-32"; });
  await desk.waitForFunction(() => /Built/.test(document.querySelector("#detail .shead h2")?.textContent || ""));
  assert.equal(await desk.locator('#detail .sh-more [data-built="0"]').count(), 1, "Not shipped yet takes it back");
}));

test("a designer marks nothing shipped: Mark as shipped is not theirs", (t) => open(t, DESK(SIMPLE_ME, SENT), async (desk) => {
  await desk.evaluate(() => { location.hash = "#R-31"; });
  await desk.waitForSelector("#detail .shead");
  assert.equal(await desk.locator("#detail [data-built]").count(), 0);
}));

test("an admin sets a person's GitHub username on People; others read it", (t) => open(t, POSTING({ role: "admin", email: "lead@example.com", simple: false, can: { people: true } }, []), async (desk) => {
  await desk.click('#nav [data-tab="people"]');
  await desk.waitForSelector("table.people");
  assert.deepEqual(await desk.$$eval("table.people:first-of-type thead th", (xs) => xs.map((x) => x.textContent)), ["Email", "Role", "GitHub"]);
  await desk.fill('[data-gh-login="pat@example.com"]', "@pat-gh");
  await desk.press('[data-gh-login="pat@example.com"]', "Tab");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/people/github"));
  assert.deepEqual(await desk.evaluate(() => posts.filter((p) => p.path === "/api/people/github").map((p) => p.body)), [{ email: "pat@example.com", login: "pat-gh" }], "a leading @ is dropped");
}));

test("someone who is not an admin reads a GitHub username on People, with nothing to type", (t) => open(t, DESK({ ...DESIGNER }, []).replace(`path === "/api/people" ? ${PEOPLE}`, `path === "/api/people" ? ${JSON.stringify({ ...JSON.parse(PEOPLE), github: { "pat@example.com": "pat-gh" } })}`), async (desk) => {
  await desk.click('#nav [data-tab="people"]');
  await desk.waitForSelector("table.people");
  assert.equal(await desk.locator("[data-gh-login]").count(), 0);
  assert.match(await desk.textContent("table.people tbody"), /@pat-gh/);
}));

// New request (docs/desk-page.md → New request): simple mode asks for the words, the pictures and
// Design options; the split button sends a draft, or straight on as the author may.
const NEW_REQUEST = (me) => `<script>
window.posts = [];
window.platform = { async request({ method, path, body }) {
  if (method === "POST") { posts.push({ path, body: JSON.parse(body || "{}") });
    const b = JSON.parse(body || "{}"), stage = b.start === "proposal" ? "proposal" : b.start === "design" || ${JSON.stringify(me.role)} === "designer" ? undefined : "draft";
    return { status: 200, contentType: "application/json", body: JSON.stringify(path === "/api/requests" ? { card: { id: "r1", kind: "request", title: "New", status: "triage", stage } } : {}) }; }
  const answer = path === "/api/me" ? ${JSON.stringify(me)} : path === "/api/cards" ? { cards: [] } : path.startsWith("/api/cards/") ? { card: { id: "r1", kind: "request", title: "New", status: "triage" } }
    : path === "/api/agenda" ? { agenda: [] } : path === "/api/people" ? ${PEOPLE} : {};
  return { status: 200, contentType: "application/json", body: JSON.stringify(answer) };
} };
try { localStorage.setItem("desk-guide-seen", "1"); } catch {}
</script>`;
const ASKER = (role, simple, can = {}) => ({ role, email: "n@example.com", simple, can: { request: true, ...can } });
const ways = (desk) => desk.$$eval("#rq-start-menu [data-start]", (bs) => bs.map((b) => [b.querySelector("b").textContent, b.querySelector("small").textContent]));

test("simple mode's New request asks for the words, the pictures and Design options, 1 by default", (t) => open(t, NEW_REQUEST(ASKER("developer", true, { "stage-propose": true })), async (desk) => {
  await desk.click("#new-request");
  assert.equal(await desk.evaluate(() => document.activeElement?.name), "problem", "the words take the focus");
  for (const id of ["#type-choice", "#rq-vision", "#rq-screen", "#rq-grill", "#rq-figma", "#request-dialog input[type=range]"]) assert.equal(await desk.isVisible(id), false, id);
  assert.equal(await desk.isVisible("#rq-count-seg"), true);
  assert.deepEqual(await desk.$$eval("#rq-count-seg button", (bs) => bs.map((b) => b.textContent)), ["Just check", "1", "2", "3", "4", "5"]);
  assert.equal(await desk.textContent('#rq-count-seg [aria-pressed="true"]'), "1");
  await desk.click('#rq-count-seg [data-n="0"]');
  assert.equal(await desk.textContent("#rq-count-hint"), "Design Desk only checks what can be done; options can be drawn later.");
  await desk.click('#rq-count-seg [data-n="2"]');
  // A picture comes with a ✕ that takes it out.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64");
  await desk.setInputFiles("#rq-file", { name: "a.png", mimeType: "image/png", buffer: png });
  await desk.waitForSelector("#rq-thumbs .thumb");
  await desk.click("#rq-thumbs [data-unpic]");
  assert.equal(await desk.$$eval("#rq-thumbs .thumb", (x) => x.length), 0);

  // The split button: a draft, or a proposal, each with its line; the pick is the button's face.
  assert.equal(await desk.textContent("#rq-send"), "Create draft");
  assert.equal(await desk.isVisible("#rq-start > summary"), true);
  assert.deepEqual(await ways(desk), [["Create draft", "Private: only you see it until you send it on."], ["Create proposal", "Goes straight to the dev team for feedback; everyone on the Desk can read it."]]);
  await desk.click("#rq-start > summary");
  await desk.click('#rq-start-menu [data-start="proposal"]');
  assert.equal(await desk.textContent("#rq-send"), "Create proposal");
  assert.equal(await desk.evaluate(() => document.querySelector("#rq-start").open), false, "the pick closes the menu");
  await desk.fill("#request-dialog textarea[name=problem]", "Delete sits next to Edit.");
  await desk.press("#request-dialog textarea[name=problem]", "Control+Enter");
  await desk.waitForFunction(() => posts.some((p) => p.path === "/api/requests"));
  const sent = await desk.evaluate(() => posts.find((p) => p.path === "/api/requests").body);
  assert.deepEqual([sent.type, sent.options, sent.start, "grill" in sent && sent.grill], ["idea", 2, "proposal", false]);
  await desk.click("#new-request");
  assert.equal(await desk.textContent("#rq-send"), "Create proposal", "the last pick stays the face");
}));

test("New request's ways are the author's: Send to design for a PM, one Send for a designer, the same in full mode", async (t) => {
  await open(t, NEW_REQUEST(ASKER("pm", true, { "stage-design": true })), async (desk) => {
    await desk.click("#new-request");
    assert.deepEqual(await ways(desk), [["Create draft", "Private: only you see it until you send it on."], ["Send to design", "Goes straight to the designers; everyone on the Desk can read it."]]);
  });
  await open(t, NEW_REQUEST(ASKER("designer", true, { "stage-design": true })), async (desk) => {
    await desk.click("#new-request");
    assert.deepEqual([await desk.textContent("#rq-send"), await desk.isVisible("#rq-start > summary")], ["Send", false], "a designer's opens at once");
    await desk.fill("#request-dialog textarea[name=problem]", "Rows are too airy.");
    await desk.click("#rq-send");
    await desk.waitForFunction(() => posts.some((p) => p.path === "/api/requests"));
    assert.equal(await desk.evaluate(() => "start" in posts.find((p) => p.path === "/api/requests").body), false);
  });
  await open(t, NEW_REQUEST(ASKER("developer", false, { "stage-propose": true })), async (desk) => {
    await desk.click("#new-request");
    for (const id of ["#type-choice", "#rq-vision", "#rq-screen", "#request-dialog input[type=range]"]) assert.equal(await desk.isVisible(id), true, id);
    assert.equal(await desk.isVisible("#rq-count-seg"), false, "full mode keeps its slider");
    assert.equal(await desk.inputValue("#request-dialog input[type=range]"), "3");
    assert.equal(await desk.textContent("#rq-count-say"), "3 options");
    assert.deepEqual((await ways(desk)).map(([w]) => w), ["Create draft", "Create proposal"]);
  });
});

test("on a phone, simple mode's New request keeps every Design options button inside the dialog", (t) => open(t, NEW_REQUEST(ASKER("developer", true, { "stage-propose": true })), async (desk) => {
  for (const width of [320, 360, 375, 420, 560]) {
    await desk.setViewportSize({ width, height: 740 });
    await desk.click("#new-request");
    const box = await desk.evaluate(() => {
      const f = document.querySelector("#request-form"), r = f.getBoundingClientRect(), bs = [...document.querySelectorAll("#rq-count-seg button")].map((b) => b.getBoundingClientRect());
      // A button's words stay inside it too: Just check never runs over 1.
      const spill = [...document.querySelectorAll("#rq-count-seg button")].filter((x) => x.scrollWidth > x.clientWidth + 0.5).length;
      return { sideways: f.scrollWidth > f.clientWidth, out: bs.filter((b) => b.right > r.right + 0.5 || b.left < r.left - 0.5).length, spill };
    });
    assert.deepEqual(box, { sideways: false, out: 0, spill: 0 }, `${width} px`);
    await desk.click("#request-dialog [data-close=cancel]");
  }
}));

test("Add a design option's own pictures each come with a ✕ that takes it out", (t) => open(t, NEW_REQUEST(ASKER("designer", false)), async (desk) => {
  await desk.waitForSelector("#new-request");
  await desk.evaluate(() => document.getElementById("option-dialog").showModal());
  await desk.click('#option-dialog [data-of-mode="own"]');
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64");
  await desk.setInputFiles("#of-file", [{ name: "a.png", mimeType: "image/png", buffer: png }, { name: "b.png", mimeType: "image/png", buffer: png }]);
  await desk.waitForFunction(() => document.querySelectorAll("#of-thumbs .thumb").length === 2);
  await desk.click("#of-thumbs .thumb:first-child [data-unpic]");
  assert.equal(await desk.$$eval("#of-thumbs .thumb", (x) => x.length), 1, "one taken out, one left");
}));
