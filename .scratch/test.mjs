/* Offline structural + fold test for @local/dsh-conversation-overview.
 * Loads client.js with a stubbed module loader and React, then:
 *  1. checks zh/en dictionary key parity
 *  2. exercises apply() against a mock ctx and asserts registrations
 *  3. folds real session-log events and asserts the derived summary
 *  4. unit-checks mention/mutation/address helpers
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require_ = createRequire(import.meta.url);
const clientSource = readFileSync(new URL("../client.js", import.meta.url), "utf8");
/* the dev bundle prefixes its plugin id with @local; the published bundle does not */
const PLUGIN_ID = (/const TAB_ID = "([^"]+)"/.exec(clientSource) || [])[1]?.replace(/\/overview$/, "") ?? "dsh-conversation-overview";
const bodyKey = (name) => `${PLUGIN_ID}/${name}`;
/* the dev build defaults to the author's Viking account; the published one ships blank */
const configSource = readFileSync(new URL("../index.js", import.meta.url), "utf8");
const VIKING_ACCOUNT_DEFAULT = (/vikingAccount: z\.string\(\)\.default\("([^"]*)"\)/.exec(configSource) || [])[1] ?? "";
const VIKING_USER_DEFAULT = (/vikingUser: z\.string\(\)\.default\("([^"]*)"\)/.exec(configSource) || [])[1] ?? "";
/* self update reads the running version when the Host's version list names none */
const packageVersion = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
const clientVersion = (/const PLUGIN_VERSION = "([^"]+)"/.exec(clientSource) || [])[1];
assert.equal(clientVersion, packageVersion, "the bundle's version tag follows package.json");

/* ---- stub environment -------------------------------------------------- */
let captured = null;
const localStorageStub = (() => {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
})();
globalThis.window = {
  localStorage: localStorageStub,
  __ModuleLoader__: {
    load(registration) {
      captured = registration;
    },
  },
};
globalThis.document = undefined; // apply() guards on typeof document

let hookStates = [];
let hookIndex = 0;
/* index-only reset models a re-render of the same tree; full reset starts a fresh instance */
function resetHooks(full = false) {
  if (full) hookStates = [];
  hookIndex = 0;
}
const ReactStub = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  Component: class {},
  useMemo: () => null,
  useEffect: () => {},
  useState: (init) => {
    const i = hookIndex++;
    if (!(i in hookStates)) hookStates[i] = typeof init === "function" ? init() : init;
    return [hookStates[i], (v) => { hookStates[i] = typeof v === "function" ? v(hookStates[i]) : v; }];
  },
  useRef: (init) => ({ current: init === undefined ? null : init }),
  useCallback: (fn) => fn,
  useId: () => "stub",
  /* components read the profile config through useConfig: hand them the real store value */
  useSyncExternalStore: (_subscribe, getSnapshot) => (typeof getSnapshot === "function" ? getSnapshot() : null),
};

const jsxStub = {
  jsx: (type, props) => ({ type, props }),
  jsxs: (type, props) => ({ type, props }),
};

eval(clientSource); // registers into globalThis.window.__ModuleLoader__
const mod = captured.factory((specifier) => {
  if (specifier === "react") return ReactStub;
  if (specifier === "react/jsx-runtime") return jsxStub;
  if (specifier === "react-dom") return ReactDomStub;
  throw new Error(`unexpected require: ${specifier}`);
});

assert.deepEqual(mod.inject, ["slots", "locale", "sessions", "sidebarRight", "sidebarRightTabs", "uiSession"]);
assert.equal(typeof mod.apply, "function");
const T = mod._test;

/* ---- 1. dictionary parity --------------------------------------------- */
const zhKeys = Object.keys(T.zh).sort();
const enKeys = Object.keys(T.en).sort();
assert.deepEqual(enKeys, zhKeys, "zh/en dictionaries must share the key set");

/* ---- 2. apply() registrations + config gating --------------------------- */
const ReactDomStub = { createPortal: (node) => node };
const requireStub = (specifier) => {
  if (specifier === "react") return ReactStub;
  if (specifier === "react/jsx-runtime") return jsxStub;
  if (specifier === "react-dom") return ReactDomStub;
  throw new Error(`unexpected require: ${specifier}`);
};

function materialize(globalConfig, options = {}) {
  if (globalConfig === undefined) delete globalThis.__DSH_CONVERSATION_OVERVIEW_CONFIG__;
  else globalThis.__DSH_CONVERSATION_OVERVIEW_CONFIG__ = globalConfig;
  const instance = captured.factory(requireStub);
  instance._test.clearOverlayConfig(); // isolate scenarios from any persisted browser storage
  const registrations = [];
  const disposals = [];
  const cleanups = [];
  let dictionary = null;
  const docStub = options.doc
    ? {
        documentElement: { dataset: {} },
        querySelector: () => null,
        createElement: () => ({ dataset: {}, remove() {} }),
        head: { appendChild() {} },
        addEventListener() {},
        removeEventListener() {},
      }
    : undefined;
  const mockCtx = {
    locale: {
      register(ns, dicts) {
        dictionary = { ns, dicts };
        return () => {};
      },
      bind: () => (key) => key,
      subscribe: () => () => {},
    },
    effect(fn) {
      const dispose = fn();
      if (typeof dispose === "function") cleanups.push(dispose);
      return typeof dispose === "function" ? dispose : () => {};
    },
    inject(list, fn) {
      try {
        return Promise.resolve(fn({}));
      } catch (error) {
        return Promise.reject(error);
      }
    },
    slots: {
      inject(owner, cb) {
        const dispose = cb();
        return () => {
          disposals.push(owner);
          if (typeof dispose === "function") dispose();
        };
      },
      register(regOptions, Component) {
        registrations.push({ options: regOptions, Component });
        return () => {
          disposals.push(`register:${regOptions.name}`);
        };
      },
    },
    sidebarRightTabs: {
      register(def) {
        registrations.push({ tabType: def });
        return () => {
          disposals.push(`tabType:${def.kind}`);
        };
      },
    },
    sidebarRight: {},
    sessions: { binding: () => null, list: { getSnapshot: () => ({ byId: {} }) } },
  };
  /* the doc stub stays installed for the scenario; the next materialize replaces it */
  globalThis.document = docStub;
  instance.apply(mockCtx);
  return { instance, registrations, disposals, cleanups, docStub, dictionary: () => dictionary };
}

const findReg = (scenario, name) => scenario.registrations.find((r) => r.options && r.options.name === name);
const tabTypesOf = (scenario) => scenario.registrations.filter((r) => r.tabType).map((r) => r.tabType);
const bodiesOf = (scenario, name) => scenario.registrations.filter((r) => r.options && r.options.name === name);

/* scenario A: no boot global -> defaults, every surface registered */
const both = materialize(undefined, { doc: true });
assert.ok(both.dictionary() && both.dictionary().ns === "conversationOverview", "dictionary registered");
const view = findReg(both, "conversation.view");
assert.ok(view, "conversation.view registered");
assert.equal(view.options.id, "overview");
assert.equal(view.options.order, 5);
assert.equal(view.options.label(), "view.tab");
assert.equal(typeof view.Component, "function");
const tabTypes = tabTypesOf(both);
const tabType = tabTypes.find((d) => d.kind === "conversation-overview");
assert.ok(tabType, "sidebar tab type registered");
assert.equal(tabType.keepMounted, true);
assert.equal(tabType.guide.length, 1);
assert.equal(tabType.guide[0].id, "overview");
assert.equal(typeof tabType.guide[0].icon, "function");
assert.equal(tabType.title(), "panel.title");
const vikingType = tabTypes.find((d) => d.kind === "viking-memory");
assert.ok(vikingType, "viking tab type registered");
assert.deepEqual(vikingType.patterns, ["dsh-resource://viking-memory/**"]);
assert.equal(vikingType.priority, "builtin");
assert.equal(vikingType.canOpen("dsh-resource://viking-memory/viking%3A%2F%2Fuser%2Fa.md"), true);
assert.equal(vikingType.canOpen("dsh-resource://file/x"), false);
assert.equal(vikingType.title("dsh-resource://viking-memory/viking%3A%2F%2Fuser%2Fnotes%2Fx.md"), "x");
const paneBodies = bodiesOf(both, "sidebar.right.pane.tab");
assert.ok(paneBodies.some((b) => b.options.key === bodyKey("overview")), "overview body registered");
const vikingBody = paneBodies.find((b) => b.options.key === bodyKey("viking"));
assert.ok(vikingBody, "viking body registered");
assert.equal(typeof vikingBody.Component, "function");
/* plan workbench: its own tab type/body/chip plus the plan-review card action */
const planType = tabTypes.find((d) => d.kind === "overview-plan");
assert.ok(planType, "plan workbench tab type registered");
assert.equal(planType.id, bodyKey("plan"));
assert.deepEqual(planType.patterns, ["dsh-resource://overview-plan/**"]);
assert.equal(planType.priority, "builtin");
assert.equal(planType.multiple, true);
const planAddress = T.planWorkbenchAddress("s1|planwb|call:c1");
assert.equal(planAddress, "dsh-resource://overview-plan/s1%7Cplanwb%7Ccall%3Ac1");
assert.equal(planType.canOpen(planAddress), true);
assert.equal(planType.canOpen("dsh-resource://overview-plan/"), false);
assert.equal(planType.canOpen("dsh-resource://overview-context/x"), false);
assert.equal(planType.title(planAddress), "planWorkbench.tabTitle", "untitled workbench reads the dictionary");
const planBody = paneBodies.find((b) => b.options.key === bodyKey("plan"));
assert.ok(planBody, "plan workbench body registered");
assert.equal(typeof planBody.Component, "function");
assert.ok(
  bodiesOf(both, "sidebar.right.pane.tab.title").some((b) => b.options.key === bodyKey("plan")),
  "plan workbench tab chip registered"
);
const reviewAction = bodiesOf(both, "conversation.plan-review.actions").find((b) => b.options && b.options.id === `${PLUGIN_ID}/plan-review`);
assert.ok(reviewAction, "plan review annotation action registered");
assert.equal(reviewAction.options.order, 10, "annotation pill sits after the shipped plan-review buttons");
assert.equal(typeof reviewAction.Component, "function");
const rowConfig = findReg(both, "plugins.row.config");
assert.ok(rowConfig, "settings form registered");
assert.equal(rowConfig.options.key, "dsh-conversation-overview#conversation-overview");
assert.equal(typeof rowConfig.Component, "function");
const settingsPage = findReg(both, "settings.section");
assert.ok(settingsPage, "settings page registered");
assert.equal(settingsPage.options.id, "conversation-overview");
assert.equal(settingsPage.options.label(), "settings.nav");
assert.equal(typeof settingsPage.Component, "function");
/* self update surfaces: the detail-page badge plus our own head action */
const badge = findReg(both, "plugins.detail.badge");
assert.ok(badge, "new-version badge registered");
assert.equal(badge.options.id, "dsov-new-version");
assert.equal(badge.options.order, 100);
assert.equal(badge.options.locale, "conversationOverview", "badge reads the plugin dictionary");
assert.equal(typeof badge.Component, "function");
const detailAction = findReg(both, "plugins.detail.actions");
assert.ok(detailAction, "self-update detail action registered");
assert.equal(detailAction.options.id, "dsov-self-update");
assert.equal(detailAction.options.order, 90);
assert.equal(detailAction.options.locale, "conversationOverview", "detail action reads the plugin dictionary");
assert.equal(typeof detailAction.Component, "function");
assert.notEqual(detailAction.Component, badge.Component, "badge and update action are distinct components");
/* the registrations above are additive: the older surfaces still resolve */
assert.ok(findReg(both, "conversation.view"), "conversation view still registered beside the detail slots");
assert.ok(findReg(both, "plugins.row.config"), "settings form still registered beside the detail slots");
/* quick nav attribute lifecycle */
assert.equal(both.docStub.documentElement.dataset.dsovQuicknav, "on", "quick nav forced on by default");
both.instance._test.setOverlayConfig({ quickNav: false });
assert.equal(both.docStub.documentElement.dataset.dsovQuicknav, "off", "quick nav toggle applies live");
for (const cleanup of both.cleanups) cleanup();
assert.equal(both.docStub.documentElement.dataset.dsovQuicknav, undefined, "quick nav attribute removed on dispose");

/* scenario B: placement=conversation -> no overview sidebar surfaces, viking tab kept */
const conv = materialize({ placement: "conversation" });
assert.ok(findReg(conv, "conversation.view"), "view kept for conversation placement");
assert.ok(!tabTypesOf(conv).some((d) => d.kind === "conversation-overview"), "overview sidebar tab type skipped");
assert.ok(tabTypesOf(conv).some((d) => d.kind === "viking-memory"), "viking tab type kept");
assert.ok(!bodiesOf(conv, "sidebar.right.pane.tab").some((b) => b.options.key === bodyKey("overview")), "overview body skipped");
assert.ok(bodiesOf(conv, "sidebar.right.pane.tab").some((b) => b.options.key === bodyKey("viking")), "viking body kept");
assert.ok(findReg(conv, "plugins.row.config"), "settings form kept");

/* scenario C: placement=sidebar -> no conversation view */
const side = materialize({ placement: "sidebar" });
assert.ok(!findReg(side, "conversation.view"), "view skipped for sidebar placement");
assert.ok(tabTypesOf(side).some((d) => d.kind === "conversation-overview"), "sidebar tab type kept");
assert.ok(bodiesOf(side, "sidebar.right.pane.tab").some((b) => b.options.key === bodyKey("overview")), "sidebar body kept");
assert.ok(findReg(side, "plugins.row.config"), "settings form kept");

/* scenario D: live config changes dispose and re-register surfaces */
const live = materialize({});
live.instance._test.setOverlayConfig({ placement: "conversation" });
assert.ok(live.disposals.includes("sidebar.right.pane.tab"), "sidebar body disposed on placement change");
assert.ok(live.disposals.includes("tabType:conversation-overview"), "sidebar tab type disposed on placement change");
assert.ok(!live.disposals.includes("conversation.view"), "view kept on placement change");
assert.ok(!live.disposals.includes("tabType:viking-memory"), "viking tab type untouched by placement change");
const before = live.registrations.length;
live.instance._test.setFormConfig({ placement: "both" });
assert.ok(live.registrations.length > before, "sidebar surfaces re-registered");
const afterResync = live.registrations.length;
live.instance._test.setFormConfig({ placement: "both" });
assert.equal(live.registrations.length, afterResync, "idempotent update adds nothing");
/* host form value outranks the overlay */
live.instance._test.setOverlayConfig({ placement: "sidebar" });
assert.equal(live.registrations.length, afterResync, "overlay ignored once the host form is ready");

/* scenario E: normalizeConfig units */
assert.deepEqual(T.normalizeConfig(undefined), {
  showProgress: true,
  showArtifacts: true,
  showReferences: true,
  showStats: true,
  timeMode: "clock",
  stepAnchors: false,
  placement: "both",
  sectionFullHeight: false,
  todoPrompt: true,
  todoPromptTemplate: "",
  quickNav: true,
  quickNavLink: true,
  vikingPreview: true,
  conclusionTab: true,
  vikingUrl: "http://127.0.0.1:1933",
  vikingAccount: VIKING_ACCOUNT_DEFAULT,
  vikingUser: VIKING_USER_DEFAULT,
});
assert.equal(T.normalizeConfig({ showProgress: false, placement: "sidebar", quickNav: false }).quickNav, false);
assert.equal(T.normalizeConfig({ vikingPreview: false }).vikingPreview, false);
assert.equal(T.normalizeConfig({ sectionFullHeight: true }).sectionFullHeight, true);
assert.equal(T.normalizeConfig({ sectionFullHeight: "yes" }).sectionFullHeight, false);
assert.equal(T.normalizeConfig({ todoPrompt: false }).todoPrompt, false);
assert.equal(T.normalizeConfig({ showStats: false }).showStats, false);
assert.equal(T.normalizeConfig({ timeMode: "elapsed" }).timeMode, "elapsed");
assert.equal(T.normalizeConfig({ timeMode: "bogus" }).timeMode, "clock");
assert.equal(T.normalizeConfig({ stepAnchors: true }).stepAnchors, true, "stepAnchors opt-in");
assert.ok(T.compareVersions("v1.2.0", "1.1.0") > 0, "newer release detected");
assert.equal(T.compareVersions("1.1.0", "v1.1.0"), 0, "same version equal");
assert.ok(T.compareVersions("1.0.9", "1.1.0") < 0, "older release not flagged");

/* ---- 2b. 自更新：详情动作主体识别、候选版本、检查/执行、手动命令、弹窗渲染 ---- */
/* The detail-slot registrations are asserted in scenario A; this block covers the
   pure decisions and the dialog, all through the `_test` surface. */
{
  /* -- 2: which plugin detail pages are ours -- */
  assert.equal(T.isOverviewSubject({ kind: "bundle", pkg: { name: "dsh-conversation-overview" } }), true, "our bundle page is ours");
  assert.equal(T.isOverviewSubject({ kind: "bundle", pkg: { name: "dsh-image-workbench" } }), false, "another bundle page is not");
  assert.equal(T.isOverviewSubject({ kind: "bundle", pkg: { name: "" } }), false, "nameless bundle page is not ours");
  assert.equal(T.isOverviewSubject({ kind: "bundle", pkg: {} }), false, "bundle page without a name is not ours");
  assert.equal(T.isOverviewSubject({ kind: "bundle" }), false, "bundle page without a pkg is not ours");
  assert.equal(T.isOverviewSubject({ kind: "item", id: bodyKey("overview") }), true, "item id still recognized");
  assert.equal(T.isOverviewSubject({ kind: "item", id: "dsh-image-workbench/overview" }), false, "foreign item ignored");
  assert.equal(T.isOverviewSubject({ kind: "row", row: { rowId: "dsh-conversation-overview#conversation-overview" } }), true, "row id still recognized");
  assert.equal(T.isOverviewSubject({ kind: "row", pkg: { name: "dsh-conversation-overview" } }), true, "row package still recognized");
  assert.equal(T.isOverviewSubject({ kind: "row", row: { rowId: "x" }, pkg: { name: "y" } }), false, "foreign row ignored");
  assert.equal(T.isOverviewSubject({ kind: "row" }), false, "row without identity is not ours");

  /* -- 3: the candidate DSH itself would offer -- */
  const listed = (versions) => ({ status: "listed", installed: "1.9.0", registry: "npm", versions });
  assert.equal(T.updateCandidateOf(null), null, "no list -> no candidate");
  assert.equal(T.updateCandidateOf({ status: "refused", reason: "not-in-registry" }), null, "refused list -> no candidate");
  assert.equal(T.updateCandidateOf({ status: "listed" }), null, "listed list without a versions array -> no candidate");
  assert.equal(T.updateCandidateOf({ status: "listed", versions: [] }), null, "empty version list -> no candidate");
  assert.equal(T.updateCandidateOf({ status: "listed", versions: "2.0.0" }), null, "non-array versions -> no candidate");
  const mixed = listed([
    { version: "0.9.0" },
    null,
    "2.0.0",
    { version: "1.0.0", bundle: false },
    { version: "1.1.0", bundle: true, incompatible: "needs a newer dsh" },
    { version: "1.2.0", bundle: true, deprecated: "broken release" },
    { version: "1.3.0", bundle: true, prerelease: true },
    { version: "1.4.0", bundle: true },
    { version: "1.5.0", bundle: true },
  ]);
  const chosen = T.updateCandidateOf(mixed);
  assert.equal(chosen.version, "1.4.0", "first installable entry wins, not the newest");
  assert.equal(T.updateCandidateOf(listed([{ version: "2.0.0", bundle: true, incompatible: null }])).version, "2.0.0", "a null incompatibility marker does not disqualify");
  assert.equal(T.updateCandidateOf(listed([{ version: "2.1.0", bundle: true, prerelease: false }])).version, "2.1.0", "prerelease=false is installable");

  /* -- 4: inspectSelfUpdate over a fake remote.pluginManager -- */
  const savedProfile = globalThis.__DSH_CONVERSATION_OVERVIEW_PROFILE__;
  const selfBundle = (extra) => ({ name: "dsh-conversation-overview", version: "1.9.0", ...extra });
  const mountManager = (remote) =>
    T.mountPluginManagerRemote({
      inject: (_deps, callback) => {
        callback({ remote: { pluginManager: remote } });
        return Promise.resolve();
      },
    });
  const managerWith = (overrides) => ({
    listBundles: async () => ({ ok: true, value: [selfBundle({ update: "registry", source: "registry:npm" })] }),
    listVersions: async () => ({ ok: true, value: listed([{ version: "2.0.0", bundle: true }]) }),
    updateBundle: async () => ({ ok: true, value: { result: { application: "applied", version: "2.0.0" } } }),
    ...overrides,
  });
  T.__setRuntime({ t: (key) => key, ctx: null }); // translate() falls back to the key, so assertions stay literal

  const versionCalls = [];
  mountManager(
    managerWith({
      listVersions: async (...args) => {
        versionCalls.push(args);
        return { ok: true, value: listed([{ version: "2.0.0", bundle: true }]) };
      },
    })
  );
  assert.deepEqual(
    await T.inspectSelfUpdate(),
    { phase: "confirm", current: "1.9.0", target: "2.0.0", registry: "npm" },
    "registry bundle with a listed candidate asks to confirm"
  );
  assert.deepEqual(versionCalls[0], ["dsh-conversation-overview", {}], "the version list is read for this package");

  mountManager(managerWith({ listVersions: async () => ({ ok: true, value: listed([{ version: "1.9.1", bundle: true, prerelease: true }]) }) }));
  assert.deepEqual(
    await T.inspectSelfUpdate(),
    { phase: "current", version: "1.9.0" },
    "registry bundle with no installable candidate is already current"
  );

  mountManager(managerWith({ listVersions: async () => ({ ok: true, value: { status: "listed", installed: "1.9.0", versions: [{ version: "2.0.0", bundle: true }] } }) }));
  assert.deepEqual(
    await T.inspectSelfUpdate(),
    { phase: "confirm", current: "1.9.0", target: "2.0.0", registry: null },
    "a list naming no registry leaves the registry null"
  );

  mountManager(managerWith({ listBundles: async () => ({ ok: true, value: [selfBundle({ source: "link:/Users/z/dsh-conversation-overview" })] }) }));
  assert.deepEqual(await T.inspectSelfUpdate(), { phase: "manual", reason: "link" }, "link installs are manual");

  mountManager(managerWith({ listBundles: async () => ({ ok: true, value: [selfBundle({ update: "git", source: "git:https://github.com/LingF/dsh-conversation-overview" })] }) }));
  assert.deepEqual(await T.inspectSelfUpdate(), { phase: "manual", reason: "git" }, "git installs are manual");

  /* a Host too old to list versions degrades to the manual path */
  mountManager({ listBundles: async () => ({ ok: true, value: [selfBundle({ update: "registry", source: "registry:npm" })] }) });
  assert.deepEqual(await T.inspectSelfUpdate(), { phase: "manual", reason: "unavailable" }, "registry without a version listing is manual");

  mountManager(managerWith({ listVersions: async () => ({ ok: true, value: { status: "refused", reason: "not-in-registry" } }) }));
  assert.deepEqual(
    await T.inspectSelfUpdate(),
    { phase: "manual", reason: "refused", detail: "not-in-registry" },
    "a refused version list is manual and keeps the host reason"
  );

  mountManager(managerWith({ listVersions: async () => ({ ok: true, value: { status: "refused", reason: 42 } }) }));
  assert.deepEqual(await T.inspectSelfUpdate(), { phase: "manual", reason: "refused", detail: "" }, "a non-string refusal reason reads as empty");

  mountManager(managerWith({ listBundles: async () => ({ ok: true, value: [{ name: "dsh-image-workbench" }] }) }));
  assert.deepEqual(await T.inspectSelfUpdate(), { phase: "manual", reason: "missing" }, "a bundle list without ours is manual");

  mountManager(managerWith({ listBundles: async () => ({ ok: false, error: { message: "denied by host" } }) }));
  assert.deepEqual(await T.inspectSelfUpdate(), { phase: "error", message: "denied by host", manual: false }, "a refused bundle list is an error without manual steps");

  mountManager(managerWith({ listBundles: async () => { throw new Error("host offline"); } }));
  assert.deepEqual(await T.inspectSelfUpdate(), { phase: "error", message: "host offline", manual: false }, "a throwing bundle list is an error without manual steps");

  T.mountPluginManagerRemote({ inject: (_deps, callback) => { callback({}); return Promise.resolve(); } });
  assert.deepEqual(await T.inspectSelfUpdate(), { phase: "manual", reason: "unavailable" }, "no plugin-manager namespace is manual");
  T.mountPluginManagerRemote({}); // a ctx without inject cannot mount the namespace either
  assert.deepEqual(await T.inspectSelfUpdate(), { phase: "manual", reason: "unavailable" }, "a ctx without inject stays manual");
  T.mountPluginManagerRemote(null);
  assert.deepEqual(await T.inspectSelfUpdate(), { phase: "manual", reason: "unavailable" }, "a null ctx stays manual");

  /* -- 5: runSelfUpdate maps the host's outcome -- */
  const updateCalls = [];
  mountManager(
    managerWith({
      updateBundle: async (...args) => {
        updateCalls.push(args);
        return { ok: true, value: { result: { application: "applied", version: "2.0.0" } } };
      },
    })
  );
  assert.deepEqual(
    await T.runSelfUpdate({ phase: "confirm", current: "1.9.0", target: "2.0.0", registry: "npm" }),
    { phase: "done", target: "2.0.0", application: "applied", version: "2.0.0" },
    "an applied update finishes"
  );
  assert.deepEqual(updateCalls[0], ["dsh-conversation-overview", "2.0.0", { registry: "npm" }], "the registry travels with the update call");

  mountManager(
    managerWith({
      updateBundle: async (...args) => {
        updateCalls.push(args);
        return { ok: true, value: { result: { application: "restart-required" } } };
      },
    })
  );
  assert.deepEqual(
    await T.runSelfUpdate({ phase: "confirm", current: "1.9.0", target: "2.0.0", registry: null }),
    { phase: "done", target: "2.0.0", application: "restart-required", version: "2.0.0" },
    "restart-required finishes and falls back to the target as the installed version"
  );
  assert.deepEqual(updateCalls.at(-1), ["dsh-conversation-overview", "2.0.0", {}], "no registry key when the list named none");

  mountManager(managerWith({ updateBundle: async () => ({ ok: true, value: { result: { application: "failed", error: "npm E403" } } }) }));
  assert.deepEqual(
    await T.runSelfUpdate({ phase: "confirm", target: "2.0.0", registry: "npm" }),
    { phase: "error", message: "npm E403", manual: true },
    "a failed application reports the host error with manual steps"
  );

  mountManager(managerWith({ updateBundle: async () => ({ ok: true, value: { result: { application: "ignored" } } }) }));
  assert.deepEqual(
    await T.runSelfUpdate({ phase: "confirm", target: "2.0.0", registry: null }),
    { phase: "error", message: "update.failed", manual: true },
    "an unknown application is an error with the dictionary fallback"
  );

  mountManager(managerWith({ updateBundle: async () => ({ ok: false, error: { message: "denied by host" } }) }));
  assert.deepEqual(
    await T.runSelfUpdate({ phase: "confirm", target: "2.0.0", registry: null }),
    { phase: "error", message: "denied by host", manual: true },
    "a refused update reports the host error"
  );

  mountManager(managerWith({ updateBundle: async () => { throw new Error("offline"); } }));
  assert.deepEqual(
    await T.runSelfUpdate({ phase: "confirm", target: "2.0.0", registry: null }),
    { phase: "error", message: "offline", manual: true },
    "a throwing update is an error with manual steps"
  );

  T.mountPluginManagerRemote({});
  assert.deepEqual(
    await T.runSelfUpdate({ phase: "confirm", target: "2.0.0", registry: null }),
    { phase: "error", message: "update.unavailable", manual: true },
    "no plugin-manager namespace cannot update online"
  );
  mountManager({}); // a namespace without updateBundle is just as unusable
  assert.deepEqual(
    await T.runSelfUpdate({ phase: "confirm", target: "2.0.0", registry: null }),
    { phase: "error", message: "update.unavailable", manual: true },
    "a plugin manager without updateBundle cannot update online"
  );
  T.mountPluginManagerRemote(null);

  /* -- 6: manual commands follow the profile the Host injects -- */
  try {
    delete globalThis.__DSH_CONVERSATION_OVERVIEW_PROFILE__;
    assert.equal(T.selfUpdateProfile(), "web", "manual steps default to the web profile");
    assert.equal(T.SELF_UPDATE_MANUAL_COMMANDS, T.selfUpdateManualCommands, "the legacy alias points at the same builder");
    assert.equal(
      T.selfUpdateManualCommands(),
      ["dsh plugin --profile web remove dsh-conversation-overview", "dsh plugin --profile web add dsh-conversation-overview@latest"].join("\n"),
      "both manual commands name the fallback profile"
    );
    globalThis.__DSH_CONVERSATION_OVERVIEW_PROFILE__ = "web-rel";
    assert.equal(T.selfUpdateProfile(), "web-rel", "the Host-injected profile wins");
    assert.equal(
      T.selfUpdateManualCommands(),
      ["dsh plugin --profile web-rel remove dsh-conversation-overview", "dsh plugin --profile web-rel add dsh-conversation-overview@latest"].join("\n"),
      "manual commands follow the injected profile"
    );
    globalThis.__DSH_CONVERSATION_OVERVIEW_PROFILE__ = "  ";
    assert.equal(T.selfUpdateProfile(), "web", "a blank injection falls back");
    globalThis.__DSH_CONVERSATION_OVERVIEW_PROFILE__ = 42;
    assert.equal(T.selfUpdateProfile(), "web", "a non-string injection falls back");
  } finally {
    if (savedProfile === undefined) delete globalThis.__DSH_CONVERSATION_OVERVIEW_PROFILE__;
    else globalThis.__DSH_CONVERSATION_OVERVIEW_PROFILE__ = savedProfile;
  }

  /* -- 7: SelfUpdateDialog per phase; `t` keeps its params so the assertions read them -- */
  const dialogT = (key, params) =>
    params === undefined ? key : `${key}(${Object.keys(params).map((name) => `${name}=${params[name]}`).join(",")})`;
  const dialogText = (node) => {
    if (node === null || node === undefined) return "";
    if (typeof node === "string" || typeof node === "number") return String(node);
    if (Array.isArray(node)) return node.map(dialogText).join("");
    return dialogText(node.children);
  };
  const renderDialog = (state, handlers = {}) => {
    resetHooks(true);
    return expand(
      T.SelfUpdateDialog({
        t: dialogT,
        state,
        onClose: handlers.onClose ?? (() => {}),
        onConfirm: handlers.onConfirm ?? (() => {}),
      })
    );
  };
  const byClass = (tree, className) => collect(tree, (n) => n.props && n.props.className === className);

  let confirmed = null;
  let closed = 0;
  const confirmTree = renderDialog(
    { phase: "confirm", current: "1.9.0", target: "2.0.0", registry: "npm" },
    { onConfirm: (state) => { confirmed = state; }, onClose: () => { closed += 1; } }
  );
  const confirmCard = byClass(confirmTree, "dsov-updCard dsov-updCard-confirm")[0];
  assert.ok(confirmCard, "confirm dialog card renders");
  assert.equal(confirmCard.props.role, "dialog");
  assert.equal(confirmCard.props["aria-modal"], "true");
  assert.equal(confirmCard.props["aria-label"], "update.confirmTitle(version=2.0.0)", "the title names the target version");
  const confirmText = dialogText(confirmTree);
  assert.ok(confirmText.includes("update.confirmText(current=1.9.0,version=2.0.0)"), "confirmation explains current and target");
  assert.ok(confirmText.includes("v1.9.0") && confirmText.includes("v2.0.0"), "both versions are shown");
  const primary = byClass(confirmTree, "dsov-updPrimary")[0];
  assert.equal(dialogText(primary), "update.confirmAction", "confirm action button");
  primary.props.onClick();
  assert.deepEqual(confirmed, { phase: "confirm", current: "1.9.0", target: "2.0.0", registry: "npm" }, "confirming hands the checked state to the runner");
  const cancel = byClass(confirmTree, "dsov-updSecondary").find((node) => dialogText(node) === "update.cancel");
  assert.ok(cancel, "cancel button present");
  cancel.props.onClick();
  assert.equal(closed, 1, "cancel closes the dialog");

  const manualTree = renderDialog({ phase: "manual", reason: "link" });
  assert.equal(byClass(manualTree, "dsov-updCard dsov-updCard-manual")[0].props["aria-label"], "update.manualTitle", "manual dialog title");
  const manualText = dialogText(manualTree);
  assert.ok(manualText.includes("update.manualLink"), "a link install gets its own explanation");
  assert.ok(manualText.includes("update.manualNote"), "the note warns that local sources stay untouched");
  assert.ok(manualText.includes("update.copy"), "copy affordance present");
  const code = byClass(manualTree, "dsov-updCode")[0];
  assert.ok(code, "manual dialog prints commands");
  const commandText = dialogText(code);
  assert.ok(commandText.includes("dsh plugin --profile web remove dsh-conversation-overview"), "remove command printed");
  assert.ok(commandText.includes("dsh plugin --profile web add dsh-conversation-overview@latest"), "install-latest command printed");
  const releaseLink = collect(manualTree, (n) => n.type === "a")[0];
  assert.equal(releaseLink.props.href, "https://github.com/LingF/dsh-conversation-overview/releases", "release notes link");
  assert.ok(dialogText(renderDialog({ phase: "manual", reason: "git" })).includes("update.manualGit"), "git installs get their own explanation");
  assert.ok(dialogText(renderDialog({ phase: "manual", reason: "missing" })).includes("update.manualUnavailable"), "unknown installs fall back to the generic explanation");

  assert.ok(dialogText(renderDialog({ phase: "done", application: "applied", version: "2.0.0" })).includes("update.doneApplied(version=2.0.0)"), "applied shows the new version");
  assert.ok(dialogText(renderDialog({ phase: "done", application: "restart-required", version: "2.0.0" })).includes("update.doneRestart(version=2.0.0)"), "restart-required asks for a restart");
  assert.ok(dialogText(renderDialog({ phase: "current", version: "1.9.0" })).includes("update.latest(version=1.9.0)"), "current phase says the version is latest");

  const errorTree = renderDialog({ phase: "error", message: "boom", manual: true });
  assert.equal(byClass(errorTree, "dsov-updCard dsov-updCard-error")[0].props["aria-label"], "update.failed", "error dialog title");
  assert.ok(dialogText(errorTree).includes("boom"), "the host message is shown");
  assert.equal(byClass(errorTree, "dsov-updCode").length, 1, "a manual-capable error offers the manual commands");
  const refusedTree = renderDialog({ phase: "error", message: "boom", manual: false });
  assert.equal(byClass(refusedTree, "dsov-updCode").length, 0, "a host refusal shows no manual commands");
  assert.deepEqual(byClass(refusedTree, "dsov-updFoot").map(dialogText), ["update.close"], "the error dialog can still be closed");

  T.__setRuntime(null);
}

/* failed steps keep a short error excerpt for the stats-bar drill-down */
{
  const errFolder = T.createFolder();
  const call = { type: "tool/call", seq: 2, time: 200, data: { callId: "e1", name: "bash", arguments: JSON.stringify({ command: "npm publish" }) } };
  const result = { type: "tool/result", seq: 3, time: 260, data: { message: { source: { callId: "e1" }, isError: true, content: [{ type: "text", text: "npm ERR! 403 Forbidden" }] } } };
  const okCall = { type: "tool/call", seq: 4, time: 300, data: { callId: "e2", name: "write", arguments: JSON.stringify({ file_path: "/w/a.txt", content: "x" }) } };
  const okResult = { type: "tool/result", seq: 5, time: 320, data: { message: { source: { callId: "e2" }, content: [{ type: "text", text: "ok" }] } } };
  T.foldEntry(errFolder, { type: "durable", event: { type: "turn/start", seq: 1, time: 100, data: { turn: 1 } } });
  for (const event of [call, result, okCall, okResult]) T.foldEntry(errFolder, { type: "durable", event });
  errFolder.changed = false;
  const errState = T.buildState(errFolder, { hasMore: false, entries: [] }, 0, "all");
  const failedStep = errState.stepsAll.find((step) => step.callId === "e1");
  const okStep = errState.stepsAll.find((step) => step.callId === "e2");
  assert.equal(failedStep.error, true, "failed step flagged");
  assert.ok(String(failedStep.err).includes("403 Forbidden"), "failure excerpt captured");
  assert.equal(okStep.err, undefined, "success keeps no excerpt");
}

/* mermaid fences become renderable blocks; exit_plan_mode becomes a plan artifact */
{
  const md = T.mdToHtml("# t\n\n```mermaid\ngraph TD;A-->B;\n```\n\n```js\nx\n```");
  assert.ok(md.includes('<div class="dsov-mermaid" data-src="graph TD;A--&gt;B;">'), "mermaid block emitted with escaped source");
  assert.ok(md.includes('<pre class="dsov-md-pre"><code>graph TD;A--&gt;B;</code></pre>'), "mermaid fallback pre kept inside block");
  assert.ok(md.includes('<pre class="dsov-md-pre"><code>x</code></pre>'), "non-mermaid fence unchanged");
  assert.ok(!md.includes('data-src="x"'), "plain fence not marked as diagram");
  assert.equal(T.planTitleOf("#  引用板块：动画 + 来源确认\n\n内容"), "引用板块：动画 + 来源确认", "plan title from heading");
  assert.equal(T.planTitleOf("无标题计划\n步骤"), "无标题计划", "plan title from first line");
  assert.equal(T.planTitleOf(""), "", "empty plan title");

  const planFolder = T.createFolder();
  planFolder.sessionId = "sess-plan";
  T.foldEntry(planFolder, { type: "durable", event: { type: "turn/start", seq: 1, time: 100, data: { turn: 1 } } });
  T.foldEntry(planFolder, { type: "durable", event: { type: "tool/call", seq: 2, time: 200, data: { callId: "p1", name: "exit_plan_mode", arguments: JSON.stringify({ plan: "# 我的计划\n\n步骤一" }) } } });
  T.foldEntry(planFolder, { type: "durable", event: { type: "tool/result", seq: 3, time: 300, data: { message: { source: { callId: "p1" }, content: [{ type: "text", text: "Plan approved" }] } } } });
  planFolder.changed = false;
  const planState = T.buildState(planFolder, { hasMore: false, entries: [] }, 0, "all");
  const plan = planState.artifacts.find((a) => a.plan === true);
  assert.ok(plan !== undefined, "plan artifact recorded");
  assert.equal(plan.planTitle, "我的计划", "plan title stored");
  assert.equal(plan.path, "plan:我的计划", "plan pseudo path");
  assert.equal(typeof plan.previewKey, "string", "plan preview captured");
  assert.equal(plan.planCallId, "p1", "plan call id stored for the native viewer");

  const badFolder = T.createFolder();
  badFolder.sessionId = "sess-plan";
  T.foldEntry(badFolder, { type: "durable", event: { type: "turn/start", seq: 1, time: 100, data: { turn: 1 } } });
  T.foldEntry(badFolder, { type: "durable", event: { type: "tool/call", seq: 2, time: 200, data: { callId: "p2", name: "exit_plan_mode", arguments: JSON.stringify({ plan: "# x" }) } } });
  T.foldEntry(badFolder, { type: "durable", event: { type: "tool/result", seq: 3, time: 300, data: { message: { source: { callId: "p2" }, isError: true, content: [{ type: "text", text: "rejected" }] } } } });
  badFolder.changed = false;
  const badState = T.buildState(badFolder, { hasMore: false, entries: [] }, 0, "all");
  assert.equal(badState.artifacts.length, 0, "failed plan commits no artifact");
}


assert.equal(T.normalizeConfig({}).stepAnchors, false, "stepAnchors defaults off");
assert.equal(T.normalizeConfig({ todoPromptTemplate: "重跑 {index}: {content}\n保留换行" }).todoPromptTemplate, "重跑 {index}: {content}\n保留换行");
assert.equal(T.normalizeConfig({ todoPromptTemplate: 42 }).todoPromptTemplate, "");
assert.equal(T.normalizeConfig({ vikingUrl: "http://x:1/" }).vikingUrl, "http://x:1");
assert.equal(T.normalizeConfig({ vikingAccount: "  " }).vikingAccount, VIKING_ACCOUNT_DEFAULT);
assert.deepEqual(T.normalizeConfig({ placement: "nope", showArtifacts: "x", showReferences: null }).placement, "both");

/* tree helpers: expand component nodes and collect matches */
function expand(node) {
  if (Array.isArray(node)) return node.map(expand);
  if (node && typeof node === "object") {
    if (typeof node.type === "function" && node.props) return expand(node.type(node.props));
    return { type: node.type, props: node.props, children: expand(node.children) };
  }
  return node;
}
function collect(tree, pred, out = [], seen = new Set()) {
  if (Array.isArray(tree)) {
    tree.forEach((n) => collect(n, pred, out, seen));
    return out;
  }
  if (tree && typeof tree === "object") {
    if (seen.has(tree)) return out;
    seen.add(tree);
    if (pred(tree)) out.push(tree);
    collect(tree.children, pred, out, seen);
  }
  return out;
}
const selectButtons = (tree) => collect(tree, (n) => n.type === "button" && n.props && n.props.className === "dsov-set-select");
const menuItems = (tree) => collect(tree, (n) => n.type === "button" && n.props && n.props.className === "dsov-set-menuItem");
const textInputs = (tree) => collect(tree, (n) => n.type === "input" && n.props && n.props.className === "dsov-set-input");
const selectLabel = (button) => {
  const node = collect(button, (n) => n.props && n.props.className === "dsov-set-selectLabel")[0];
  return node ? node.children[0] : undefined;
};
function renderForm(host, props) {
  resetHooks();
  return expand(host.instance._test.SettingsForm(props));
}

/* scenario F: SettingsForm renders summary and page states */
const formHost = materialize(undefined);
const keyT = (key) => key;
resetHooks(true);
assert.ok(expand(formHost.instance._test.SettingsForm({ view: "summary", t: keyT })), "summary view renders");
const mutations = [];
const formProps = {
  view: "page",
  t: keyT,
  form: {
    state: { status: "ready", value: { showProgress: false, showArtifacts: true, showReferences: true, placement: "sidebar" }, writable: true, revision: 7 },
    mutate: (ops, revision) => { mutations.push({ ops, revision }); return Promise.resolve(true); },
  },
};
const pageForm = renderForm(formHost, formProps);
const selects = selectButtons(pageForm);
assert.equal(selects.length, 13, "sections (4) + time mode + milestone pin + todo prompt + conclusion tab + quick nav + link + placement + full height + viking preview");
assert.equal(selectLabel(selects[0]), "settings.off", "showProgress=false reflected");
assert.equal(selectLabel(selects[1]), "settings.on", "showArtifacts=true reflected");
assert.equal(selectLabel(selects[3]), "settings.on", "showStats defaults on");
assert.equal(selectLabel(selects[4]), "settings.timeMode.clock", "timeMode defaults to clock time");
assert.equal(selectLabel(selects[5]), "settings.off", "stepAnchors defaults off");
assert.equal(selectLabel(selects[6]), "settings.todoPromptOn", "todoPrompt defaults to the prompt mode");
assert.equal(selectLabel(selects[7]), "settings.conclusionTabOn", "conclusionTab defaults to the new-tab mode");
assert.equal(selectLabel(selects[8]), "settings.on", "quickNav defaults on");
assert.equal(selectLabel(selects[9]), "settings.on", "quickNavLink defaults on");
assert.equal(selectLabel(selects[10]), "settings.placement.sidebar", "placement=sidebar reflected");
assert.equal(selectLabel(selects[11]), "settings.off", "sectionFullHeight defaults off, grouped with placement");
const areas = collect(pageForm, (n) => n.type === "textarea" && n.props && n.props.className === "dsov-set-textarea");
assert.equal(areas.length, 1, "prompt template textarea visible while todoPrompt is on");
assert.equal(areas[0].props.placeholder, "settings.todoPromptPlaceholder", "the old notes became the placeholder");
const formInputs = textInputs(pageForm);
assert.equal(formInputs.length, 3, "viking url/account/user inputs");
assert.deepEqual(formInputs.map((i) => i.props.value), ["http://127.0.0.1:1933", VIKING_ACCOUNT_DEFAULT, VIKING_USER_DEFAULT]);
/* open the placement menu and pick an option */
selects[10].props.onClick();
const opened = renderForm(formHost, formProps);
const items = menuItems(opened);
assert.ok(items.length >= 3, "placement menu rendered");
const convItem = items.find((n) => n.children[0] === "settings.placement.conversation");
assert.ok(convItem, "conversation option present");
convItem.props.onClick();
assert.deepEqual(mutations.at(-1), { ops: [{ op: "set", path: ["placement"], value: "conversation" }], revision: 7 }, "select writes one field op");
/* boolean row writes true/false */
resetHooks();
const reopened = renderForm(formHost, formProps);
const selects2 = selectButtons(reopened);
selects2[1].props.onClick();
const opened2 = renderForm(formHost, formProps);
const offItem = menuItems(opened2).find((n) => n.children[0] === "settings.off");
offItem.props.onClick();
assert.deepEqual(mutations.at(-1), { ops: [{ op: "set", path: ["showArtifacts"], value: false }], revision: 7 }, "boolean select maps to false");
/* same option click is a no-op */
const beforeCount = mutations.length;
resetHooks();
const reopened3 = renderForm(formHost, formProps);
selectButtons(reopened3)[1].props.onClick();
const opened3 = renderForm(formHost, formProps);
menuItems(opened3).find((n) => n.children[0] === "settings.on").props.onClick();
assert.equal(mutations.length, beforeCount, "selecting the current value writes nothing");
/* text input commits on blur */
resetHooks();
const textForm = renderForm(formHost, formProps);
const user2 = textInputs(textForm)[2];
user2.props.onFocus();
user2.props.onChange({ target: { value: "alice" } });
const editing = renderForm(formHost, formProps);
assert.equal(textInputs(editing)[2].props.value, "alice", "draft shown while focused");
textInputs(editing)[2].props.onBlur();
assert.deepEqual(mutations.at(-1), { ops: [{ op: "set", path: ["vikingUser"], value: "alice" }], revision: 7 }, "blur commits the text field");

/* prompt template textarea commits on blur */
resetHooks();
const areaForm = renderForm(formHost, formProps);
const area1 = collect(areaForm, (n) => n.type === "textarea" && n.props && n.props.className === "dsov-set-textarea")[0];
area1.props.onFocus();
area1.props.onChange({ target: { value: "重跑 {index}: {content}" } });
const areaEditing = renderForm(formHost, formProps);
collect(areaEditing, (n) => n.type === "textarea")[0].props.onBlur();
assert.deepEqual(mutations.at(-1), { ops: [{ op: "set", path: ["todoPromptTemplate"], value: "重跑 {index}: {content}" }], revision: 7 }, "blur commits the template");

/* todoPrompt off hides the textarea */
resetHooks();
const promptOffProps = { ...formProps, form: { ...formProps.form, state: { ...formProps.form.state, value: { ...formProps.form.state.value, todoPrompt: false } } } };
const promptOffForm = renderForm(formHost, promptOffProps);
assert.equal(collect(promptOffForm, (n) => n.type === "textarea").length, 0, "template editor hidden while todoPrompt is off");

/* scenario G: SettingsForm overlay path without a host form */
const localHost = materialize(undefined);
const localProps = { view: "page", t: keyT };
resetHooks(true);
const localForm = renderForm(localHost, localProps);
const localSelects = selectButtons(localForm);
assert.equal(localSelects.length, 13, "fallback form renders all controls");
assert.equal(selectLabel(localSelects[10]), "settings.placement.both", "default placement shown");
localSelects[8].props.onClick();
const localOpened = renderForm(localHost, localProps);
menuItems(localOpened).find((n) => n.children[0] === "settings.off").props.onClick();
const afterOverlay = renderForm(localHost, localProps);
assert.equal(selectLabel(selectButtons(afterOverlay)[8]), "settings.off", "overlay edit reflected on rerender");
/* placement through the overlay too */
selectButtons(afterOverlay)[10].props.onClick();
const localOpened2 = renderForm(localHost, localProps);
menuItems(localOpened2).find((n) => n.children[0] === "settings.placement.sidebar").props.onClick();
const afterOverlay2 = renderForm(localHost, localProps);
assert.equal(selectLabel(selectButtons(afterOverlay2)[10]), "settings.placement.sidebar", "overlay placement edit persisted");
assert.ok(localHost.disposals.includes("conversation.view"), "overlay placement change disposed the conversation view");

/* viking preview toggle gates the text rows */
assert.equal(selectLabel(selectButtons(afterOverlay2)[12]), "settings.on", "vikingPreview defaults on");
assert.equal(textInputs(afterOverlay2).length, 3, "viking text rows visible while enabled");
selectButtons(afterOverlay2)[12].props.onClick();
const vikingOpened = renderForm(localHost, localProps);
menuItems(vikingOpened).find((n) => n.children[0] === "settings.off").props.onClick();
const vikingOff = renderForm(localHost, localProps);
assert.equal(selectLabel(selectButtons(vikingOff)[12]), "settings.off", "vikingPreview toggled off");
assert.equal(textInputs(vikingOff).length, 0, "viking text rows hidden while disabled");
const offNote = collect(vikingOff, (n) => n.type === "div" && n.props && n.props.className === "dsov-set-note" && n.children[0] === "settings.vikingOffNote");
assert.ok(offNote.length > 0, "off note rendered");
selectButtons(vikingOff)[12].props.onClick();
menuItems(renderForm(localHost, localProps)).find((n) => n.children[0] === "settings.on").props.onClick();
assert.equal(textInputs(renderForm(localHost, localProps)).length, 3, "text rows return after re-enabling");

/* scenario H: standalone settings page renders */
resetHooks(true);
const page = expand(localHost.instance._test.SettingsSection());
assert.ok(page && page.props.className === "dsov-settingsPage", "settings section page renders");
assert.ok(selectButtons(page).length === 13, "settings page embeds the form");

/* ---- 3. fold real session events ---------------------------------------- */
function loadEvents(file) {
  const out = execFileSync("zstdcat", [file], { encoding: "utf8", maxBuffer: 512 * 1024 * 1024 });
  const events = [];
  for (const line of out.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    try {
      events.push(JSON.parse(trimmed));
    } catch {
      /* header/partial line */
    }
  }
  return events;
}

function foldFolder(events) {
  const folder = T.createFolder();
  for (const event of events) T.foldEntry(folder, { type: "durable", event });
  folder.changed = false;
  return folder;
}

const FOLD_WINDOW = { hasMore: false, entries: [] };

function foldAll(events) {
  return T.buildState(foldFolder(events), FOLD_WINDOW, 0, "all");
}

/* No arguments: take the two most recent real session logs from the local DSH
   store, so the suite runs without hunting for paths by hand. */
function discoverLogs(limit = 2) {
  const root = join(homedir(), ".dsh", "sessions");
  if (!existsSync(root)) return [];
  const found = [];
  for (const workspace of readdirSync(root, { withFileTypes: true })) {
    if (!workspace.isDirectory()) continue;
    const workspaceDir = join(root, workspace.name);
    for (const session of readdirSync(workspaceDir, { withFileTypes: true })) {
      if (!session.isDirectory()) continue;
      const file = join(workspaceDir, session.name, "session.v4.jsonl.zstd");
      if (!existsSync(file)) continue;
      found.push({ file, mtime: statSync(file).mtimeMs });
    }
  }
  return found
    .sort((left, right) => right.mtime - left.mtime)
    .slice(0, limit)
    .map((row) => row.file);
}

const logs = process.argv.slice(2).length > 0 ? process.argv.slice(2) : discoverLogs();
assert.ok(
  logs.length > 0,
  "no session log found: pass one or more session.v4.jsonl.zstd paths, or run where ~/.dsh/sessions exists"
);
for (const log of logs) {
  const events = loadEvents(log);
  const state = foldAll(events);
  const counts = {
    todoWrites: events.filter((e) => e.type === "todo/write").length,
    presented: events.filter((e) => e.type === "deliverables/presented").length,
    changes: events.filter((e) => e.type === "workspace/changes").length,
    injections: events.filter((e) => e.type === "user/message" && e.data && e.data.source && e.data.source.kind !== "user").length,
    skills: events.filter((e) => e.type === "tool/call" && e.data && e.data.name === "skill").length,
    userMsgs: events.filter((e) => e.type === "user/message" && e.data && e.data.source && e.data.source.kind === "user").length,
  };
  console.log(`\n### ${log.split("/").slice(-2).join("/")}  events=${events.length}`);
  console.log("  log counts:", JSON.stringify(counts));
  console.log("  todos:", state.todos ? state.todos.length : null, "artifacts:", state.artifacts.length, "references:", state.references.length, "changeTurns:", state.changeTurns.length);
  if (counts.todoWrites > 0) assert.ok(Array.isArray(state.todos) && state.todos.length >= 0, "todos folded");
  if (counts.presented > 0) assert.ok(state.artifacts.some((a) => a.presented), "presented artifacts folded");
  if (counts.injections > 0) assert.ok(state.references.some((r) => r.kind !== "file"), "context references folded");
  if (counts.skills > 0) assert.ok(state.references.some((r) => r.kind === "skill"), "skill references folded");
  /* viking:// memory refs are split into clickable memory-file rows */
  const memFiles = state.references.filter((r) => r.kind === "memory-file");
  for (const ref of memFiles) {
    assert.ok(typeof ref.uri === "string" && ref.uri.startsWith("viking://"), `memory-file uri: ${ref.uri}`);
    assert.equal(ref.label, T.vikingLabel(ref.uri), "memory-file label is the tree-aware name");
  }
  const vikingInjections = events.filter(
    (e) => e.type === "user/message" && e.data && e.data.source && String(e.data.source.kind || "").startsWith("plugin:openviking") && JSON.stringify(e.data.content || "").includes("viking://")
  );
  const vikingReads = events.filter((e) => e.type === "tool/call" && e.data && /mcp__openviking__/i.test(String(e.data.name)) && JSON.stringify(e.data.arguments || "").includes("viking://"));
  if (vikingInjections.length + vikingReads.length > 0) assert.ok(memFiles.length > 0, "viking uris folded into memory-file refs");
  console.log("  memory-file refs:", memFiles.length, memFiles.slice(0, 3).map((r) => r.label).join(", "));
  assert.equal(state.changeTurns.length, counts.changes, "workspace/changes turns folded");
  for (const turn of state.changeTurns) {
    assert.ok(Number.isSafeInteger(turn.seq) && Number.isSafeInteger(turn.turn) && turn.turn >= 1, `turn coords: ${JSON.stringify(turn)}`);
  }
  if (state.changeTurns.length > 0) console.log("   changeTurns:", JSON.stringify(state.changeTurns.slice(0, 4)));
  /* per-turn views */
  const folder2 = foldFolder(events);
  const turnStarts = events.filter((e) => e.type === "turn/start").map((e) => e.data.turn);
  assert.deepEqual(state.turns, [...new Set(turnStarts)].filter((n) => Number.isSafeInteger(n) && n >= 1).sort((a, b) => a - b), "turns tracked from turn/start");
  assert.equal(state.latestTurn, state.turns.length > 0 ? Math.max(...state.turns) : null, "latestTurn is the max");
  if (state.latestTurn !== null) {
    const latest = T.buildState(folder2, FOLD_WINDOW, 0, "latest");
    assert.equal(latest.scope, "latest");
    assert.ok(latest.references.length <= state.references.length, "latest turn refs subset of all");
    for (const change of latest.changeTurns) assert.equal(change.turn, state.latestTurn, "latest view changeTurns belong to the latest turn");
    const scoped = T.buildState(folder2, FOLD_WINDOW, 0, `turn:${state.turns[0]}`);
    assert.equal(scoped.scope, `turn:${state.turns[0]}`);
    assert.ok(scoped.references.length + scoped.artifacts.length <= state.references.length + state.artifacts.length, "turn view is a slice");
    console.log("  latest turn:", state.latestTurn, "refs:", latest.references.length, "arts:", latest.artifacts.length, "| all refs:", state.references.length, "arts:", state.artifacts.length, "| turns:", state.turns.join(","));
  }
  for (const ref of state.references.slice(0, 8)) {
    console.log(`   ref [${ref.kind}${ref.form ? "/" + ref.form : ""}] ${ref.label} x${ref.count}${ref.detail && ref.detail.length ? " | " + ref.detail.slice(0, 3).join(", ") : ""}`);
  }
  for (const artifact of state.artifacts.slice(0, 8)) {
    console.log(`   art [${artifact.presented ? "presented" : "produced"}] ${artifact.path}`);
  }
  if (state.todos) for (const todo of state.todos.slice(0, 8)) console.log(`   todo [${todo.status}] ${todo.content}`);
}

/* ---- 4. helper unit checks ---------------------------------------------- */
const m1 = T.mentionsOfUserText('看 @src/main.ts 和 @"path with space/a.md"，还有 email a@b.com 与 @[标题](dsh-session:abc) 以及 `@code/x` 与 @https://x.com');
assert.deepEqual(m1.files.sort(), ["path with space/a.md", "src/main.ts"], `mention files: ${JSON.stringify(m1.files)}`);
assert.deepEqual(m1.sessions, ["标题"]);
assert.equal(T.mutationPath("write", JSON.stringify({ file_path: "/a/b.ts", content: "x" })), "/a/b.ts");
assert.equal(T.mutationPath("write", JSON.stringify({ file_path: "/a/b.ts" })), null);
assert.equal(T.mutationPath("edit", JSON.stringify({ file_path: "/a/b.ts", old_string: "x", new_string: "y" })), "/a/b.ts");
assert.equal(T.mutationPath("str_replace_editor", JSON.stringify({ command: "create", path: "/a/c.py", file_text: "t" })), "/a/c.py");
assert.equal(T.mutationPath("bash", JSON.stringify({ command: "rm x" })), null);
assert.equal(T.fileAddressFor("s-1", "/work/proj", "/work/proj/a b.ts"), "dsh-resource://file/session/s-1/a%20b.ts");
assert.equal(T.fileAddressFor("s-1", "/work/proj", "/elsewhere/x.ts"), "dsh-resource://file/session/s-1//elsewhere/x.ts");
assert.equal(T.fileAddressFor("s-1", "/work/proj", "rel/y.ts"), "dsh-resource://file/session/s-1/rel/y.ts");
assert.equal(T.contextLabel({ kind: "plugin:openviking-memory", plugin: "openviking-memory" }, "plugin:openviking-memory"), "openviking-memory");
const detail = T.contextDetail({ kind: "plugin:openviking-memory" }, [{ type: "text", text: '<memory uri="viking://user/a/b.md" /> see viking://user/c.md' }]);
assert.deepEqual(detail, ["viking://user/a/b.md", "viking://user/c.md"]);
const punctuated = T.contextDetail({ kind: "plugin:openviking-memory" }, [{ type: "text", text: "见 viking://user/c/plan.md。还有 viking://user/c/x.md," }]);
assert.deepEqual(punctuated, ["viking://user/c/plan.md", "viking://user/c/x.md"], "trailing punctuation stripped from extracted uris");
/* quoted extraction recovers URIs containing spaces; truncated bare prefixes are dropped */
const spacedText = '<memory uri="viking://user/demo/memories/preferences/demo/大 json 前端渲染方案.md" type="preferences" score="0.83" />';
assert.deepEqual(T.extractVikingUris(spacedText), ["viking://user/demo/memories/preferences/demo/大 json 前端渲染方案.md"], "quoted uri keeps inner spaces");
assert.equal(T.vikingName(T.extractVikingUris(spacedText)[0]), "大 json 前端渲染方案", "display name uses the full segment");
assert.deepEqual(T.extractVikingUris('uri="viking://a/b c.md" 以及 viking://a/b'), ["viking://a/b c.md"], "space-truncated bare prefix dropped");
assert.deepEqual(T.extractVikingUris("viking://a/dir viking://a/dir/sub.md"), ["viking://a/dir", "viking://a/dir/sub.md"], "slash-child uri is not a space prefix");

/* ---- 5. file-type classification + changes helpers ---------------------- */
assert.equal(T.classifyFileType("src/client.js"), "javascript");
assert.equal(T.classifyFileType("/a/b/client.ts"), "typescript");
assert.equal(T.classifyFileType("README.md"), "markdown");
assert.equal(T.classifyFileType("icon.svg"), "image");
assert.equal(T.classifyFileType("package.json"), "node"); // host FILE_NAME_TYPES: package.json gets the node icon
assert.equal(T.classifyFileType("data.json"), "json");
assert.equal(T.classifyFileType("Dockerfile"), "docker");
assert.equal(T.classifyFileType("app.vue"), "vue");
assert.equal(T.classifyFileType("data.xlsx"), "excel");
assert.equal(T.classifyFileType("notes.unknownext"), "other");
assert.ok(
  T.isChangesSummary({ turn: 1, total: 1, added: 3, deleted: 1, files: [{ path: "a.ts", display: "a.ts", added: 3, deleted: 1 }] }),
  "valid summary accepted"
);
assert.ok(!T.isChangesSummary({ turn: 0, total: 0, added: 0, deleted: 0, files: [] }), "turn 0 rejected");
assert.ok(!T.isChangesSummary({ turn: 1, total: 1, added: 0, deleted: 0, files: [{ path: "", display: "x", added: 0, deleted: 0 }] }), "bad file rejected");
assert.equal(T.changesReviewAddress("s 1", 55, 2), "dsh-resource://changes-review/session/s%201/55/2");
assert.equal(T.absPath("/work/proj", "rel/a.ts"), "/work/proj/rel/a.ts");
assert.equal(T.absPath("/work/proj", "/abs/b.ts"), "/abs/b.ts");
assert.equal(T.absPath("/work/proj/", "rel/a.ts"), "/work/proj/rel/a.ts");

/* ---- 6. viking helpers + markdown renderer ------------------------------ */
assert.equal(T.vikingName("viking://user/a/notes/plan.md"), "plan");
assert.equal(T.vikingName("viking://user/a/dir/"), "dir");
assert.equal(T.vikingName("viking://x"), "x");
assert.equal(T.vikingName("viking://"), "viking:");
const vAddr = T.vikingAddress("viking://user/a b.md");
assert.equal(vAddr, "dsh-resource://viking-memory/viking%3A%2F%2Fuser%2Fa%20b.md");
assert.equal(T.parseVikingAddress(vAddr), "viking://user/a b.md");
assert.equal(T.parseVikingAddress("dsh-resource://viking-memory/https%3A%2F%2Fx"), undefined);
assert.equal(T.parseVikingAddress("dsh-resource://file/x"), undefined);
assert.equal(T.parseVikingAddress("dsh-resource://viking-memory/%E0%A4%A"), undefined);
const html = T.mdToHtml("# Title\n\ntext **bold** and <script>alert(1)</script>\n\n- a\n- b\n\n1. one\n2. two\n\n> quote\n\n```\ncode <b>\n```\n\n[link](https://example.com)");
assert.ok(html.includes('<h2 class="dsov-md-h">Title</h2>'), `heading rendered: ${html.slice(0, 80)}`);
assert.ok(html.includes("<strong>bold</strong>"), "bold rendered");
assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"), "html escaped");
assert.ok(!html.includes("<script>"), "no raw script");
assert.ok(html.includes('<ul class="dsov-md-list"><li>a</li><li>b</li></ul>'), "unordered list");
assert.ok(html.includes('<ol class="dsov-md-list"><li>one</li>'), "ordered list");
assert.ok(html.includes('<blockquote class="dsov-md-quote">quote</blockquote>'), "blockquote");
assert.ok(html.includes("<pre") && html.includes("code &lt;b&gt;"), "fenced code escaped");
assert.ok(html.includes('<a href="https://example.com" target="_blank" rel="noreferrer noopener">link</a>'), "external link");
assert.ok(!T.mdToHtml("a<b").includes("<b>"), "bare angle brackets escaped");

/* ---- 7. frontmatter, breadcrumbs, reference sorting ---------------------- */
const sample = [
  "---",
  'title: "前端文件加密检测能力实现"',
  "usage_scenario:",
  '    - "验收文件上传安全能力是否满足客户要求"',
  '    - "新增类似文件检测场景时复用detectFileEncrypted逻辑"',
  "keywords:",
  '    - "文件加密检测"',
  '    - "detectFileEncrypted"',
  "---",
  "",
  "项目已实现前端文件加密检测核心能力。",
].join("\n");
const fm = T.parseFrontmatter(sample);
assert.deepEqual(fm.fields.map((f) => f.key), ["title", "usage_scenario", "keywords"]);
assert.equal(T.frontmatterTitle(fm.fields), "前端文件加密检测能力实现");
assert.deepEqual(fm.fields[1].items, ["验收文件上传安全能力是否满足客户要求", "新增类似文件检测场景时复用detectFileEncrypted逻辑"]);
assert.deepEqual(fm.fields[2].items, ["文件加密检测", "detectFileEncrypted"]);
assert.equal(fm.body.trim(), "项目已实现前端文件加密检测核心能力。");
const noFm = T.parseFrontmatter("# plain\n\ntext");
assert.deepEqual(noFm.fields, []);
assert.equal(noFm.body, "# plain\n\ntext");
const skillFm = T.parseFrontmatter("---\nname: xunshan-api-migration\ndescription: Migrate or replace an API\n  call spanning lines.\ntags:\n- api\n- typescript\n---\nbody");
assert.equal(T.frontmatterTitle(skillFm.fields), "xunshan-api-migration");
assert.equal(skillFm.fields.find((f) => f.key === "description").value, "Migrate or replace an API call spanning lines.");
assert.deepEqual(skillFm.fields.find((f) => f.key === "tags").items, ["api", "typescript"]);
const rendered = T.renderFrontmatterFields(fm, keyT);
const flat = JSON.stringify(rendered, (key, value) => (typeof value === "function" ? "[fn]" : value));
assert.ok(flat.includes("viking.field.scenarios"), "scenarios block rendered");
assert.ok(flat.includes("viking.field.keywords"), "keywords block rendered");
assert.ok(flat.includes("文件加密检测"), "keyword value rendered");
assert.ok(!flat.includes('"title"'), "title consumed as heading, not a field row");

/* breadcrumbs */
const segs = T.vikingSegments("viking://user/demo/memories/x.md");
assert.deepEqual(segs.map((s) => s.name), ["user", "demo", "memories", "x.md"]);
assert.equal(segs[0].uri, "viking://user/");
assert.equal(segs[2].uri, "viking://user/demo/memories/");
assert.equal(segs[3].leaf, true);
assert.equal(segs[3].uri, "viking://user/demo/memories/x.md");
const dirSegs = T.vikingSegments("viking://user/demo/skills/");
assert.equal(dirSegs.at(-1).name, "skills");
assert.equal(dirSegs.at(-1).uri, "viking://user/demo/skills");
assert.equal(T.formatBytes(6067), "5.9 KB");
assert.equal(T.formatBytes(512), "512 B");

/* reference sorting */
const refs = [
  { kind: "context", label: "c", count: 3, time: 30, seq: 3 },
  { kind: "memory-file", label: "m", count: 1, time: 10, seq: 1 },
  { kind: "file", label: "f", count: 2, time: 20, seq: 2 },
];
assert.deepEqual(T.sortReferences(refs, "time").map((r) => r.label), ["c", "m", "f"], "time mode keeps incoming order");
assert.deepEqual(T.sortReferences(refs, "kind").map((r) => r.label), ["c", "m", "f"], "removed kind mode falls back to the incoming order");
assert.deepEqual(T.sortReferences(refs, "count").map((r) => r.label), ["c", "f", "m"], "count mode ranks by count desc");
assert.equal(T.getRefSort(), "time", "default sort mode");
T.setRefSort("count");
assert.equal(T.getRefSort(), "count");
T.setRefSort("bogus");
assert.equal(T.getRefSort(), "count", "invalid mode ignored");
T.setRefSort("time");
assert.equal(T.getRefSort(), "time");
T.setRefSort("kind");
assert.equal(T.getRefSort(), "time", "kind sort mode was removed and is rejected");
T.setRefSort("count");
T.setRefSort("");
assert.equal(T.getRefSort(), "", "empty string clears the sort");
assert.deepEqual(T.sortReferences(refs, "").map((r) => r.label), ["c", "m", "f"], "cleared sort keeps incoming order");
T.setRefSort("");
assert.equal(T.getRefSort(), "", "clearing twice is a no-op");
T.setRefSort("time");
assert.equal(T.getRefSort(), "time", "sort re-arms after clearing");

/* ---- 8. per-turn folding + context previews ------------------------------ */
{
  const ev = (type, data, seq, time) => ({ type, data, seq, time });
  const folder = T.createFolder();
  folder.sessionId = "s-test";
  const W = "/w";
  T.foldEvent(folder, ev("turn/start", { turn: 1 }, 1, 100), W);
  T.foldEvent(folder, ev("user/message", { source: { kind: "runtime-context", sections: [{ name: "Policy" }] }, content: [{ type: "text", text: "current policy text" }] }, 2, 101), W);
  T.foldEvent(folder, ev("todo/write", { todos: [{ content: "a", status: "in_progress" }] }, 3, 102), W);
  T.foldEvent(folder, ev("turn/start", { turn: 2 }, 4, 200), W);
  T.foldEvent(folder, ev("tool/call", { callId: "c1", name: "write", arguments: JSON.stringify({ file_path: "out.md", content: "x" }) }, 5, 201), W);
  T.foldEvent(folder, ev("tool/result", { message: { source: { callId: "c1" }, content: [{ type: "text", text: "ok" }] } }, 6, 202), W);
  T.foldEvent(folder, ev("tool/call", { callId: "c2", name: "skill", arguments: JSON.stringify({ name: "demo-skill" }) }, 7, 203), W);
  T.foldEvent(folder, ev("tool/result", { message: { source: { callId: "c2" }, content: [{ type: "text", text: "# Demo skill content" }] } }, 8, 204), W);
  T.foldEvent(folder, ev("todo/write", { todos: [{ content: "a", status: "completed" }] }, 9, 205), W);
  const win = { hasMore: false, entries: [] };
  const all = T.buildState(folder, win, 0, "all");
  const latest = T.buildState(folder, win, 0, "latest");
  const t1 = T.buildState(folder, win, 0, "turn:1");
  const t2 = T.buildState(folder, win, 0, "turn:2");
  assert.deepEqual(all.turns, [1, 2], "turn list");
  assert.equal(all.latestTurn, 2);
  assert.equal(all.references.length, 2, "all: runtime-context + skill refs");
  assert.equal(all.artifacts.length, 1, "all: one produced artifact");
  assert.equal(latest.scope, "latest");
  assert.equal(latest.references.length, 1, "latest turn holds only its own refs");
  assert.equal(latest.references[0].kind, "skill", "latest ref is the skill call");
  assert.equal(latest.artifacts.length, 1, "latest turn holds its artifact");
  assert.deepEqual(latest.todos.map((x) => x.status), ["completed"], "latest todos are current");
  assert.equal(t1.references.length, 1, "turn 1 holds the injection ref");
  assert.equal(t1.references[0].kind, "context");
  assert.equal(t1.artifacts.length, 0, "turn 1 has no artifacts");
  assert.deepEqual(t1.todos.map((x) => x.status), ["in_progress"], "turn 1 todos as-of that turn");
  assert.equal(t2.artifacts.length, 1);
  assert.deepEqual(t2.todos.map((x) => x.status), ["completed"]);
  assert.equal(T.normalizeSelection("bogus"), "latest");
  assert.equal(T.normalizeSelection("turn:x"), "latest");
  assert.equal(T.normalizeSelection("turn:3"), "turn:3");
  assert.equal(T.normalizeSelection("all"), "all");
  /* context preview snapshots */
  const ctxRef = t1.references[0];
  assert.ok(typeof ctxRef.previewKey === "string" && ctxRef.previewKey.startsWith("s-test|"), `previewKey: ${ctxRef.previewKey}`);
  const entry = T.readContextPreview(ctxRef.previewKey);
  assert.ok(entry !== null, "preview snapshot stored");
  assert.equal(entry.title, "runtime-context");
  assert.ok(entry.text.includes("current policy text"), "snapshot text");
  assert.ok(latest.references[0].previewKey.startsWith("s-test|skill|demo-skill"), "skill result preview");
  assert.ok(T.readContextPreview(latest.references[0].previewKey).text.includes("Demo skill content"));
  assert.equal(T.parseContextAddress(T.contextPreviewAddress(ctxRef.previewKey)), ctxRef.previewKey, "address roundtrip");
  assert.equal(T.parseContextAddress("dsh-resource://overview-context/bogus%zz"), undefined, "bad encoding rejected");
  assert.equal(T.readContextPreview("missing|key"), null);
  /* no sessionId → no preview capture */
  const anon = T.createFolder();
  T.foldEvent(anon, ev("turn/start", { turn: 1 }, 1, 100), W);
  T.foldEvent(anon, ev("user/message", { source: { kind: "runtime-context" }, content: [{ type: "text", text: "x" }] }, 2, 101), W);
  const anonState = T.buildState(anon, win, 0, "all");
  assert.equal(anonState.references[0].previewKey, undefined, "anonymous folder captures no preview");
  /* vikingParentUri */
  assert.equal(T.vikingParentUri("viking://user/a/b.md"), "viking://user/a/");
  assert.equal(T.vikingParentUri("viking://user/a/"), "viking://user/");
  assert.equal(T.vikingParentUri("viking://user"), null);
  assert.equal(T.vikingParentUri("viking://"), null);
  assert.equal(T.vikingParentUri("not-a-uri"), null);
  /* a fresh turn without todo/write shows no inherited plan */
  T.foldEvent(folder, ev("turn/start", { turn: 3 }, 20, 400), W);
  const l3 = T.buildState(folder, win, 0, "latest");
  assert.equal(l3.latestTurn, 3);
  assert.equal(l3.todos, null, "new turn without todos shows no plan instead of inheriting");
  assert.equal(l3.references.length, 0, "new turn has no refs of its own");
  assert.equal(l3.artifacts.length, 0);
  assert.deepEqual(T.buildState(folder, win, 0, "turn:2").todos.map((x) => x.status), ["completed"], "older turn keeps its own plan");
}

/* ---- 9. ubiquitous reference detection ----------------------------------- */
{
  const ev = (type, data, seq, time) => ({ type, data, seq, time });
  const W = "/w";
  const win = { hasMore: false, entries: [] };
  const folder = T.createFolder();
  folder.sessionId = "s-ubiq";
  T.foldEvent(folder, ev("turn/start", { turn: 1 }, 1, 100), W);
  T.foldEvent(folder, ev("user/message", { source: { kind: "runtime-context", sections: [{ name: "Policy" }] }, content: [{ type: "text", text: "shared ctx t1" }] }, 2, 101), W);
  T.foldEvent(folder, ev("user/message", { source: { kind: "skill-catalog", entries: [{ name: "only-turn1" }] } }, 3, 102), W);
  T.foldEvent(folder, ev("turn/start", { turn: 2 }, 4, 200), W);
  T.foldEvent(folder, ev("user/message", { source: { kind: "runtime-context", sections: [{ name: "Policy" }] }, content: [{ type: "text", text: "shared ctx t2" }] }, 5, 201), W);
  T.foldEvent(folder, ev("user/message", { source: { kind: "skill-catalog", entries: [{ name: "only-turn2" }] } }, 6, 202), W);
  const all = T.buildState(folder, win, 0, "all");
  assert.equal(all.references.length, 3, "shared ref merged, two distinct catalogs");
  const shared = all.references.find((ref) => ref.refTurns === 2);
  assert.ok(shared !== undefined, "shared ref tracked across both turns");
  assert.equal(shared.ubiquitous, true, "ref present in every turn is ubiquitous");
  assert.equal(shared.label, "runtime-context");
  for (const ref of all.references.filter((r) => r !== shared)) {
    assert.equal(ref.ubiquitous, false, `turn-specific ref not ubiquitous: ${ref.label}`);
    assert.equal(ref.refTurns, 1);
  }
  const latest = T.buildState(folder, win, 0, "latest");
  assert.equal(latest.references.length, 2, "latest turn sees shared + own catalog");
  assert.equal(latest.references.filter((ref) => ref.ubiquitous).length, 1, "one common ref in the latest view");
  /* preview snapshot follows the latest injection */
  assert.ok(T.readContextPreview(shared.previewKey).text.includes("shared ctx t2"), "preview text updated on re-injection");
  /* hide-common store */
  T.setHideCommonRefs(true);
  assert.equal(T.getHideCommonRefs(), true);
  T.setHideCommonRefs(false);
  assert.equal(T.getHideCommonRefs(), false);
}

/* ---- 10. key-step stream + quick-nav linkage ----------------------------- */
{
  const ev = (type, data, seq, time) => ({ type, data, seq, time });
  const W = "/w";
  const win = { hasMore: false, entries: [] };
  /* stepDetail extraction */
  assert.equal(T.stepDetail("read", { file_path: "/tmp/a.txt" }), "/tmp/a.txt");
  assert.equal(T.stepDetail("bash", { command: "node  x.js\n--flag" }), "node x.js --flag");
  assert.equal(T.stepDetail("web_search", { queries: ["dsh plugin", "second"] }), "dsh plugin");
  assert.equal(T.stepDetail("todo_write", { todos: [] }), "");
  assert.equal(T.stepDetail("x", "not-an-object"), "");
  assert.equal(T.stepFull("bash", { command: "node  x.js\n--flag" }), "node  x.js\n--flag", "full text keeps raw whitespace");
  assert.equal(T.stepFull("y".repeat(1), { command: "z".repeat(5000) }).length, 4000, "full text capped at 4000");
  assert.equal(T.stepFull("todo_write", { todos: [] }), "");
  assert.ok(T.stepDetail("bash", { command: "y".repeat(200) }).endsWith("…"), "long detail truncated");

  const folder = T.createFolder();
  folder.sessionId = "s-steps";
  T.foldEvent(folder, ev("turn/start", { turn: 1 }, 1, 100), W);
  T.foldEvent(folder, ev("tool/call", { callId: "c1", name: "read", arguments: JSON.stringify({ file_path: "/tmp/a.txt" }) }, 2, 101), W);
  T.foldEvent(folder, ev("tool/result", { message: { source: { callId: "c1" }, content: [{ type: "text", text: "file body" }] } }, 3, 102), W);
  T.foldEvent(folder, ev("tool/call", { callId: "c2", name: "bash", arguments: JSON.stringify({ command: "node test.mjs" }) }, 4, 103), W);
  T.foldEvent(folder, ev("tool/result", { message: { source: { callId: "c2" }, isError: true, content: [{ type: "text", text: "boom" }] } }, 5, 104), W);
  T.foldEvent(folder, ev("tool/call", { callId: "c3", name: "grep", arguments: JSON.stringify({ pattern: "dsov" }) }, 6, 105), W);
  const latest = T.buildState(folder, win, 0, "latest");
  assert.equal(latest.todos, null, "no plan in this turn");
  assert.equal(latest.steps.length, 3, "all three tool calls recorded");
  assert.equal(latest.stepsAll.length, 3, "full retained window mirrors the small turn");
  /* chronological: oldest on top, newest at the bottom */
  assert.equal(latest.steps[0].name, "read");
  assert.equal(latest.steps[0].done, true);
  assert.ok(latest.steps[0].error === undefined || latest.steps[0].error === false);
  assert.equal(latest.steps[1].name, "bash");
  assert.equal(latest.steps[1].done, true);
  assert.equal(latest.steps[1].error, true, "failed result flags the step");
  assert.equal(latest.steps[2].name, "grep");
  assert.equal(latest.steps[2].done, false, "running step stays open");
  assert.equal(latest.steps[2].detail, "dsov");
  /* per-turn stats bar counters */
  assert.equal(latest.stats.durationMs, 5, "turn duration spans first to last event");
  assert.equal(latest.stats.toolCalls, 3);
  assert.equal(latest.stats.commands, 1, "bash counted as command");
  assert.equal(latest.stats.errors, 1, "failed result counted");
  assert.equal(latest.stats.files, 0);
  assert.equal(T.formatDuration(45000), "45s");
  assert.equal(T.formatDuration(75000), "1m 15s");
  assert.equal(T.formatDuration(3725000), "1h 02m");
  const all = T.buildState(folder, win, 0, "all");
  assert.equal(all.steps.length, 3, "global step stream mirrors the turn");
  /* a later turn with its own todos hides steps (todos win) */
  T.foldEvent(folder, ev("turn/start", { turn: 2 }, 7, 200), W);
  T.foldEvent(folder, ev("tool/result", { message: { source: { callId: "c3" }, content: [{ type: "text", text: "hits" }] } }, 8, 201), W);
  T.foldEvent(folder, ev("todo/write", { todos: [{ content: "plan item", status: "pending" }] }, 9, 202), W);
  const l2 = T.buildState(folder, win, 0, "latest");
  assert.equal(l2.todos.length, 1, "turn 2 has its own plan");
  assert.equal(l2.steps.length, 0, "cross-turn result does not add steps to turn 2");
  assert.equal(l2.stats.toolCalls, 0, "turn 2 stats stay per-turn");
  assert.equal(l2.stats.durationMs, 2, "turn 2 spans its own events");
  const all2 = T.buildState(folder, win, 0, "all");
  assert.equal(all2.stats.toolCalls, 3, "folder totals aggregate every turn");
  assert.equal(all2.stats.durationMs, 102, "folder spans the whole session window");
  const l1 = T.buildState(folder, win, 0, "turn:1");
  assert.equal(l1.steps.length, 3, "turn 1 keeps its three steps");
  assert.equal(l1.steps.find((s) => s.name === "grep").done, true, "late result closes the running step in turn 1");

  /* 「更多」 panel: per-turn session statistics folded from step/stream/tool events */
  {
    const tr = (key, params) => {
      const template = T.zh[key] === undefined ? key : T.zh[key];
      return params === undefined ? template : template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match));
    };
    const mf = T.createFolder();
    mf.sessionId = "s-more";
    const fold = (type, data, seq, time) => T.foldEvent(mf, ev(type, data, seq, time), W);
    const messageEvent = (turn, step, time, provider, model, usage, tokenTime) => ({
      turn,
      step,
      message: { source: { kind: "model", provider, model }, content: [{ type: "text", text: "ok" }] },
      stream: [{ type: "chunk", time: tokenTime, chunk: { type: "text-delta", index: 0, text: "ok" } }],
      usage,
    });
    fold("turn/start", { turn: 1 }, 1, 1000);
    fold("step/start", { turn: 1, step: 1 }, 2, 1100);
    /* a retried attempt carries billed usage but no visible token */
    fold("assistant/attempt", { turn: 1, step: 1, stream: [{ type: "chunk", time: 1200, chunk: { type: "usage", usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 10 } } }] }, 3, 1250);
    fold("tool/call", { turn: 1, step: 1, callId: "c1", name: "bash", arguments: "{}" }, 4, 1300);
    fold("tool/result", { turn: 1, step: 1, message: { source: { callId: "c1" }, content: [{ type: "text", text: "ok" }] } }, 5, 1350);
    fold("assistant/message", messageEvent(1, 1, 1500, "deepseek-official", "deepseek-flash", { inputTokens: 1000, outputTokens: 200, cacheReadTokens: 800, cacheWriteTokens: 0, totalTokens: 2000 }, 1200), 6, 1500);
    fold("step/end", { turn: 1, step: 1 }, 7, 1550);
    const mid = T.buildState(mf, { hasMore: false, entries: [] }, 0, "latest");
    assert.equal(mid.turnDetail.steps, 1, "only closed steps count");
    assert.equal(mid.turnDetail.toolMs, 50, "tool time pairs call and result");
    fold("step/start", { turn: 1, step: 2 }, 8, 1600);
    fold("assistant/message", messageEvent(1, 2, 1800, "bailian-tp", "qwen-max", { inputTokens: 500, outputTokens: 50, cacheReadTokens: 200 }, 1700), 9, 1800);
    fold("step/end", { turn: 1, step: 2 }, 10, 1850);
    fold("turn/end", { turn: 1 }, 11, 1900);
    fold("turn/start", { turn: 2 }, 12, 2000);
    fold("step/start", { turn: 2, step: 1 }, 13, 2100);
    fold("assistant/message", messageEvent(2, 1, 2300, "deepseek-official", "deepseek-flash", { inputTokens: 50, outputTokens: 5 }, 2200), 14, 2300);
    fold("step/end", { turn: 2, step: 1 }, 15, 2350);
    fold("turn/end", { turn: 2 }, 16, 2400);

    const latest = T.buildState(mf, { hasMore: false, entries: [] }, 0, "latest");
    const first = T.buildState(mf, { hasMore: false, entries: [] }, 0, "turn:1");
    const all = T.buildState(mf, { hasMore: false, entries: [] }, 0, "all");
    assert.equal(latest.turnDetail.turn, 2, "latest scope shows the latest turn");
    assert.equal(latest.turnDetail.steps, 1);
    assert.equal(latest.turnDetail.llmMs, 200, "model time spans step/start to the assembled message");
    assert.equal(latest.turnDetail.ttftMs, 100);
    assert.equal(latest.turnDetail.decodeMs, 100);
    assert.equal(latest.turnDetail.decodeTokens, 5);
    assert.deepEqual(latest.turnDetail.models, ["deepseek-official/deepseek-flash"]);
    assert.equal(latest.turnDetail.tokens.total, 55, "missing cache buckets count as zero");
    assert.equal(latest.turnDetail.firstTokenMs, 100, "first token measured from the turn's first step/start");
    assert.equal(first.turnDetail.turn, 1, "a pinned turn keeps its own figures");
    assert.equal(first.turnDetail.steps, 2);
    assert.equal(first.turnDetail.llmMs, 600, "both steps' model time");
    assert.equal(first.turnDetail.toolMs, 50);
    assert.equal(first.turnDetail.ttftMs, 200);
    assert.equal(first.turnDetail.ttftSteps, 2);
    assert.equal(first.turnDetail.decodeMs, 400);
    assert.equal(first.turnDetail.decodeTokens, 250);
    assert.deepEqual(first.turnDetail.models, ["deepseek-official/deepseek-flash", "bailian-tp/qwen-max"], "routes in first-seen order");
    assert.deepEqual(first.turnDetail.tokens, { input: 1500, output: 250, cacheRead: 1000, cacheWrite: 0, reasoning: 0, total: 2750 }, "token buckets follow the assembled messages");
    assert.equal(first.turnDetail.firstTokenMs, 100, "a later step's token never replaces the turn's first token");
    assert.equal(all.turnDetail.scope, "all");
    assert.equal(all.turnDetail.turns, 2, "turns with a closed step");
    assert.equal(all.turnDetail.steps, 3, "steps sum across turns");
    assert.equal(all.turnDetail.llmMs, 800);
    assert.equal(all.turnDetail.toolMs, 50);
    assert.equal(all.turnDetail.decodeTokens, 255);
    assert.equal(all.turnDetail.tokens.total, 2805);
    assert.equal(all.turnDetail.firstTokenMs, null, "aggregated scopes have no single turn start");

    const rows = T.turnDetailRows(all.turnDetail, tr);
    const valueOf = (key) => {
      const row = rows.find((entry) => entry.key === key);
      return row === undefined ? undefined : row.value;
    };
    assert.equal(valueOf("turns"), "2 轮");
    assert.equal(valueOf("steps"), "3 步");
    assert.equal(valueOf("model"), "deepseek-official/deepseek-flash, bailian-tp/qwen-max");
    assert.equal(valueOf("tokenTotal"), "2.8K tok");
    assert.equal(valueOf("cacheHit"), "39.2%");
    assert.equal(valueOf("input"), "1,550 tok", "uncached input only");
    assert.equal(valueOf("output"), "255 tok");
    assert.equal(rows.find((entry) => entry.key === "tokensHead").section, true, "token usage is its own group");
    assert.equal(valueOf("firstToken"), undefined, "the all scope has no first-token row");
    assert.ok(
      rows.filter((entry) => entry.section !== true).every((entry) => typeof entry.hint === "string" && entry.hint !== "" && entry.hint !== entry.label),
      "every all-scope row explains its calculation on hover"
    );
    const turnRows = T.turnDetailRows(first.turnDetail, tr);
    assert.equal(turnRows.find((entry) => entry.key === "turns"), undefined, "a single turn has no turn count row");
    assert.equal(turnRows.find((entry) => entry.key === "steps").value, "2 步");
    assert.equal(turnRows.find((entry) => entry.key === "llm").value, "0.6s");
    assert.equal(turnRows.find((entry) => entry.key === "cacheHit").value, "40%");
    assert.equal(turnRows.find((entry) => entry.key === "firstToken").value, "0.1s", "turn first token latency sits with the model rows");
    assert.equal(turnRows.find((entry) => entry.key === "firstToken").hint, tr("stats.more.firstTokenHint"), "hover text comes from the locale dictionary");
    assert.ok(
      turnRows.filter((entry) => entry.section !== true).every((entry) => typeof entry.hint === "string" && entry.hint !== ""),
      "every turn-scope row explains its calculation on hover"
    );
    const hinted = turnRows.filter((entry) => entry.section !== true && entry.key !== "tokenTotal").map((entry) => entry.hint);
    assert.equal(new Set(hinted).size, hinted.length, "each row carries its own rule text");
    assert.equal(T.turnDetailRows(null, tr).length, 0, "missing metrics yield no rows");
    assert.equal(T.turnDetailFor(mf, "turn:9", 2), null, "an unknown turn has no detail");

    /* formatting helpers shared with the host pills */
    assert.equal(T.formatTokensCompact(517), "517");
    assert.equal(T.formatTokensCompact(12200), "12.2K");
    assert.equal(T.formatTokensCompact(1200000), "1.2M");
    assert.equal(T.formatTokenGroups(1650), "1,650");
    assert.equal(T.formatTokensPerSecond(9.54), "9.5");
    assert.equal(T.formatTokensPerSecond(62.4), "62");
    assert.equal(T.formatDurationPrecise(45200), "45.2s");
    assert.equal(T.formatDurationPrecise(75000), "1m 15s");
    assert.equal(T.cacheHitPercentOf({ input: 0, cacheRead: 0, cacheWrite: 0 }), null, "no prompt input means no cache reading");
    assert.equal(T.cacheHitPercentOf({ input: 4, cacheRead: 9996, cacheWrite: 0 }), 99.9, "a partial hit never reads as 100%");
    assert.equal(T.cacheHitPercentOf({ input: 0, cacheRead: 100, cacheWrite: 0 }), 100, "a full hit reads as 100%");
  }

  /* nav-scope linkage store */
  const before = T.readNavScope();
  T.requestNavScope("turn:5");
  const after = T.readNavScope();
  assert.equal(after.rev, before.rev + 1, "request bumps the revision");
  assert.equal(after.selection, "turn:5");

  /* todo → composer rerun prompt template */
  const prompt = T.rerunPrompt(3, "运行测试");
  assert.ok(prompt.startsWith("请查看当前任务的完整 TODO 计划，重新执行以下指定步骤："), "template head");
  assert.ok(prompt.includes("**目标步骤：3. 运行测试**"), "numbered step interpolated");
  assert.ok(prompt.endsWith("**请直接执行，不要只提供方案。**"), "template tail");
  assert.equal(prompt.split("\n").length, 13, "13 template lines");
  for (const n of [1, 2, 3, 4, 5, 6]) assert.ok(prompt.includes(`\n${n}. `), `requirement line ${n}`);
  assert.equal(T.rerunPrompt(2, "写文档", "重跑第 {index} 步：{content}（{index}）"), "重跑第 2 步：写文档（2）", "custom template placeholders substituted");
  assert.ok(T.rerunPrompt(1, "x", "   ").startsWith("请查看当前任务的完整 TODO 计划"), "blank template falls back to the default");
  assert.equal(T.teamStepKey("spawn_teammate", { name: "a", description: "d" }), "a", "spawn key is the teammate name");
  assert.equal(T.teamStepKey("team_task_create", { subject: "s" }), "s", "task key is the subject");
  assert.equal(T.teamStepKey("subagent_fork", { description: "d", prompt: "p" }), "d", "subagent key is the description");
  assert.equal(T.teamStepKey("bash", { command: "ls" }), undefined, "other tools carry no team key");

  /* approval asked/decided fold into a milestone step; turnEnd/todoHistory back the timeline */
  {
    const f = T.createFolder();
    f.sessionId = "s";
    T.foldEntry(f, { type: "durable", event: { type: "turn/start", seq: 1, time: 1000, data: { turn: 1 } } }, "/w");
    T.foldEntry(f, { type: "durable", event: { type: "approval/asked", seq: 2, time: 1100, data: { id: "ap1", toolName: "plugin_manager", reason: "escalate" } } }, "/w");
    let st = T.buildState(f, { hasMore: false, entries: [] }, 0, "latest");
    let ap = st.stepsAll.find((s) => s.name === "approval");
    assert.ok(ap, "approval asked folds into a step");
    assert.equal(ap.done, false, "pending until decided");
    assert.equal(ap.detail, "plugin_manager");
    T.foldEntry(f, { type: "durable", event: { type: "approval/decided", seq: 3, time: 1200, data: { id: "ap1", outcome: "allowed-once" } } }, "/w");
    st = T.buildState(f, { hasMore: false, entries: [] }, 0, "latest");
    ap = st.stepsAll.find((s) => s.name === "approval");
    assert.equal(ap.done, true, "decided marks the step done");
    assert.equal(ap.detail, "plugin_manager · allowed-once", "outcome appended");
    assert.notEqual(ap.error, true, "allowed is not an error");
    T.foldEntry(f, { type: "durable", event: { type: "approval/asked", seq: 4, time: 1300, data: { id: "ap2", toolName: "bash", reason: "rm" } } }, "/w");
    T.foldEntry(f, { type: "durable", event: { type: "approval/decided", seq: 5, time: 1400, data: { id: "ap2", outcome: "denied" } } }, "/w");
    st = T.buildState(f, { hasMore: false, entries: [] }, 0, "latest");
    const denied = st.stepsAll.find((s) => s.callId === "approval-ap2");
    assert.equal(denied.error, true, "denied approval flags error");
    assert.equal(st.turnEnd, 1400, "turnEnd exposed for the timeline");
    assert.ok(Array.isArray(st.todoHistory), "todoHistory exposed for scrubbing");
  }

  /* viking ref naming: skills by folder name, dirs vs files distinguished */
  assert.equal(T.vikingLabel("viking://agent/skills/xunshan-api-migration/SKILL.md"), "xunshan-api-migration", "SKILL.md reads as the skill name");
  /* labels are composed with the runtime locale prefix, so assert on the stable parts */
assert.ok(T.vikingLabel("viking://user/demo/memories/entities/软件/会议助手.md").endsWith("会议助手"), "entity memory keeps its leaf name");
assert.ok(T.vikingLabel("viking://user/demo/memories/entities/软件/会议助手.md").includes(" · "), "entity memory is prefixed by its tree");
assert.ok(T.vikingLabel("viking://user/demo/peers/deepseek-workspace/memories/events/2026/10/29").endsWith("2026-10-29"), "a dated memory folder reads as its day, not its last segment");
assert.ok(T.vikingLabel("viking://user/demo/peers/deepseek-workspace/memories/events/2026/10/29") !== "29", "the bare day number never becomes the label");
assert.equal(
  T.vikingLabel("viking://user/demo/memories/events/2026/10/29/四项前端优化回归验证通过.md"),
  `四项前端优化回归验证通过 · 2026-10-29`,
  "a dated memory file reads as its title plus the day"
);
assert.ok(T.vikingLabel("viking://user/demo/memories/preferences/pnpm脚本运行方式.md").endsWith("pnpm脚本运行方式"), "preferences keep their own name");
  assert.equal(T.vikingRefKind("viking://agent/skills/foo/SKILL.md"), "skill", "SKILL.md folds as a skill ref");
  assert.equal(T.vikingRefKind("viking://agent/skills/foo"), "skill", "skill folder folds as a skill ref");
  assert.equal(T.vikingRefKind("viking://user/demo/memories/x.md"), "memory-file", "memory paths stay memory-file");
  assert.equal(T.vikingIsDir("viking://resources/projects/demo/"), true, "trailing slash is a dir");
  assert.equal(T.vikingIsDir("viking://resources/projects/demo"), true, "extensionless leaf is a dir");
  assert.equal(T.vikingIsDir("viking://resources/projects/demo.md"), false, "dotted leaf is a file");

  /* compact-checkpoint folds into an anchored key step, not a context reference */
  {
    const f = T.createFolder();
    f.sessionId = "s";
    T.foldEntry(f, { type: "durable", event: { type: "turn/start", seq: 1, time: 1000, data: { turn: 1 } } }, "/w");
    T.foldEntry(
      f,
      {
        type: "durable",
        event: {
          type: "user/message",
          seq: 2,
          time: 2000,
          data: { source: { kind: "compact-checkpoint", compactionId: "abc" }, content: [{ type: "text", text: "x".repeat(4096) }] },
          surfaceOp: { op: "replace", startSeq: 1, endSeq: 1 },
        },
      },
      "/w"
    );
    let st = T.buildState(f, { hasMore: false, entries: [] }, 0, "latest");
    const compact = st.stepsAll.find((step) => step.name === "compact-checkpoint");
    assert.ok(compact, "compaction folded as a step");
    assert.equal(compact.teamKey, "compact:abc", "anchored through a unique teamKey");
    assert.equal(compact.done, true, "compaction step is instantly complete");
    assert.equal(compact.detail, "≈4 KB", "detail reports the summary size");
    /* push the compaction out of the recent window: without pinning it scrolls away */
    for (let i = 0; i < 7; i += 1) {
      T.foldEntry(f, { type: "durable", event: { type: "tool/call", seq: 10 + i * 2, time: 3000 + i, data: { callId: `x${i}`, name: "read", arguments: "{}" } } }, "/w");
      T.foldEntry(f, { type: "durable", event: { type: "tool/result", seq: 11 + i * 2, time: 3001 + i, data: { message: { source: { callId: `x${i}` }, content: [] } } } }, "/w");
    }
    st = T.buildState(f, { hasMore: false, entries: [] }, 0, "latest");
    assert.equal(st.steps.some((step) => step.name === "compact-checkpoint"), false, "milestone steps do not pin by default");
    assert.ok(st.milestones.some((step) => step.name === "compact-checkpoint"), "milestone lane retains the compaction for optional pinning");
    assert.equal(st.references.length, 0, "no duplicate context reference for the checkpoint");
  }

  /* planTodoAttachments: delegates nest under the todo they textually match */
  {
    const todos = [
      { content: "Audit sanitization coverage", status: "in_progress" },
      { content: "Write docs", status: "pending" },
      { content: "Ship release", status: "pending" },
    ];
    const members = [{ id: "m1", name: "sanitization-auditor", description: "", phase: "active", time: 5 }];
    const tasks = [
      { id: "t1", subject: "Audit sanitization coverage", status: "in_progress", ownerId: "m1", time: 6 },
      { id: "t2", subject: "Unrelated chore", status: "pending", time: 7 },
    ];
    const subs = [{ childId: "s1", label: "write docs helper", status: "", mode: "", time: 8 }];
    const plan = T.planTodoAttachments(todos, members, tasks, subs);
    assert.equal(plan.size, 2, "two todos gathered a delegate; the unmatched task stays flat");
    const first = plan.get(0);
    assert.equal(first.length, 1);
    assert.equal(first[0].kind, "member", "member matched through its owned task subject");
    assert.equal(first[0].owned.length, 1, "the owned task travels with the member");
    assert.equal(first[0].owned[0].id, "t1");
    const second = plan.get(1);
    assert.equal(second.length, 1);
    assert.equal(second[0].kind, "sub", "subagent matched by label containment");
    assert.equal(second[0].record.childId, "s1");
    assert.equal(plan.has(2), false, "todo without a delegate gets no attachment");
    assert.deepEqual([...T.planTodoAttachments([], members, tasks, subs).keys()], [], "no todos, no attachments");
  }
  assert.equal(T.insertIntoComposer("x"), "failed", "without composer or clipboard the helper reports failure");

  /* reference type filter store + display grouping */
  assert.deepEqual(T.getRefTypes(), [], "type filter starts empty (no stored value in Node)");
  T.setRefTypes(["skill", "memory-file", "skill"]);
  assert.deepEqual(T.getRefTypes(), ["memory-file", "skill"], "deduped and sorted");
  T.setRefTypes([]);
  assert.deepEqual(T.getRefTypes(), [], "cleared");
  assert.equal(T.refDisplayType({ kind: "memory-file" }), "memory", "memory-file groups with memory");
  assert.equal(T.refDisplayType({ kind: "skill" }), "skill");
  assert.equal(T.refDisplayType(null), "");

  /* URI-guard notices are meta text: no refs extracted from them */
  const guardText = '[OpenViking memory plugin] URI guard: this shell command contains the viking:// URI viking://user/c/plan.md。还有.\nExample: mcp__openviking__read(uris="viking://user/c/plan.md。还有")';
  assert.deepEqual(T.contextDetail({ kind: "plugin:openviking-memory" }, [{ type: "text", text: guardText }]), [], "guard message yields no references");
  assert.deepEqual(T.extractVikingUris('Example: read(uris="viking://user/c/plan.md。还有")'), ["viking://user/c/plan.md"], "quoted capture trims at CJK punctuation");
}

/* scenario 11: agent-team folding (members, shared board tasks, subagents) */
{
  const ev = (type, data, seq, time) => ({ type, data, seq, time });
  const W = "/w";
  const win = { hasMore: false, entries: [] };
  const folder = T.createFolder();
  folder.sessionId = "s-team";
  T.foldEvent(folder, ev("turn/start", { turn: 1 }, 1, 100), W);
  T.foldEvent(folder, ev("tool/call", { callId: "c-spawn", name: "spawn_teammate", arguments: JSON.stringify({ name: "verifier", description: "验证者", prompt: "p" }) }, 9, 99), W);
  T.foldEvent(folder, ev("team/task", { teamId: "t", task: { id: "task-1", revision: 1, subject: "验证", description: "desc", status: "pending", blockedBy: [], writeScopes: ["a.mjs"] } }, 2, 101), W);
  T.foldEvent(folder, ev("team/member", { teamId: "t", member: { id: "m1", name: "verifier", description: "验证者", provider: "spawn", context: "fresh", phase: "provisioning" } }, 3, 102), W);
  T.foldEvent(folder, ev("team/member", { teamId: "t", member: { id: "m1", name: "verifier", description: "验证者", provider: "spawn", context: "fresh", phase: "active" } }, 4, 103), W);
  T.foldEvent(folder, ev("team/task", { teamId: "t", task: { id: "task-1", revision: 2, subject: "验证", description: "desc", status: "in_progress", ownerId: "m1", blockedBy: [], writeScopes: ["a.mjs"] } }, 5, 104), W);
  T.foldEvent(folder, ev("subagent/catalog", { childId: "m1", label: "验证者", mode: "continuable" }, 6, 105), W);
  T.foldEvent(folder, ev("subagent/catalog", { childId: "x9", label: "研究子代理", mode: "continuable" }, 7, 106), W);
  const latest = T.buildState(folder, win, 0, "latest");
  assert.equal(latest.team.members.length, 1, "member upserted once");
  const spawnStep = latest.steps.find((step) => step.name === "spawn_teammate");
  assert.ok(spawnStep !== undefined, "spawn step recorded");
  assert.equal(spawnStep.teamKey, "verifier", "spawn step carries the teammate name for nesting");
  /* anchor pinning: later filler calls must not evict the spawn anchor from the view */
  for (let i = 0; i < 7; i += 1) {
    T.foldEvent(folder, ev("tool/call", { callId: `c-fill-${i}`, name: "bash", arguments: JSON.stringify({ command: `echo ${i}` }) }, 20 + i, 200 + i), W);
    T.foldEvent(folder, ev("tool/result", { callId: `c-fill-${i}`, result: "ok", isError: false }, 40 + i, 201 + i), W);
  }
  const pinned = T.buildState(folder, win, 0, "latest");
  assert.equal(pinned.steps.length, 7, "six recent steps plus the pinned spawn anchor");
  assert.equal(pinned.steps[0].name, "spawn_teammate", "anchor stays first, chronologically");
  assert.equal(pinned.steps[0].teamKey, "verifier");
  assert.equal(pinned.stepsAll.length, 8, "full window keeps spawn plus all seven fillers under the raised cap");
  assert.equal(pinned.stepsAll[0].name, "spawn_teammate", "window order stays chronological");
  assert.equal(latest.team.members[0].phase, "active", "latest phase wins");
  assert.equal(latest.team.members[0].firstTime, 102, "first observation time kept");
  assert.equal(latest.team.tasks.length, 1);
  assert.equal(latest.team.tasks[0].status, "in_progress", "latest revision wins");
  assert.equal(latest.team.tasks[0].ownerId, "m1");
  assert.equal(latest.team.tasks[0].revision, 2);
  assert.deepEqual(latest.team.subagents.map((sub) => sub.childId), ["x9"], "team members are filtered out of the subagent list");
  /* turn isolation: turn 2 has no team activity */
  T.foldEvent(folder, ev("turn/start", { turn: 2 }, 8, 200), W);
  const l2 = T.buildState(folder, win, 0, "latest");
  assert.deepEqual(l2.team, { members: [], tasks: [], subagents: [] }, "turn 2 sees no team records");
  const all = T.buildState(folder, win, 0, "all");
  assert.equal(all.team.tasks.length, 1, "folder level keeps the task");
  const empty = T.buildState(T.createFolder(), win, 0, "latest");
  assert.deepEqual(empty.team, { members: [], tasks: [], subagents: [] }, "empty state team shape");
}


/* ---- 11. 「新标签打开」落到宿主自己的 Markdown 文档页 --------------------- */
{
  /* the plan banner's 「打开」 reveals the plan plugin's preview page; the same
     plugin also serves caller-supplied Markdown under a temporary address, so our
     documents open on the same page instead of a lookalike. */
  const calls = [];
  const sidebar = { openResource: (address, options) => calls.push({ address, options }) };
  const runtimeOf = (right) => ({ t: (key) => key, ctx: { sidebarRight: right, sessions: { subagentAddress: () => undefined } } });
  const sessionId = "s-doc";
  const text = "## 本轮结论\n\n这段完整答复应当作为文档由宿主的文档页呈现。";
  const previewKey = T.rememberContextPreview(sessionId, "conclusion|7", "第 7 轮结论", text, "conclusion");
  const artifact = { kind: "conclusion", title: "第 7 轮结论", turn: 7, previewKey, path: "conclusion:7" };

  assert.equal(T.documentAddress(sessionId, "conclusion:7"), "dsh-resource://plan-review/s-doc/conclusion%3A7", "document address");
  assert.ok(/^dsh-resource:\/\/plan-review\/[^/?#]+\/[^/?#]+$/.test(T.documentAddress(sessionId, "conclusion:7")), "plan plugin accepts the address shape");
  assert.equal(T.documentAddress("", "x"), undefined, "empty session makes no address");
  assert.equal(T.documentAddress(sessionId, ""), undefined, "empty key makes no address");
  assert.equal(T.openNativeDocument(sessionId, "conclusion:7", "t", ""), false, "empty markdown never opens");

  T.__setRuntime(runtimeOf(sidebar));
  T.openArtifact({ sessionId }, artifact, null);
  assert.equal(calls.length, 1, "one page per click");
  /* the plugin's own tab is restorable (its body is mirrored to localStorage);
     the host plan-review page keeps its payload in tab params only, and a reload
     would leave the expired 「计划」 page behind — so it is the fallback now. */
  assert.ok(calls[0].address.startsWith("dsh-resource://overview-context/"), `restorable preview tab: ${calls[0].address}`);
  assert.equal(calls[0].options, undefined, "no ephemeral payload needed: the body resolves from the store");

  /* sidebar that cannot open tabs at all: the host document page is the last resort */
  calls.length = 0;
  const throwing = {
    openResource: (address, options) => {
      calls.push({ address, options });
      if (address.startsWith("dsh-resource://overview-context/")) throw new Error("sidebarRight: no registered tab type claims it");
    },
  };
  T.__setRuntime(runtimeOf(throwing));
  T.openArtifact({ sessionId }, artifact, null);
  assert.equal(calls.length, 2, "plugin tab attempt then the host document page");
  assert.ok(calls[1].address.startsWith("dsh-resource://plan-review/"), `document fallback: ${calls[1].address}`);
  assert.equal(calls[1].options.params.planReview.markdown, text, "fallback still hands the markdown over");

  /* plan artifacts: the banner's own address first, the document page next */
  calls.length = 0;
  T.__setRuntime(runtimeOf(sidebar));
  const planPreview = T.rememberContextPreview(sessionId, "plan|9", "P", "# P", "plan");
  T.openArtifact({ sessionId }, { plan: true, planCallId: "call-9", planTitle: "P", previewKey: planPreview }, null);
  assert.equal(calls.length, 1, "plan opens one page");
  assert.equal(calls[0].address, "dsh-resource://plan/s-doc/call-9", "plan page is the banner address");

  /* the fallback page copies the host Markdown document page's geometry */
  assert.ok(clientSource.includes(".dsov-docPage{box-sizing:border-box;height:100%;padding:20px 24px 40px"), "document page padding 20/24/40");
  assert.ok(clientSource.includes(".dsov-docDocument{min-width:0;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere;font-size:14px;line-height:1.75"), "document body type");
  assert.ok(!clientSource.includes(".dsov-docPanel{"), "old panel shell gone");
  assert.ok(clientSource.includes('"sidebar.right.pane.tab.title"') && clientSource.includes("ContextTabTitle"), "tab chip carries the file glyph");
  T.__setRuntime(null);
}


/* ---- 12. 「本轮结论」只在本轮结束后出现 -------------------------------- */
{
  const ev = (type, data, seq, time) => ({ type, data, seq, time });
  const W = "/w";
  const win = { hasMore: false, entries: [] };
  const folder = T.createFolder();
  folder.sessionId = "s-timing";
  const fold = (entry) => T.foldEvent(folder, entry, W);
  const MID = "第一段中间答复：这一轮还没结束，不应该出现在产物里的结论文档。";
  const FINAL = "本轮收尾答复：这才是完成后应该作为结论展示的内容。";
  fold(ev("turn/start", { turn: 1 }, 1, 100));
  fold(ev("assistant/message", { message: { content: [{ type: "text", text: MID }] } }, 2, 110));
  const mid = T.buildState(folder, win, 0, "latest");
  assert.equal(mid.conclusion, null, "running turn publishes no conclusion");
  assert.equal(mid.artifacts.length, 0, "no conclusion row while the turn runs");
  assert.equal(T.buildState(folder, win, 0, "all").conclusion, null, "all scope also waits for the turn to end");
  fold(ev("tool/call", { callId: "c1", name: "bash", arguments: "{}" }, 3, 120));
  fold(ev("tool/result", { message: { source: { callId: "c1" }, content: [{ type: "text", text: "ok" }] } }, 4, 130));
  assert.equal(T.buildState(folder, win, 0, "latest").conclusion, null, "tool work mid-turn publishes nothing");
  fold(ev("assistant/message", { message: { content: [{ type: "text", text: FINAL }] } }, 5, 140));
  assert.equal(T.buildState(folder, win, 0, "latest").conclusion, null, "the closing reply alone is not enough");
  fold(ev("turn/end", { turn: 1 }, 6, 150));
  const done = T.buildState(folder, win, 0, "latest");
  assert.ok(done.conclusion !== null, "turn/end publishes the conclusion");
  assert.equal(T.readContextPreview(done.conclusion.previewKey).text, FINAL, "the closing reply becomes the conclusion, not an earlier one");
  assert.equal(done.conclusion.ended, true);
  assert.equal(done.artifacts[0].kind, "conclusion", "conclusion leads the artifacts");
  assert.equal(T.buildState(folder, win, 0, "all").conclusion.turn, 1, "all scope keeps the completed turn");
  /* a later running turn must not overwrite the last completed conclusion */
  fold(ev("turn/start", { turn: 2 }, 7, 200));
  fold(ev("assistant/message", { message: { content: [{ type: "text", text: "第二轮刚开始的中间答复，不该顶掉第一轮的结论。" }] } }, 8, 210));
  assert.equal(T.buildState(folder, win, 0, "latest").conclusion, null, "turn 2 has no conclusion yet");
  assert.equal(T.buildState(folder, win, 0, "all").conclusion.turn, 1, "all scope keeps the last completed conclusion");
  /* a short closing line is still the conclusion when nothing followed it */
  fold(ev("tool/call", { callId: "c2", name: "bash", arguments: "{}" }, 9, 220));
  fold(ev("tool/result", { message: { source: { callId: "c2" }, content: [{ type: "text", text: "ok" }] } }, 10, 230));
  fold(ev("assistant/message", { message: { content: [{ type: "text", text: "完成。" }] } }, 11, 240));
  assert.equal(T.buildState(folder, win, 0, "latest").conclusion, null, "still waiting for turn/end");
  fold(ev("turn/end", { turn: 2 }, 12, 250));
  const shortDone = T.buildState(folder, win, 0, "latest").conclusion;
  assert.equal(T.readContextPreview(shortDone.previewKey).text, "完成。", "a short closing line still becomes the conclusion");
  /* a turn that never emits turn/end never publishes anything */
  fold(ev("turn/start", { turn: 3 }, 13, 300));
  fold(ev("assistant/message", { message: { content: [{ type: "text", text: "第三轮还在跑，没有 turn/end 就不该有结论。" }] } }, 14, 310));
  assert.equal(T.buildState(folder, win, 0, "latest").conclusion, null, "no turn/end, no conclusion");
  assert.equal(T.buildState(folder, win, 0, "all").conclusion.turn, 2, "an unfinished turn never overrides the completed one");
  /* a provisional short line (tool work came after it) is not turned into a document */
  const folder2 = T.createFolder();
  folder2.sessionId = "s-timing2";
  const fold2 = (entry) => T.foldEvent(folder2, entry, W);
  fold2(ev("turn/start", { turn: 1 }, 1, 100));
  fold2(ev("assistant/message", { message: { content: [{ type: "text", text: "先跑一下测试。" }] } }, 2, 110));
  fold2(ev("tool/call", { callId: "c9", name: "bash", arguments: "{}" }, 3, 120));
  fold2(ev("tool/result", { message: { source: { callId: "c9" }, content: [{ type: "text", text: "ok" }] } }, 4, 130));
  fold2(ev("turn/end", { turn: 1 }, 5, 140));
  assert.equal(T.buildState(folder2, win, 0, "latest").conclusion, null, "a status line followed by tool work is not a document");
}

/* --- turn-conclusion tab: only a live-observed finish may auto-open --- */
{
  const guard = { ready: false, opened: new Set(), sawRunning: false };
  const ended = (turn) => ({ turn, ended: true, previewKey: `k${turn}`, title: `T${turn}` });
  /* first paint already carries the latest conclusion (small session, single flush) */
  assert.equal(T.conclusionAutoOpenKey(guard, ended(3), "s1", false), null, "conclusion present at first paint never opens");
  /* refresh with a late flush: first paint has no conclusion, it arrives afterwards */
  const refresh = { ready: false, opened: new Set(), sawRunning: false };
  assert.equal(T.conclusionAutoOpenKey(refresh, null, "s1", false), null, "first paint without a conclusion marks ready");
  assert.equal(T.conclusionAutoOpenKey(refresh, ended(4), "s1", false), null, "replayed conclusion after the first paint never opens");
  assert.equal(T.conclusionAutoOpenKey(refresh, ended(4), "s1", true), null, "the same replay stays closed even if the session runs later");
  /* live: mounted idle on turn 4, a new turn 5 starts and finishes */
  const live = { ready: false, opened: new Set(), sawRunning: false };
  assert.equal(T.conclusionAutoOpenKey(live, null, "s1", false), null, "idle first paint");
  assert.equal(T.conclusionAutoOpenKey(live, ended(5), "s1", true), "s1|5", "a watched finish opens its conclusion once");
  assert.equal(T.conclusionAutoOpenKey(live, ended(5), "s1", true), null, "the same turn never opens twice");
  /* a wrap-up message without turn/end is not a conclusion record at all */
  assert.equal(T.conclusionAutoOpenKey({ ready: true, opened: new Set(), sawRunning: true }, null, "s1", true), null, "no record, no tab");
}

/* --- subagent surfaces only for live subagent work or real subagent calls --- */
{
  /* the reported bug: a compaction milestone carries a teamKey, which used to be
     read as "a subagent took part" in single-agent conversations */
  const compactOnly = { team: { members: [], tasks: [], subagents: [] }, stepsAll: [{ name: "compact", teamKey: "compact:1", milestone: true }] };
  assert.equal(T.subagentWorkInScope(compactOnly), false, "a compaction milestone alone is not subagent work");
  assert.equal(T.subagentWorkInScope({ team: { members: [], tasks: [], subagents: [{ childId: "c1", label: "cordis" }] }, stepsAll: [] }), true, "a subagent-catalog record keeps the identity row");
  assert.equal(T.subagentWorkInScope({ team: { members: [], subagents: [] }, stepsAll: [{ name: "bash" }] }), false, "plain tool work is not subagent work");
  assert.equal(T.subagentWorkInScope({ team: { members: [], subagents: [] }, stepsAll: [{ name: "subagent_fork" }] }), true, "a subagent call in scope counts");
  assert.equal(T.subagentWorkInScope({ team: { members: [], subagents: [] }, stepsAll: [{ name: "team_task_create" }] }), true, "a team task call counts");
  assert.equal(T.subagentWorkInScope({ team: { members: [{ id: "m1" }], subagents: [] }, stepsAll: [] }), true, "agent-team members count");
  assert.equal(T.subagentWorkInScope(null), false, "no summary, no work");
}
{

}
/* --- document tabs survive a reload (conclusion / plan previews) --- */
{
  const key = "s-doc-restore|conclusion|9";
  T.persistDocPreview(key, { title: "第 9 轮结论", text: "# 结论\n\n正文", kind: "conclusion" });
  assert.equal(T.readDocPreviewStore().some((item) => item[0] === key), true, "document snapshot written to localStorage");
  /* a fresh page has an empty in-memory map: reading the tab body must revive it */
  const revived = T.readContextPreview(key);
  assert.ok(revived !== null && revived.text.includes("正文") && revived.title === "第 9 轮结论", "restored tab rehydrates from localStorage");
}

/* --- session role: forks are not subagents --- */
{
  const mk = (byId, ids, address, catalog) => ({
    t: (key) => key,
    ctx: {
      sessions: {
        list: { getSnapshot: () => ({ ids, byId, phase: "ready", projectionsBySession: catalog === undefined ? {} : { "s-main": { values: { subagentCatalog: catalog } } } }) },
        subagentAddress: (id) => (typeof address === "function" ? address(id) : address),
      },
    },
  });
  /* a branched/forked conversation: parentSessionId set, origin undefined — the host
     still returns a subagent address for it, which used to show a 「子代理」 badge */
  const forked = mk(
    { "s-branch": { sessionId: "s-branch", parentSessionId: "s-main", origin: undefined, title: "分叉会话" }, "s-main": { sessionId: "s-main", title: "主会话" } },
    ["s-main", "s-branch"],
    { parentSessionId: "s-main", childSessionId: "s-branch", mode: "fork" }
  );
  T.__setRuntime(forked);
  assert.equal(T.sessionRoleOf("s-branch").kind, "main", "a fork is a main session, not a subagent");
  /* a real subagent session */
  const sub = mk(
    { "s-sub": { sessionId: "s-sub", parentSessionId: "s-main", origin: "subagent", title: "子任务" }, "s-main": { sessionId: "s-main", title: "主会话" } },
    ["s-main", "s-sub"],
    { parentSessionId: "s-main", childSessionId: "s-sub", mode: "fork" }
  );
  T.__setRuntime(sub);
  const role = T.sessionRoleOf("s-sub");
  assert.equal(role.kind, "sub", "an origin=subagent session is a subagent");
  assert.equal(role.parentId, "s-main", "subagent keeps its parent link");
  assert.equal(role.parentTitle, "主会话", "parent title comes from the list row title");
  /* children: only origin=subagent rows resolve as children (not forks), catalog still counts */
  const parent = mk(
    {
      "s-main": { sessionId: "s-main", title: "主会话" },
      "s-sub": { sessionId: "s-sub", parentSessionId: "s-main", origin: "subagent", title: "子任务" },
      "s-branch": { sessionId: "s-branch", parentSessionId: "s-main", origin: undefined, title: "分叉" },
    },
    ["s-main", "s-sub", "s-branch"],
    undefined,
    [{ id: "s-cat", title: "catalog 子代理", mode: "fork" }]
  );
  T.__setRuntime(parent);
  const childIds = T.sessionRoleOf("s-main").children.map((child) => child.id).sort();
  assert.deepEqual(childIds, ["s-cat", "s-sub"], "forked sessions are not children; catalog entries are");
  /* live store rows use parentId + displayTitle (not parentSessionId/title) */
  const live = mk(
    {
      "s-main": { id: "s-main", displayTitle: "主会话", running: false },
      "s-sub2": { id: "s-sub2", displayTitle: "子任务二", parentId: "s-main", origin: "subagent", running: true },
      "s-fork2": { id: "s-fork2", displayTitle: "分叉二", parentId: "s-main", running: false },
    },
    ["s-main", "s-sub2", "s-fork2"],
    () => undefined
  );
  T.__setRuntime(live);
  const liveRole = T.sessionRoleOf("s-sub2");
  assert.equal(liveRole.kind, "sub", "store-row subagent (parentId + origin) classifies as subagent");
  assert.equal(liveRole.parentTitle, "主会话", "parent displayTitle resolves");
  assert.deepEqual(T.sessionRoleOf("s-main").children.map((child) => child.id), ["s-sub2"], "fork row is not a child; subagent row is");
  assert.equal(T.sessionRoleOf("s-fork2").kind, "main", "fork row without origin stays main");
  T.__setRuntime({ t: (key) => key, ctx: { sessions: { list: { getSnapshot: () => null }, subagentAddress: () => undefined } } });
}

console.log(`\nchecked ${logs.length} session log(s):`);
for (const log of logs) console.log(`  ${log}`);

/* ---- 13. 子代理位置 / 步骤窗口 / 子代理概览导航 / 结论页渲染一致性 ---------- */
{
  /* A) 团队委派挂到「委派」这条 todo 下：IDF 词重叠 + 当时进行中的 todo 偏好 */
  const todos = [
    { content: "侦察项目与 Litho(deepwiki-rs) 运行方式、校验 LLM 通道", status: "completed" },
    { content: "建立 Litho staging 副本与 litho.toml（含多端聚合知识注入）", status: "in_progress" },
    { content: "委派两路代码分析（直播域 / 平台与边界层）产出知识底稿", status: "in_progress" },
    { content: "编写多端聚合知识文档并注入 Litho", status: "pending" },
    { content: "启动 Litho 生成文档（4175s，7 域 + 48 图）", status: "pending" },
    { content: "编写 6、多端聚合与集成口子.md + 附录A + 00-README", status: "pending" },
    { content: "质量校验：Mermaid 语法、清单链接、事实校对与编者补注", status: "pending" },
    { content: "交付：工作区 litho-docs/ 已就绪，等待 Downloads 写入授权", status: "pending" },
  ];
  const todoHistory = [{ turn: 1, time: 100, todos }];
  const members = [
    { id: "m1", name: "live-domain-analyst", description: "直播域技术底稿分析（推拉流/TRTC/TIM/多人直播/信令/课件/成员）", phase: "active", time: 150 },
    { id: "m2", name: "platform-analyst", description: "平台层与多端边界分析（环境矩阵/鉴权/接口域/聚合口子）", phase: "active", time: 160 },
  ];
  const teamTasks = [
    { id: "t1", subject: "直播域技术底稿（供多端聚合文档与精度校验）", status: "completed", ownerId: "main-session", time: 200 },
    { id: "t2", subject: "平台层与多端边界底稿（环境/鉴权/接口域/聚合口子）", status: "completed", ownerId: "m2", time: 210 },
  ];
  const plan = T.planTodoAttachments(todos, members, teamTasks, [], todoHistory);
  assert.deepEqual([...plan.keys()], [2], "two delegates and the unowned task all land under the delegation todo");
  assert.deepEqual(plan.get(2).filter((item) => item.kind === "member").map((item) => item.record.id), ["m1", "m2"], "both members nested");
  assert.deepEqual(plan.get(2).filter((item) => item.kind === "task").map((item) => item.record.id), ["t1"], "the main-session task rides along");
  /* the same delegate without the in-progress hint still matches by rare words */
  assert.equal([...T.planTodoAttachments(todos, members, teamTasks, []).keys()].join(","), "2", "text evidence alone is enough");
  /* a delegate whose text shares nothing with the plan stays flat */
  assert.equal(T.planTodoAttachments(todos, [{ id: "m9", name: "unrelated", description: "zzz", phase: "active", time: 300 }], [], [], todoHistory).size, 0, "no token overlap, no attachment");
  assert.equal(T.planTokens("直播域技术底稿").has("直播"), true, "CJK bigrams are tokens");
  assert.equal(T.planTokens("live-domain-analyst").has("analyst"), true, "latin words are tokens");

  /* B) 收起状态只按「有门禁的步骤」取窗口：审批不再吃掉槽位、也不会留下孤立首行 */
  const flat = [];
  for (let index = 0; index < 9; index += 1) {
    flat.push({ name: "bash", callId: `c${index}`, done: true, time: 1000 + index * 10, parentCallId: undefined });
    flat.push({ name: "approval", callId: `approval-${index}`, parentCallId: `c${index}`, done: true, time: 1005 + index * 10, milestone: true });
  }
  /* boundary: an approval whose parent was evicted */
  const orphan = { name: "approval", callId: "approval-orphan", parentCallId: "c0", done: true, time: 2000, milestone: true };
  const windowed = T.recentStepWindow([...flat, orphan]);
  assert.equal(windowed.filter((step) => step.name === "bash").length, 6, "six gated tool steps");
  assert.deepEqual(windowed.map((step) => step.callId).slice(0, 2), ["c3", "approval-3"], "the window opens on a gated tool call, never an orphan approval");
  assert.equal(windowed.some((step) => step.callId === "approval-orphan"), false, "an approval without its call stays out of the window");
  /* buildState uses the same rule end to end */
  const ev = (type, data, seq, time) => ({ type, data, seq, time });
  const folder = T.createFolder();
  folder.sessionId = "s-window";
  for (let index = 0; index < 9; index += 1) {
    T.foldEntry(folder, { type: "durable", event: ev("tool/call", { callId: `c${index}`, name: "bash", arguments: "{}" }, 10 + index * 3, 1000 + index * 10) }, "/w");
    T.foldEntry(folder, { type: "durable", event: ev("approval/asked", { id: `ap${index}`, callId: `c${index}`, toolName: "bash" }, 11 + index * 3, 1002 + index * 10) }, "/w");
    T.foldEntry(folder, { type: "durable", event: ev("approval/decided", { id: `ap${index}`, outcome: "allowed-once" }, 12 + index * 3, 1004 + index * 10) }, "/w");
  }
  folder.changed = false;
  const state = T.buildState(folder, { hasMore: false, entries: [] }, 0, "all");
  assert.equal(state.steps.filter((step) => step.name === "bash").length, 6, "session window keeps six tool steps");
  const windowCalls = new Set(state.steps.filter((step) => typeof step.callId === "string").map((step) => step.callId));
  assert.equal(state.steps[0].name, "bash", "first visible step is a tool call, never an orphan approval");
  for (const step of state.steps) {
    if (step.name === "approval") assert.ok(windowCalls.has(step.parentCallId), `approval ${step.callId} nested under a visible call`);
  }

  /* C) 代理身份的子代理项 → 该子代理的概览；子代理页返回主代理 */
  const localStorageStub = { store: new Map(), getItem: (key) => (localStorageStub.store.has(key) ? localStorageStub.store.get(key) : null), setItem: (key, value) => localStorageStub.store.set(key, String(value)) };
  globalThis.window.localStorage = localStorageStub;
  const opened = [];
  const activated = [];
  T.__setRuntime({
    t: (key) => key,
    ctx: {
      sidebarRight: { openResource: () => {} },
      uiWorkspace: { openSession: (id) => opened.push(id) },
      sessions: { binding: (id) => ({ sessionId: id }), list: null },
      uiConversation: { binding: (id) => ({ activate: (view) => activated.push(`${id}:${view}`) }) },
    },
  });
  assert.equal(T.openSessionOverview("child-1"), true, "subagent item opens its session");
  assert.deepEqual(opened, ["child-1"], "workspace moved to the child session");
  assert.equal(localStorageStub.getItem("dsh.conversation.child-1"), JSON.stringify({ view: "overview" }), "child session preference selects the overview");
  assert.deepEqual(activated, ["child-1:overview"], "conversation view activated immediately");
  assert.equal(T.openSessionOverview("parent-1"), true, "return-to-main navigates back");
  assert.deepEqual(opened, ["child-1", "parent-1"]);
  assert.equal(localStorageStub.getItem("dsh.conversation.parent-1"), JSON.stringify({ view: "overview" }), "parent lands on its overview too");
  assert.ok(clientSource.includes("openSessionOverview(child.id)"), "role list items use the overview navigation");
  assert.ok(clientSource.includes("openSessionOverview(role.parentId)"), "subagent bar returns to the main agent's overview");
  assert.ok(clientSource.includes('"role.openParent": "返回主代理"'), "return button says 返回主代理");
  delete globalThis.window.localStorage;
  T.__setRuntime(null);

  /* D) 结论页 = 对话里的渲染：宿主 MarkdownText + 对话排版壳 + 文件 chip/图片解析 */
  assert.ok(clientSource.includes(".dsov-docChat{display:flex;flex-direction:column;font-size:var(--dsh-content-font-size,14px);line-height:calc(24px + var(--dsh-content-font-delta,0px))"), "document page borrows the chat's typographic wrapper");
  assert.ok(clientSource.includes("fileMentions: docFileMentions"), "inline file paths become the chat's file chips");
  /* host components are React.memo objects: a typeof-function test silently disabled
     the whole host-renderer path (raw markdown links, wrong type scale in the tab) */
  assert.ok(clientSource.includes("primitives.MarkdownText !== undefined && primitives.MarkdownText !== null"), "memo/forwardRef host components are accepted");
  assert.ok(clientSource.includes("primitives.MarkdownDelegateProvider"), "chat link delegates are borrowed");
  assert.ok(clientSource.includes("openDocLinkedFile") && clientSource.includes("openDocExternalLink"), "file/external link delegates are wired");
  assert.ok(clientSource.includes("pathImages: docImages"), "local images resolve through the host file API");
  const produced = ["/w/src/a.md", "/w/src/b.vue"];
  const docKey = T.rememberContextPreview("s-doc", "conclusion|3", "第 3 轮结论", "改动落在 `b.vue` 与 `src/a.md`。", "conclusion", produced);
  const docEntry = T.readContextPreview(docKey);
  assert.deepEqual(docEntry.files, produced, "document snapshot keeps the turn's produced files");
  assert.equal(T.rememberContextPreview("s-doc", "ref|1", "runtime-context", "plain", undefined).includes("ref|1"), true, "reference snapshots carry no file list");

  /* E) 概览必须等到会话 binding 才渲染，并在空窗口时主动拉一页 */
  assert.ok(clientSource.includes("function useSessionBinding"), "binding resolution is reactive");
  assert.ok(clientSource.includes("React.useSyncExternalStore(subscribe, readRoster, readRoster)"), "session roster re-renders the surface");
  assert.ok(clientSource.includes("hydratedFor.current === id"), "empty window hydration is guarded per session");
  T.__setRuntime({ t: (key) => key, ctx: { sessions: { list: { subscribe: () => () => {}, getSnapshot: () => ({ ids: ["s1"], byId: { s1: { id: "s1", blank: false } } }) } } } });
  assert.equal(T.sessionListRow("s1").blank, false, "roster row is readable");
  assert.equal(T.sessionListRow("missing"), null, "unknown session has no row");
  T.__setRuntime(null);
  globalThis.window.localStorage = undefined;
}


/* ---- 14. 目标模式：折叠 + 投影合并 + 可选服务反射访问 ---------------------- */
{
  const ev = (type, data, seq, time) => ({ type, data, seq, time });
  const W = "/w";
  const win = { hasMore: false, entries: [] };
  const folder = T.createFolder();
  folder.sessionId = "s-goal";
  const goal = { id: "goal-1", revision: 1, objective: "给列表加下载按钮", phase: "active", maxGoalRounds: 256 };
  T.foldEvent(folder, ev("turn/start", { turn: 1 }, 1, 100), W);
  T.foldEvent(folder, ev("goal/change", { operation: "create", goal, roundsStarted: 0, createdAt: 110, updatedAt: 110 }, 2, 110), W);
  T.foldEvent(folder, ev("user/message", { source: { kind: "goal", goalId: "goal-1", revision: 1, round: 1 }, content: [{ type: "text", text: "<goal_round>Objective: 给列表加下载按钮" }] }, 3, 120), W);
  T.foldEvent(folder, ev("tool/call", { callId: "c1", name: "bash", arguments: "{}" }, 4, 130), W);
  T.foldEvent(folder, ev("turn/end", { turn: 1 }, 5, 140), W);
  folder.changed = false;
  const mid = T.buildState(folder, win, 0, "latest");
  assert.ok(mid.goal !== null, "goal state is exposed");
  assert.equal(mid.goal.objective, "给列表加下载按钮");
  assert.equal(mid.goal.phase, "active", "folded phase");
  assert.equal(mid.goal.maxGoalRounds, 256, "round budget folded");
  assert.equal(mid.goal.roundsStarted, 1, "admitted goal round bumps the counter");
  assert.equal(mid.goal.createdAt, 110, "creation time folded");
  T.foldEvent(folder, ev("goal/change", { operation: "complete", goal: { ...goal, revision: 2, phase: "complete" }, roundsStarted: 1, createdAt: 110, updatedAt: 200 }, 6, 200), W);
  folder.changed = false;
  assert.equal(T.buildState(folder, win, 0, "latest").goal.phase, "complete", "later change wins");
  /* projection merge */
  const merged = T.mergeGoalState(
    { objective: "给列表加下载按钮", phase: "active", maxGoalRounds: 256, roundsStarted: 1, blockedReason: "", createdAt: 110, updatedAt: 150, turn: 1 },
    { objective: "给列表加下载按钮", phase: "blocked", blockedReason: "缺少凭据", maxGoalRounds: 256, roundsStarted: 3, createdAt: 110, updatedAt: 180 }
  );
  assert.equal(merged.phase, "blocked", "live projection owns the phase");
  assert.equal(merged.roundsStarted, 3, "live round counter wins");
  assert.equal(merged.blockedReason, "缺少凭据");
  assert.equal(merged.updatedAt, 180);
  const historyOnly = T.mergeGoalState({ objective: "老目标", phase: "complete", maxGoalRounds: 10, roundsStarted: 2, blockedReason: "", createdAt: 1, updatedAt: 2, turn: 3 }, null);
  assert.equal(historyOnly.objective, "老目标", "historical goal survives without a projection");
  assert.equal(T.mergeGoalState(null, null), null, "no goal anywhere");
  assert.equal(T.mergeGoalState({ objective: "   " }, null), null, "blank objective is not a goal");

  /* hostService: cordis contexts throw for non-injected services; ctx.get is the way in */
  const throwing = {
    get: (name) => (name === "uiWorkspace" ? { openSession: () => true } : undefined),
    get uiWorkspace() {
      throw new Error("cannot get property without inject");
    },
  };
  T.__setRuntime({ t: (key) => key, ctx: throwing });
  assert.equal(T.hostService("uiWorkspace") !== null, true, "ctx.get serves the optional service");
  assert.equal(T.hostService("uiConversation"), null, "absent service reads as null");
  assert.equal(T.hostService("remote"), null, "desktop remote absent → null, not a throw");

  /* remote.session is a cordis ACCESSOR: reading it undeclared throws, and the artifact
     render path reads it — it must be mounted through an inject and degrade to null. */
  assert.equal(T.hostSessionRemote(), null, "no mount → no desktop route");
  const scopedSession = { canOpenWorkspacePath: async () => ({ ok: true, value: true }) };
  T.mountDesktopRemote({ inject: (deps, callback) => { callback({ "remote.session": scopedSession }); return Promise.resolve(); } });
  assert.equal(T.hostSessionRemote(), scopedSession, "declared inject resolves the desktop namespace");
  T.mountDesktopRemote({ get: () => ({ get session() { throw new Error('cannot get property "remote.session" without inject'); } }) });
  assert.equal(T.hostSessionRemote(), null, "a guarded accessor degrades instead of throwing");
  T.mountDesktopRemote({
    inject: (deps, callback) => {
      callback({ remote: { get session() { throw new Error('cannot get property "remote.session" without inject'); } } });
      return Promise.resolve();
    },
  });
  assert.equal(T.hostSessionRemote(), null, "nested accessor guard is survived too");
  T.mountDesktopRemote({
    inject: (deps, callback) => {
      callback({
        get "remote.session"() {
          throw new Error('cannot get property "remote.session" without inject');
        },
      });
      return Promise.resolve();
    },
  });
  assert.equal(T.hostSessionRemote(), null, "flat accessor guard is survived as well");
  assert.equal(T.desktopCanOpen() instanceof Promise, true, "capability probe stays async and safe");
  T.__setRuntime(null);
}

/* ---- 12. 计划工作台：章节、身份/地址、批注存储、反馈与投递 ---------------- */
{
  /* earlier sections removed the window storage stub; this section owns it again */
  globalThis.window.localStorage = localStorageStub;
  /* sectioning: headings split, hashes inside fences never do */
  const planMarkdown = ["# 目标", "", "第一段说明。", "", "## 步骤", "```bash", "# 这行不是标题", "```", "先跑测试。", "", "### 细节", "细节文本。"].join("\n");
  const sections = T.planSections(planMarkdown);
  assert.deepEqual(sections.map((s) => s.heading), ["目标", "步骤", "细节"], "headings become sections");
  assert.deepEqual(sections.map((s) => s.level), [1, 2, 3]);
  assert.deepEqual(sections.map((s) => s.index), [0, 1, 2]);
  assert.ok(sections[1].text.includes("# 这行不是标题"), "fenced hash stays inside its section");
  assert.ok(!sections[1].text.includes("### 细节"), "the next heading starts the next section");
  assert.deepEqual(T.planSections(""), [], "empty plan has no sections");
  assert.deepEqual(T.planSections("只有正文").map((s) => s.heading), [""], "headingless text is one section");
  assert.equal(T.planSectionQuote({ heading: "目标", text: "# 目标\n\n  要做的事  " }), "要做的事", "quote is the first body line");
  assert.equal(T.planSectionQuote({ heading: "空节", text: "# 空节" }), "空节", "heading is the fallback quote");

  /* identity + address round trip */
  assert.equal(T.planWorkbenchIdentity("c1", undefined, undefined), "call:c1");
  assert.equal(T.planWorkbenchIdentity(undefined, "req-1", undefined), "review:req-1");
  assert.equal(T.planWorkbenchIdentity(undefined, undefined, "s|plan|1"), "artifact:s|plan|1");
  assert.equal(T.planWorkbenchIdentity(undefined, undefined, undefined), undefined, "no identity -> not openable");
  const workbenchKey = T.planWorkbenchKey("s1", "call:c1");
  assert.equal(workbenchKey, "s1|planwb|call:c1");
  assert.deepEqual(T.parsePlanWorkbenchKey(workbenchKey), { sessionId: "s1", kind: "call", id: "c1" });
  assert.equal(T.parsePlanWorkbenchKey("s1|plan|1"), undefined, "unrelated key rejected");
  assert.equal(T.parsePlanWorkbenchKey("s1|planwb|bogus:1"), undefined, "unknown identity kind rejected");
  assert.equal(T.parsePlanWorkbenchKey("garbage"), undefined);
  assert.equal(T.planWorkbenchAddress(workbenchKey), "dsh-resource://overview-plan/s1%7Cplanwb%7Ccall%3Ac1");
  assert.equal(T.parsePlanWorkbenchAddress(T.planWorkbenchAddress(workbenchKey)), workbenchKey, "address roundtrip");
  assert.equal(T.parsePlanWorkbenchAddress("dsh-resource://overview-plan/"), undefined, "empty address rejected");
  assert.equal(T.parsePlanWorkbenchAddress("dsh-resource://overview-context/x"), undefined, "foreign address rejected");
  assert.equal(T.parsePlanWorkbenchAddress("dsh-resource://overview-plan/%zz"), undefined, "bad encoding rejected");

  /* plan resource addresses mirror the plan plugin: plain and subagent forms */
  T.__setRuntime({ t: (key) => key, ctx: { sessions: { subagentAddress: () => undefined } } });
  assert.equal(T.planResourceAddress("s1", "c1"), "dsh-resource://plan/s1/c1");
  assert.equal(T.planResourceAddress("s1", ""), undefined, "no call id -> no address");
  T.__setRuntime({ t: (key) => key, ctx: { sessions: { subagentAddress: () => ({ parentSessionId: "p1", childSessionId: "c1", mode: "fork" }) } } });
  assert.equal(T.planResourceAddress("c1", "call1"), "dsh-resource://plan/subagent/p1/c1/fork/call1", "subagent plan address");
  T.__setRuntime(null);

  /* annotation storage: sanitizing, caps, corrupt payload */
  T.writePlanBook("s1|planwb|call:c1", { annotations: [{ sectionIndex: 2, heading: "步骤", quote: "q", comment: "  改成两步  " }], edited: "" });
  const planBook = T.readPlanBook("s1|planwb|call:c1");
  assert.equal(planBook.annotations.length, 1);
  assert.equal(planBook.annotations[0].comment, "改成两步", "comment trimmed");
  assert.equal(planBook.annotations[0].sectionIndex, 2);
  assert.equal(T.readPlanBook("missing|key").annotations.length, 0, "unknown plan reads empty");
  const dirtyBook = T.sanitizePlanBook({ annotations: [{ comment: "   " }, { comment: "x".repeat(9000) }, "junk"], edited: 42 });
  assert.equal(dirtyBook.annotations.length, 1, "blank comments dropped, junk entries ignored");
  assert.equal(dirtyBook.annotations[0].comment.length, 4000, "comment capped");
  assert.equal(dirtyBook.edited, "", "non-string rewrite dropped");
  assert.equal(T.sanitizePlanBook({ annotations: Array.from({ length: 80 }, (_, i) => ({ comment: `c${i}` })) }).annotations.length, 50, "per-plan annotation cap");
  localStorageStub.setItem("dsh.conversationOverview.planAnnotations.v1", "{not json");
  assert.equal(T.readPlanBook("s1|planwb|call:c1").annotations.length, 0, "corrupt store reads empty");
  localStorageStub.removeItem("dsh.conversationOverview.planAnnotations.v1");

  /* feedback template: ordering, rewrite, emptiness */
  const tk = (name, params) => (params ? `${name}(${Object.values(params).join("|")})` : name);
  const feedback = T.buildPlanFeedback({ title: "计划甲", annotations: planBook.annotations, edited: "" }, tk);
  assert.ok(feedback.startsWith("planWorkbench.feedbackIntro(计划甲)"), "intro names the plan");
  assert.ok(feedback.includes("planWorkbench.feedbackComment(改成两步)"), "annotation text included");
  assert.ok(feedback.endsWith("planWorkbench.feedbackOutro"), "outro closes the request");
  assert.equal(T.buildPlanFeedback({ annotations: [], edited: "" }, tk), null, "nothing to send");
  assert.equal(T.buildPlanFeedback({ annotations: [], edited: "   " }, tk), null, "blank rewrite alone sends nothing");
  const ordered = T.buildPlanFeedback({ title: "P", annotations: [{ sectionIndex: 3, heading: "分节", comment: "分节意见" }, { sectionIndex: -1, heading: "", comment: "整体意见" }] }, tk);
  assert.ok(ordered.indexOf("整体意见") < ordered.indexOf("分节意见"), "whole-plan opinion sorts first");
  const withRewrite = T.buildPlanFeedback({ title: "P", annotations: [], edited: "  # 新计划  " });
  assert.ok(withRewrite.includes("planWorkbench.feedbackEdit") && withRewrite.includes("# 新计划"), "rewrite is included verbatim");

  /* live review matching + delivery choice */
  const reviewQuestion = { id: "plan-review", detail: "# 计划正文", intent: { kind: "plan-review", callId: "c9" } };
  const pendingReview = { kind: "plan-review", questions: [reviewQuestion], answer: () => {}, snapshot: () => ({ channel: "waterfall" }) };
  assert.equal(T.findLivePlanReview(pendingReview, "s1|planwb|call:c9", "# 计划正文").reviewId, "plan-review");
  assert.equal(T.findLivePlanReview(pendingReview, "s1|planwb|call:other", "# 计划正文"), null, "call id mismatch keeps the review for its own plan");
  assert.equal(T.findLivePlanReview(pendingReview, "s1|planwb|artifact:x", "# 计划正文").reviewId, "plan-review", "snapshot identity matches by text");
  assert.equal(T.findLivePlanReview(pendingReview, "s1|planwb|artifact:x", "别的计划"), null, "different plan text rejected");
  assert.equal(T.findLivePlanReview({ ...pendingReview, snapshot: () => ({ channel: "none" }) }, "s1|planwb|call:c9", "# 计划正文"), null, "unanswerable review ignored");
  assert.equal(T.findLivePlanReview({ ...pendingReview, kind: "approval" }, "s1|planwb|call:c9", "# 计划正文"), null, "other interactions ignored");
  assert.equal(T.findLivePlanReview({ ...pendingReview, answer: undefined }, "s1|planwb|call:c9", "# 计划正文"), null, "no answer capability");
  assert.equal(T.planDelivery({ live: { reviewId: "r" }, hasInputActions: true }), "review");
  assert.equal(T.planDelivery({ live: null, hasInputActions: true }), "draft");
  assert.equal(T.planDelivery({ live: null, hasInputActions: false }), "copy");

  /* opening: needs a session, an identity and a sidebar */
  const opened = [];
  T.__setRuntime({ t: (key) => key, ctx: { sidebarRight: { openResource: (address) => opened.push(address) } } });
  assert.equal(T.openPlanWorkbench({ sessionId: "", callId: "c1" }), false, "session required");
  assert.equal(T.openPlanWorkbench({ sessionId: "s1" }), false, "identity required");
  assert.equal(T.openPlanWorkbench({ sessionId: "s1", callId: "c1", markdown: "# 计划一" }), true);
  assert.equal(T.parsePlanWorkbenchAddress(opened[0]), "s1|planwb|call:c1", "workbench address carries the identity");
  assert.equal(T.readContextPreview(T.parsePlanWorkbenchAddress(opened[0])).text, "# 计划一", "snapshot captured for the tab");
  T.__setRuntime({ t: (key) => key, ctx: { sidebarRight: {} } });
  assert.equal(T.openPlanWorkbench({ sessionId: "s1", requestKey: "req-2", markdown: "# 计划二" }), false, "no openResource -> not opened");
  T.__setRuntime(null);
}

/* ---- 13. 计划工作台组件：审阅中/已结束/不可用三种状态都能渲染并投递 -------- */
{
  /* A second module instance with hook-capable React: every element function runs
     once per render, so the body's render paths are exercised without a browser. */
  const hookSlots = [];
  let hookCursor = 0;
  const renderReact = {
    createElement: (type, props, ...children) => ({ type, props: props === undefined || props === null ? {} : props, children }),
    Component: class {},
    useMemo: (factory) => factory(),
    useEffect: () => {},
    useLayoutEffect: () => {},
    useState: (init) => {
      const i = hookCursor++;
      if (!(i in hookSlots)) hookSlots[i] = typeof init === "function" ? init() : init;
      return [hookSlots[i], (value) => { hookSlots[i] = typeof value === "function" ? value(hookSlots[i]) : value; }];
    },
    useRef: (init) => ({ current: init === undefined ? null : init }),
    useCallback: (fn) => fn,
    useId: () => "stub-id",
    useSyncExternalStore: (subscribe, read) => read(),
  };
  const renderInstance = captured.factory((specifier) => {
    if (specifier === "react") return renderReact;
    if (specifier === "react/jsx-runtime") return jsxStub;
    if (specifier === "react-dom") return ReactDomStub;
    throw new Error(`unexpected require: ${specifier}`);
  });
  const R = renderInstance._test;
  globalThis.window.localStorage = localStorageStub;
  /* dictionary lookup with placeholder substitution: a missing key leaks as "planWorkbench.*" */
  const rt = (key, params) => {
    const template = typeof R.zh[key] === "string" ? R.zh[key] : key;
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match));
  };
  /* invoke function components and collect element nodes + text */
  const nodes = [];
  const visit = (node) => {
    if (node === null || node === undefined || node === false || node === true) return "";
    if (typeof node === "string" || typeof node === "number") return String(node);
    if (Array.isArray(node)) return node.map((child) => visit(child)).join("");
    if (typeof node !== "object") return "";
    if (typeof node.type === "function") {
      hookCursor = 0;
      const props = { ...node.props };
      if (node.children.length === 1) props.children = node.children[0];
      else if (node.children.length > 1) props.children = node.children;
      return visit(node.type(props));
    }
    nodes.push(node);
    return node.children.map((child) => visit(child)).join("");
  };
  const labelOf = (node) => node.children.map((child) => (typeof child === "string" || typeof child === "number" ? String(child) : "")).join("");
  const buttonLabelled = (label) => nodes.filter((node) => node.type === "button" && labelOf(node) === label).pop();

  const planText = ["# 计划甲", "", "## 步骤", "先跑测试。", "", "## 收尾", "更新文档。"].join("\n");
  const address = R.planWorkbenchAddress(R.planWorkbenchKey("s1", "call:c1"));
  const key = R.parsePlanWorkbenchAddress(address);
  R.rememberContextPreview("s1", "planwb|call:c1", "计划甲", planText, "plan");
  R.writePlanBook(key, { annotations: [{ sectionIndex: 1, heading: "步骤", quote: "先跑测试。", comment: "把步骤改成两步" }], edited: "" });

  const reviewInteraction = {
    kind: "plan-review",
    questions: [{ id: "plan-review", detail: planText, intent: { kind: "plan-review", callId: "c1" } }],
    answer: (payload) => {
      answered = payload;
      return Promise.resolve();
    },
    snapshot: () => ({ channel: "waterfall" }),
  };
  let answered = null;
  let drafted = null;
  const runtimeFor = (pendingInteraction) => ({
    t: rt,
    ctx: {
      uiSession: { sessionStatus: { subscribe: () => () => {}, getSnapshot: () => ({ get: () => ({ pendingInteraction }) }) } },
      sidebarRight: { openResource: () => {} },
    },
  });
  const propsFor = (status) => ({
    t: rt,
    sessionId: "s1",
    useTabInfo: () => ({ tab: { contentId: address } }),
    useResource: () => (status === "live" ? { status: "live", value: { markdown: planText, title: "计划甲", callId: "c1" } } : { status: status }),
    inputActions: { setDraft: (value) => { drafted = value; }, persistDraft: () => {} },
  });

  /* pending review: badge, pre-seeded annotation, submit through PendingQuestion.answer */
  const renderBody = (props) => {
    hookSlots.length = 0;
    hookCursor = 0;
    nodes.length = 0;
    return visit({ type: R.PlanWorkbenchBody, props, children: [] });
  };

  R.__setRuntime(runtimeFor(reviewInteraction));
  const liveText = renderBody(propsFor("live"));
  assert.ok(liveText.includes("待审阅"), "live review state is shown");
  assert.ok(liveText.includes("把步骤改成两步"), "stored annotation is rendered");
  assert.ok(liveText.includes("1 条批注"), "annotation count");
  assert.ok(!liveText.includes("planWorkbench."), `no missing dictionary keys: ${liveText}`);
  const submitLive = buttonLabelled("提交批注并请求修订");
  assert.ok(submitLive, "live review offers the revision submit");
  submitLive.props.onClick();
  assert.ok(answered !== null, "submit answers the pending question");
  assert.equal(answered.answers[0].id, "plan-review");
  assert.deepEqual(answered.answers[0].selected, []);
  assert.ok(answered.answers[0].custom.includes("把步骤改成两步"), "feedback carries the annotation");
  assert.ok(!answered.answers[0].custom.includes("planWorkbench."), "feedback uses dictionary text");

  /* closed review: the composer draft is the delivery channel */
  R.__setRuntime(runtimeFor(undefined));
  const closedText = renderBody(propsFor("live"));
  assert.ok(closedText.includes("审阅已结束"), "closed review state is shown");
  const submitClosed = buttonLabelled("带入输入框");
  assert.ok(submitClosed, "closed review offers the composer draft");
  submitClosed.props.onClick();
  assert.ok(drafted !== null && drafted.includes("把步骤改成两步"), "feedback goes to the composer draft");

  /* edit mode: the 「改写」 control swaps the body for the rewrite textarea; state
     survives because only this component stores hook slots (children are stateless) */
  R.__setRuntime(runtimeFor(reviewInteraction));
  hookSlots.length = 0;
  renderBody(propsFor("live"));
  const editTab = buttonLabelled("改写");
  assert.ok(editTab, "edit mode control present");
  editTab.props.onClick();
  nodes.length = 0;
  const editText = visit({ type: R.PlanWorkbenchBody, props: propsFor("live"), children: [] });
  assert.ok(editText.includes("保存草稿"), "edit mode footer");
  const editArea = nodes.find((node) => node.type === "textarea" && node.props["aria-label"] === "编辑计划全文");
  assert.ok(editArea, "edit mode textarea");
  assert.ok(String(editArea.props.value).includes("先跑测试。"), "textarea starts from the plan text");

  /* unavailable: the plan resource and the snapshot are both gone */
  R.__setRuntime(runtimeFor(undefined));
  const missingText = renderBody({ ...propsFor("none"), useTabInfo: () => ({ tab: { contentId: R.planWorkbenchAddress(R.planWorkbenchKey("s9", "call:none")) } }) });
  assert.ok(missingText.includes("计划内容不可用"), "missing plan shows the unavailable state");

  /* the review-card pill renders without a plan-review slot */
  hookSlots.length = 0;
  nodes.length = 0;
  const pillText = visit({ type: R.PlanReviewAnnotateAction, props: { t: rt, review: { plan: planText, callId: "c1" }, requestKey: "req-1", sessionId: "s1" }, children: [] });
  assert.ok(pillText.includes("批注并修改"), "review pill is labelled");
  assert.ok(pillText.includes("批注并修改") && nodes.some((node) => node.props && node.props.title === R.zh["planWorkbench.actionHint"]), "review pill keeps the workbench hint");
  /* footer locator: prefers the semantic class suffixes, falls back to the row with two buttons */
  const actionsNode = { querySelectorAll: () => ({ length: 2 }) };
  const fakeCard = {
    querySelector: () => actionsNode,
    querySelectorAll: () => [actionsNode],
  };
  assert.equal(R.planReviewFooterActions(fakeCard), actionsNode, "footer actions found through the footer selector");
  const looseCard = {
    querySelector: () => null,
    querySelectorAll: () => [{ querySelectorAll: () => ({ length: 1 }) }, actionsNode],
  };
  assert.equal(R.planReviewFooterActions(looseCard), actionsNode, "footer actions fall back to the button row");
  assert.equal(R.planReviewFooterActions(null), null, "missing card means no footer target");
  R.__setRuntime(null);
}

/* ---- 14. summary store: snapshot change/revision contract --------------- */
{
  /* The feed publishes {entries, hasMore, revision, change}; `change` is a delta
     against the snapshot the store last consumed. Mounting mid-turn (the latest
     publish is a transient append) must not leave the store blank, and a skipped
     revision must rebuild from `entries` instead of appending out of order. */
  const durable = (type, data, seq, time) => ({ type: "durable", event: { type, seq, time, data } });
  const live = (seq, time) => ({ type: "transient", event: { type: "assistant/live-chunk", seq, time, data: { text: "…" } } });
  const turnStart = durable("turn/start", { turn: 1 }, 1, 100);
  const call1 = durable("tool/call", { callId: "c1", name: "bash", arguments: JSON.stringify({ command: "npm test" }) }, 2, 200);
  const result1 = durable("tool/result", { message: { source: { callId: "c1" }, content: [{ type: "text", text: "ok" }] } }, 3, 300);
  const chunk = live(4, 400);
  const call2 = durable("tool/call", { callId: "c2", name: "read", arguments: JSON.stringify({ file_path: "a.md" }) }, 5, 500);
  const chunk2 = live(6, 600);
  const call3 = durable("tool/call", { callId: "c3", name: "grep", arguments: JSON.stringify({ pattern: "x" }) }, 7, 700);
  const call4 = durable("tool/call", { callId: "c4", name: "glob", arguments: JSON.stringify({ pattern: "*.md" }) }, 8, 800);
  const snapshot = (entries, revision, change, hasMore = false) => ({ entries, hasMore, revision, change });

  const makeFeed = (initial) => {
    const listeners = new Set();
    const feed = { snapshot: initial };
    const source = {
      getSnapshot: () => feed.snapshot,
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    const store = T.createSummaryStore({ eventSource: source, sessionId: "s-store" });
    let notifies = 0;
    store.subscribe(() => {
      notifies += 1;
    });
    feed.publish = (next) => {
      feed.snapshot = next;
      for (const listener of [...listeners]) listener();
    };
    feed.store = store;
    feed.notifies = () => notifies;
    feed.reset = () => {
      notifies = 0;
    };
    return feed;
  };

  /* mounted mid-turn: full history already in entries, latest delta is transient */
  const feed = makeFeed(snapshot([turnStart, call1, result1, chunk], 4, { kind: "append", entries: [chunk] }));
  const mounted = feed.store.getView("all");
  assert.equal(mounted.stepsAll.length, 1, "mounting mid-turn shows the durable step, not an empty overview");
  assert.equal(mounted.turns.length, 1, "mounting mid-turn keeps the turn");

  /* a durable append after mount folds just that entry */
  feed.reset();
  feed.publish(snapshot([turnStart, call1, result1, chunk, call2], 5, { kind: "append", entries: [call2] }));
  assert.equal(feed.notifies(), 1, "durable append notifies once");
  assert.equal(feed.store.getView("all").stepsAll.length, 2, "durable append adds its step");

  /* transient-only append advances the window without a rebuild or a render */
  feed.reset();
  feed.publish(snapshot([turnStart, call1, result1, chunk, call2, chunk2], 6, { kind: "append", entries: [chunk2] }));
  assert.equal(feed.notifies(), 0, "transient-only append stays silent");
  assert.equal(feed.store.getView("all").stepsAll.length, 2, "transient-only append does not disturb the view");

  /* revision gap: two durable entries were published but only the last delta arrived */
  feed.reset();
  feed.publish(snapshot([turnStart, call1, result1, chunk, call2, chunk2, call3, call4], 8, { kind: "append", entries: [call4] }));
  assert.equal(feed.notifies(), 1, "revision gap rebuild notifies");
  const afterGap = feed.store.getView("all");
  assert.equal(afterGap.stepsAll.length, 4, "revision gap rebuild folds every entry, including the skipped one");

  /* settle-assistant always rebuilds (it may rewrite the last assistant row) */
  feed.reset();
  feed.publish(snapshot([turnStart, call1, result1, chunk, call2, chunk2, call3, call4], 9, { kind: "settle-assistant", entries: [] }));
  assert.equal(feed.notifies(), 1, "settle-assistant rebuilds");

  /* replace and prepend rebuild from entries */
  feed.reset();
  feed.publish(snapshot([turnStart, call1, result1, chunk], 10, { kind: "replace" }));
  assert.equal(feed.store.getView("all").stepsAll.length, 1, "replace rebuild drops the later steps");
  feed.publish(snapshot([turnStart, call1, result1, chunk, call2, call3], 11, { kind: "prepend", entries: [call2] }));
  assert.equal(feed.store.getView("all").stepsAll.length, 3, "prepend rebuild keeps every entry");

  /* dispose unsubscribes from the feed */
  let unsubscribed = false;
  const listeners = new Set();
  const disposable = T.createSummaryStore({
    eventSource: {
      getSnapshot: () => snapshot([], 0, null),
      subscribe(listener) {
        listeners.add(listener);
        return () => {
          unsubscribed = true;
          listeners.delete(listener);
        };
      },
    },
    sessionId: "s-store",
  });
  disposable.dispose();
  assert.equal(unsubscribed, true, "dispose unsubscribes from the event feed");
}

/* ---- 15. 计划工作台布局：正文单独滚动、提交栏常规流贴底 ---------------- */
{
  /* The tab body is a 100% flex column; the plan body must be the only scrollport
     and the submit bar must sit in normal flow at the bottom instead of a negative
     sticky offset (which used to clip it and cover the last lines of the plan). */
  const rule = (selector) => {
    const match = new RegExp(`\\${selector}\\{([^{}]*)\\}`).exec(clientSource.replace(/\n/g, ""));
    return match === null ? "" : match[1];
  };
  assert.ok(/\.dsov-planWb\{[^}]*overflow:hidden/.test(clientSource.replace(/\n/g, "")), "workbench root is a fixed-height flex shell");
  assert.ok(/\.dsov-planWb\{[^}]*height:100%/.test(clientSource.replace(/\n/g, "")), "workbench shell fills the tab");
  assert.ok(/\.dsov-planWbBody\{[^}]*overflow-y:auto/.test(clientSource.replace(/\n/g, "")), "plan body scrolls on its own");
  assert.ok(/\.dsov-planWbBody\{[^}]*min-height:0/.test(clientSource.replace(/\n/g, "")), "plan body may shrink inside the column");
  const foot = rule(".dsov-planWbFoot");
  assert.ok(foot.length > 0 && !foot.includes("position:sticky"), "submit bar is not a sticky overlay");
  assert.ok(foot.includes("flex:none"), "submit bar keeps its own row");
  assert.ok(/\.dsov-planWbHead\{[^}]*flex:none/.test(clientSource.replace(/\n/g, "")), "workbench head stays outside the scrollport");
  assert.ok(!/\.dsov-planWbFoot\{[^}]*bottom:-24px/.test(clientSource.replace(/\n/g, "")), "no negative sticky offset on the submit bar");

  /* the stats popovers leave the transform-pinned sticky toolbar through a portal */
  assert.ok(clientSource.includes('require("react-dom")'), "react-dom is borrowed for portals");
  assert.ok(clientSource.includes("createPortal(node, host)"), "renderOverlay portals to the body host");
  assert.equal((clientSource.match(/\? renderOverlay\(/g) || []).length, 2, "errors and more popovers both use the overlay portal");
  assert.ok(clientSource.includes("data-dsov-overlay"), "overlay host is marked for debugging");
}

/* ---- 16. 计划待审卡片动作：页脚插槽与宿主按钮 -------------------------- */
{
  const flat = clientSource.replace(/\n/g, "");
  assert.ok(flat.includes(".dsov-planActionHost{"), "footer action host style exists");
  assert.ok(flat.includes(".dsov-overlayHost{position:fixed"), "body overlay host is viewport-anchored");
  assert.ok(flat.includes('document.querySelectorAll("[data-plan-review-key]")'), "review card is located by its data key");
  assert.ok(flat.includes("createPortal(wrap, mount)"), "review pill is portalled into the card footer");
  assert.ok(flat.includes("primitives.Button"), "host button styling is borrowed when available");
  assert.ok(clientSource.includes('"planWorkbench.action": "批注并修改"'), "review action label is the parallel action text");
  assert.ok(clientSource.includes('"planWorkbench.action": "Annotate & revise"'), "English review action label");
}

/* ---- 17. 进展实时状态带与步骤动效 -------------------------------------- */
{
  /* pure helpers first: window delta, completion hits, live step/scope */
  const mkStep = (id, over) => ({ callId: id, name: "bash", seq: Number(id.slice(1)), detail: id, time: 1, done: true, ...over });
  const s1 = mkStep("s1");
  const s2 = mkStep("s2");
  const s3 = mkStep("s3");
  const s4 = mkStep("s4");
  const s5 = mkStep("s5");
  const s6 = mkStep("s6");
  const s7 = mkStep("s7");
  const slide = T.stepWindowDelta([s1, s2, s3, s4, s5, s6], [s2, s3, s4, s5, s6, s7]);
  assert.deepEqual(slide.added.map((step) => step.callId), ["s7"], "window delta reports the arriving step");
  assert.deepEqual(slide.dropped.map((step) => step.callId), ["s1"], "window delta reports the evicted step");
  assert.deepEqual(T.stepWindowDelta([], [s1]).added.map((step) => step.callId), ["s1"], "first window fill is all added");
  assert.equal(T.stepIdentityOf({ name: "compact-checkpoint", seq: 9 }), "compact-checkpoint|9", "callless step identity falls back to name|seq");

  const stepByKey = new Map([
    ["k1", { done: true }],
    ["k2", { done: true, error: true }],
    ["k3", { done: false }],
  ]);
  assert.deepEqual(T.completedStepKeys(["k1", "k2", "k3"], ["k3"], stepByKey), ["k1"], "only successful completions earn a hit");
  assert.deepEqual(T.completedStepKeys(["k3"], ["k3"], stepByKey), [], "still-running key is not a hit");
  assert.deepEqual(T.completedStepKeys(["gone"], [], new Map()), [], "vanished keys without a step are ignored");

  assert.equal(T.liveStepOf([{ callId: "a", done: true }, { callId: "b", done: false }]).callId, "b", "live step is the last unfinished one");
  assert.equal(T.liveStepOf([{ callId: "a", done: true, error: true }]), null, "failed steps are not live work");
  assert.equal(T.liveStepOf([{ name: "approval", done: false }]), null, "approval children are not promoted");

  assert.equal(T.liveScopeMatches("latest", 3), true, "latest scope is live");
  assert.equal(T.liveScopeMatches("all", 3), true, "all scope is live");
  assert.equal(T.liveScopeMatches("turn:3", 3), true, "current turn is live");
  assert.equal(T.liveScopeMatches("turn:2", 3), false, "older turn is not live");
  assert.equal(T.liveScopeMatches("nonsense", 3), false, "unknown scope is not live");

  /* render ProgressSection through a hook harness that keys slots by component
     type, so Section and ProgressSection never share hook state */
  const slotsByType = new Map();
  const cursors = new Map();
  let currentType = null;
  const renderReact = {
    createElement: (type, props, ...children) => ({ type, props: props === undefined || props === null ? {} : props, children }),
    Component: class {},
    useMemo: (factory) => factory(),
    useEffect: () => {},
    useLayoutEffect: () => {},
    useState: (init) => {
      const type = currentType;
      if (!slotsByType.has(type)) slotsByType.set(type, []);
      const slots = slotsByType.get(type);
      const index = cursors.get(type) ?? 0;
      cursors.set(type, index + 1);
      if (!(index in slots)) slots[index] = typeof init === "function" ? init() : init;
      return [slots[index], (value) => {
        slots[index] = typeof value === "function" ? value(slots[index]) : value;
      }];
    },
    useRef: (init) => ({ current: init === undefined ? null : init }),
    useCallback: (fn) => fn,
    useId: () => "stub-id",
    useSyncExternalStore: (subscribe, read) => read(),
  };
  const instance = captured.factory((specifier) => {
    if (specifier === "react") return renderReact;
    if (specifier === "react/jsx-runtime") return jsxStub;
    if (specifier === "react-dom") return ReactDomStub;
    throw new Error(`unexpected require: ${specifier}`);
  });
  const P = instance._test;
  globalThis.window.localStorage = localStorageStub;
  const pt = (key, params) => {
    const template = typeof P.zh[key] === "string" ? P.zh[key] : key;
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match));
  };
  const nodes = [];
  const visit = (node) => {
    if (node === null || node === undefined || node === false || node === true) return "";
    if (typeof node === "string" || typeof node === "number") return String(node);
    if (Array.isArray(node)) return node.map((child) => visit(child)).join("");
    if (typeof node !== "object") return "";
    if (typeof node.type === "function") {
      currentType = node.type;
      cursors.set(node.type, 0);
      const props = { ...node.props };
      if (node.children.length === 1) props.children = node.children[0];
      else if (node.children.length > 1) props.children = node.children;
      return visit(node.type(props));
    }
    nodes.push(node);
    return node.children.map((child) => visit(child)).join("");
  };
  const rawText = (node) => {
    if (typeof node === "string" || typeof node === "number") return String(node);
    if (Array.isArray(node)) return node.map(rawText).join("");
    if (node && typeof node === "object") return rawText(node.children);
    return "";
  };
  const ofClass = (name) => nodes.filter((node) => node.props && node.props.className === name);
  const now = Date.now();
  const runningStep = { callId: "c1", name: "bash", seq: 1, detail: "npm test", full: "npm test -- --run", time: now - 4000, endTime: 0, done: false, error: false };
  const doneStep = { callId: "c0", name: "read", seq: 0, detail: "a.md", full: "a.md", time: now - 9000, endTime: now - 8000, done: true, error: false };
  const summaryOf = (over) => ({
    todos: null,
    todosTime: 0,
    goal: null,
    artifacts: [],
    references: [],
    steps: [doneStep, runningStep],
    stepsAll: [doneStep, runningStep],
    team: { members: [], tasks: [], subagents: [] },
    stats: { durationMs: 9000, toolCalls: 1, commands: 1, errors: 0, files: 0 },
    turnStart: now - 5000,
    turnEnd: now,
    milestones: [],
    todoHistory: [],
    changeTurns: [],
    hasMore: false,
    localeRev: 0,
    turns: [1],
    latestTurn: 1,
    scope: "latest",
    scopeTurns: 1,
    turnDetail: null,
    conclusion: null,
    ...over,
  });
  const renderProgress = (over) => {
    for (const slots of slotsByType.values()) slots.length = 0;
    cursors.clear();
    nodes.length = 0;
    return visit({
      type: P.ProgressSection,
      props: {
        summary: summaryOf(over && over.summary),
        goal: null,
        t: pt,
        waiting: over ? over.waiting === true : false,
        running: over ? over.running === true : false,
        cfg: {},
        asOf: over && over.asOf !== undefined ? over.asOf : null,
        introSeq: 0,
      },
      children: [],
    });
  };

  /* running: live HUD, active spotlight, timing text */
  const runningText = renderProgress({ running: true });
  const live = ofClass("dsov-live");
  assert.equal(live.length, 1, "running session shows one live strip");
  assert.equal(live[0].props["data-state"], "running", "live strip reports the running state");
  assert.ok(rawText(live[0]).includes("进行中"), "live strip label uses the dictionary");
  assert.ok(rawText(live[0]).includes("npm test"), "live strip names the current step");
  assert.equal(ofClass("dsov-liveBars").length, 1, "live strip carries the equalizer");
  assert.equal(nodes.filter((node) => node.type === "i").length, 5, "equalizer has five bars");
  assert.equal(ofClass("dsov-liveClock").length, 1, "live strip ticks a clock");
  assert.ok(/已 \d+s/.test(rawText(ofClass("dsov-liveClock")[0])), "clock is formatted as elapsed time");
  assert.ok(runningText.includes("npm test"), "running step row is rendered");
  const activeRows = ofClass("dsov-step").filter((node) => node.props["data-active"] === "true");
  assert.equal(activeRows.length, 1, "exactly one step is spotlighted");
  assert.ok(rawText(activeRows[0]).includes("bash"), "spotlight lands on the running step");
  const liveSection = ofClass("dsov-section")[0];
  assert.equal(liveSection.props["data-live"], "true", "progress section carries the live state");

  /* the todo counter lives inside the status row: one meter, never a second bar */
  const todoItems = [
    { status: "completed", content: "步骤一" },
    { status: "completed", content: "步骤二" },
    { status: "completed", content: "步骤三" },
    { status: "completed", content: "步骤四" },
    { status: "in_progress", content: "步骤五" },
    { status: "pending", content: "步骤六" },
    { status: "pending", content: "步骤七" },
  ];
  renderProgress({ running: true, summary: { todos: todoItems } });
  const meterLive = ofClass("dsov-live");
  assert.equal(meterLive.length, 1, "todos fold into the only status row");
  assert.equal(meterLive[0].props["data-state"], "running", "status row stays live while the turn runs");
  const meterNode = ofClass("dsov-liveMeter");
  assert.equal(meterNode.length, 1, "status row carries the todo meter");
  assert.equal(meterNode[0].props.role, "progressbar", "meter is a progressbar");
  assert.equal(meterNode[0].props["aria-valuenow"], 4, "meter reports completed todos");
  assert.equal(meterNode[0].props["aria-valuemax"], 7, "meter reports the todo total");
  assert.ok(String(meterNode[0].props["aria-valuetext"]).includes("1 进行中 · 2 待处理"), "meter value text carries the breakdown");
  assert.equal(ofClass("dsov-liveMeterCount").length, 1, "live meter shows its compact counter");
  assert.equal(rawText(ofClass("dsov-liveMeterCount")[0]), "4/7", "compact counter reads completed/total");
  assert.equal(nodes.filter((node) => node.type === "i").length, 0, "the meter replaces the equalizer");
  assert.equal(ofClass("dsov-progress").length, 0, "the standalone progress bar is gone");
  assert.equal(ofClass("dsov-todo").length, 7, "todo rows still render");

  /* the turn ended with open items: the same row turns into a neutral summary */
  renderProgress({ running: false, summary: { todos: todoItems } });
  const summaryLive = ofClass("dsov-live");
  assert.equal(summaryLive.length, 1, "ended turn keeps the row as a summary");
  assert.equal(summaryLive[0].props["data-state"], "summary", "summary state after the turn ends");
  assert.equal(summaryLive[0].props.role, undefined, "summary row is not a live region");
  assert.equal(ofClass("dsov-liveClock").length, 0, "summary row has no clock");
  assert.equal(ofClass("dsov-liveBars").length, 0, "summary row has no equalizer");
  assert.equal(ofClass("dsov-liveMeterCount").length, 0, "summary does not repeat the counter");
  const summaryText = rawText(summaryLive[0]);
  assert.ok(summaryText.includes("4/7 已完成"), `summary counts: ${summaryText}`);
  assert.ok(summaryText.includes("1 进行中 · 2 待处理"), `summary says what is left: ${summaryText}`);
  assert.ok(String(summaryLive[0].props.title).includes(P.zh["progress.staleHint"]), "summary title explains the snapshot");

  /* every item done: the dot closes green and no leftover hint remains */
  renderProgress({ running: false, summary: { todos: todoItems.map((item) => ({ ...item, status: "completed" })) } });
  const completeLive = ofClass("dsov-live")[0];
  assert.equal(completeLive.props["data-complete"], "true", "all-done summary marks completion");
  assert.ok(rawText(completeLive).includes("7/7 已完成"), "all-done summary counts");
  assert.ok(!rawText(completeLive).includes("待处理"), "all-done summary drops the leftover hint");

  /* waiting with a plan: meter on the right, no running equalizer */
  renderProgress({ running: true, waiting: true, summary: { todos: todoItems } });
  const waitingMeter = ofClass("dsov-live")[0];
  assert.equal(waitingMeter.props["data-state"], "waiting", "waiting with todos stays waiting");
  assert.equal(ofClass("dsov-liveBars").length, 0, "waiting with todos shows the meter, not the equalizer");
  assert.equal(ofClass("dsov-liveMeter").length, 1, "waiting keeps the meter");

  /* scrubbing still shows the snapshot's summary, never a live cue */
  renderProgress({
    running: true,
    asOf: now - 1000,
    summary: { todos: todoItems, todoHistory: [{ turn: 1, time: now - 6000, todos: todoItems }] },
  });
  const scrubbedLive = ofClass("dsov-live");
  assert.equal(scrubbedLive.length, 1, "scrubbed view keeps the todo summary");
  assert.equal(scrubbedLive[0].props["data-state"], "summary", "scrubbing never shows a live cue");
  assert.equal(scrubbedLive[0].props.role, undefined, "scrubbed summary is not a live region");

  /* collapsed body keeps its natural height, so no scrollbar can appear mid-step */
  renderProgress({ running: false, summary: { todos: todoItems } });
  assert.equal(ofClass("dsov-section")[0].props["data-body"], "auto", "collapsed progress body keeps natural height");
  assert.equal(ofClass("dsov-stepsHeadLabel").length, 0, "todo view has no steps head");

  /* expansion pins the body height and repeats the collapse control at the end */
  const manySteps = Array.from({ length: 9 }, (_, index) => ({
    callId: `m${index + 1}`,
    name: "read",
    seq: index + 1,
    detail: `f${index}.md`,
    full: `f${index}.md`,
    time: now - 20000 + index * 1000,
    endTime: now - 19500 + index * 1000,
    done: true,
    error: false,
  }));
  for (const slots of slotsByType.values()) slots.length = 0;
  cursors.clear();
  nodes.length = 0;
  const expandProps = {
    summary: summaryOf({ todos: null, steps: manySteps.slice(0, 6), stepsAll: manySteps }),
    goal: null,
    t: pt,
    waiting: false,
    running: false,
    cfg: {},
    asOf: null,
    introSeq: 0,
  };
  visit({ type: P.ProgressSection, props: expandProps, children: [] });
  const headToggle = ofClass("dsov-moreSteps");
  assert.equal(headToggle.length, 1, "collapsed list offers the expander");
  assert.equal(ofClass("dsov-stepsHeadLabel").length, 1, "steps head carries the truncating label");
  assert.equal(ofClass("dsov-section")[0].props["data-body"], "auto", "collapsed steps body is auto");
  headToggle[0].props.onClick();
  nodes.length = 0;
  visit({ type: P.ProgressSection, props: { ...expandProps }, children: [] });
  assert.equal(ofClass("dsov-section")[0].props["data-body"], "fixed", "expanded body pins its height");
  assert.equal(ofClass("dsov-stepsFoot").length, 1, "expanded list repeats the collapse control");
  assert.ok(rawText(ofClass("dsov-stepsFoot")[0]).includes("收起早期步骤"), "foot control collapses the list");
  assert.equal(ofClass("dsov-step").length, 9, "expanded list renders every step");

  /* waiting: warn-toned strip, no brand spotlight */
  renderProgress({ running: true, waiting: true });
  const waitingLive = ofClass("dsov-live")[0];
  assert.equal(waitingLive.props["data-state"], "waiting", "waiting state switches the strip");
  assert.ok(rawText(waitingLive).includes("等待确认"), "waiting strip reuses the confirmation label");
  assert.equal(ofClass("dsov-step").filter((node) => node.props["data-active"] === "true").length, 0, "waiting suppresses the brand spotlight");

  /* idle: no live cue and no live section rim */
  renderProgress({ running: false, waiting: false });
  assert.equal(ofClass("dsov-live").length, 0, "idle overview shows no live strip");
  assert.equal(ofClass("dsov-section")[0].props["data-live"], undefined, "idle section is not live");

  /* timeline scrubbing / older turn: never live */
  renderProgress({ running: true, asOf: now - 1000 });
  assert.equal(ofClass("dsov-live").length, 0, "scrubbing hides the live strip");
  renderProgress({ running: true, summary: { scope: "turn:2", latestTurn: 3, turns: [1, 2, 3] } });
  assert.equal(ofClass("dsov-live").length, 0, "viewing an older turn hides the live strip");

  /* running without a current tool step: the HUD says the model is generating */
  renderProgress({ running: true, summary: { steps: [], stepsAll: [] } });
  const thinkingLive = ofClass("dsov-live")[0];
  assert.ok(rawText(thinkingLive).includes("正在生成"), "thinking-only turn reads as generating");
  assert.equal(thinkingLive.props["data-state"], "running", "thinking-only turn stays in the running state");

  /* expanded step body: the call's own purpose sentence leads the panel.
     Expansion is a hook (`teamExpanded`), so the first click stores the override
     and the second pass must reuse the same slots instead of resetting them. */
  const purposeStep = (over) => ({
    callId: "u1",
    name: "bash",
    seq: 1,
    detail: "跑离线测试",
    full: "npm test",
    purpose: "跑离线测试并核对输出",
    result: "ALL TESTS PASSED",
    time: now - 3000,
    endTime: 0,
    done: false,
    error: false,
    ...over,
  });
  const renderStepView = (steps) => {
    /* cursors/nodes only: hook slots survive so the stored expansion is read back */
    cursors.clear();
    nodes.length = 0;
    visit({
      type: P.ProgressSection,
      props: {
        summary: summaryOf({ todos: null, steps, stepsAll: steps }),
        goal: null,
        t: pt,
        waiting: false,
        running: false,
        cfg: {},
        asOf: null,
        introSeq: 0,
      },
      children: [],
    });
  };
  const openStepBody = () => {
    const swaps = ofClass("dsov-stepIconSwap");
    assert.equal(swaps.length, 1, "one step exposes one expand affordance");
    swaps[0].props.onClick({ stopPropagation() {} });
  };
  const freshStepView = (steps) => {
    for (const slots of slotsByType.values()) slots.length = 0;
    cursors.clear();
    nodes.length = 0;
    renderStepView(steps);
    return steps;
  };

  /* running step with a purpose: the summary is the first block, before command/output */
  freshStepView([purposeStep()]);
  assert.equal(ofClass("dsov-stepBody").length, 0, "a collapsed step hides its body");
  openStepBody();
  renderStepView([purposeStep()]);
  const purposeBody = ofClass("dsov-stepBody");
  assert.equal(purposeBody.length, 1, "expanding the step reveals its body");
  const purposeBlocks = ofClass("dsov-stepBodyPurpose");
  assert.equal(purposeBlocks.length, 1, "the expanded body carries the purpose block");
  assert.equal(ofClass("dsov-stepBodyPurposeLabel").length, 1, "the purpose block is labelled");
  const purposeText = rawText(purposeBlocks[0]);
  assert.ok(purposeText.includes(P.zh["progress.stepPurpose"]), `purpose label uses the dictionary: ${purposeText}`);
  assert.ok(purposeText.includes("作用"), `purpose label is 「作用」: ${purposeText}`);
  assert.ok(purposeText.includes("跑离线测试并核对输出"), `purpose block carries the summary text: ${purposeText}`);
  const bodySequence = purposeBody[0].children
    .filter((child) => child && child.props && typeof child.props.className === "string")
    .map((child) => child.props.className);
  assert.equal(bodySequence[0], "dsov-stepBodyPurpose", `the purpose block leads the expanded body: ${bodySequence.join(",")}`);
  assert.ok(bodySequence.indexOf("dsov-stepBodySec") > 0, "command/output sections follow the purpose block");
  const bodySections = ofClass("dsov-stepBodySec");
  assert.equal(bodySections.length, 2, "command and output sections still render");
  const bodySectionText = bodySections.map((node) => rawText(node)).join("\n");
  assert.ok(bodySectionText.includes(P.zh["progress.stepCommand"]) && bodySectionText.includes("npm test"), `the command section keeps the command: ${bodySectionText}`);
  assert.ok(bodySectionText.includes(P.zh["progress.stepResult"]) && bodySectionText.includes("ALL TESTS PASSED"), `the output section keeps the result: ${bodySectionText}`);

  /* a step without a purpose keeps its body, just without the summary line */
  const plainSteps = freshStepView([{ callId: "u2", name: "read", seq: 2, detail: "a.md", full: "a.md", time: now - 2000, endTime: now - 1500, done: true, error: false }]);
  assert.equal(ofClass("dsov-stepBodyPurpose").length, 0, "a collapsed step renders no purpose block");
  openStepBody();
  renderStepView(plainSteps);
  assert.equal(ofClass("dsov-stepBody").length, 1, "a step without a purpose still expands");
  assert.equal(ofClass("dsov-stepBodyPurpose").length, 0, "no purpose block when the call has none");
  assert.ok(rawText(ofClass("dsov-stepBody")[0]).includes("a.md"), "the command section survives without a purpose");

  /* a finished step keeps the summary: the purpose is not a live-only cue */
  const donePurposeSteps = freshStepView([purposeStep({ callId: "u3", done: true, endTime: now - 1000, result: "done" })]);
  openStepBody();
  renderStepView(donePurposeSteps);
  const donePurpose = ofClass("dsov-stepBodyPurpose");
  assert.equal(donePurpose.length, 1, "a completed step still shows its purpose");
  assert.ok(rawText(donePurpose[0]).includes("跑离线测试并核对输出"), "the completed step keeps the summary text");

  /* a gated step: purpose leads, the approval block follows it, command/output last.
     A pending approval opens the parent body on its own, so no click is needed. */
  const gatedSteps = freshStepView([
    purposeStep({ callId: "g1" }),
    {
      callId: "approval-a1",
      name: "approval",
      parentCallId: "g1",
      detail: "bash",
      full: "bash · 写生产文件",
      approvalTool: "bash",
      approvalReason: "写生产文件",
      time: now - 2500,
      done: false,
      error: false,
    },
  ]);
  const gatedBody = ofClass("dsov-stepBody");
  assert.equal(gatedBody.length, 1, "a pending approval opens the gated step body");
  const gatedSequence = gatedBody[0].children
    .filter((child) => child && child.props && typeof child.props.className === "string")
    .map((child) => child.props.className);
  assert.equal(gatedSequence[0], "dsov-stepBodyPurpose", `the purpose still leads a gated body: ${gatedSequence.join(",")}`);
  const approvalIndex = gatedSequence.indexOf("dsov-stepApproval");
  assert.ok(approvalIndex > 0, `the approval block follows the purpose: ${gatedSequence.join(",")}`);
  assert.ok(approvalIndex < gatedSequence.indexOf("dsov-stepBodySec"), `the approval block precedes command/output: ${gatedSequence.join(",")}`);
  assert.equal(ofClass("dsov-stepApproval").length, 1, "the gated step still renders its approval block");
  assert.ok(rawText(gatedBody[0]).includes("跑离线测试并核对输出"), "the gated body keeps the purpose text");

  /* a tool whose only argument is its own description: the command section would
     print the same sentence twice, so it is dropped and only the purpose stays */
  const describeOnlyStep = (over) => ({
    callId: "d1",
    name: "task",
    seq: 3,
    detail: "只写描述",
    full: "只写描述",
    purpose: "只写描述",
    result: "",
    time: now - 1000,
    endTime: 0,
    done: false,
    error: false,
    ...over,
  });
  const dedupeSteps = freshStepView([describeOnlyStep()]);
  openStepBody();
  renderStepView(dedupeSteps);
  const dedupePurpose = ofClass("dsov-stepBodyPurpose");
  assert.equal(dedupePurpose.length, 1, "a description-only tool still shows its purpose");
  assert.equal(ofClass("dsov-stepBodyPurposeText").length, 1, "the purpose block carries one text node");
  assert.equal(rawText(ofClass("dsov-stepBodyPurposeText")[0]), "只写描述", "the purpose text is the description");
  assert.ok(rawText(dedupePurpose[0]).includes(P.zh["progress.stepPurpose"]), `the purpose block is still labelled: ${rawText(dedupePurpose[0])}`);
  assert.equal(ofClass("dsov-stepBodySec").length, 0, "a command equal to the purpose is not printed a second time");
  assert.ok(!rawText(ofClass("dsov-stepBody")[0]).includes(P.zh["progress.stepCommand"]), "the command label is absent");

  /* same call with a result: only the output section comes back */
  const describeWithResultSteps = freshStepView([describeOnlyStep({ callId: "d2", result: "ok" })]);
  openStepBody();
  renderStepView(describeWithResultSteps);
  assert.equal(ofClass("dsov-stepBodyPurpose").length, 1, "the purpose survives beside the output");
  const dedupeSections = ofClass("dsov-stepBodySec");
  assert.equal(dedupeSections.length, 1, "only the output section renders when the command duplicates the purpose");
  assert.equal(rawText(ofClass("dsov-stepBodyLabel")[0]), P.zh["progress.stepResult"], "the surviving section is labelled as output");
  assert.equal(rawText(ofClass("dsov-stepBodyText")[0]), "ok", "the output text renders");
  assert.ok(!rawText(dedupeSections[0]).includes(P.zh["progress.stepCommand"]), "no command label on the surviving section");
  assert.equal(ofClass("dsov-stepBodyPurposeText").length, 1, "the purpose is still printed once");
  assert.equal(rawText(ofClass("dsov-stepBodyPurposeText")[0]), "只写描述", "the purpose text is unchanged");

  /* CSS: amplified enter/exit, conveyor nudge, spotlight, completion pop, live cues */
  const flat = clientSource.replace(/\n/g, "");
  assert.ok(flat.includes("@keyframes dsov-liveSweep"), "live sweep keyframe exists");
  assert.ok(flat.includes("@keyframes dsov-liveHalo"), "live pulse keyframe exists");
  assert.ok(flat.includes("@keyframes dsov-liveBar"), "equalizer keyframe exists");
  assert.ok(/@keyframes dsov-stepIn\{0%\{[^}]*translateY\(14px\)/.test(flat), "step enter starts lower");
  assert.ok(/@keyframes dsov-stepOut\{[\s\S]*?translateY\(-16px\)/.test(flat), "step exit flies further up");
  assert.ok(flat.includes("@keyframes dsov-stepsNudgeA") && flat.includes("@keyframes dsov-stepsNudgeB"), "both nudge variants exist");
  assert.ok(flat.includes(".dsov-steps[data-nudge=odd]") && flat.includes(".dsov-steps[data-nudge=even]"), "nudge alternates by attribute");
  assert.ok(flat.includes("@keyframes dsov-stepHit"), "completion pop keyframe exists");
  assert.ok(flat.includes(".dsov-step[data-active=true]"), "spotlight styles exist");
  assert.ok(flat.includes(".dsov-step[data-hit=true]"), "completion styles exist");
  assert.ok(flat.includes(".dsov-live{"), "live strip styles exist");
  assert.ok(flat.includes(".dsov-section[data-full=true] .dsov-live{position:relative"), "full-height mode drops the live sticky pin");
  const reduceAt = clientSource.indexOf("@media (prefers-reduced-motion: reduce)");
  const reduced = reduceAt < 0 ? "" : clientSource.slice(reduceAt);
  assert.ok(reduced.includes(".dsov-live::before") && reduced.includes(".dsov-step[data-active=true]") && reduced.includes(".dsov-steps[data-nudge]"), "reduced motion disables the new animations");
  assert.ok(flat.includes(".dsov-liveMeterTrack") && flat.includes(".dsov-liveMeterFill"), "meter styles exist");
  assert.ok(flat.includes(".dsov-live[data-state=summary] .dsov-liveMeterFill{background:var(--dsw-alias-state-success-primary"), "summary meter fills in the success accent");
  assert.ok(flat.includes(".dsov-live[data-state=waiting] .dsov-liveMeterFill{background:var(--dsw-alias-state-warn-primary"), "waiting meter follows the warn accent");
  assert.ok(!flat.includes(".dsov-progress{"), "standalone progress-bar styles are gone");
  assert.ok(flat.includes(".dsov-live[data-state=summary]{"), "summary state styles exist");
  assert.ok(flat.includes(".dsov-live[data-state=waiting] .dsov-liveBars i{background:var(--dsw-alias-state-warn-primary,#ff9f0a);animation:none"), "waiting equalizer freezes");
  assert.ok(flat.includes(".dsov-live[data-state=waiting]::before{background:linear-gradient(100deg"), "waiting sweep rule exists");
  assert.ok(flat.includes("animation:none;transform:translateX(-120%)"), "waiting sweep pauses");
  assert.ok(flat.includes(".dsov-stepsHeadLabel") && flat.includes(".dsov-stepsFoot"), "steps head/foot styles exist");
  assert.ok(flat.includes(".dsov-stepsHead{display:flex;align-items:center;gap:8px;font-size:10.5px;line-height:16px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));letter-spacing:.02em;padding:2px 2px 6px}"), "steps head rhythm");
  assert.ok(flat.split("scrollbar-gutter:stable").length - 1 === 3, "overview scrollports reserve the scrollbar channel");
  assert.ok(flat.includes(".dsov-section[data-body=auto] .dsov-secBody{max-height:none;overflow:visible}"), "auto body drops the cap");
  assert.ok(flat.includes(".dsov-section[data-body=fixed] .dsov-secBody{height:320px"), "fixed body pins its height");
  assert.ok(flat.includes(".dsov-section[data-body=auto] .dsov-live{position:relative"), "auto body drops the sticky pin");
  assert.ok(flat.includes("margin:0 0 6px;padding:6px 9px;border-radius:10px;"), "status row keeps a 6px rhythm");
  assert.ok(flat.includes(".dsov-goal{display:flex;flex-direction:column;gap:3px;margin:0 0 6px"), "goal keeps its gap without the bar");
  assert.ok(flat.includes(".dsov-moreSteps:focus-visible"), "step toggle shows a keyboard focus ring");
  assert.ok(reduced.includes(".dsov-liveMeterFill{transition:none}"), "reduced motion drops the meter transition");

  /* helper units: todo counters and the review-submit tab handoff */
  assert.deepEqual(P.summarizeTodos(todoItems), { total: 7, completed: 4, running: 1, pending: 2, leftover: 3 }, "todo counters");
  assert.deepEqual(P.summarizeTodos([{ status: "nonsense" }]), { total: 1, completed: 0, running: 0, pending: 1, leftover: 1 }, "unknown status counts as pending");
  assert.deepEqual(P.summarizeTodos(null), { total: 0, completed: 0, running: 0, pending: 0, leftover: 0 }, "no plan counts zero");
  const tabCalls = [];
  assert.equal(
    P.finishPlanReviewTab({
      actions: {
        openTab: (kind, options) => tabCalls.push(["open", kind, options]),
        close: () => tabCalls.push(["close"]),
      },
    }),
    true,
    "review submit hands the tab back"
  );
  assert.deepEqual(tabCalls[0], ["open", P.TAB_KIND, { replaceTab: true }], "the overview replaces the plan tab");
  assert.equal(tabCalls.length, 1, "replaceTab closes the plan tab in the same step");
  const fallbackCalls = [];
  assert.equal(
    P.finishPlanReviewTab({
      actions: {
        openTab: () => {
          throw new Error("no overview type");
        },
        close: () => fallbackCalls.push("close"),
      },
    }),
    true,
    "a missing overview type still closes the tab"
  );
  assert.deepEqual(fallbackCalls, ["close"], "fallback closes the plan tab");
  assert.equal(P.finishPlanReviewTab(null), false, "no tab surface reports failure");
  assert.equal(
    P.finishPlanReviewTab({
      actions: {
        openTab: () => {
          throw new Error("x");
        },
        close: () => {
          throw new Error("y");
        },
      },
    }),
    false,
    "both channels failing reports failure"
  );

  /* dictionary parity for the new live keys */
  for (const key of ["progress.live", "progress.liveThinking", "progress.liveElapsed", "progress.liveElapsedTitle", "progress.meterTitle", "progress.leftover", "progress.staleHint"]) {
    assert.equal(typeof P.zh[key], "string", `zh has ${key}`);
    assert.equal(typeof P.en[key], "string", `en has ${key}`);
  }
}

/* ---- 20. change-only artifact rows (bash edits / Git-untracked files) ---- */
{
  const produced = [
    { path: "/work/proj/src/a.ts", description: "written by the write tool", time: 10 },
    { path: "viking://user/a/notes/plan.md", kind: "memory-file", time: 11 },
    { path: "plan:plan-1", plan: true, planTitle: "计划", time: 12 },
    { path: "conclusion:3", kind: "conclusion", title: "第 3 轮结论", time: 13 },
  ];
  const changed = [
    /* already named by a tool artifact: the row keeps its counts, no duplicate */
    { path: "src/a.ts", display: "src/a.ts", added: 3, deleted: 1, time: 20, turn: 3, coords: { seq: 42, turn: 3 } },
    /* a bash-edited untracked file has no tool artifact of its own */
    { path: "src/views/Meeting/components/TranscriptTurn.vue", display: "src/views/Meeting/components/TranscriptTurn.vue", added: 13, deleted: 7, time: 21, turn: 7, coords: { seq: 88, turn: 7 } },
    { path: "/elsewhere/out.md", display: "~/elsewhere/out.md", added: 2, deleted: 0, time: 22, turn: 7, coords: { seq: 88, turn: 7 } },
    { path: "src/assets/logo.png", display: "src/assets/logo.png", added: 0, deleted: 0, binary: true, time: 23, turn: 7, coords: { seq: 88, turn: 7 } },
  ];
  const rows = T.artifactRows("/work/proj", produced, changed, null);
  const changeRows = rows.filter((row) => row.changed === true);
  assert.equal(rows.length, 7, "tool artifacts first, then change-only files");
  assert.deepEqual(changeRows.map((row) => row.path), ["src/views/Meeting/components/TranscriptTurn.vue", "/elsewhere/out.md", "src/assets/logo.png"], "only files no artifact names become change rows");
  assert.equal(changeRows[0].added, 13, "a change row carries its line counts");
  assert.equal(changeRows[0].deleted, 7);
  assert.equal(changeRows[0].turn, 7, "a change row keeps its turn");
  assert.equal(changeRows[2].binary, true, "a binary change row keeps its flag");
  assert.equal(rows[0].path, "/work/proj/src/a.ts", "tool artifacts keep their order");
  assert.ok(rows.some((row) => row.plan === true) && rows.some((row) => row.kind === "conclusion"), "plan and conclusion rows keep their identity");
  const scrubbed = T.artifactRows("/work/proj", produced, changed, 21).filter((row) => row.changed === true);
  assert.deepEqual(scrubbed.map((row) => row.path), ["src/views/Meeting/components/TranscriptTurn.vue"], "the scrub point hides change rows recorded later");
  assert.equal(T.artifactRows("/work/proj", produced, null, null).length, 4, "no loaded summaries leaves artifacts alone");
  assert.equal(T.artifactRows(undefined, [], changed, null).length, 4, "with no artifacts every change row lists");
  assert.equal(
    T.artifactRows(undefined, [{ path: "/work/proj/src/a.ts", time: 10 }], changed, null).filter((row) => row.changed === true).length,
    3,
    "an unknown cwd still dedupes by path suffix"
  );
}

/* ---- 20b. a snapshot change folds with its time and needs no file tool ----- */
{
  const ev = (type, data, seq, time) => ({ type, data, seq, time });
  const folder = T.createFolder();
  folder.sessionId = "s-changes";
  const W = "/w";
  T.foldEvent(folder, ev("turn/start", { turn: 1 }, 1, 100), W);
  T.foldEvent(folder, ev("workspace/changes", { turn: 1 }, 2, 149), W);
  T.foldEvent(folder, ev("turn/start", { turn: 2 }, 3, 200), W);
  T.foldEvent(folder, ev("tool/call", { callId: "b1", name: "bash", arguments: JSON.stringify({ command: "printf x >> src/new.vue" }) }, 4, 201), W);
  T.foldEvent(folder, ev("workspace/changes", { turn: 2 }, 5, 260), W);
  const win = { hasMore: false, entries: [] };
  const all = T.buildState(folder, win, 0, "all");
  assert.deepEqual(all.changeTurns, [{ seq: 2, turn: 1, time: 149 }, { seq: 5, turn: 2, time: 260 }], "change turns keep the announcing event's time");
  const latest = T.buildState(folder, win, 0, "latest");
  assert.deepEqual(latest.changeTurns, [{ seq: 5, turn: 2, time: 260 }], "the latest scope keeps only its own change");
  assert.equal(latest.stats.files, 0, "a bash edit stays invisible to the tool-based file count");
  const files = [{ path: "src/new.vue", display: "src/new.vue", added: 1, deleted: 0, time: 260, turn: 2, coords: { seq: 5, turn: 2 } }];
  const rows = T.artifactRows("/w", latest.artifacts, files, null);
  assert.equal(rows.length, 1, "the snapshot's file becomes the only artifact row");
  assert.equal(rows[0].changed, true, "the row is marked as a snapshot change");
  assert.equal(rows[0].path, "src/new.vue");
  assert.equal(rows[0].turn, 2, "the row keeps the turn that recorded it");
}

/* ---- 21. ArtifactsSection lists the changed file beside the produced one -- */
/* expand(), but a function component receives its children too: the artifacts list
   renders Section rows through props.children, which the jsx stub keeps apart. */
function expandWithChildren(node) {
  if (Array.isArray(node)) return node.map(expandWithChildren);
  if (node && typeof node === "object") {
    if (typeof node.type === "function" && node.props) {
      const children = node.children === undefined ? [] : expandWithChildren(node.children);
      const props = children.length === 0 ? node.props : { ...node.props, children: children.length === 1 ? children[0] : children };
      return expandWithChildren(node.type(props));
    }
    return { type: node.type, props: node.props, children: expandWithChildren(node.children) };
  }
  return node;
}
{
  assert.equal(typeof T.zh["artifact.change"], "string", "zh has artifact.change");
  assert.equal(typeof T.en["artifact.change"], "string", "en has artifact.change");
  assert.equal(typeof T.zh["artifact.changeHint"], "string", "zh has artifact.changeHint");
  assert.equal(typeof T.en["artifact.changeHint"], "string", "en has artifact.changeHint");
  const host = materialize(undefined);
  const summary = {
    artifacts: [{ path: "src/a.ts", time: 10, seq: 10 }],
    changeTurns: [{ seq: 88, turn: 7, time: 21 }],
    turnStart: 1,
    turnEnd: 30,
  };
  const stats = new Map([
    ["src/a.ts", { added: 3, deleted: 1 }],
    ["src/views/Meeting/components/TranscriptTurn.vue", { added: 13, deleted: 7, coords: { seq: 88, turn: 7 }, index: 0 }],
  ]);
  const changeFiles = [
    { path: "src/views/Meeting/components/TranscriptTurn.vue", display: "src/views/Meeting/components/TranscriptTurn.vue", added: 13, deleted: 7, time: 21, turn: 7, coords: { seq: 88, turn: 7 } },
  ];
  resetHooks(true);
  const tree = expandWithChildren(
    host.instance._test.ArtifactsSection({ summary, t: (key) => key, binding: null, stats, changeFiles, asOf: null, introSeq: 0 })
  );
  const rowText = (n) => (Array.isArray(n.children) ? n.children[0] : n.children);
  const names = collect(tree, (n) => n.props && n.props.className === "dsov-artifactName").map(rowText);
  assert.deepEqual(names, ["a.ts", "TranscriptTurn.vue"], "the Git-recorded change lists beside the produced file");
  const badges = collect(tree, (n) => n.props && n.props.className === "dsov-badge").map(rowText);
  assert.ok(badges.includes("artifact.change"), "the change row says where it came from");
  const counts = collect(tree, (n) => n.props && n.props.className === "dsov-counts");
  assert.equal(counts.length, 2, "both file rows show their line counts");
  const heading = collect(tree, (n) => n.props && n.props.className === "dsov-count")[0];
  assert.equal(rowText(heading), "2", "the section badge counts artifacts plus change-only files");
  /* the timeline scrub point gates change rows exactly like artifacts */
  resetHooks(true);
  const scrubbedTree = expandWithChildren(
    host.instance._test.ArtifactsSection({ summary, t: (key) => key, binding: null, stats, changeFiles, asOf: 15, introSeq: 0 })
  );
  const scrubbedNames = collect(scrubbedTree, (n) => n.props && n.props.className === "dsov-artifactName").map(rowText);
  assert.deepEqual(scrubbedNames, ["a.ts"], "a scrub point before the change event hides the change row");
}

/* ---- 22. 宿主 OpenViking 代理：/api/overview.viking --------------------- */
/* The browser must never talk to OpenViking directly: the host relays reads and
 * listings with the API key it reads from ~/.openviking. One offline upstream
 * (listen(0)) records every request so the upstream contract is observable. */
const hostModule = await import(new URL("../index.js", import.meta.url));
const HOST = hostModule._internal;
assert.equal(typeof hostModule.apply, "function", "index.js exports apply");
assert.equal(HOST.VIKING_PATH, "/api/overview.viking", "host proxy route constant");
assert.equal(HOST.REVEAL_PATH, "/api/overview.reveal", "reveal route constant stays unchanged");

const upstreamCalls = [];
let upstreamReply = () => ({ status: 200, body: "{}" });
const upstream = createServer((request, response) => {
  upstreamCalls.push({ method: request.method, url: request.url, headers: request.headers });
  const reply = upstreamReply();
  response.writeHead(reply.status, { "content-type": "application/json; charset=utf-8" });
  response.end(reply.body);
});
await new Promise((resolve) => upstream.listen(0, "127.0.0.1", resolve));
upstream.unref(); // a leaked socket must never hold the test process open
const upstreamOrigin = `http://127.0.0.1:${upstream.address().port}`;
const HOST_CFG = { vikingUrl: upstreamOrigin, vikingAccount: "acct-test", vikingUser: "user-test" };
const HOST_KEY = await HOST.vikingApiKey();
/* Independent of vikingApiKey(): when a local conf file does carry a key, the
 * proxy must send one — otherwise a silently null key would slip through. */
function confCarriesKey() {
  const sources = [
    [join(homedir(), ".openviking", "ovcli.conf"), (parsed) => parsed && parsed.api_key],
    [join(homedir(), ".openviking", "ov.conf"), (parsed) => parsed && parsed.server && parsed.server.root_api_key],
  ];
  for (const [file, pick] of sources) {
    try {
      const value = pick(JSON.parse(readFileSync(file, "utf8")));
      if (typeof value === "string" && value.trim() !== "") return true;
    } catch {
      /* no such conf file on this machine */
    }
  }
  return false;
}
/* one proxy call: returns the browser-side status/body the client would see */
async function proxy(query, config = HOST_CFG) {
  const response = await HOST.handleViking(new Request(`http://localhost${HOST.VIKING_PATH}?${new URLSearchParams(query)}`), config);
  return { status: response.status, text: await response.text() };
}
/* the last upstream request, parsed as the URL OpenViking actually receives */
function lastUpstream() {
  const call = upstreamCalls[upstreamCalls.length - 1];
  const target = new URL(call.url, "http://localhost");
  return { call, target, params: target.searchParams, keys: [...target.searchParams.keys()].sort() };
}
const NO_URL_CFG = { vikingUrl: "", vikingAccount: "acct-test", vikingUser: "user-test" };

try {
  /* read: content/read path, raw=true, config account/user, key header, verbatim body */
  upstreamCalls.length = 0;
  const readPayload = JSON.stringify({ status: "ok", result: "# 记忆\n\n正文" });
  upstreamReply = () => ({ status: 200, body: readPayload });
  const readUri = "viking://user/demo/memories/preferences/a b.md";
  const read = await proxy({ op: "read", uri: readUri });
  assert.equal(read.status, 200, "read relays a 200");
  assert.equal(read.text, readPayload, "read relays the upstream body byte for byte");
  assert.equal(upstreamCalls.length, 1, "read issues exactly one upstream call");
  const readCall = lastUpstream();
  assert.equal(readCall.call.method, "GET", "the proxy fetches, it does not forward the browser verb");
  assert.equal(readCall.target.pathname, "/api/v1/content/read", "op=read maps to content/read");
  assert.equal(readCall.params.get("uri"), readUri, "the viking uri reaches OpenViking undecoded");
  assert.equal(readCall.params.get("raw"), "true", "content/read asks for the raw markdown");
  assert.equal(readCall.params.get("account_id"), "acct-test", "account comes from the row config");
  assert.equal(readCall.params.get("user_id"), "user-test", "user comes from the row config");
  assert.deepEqual(readCall.keys, ["account_id", "raw", "uri", "user_id"], "no extra upstream parameters");
  if (HOST_KEY === null) {
    assert.equal(readCall.call.headers["x-api-key"], undefined, "no key header when neither config file carries one");
  } else {
    assert.equal(readCall.call.headers["x-api-key"], HOST_KEY, "the host key is forwarded (never the browser's)");
  }
  if (confCarriesKey()) assert.ok(typeof HOST_KEY === "string" && HOST_KEY !== "", "a key on disk must reach the proxy");
  assert.equal(readCall.call.headers.accept, "application/json", "the proxy asks for JSON");

  /* ls: fs/ls path, no raw, same account/user */
  upstreamCalls.length = 0;
  const lsPayload = JSON.stringify({ status: "ok", result: [{ uri: "viking://user/demo/memories/x.md", isDir: false, size: 7 }] });
  upstreamReply = () => ({ status: 200, body: lsPayload });
  const ls = await proxy({ op: "ls", uri: "viking://user/demo/memories" });
  assert.equal(ls.status, 200, "ls relays a 200");
  assert.equal(ls.text, lsPayload, "ls relays the upstream body byte for byte");
  const lsCall = lastUpstream();
  assert.equal(lsCall.target.pathname, "/api/v1/fs/ls", "op=ls maps to fs/ls");
  assert.equal(lsCall.params.get("uri"), "viking://user/demo/memories");
  assert.equal(lsCall.params.has("raw"), false, "ls never asks for raw");
  assert.deepEqual(lsCall.keys, ["account_id", "uri", "user_id"], "ls sends uri + config account/user only");

  /* security regression: a crafting client cannot override account/user from the query */
  upstreamCalls.length = 0;
  upstreamReply = () => ({ status: 200, body: lsPayload });
  await proxy({ op: "ls", uri: "viking://user/demo", account_id: "evil", user_id: "evil" });
  const evilCall = lastUpstream();
  assert.equal(evilCall.params.get("account_id"), "acct-test", "query account_id is ignored");
  assert.equal(evilCall.params.get("user_id"), "user-test", "query user_id is ignored");
  assert.deepEqual(evilCall.keys, ["account_id", "uri", "user_id"], "the evil parameters are dropped, not appended");

  /* no credentials file at all (auth may be open): proxy without a key header */
  const realHome = process.env.HOME;
  upstreamCalls.length = 0;
  process.env.HOME = join(realHome ?? homedir(), "no-such-home-for-proxy-test");
  try {
    assert.equal(await HOST.vikingApiKey(), null, "an empty HOME resolves no key");
    upstreamReply = () => ({ status: 200, body: lsPayload });
    const keyless = await proxy({ op: "ls", uri: "viking://user/demo" });
    assert.equal(keyless.status, 200, "an unauthenticated OpenViking is still proxied");
    assert.equal(lastUpstream().call.headers["x-api-key"], undefined, "no key header when no conf carries one");
    assert.equal(lastUpstream().params.get("account_id"), "acct-test");
  } finally {
    if (realHome === undefined) delete process.env.HOME;
    else process.env.HOME = realHome;
  }
  assert.equal(await HOST.vikingApiKey(), HOST_KEY, "the real key resolution is restored");

  /* upstream 401 is relayed as HTTP 200 with the JSON envelope intact */
  upstreamCalls.length = 0;
  const errorEnvelope = JSON.stringify({ status: "error", error: { message: "Unauthorized: invalid api key" } });
  upstreamReply = () => ({ status: 401, body: errorEnvelope });
  const relayed = await proxy({ op: "read", uri: "viking://user/demo/memories/x.md" });
  assert.equal(relayed.status, 200, "an upstream 401 is not a proxy failure");
  assert.equal(relayed.text, errorEnvelope, "the upstream error envelope reaches the client verbatim");

  /* proxy-level faults: 400 invalid op / uri, 422 unconfigured, 502 unreachable */
  upstreamCalls.length = 0;
  const badOp = await proxy({ op: "delete", uri: "viking://user/demo" });
  assert.equal(badOp.status, 400);
  assert.equal(badOp.text, "Invalid viking operation.");
  const missingOp = await proxy({ uri: "viking://user/demo" });
  assert.equal(missingOp.status, 400, "a missing op is invalid too");
  assert.equal(missingOp.text, "Invalid viking operation.");
  const traversal = await proxy({ op: "read", uri: "/etc/passwd" });
  assert.equal(traversal.status, 400, "a non-viking uri is rejected");
  assert.equal(traversal.text, "Invalid viking URI.");
  const controls = await proxy({ op: "read", uri: "viking://user/demo/a\nb.md" });
  assert.equal(controls.status, 400, "control characters in the uri are rejected");
  assert.equal(controls.text, "Invalid viking URI.");
  const noUrl = await proxy({ op: "read", uri: "viking://user/demo/x.md" }, NO_URL_CFG);
  assert.equal(noUrl.status, 422);
  assert.equal(noUrl.text, "OpenViking server URL is not configured.");
  const unreachable = await proxy({ op: "read", uri: "viking://user/demo/x.md" }, { ...HOST_CFG, vikingUrl: "http://127.0.0.1:1" });
  assert.equal(unreachable.status, 502, "an unreachable OpenViking is a gateway fault");
  assert.equal(unreachable.text, "OpenViking server unreachable.");
  assert.equal(upstreamCalls.length, 0, "a rejected request never reaches OpenViking");

  /* apply() registers both host routes inside one effect, with the right methods */
  const hostRegistrations = [];
  const hostDisposers = [];
  const hostEvents = [];
  const hostCtx = {
    on: (event) => {
      hostEvents.push(event);
      return () => {};
    },
    effect: (fn) => {
      const dispose = fn();
      if (typeof dispose === "function") hostDisposers.push(dispose);
      return typeof dispose === "function" ? dispose : () => {};
    },
    connection: {
      fetch: {
        register(definition) {
          hostRegistrations.push(definition);
          return () => {};
        },
      },
    },
  };
  hostModule.apply(hostCtx, HOST_CFG);
  assert.ok(hostEvents.includes("webserver/index-inject"), "the config injection listener stays registered");
  assert.equal(hostRegistrations.length, 2, "apply registers exactly two host routes");
  const vikingRoute = hostRegistrations.find((entry) => entry.path === HOST.VIKING_PATH);
  const revealRoute = hostRegistrations.find((entry) => entry.path === HOST.REVEAL_PATH);
  assert.ok(vikingRoute, "the OpenViking proxy route is registered");
  assert.deepEqual(vikingRoute.methods, ["GET"], "the proxy route is GET");
  assert.equal(vikingRoute.requestBody, "buffered");
  assert.ok(revealRoute, "the reveal route is still registered");
  assert.deepEqual(revealRoute.methods, ["POST"], "the reveal route stays POST");
  assert.equal(typeof vikingRoute.fetch, "function");
  assert.equal(hostDisposers.length, 1, "one effect owns both routes");
  /* the registered handler really is the proxy: a bad op answers 400 without an upstream call */
  upstreamCalls.length = 0;
  const routeResponse = await vikingRoute.fetch(new Request(`http://localhost${HOST.VIKING_PATH}?op=bogus&uri=viking://user/demo`));
  assert.equal(routeResponse.status, 400, "the registered handler runs handleViking");
  assert.equal(await routeResponse.text(), "Invalid viking operation.");
  assert.equal(upstreamCalls.length, 0, "the route handler rejected before any upstream call");
} finally {
  upstream.closeAllConnections();
  await new Promise((resolve) => upstream.close(resolve));
}

/* The host names the profile it serves beside the config global; the client turns that
 * name into the manual-update commands. A Host without profileContext keeps the
 * client's own "web" fallback. */
function injectedGlobals(profile) {
  let listener = null;
  hostModule.apply(
    {
      on: (event, handler) => {
        if (event === "webserver/index-inject") listener = handler;
        return () => {};
      },
      get: (name) => (name === "profileContext" ? profile : undefined),
    },
    HOST_CFG
  );
  assert.equal(typeof listener, "function", "apply registers the index-inject listener");
  const table = [];
  listener(table);
  return table;
}
assert.deepEqual(
  injectedGlobals({ name: "web-rel" }),
  [
    { kind: "global", name: "__DSH_CONVERSATION_OVERVIEW_CONFIG__", value: HOST_CFG },
    { kind: "global", name: "__DSH_CONVERSATION_OVERVIEW_PROFILE__", value: "web-rel" },
  ],
  "the host injects the running profile next to the config"
);
assert.deepEqual(
  injectedGlobals(undefined),
  [{ kind: "global", name: "__DSH_CONVERSATION_OVERVIEW_CONFIG__", value: HOST_CFG }],
  "no profileContext leaves the client's web fallback in charge"
);
assert.equal(
  injectedGlobals({ name: "" }).filter((entry) => entry.name === "__DSH_CONVERSATION_OVERVIEW_PROFILE__").length,
  0,
  "an empty profile name is not injected"
);

/* ---- 23. 客户端记忆读取走同源代理：fetchVikingContent / fetchVikingDir --- */
const realFetch = globalThis.fetch;
const stubCalls = [];
/* Replace the global fetch for these tests only; every call is recorded so the
 * same-origin proxy contract stays observable. Restored in the finally below. */
function stubFetch(reply) {
  globalThis.fetch = async (url, init) => {
    stubCalls.push({ url: String(url), init });
    return reply(String(url), init);
  };
}
const stubJson = (value) => new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
const requestOf = (index = 0) => new URL(stubCalls[index].url, "http://localhost");

try {
  /* read success: same-origin proxy, op=read, no account/user in the URL */
  stubCalls.length = 0;
  stubFetch(() => stubJson({ status: "ok", result: "# 记忆\n\n正文" }));
  const memoryUri = "viking://user/demo/memories/preferences/a b.md";
  const markdown = await T.fetchVikingContent(memoryUri);
  assert.equal(markdown, "# 记忆\n\n正文", "read returns the markdown payload");
  assert.equal(stubCalls.length, 1, "one browser request per read");
  assert.ok(stubCalls[0].url.startsWith("/api/overview.viking?"), `browser hits the same-origin proxy: ${stubCalls[0].url}`);
  const readRequest = requestOf();
  assert.equal(readRequest.pathname, "/api/overview.viking");
  assert.equal(readRequest.searchParams.get("op"), "read");
  assert.equal(readRequest.searchParams.get("uri"), memoryUri);
  assert.equal(readRequest.searchParams.has("account_id"), false, "the browser never sends the account");
  assert.equal(readRequest.searchParams.has("user_id"), false, "the browser never sends the user");
  assert.equal(stubCalls[0].init.signal, undefined, "no signal when the caller passes none");

  /* directory misread: error.directory tells the viewer to fall back to ls */
  stubCalls.length = 0;
  stubFetch(() =>
    stubJson({
      status: "error",
      error: { message: "Directory URI is not readable as a file: viking://user/demo/memories", details: { actual: "directory" } },
    })
  );
  await assert.rejects(
    () => T.fetchVikingContent("viking://user/demo/memories"),
    (error) => {
      assert.match(error.message, /Directory URI is not readable as a file/, "the upstream message is kept");
      assert.equal(error.directory, true, "error.directory flags the directory branch");
      return true;
    },
    "reading a directory rejects with error.directory"
  );

  /* the ls it then performs: op=ls, entries mapped and sorted (dirs first, then name) */
  stubCalls.length = 0;
  stubFetch(() =>
    stubJson({
      status: "ok",
      result: [
        { uri: "viking://user/demo/memories/zeta.md", isDir: false, size: 12, modTime: "2026-11-01T00:00:00Z" },
        { uri: "viking://user/demo/memories/b-dir", isDir: true },
        { uri: "viking://user/demo/memories/alpha.md", isDir: false, size: 5, modTime: "2026-10-31T00:00:00Z", abstract: "摘要" },
        { uri: "viking://user/demo/memories/a-dir", isDir: true },
      ],
    })
  );
  const entries = await T.fetchVikingDir("viking://user/demo/memories");
  assert.equal(requestOf().searchParams.get("op"), "ls", "directory listing uses op=ls");
  assert.equal(requestOf().searchParams.get("uri"), "viking://user/demo/memories");
  assert.equal(requestOf().searchParams.has("account_id"), false, "ls goes through the proxy too");
  assert.deepEqual(
    entries.map((entry) => entry.name),
    ["a-dir", "b-dir", "alpha", "zeta"],
    "directories first, then by name"
  );
  const dirEntry = entries[0];
  assert.equal(dirEntry.uri, "viking://user/demo/memories/a-dir");
  assert.equal(dirEntry.isDir, true);
  assert.equal(dirEntry.size, null, "a missing size reads as null");
  assert.equal(dirEntry.time, 0, "a missing modTime reads as 0");
  assert.equal(dirEntry.abstract, undefined, "a missing abstract stays undefined");
  const alpha = entries.find((entry) => entry.name === "alpha");
  assert.deepEqual(
    alpha,
    {
      uri: "viking://user/demo/memories/alpha.md",
      name: "alpha",
      isDir: false,
      size: 5,
      time: Date.parse("2026-10-31T00:00:00Z"),
      abstract: "摘要",
    },
    "an entry is mapped to the view model"
  );

  /* proxy route not ready: 404 means "restart DSH" */
  stubCalls.length = 0;
  stubFetch(() => new Response("", { status: 404 }));
  T.__setRuntime({ t: (key) => (typeof T.zh[key] === "string" ? T.zh[key] : key), ctx: null });
  await assert.rejects(
    () => T.fetchVikingContent("viking://user/demo/memories/x.md"),
    (error) => {
      assert.equal(error.message, T.zh["viking.proxyRestart"], "404 maps to the localized restart hint");
      return true;
    },
    "a missing proxy route asks for a restart"
  );
  T.__setRuntime(null);
  await assert.rejects(
    () => T.fetchVikingContent("viking://user/demo/memories/x.md"),
    (error) => {
      assert.equal(error.message, "viking.proxyRestart", "without a locale the raw key is the fallback");
      return true;
    },
    "the restart hint falls back to the dictionary key"
  );

  /* other proxy failures: short text body wins, an empty body yields HTTP <status> */
  stubFetch(() => new Response("proxy route is disabled", { status: 503 }));
  await assert.rejects(
    () => T.fetchVikingContent("viking://user/demo/memories/x.md"),
    (error) => {
      assert.equal(error.message, "proxy route is disabled", "a short proxy body is the message");
      return true;
    }
  );
  stubFetch(() => new Response("", { status: 500 }));
  await assert.rejects(
    () => T.fetchVikingContent("viking://user/demo/memories/x.md"),
    (error) => {
      assert.equal(error.message, "HTTP 500", "an empty proxy body falls back to the status");
      return true;
    }
  );

  /* read error envelope: upstream message, not a directory */
  stubFetch(() => stubJson({ status: "error", error: { message: "Blocked: no access to this memory" } }));
  await assert.rejects(
    () => T.fetchVikingContent("viking://user/demo/memories/x.md"),
    (error) => {
      assert.equal(error.message, "Blocked: no access to this memory", "the upstream read error surfaces verbatim");
      assert.equal(error.directory, false, "a plain error is not the directory branch");
      return true;
    }
  );

  /* ls error envelope: upstream message, else the generic "error" */
  stubCalls.length = 0;
  stubFetch(() => stubJson({ status: "error", error: { message: "Permission denied: viking://user/demo" } }));
  await assert.rejects(
    () => T.fetchVikingDir("viking://user/demo/memories"),
    (error) => {
      assert.equal(error.message, "Permission denied: viking://user/demo", "the upstream ls error surfaces verbatim");
      return true;
    }
  );
  stubFetch(() => stubJson({ status: "error" }));
  await assert.rejects(
    () => T.fetchVikingDir("viking://user/demo/memories"),
    (error) => {
      assert.equal(error.message, "error", "a bare error envelope reads as error");
      return true;
    }
  );
} finally {
  globalThis.fetch = realFetch;
  T.__setRuntime(null);
}

/* ---- 24. 步骤作用摘要与弹层点击归属 ------------------------------------ */
{
  /* A. popoverPressStays: because both panels portal to the body, the wrapper
     around the pill can never be their parent — only the panel ref and the
     anchor ref decide whether a press keeps the popover open. */
  assert.equal(typeof T.popoverPressStays, "function", "popoverPressStays is exported for the click contract");
  const insidePanel = { id: "panel-row" };
  const insideAnchor = { id: "pill" };
  const outside = { id: "elsewhere" };
  const fakeAnchor = { contains: (target) => target === insideAnchor };
  const fakePanel = { contains: (target) => target === insidePanel };
  assert.equal(T.popoverPressStays(fakeAnchor, fakePanel, insidePanel), true, "a press inside the panel keeps it open");
  assert.equal(T.popoverPressStays(fakeAnchor, fakePanel, insideAnchor), true, "a press on the anchor pill keeps it open");
  assert.equal(T.popoverPressStays(fakeAnchor, fakePanel, outside), false, "an outside press dismisses the popover");
  assert.equal(T.popoverPressStays(fakeAnchor, null, insideAnchor), true, "a panel that is not mounted yet still matches the anchor");
  assert.equal(T.popoverPressStays(fakeAnchor, null, insidePanel), false, "an unmounted panel cannot claim a press");
  assert.equal(T.popoverPressStays(null, fakePanel, insideAnchor), false, "a missing anchor is simply no hit");
  assert.doesNotThrow(() => T.popoverPressStays(null, undefined, outside), "null anchor/panel never throws");
  assert.equal(T.popoverPressStays(null, undefined, outside), false, "no anchor and no panel means outside");
  assert.equal(T.popoverPressStays({}, {}, insidePanel), false, "objects without contains are ignored");
  assert.equal(T.popoverPressStays({ contains: null }, { contains: "x" }, insideAnchor), false, "non-function contains is ignored, not called");

  /* the refs moved from the toolbar wrapper onto the portaled panels themselves */
  const flatPop = clientSource.replace(/\n/g, "");
  assert.ok(flatPop.includes('className: "dsov-errPop", ref: err.popRef'), "the failure panel owns its own ref");
  assert.ok(flatPop.includes('className: "dsov-morePop", ref: more.popRef'), "the 「更多」 panel owns its own ref");
  assert.ok(!/className: "dsov-statWrap"[^}]*ref:/.test(flatPop), "the stat wrapper no longer carries a popover ref");
  assert.ok(/\.dsov-errPop\{[^}]*user-select:text/.test(flatPop), "failure details stay text-selectable");
  assert.ok(/\.dsov-morePop\{[^}]*user-select:text/.test(flatPop), "the session-stat panel stays text-selectable");
  assert.ok(
    flatPop.includes("if (popoverPressStays(anchorRef.current, popRef.current, event.target)) return;"),
    "the outside-press handler asks popoverPressStays before closing"
  );

  /* B. stepPurpose: the tool call's own description, first non-empty line, capped */
  assert.equal(T.stepPurpose("bash", { command: "npm test", description: "跑离线测试" }), "跑离线测试", "a bash description becomes the purpose");
  assert.equal(T.stepPurpose("bash", { description: "\n  \n跑离线测试\nnpm test" }), "跑离线测试", "the first non-empty line wins over leading blanks");
  assert.equal(T.stepPurpose("bash", { description: "  跑离线测试  " }), "跑离线测试", "the kept line is trimmed");
  assert.equal(T.stepPurpose("bash", { description: "第一行\r\n第二行" }), "第一行", "CRLF descriptions keep only the first line");
  assert.equal(T.stepPurpose("bash", { description: " \n\t \r\n " }), "", "a whitespace-only description yields no purpose");
  assert.equal(T.stepPurpose("bash", { description: "" }), "", "an empty description yields no purpose");
  const longPurpose = "测".repeat(161);
  const clippedPurpose = T.stepPurpose("bash", { description: longPurpose });
  assert.equal(clippedPurpose.length, 160, "an over-long purpose is capped at 160 chars");
  assert.ok(clippedPurpose.endsWith("…"), "the capped purpose ends with an ellipsis");
  assert.equal(clippedPurpose, `${"测".repeat(159)}…`, "the cap keeps 159 chars plus the ellipsis");
  const exactPurpose = "测".repeat(160);
  assert.equal(T.stepPurpose("bash", { description: exactPurpose }), exactPurpose, "exactly 160 chars is left alone");
  /* the cap counts code points, so an astral character is never cut in half */
  const emoji = "😀";
  const clippedEmoji = T.stepPurpose("bash", { description: emoji.repeat(161) });
  assert.equal(Array.from(clippedEmoji).length, 160, "the cap counts 160 code points, not UTF-16 units");
  assert.ok(clippedEmoji.endsWith("…"), "the capped emoji purpose ends with an ellipsis");
  assert.equal(clippedEmoji, `${emoji.repeat(159)}…`, "the cap keeps 159 whole emoji plus the ellipsis");
  assert.equal(clippedEmoji.split(emoji).join(""), "…", "nothing but the ellipsis survives besides whole emoji");
  assert.ok(!/[\uD800-\uDFFF]/.test(clippedEmoji.split(emoji).join("")), "the cut leaves no isolated surrogate half");
  assert.equal(T.stepPurpose("bash", { description: emoji.repeat(160) }), emoji.repeat(160), "160 emoji are left alone");
  assert.equal(Array.from(T.stepPurpose("bash", { description: emoji.repeat(160) })).length, 160, "160 emoji stay 160 code points");
  /* a mixed cap: CJK + emoji still counts code points */
  const mixedEmoji = T.stepPurpose("bash", { description: `${"测".repeat(80)}${emoji.repeat(81)}` });
  assert.equal(Array.from(mixedEmoji).length, 160, "a mixed description is capped by code points");
  assert.equal(mixedEmoji, `${"测".repeat(80)}${emoji.repeat(79)}…`, "the mixed cap keeps whole characters plus the ellipsis");
  assert.equal(T.stepPurpose("bash", {}), "", "a missing description yields no purpose");
  assert.equal(T.stepPurpose("bash", { description: 42 }), "", "a numeric description yields no purpose");
  assert.equal(T.stepPurpose("bash", { description: null }), "", "a null description yields no purpose");
  assert.equal(T.stepPurpose("bash", null), "", "no parsed args yields no purpose");
  assert.equal(T.stepPurpose("bash", undefined), "", "undefined args yields no purpose");

  /* C. foldEvent stores the purpose beside the unchanged detail/full text */
  const ev = (type, data, seq, time) => ({ type, data, seq, time });
  const purposeFolder = T.createFolder();
  purposeFolder.sessionId = "s-purpose";
  const W = "/w";
  T.foldEvent(purposeFolder, ev("turn/start", { turn: 1 }, 1, 100), W);
  T.foldEvent(purposeFolder, ev("tool/call", { callId: "b1", name: "bash", arguments: JSON.stringify({ command: "npm test", description: "跑离线测试" }) }, 2, 101), W);
  T.foldEvent(purposeFolder, ev("tool/call", { callId: "b2", name: "bash", arguments: JSON.stringify({ command: "ls -la" }) }, 3, 102), W);
  const purposeState = T.buildState(purposeFolder, { hasMore: false, entries: [] }, 0, "latest");
  const stepByCall = new Map(purposeState.steps.map((step) => [step.callId, step]));
  const described = stepByCall.get("b1");
  assert.ok(described, "the described call folds into the step window");
  assert.equal(described.purpose, "跑离线测试", "the folded step carries the call's purpose");
  assert.equal(described.detail, "npm test", "detail still shows the command");
  assert.equal(described.full, "npm test", "full still shows the command");
  assert.equal(described.done, false, "the call is still running until its result");
  const undescribed = stepByCall.get("b2");
  assert.ok(undescribed, "the undescribed call folds too");
  assert.equal(undescribed.purpose, "", "a call without a description folds an empty purpose");
  assert.equal(undescribed.detail, "ls -la", "the undescribed call keeps its detail");
  assert.equal(undescribed.full, "ls -la", "the undescribed call keeps its full text");
}

/* ---- 25. 有子代理时的进展展示：统一展开图标 / 行摘要取 description /
       catalog 记录 name / 子代理行与父步骤运行态 / 控制工具 outcome ---------- */
{
  const flatSrc = clientSource.replace(/\n/g, "");

  /* A1. stepDetail 先取工具自带的行摘要（description），prompt 只在没有时回退 */
  assert.equal(T.stepDetail("subagent", { description: "评审任务", name: "ov-x", prompt: "请对 ..." }), "评审任务", "subagent 行摘要取 description");
  assert.equal(T.stepDetail("spawn_teammate", { name: "verifier", description: "验证者", prompt: "p" }), "验证者", "spawn_teammate 行摘要取 description");
  assert.equal(T.stepDetail("team_task_create", { subject: "任务标题", description: "细节" }), "任务标题", "团队任务仍以 subject 作行摘要");
  assert.equal(T.stepDetail("bash", { command: "npm test", description: "跑离线测试" }), "npm test", "bash 仍以命令作行摘要");
  assert.equal(T.stepDetail("subagent", { prompt: "请对 ..." }), "请对 ...", "没有 description 时回退 prompt");
  assert.equal(T.stepDetail("subagent", { description: "   " }), "", "空白 description 不算行摘要");
  assert.equal(T.stepDetail("subagent", { description: "评审\n任务" }), "评审 任务", "行摘要折叠成一行");
  const longLabel = "评测".repeat(40);
  assert.equal(T.stepDetail("subagent", { description: longLabel }), `${longLabel.slice(0, 61)}…`, "行摘要仍截断到 64 字符");
  /* stepFull 的顺序不变：prompt 才是完整指令 */
  assert.equal(T.stepFull("subagent", { description: "评审任务", prompt: "请对 ..." }), "请对 ...", "stepFull 仍优先 prompt");
  assert.equal(T.stepFull("subagent", { description: "评审任务" }), "评审任务", "stepFull 在无 prompt 时回退 description");
  assert.equal(T.stepFull("team_task_create", { subject: "任务标题", description: "细节" }), "任务标题", "stepFull 仍先取 subject");
  assert.equal(T.stepFull("subagent", { prompt: "x".repeat(4200) }).length, 4000, "stepFull 仍硬截断到 4000");

  /* A1b. 代理 / 团队任务 / 后台作业工具：没有文案参数时用 agent / task_id / job_id 作行摘要 */
  assert.equal(T.stepDetail("send_message", { agent: "ov-ux-review", message: "..." }), "ov-ux-review", "send_message 行摘要取 agent");
  assert.equal(T.stepDetail("interrupt_agent", { agent: "ov-ux-review" }), "ov-ux-review", "interrupt_agent 行摘要取 agent");
  assert.equal(T.stepDetail("team_task_get", { task_id: "task-1" }), "task-1", "team_task_get 行摘要取 task_id");
  assert.equal(T.stepDetail("team_task_update", { task_id: "task-1", action: "complete" }), "task-1", "team_task_update 行摘要取 task_id");
  assert.equal(T.stepDetail("job_output", { job_id: "job-1" }), "job-1", "job_output 行摘要取 job_id");
  assert.equal(T.stepDetail("job_kill", { job_id: "job-1", reason: "stop" }), "job-1", "job_kill 行摘要取 job_id");
  /* 优先级不变：subject > description > prompt > agent > task_id > job_id */
  assert.equal(T.stepDetail("team_task_update", { subject: "标题", task_id: "task-1" }), "标题", "subject 仍压过 task_id");
  assert.equal(T.stepDetail("subagent", { description: "描述", agent: "a" }), "描述", "description 仍压过 agent");
  assert.equal(T.stepDetail("subagent", { prompt: "提示", agent: "a" }), "提示", "prompt 仍压过 agent");
  assert.equal(T.stepDetail("send_message", { agent: "a", task_id: "t" }), "a", "agent 排在 task_id 之前");
  assert.equal(T.stepDetail("team_task_get", { task_id: "t", job_id: "j" }), "t", "task_id 排在 job_id 之前");
  assert.equal(T.stepDetail("bash", { command: "npm test", task_id: "t" }), "npm test", "command 仍最优先");
  assert.equal(T.stepDetail("job_output", { job_id: "   " }), "", "空白 job_id 不算行摘要");
  assert.equal(T.stepDetail("send_message", { agent: "a", message: "请把结果发给我" }).includes("请把结果发给我"), false, "message 不参与行摘要");
  /* stepFull 同样接受这三个键，但 prompt 依旧优先 */
  assert.equal(T.stepFull("send_message", { agent: "a", message: "m" }), "a", "stepFull 在没有 prompt 时回退 agent");
  assert.equal(T.stepFull("team_task_get", { task_id: "t", job_id: "j" }), "t", "stepFull 的 task_id 也排在 job_id 之前");
  assert.equal(T.stepFull("job_kill", { job_id: "j", reason: "stop" }), "j", "stepFull 回退 job_id");

  /* A2. purpose：子代理用 description，团队任务用 subject，纯状态更新没有作用句 */
  assert.equal(T.stepPurpose("subagent", { description: "评审任务", prompt: "请对 ..." }), "评审任务", "purpose 取 description");
  assert.equal(T.stepPurpose("spawn_teammate", { name: "verifier", description: "验证者", prompt: "p" }), "验证者", "purpose 取 description 而非 name");
  assert.equal(T.stepPurpose("team_task_create", { subject: "任务标题", description: "细节\n第二行" }), "任务标题", "团队任务创建以 subject 为作用");
  assert.equal(T.stepPurpose("team_task_update", { subject: "改标题", description: "细节" }), "改标题", "团队任务更新以 subject 为作用");
  assert.equal(T.stepPurpose("team_task_update", { action: "complete" }), "", "只带 action 的状态更新没有作用句");

  /* A3. 折叠链路里也取到同一份摘要（行摘要 / 全文 / 作用句 / 对齐键） */
  const W = "/w";
  const ev = (type, data, seq, time) => ({ type, data, seq, time });
  const callFolder = T.createFolder();
  callFolder.sessionId = "s-call-labels";
  T.foldEvent(callFolder, ev("turn/start", { turn: 1 }, 1, 100), W);
  T.foldEvent(
    callFolder,
    ev("tool/call", { callId: "sa1", name: "subagent", arguments: JSON.stringify({ description: "评审任务", name: "ov-x", prompt: "请对 ..." }) }, 2, 101),
    W
  );
  T.foldEvent(
    callFolder,
    ev("tool/call", { callId: "sp1", name: "spawn_teammate", arguments: JSON.stringify({ name: "verifier", description: "验证者", prompt: "p" }) }, 3, 102),
    W
  );
  T.foldEvent(
    callFolder,
    ev("tool/call", { callId: "tt1", name: "team_task_create", arguments: JSON.stringify({ subject: "任务标题", description: "细节" }) }, 4, 103),
    W
  );
  const callState = T.buildState(callFolder, { hasMore: false, entries: [] }, 0, "all");
  const callStep = (callId) => callState.steps.find((step) => step.callId === callId);
  const saStep = callStep("sa1");
  assert.ok(saStep, "subagent 调用折叠成步骤");
  assert.equal(saStep.detail, "评审任务", "折叠后的行摘要取 description");
  assert.equal(saStep.full, "请对 ...", "折叠后的全文取 prompt");
  assert.equal(saStep.purpose, "评审任务", "折叠后的作用句取 description");
  assert.equal(saStep.teamKey, "评审任务", "子代理步骤按 description 对齐 catalog");
  const spStep = callStep("sp1");
  assert.ok(spStep, "spawn_teammate 调用折叠成步骤");
  assert.equal(spStep.detail, "验证者", "spawn_teammate 行摘要取 description");
  assert.equal(spStep.full, "p", "spawn_teammate 全文取 prompt");
  assert.equal(spStep.teamKey, "verifier", "队友步骤仍按 name 对齐成员");
  const ttStep = callStep("tt1");
  assert.ok(ttStep, "team_task_create 调用折叠成步骤");
  assert.equal(ttStep.detail, "任务标题", "团队任务行摘要取 subject");
  assert.equal(ttStep.purpose, "任务标题", "团队任务作用句取 subject");
  assert.equal(ttStep.teamKey, "任务标题", "团队任务按 subject 对齐任务行");

  /* B. subagent/catalog 现在记录 agent name；缺省或非字符串记空串 */
  const catFolder = T.createFolder();
  catFolder.sessionId = "s-catalog-name";
  T.foldEvent(catFolder, ev("turn/start", { turn: 1 }, 1, 100), W);
  T.foldEvent(catFolder, ev("subagent/catalog", { childId: "c1", label: "评审弹层", name: "ov-ux-review", mode: "standard" }, 2, 101), W);
  T.foldEvent(catFolder, ev("subagent/catalog", { childId: "c2", label: "第二路" }, 3, 102), W);
  T.foldEvent(catFolder, ev("subagent/catalog", { childId: "c3", label: "坏名字", name: 42 }, 4, 103), W);
  const catState = T.buildState(catFolder, { hasMore: false, entries: [] }, 0, "all");
  const catOf = (id) => catState.team.subagents.find((sub) => sub.childId === id);
  assert.equal(catState.team.subagents.length, 3, "三条 catalog 都折叠进团队子代理列表");
  assert.ok(catOf("c1"), "带 name 的 catalog 存在");
  assert.equal(catOf("c1").name, "ov-ux-review", "catalog 记录 agent name");
  assert.equal(catOf("c1").label, "评审弹层", "catalog 仍记录 label");
  assert.equal(catOf("c2").name, "", "没有 name 的 catalog 记空串");
  assert.equal(catOf("c3").name, "", "非字符串 name 记空串");
  assert.equal(catOf("c2").label, "第二路", "没有 name 时 label 不变");
  const catTurn = T.buildState(catFolder, { hasMore: false, entries: [] }, 0, "turn:1");
  assert.equal(catTurn.team.subagents.find((sub) => sub.childId === "c1").name, "ov-ux-review", "单轮视图同样带 name");

  /* ------------------------------------------------------------------ */
  /* C. ProgressSection 渲染：沿用第 17 节的 hook 夹具（按组件类型存槽位） */
  /* ------------------------------------------------------------------ */
  const slotsByType = new Map();
  /* refs persist across a re-render (keep:true) so paths like seenSteps can be
     observed; keep:false models a fresh mount and clears both stores */
  const refsByType = new Map();
  const cursors = new Map();
  let currentType = null;
  const nextHookIndex = (type) => {
    const index = cursors.get(type) ?? 0;
    cursors.set(type, index + 1);
    return index;
  };
  const renderReact = {
    createElement: (type, props, ...children) => ({ type, props: props === undefined || props === null ? {} : props, children }),
    Component: class {},
    useMemo: (factory) => factory(),
    useEffect: () => {},
    useLayoutEffect: () => {},
    useState: (init) => {
      const type = currentType;
      if (!slotsByType.has(type)) slotsByType.set(type, []);
      const slots = slotsByType.get(type);
      const index = nextHookIndex(type);
      if (!(index in slots)) slots[index] = typeof init === "function" ? init() : init;
      return [slots[index], (value) => {
        slots[index] = typeof value === "function" ? value(slots[index]) : value;
      }];
    },
    useRef: (init) => {
      const type = currentType;
      if (!refsByType.has(type)) refsByType.set(type, []);
      const refs = refsByType.get(type);
      const index = nextHookIndex(type);
      if (!(index in refs)) refs[index] = { current: init === undefined ? null : init };
      return refs[index];
    },
    useCallback: (fn) => fn,
    useId: () => "stub-id",
    useSyncExternalStore: (subscribe, read) => read(),
  };
  const instance = captured.factory((specifier) => {
    if (specifier === "react") return renderReact;
    if (specifier === "react/jsx-runtime") return jsxStub;
    if (specifier === "react-dom") return ReactDomStub;
    throw new Error(`unexpected require: ${specifier}`);
  });
  const P = instance._test;
  globalThis.window.localStorage = localStorageStub;
  const pt = (key, params) => {
    const template = typeof P.zh[key] === "string" ? P.zh[key] : key;
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match));
  };
  const nodes = [];
  const visit = (node) => {
    if (node === null || node === undefined || node === false || node === true) return "";
    if (typeof node === "string" || typeof node === "number") return String(node);
    if (Array.isArray(node)) return node.map((child) => visit(child)).join("");
    if (typeof node !== "object") return "";
    if (typeof node.type === "function") {
      currentType = node.type;
      cursors.set(node.type, 0);
      const props = { ...node.props };
      if (node.children.length === 1) props.children = node.children[0];
      else if (node.children.length > 1) props.children = node.children;
      return visit(node.type(props));
    }
    nodes.push(node);
    return node.children.map((child) => visit(child)).join("");
  };
  const rawText = (node) => {
    if (typeof node === "string" || typeof node === "number") return String(node);
    if (Array.isArray(node)) return node.map(rawText).join("");
    if (node && typeof node === "object") return rawText(node.children);
    return "";
  };
  const classesOf = (node) => (typeof node.props?.className === "string" ? node.props.className.split(/\s+/) : []);
  const ofClass = (name) => nodes.filter((node) => node.props && node.props.className === name);
  const hasClass = (name) => nodes.filter((node) => classesOf(node).indexOf(name) !== -1);
  const now = Date.now();
  const summaryOf = (over) => ({
    todos: null,
    todosTime: 0,
    goal: null,
    artifacts: [],
    references: [],
    steps: [],
    stepsAll: [],
    team: { members: [], tasks: [], subagents: [] },
    stats: { durationMs: 0, toolCalls: 0, commands: 0, errors: 0, files: 0 },
    turnStart: now - 5000,
    turnEnd: now,
    milestones: [],
    todoHistory: [],
    changeTurns: [],
    hasMore: false,
    localeRev: 0,
    turns: [1],
    latestTurn: 1,
    scope: "latest",
    scopeTurns: 1,
    turnDetail: null,
    conclusion: null,
    ...over,
  });
  const renderProgress = (summary, options) => {
    const keep = options !== undefined && options.keep === true;
    if (!keep) for (const slots of slotsByType.values()) slots.length = 0;
    if (!keep) for (const refs of refsByType.values()) refs.length = 0;
    cursors.clear();
    nodes.length = 0;
    visit({
      type: P.ProgressSection,
      props: {
        summary,
        goal: null,
        t: pt,
        waiting: options !== undefined && options.waiting === true,
        running: options !== undefined && options.running === true,
        cfg: {},
        asOf: options !== undefined && options.asOf !== undefined ? options.asOf : null,
        introSeq: 0,
      },
      children: [],
    });
    return nodes;
  };
  const stepRows = () => ofClass("dsov-step");
  const stepRowOf = (name) => stepRows().find((row) => row.children.some((child) => child && child.props && child.props.className === "dsov-stepName" && rawText(child) === name));
  const swapOf = (row) => row.children[0];
  const openStep = (row) => swapOf(row).props.onClick({ stopPropagation() {} });
  /* 聚合行（dsov-step dsov-stepGroup）不匹配 ofClass("dsov-step")，另走 hasClass */
  const groupRows = () => hasClass("dsov-stepGroup");
  const childOfClass = (row, name) => row.children.find((child) => child && child.props && child.props.className === name);
  const groupNameOf = (row) => rawText(childOfClass(row, "dsov-stepName"));
  const groupDetailOf = (row) => rawText(childOfClass(row, "dsov-stepDetail"));
  const groupIconStatus = (row) => {
    const swap = swapOf(row);
    assert.equal(swap.props.className, "dsov-stepIconSwap", "聚合行行首是统一图标槽");
    const icon = swap.children[0];
    assert.equal(icon.props.className, "dsov-todoIcon", "聚合行图标槽内是状态图标");
    return icon.props["data-status"];
  };
  const groupMembersOf = () => {
    const body = hasClass("dsov-stepGroupBody")[0];
    if (body === undefined) return [];
    const rows = body.children[0];
    return Array.isArray(rows) ? rows : [rows];
  };
  /* 成员行可能可展开（行首是图标槽）也可能不可展开（行首直接是状态图标） */
  const rowIconStatus = (row) => {
    const first = row.children[0];
    const host = first.props.className === "dsov-stepIconSwap" ? first.children[0] : first;
    assert.equal(host.props.className, "dsov-todoIcon", "成员行首的状态图标是 dsov-todoIcon");
    return host.props["data-status"];
  };

  /* ------------------------------------------------------------------ */
  /* D. 步骤行 / 成员行：统一用图标替换 chevron                          */
  /* ------------------------------------------------------------------ */
  const memberAttachedSummary = summaryOf({
    steps: [
      { callId: "spawn-1", name: "spawn_teammate", seq: 1, detail: "分析", full: "分析平台层", purpose: "", teamKey: "analyst", time: now - 4000, done: true, error: false },
      { callId: "task-1", name: "team_task_create", seq: 2, detail: "底稿", full: "底稿", purpose: "", teamKey: "平台底稿", time: now - 3000, done: true, error: false },
    ],
    stepsAll: [
      { callId: "spawn-1", name: "spawn_teammate", seq: 1, detail: "分析", full: "分析平台层", purpose: "", teamKey: "analyst", time: now - 4000, done: true, error: false },
      { callId: "task-1", name: "team_task_create", seq: 2, detail: "底稿", full: "底稿", purpose: "", teamKey: "平台底稿", time: now - 3000, done: true, error: false },
    ],
    team: {
      members: [{ id: "m1", name: "analyst", description: "平台分析", phase: "active", time: now - 3900 }],
      tasks: [{ id: "t1", subject: "平台底稿", status: "in_progress", ownerId: undefined, time: now - 2900 }],
      subagents: [],
    },
  });
  renderProgress(memberAttachedSummary);
  assert.equal(ofClass("dsov-step").length, 2, "带成员的步骤行与带任务的步骤行都渲染");
  assert.equal(hasClass("dsov-stepIconSwap").length, 2, "带成员/任务的步骤同样用图标替换作为展开入口");
  assert.equal(hasClass("dsov-stepSwapChevron").length, 2, "每个展开入口里都只有一枚替换 chevron");
  assert.equal(hasClass("dsov-stepChevron").length, 0, "不再有独立的步骤 chevron");
  /* 板块头自己的折叠 chevron 仍在，但步骤行里不再有独立 chevron */
  const sectionToggles = ofClass("dsov-sectionToggle");
  assert.equal(sectionToggles.length, 1, "进展板块头仍带自己的折叠按钮");
  assert.equal(sectionToggles[0].children[0].props.className, "dsov-chevron", "板块折叠按钮里是唯一的独立 chevron");
  assert.equal(ofClass("dsov-chevron").length, 1, "步骤行不再贡献独立 chevron");
  assert.equal(
    stepRows().filter((row) => row.children.some((child) => child && child.props && child.props.className === "dsov-chevron")).length,
    0,
    "步骤行首不再渲染独立 chevron"
  );
  assert.ok(!clientSource.includes("dsov-stepChevron"), "旧的独立步骤 chevron 样式已删除");
  assert.ok(!clientSource.includes("persistentChevron"), "子代理特例的常驻 chevron 已删除");
  assert.ok(flatSrc.includes(".dsov-stepIconSwap{"), "图标替换入口有样式");
  assert.ok(flatSrc.includes(".dsov-stepIconSwap[data-open=true] .dsov-stepSwapChevron{opacity:1}"), "展开时替换 chevron 保持可见");
  const spawnRow = stepRowOf("spawn_teammate");
  assert.ok(spawnRow, "spawn_teammate 行存在");
  const spawnSwap = swapOf(spawnRow);
  assert.equal(spawnSwap.props.className, "dsov-stepIconSwap", "spawn_teammate 行首是统一图标槽");
  assert.equal(spawnSwap.children.length, 2, "图标槽里是状态图标 + 替换 chevron");
  assert.equal(spawnSwap.children[0].props.className, "dsov-todoIcon", "状态图标仍在槽内");
  assert.equal(spawnSwap.children[1].props.className, "dsov-chevron dsov-stepSwapChevron", "替换 chevron 在槽内");
  assert.equal(spawnSwap.props["data-open"], "true", "进行中的成员让步骤默认展开");
  assert.equal(hasClass("dsov-member").length, 1, "进行中的成员默认就挂在创建步骤下");
  openStep(spawnRow);
  renderProgress(memberAttachedSummary, { keep: true });
  assert.equal(hasClass("dsov-member").length, 0, "点击图标入口可以折叠成员行");
  assert.equal(swapOf(stepRowOf("spawn_teammate")).props["data-open"], "false", "折叠后图标槽标记为关闭");
  openStep(stepRowOf("spawn_teammate"));
  renderProgress(memberAttachedSummary, { keep: true });
  const attachedMemberRows = hasClass("dsov-member");
  assert.equal(attachedMemberRows.length, 1, "再次展开后成员挂在创建它的步骤下");
  assert.equal(attachedMemberRows[0].props["data-expandable"], "false", "步骤下的成员行保持不可展开");
  assert.equal(attachedMemberRows[0].children[0].props.className, "dsov-todoIcon dsov-agentIcon", "不可展开的成员行直接用图标开头");
  assert.equal(hasClass("dsov-stepIconSwap").length, 2, "展开步骤后图标入口数量不变");
  assert.equal(hasClass("dsov-stepChevron").length, 0, "展开后仍没有独立步骤 chevron");

  /* 扁平成员行：可展开时复用 todo 行的 hover 替换（图标槽包裹图标 + chevron） */
  const memberSummary = summaryOf({
    team: {
      members: [
        { id: "m1", name: "analyst", description: "平台分析", phase: "active", time: now - 3000 },
        { id: "m2", name: "observer", description: "旁观", phase: "inactive", time: now - 2500 },
      ],
      tasks: [{ id: "t1", subject: "平台底稿", status: "in_progress", ownerId: "m1", time: now - 2000 }],
      subagents: [],
    },
  });
  renderProgress(memberSummary);
  const flatMemberRows = hasClass("dsov-member");
  assert.equal(flatMemberRows.length, 2, "两条成员行都渲染");
  const expandableMember = flatMemberRows[0];
  assert.equal(expandableMember.props["data-expandable"], "true", "有任务的成员可展开");
  const memberSlot = expandableMember.children[0];
  assert.equal(memberSlot.props.className, "dsov-todoIconSlot", "可展开成员用图标槽开头");
  assert.equal(memberSlot.children[0].props.className, "dsov-todoIcon dsov-agentIcon", "槽内是成员图标");
  assert.equal(memberSlot.children[1].props.className, "dsov-chevron dsov-todoChevron", "槽内是复用的 todo chevron");
  assert.equal(memberSlot.children[1].props["data-open"], "true", "默认展开时 chevron 标记为打开");
  assert.equal(
    flatMemberRows.filter((row) => row.children.some((child) => child && child.props && child.props.className === "dsov-chevron")).length,
    0,
    "成员行不在图标前渲染独立 chevron"
  );
  assert.equal(hasClass("dsov-task").length, 1, "默认展开时任务行跟在成员下面");
  const plainMember = flatMemberRows[1];
  assert.equal(plainMember.props["data-expandable"], "false", "没有任务的成员不可展开");
  assert.equal(plainMember.children[0].props.className, "dsov-todoIcon dsov-agentIcon", "不可展开成员直接渲染图标");
  assert.ok(flatSrc.includes(".dsov-todoIconSlot{"), "图标槽样式存在");
  assert.ok(flatSrc.includes(".dsov-todoChevron{position:absolute"), "复用的 chevron 定位在图标上");
  assert.ok(flatSrc.includes(".dsov-todo[data-expandable=true]:hover .dsov-todoChevron"), "成员行复用 todo 的 hover 替换规则");

  /* 成员行上的 chevron 仍自己负责展开/收起（hover 时它替换图标） */
  memberSlot.children[1].props.onClick({ stopPropagation() {} });
  renderProgress(memberSummary, { keep: true });
  const collapsedMember = hasClass("dsov-member")[0];
  assert.equal(collapsedMember.props["data-open"], "false", "点击成员 chevron 收起成员");
  assert.equal(collapsedMember.children[0].children[1].props["data-open"], "false", "槽内 chevron 记录收起状态");
  assert.equal(hasClass("dsov-task").length, 0, "收起后成员的任务行隐藏");
  collapsedMember.props.onClick();
  renderProgress(memberSummary, { keep: true });
  assert.equal(hasClass("dsov-member")[0].props["data-open"], "true", "点击成员行重新展开");
  assert.equal(hasClass("dsov-task").length, 1, "重新展开后任务行回来");

  /* ------------------------------------------------------------------ */
  /* E. 子代理行：name / label、父步骤图标的运行态、导航、时间窗            */
  /* ------------------------------------------------------------------ */
  /* E0. 源码级防回归：子代理运行态收敛到父步骤的状态图标，chip 键与样式都已删除 */
  assert.equal(clientSource.includes("progress.subagentRunning"), false, "「子代理运行中」的 chip 文案键已从字典与代码里删除");
  assert.equal(flatSrc.includes(".dsov-stepChip[data-tone=brand]"), false, "品牌色步骤 chip 样式已删除");
  assert.ok(
    clientSource.includes("const subagentActive = linkedSubagent !== undefined && liveSubagentRunning(linkedSubagent.childId);"),
    "父步骤行从子代理的实时运行态推导自己是否仍在进行"
  );
  assert.ok(
    clientSource.includes("const rowRunning = stepRunning || (subagentActive && failed !== true);"),
    "父步骤行运行态 = 步骤未完成 或 子代理仍在运行（失败除外）"
  );
  assert.ok(clientSource.includes('"data-status": rowRunning ? "in_progress" : "completed"'), "父步骤状态图标的 data-status 按 rowRunning 切换");
  assert.ok(clientSource.includes('h(TodoStatusIcon, { status: rowRunning ? "in_progress" : "completed" })'), "TodoStatusIcon 同样按 rowRunning 取状态");
  assert.ok(
    clientSource.includes('running && nested !== true ? h("span", { className: "dsov-badge", "data-tone": "brand" }'),
    "只有扁平行与待办下的子代理行保留品牌色运行徽标"
  );

  const opened = [];
  const activated = [];
  const runtimeWith = (rows, over) => ({
    t: pt,
    ctx: {
      uiWorkspace: { openSession: (id) => opened.push(id) },
      sessions: {
        list: rows === null ? null : { subscribe: () => () => {}, getSnapshot: () => ({ byId: rows }) },
        binding: (id) => ({ sessionId: id }),
      },
      uiConversation: { binding: (id) => ({ activate: (view) => activated.push(`${id}:${view}`) }) },
      ...(over === undefined ? {} : over),
    },
  });
  const subRecord = { childId: "child-a", label: "评审弹层与步骤摘要体验", name: "ov-ux-review", mode: "standard", seq: 3, time: now - 2500 };
  const subStep = { callId: "sub-1", name: "subagent", seq: 1, detail: "评审任务", full: "请对 ...", purpose: "评审任务", teamKey: "评审弹层与步骤摘要体验", time: now - 3500, done: true, error: false };
  const waitStep = { callId: "wait-1", name: "wait_agent", seq: 2, detail: "", full: "", result: '{"timedOut":false}', time: now - 3000, endTime: now - 2500, done: true, error: false };
  const subStepsSummary = summaryOf({
    steps: [subStep, waitStep],
    stepsAll: [subStep, waitStep],
    team: { members: [], tasks: [], subagents: [subRecord] },
  });

  /* 父步骤行唯一能表达「子代理还在跑」的地方是状态图标，因此按图标取状态读 */
  const brandChips = () => hasClass("dsov-stepChip").filter((node) => node.props["data-tone"] === "brand");
  const brandBadgeOf = (row) =>
    row.children.find((child) => child && child.props && child.props.className === "dsov-badge" && child.props["data-tone"] === "brand");
  const stepIconStatus = (row) => {
    const swap = swapOf(row);
    assert.equal(swap.props.className, "dsov-stepIconSwap", "步骤行首是统一图标槽");
    const icon = swap.children[0];
    assert.equal(icon.props.className, "dsov-todoIcon", "图标槽内是状态图标");
    assert.equal(String(icon.children[0].props.status), icon.props["data-status"], "TodoStatusIcon 与 data-status 描述同一状态");
    return icon.props["data-status"];
  };

  /* 运行中：运行态落在父步骤图标上，不再有 chip */
  P.__setRuntime(runtimeWith({ "child-a": { id: "child-a", running: true } }));
  renderProgress(subStepsSummary);
  assert.equal(hasClass("dsov-subagent").length, 0, "折叠的步骤不显示子代理行");
  const subStepRow = stepRowOf("subagent");
  assert.ok(subStepRow, "subagent 步骤行存在");
  assert.equal(swapOf(subStepRow).props.className, "dsov-stepIconSwap", "带子代理的步骤行首是统一图标槽");
  assert.equal(hasClass("dsov-stepChevron").length, 0, "带子代理的步骤也没有独立 chevron");
  assert.equal(brandChips().length, 0, "父步骤行不再渲染品牌色「子代理运行中」chip");
  assert.equal(stepIconStatus(subStepRow), "in_progress", "子代理仍在运行时父步骤的状态图标显示进行中");
  assert.equal(stepIconStatus(stepRowOf("wait_agent")), "completed", "只有创建子代理的步骤承担运行态");

  openStep(subStepRow);
  renderProgress(subStepsSummary, { keep: true });
  const nestedSubRows = hasClass("dsov-subagent");
  assert.equal(nestedSubRows.length, 1, "展开步骤后出现子代理行");
  assert.equal(rawText(hasClass("dsov-memberName")[0]), "ov-ux-review", "嵌套在创建步骤下时主文本显示 agent name");
  assert.equal(nestedSubRows[0].props["data-depth"], "1", "附着在步骤下的子代理行缩进一级");
  assert.ok(!rawText(nestedSubRows[0]).includes("评审弹层与步骤摘要体验"), "嵌套行主文本不再重复任务 label");
  assert.ok(String(nestedSubRows[0].props.title).includes("评审弹层与步骤摘要体验"), "标题里仍保留任务 label");
  assert.ok(String(nestedSubRows[0].props.title).includes(pt("role.switchTitle")), "标题说明可以切到子代理概览");
  assert.equal(nestedSubRows[0].props["data-running"], "true", "运行中的子代理行仍标记 data-running");
  assert.equal(brandBadgeOf(nestedSubRows[0]), undefined, "嵌套在创建步骤下时不再额外渲染品牌色运行徽标");
  assert.equal(hasClass("dsov-stepIconSwap").length, 2, "展开后父步骤仍是统一图标入口");
  assert.equal(hasClass("dsov-stepChevron").length, 0, "展开后没有独立步骤 chevron");
  assert.equal(stepIconStatus(stepRowOf("subagent")), "in_progress", "展开后父步骤图标仍是进行中");

  opened.length = 0;
  activated.length = 0;
  nestedSubRows[0].props.onClick();
  assert.deepEqual(opened, ["child-a"], "点击子代理行打开该子会话");
  assert.deepEqual(activated, ["child-a:overview"], "子会话落在概览视图");

  /* 不运行时：父步骤回到绿勾，没有 chip、没有徽标 */
  P.__setRuntime(runtimeWith({ "child-a": { id: "child-a", running: false } }));
  renderProgress(subStepsSummary);
  const idleStepRow = stepRowOf("subagent");
  assert.ok(idleStepRow, "子代理不在运行时 subagent 步骤行仍在");
  assert.equal(brandChips().length, 0, "子代理不在运行时父步骤没有 chip");
  assert.equal(stepIconStatus(idleStepRow), "completed", "子代理不在运行时父步骤图标回到已完成");
  openStep(idleStepRow);
  renderProgress(subStepsSummary, { keep: true });
  const idleSubRows = hasClass("dsov-subagent");
  assert.equal(idleSubRows.length, 1, "不运行时展开仍显示子代理行");
  assert.equal(idleSubRows[0].props["data-running"], undefined, "不运行时没有 data-running");
  assert.equal(brandBadgeOf(idleSubRows[0]), undefined, "不运行时没有运行徽标");
  assert.equal(stepIconStatus(stepRowOf("subagent")), "completed", "展开后父步骤图标仍是已完成");

  /* 时间线冲刷 / 旧轮：运行态一律不显示 */
  P.__setRuntime(runtimeWith({ "child-a": { id: "child-a", running: true } }));
  renderProgress(subStepsSummary, { asOf: now - 1000 });
  assert.equal(brandChips().length, 0, "时间线冲刷时不显示运行 chip");
  const scrubbedSubRow = stepRowOf("subagent");
  assert.ok(scrubbedSubRow, "冲刷视图仍显示 subagent 步骤");
  assert.equal(stepIconStatus(scrubbedSubRow), "completed", "冲刷时父步骤图标不能显示运行态");
  openStep(scrubbedSubRow);
  renderProgress(subStepsSummary, { keep: true, asOf: now - 1000 });
  assert.equal(hasClass("dsov-subagent")[0].props["data-running"], undefined, "冲刷时不显示子代理运行态");
  assert.equal(brandBadgeOf(hasClass("dsov-subagent")[0]), undefined, "冲刷时嵌套行没有品牌色徽标");
  assert.equal(stepIconStatus(stepRowOf("subagent")), "completed", "冲刷时展开后父步骤图标仍是已完成");

  const oldTurnSummary = summaryOf({ ...subStepsSummary, scope: "turn:1", latestTurn: 2, turns: [1, 2] });
  renderProgress(oldTurnSummary);
  assert.equal(brandChips().length, 0, "看旧轮时不显示运行 chip");
  assert.equal(stepIconStatus(stepRowOf("subagent")), "completed", "看旧轮时父步骤图标不能显示运行态");
  openStep(stepRowOf("subagent"));
  renderProgress(oldTurnSummary, { keep: true });
  assert.equal(hasClass("dsov-subagent")[0].props["data-running"], undefined, "看旧轮时不显示子代理运行态");
  assert.equal(brandBadgeOf(hasClass("dsov-subagent")[0]), undefined, "看旧轮时嵌套行没有品牌色徽标");
  assert.equal(stepIconStatus(stepRowOf("subagent")), "completed", "看旧轮时展开后父步骤图标仍是已完成");

  /* 会话名册必须同时提供 subscribe + getSnapshot，否则不采信 */
  P.__setRuntime({ t: pt, ctx: { sessions: { list: { getSnapshot: () => ({ byId: { "child-a": { id: "child-a", running: true } } }) } } } });
  renderProgress(subStepsSummary);
  assert.equal(brandChips().length, 0, "只有 getSnapshot 的名册不算实时源");
  assert.equal(stepIconStatus(stepRowOf("subagent")), "completed", "名册缺 subscribe 时父步骤图标不能显示运行态");
  openStep(stepRowOf("subagent"));
  renderProgress(subStepsSummary, { keep: true });
  assert.equal(hasClass("dsov-subagent")[0].props["data-running"], undefined, "名册缺 subscribe 时嵌套行不带 data-running");
  assert.equal(stepIconStatus(stepRowOf("subagent")), "completed", "名册缺 subscribe 时展开后图标仍是已完成");
  P.__setRuntime(runtimeWith(null));
  renderProgress(subStepsSummary);
  assert.equal(brandChips().length, 0, "没有会话名册时不显示运行 chip");
  assert.equal(stepIconStatus(stepRowOf("subagent")), "completed", "没有会话名册时父步骤图标不能显示运行态");
  openStep(stepRowOf("subagent"));
  renderProgress(subStepsSummary, { keep: true });
  assert.equal(hasClass("dsov-subagent")[0].props["data-running"], undefined, "没有会话名册时嵌套行不带 data-running");
  assert.equal(brandBadgeOf(hasClass("dsov-subagent")[0]), undefined, "没有会话名册时嵌套行没有品牌色徽标");

  /* 扁平子代理行：没有父步骤行，运行态仍走品牌色徽标，name 留在 tooltip */
  P.__setRuntime(runtimeWith({ "child-a": { id: "child-a", running: true } }));
  renderProgress(summaryOf({ team: { members: [], tasks: [], subagents: [subRecord] } }));
  const flatSubRows = hasClass("dsov-subagent");
  assert.equal(flatSubRows.length, 1, "没有步骤时子代理行平铺在列表里");
  assert.equal(rawText(hasClass("dsov-memberName")[0]), "评审弹层与步骤摘要体验", "扁平子代理行显示 label");
  assert.ok(String(flatSubRows[0].props.title).includes("ov-ux-review"), "扁平行的 tooltip 带着 agent name");
  assert.equal(flatSubRows[0].props["data-depth"], undefined, "扁平子代理行不缩进");
  assert.equal(flatSubRows[0].props["data-running"], "true", "扁平行同样反映运行态");
  const flatRunningBadge = brandBadgeOf(flatSubRows[0]);
  assert.ok(flatRunningBadge, "扁平行没有父步骤图标可用，仍要带品牌色运行徽标");
  assert.equal(rawText(flatRunningBadge), pt("team.phase.active"), "徽标文案是「运行中」");
  assert.equal(rawText(flatRunningBadge), "运行中", "中文徽标文案固定");

  /* 外部子代理不可导航；已知 mode 的徽标本地化；窄栏里名字可收缩 */
  const modeRecords = [
    { childId: "child-c", label: "本地可继续", name: "ov-c", mode: "continuable", seq: 5, time: now - 2100 },
    { childId: "ext-1", label: "外部任务", name: "ext", mode: "external", seq: 6, time: now - 2000 },
    { childId: "child-o", label: "一次性任务", name: "ov-o", mode: "one-shot", seq: 7, time: now - 1900 },
    { childId: "child-u", label: "未知模式", name: "ov-u", mode: "unknown", seq: 8, time: now - 1800 },
  ];
  P.__setRuntime(runtimeWith({}));
  opened.length = 0;
  activated.length = 0;
  renderProgress(summaryOf({ team: { members: [], tasks: [], subagents: modeRecords } }));
  const modeRows = hasClass("dsov-subagent");
  assert.equal(modeRows.length, 4, "四种 mode 的子代理行都渲染");
  const quietBadgeOf = (row) => row.children.find((child) => child && child.props && child.props.className === "dsov-badge" && child.props["data-tone"] === "quiet");
  assert.equal(rawText(quietBadgeOf(modeRows[0])), pt("subagent.mode.continuable"), "continuable 徽标取自字典");
  assert.equal(rawText(quietBadgeOf(modeRows[0])), "可继续", "continuable 徽标是「可继续」");
  assert.equal(rawText(quietBadgeOf(modeRows[1])), "外部", "external 徽标是「外部」");
  assert.equal(rawText(quietBadgeOf(modeRows[2])), "一次性", "one-shot 徽标是「一次性」");
  assert.equal(rawText(quietBadgeOf(modeRows[3])), "未知", "unknown 徽标是「未知」");
  assert.equal(
    modeRows.some((row) => rawText(row).includes("continuable") || rawText(row).includes("one-shot") || rawText(row).includes("external") || rawText(row).includes("unknown")),
    false,
    "行内不再出现内部 mode 令牌"
  );

  /* 本地子代理仍可导航；外部子代理只作为记录 */
  assert.ok(String(modeRows[0].props.title).includes(pt("role.switchTitle")), "可导航的子代理标题提示切换");
  modeRows[0].props.onClick();
  assert.deepEqual(opened, ["child-c"], "continuable 子代理仍打开本地会话");
  assert.deepEqual(activated, ["child-c:overview"], "continuable 子代理落在概览");
  assert.equal(String(modeRows[1].props.title).includes(pt("role.switchTitle")), false, "外部子代理标题不再提示切换");
  assert.ok(String(modeRows[1].props.title).includes("外部任务"), "外部子代理标题仍带任务 label");
  assert.equal(typeof modeRows[1].props.onClick, "function", "外部子代理行仍有点击行为");
  assert.doesNotThrow(() => modeRows[1].props.onClick(), "点击外部子代理不抛错");
  assert.deepEqual(opened, ["child-c"], "点击外部子代理不会打开会话");
  assert.deepEqual(activated, ["child-c:overview"], "点击外部子代理不激活视图");
  assert.ok(flatSrc.includes(".dsov-subagent .dsov-memberName{flex:0 1 auto;min-width:0"), "子代理名字允许收缩");
  assert.ok(
    flatSrc.includes(".dsov-subagent .dsov-memberName{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"),
    "窄栏里子代理名字省略而不挤掉徽标"
  );

  /* todo 模式：词元重叠时挂在 todo 下；运行中自动展开，停止后不自动展开 */
  const todoItems = [
    { status: "in_progress", content: "评审弹层与步骤摘要体验" },
    { status: "pending", content: "整理用例清单" },
  ];
  const todoSummary = summaryOf({
    todos: todoItems,
    todosTime: now - 1000,
    team: { members: [], tasks: [], subagents: [subRecord] },
  });
  /* the mode scenario above installed an empty roster: restore the running child */
  P.__setRuntime(runtimeWith({ "child-a": { id: "child-a", running: true } }));
  renderProgress(todoSummary);
  const todoRows = ofClass("dsov-todo");
  assert.equal(todoRows.length, 2, "todo 模式渲染两条待办");
  const chainedTodo = todoRows.find((row) => row.props["data-status"] === "in_progress");
  assert.ok(chainedTodo, "进行中的 todo 行存在");
  assert.equal(chainedTodo.props["data-expandable"], "true", "子代理附着让 todo 行可展开");
  assert.equal(chainedTodo.props["data-open"], "true", "子代理运行中时 todo 自动展开");
  const todoSlot = chainedTodo.children[0];
  assert.equal(todoSlot.props.className, "dsov-todoIconSlot", "todo 行同样用图标槽");
  assert.equal(todoSlot.children[1].props.className, "dsov-chevron dsov-todoChevron", "todo 行的 chevron 在图标槽内");
  const chainedSubRows = hasClass("dsov-subagent");
  assert.equal(chainedSubRows.length, 1, "运行中的子代理挂在 todo 下");
  assert.equal(rawText(hasClass("dsov-memberName")[0]), "评审弹层与步骤摘要体验", "todo 下的子代理行显示 label 而不是 name");
  assert.equal(chainedSubRows[0].props["data-running"], "true", "todo 下的子代理行反映运行态");
  const todoRunningBadge = brandBadgeOf(chainedSubRows[0]);
  assert.ok(todoRunningBadge, "挂在 todo 下的子代理行没有步骤状态图标，保留品牌色运行徽标");
  assert.equal(rawText(todoRunningBadge), "运行中", "todo 下的运行徽标文案同样是「运行中」");

  P.__setRuntime(runtimeWith({ "child-a": { id: "child-a", running: false } }));
  renderProgress(todoSummary);
  const idleTodo = ofClass("dsov-todo").find((row) => row.props["data-status"] === "in_progress");
  assert.equal(idleTodo.props["data-open"], "false", "子代理不在运行时 todo 不自动展开");
  assert.equal(hasClass("dsov-subagent").length, 0, "未展开的 todo 不渲染子代理行");

  /* ------------------------------------------------------------------ */
  /* F. wait_agent / list_agents 行 outcome 来自 step.result             */
  /* ------------------------------------------------------------------ */
  const controlStep = (over) => ({
    callId: "ctl-1",
    name: "wait_agent",
    seq: 1,
    detail: "",
    full: "",
    result: "",
    time: now - 3000,
    endTime: now - 2500,
    done: true,
    error: false,
    ...over,
  });
  const outcomeOf = (step) => {
    renderProgress(summaryOf({ steps: [step], stepsAll: [step] }));
    const details = ofClass("dsov-stepDetail");
    assert.equal(details.length, 1, "控制工具行仍有 detail 列");
    return rawText(details[0]);
  };
  assert.equal(outcomeOf(controlStep({ result: '{"timedOut":false}' })), "等待已结束", "wait_agent 正常结束显示等待已结束");
  assert.equal(outcomeOf(controlStep({ result: '{"timedOut":false}' })), pt("progress.waitEnded"), "等待已结束取自字典");
  assert.equal(outcomeOf(controlStep({ result: '{"timedOut":true}' })), "等待已超时", "wait_agent 超时显示等待已超时");
  assert.equal(outcomeOf(controlStep({ name: "list_agents", result: "lead [running] — root agent\nov-test [inactive] — 测试" })), "2 个智能体", "多行文本按行数统计智能体");
  assert.equal(outcomeOf(controlStep({ name: "list_agents", result: "lead [running] — root agent\nov-test [inactive] — 测试" })), pt("progress.agentCount", { n: 2 }), "智能体计数取自字典");
  assert.equal(outcomeOf(controlStep({ name: "list_agents", result: '[{"id":"a"},{"id":"b"},{"id":"c"}]' })), "3 个智能体", "JSON 数组按长度统计");
  assert.equal(outcomeOf(controlStep({ name: "list_agents", result: "(no subagents)" })), pt("progress.agentCount", { n: 0 }), "空名册显示 0 个智能体");
  assert.equal(outcomeOf(controlStep({ result: "waited" })), "", "非 JSON 的 wait_agent 结果不编造 outcome");
  assert.equal(outcomeOf(controlStep({ result: '{"timedOut":false}', resultTruncated: true })), "", "被截断的结果不显示 outcome");
  assert.equal(outcomeOf(controlStep({ name: "list_agents", result: "free text" })), "", "没有 agent 行的文本不显示计数");
  assert.equal(outcomeOf(controlStep({ result: '{"timedOut":false}', detail: "wait lead" })), "wait lead", "已有 detail 时 outcome 不覆盖");

  /* 失败的控制工具：不拿结果推导 detail（错误信息走展开体，不在行上伪装成结果） */
  assert.equal(outcomeOf(controlStep({ result: '{"timedOut":true}', error: true })), "", "失败的 wait_agent 不显示等待超时");
  assert.equal(outcomeOf(controlStep({ result: '{"timedOut":false}', error: true })), "", "失败的 wait_agent 不显示等待已结束");
  assert.equal(outcomeOf(controlStep({ name: "list_agents", result: "lead [running] — root agent\nov-test [inactive] — 测试", error: true })), "", "失败的 list_agents 不显示智能体计数");
  const failedWaitStep = controlStep({ result: '{"timedOut":true}', error: true, err: "wait_agent failed" });
  renderProgress(summaryOf({ steps: [failedWaitStep], stepsAll: [failedWaitStep] }));
  const failedWaitRow = stepRowOf("wait_agent");
  assert.ok(failedWaitRow, "失败的控制工具行仍渲染");
  assert.equal(failedWaitRow.props["data-error"], "true", "失败的控制工具行标记错误");
  assert.equal(rawText(ofClass("dsov-stepDetail")[0]), "", "失败时行 detail 为空");
  assert.equal(rawText(nodes).includes("等待已超时"), false, "失败时不出现等待超时文案");
  assert.equal(hasClass("dsov-stepIconSwap").length, 1, "失败的控制工具行仍可展开");

  /* 行仍可展开；展开体照常显示 result 原文 */
  const endedStep = controlStep({ result: '{"timedOut":false}' });
  renderProgress(summaryOf({ steps: [endedStep], stepsAll: [endedStep] }));
  const endedRow = stepRowOf("wait_agent");
  assert.ok(endedRow, "wait_agent 行存在");
  assert.equal(hasClass("dsov-stepIconSwap").length, 1, "wait_agent 行仍可展开");
  openStep(endedRow);
  renderProgress(summaryOf({ steps: [endedStep], stepsAll: [endedStep] }), { keep: true });
  assert.equal(hasClass("dsov-stepBody").length, 1, "wait_agent 展开后显示展开体");
  const endedBodyText = hasClass("dsov-stepBodyText").map(rawText);
  assert.ok(endedBodyText.some((text) => text.includes('{"timedOut":false}')), `展开体保留 result 原文: ${endedBodyText.join(" | ")}`);
  assert.equal(rawText(ofClass("dsov-stepDetail")[0]), "等待已结束", "展开后行 detail 仍是 outcome");

  /* 折叠 + 渲染串联：tool/result 落到 step.result，行上读出来源一致 */
  const outcomeFolder = T.createFolder();
  outcomeFolder.sessionId = "s-control-outcome";
  T.foldEvent(outcomeFolder, ev("turn/start", { turn: 1 }, 1, 100), W);
  T.foldEvent(outcomeFolder, ev("tool/call", { callId: "w1", name: "wait_agent", arguments: "{}" }, 2, 101), W);
  T.foldEvent(outcomeFolder, ev("tool/result", { message: { source: { callId: "w1" }, content: [{ type: "text", text: '{"timedOut":true}' }] } }, 3, 102), W);
  T.foldEvent(outcomeFolder, ev("tool/call", { callId: "l1", name: "list_agents", arguments: "{}" }, 4, 103), W);
  T.foldEvent(outcomeFolder, ev("tool/result", { message: { source: { callId: "l1" }, content: [{ type: "text", text: "lead [running] — root agent\nov-test [inactive] — 测试" }] } }, 5, 104), W);
  const outcomeState = T.buildState(outcomeFolder, { hasMore: false, entries: [] }, 0, "all");
  assert.equal(outcomeState.steps.length, 2, "两次控制工具调用都在窗口里");
  assert.equal(outcomeState.steps[0].result, '{"timedOut":true}', "wait_agent 结果折叠进步骤");
  assert.equal(outcomeState.steps[1].result, "lead [running] — root agent\nov-test [inactive] — 测试", "list_agents 结果折叠进步骤");
  renderProgress(outcomeState);
  /* 连续的控制工具调用合成一条聚合行：折叠时只看到组摘要，展开后成员各自的 outcome 回来 */
  const outcomeGroup = groupRows();
  assert.equal(outcomeGroup.length, 1, "连续的 wait_agent + list_agents 折叠成一条聚合行");
  assert.equal(outcomeGroup[0].props["data-group"], "true", "聚合行带 data-group 标记");
  assert.equal(groupNameOf(outcomeGroup[0]), pt("progress.waitingAgents"), "含 wait_agent 的组名取自 progress.waitingAgents");
  assert.equal(groupNameOf(outcomeGroup[0]), "等待子代理", "含 wait_agent 的组名是「等待子代理」");
  assert.equal(groupDetailOf(outcomeGroup[0]), `×1 · ${pt("progress.listingAgents")} ×1`, "混合组 detail 计数 wait 与 list 各一次");
  assert.equal(groupDetailOf(outcomeGroup[0]), "×1 · 查询智能体 ×1", "混合组 detail 是 ×1 · 查询智能体 ×1");
  assert.equal(hasClass("dsov-stepGroupBody").length, 0, "聚合行默认折叠，不渲染成员容器");
  assert.equal(stepRowOf("wait_agent"), undefined, "折叠时没有裸的 wait_agent 行");
  assert.equal(stepRowOf("list_agents"), undefined, "折叠时没有裸的 list_agents 行");
  assert.equal(hasClass("dsov-stepIconSwap").length, 1, "聚合行自身是唯一的展开入口");
  assert.equal(hasClass("dsov-stepChevron").length, 0, "聚合行也没有独立 chevron");
  openStep(outcomeGroup[0]);
  renderProgress(outcomeState, { keep: true });
  assert.equal(hasClass("dsov-stepGroupBody").length, 1, "展开聚合行后出现成员容器");
  assert.deepEqual(
    ofClass("dsov-stepDetail").map(rawText),
    ["×1 · 查询智能体 ×1", "等待已超时", "2 个智能体"],
    "聚合行 detail 之后是各成员行自己的 outcome"
  );
  assert.equal(groupMembersOf().length, 2, "展开后成员容器里是两条原始步骤行");
  assert.equal(hasClass("dsov-stepIconSwap").length, 3, "展开后聚合行与两个成员行都能再次展开");

  /* 折叠 + 渲染：失败的控制工具即使带 JSON 结果也不推导行 detail */
  const errorFolder = T.createFolder();
  errorFolder.sessionId = "s-control-error";
  T.foldEvent(errorFolder, ev("turn/start", { turn: 1 }, 1, 100), W);
  T.foldEvent(errorFolder, ev("tool/call", { callId: "w2", name: "wait_agent", arguments: "{}" }, 2, 101), W);
  T.foldEvent(
    errorFolder,
    ev("tool/result", { message: { source: { callId: "w2" }, isError: true, content: [{ type: "text", text: '{"timedOut":true}' }] } }, 3, 102),
    W
  );
  const errorState = T.buildState(errorFolder, { hasMore: false, entries: [] }, 0, "all");
  assert.equal(errorState.steps.length, 1, "失败的 wait_agent 调用折叠成步骤");
  assert.equal(errorState.steps[0].error, true, "失败结果把步骤标记为错误");
  assert.equal(errorState.steps[0].result, '{"timedOut":true}', "失败结果仍然记录 result");
  renderProgress(errorState);
  assert.equal(rawText(ofClass("dsov-stepDetail")[0]), "", "折叠出的失败步骤行 detail 为空");
  assert.equal(rawText(nodes).includes("等待已超时"), false, "失败步骤不显示等待超时文案");

  /* ------------------------------------------------------------------ */
  /* G. 实时状态带：父代理等待子代理时说明等待数量                       */
  /* ------------------------------------------------------------------ */
  const waitLiveStep = { callId: "wait-live", name: "wait_agent", seq: 2, detail: "", full: "", time: now - 2000, done: false, error: false };
  const liveSub = { childId: "child-live", label: "评审弹层", name: "ov-ux-review", mode: "", seq: 3, time: now - 2500 };
  const liveSummary = summaryOf({ steps: [waitLiveStep], stepsAll: [waitLiveStep], team: { members: [], tasks: [], subagents: [liveSub] } });
  const liveNowText = () => {
    const liveNowNodes = ofClass("dsov-liveNow");
    assert.equal(liveNowNodes.length, 1, "运行时状态行有当前事项文本");
    return rawText(liveNowNodes[0]);
  };
  P.__setRuntime(runtimeWith({ "child-live": { id: "child-live", running: true } }));
  renderProgress(liveSummary, { running: true });
  assert.equal(ofClass("dsov-live")[0].props["data-state"], "running", "等待子代理时状态带仍是运行态");
  assert.equal(liveNowText(), "等待 1 个子代理", "等待子代理时状态行说明等待数量");
  assert.equal(liveNowText(), pt("progress.waitingSubagents", { n: 1 }), "等待子代理文案取自字典");
  assert.equal(liveNowText().includes("wait_agent"), false, "等待子代理时不再只显示工具名");

  /* 多个运行中的子代理：计数累加 */
  P.__setRuntime(runtimeWith({ "child-live": { running: true }, "child-two": { running: true } }));
  renderProgress(
    summaryOf({
      steps: [waitLiveStep],
      stepsAll: [waitLiveStep],
      team: { members: [], tasks: [], subagents: [liveSub, { childId: "child-two", label: "第二路", name: "ov-2", mode: "", seq: 4, time: now - 2400 }] },
    }),
    { running: true }
  );
  assert.equal(liveNowText(), "等待 2 个子代理", "多个子代理时等待数量累加");
  assert.equal(liveNowText(), pt("progress.waitingSubagents", { n: 2 }), "多子代理文案同样取自字典");

  /* 没有运行中的子代理：回到工具名 */
  P.__setRuntime(runtimeWith({ "child-live": { id: "child-live", running: false } }));
  renderProgress(liveSummary, { running: true });
  assert.ok(liveNowText().includes("wait_agent"), "没有运行中的子代理时仍显示工具名");
  assert.equal(liveNowText().includes("等待 1 个子代理"), false, "没有运行中的子代理时不说等待子代理");

  /* 只有 wait_agent 才换成等待文案：其它工具运行时照旧 */
  P.__setRuntime(runtimeWith({ "child-live": { id: "child-live", running: true } }));
  const bashLiveStep = { callId: "bash-live", name: "bash", seq: 1, detail: "npm test", full: "npm test", time: now - 1500, done: false, error: false };
  renderProgress(summaryOf({ steps: [bashLiveStep], stepsAll: [bashLiveStep], team: { members: [], tasks: [], subagents: [liveSub] } }), { running: true });
  assert.ok(liveNowText().includes("bash"), "非等待工具仍显示自己的名字");
  assert.equal(liveNowText().includes("等待 1 个子代理"), false, "非等待工具不显示等待子代理文案");

  /* 等待确认（审批）时也不改文案：liveState 是 waiting */
  renderProgress(liveSummary, { running: true, waiting: true });
  assert.equal(ofClass("dsov-live")[0].props["data-state"], "waiting", "等待确认时状态带切到等待态");
  assert.ok(liveNowText().includes("wait_agent"), "等待确认时仍显示工具名");
  assert.equal(liveNowText().includes("等待 1 个子代理"), false, "等待确认时不换成等待子代理文案");

  /* 时间线冲刷 / 旧轮：不显示等待子代理文案（步骤行仍是 wait_agent） */
  P.__setRuntime(runtimeWith({ "child-live": { id: "child-live", running: true } }));
  renderProgress(liveSummary, { running: true, asOf: now - 1000 });
  assert.equal(ofClass("dsov-live").length, 0, "冲刷时不显示实时状态带");
  assert.equal(rawText(nodes).includes("等待 1 个子代理"), false, "冲刷时不出现等待子代理文案");
  assert.ok(rawText(nodes).includes("wait_agent"), "冲刷时步骤行仍是 wait_agent");
  renderProgress(liveSummary, { running: true, waiting: true, asOf: now - 1000 });
  assert.ok(liveNowText().includes("wait_agent"), "冲刷 + 等待确认时状态行仍是工具名");
  assert.equal(liveNowText().includes("等待 1 个子代理"), false, "冲刷 + 等待确认时不显示等待子代理文案");
  renderProgress(summaryOf({ ...liveSummary, scope: "turn:1", latestTurn: 2, turns: [1, 2] }), { running: true });
  assert.equal(ofClass("dsov-live").length, 0, "看旧轮时不显示实时状态带");
  assert.equal(rawText(nodes).includes("等待 1 个子代理"), false, "看旧轮时不出现等待子代理文案");
  assert.ok(rawText(nodes).includes("wait_agent"), "看旧轮时步骤行仍是 wait_agent");

  /* ------------------------------------------------------------------ */
  /* H. 连续控制工具调用聚合：groupControlSteps + 聚合行渲染              */
  /* ------------------------------------------------------------------ */
  /* H0. 新增字典键（zh/en key 对齐由文件头的 parity 断言保证）与组容器样式 */
  for (const key of ["progress.waitingAgents", "progress.listingAgents", "progress.expandCalls", "progress.collapseCalls"]) {
    assert.equal(typeof P.zh[key], "string", `zh 字典有 ${key}`);
    assert.equal(typeof P.en[key], "string", `en 字典有 ${key}`);
  }
  assert.equal(P.zh["progress.waitingAgents"], "等待子代理", "zh 组名「等待子代理」");
  assert.equal(P.zh["progress.listingAgents"], "查询智能体", "zh 组名「查询智能体」");
  assert.equal(P.zh["progress.expandCalls"], "展开查看各次调用", "zh 展开提示");
  assert.equal(P.zh["progress.collapseCalls"], "收起各次调用", "zh 收起提示");
  assert.equal(P.en["progress.waitingAgents"], "Waiting for subagents", "en 组名 Waiting for subagents");
  assert.equal(P.en["progress.listingAgents"], "List agents", "en 组名 List agents");
  assert.equal(P.en["progress.expandCalls"], "Show individual calls", "en 展开提示");
  assert.equal(P.en["progress.collapseCalls"], "Hide individual calls", "en 收起提示");
  assert.ok(flatSrc.includes(".dsov-stepGroupBody{"), "聚合行的成员容器有缩进样式");

  /* H1. groupControlSteps：连续控制工具调用合成一个条目，start 保留原始索引 */
  const gWaitA = { name: "wait_agent", callId: "gc-w1", seq: 1 };
  const gWaitB = { name: "wait_agent", callId: "gc-w2", seq: 2 };
  const gListA = { name: "list_agents", callId: "gc-l1", seq: 3 };
  const gBash = { name: "bash", callId: "gc-b1", seq: 4 };
  assert.equal(typeof P.groupControlSteps, "function", "groupControlSteps 已从 _test 导出");
  assert.deepEqual(P.groupControlSteps([]), [], "空数组没有条目");
  assert.deepEqual(P.groupControlSteps(undefined), [], "undefined 输入按空处理");
  assert.deepEqual(P.groupControlSteps(null), [], "null 输入按空处理");
  assert.deepEqual(P.groupControlSteps("steps"), [], "非数组输入按空处理");

  const gSingleWait = P.groupControlSteps([gWaitA]);
  assert.equal(gSingleWait.length, 1, "单个 wait_agent 只有一个条目");
  assert.equal(gSingleWait[0].steps.length, 1, "单个控制工具不聚合");
  assert.equal(gSingleWait[0].start, 0, "单个条目从原始索引 0 开始");
  assert.equal(gSingleWait[0].steps[0], gWaitA, "单个控制工具保持普通条目并保留原对象");
  const gSingleList = P.groupControlSteps([gListA]);
  assert.equal(gSingleList.length, 1, "单个 list_agents 只有一个条目");
  assert.equal(gSingleList[0].steps.length, 1, "单个 list_agents 不聚合");
  assert.equal(gSingleList[0].start, 0, "单个 list 条目的 start 是 0");
  assert.equal(gSingleList[0].steps[0], gListA, "单个 list 保留原对象");
  const gSingleTool = P.groupControlSteps([gBash]);
  assert.equal(gSingleTool.length, 1, "单个普通工具只有一个条目");
  assert.equal(gSingleTool[0].steps.length, 1, "普通工具不聚合");
  assert.equal(gSingleTool[0].steps[0], gBash, "普通工具原对象保留");

  const gPair = P.groupControlSteps([gWaitA, gWaitB]);
  assert.equal(gPair.length, 1, "两条连续 wait_agent 合成一个条目");
  assert.equal(gPair[0].steps.length, 2, "条目含两条原始步骤");
  assert.equal(gPair[0].start, 0, "条目从原始索引 0 开始");
  assert.deepEqual(gPair[0].steps, [gWaitA, gWaitB], "条目按原始顺序保留步骤");

  const gTriple = P.groupControlSteps([gWaitA, gListA, gWaitB]);
  assert.equal(gTriple.length, 1, "wait/list 混排的连续调用仍合成一个条目");
  assert.equal(gTriple[0].steps.length, 3, "混排条目含全部三条原始步骤");
  assert.deepEqual(gTriple[0].steps, [gWaitA, gListA, gWaitB], "混排条目顺序不变");

  const gMixed = P.groupControlSteps([gWaitA, gListA, gBash, gWaitB, gWaitB]);
  assert.equal(gMixed.length, 3, "被普通工具打断后重新聚合");
  assert.deepEqual(
    gMixed.map((entry) => [entry.start, entry.steps.length]),
    [
      [0, 2],
      [2, 1],
      [3, 2],
    ],
    "start 与长度对应原始索引"
  );
  assert.equal(gMixed[0].steps[0], gWaitA, "首组从 wait 开始");
  assert.equal(gMixed[1].steps[0], gBash, "普通工具自成一个条目");
  assert.equal(gMixed[2].start, 3, "第二个聚合组从原始索引 3 开始");

  const gTolerated = P.groupControlSteps([null, undefined, gWaitA, gWaitB, "row"]);
  assert.equal(gTolerated.length, 4, "非记录值各自成条，不参与聚合");
  assert.equal(gTolerated[0].steps[0], null, "null 原样保留");
  assert.equal(gTolerated[1].steps[0], undefined, "undefined 原样保留");
  assert.deepEqual(gTolerated[2].steps, [gWaitA, gWaitB], "记录值之间仍可聚合");
  assert.equal(gTolerated[2].start, 2, "聚合条目 start 仍按原始索引");
  assert.equal(gTolerated[3].steps[0], "row", "非记录的尾部原样保留");

  const gBroken = P.groupControlSteps([gWaitA, { name: "approval", callId: "gc-a1" }, gWaitB]);
  assert.equal(gBroken.length, 3, "审批行打断连续的等待调用");
  assert.deepEqual(
    gBroken.map((entry) => entry.steps.length),
    [1, 1, 1],
    "被打断的等待各自是单条普通条目"
  );

  /* H2. 纯 wait 连续两条：折叠成一条聚合行 */
  const gWaitEndedStep = controlStep({ callId: "gr-w1", result: '{"timedOut":false}', seq: 1, time: now - 3000, endTime: now - 2500 });
  const gWaitTimeoutStep = controlStep({ callId: "gr-w2", result: '{"timedOut":true}', seq: 2, time: now - 2400, endTime: now - 2300 });
  const gWaitPairSummary = summaryOf({ steps: [gWaitEndedStep, gWaitTimeoutStep], stepsAll: [gWaitEndedStep, gWaitTimeoutStep] });
  renderProgress(gWaitPairSummary);
  assert.equal(groupRows().length, 1, "两条连续 wait_agent 折叠成一条聚合行");
  const gWaitGroup = groupRows()[0];
  assert.equal(groupNameOf(gWaitGroup), pt("progress.waitingAgents"), "纯 wait 组名取自 progress.waitingAgents");
  assert.equal(groupNameOf(gWaitGroup), "等待子代理", "纯 wait 组名是「等待子代理」");
  assert.equal(groupDetailOf(gWaitGroup), "×2", "纯 wait 组 detail 是 ×2");
  assert.equal(gWaitGroup.props["data-open"], undefined, "聚合行本身默认没有 data-open");
  assert.equal(hasClass("dsov-stepGroupBody").length, 0, "折叠时不渲染成员容器");
  assert.equal(stepRowOf("wait_agent"), undefined, "折叠时没有裸的 wait_agent 行");
  assert.equal(stepRows().length, 0, "折叠时普通步骤行数为 0");
  assert.equal(hasClass("dsov-stepIconSwap").length, 1, "折叠时只有聚合行的图标槽");
  const gWaitSwap = swapOf(gWaitGroup);
  assert.equal(gWaitSwap.props.className, "dsov-stepIconSwap", "聚合行行首是可点击的图标槽");
  assert.equal(gWaitSwap.props.title, pt("progress.expandCalls"), "折叠时图标槽 title 取自 progress.expandCalls");
  assert.equal(gWaitSwap.props.title, "展开查看各次调用", "折叠时图标槽 title 是「展开查看各次调用」");
  assert.equal(gWaitSwap.props["data-open"], "false", "折叠时图标槽标记关闭");
  assert.equal(gWaitSwap.children[1].props.className, "dsov-chevron dsov-stepSwapChevron", "图标槽里仍是替换 chevron");
  assert.equal(groupIconStatus(gWaitGroup), "completed", "全部成员完成时组图标是 completed");
  assert.equal(gWaitGroup.props["data-error"], "false", "没有成员失败时组行不标错误");
  assert.equal(gWaitGroup.props["data-waiting"], "false", "没有等待步时组行不标等待");
  assert.equal(rawText(gWaitGroup).includes("wait_agent"), false, "聚合行不暴露原始工具名");
  assert.equal(gWaitGroup.props.title, pt("progress.expandCalls"), "折叠时组行 title 也提示展开");

  /* H3. 纯 list 连续两条 */
  const gListStepA = controlStep({ callId: "gr-l1", name: "list_agents", result: "lead [running] — root agent\nov-test [inactive] — 测试", seq: 3, time: now - 2200, endTime: now - 2100 });
  const gListStepB = controlStep({ callId: "gr-l2", name: "list_agents", result: "(no subagents)", seq: 4, time: now - 2000, endTime: now - 1950 });
  renderProgress(summaryOf({ steps: [gListStepA, gListStepB], stepsAll: [gListStepA, gListStepB] }));
  assert.equal(groupRows().length, 1, "两条连续 list_agents 折叠成一条聚合行");
  assert.equal(groupNameOf(groupRows()[0]), pt("progress.listingAgents"), "纯 list 组名取自 progress.listingAgents");
  assert.equal(groupNameOf(groupRows()[0]), "查询智能体", "纯 list 组名是「查询智能体」");
  assert.equal(groupDetailOf(groupRows()[0]), "×2", "纯 list 组 detail 是 ×2");
  assert.equal(stepRowOf("list_agents"), undefined, "折叠时没有裸的 list_agents 行");

  /* H4. 混合 wait + list：组名取「含 wait」，detail 分别计数 */
  renderProgress(summaryOf({ steps: [gWaitEndedStep, gListStepA], stepsAll: [gWaitEndedStep, gListStepA] }));
  assert.equal(groupRows().length, 1, "wait + list 混合调用也折叠成一条聚合行");
  assert.equal(groupNameOf(groupRows()[0]), "等待子代理", "混合组按「含 wait」命名");
  assert.equal(groupDetailOf(groupRows()[0]), `×1 · ${pt("progress.listingAgents")} ×1`, "混合组 detail 复用 listingAgents 文案");
  assert.equal(groupDetailOf(groupRows()[0]), "×1 · 查询智能体 ×1", "混合组 detail 是 ×1 · 查询智能体 ×1");
  renderProgress(summaryOf({ steps: [gWaitEndedStep, gListStepA, gWaitTimeoutStep], stepsAll: [gWaitEndedStep, gListStepA, gWaitTimeoutStep] }));
  assert.equal(groupRows().length, 1, "三条连续控制调用仍合成一条聚合行");
  assert.equal(groupNameOf(groupRows()[0]), "等待子代理", "三连混合组仍按「含 wait」命名");
  assert.equal(groupDetailOf(groupRows()[0]), "×2 · 查询智能体 ×1", "三连混合组 detail 分别计数 wait 与 list");
  renderProgress(summaryOf({ steps: [gListStepA, gWaitEndedStep], stepsAll: [gListStepA, gWaitEndedStep] }));
  assert.equal(groupNameOf(groupRows()[0]), "等待子代理", "list 在前、wait 在后的混合组同样按「含 wait」命名");
  assert.equal(groupDetailOf(groupRows()[0]), "×1 · 查询智能体 ×1", "混合组计数与成员顺序无关");

  /* H5. 单个控制工具调用仍走普通步骤行 */
  renderProgress(summaryOf({ steps: [gWaitEndedStep], stepsAll: [gWaitEndedStep] }));
  assert.equal(groupRows().length, 0, "单个 wait_agent 不聚合");
  assert.ok(stepRowOf("wait_agent"), "单个 wait_agent 仍是普通步骤行");
  assert.equal(rawText(ofClass("dsov-stepDetail")[0]), "等待已结束", "单个 wait_agent 保留自己的 outcome");
  renderProgress(summaryOf({ steps: [gListStepA], stepsAll: [gListStepA] }));
  assert.equal(groupRows().length, 0, "单个 list_agents 不聚合");
  assert.ok(stepRowOf("list_agents"), "单个 list_agents 仍是普通步骤行");
  assert.equal(rawText(ofClass("dsov-stepDetail")[0]), "2 个智能体", "单个 list_agents 保留自己的 outcome");

  /* H6. 展开 / 收起聚合行：成员行恢复各自的 name/detail */
  renderProgress(gWaitPairSummary);
  openStep(groupRows()[0]);
  renderProgress(gWaitPairSummary, { keep: true });
  assert.equal(hasClass("dsov-stepGroupBody").length, 1, "展开后出现成员容器");
  assert.equal(groupRows()[0].children[0].props["data-open"], "true", "展开后图标槽标记打开");
  assert.equal(groupRows()[0].children[0].props.title, pt("progress.collapseCalls"), "展开后图标槽 title 取自 progress.collapseCalls");
  assert.equal(groupRows()[0].props.title, pt("progress.collapseCalls"), "展开后组行 title 也提示收起");
  const gMembers = groupMembersOf();
  assert.equal(gMembers.length, 2, "成员容器里是两条原始步骤行");
  assert.deepEqual(
    gMembers.map((row) => rawText(childOfClass(row, "dsov-stepName"))),
    ["wait_agent", "wait_agent"],
    "成员行保留自己的工具名"
  );
  assert.deepEqual(
    gMembers.map((row) => rawText(childOfClass(row, "dsov-stepDetail"))),
    ["等待已结束", "等待已超时"],
    "成员行恢复各自的 outcome detail"
  );
  assert.deepEqual(
    ofClass("dsov-stepDetail").map(rawText),
    ["×2", "等待已结束", "等待已超时"],
    "聚合行 detail 仍在，成员 detail 追加在后"
  );
  assert.equal(stepRows().length, 2, "展开后普通步骤行数等于成员数");
  assert.equal(hasClass("dsov-stepIconSwap").length, 3, "聚合行与两个成员行都有图标槽");
  /* 成员行保留自己的展开能力：展开的是它自己的 result，折叠状态各自独立 */
  openStep(gMembers[0]);
  renderProgress(gWaitPairSummary, { keep: true });
  assert.equal(hasClass("dsov-stepBody").length, 1, "展开成员行后出现它自己的展开体");
  assert.ok(rawText(hasClass("dsov-stepBody")[0]).includes('{"timedOut":false}'), "成员展开体是它自己的 result");
  assert.equal(groupRows()[0].children[0].props["data-open"], "true", "成员展开不影响组的展开状态");
  groupRows()[0].props.onClick();
  renderProgress(gWaitPairSummary, { keep: true });
  assert.equal(hasClass("dsov-stepGroupBody").length, 0, "点击组行收起后成员容器消失");
  assert.equal(stepRows().length, 0, "收起后成员行消失");
  assert.equal(hasClass("dsov-stepBody").length, 0, "收起后成员的展开体也消失");
  assert.equal(groupRows()[0].children[0].props["data-open"], "false", "收起后图标槽恢复关闭");
  assert.equal(groupDetailOf(groupRows()[0]), "×2", "收起后聚合行恢复自己的一行摘要");

  /* H7. 组状态：完成 / 运行中 / 错误 */
  const gRunningWait = controlStep({ callId: "gr-w3", result: "", seq: 6, time: now - 1000, endTime: 0, done: false, error: false });
  const gRunningPair = summaryOf({ steps: [gWaitEndedStep, gRunningWait], stepsAll: [gWaitEndedStep, gRunningWait] });
  renderProgress(gRunningPair);
  assert.equal(groupIconStatus(groupRows()[0]), "in_progress", "有成员 done !== true 时组图标是 in_progress");
  renderProgress(gWaitPairSummary);
  assert.equal(groupIconStatus(groupRows()[0]), "completed", "全部成员完成时组图标是 completed");
  const gFailedWait = controlStep({ callId: "gr-w4", result: '{"timedOut":true}', seq: 7, time: now - 900, endTime: now - 800, error: true, err: "wait_agent failed" });
  const gErrorPair = summaryOf({ steps: [gWaitEndedStep, gFailedWait], stepsAll: [gWaitEndedStep, gFailedWait] });
  renderProgress(gErrorPair);
  assert.equal(groupRows()[0].props["data-error"], "true", "组内含 error 成员时组行标 data-error");
  assert.equal(groupIconStatus(groupRows()[0]), "completed", "错误成员自身 done=true 时组图标仍按完成渲染");

  /* H8. 时间线冲刷 / 旧轮：折叠组图标不进入等待或运行态 */
  renderProgress(gWaitPairSummary, { running: true, asOf: now - 1000 });
  assert.equal(groupRows().length, 1, "冲刷视图仍聚合");
  assert.equal(groupIconStatus(groupRows()[0]), "completed", "冲刷到两条等待都结束后组图标是 completed");
  assert.equal(groupRows()[0].props["data-waiting"], "false", "冲刷时组行不标等待");
  assert.equal(groupRows()[0].props["data-active"], undefined, "冲刷时组行不带 data-active");
  renderProgress(summaryOf({ ...gWaitPairSummary, scope: "turn:1", latestTurn: 2, turns: [1, 2] }), { running: true });
  assert.equal(groupIconStatus(groupRows()[0]), "completed", "旧轮视图的已完成组仍是 completed");
  assert.equal(groupRows()[0].props["data-waiting"], "false", "旧轮视图组行不标等待");
  assert.equal(groupRows()[0].props["data-active"], undefined, "旧轮视图组行不带 data-active");

  /* H9. 折叠时组内含 liveStep：组行带 data-active */
  renderProgress(gRunningPair, { running: true });
  assert.equal(groupRows()[0].props["data-active"], "true", "折叠组内含 liveStep 时组行带 data-active");
  assert.equal(groupIconStatus(groupRows()[0]), "in_progress", "运行中组图标是 in_progress");
  openStep(groupRows()[0]);
  renderProgress(gRunningPair, { keep: true, running: true });
  assert.equal(groupRows()[0].props["data-active"], undefined, "展开后组行不再带 data-active");
  const gLiveMembers = groupMembersOf();
  assert.equal(gLiveMembers[0].props["data-active"], undefined, "已完成的成员行不带 data-active");
  assert.equal(gLiveMembers[1].props["data-active"], "true", "运行中的成员行自己带 data-active");

  /* H10. 组内含 waitingIndex：折叠时 waiting 图标，展开后等待落在对应成员行 */
  renderProgress(gRunningPair, { running: true, waiting: true });
  assert.equal(groupIconStatus(groupRows()[0]), "waiting", "折叠时组内含等待步显示 waiting 图标");
  assert.equal(groupRows()[0].props["data-waiting"], "true", "折叠时组行标 data-waiting");
  assert.equal(groupRows()[0].props["data-active"], undefined, "等待确认时组行不带 data-active");
  openStep(groupRows()[0]);
  renderProgress(gRunningPair, { keep: true, running: true, waiting: true });
  const gWaitingMembers = groupMembersOf();
  assert.equal(gWaitingMembers.length, 2, "展开后成员行按原顺序渲染");
  assert.equal(gWaitingMembers[0].props["data-waiting"], "false", "已完成的成员不标等待");
  assert.equal(rowIconStatus(gWaitingMembers[0]), "completed", "已完成成员行的图标仍是 completed");
  assert.equal(gWaitingMembers[1].props["data-waiting"], "true", "等待步对应的成员行标 data-waiting");
  assert.equal(rowIconStatus(gWaitingMembers[1]), "waiting", "等待步成员行用 waiting 图标");
  assert.equal(groupRows()[0].props["data-waiting"], "false", "展开后等待状态落在成员行，组行不再标等待");

  /* H11. 「全部步骤」视图仍聚合 */
  const gFillers = Array.from({ length: 6 }, (_, index) => ({
    callId: `gr-r${index}`,
    name: "read",
    seq: 10 + index,
    detail: `f${index}.md`,
    full: `f${index}.md`,
    time: now - 6000 + index * 100,
    endTime: now - 5900 + index * 100,
    done: true,
    error: false,
  }));
  const gAllSummary = summaryOf({ steps: gFillers, stepsAll: [...gFillers, gWaitEndedStep, gWaitTimeoutStep] });
  renderProgress(gAllSummary);
  assert.equal(groupRows().length, 0, "最近步骤窗口只含普通工具时不出现聚合行");
  assert.equal(stepRows().length, 6, "折叠窗口渲染六条普通步骤行");
  const gMoreToggle = ofClass("dsov-moreSteps");
  assert.equal(gMoreToggle.length, 1, "窗口外还有步骤时提供展开控制");
  gMoreToggle[0].props.onClick();
  renderProgress(gAllSummary, { keep: true });
  assert.equal(groupRows().length, 1, "全部步骤视图仍把连续控制调用聚合");
  assert.equal(stepRows().length, 6, "全部步骤视图里普通步骤各占一行");
  assert.equal(stepRowOf("wait_agent"), undefined, "全部步骤视图里等待调用不单独成行");
  assert.equal(groupDetailOf(groupRows()[0]), "×2", "全部步骤视图的组 detail 不变");

  /* H12. 组内追加成员：只有组首行是新的才播放入场动画 */
  const gSeedStep = { callId: "gr-seed", name: "read", seq: 20, detail: "seed.md", full: "seed.md", time: now - 5000, endTime: now - 4900, done: true, error: false };
  const gSeedSummary = summaryOf({ steps: [gSeedStep], stepsAll: [gSeedStep] });
  const gGrowOne = summaryOf({ steps: [gSeedStep, gWaitEndedStep], stepsAll: [gSeedStep, gWaitEndedStep] });
  const gGrowTwo = summaryOf({ steps: [gSeedStep, gWaitEndedStep, gWaitTimeoutStep], stepsAll: [gSeedStep, gWaitEndedStep, gWaitTimeoutStep] });
  renderProgress(gSeedSummary);
  renderProgress(gGrowOne, { keep: true });
  assert.equal(stepRowOf("wait_agent").props["data-enter"], "true", "首次出现的单个等待步骤行播放入场动画");
  renderProgress(gGrowTwo, { keep: true });
  assert.equal(groupRows().length, 1, "同一等待调用再出现时并入聚合行");
  assert.equal(groupRows()[0].props["data-enter"], undefined, "组首行已见过时追加成员不重播入场动画");
  renderProgress(gSeedSummary);
  renderProgress(gGrowTwo, { keep: true });
  assert.equal(groupRows()[0].props["data-enter"], "true", "组首行首次出现时聚合行播放入场动画");
  assert.equal(groupRows()[0].props.style.animationDelay, "0ms", "首个新聚合行的入场延迟从 0 开始");

  P.__setRuntime(null);
}

console.log("\nALL TESTS PASSED");
