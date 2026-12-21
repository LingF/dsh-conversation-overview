window.__ModuleLoader__.load({
  id: "dsh-conversation-overview",
  factory(require) {
    const React = require("react");
    const { jsx, jsxs } = require("react/jsx-runtime");
    const h = React.createElement;

    /* The chat surface renders Markdown with the harness' own MarkdownText, so a
       document opened by this plugin borrows that exact component when it can: same
       fonts, spacing, code banners, tables and file links as a message in the
       conversation. React.memo/forwardRef components are OBJECTS, not functions, so
       the component check must accept both — a typeof-function test silently fell
       back to the plugin renderer (raw markdown links, wrong type scale). */
    const primitives = (() => {
      try {
        const module = require("@deepseek-ai/dsh-client-ui-primitives");
        return module && typeof module === "object" ? module : null;
      } catch (error) {
        return null;
      }
    })();
    const ChatMarkdown = primitives !== null && primitives.MarkdownText !== undefined && primitives.MarkdownText !== null ? primitives.MarkdownText : null;
    /* The chat wraps its flow in MarkdownDelegateProvider so inline file links render
       as clickable chips and external links open in a new tab; borrow the provider too. */
    const ChatMarkdownProvider = primitives !== null && typeof primitives.MarkdownDelegateProvider === "function" ? primitives.MarkdownDelegateProvider : null;

    /* Floating layers must not live inside the overview's sticky toolbar: that wrapper
       is transform-pinned (and carries a backdrop-filter once stuck), and both make a
       containing block for `position: fixed` children, so viewport-anchored popovers
       land in the wrong place after the conversation scrolls. The host chat renders its
       own popovers through react-dom portals for the same reason. */
    const ReactDOM = (() => {
      try {
        const module = require("react-dom");
        return module && typeof module.createPortal === "function" ? module : null;
      } catch (error) {
        return null;
      }
    })();
    const createPortal = ReactDOM !== null ? ReactDOM.createPortal : null;
    let overlayHost = null;

    const overlayNode = () => {
      if (createPortal === null) return null;
      if (overlayHost !== null && overlayHost.isConnected !== false) return overlayHost;
      if (typeof document === "undefined" || !document.body || typeof document.body.appendChild !== "function") return null;
      const host = document.createElement("div");
      host.className = "dsov-overlayHost";
      host.setAttribute("data-dsov-overlay", "true");
      document.body.appendChild(host);
      overlayHost = host;
      return host;
    };

    /** Portal a fixed-position popover to the body, or render it in place without a DOM. */
    const renderOverlay = (node) => {
      const host = overlayNode();
      return host === null ? node : createPortal(node, host);
    };

    function cx(...parts) {
      return parts.filter((part) => typeof part === "string" && part.length > 0).join(" ");
    }

    const NS = "conversationOverview";
    const VIEW_ID = "overview";
    const TAB_ID = "dsh-conversation-overview/overview";
    const TAB_KIND = "conversation-overview";
    const CSS_TAG = "dsh-conversation-overview/overview.css";
    const CONFIG_GLOBAL = "__DSH_CONVERSATION_OVERVIEW_CONFIG__";
    const OVERLAY_KEY = "dsh.conversationOverview.config";
    const ROW_ID = "conversation-overview";
    const ROW_KEY = "dsh-conversation-overview#conversation-overview";
    const FEEDBACK_URL = "https://github.com/LingF/dsh-conversation-overview/issues";
    const RELEASES_URL = "https://github.com/LingF/dsh-conversation-overview/releases";
    const RELEASE_API_URL = "https://api.github.com/repos/LingF/dsh-conversation-overview/releases/latest";
    const RELEASE_TAGS_API_URL = "https://api.github.com/repos/LingF/dsh-conversation-overview/tags?per_page=100";
    const TAGS_URL = "https://github.com/LingF/dsh-conversation-overview/tags";
    /* keep in sync with package.json */
    const PLUGIN_VERSION = "1.10.0";
    const LATEST_CACHE_KEY = "dsh.conversationOverview.latestRelease";
    const LATEST_CACHE_TTL = 6 * 60 * 60 * 1000;
    const latestStore = { tag: null, via: "release", loaded: false, inflight: null };
    /* The package name DSH's plugin manager knows this bundle by. */
    const SELF_PACKAGE = "dsh-conversation-overview";
    /* Fallback when the Host does not inject the name of the profile it serves. */
    const SELF_UPDATE_PROFILE_FALLBACK = "web";
    /* The Host injects the running profile's name next to the config global. */
    const PROFILE_GLOBAL = "__DSH_CONVERSATION_OVERVIEW_PROFILE__";
    const SELF_UPDATE_BUNDLE_TTL = 15 * 1000;
    function selfUpdateProfile() {
      try {
        const injected = typeof globalThis === "undefined" ? undefined : globalThis[PROFILE_GLOBAL];
        if (typeof injected === "string" && injected.trim() !== "") return injected.trim();
      } catch (_unavailable) {
        /* fall through to the fallback profile name */
      }
      return SELF_UPDATE_PROFILE_FALLBACK;
    }
    function selfUpdateManualCommands() {
      const profile = selfUpdateProfile();
      return [
        `dsh plugin --profile ${profile} remove ${SELF_PACKAGE}`,
        `dsh plugin --profile ${profile} add ${SELF_PACKAGE}@latest`,
      ].join("\n");
    }
    /* Remote plugin-manager namespace, mounted lazily because it is an optional enhancement. */
    const pluginManagerNamespace = { current: null };
    const selfBundleStore = { at: 0, value: null, inflight: null };

    function compareVersions(left, right) {
      const parse = (value) =>
        String(value)
          .replace(/^v/i, "")
          .split("-")[0]
          .split(".")
          .map((part) => Number.parseInt(part, 10) || 0);
      const a = parse(left);
      const b = parse(right);
      for (let index = 0; index < 3; index += 1) {
        const delta = (a[index] || 0) - (b[index] || 0);
        if (delta !== 0) return delta;
      }
      return 0;
    }

    /** Release tags may carry a leading v; labels and placeholders add exactly one. */
    function bareVersion(value) {
      return String(value).replace(/^v/i, "");
    }

    function displayVersion(value) {
      return `v${bareVersion(value)}`;
    }

    function fetchLatestRelease() {
      if (latestStore.loaded) return Promise.resolve(latestStore.tag);
      if (latestStore.inflight !== null) return latestStore.inflight;
      try {
        const raw = localStorage.getItem(LATEST_CACHE_KEY);
        if (typeof raw === "string") {
          const parsed = JSON.parse(raw);
          if (isRecord(parsed) && typeof parsed.tag === "string" && typeof parsed.time === "number" && Date.now() - parsed.time < LATEST_CACHE_TTL) {
            latestStore.tag = parsed.tag;
            latestStore.via = parsed.via === "tags" ? "tags" : "release";
            latestStore.loaded = true;
            return Promise.resolve(parsed.tag);
          }
        }
      } catch {
        /* cache is best-effort */
      }
      if (typeof fetch !== "function") return Promise.resolve(null);
      latestStore.inflight = fetch(RELEASE_API_URL, { headers: { Accept: "application/vnd.github+json" } })
        .then((response) => (response.ok ? response.json() : null))
        .then((payload) => {
          /* repos without formal releases fall back to the highest version tag */
          if (isRecord(payload) && typeof payload.tag_name === "string") return { tag: payload.tag_name, via: "release" };
          return fetch(RELEASE_TAGS_API_URL, { headers: { Accept: "application/vnd.github+json" } })
            .then((response) => (response.ok ? response.json() : []))
            .then((list) => {
              if (!Array.isArray(list)) return { tag: null, via: "release" };
              let best = null;
              for (const entry of list) {
                const name = isRecord(entry) && typeof entry.name === "string" ? entry.name : null;
                if (name !== null && (best === null || compareVersions(name, best) > 0)) best = name;
              }
              return { tag: best, via: "tags" };
            });
        })
        .then((found) => {
          latestStore.inflight = null;
          latestStore.loaded = true;
          latestStore.tag = found.tag;
          latestStore.via = found.via;
          if (found.tag !== null) {
            try {
              localStorage.setItem(LATEST_CACHE_KEY, JSON.stringify({ tag: found.tag, via: found.via, time: Date.now() }));
            } catch {
              /* storage is best-effort */
            }
          }
          return found.tag;
        })
        .catch(() => {
          latestStore.inflight = null;
          return null;
        });
      return latestStore.inflight;
    }

    function useLatestVersion() {
      const [tag, setTag] = React.useState(latestStore.tag);
      React.useEffect(() => {
        let cancelled = false;
        Promise.resolve(fetchLatestRelease()).then((value) => {
          if (!cancelled && typeof value === "string") setTag(value);
        });
        return () => {
          cancelled = true;
        };
      }, []);
      return typeof tag === "string" && compareVersions(tag, PLUGIN_VERSION) > 0 ? tag : null;
    }

    /* ------------------------------------------------------------------ */
    /* Self update                                                         */
    /* ------------------------------------------------------------------ */

    /** Mount the optional `remote.pluginManager` namespace; reads degrade to manual updates. */
    function mountPluginManagerRemote(ctx) {
      pluginManagerNamespace.current = null;
      if (ctx === null || ctx === undefined || typeof ctx.inject !== "function") return;
      const mount = (scoped) => {
        let namespace = null;
        try {
          const direct = scoped["remote.pluginManager"];
          if (isRecord(direct)) namespace = direct;
        } catch (_flatNotInjected) {
          namespace = null;
        }
        if (!isRecord(namespace)) {
          try {
            const remote = scoped.remote;
            if (isRecord(remote) && isRecord(remote.pluginManager)) namespace = remote.pluginManager;
          } catch (_nestedNotInjected) {
            namespace = null;
          }
        }
        pluginManagerNamespace.current = isRecord(namespace) ? namespace : null;
        return () => {
          pluginManagerNamespace.current = null;
        };
      };
      try {
        const fiber = ctx.inject(["remote", "remote.pluginManager"], mount);
        if (fiber !== null && fiber !== undefined && typeof fiber.catch === "function") fiber.catch(() => {});
      } catch (_unavailable) {
        pluginManagerNamespace.current = null;
      }
    }

    function pluginManagerRemote() {
      const namespace = pluginManagerNamespace.current;
      return isRecord(namespace) ? namespace : null;
    }

    /** Fold the generated Remote's `{ ok, value | error }` into one simple outcome. */
    function remoteResult(answer) {
      if (isRecord(answer) && typeof answer.ok === "boolean") {
        return answer.ok === true ? { ok: true, value: answer.value } : { ok: false, error: answer.error };
      }
      return { ok: true, value: answer };
    }

    function errorText(error, fallback) {
      if (typeof error === "string" && error !== "") return error;
      if (isRecord(error)) {
        if (typeof error.message === "string" && error.message !== "") return error.message;
        if (typeof error.diagnostic === "string" && error.diagnostic !== "") return error.diagnostic;
        if (typeof error.code === "string" && error.code !== "") return error.code;
      }
      return fallback;
    }

    /** The newest installable release DSH itself would choose from a registry version list. */
    function updateCandidateOf(list) {
      if (!isRecord(list) || list.status !== "listed" || !Array.isArray(list.versions)) return null;
      const found = list.versions.find(
        (entry) =>
          isRecord(entry) &&
          entry.bundle === true &&
          entry.incompatible == null &&
          entry.deprecated === undefined &&
          entry.prerelease !== true
      );
      return found === undefined ? null : found;
    }

    /** The DSH bundle entry for this plugin, cached briefly because every update entry asks. */
    function loadSelfBundle() {
      const remote = pluginManagerRemote();
      if (remote === null || typeof remote.listBundles !== "function") return Promise.resolve({ ok: false, error: "unavailable" });
      const now = Date.now();
      if (selfBundleStore.value !== null && now - selfBundleStore.at < SELF_UPDATE_BUNDLE_TTL) {
        return Promise.resolve({ ok: true, value: selfBundleStore.value });
      }
      if (selfBundleStore.inflight !== null) return selfBundleStore.inflight;
      const pending = Promise.resolve()
        .then(() => remote.listBundles())
        .then((answer) => {
          const result = remoteResult(answer);
          if (!result.ok) return result;
          const list = Array.isArray(result.value) ? result.value : [];
          const found = list.find((bundle) => isRecord(bundle) && bundle.name === SELF_PACKAGE);
          selfBundleStore.at = Date.now();
          selfBundleStore.value = found === undefined ? null : found;
          return { ok: true, value: selfBundleStore.value };
        })
        .catch((error) => ({ ok: false, error }));
      selfBundleStore.inflight = pending;
      pending.then(
        () => {
          if (selfBundleStore.inflight === pending) selfBundleStore.inflight = null;
        },
        () => {
          if (selfBundleStore.inflight === pending) selfBundleStore.inflight = null;
        }
      );
      return pending;
    }

    /** Ask the Host what an update would do here: update, nothing newer, or a manual path. */
    async function inspectSelfUpdate() {
      const remote = pluginManagerRemote();
      const t = translate;
      if (remote === null || typeof remote.listBundles !== "function") return { phase: "manual", reason: "unavailable" };
      let bundlesAnswer;
      try {
        bundlesAnswer = await remote.listBundles();
      } catch (error) {
        return { phase: "error", message: errorText(error, t("update.failed")), manual: false };
      }
      const bundles = remoteResult(bundlesAnswer);
      if (!bundles.ok) return { phase: "error", message: errorText(bundles.error, t("update.failed")), manual: false };
      const list = Array.isArray(bundles.value) ? bundles.value : [];
      const bundle = list.find((entry) => isRecord(entry) && entry.name === SELF_PACKAGE) ?? null;
      if (bundle === null) return { phase: "manual", reason: "missing" };
      selfBundleStore.at = Date.now();
      selfBundleStore.value = bundle;
      if (bundle.update === "registry" && typeof remote.listVersions === "function") {
        let versionsAnswer;
        try {
          versionsAnswer = await remote.listVersions(SELF_PACKAGE, {});
        } catch (error) {
          return { phase: "error", message: errorText(error, t("update.failed")), manual: true };
        }
        const versions = remoteResult(versionsAnswer);
        if (!versions.ok) return { phase: "error", message: errorText(versions.error, t("update.failed")), manual: true };
        const versionList = versions.value;
        if (!isRecord(versionList) || versionList.status !== "listed") {
          return {
            phase: "manual",
            reason: "refused",
            detail: isRecord(versionList) && typeof versionList.reason === "string" ? versionList.reason : "",
          };
        }
        const installed = typeof versionList.installed === "string" && versionList.installed !== "" ? versionList.installed : PLUGIN_VERSION;
        const candidate = updateCandidateOf(versionList);
        if (candidate === null) return { phase: "current", version: installed };
        const registry = typeof versionList.registry === "string" && versionList.registry !== "" ? versionList.registry : null;
        return { phase: "confirm", current: installed, target: candidate.version, registry };
      }
      if (bundle.update === "git") return { phase: "manual", reason: "git" };
      return { phase: "manual", reason: typeof bundle.source === "string" && bundle.source.startsWith("link:") ? "link" : "unavailable" };
    }

    /** Run DSH's plugin-manager update and keep its outcome in the dialog's terms. */
    async function runSelfUpdate(state) {
      const remote = pluginManagerRemote();
      const t = translate;
      if (remote === null || typeof remote.updateBundle !== "function") {
        return { phase: "error", message: t("update.unavailable"), manual: true };
      }
      const options = state.registry === null || state.registry === undefined ? {} : { registry: state.registry };
      let answer;
      try {
        answer = await remote.updateBundle(SELF_PACKAGE, state.target, options);
      } catch (error) {
        return { phase: "error", message: errorText(error, t("update.failed")), manual: true };
      }
      const result = remoteResult(answer);
      if (!result.ok) return { phase: "error", message: errorText(result.error, t("update.failed")), manual: true };
      const value = result.value;
      const change = isRecord(value) && isRecord(value.result) ? value.result : isRecord(value) ? value : null;
      const application = change !== null && typeof change.application === "string" ? change.application : "";
      if (application === "applied" || application === "restart-required") {
        return {
          phase: "done",
          target: state.target,
          application,
          version: change !== null && typeof change.version === "string" && change.version !== "" ? change.version : state.target,
        };
      }
      return {
        phase: "error",
        message: errorText(change !== null ? change.error : undefined, t("update.failed")),
        manual: true,
      };
    }

    function UpdateIcon({ size = 13 }) {
      return svg(size, undefined, [
        h("path", { key: "a", d: "M12.9 7.6a5 5 0 1 1-1.5-3.5", stroke: "currentColor", strokeWidth: 1.2, strokeLinecap: "round" }),
        h("path", { key: "b", d: "M13.1 2.1v3h-3", stroke: "currentColor", strokeWidth: 1.2, strokeLinecap: "round", strokeLinejoin: "round" }),
      ]);
    }

    function UpdateManualCommands({ t }) {
      const [copied, setCopied] = React.useState(false);
      const commands = selfUpdateManualCommands();
      const copy = () => {
        try {
          const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard;
          if (clipboard !== undefined && clipboard !== null && typeof clipboard.writeText === "function") {
            Promise.resolve(clipboard.writeText(commands)).then(
              () => setCopied(true),
              () => setCopied(false)
            );
          }
        } catch (_unavailable) {
          /* clipboard access is best-effort */
        }
      };
      return h(
        React.Fragment,
        null,
        h("pre", { className: "dsov-updCode" }, commands),
        h(
          "div",
          { className: "dsov-updRow" },
          h("button", { type: "button", className: "dsov-updSecondary dsov-updSmall", onClick: copy }, copied ? t("update.copied") : t("update.copy")),
          h("a", { className: "dsov-updLink", href: RELEASES_URL, target: "_blank", rel: "noreferrer" }, t("update.release"))
        ),
        h("p", { className: "dsov-updNote" }, t("update.manualNote"))
      );
    }

    function SelfUpdateDialog({ t, state, onClose, onConfirm }) {
      React.useEffect(() => {
        if (typeof document === "undefined" || typeof document.addEventListener !== "function") return undefined;
        const onKey = (event) => {
          if (event.key === "Escape" && state.phase !== "running") onClose();
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
      }, [state.phase, onClose]);
      let title = t("update.title");
      let body = null;
      let footer = null;
      const closeButton = h("button", { type: "button", className: "dsov-updSecondary", onClick: onClose }, t("update.close"));
      if (state.phase === "checking") {
        title = t("update.checkingTitle");
        body = h(
          "div",
          { className: "dsov-updProgress" },
          h("span", { className: "dsov-updSpinner", "aria-hidden": "true" }),
          h("span", null, t("update.checking"))
        );
        footer = closeButton;
      } else if (state.phase === "confirm") {
        title = t("update.confirmTitle", { version: bareVersion(state.target) });
        body = h(
          React.Fragment,
          null,
          h("p", { className: "dsov-updText" }, t("update.confirmText", { current: bareVersion(state.current), version: bareVersion(state.target) })),
          h(
            "div",
            { className: "dsov-updVersions" },
            h("span", null, displayVersion(state.current)),
            h("span", { className: "dsov-updArrow", "aria-hidden": "true" }, "→"),
            h("span", { className: "dsov-updTarget" }, displayVersion(state.target))
          )
        );
        footer = h(
          React.Fragment,
          null,
          h("button", { type: "button", className: "dsov-updSecondary", onClick: onClose }, t("update.cancel")),
          h("button", { type: "button", className: "dsov-updPrimary", onClick: () => onConfirm(state) }, t("update.confirmAction"))
        );
      } else if (state.phase === "running") {
        title = t("update.running", { version: bareVersion(state.target) });
        body = h(
          "div",
          { className: "dsov-updProgress" },
          h("span", { className: "dsov-updSpinner", "aria-hidden": "true" }),
          h("span", null, t("update.runningHint"))
        );
      } else if (state.phase === "done") {
        body = h(
          "p",
          { className: "dsov-updOk" },
          t(state.application === "restart-required" ? "update.doneRestart" : "update.doneApplied", { version: bareVersion(state.version ?? state.target) })
        );
        footer = closeButton;
      } else if (state.phase === "current") {
        title = t("update.checkingTitle");
        body = h("p", { className: "dsov-updText" }, t("update.latest", { version: bareVersion(state.version ?? PLUGIN_VERSION) }));
        footer = closeButton;
      } else if (state.phase === "manual") {
        title = t("update.manualTitle");
        body = h(
          React.Fragment,
          null,
          h(
            "p",
            { className: "dsov-updText" },
            t(state.reason === "link" ? "update.manualLink" : state.reason === "git" ? "update.manualGit" : "update.manualUnavailable")
          ),
          h(UpdateManualCommands, { t })
        );
        footer = closeButton;
      } else {
        title = t("update.failed");
        body = h(
          React.Fragment,
          null,
          h("p", { className: "dsov-updErr" }, state.message || t("update.failed")),
          state.manual === false ? null : h(UpdateManualCommands, { t })
        );
        footer = closeButton;
      }
      return renderOverlay(
        h(
          "div",
          {
            className: "dsov-updOverlay",
            onMouseDown: (event) => {
              if (event.target === event.currentTarget && state.phase !== "running") onClose();
            },
          },
          h(
            "div",
            { className: `dsov-updCard dsov-updCard-${state.phase}`, role: "dialog", "aria-modal": "true", "aria-label": title },
            h(
              "div",
              { className: "dsov-updTitle" },
              h(UpdateIcon, { size: 14 }),
              h("span", null, title),
              h(
                "button",
                { type: "button", className: "dsov-updClose", "aria-label": t("update.close"), title: t("update.close"), onClick: onClose },
                "×"
              )
            ),
            body,
            footer === null ? null : h("div", { className: "dsov-updFoot" }, footer)
          )
        )
      );
    }

    /**
     * One "update" affordance with its own dialog. `variant: "detail"` renders inside a plugin
     * detail page's head actions; `"pill"` is the compact capsule used on the overview toolbar
     * and the settings version row. A null version hides the button until a release is known.
     */
    function SelfUpdateButton(props) {
      const t = typeof props.t === "function" ? props.t : translate;
      const tag = useLatestVersion();
      const [dialog, setDialog] = React.useState(null);
      const runId = React.useRef(0);
      React.useEffect(
        () => () => {
          runId.current += 1;
        },
        []
      );
      const open = () => {
        const id = runId.current + 1;
        runId.current = id;
        setDialog({ phase: "checking" });
        inspectSelfUpdate().then(
          (next) => {
            if (runId.current === id) setDialog(next);
          },
          (error) => {
            if (runId.current === id) setDialog({ phase: "error", message: errorText(error, t("update.failed")), manual: true });
          }
        );
      };
      const close = () => {
        runId.current += 1;
        setDialog(null);
      };
      const confirm = (state) => {
        const id = runId.current + 1;
        runId.current = id;
        setDialog({ phase: "running", target: state.target });
        runSelfUpdate(state).then(
          (next) => {
            if (next.phase === "done" && next.application === "applied" && typeof window !== "undefined" && typeof window.setTimeout === "function") {
              window.setTimeout(() => {
                try {
                  window.location.reload();
                } catch (_cannotReload) {
                  /* the new version is already installed; a manual refresh finishes applying it */
                }
              }, 1200);
            }
            if (runId.current === id) setDialog(next);
          },
          (error) => {
            if (runId.current === id) setDialog({ phase: "error", message: errorText(error, t("update.failed")), manual: true });
          }
        );
      };
      if (tag === null && dialog === null) return null;
      const title = tag === null ? t("update.action") : t("update.tip", { version: displayVersion(tag) });
      const button =
        props.variant === "detail"
          ? h(
              "button",
              { type: "button", className: "dsov-headAction", title, "aria-label": title, onClick: open },
              h(UpdateIcon, { size: 12 }),
              h("span", null, t("update.action"))
            )
          : h(
              "button",
              { type: "button", className: "dsov-updPill", title, "aria-label": title, onClick: open },
              h(UpdateIcon, { size: 12 }),
              h("span", null, t("update.action")),
              tag === null ? null : h("span", { className: "dsov-updVer" }, `↑ ${displayVersion(tag)}`)
            );
      return h(
        React.Fragment,
        null,
        button,
        dialog === null ? null : h(SelfUpdateDialog, { t, state: dialog, onClose: close, onConfirm: confirm })
      );
    }

    /**
     * Detail-page head action. DSH's own update button already covers registry and Git packages;
     * this one fills the gap for local/linked installs and offers the manual update steps.
     */
    function SelfUpdateDetailAction(props) {
      const t = typeof props.t === "function" ? props.t : translate;
      const subject = props.subject;
      const related = isOverviewSubject(subject);
      const tag = useLatestVersion();
      const [bundle, setBundle] = React.useState(undefined);
      React.useEffect(() => {
        if (tag === null || !related) return undefined;
        let cancelled = false;
        loadSelfBundle().then(
          (result) => {
            if (cancelled) return;
            setBundle(result.ok ? result.value ?? null : null);
          },
          () => {
            if (!cancelled) setBundle(null);
          }
        );
        return () => {
          cancelled = true;
        };
      }, [tag, related]);
      if (tag === null || !related || bundle === undefined) return null;
      /* The detail page's own update control covers packages DSH can update itself. */
      if (isRecord(subject) && subject.kind === "bundle" && isRecord(bundle) && (bundle.update === "registry" || bundle.update === "git")) return null;
      return h(SelfUpdateButton, { t, variant: "detail" });
    }

    /* The plugin-manager renders every detail.badge entry on every page; only answer for ours. */
    function isOverviewSubject(subject) {
      if (!isRecord(subject)) return false;
      if (subject.kind === "item") return typeof subject.id === "string" && subject.id.indexOf("conversation-overview") !== -1;
      if (subject.kind === "row") {
        const row = isRecord(subject.row) ? subject.row : null;
        const pkg = isRecord(subject.pkg) ? subject.pkg : null;
        return (row !== null && String(row.rowId ?? "").indexOf("conversation-overview") !== -1) || (pkg !== null && String(pkg.name ?? "").indexOf("conversation-overview") !== -1);
      }
      if (subject.kind === "bundle") {
        const pkg = isRecord(subject.pkg) ? subject.pkg : null;
        return pkg !== null && String(pkg.name ?? "").indexOf("conversation-overview") !== -1;
      }
      return false;
    }

    function NewVersionBadge({ subject }) {
      const tag = useLatestVersion();
      if (tag === null || !isOverviewSubject(subject)) return null;
      return h(
        "a",
        {
          className: "dsov-newVer",
          href: latestStore.via === "tags" ? TAGS_URL : `${RELEASES_URL}/tag/${encodeURIComponent(tag)}`,
          target: "_blank",
          rel: "noreferrer",
          title: translate("settings.latestTitle"),
        },
        `${translate("settings.latestBadge")} ${displayVersion(tag)}`
      );
    }

    function VersionRow({ t }) {
      const tag = useLatestVersion();
      return h(
        "div",
        { className: "dsov-set-ver" },
        tag !== null
          ? h(
              "a",
              {
                className: "dsov-newVer",
                href: latestStore.via === "tags" ? TAGS_URL : `${RELEASES_URL}/tag/${encodeURIComponent(tag)}`,
                target: "_blank",
                rel: "noreferrer",
                title: t("settings.latestTitle"),
              },
              `${t("settings.latestBadge")} ${displayVersion(tag)}`
            )
          : null,
        tag !== null ? h(SelfUpdateButton, { t, variant: "pill" }) : null,
        h("span", null, `${t("settings.currentVersion")} v${PLUGIN_VERSION}`)
      );
    }
    const PLACEMENTS = ["conversation", "sidebar", "both"];
    const TIME_MODES = ["clock", "elapsed"];
    const CONFIG_FIELDS = ["showProgress", "showArtifacts", "showReferences", "showStats", "timeMode", "stepAnchors", "placement", "sectionFullHeight", "todoPrompt", "todoPromptTemplate", "quickNav", "quickNavLink", "vikingPreview", "vikingUrl", "vikingAccount", "vikingUser", "conclusionTab"];
    const VIKING_TAB_ID = "dsh-conversation-overview/viking";
    const VIKING_TAB_KIND = "viking-memory";
    const VIKING_ADDRESS_PREFIX = "dsh-resource://viking-memory/";
    const CONTEXT_TAB_ID = "dsh-conversation-overview/context";
    const CONTEXT_TAB_KIND = "overview-context";
    const VIKING_DEFAULTS = {
      vikingUrl: "http://127.0.0.1:1933",
      vikingAccount: "",
      vikingUser: "",
    };

    /* ------------------------------------------------------------------ */
    /* Dictionaries                                                        */
    /* ------------------------------------------------------------------ */

    const zh = {
      "view.tab": "概览",
      "panel.title": "概览",
      "guide.title": "对话概览",
      "guide.description": "进展、产物与引用",
      "section.progress": "进展",
      "section.artifacts": "产物",
      "section.references": "引用",
      "progress.empty": "生成任务/待办后将在此展示进展",
      "progress.emptyTurn": "本轮未创建任务计划",
      "progress.recentSteps": "本轮关键步骤（最近 6 条）",
      "step.compact": "上下文压缩",
      "step.approvalApproved": "已批准",
      "step.approvalPending": "待审批",
      "step.approvalGated": "含审批",
      "step.approvalDenied": "已拒绝",
      "step.approval": "用户审批",
      "progress.allSteps": "本轮关键步骤（全部）",
      "progress.showEarlierSteps": "显示更早的步骤",
      "progress.moreStepsCount": "还有 {n} 条",
      "progress.hideEarlierSteps": "收起早期步骤",
      "team.phase.provisioning": "创建中",
      "team.phase.active": "运行中",
      "team.phase.inactive": "空闲",
      "team.phase.failed": "失败",
      "team.blocked": "阻塞 {n}",
      "progress.expandTeam": "展开团队详情",
      "progress.collapseTeam": "收起团队详情",
      "progress.todoHint": "双击将该步骤的重执行提示词填入对话框",
      "progress.todoInserted": "已填入对话框",
      "progress.todoCopied": "未找到对话框，提示词已复制到剪贴板",
      "progress.todoFailed": "填入失败，请重试",
      "progress.waiting": "等待确认",
      "progress.live": "进行中",
      "progress.liveThinking": "正在生成…",
      "progress.liveElapsed": "已 {v}",
      "progress.liveElapsedTitle": "当前步骤已用时；没有执行中的步骤时为本轮用时",
      "progress.counts": "{completed}/{total} 已完成",
      "progress.meterTitle": "{completed}/{total} 已完成 · {running} 进行中 · {pending} 待处理",
      "progress.leftover": "{running} 进行中 · {pending} 待处理",
      "progress.staleHint": "待办状态取自执行方的最后一次更新；本轮结束时仍有未完成项",
      "artifacts.empty": "本次对话产出与修改的文件将在此展示",
      "artifacts.viewAll": "查看所有改动",
      "settings.summary": "控制概览的板块与显示位置",
      "settings.nav": "概览",
      "settings.pageTitle": "对话概览（dsh-conversation-overview）",
      "settings.sections": "板块显示",
      "settings.showProgress": "进展（任务与待办）",
      "settings.showArtifacts": "产物（本次对话产出与修改）",
      "settings.showReferences": "引用（上下文、记忆等）",
      "settings.showStats": "统计（用时、执行次数等）",
      "settings.timeMode": "时间显示",
      "settings.stepAnchors": "里程碑步骤置顶",
      "settings.stepAnchorsNote": "开启后，上下文压缩、用户审批与失败的工具调用固定在关键步骤顶部，不被最近窗口挤出；默认关闭，随窗口滚动。",
      "settings.timeMode.clock": "时间点",
      "settings.timeMode.elapsed": "本轮计时",
      "settings.timeModeNote": "「本轮计时」以本轮任务开始为 0s 起点，显示相对用时；悬停时间可查看对应的具体时间点。",
      "settings.currentVersion": "当前版本",
      "settings.latestBadge": "新版本",
      "settings.latestTitle": "在 GitHub 查看最新版本",
      "update.title": "更新对话概览",
      "update.action": "更新",
      "update.tip": "新版本 {version} 可用，点击更新",
      "update.checkingTitle": "检查更新",
      "update.checking": "正在检查更新…",
      "update.confirmTitle": "发现新版本 v{version}",
      "update.confirmText": "当前 v{current}，将更新到 v{version}。更新期间插件会暂时停用并重新加载，完成后页面会自动刷新；若新版本改动了宿主端，仍需重启 dsh。",
      "update.cancel": "取消",
      "update.confirmAction": "立即更新",
      "update.running": "正在更新到 v{version}…",
      "update.runningHint": "请稍候，插件可能会短暂消失。",
      "update.doneApplied": "已更新到 v{version}，页面即将刷新。",
      "update.doneRestart": "已安装 v{version}，请重启 dsh 后生效。",
      "update.close": "关闭",
      "update.failed": "更新失败",
      "update.latest": "已是最新版本（v{version}）。",
      "update.manualTitle": "手动更新",
      "update.manualLink": "当前是本地链接（link:）安装，DSH 无法在线更新。请在终端执行以下命令：",
      "update.manualGit": "当前是 Git 安装，DSH 无法在线更新。请在终端执行以下命令：",
      "update.manualUnavailable": "当前无法通过 DSH 在线更新。请在终端执行以下命令：",
      "update.manualNote": "本地源码不会被修改；执行后重启 dsh。若 profile 不叫 web，请替换 --profile 后的值。",
      "update.copy": "复制命令",
      "update.copied": "已复制",
      "update.release": "查看发布说明",
      "update.unavailable": "当前 DSH 未提供在线更新接口。",
      "settings.feedbackGroup": "反馈",
      "settings.feedback": "问题反馈（GitHub Issues）",
      "settings.fullHeightRow": "分区完整展示（不限高）",
      "settings.fullHeightNote": "关闭时进展/产物/引用各自限制最大高度，超出部分在分区内滚动。",
      "settings.layout": "布局",
      "settings.placement.conversation": "对话标签页",
      "settings.placement.sidebar": "侧边栏",
      "settings.placement.both": "都显示",
      "settings.loading": "正在读取设置…",
      "settings.localNote": "宿主设置通道暂不可用：修改会先保存在本浏览器，并在宿主重启后自动并入插件配置。",
      "settings.localNoteBrief": "（修改暂存于本浏览器，稍后自动并入配置）",
      "settings.hint": "修改会保存到配置文件，概览界面即时生效。",
      "settings.on": "显示",
      "settings.off": "隐藏",
      "settings.quickNav": "快速导航",
      "settings.quickNavRow": "对话轮次导航条",
      "settings.quickNavLinkRow": "导航联动概览",
      "settings.quickNavNote": "对话区右侧的轮次刻度条：悬停预览该轮问答，点击跳转；开启后窄窗口下也保持显示，刻度悬停可见轮次号。",
      "markdown.copy": "复制",
      "markdown.copied": "已复制",
      "markdown.code": "代码",
      "markdown.wrap": "自动换行",
      "markdown.unwrap": "取消换行",
      "markdown.footnotes": "脚注",
      "settings.quickNavLinkNote": "点击导航刻度跳转对话时，已打开的概览同步切换到对应轮次。",
      "settings.interaction": "交互",
      "settings.todoPromptRow": "双击待办",
      "settings.todoPromptOn": "提示词",
      "settings.todoPromptOff": "关闭",
      "settings.todoPromptHint": "查看内置默认模版",
      "settings.todoPromptDefault": "内置默认模版",
      "settings.todoPromptPlaceholder": "双击进展中的待办行，把重执行提示词填入输入框。\n模板留空则使用内置提示词；支持占位符 {index}（步骤序号）与 {content}（步骤内容）。",
      "settings.placementRow": "概览显示位置",
      "settings.placementNote": "对话下方＝在对话里显示一块概览卡片；右侧边栏＝在右边栏单独开一页；两处＝同时显示，内容一致。",
      "settings.viking": "OpenViking 记忆预览",
      "settings.vikingEnable": "启用记忆预览",
      "settings.vikingUrl": "服务地址",
      "settings.vikingAccount": "账号",
      "settings.vikingUser": "用户",
      "settings.vikingNote": "引用中的 viking:// 记忆可点击，在侧边栏标签页中预览其 markdown 内容。内容由宿主代理读取，API Key 只留在本机（~/.openviking/ovcli.conf）。",
      "settings.vikingOffNote": "已关闭：引用中的 viking:// 记忆不再可点击预览。",
      "viking.loading": "正在加载记忆内容…",
      "viking.error": "无法加载记忆内容",
      "viking.retry": "重试",
      "viking.badAddress": "无效的记忆地址",
      "viking.preview": "预览",
      "viking.source": "源码",
      "viking.dirEmpty": "此目录为空",
      "viking.field.scenarios": "使用场景",
      "viking.field.keywords": "关键词",
      "viking.field.source": "来源",
      "reference.sort.time": "时间",
      "reference.sort.count": "轮次",
      "reference.sort.hits": "次数",
      "reference.sort.time.title": "按最近引用排序",
      "reference.sort.count.title": "按出现的轮次数排序",
      "reference.sort.hits.title": "按本轮出现次数排序",
      "reference.sort.cancel": "点击取消排序",
      "reference.previewHint": "点击预览注入的内容快照",
      "scope.label": "概览范围",
      "scope.latest": "最新一轮",
      "scope.all": "全部轮次",
      "scope.turn": "第 {n} 轮",
      "viking.revealTitle": "在系统文件管理器中打开所在目录",
      "viking.revealHint": "打开目录",
      "viking.revealFailed": "打开目录失败",
      "viking.revealRestart": "宿主路由未就绪，请重启 DSH 后重试",
      "viking.proxyRestart": "记忆服务代理未就绪，请重启 DSH 后重试",
      "artifact.conclusion": "结论",
      "artifact.conclusionTurn": "第 {n} 轮结论",
      "artifact.conclusionChars": "{n} 字",
      "artifact.conclusionHint": "本轮结论文档，点击在新标签中打开",
      "context.subtitleConclusion": "本轮结论 · Markdown 文档",
      "settings.conclusionTabRow": "本轮结束后自动打开结论",
      "settings.conclusionTabOn": "新标签页",
      "settings.conclusionTabOff": "关闭",
      "settings.conclusionTabNote": "一轮对话结束时，把最终答复作为 Markdown 文档自动开在新标签里；之后仍可在「产物」里点开。",
      "settings.conclusionTabOffNote": "不自动打开标签；本轮结论仍会出现在「产物」里，点一下即可查看。",
      "viking.eventMemory": "记忆",
      "viking.prefMemory": "偏好",
      "viking.entityMemory": "实体",
      "viking.sessionMemory": "会话记忆",
      "viking.genericMemory": "记忆",
      "viking.revealed": "已在系统中打开",
      "context.tab": "上下文预览",
      "context.subtitle": "注入内容快照",
      "context.subtitlePlan": "计划内容快照",
      "context.unavailable": "内容快照不可用（页面刷新后需回到对应会话重新加载）",
      "skill.revealTitle": "在系统中打开技能 {name} 的目录",
      "skill.revealFailed": "打开技能目录失败",
      "skill.revealPending": "正在打开目录…",
      "references.empty": "对话引用的上下文、记忆等将在此展示",
      "references.onlyCommon": "当前视图的引用均为跨轮常见项，已被过滤",
      "reference.hideCommon": "过滤常见",
      "stats.duration": "用时 {v}",
      "stats.duration.title": "本轮用时（首末事件间隔）",
      "stats.duration.timeline": "点击打开时间轴，按时间点回看进展 / 产物 / 引用",
      "timeline.live": "最新",
      "timeline.reset": "回到最新",
      "timeline.prevTurn": "上一轮",
      "timeline.prevTurnTitle": "切换到第 {n} 轮，时间轴保持打开",
      "timeline.close": "关闭时间轴",
      "stats.tools": "工具 {n}",
      "stats.tools.title": "工具调用次数",
      "stats.commands": "命令 {n}",
      "stats.commands.title": "命令执行次数",
      "stats.files": "文件 {n}",
      "stats.files.title": "修改文件数",
      "stats.errors": "失败 {n}",
      "stats.errors.title": "失败的工具调用次数",
      "stats.errors.popTitle": "点击查看失败详情",
      "stats.errors.list": "失败详情（{n}）",
      "stats.errors.truncated": "仅列出步骤窗口内的失败",
      "stats.errors.close": "关闭",
      "stats.more": "更多",
      "stats.more.title": "本轮统计：步数、模型、用时与 Token 用量",
      "stats.more.head": "本轮统计",
      "stats.more.headAll": "会话统计",
      "stats.more.turn": "第 {n} 轮",
      "stats.more.allTurns": "全部轮次",
      "stats.more.turns": "轮数",
      "stats.more.turnsValue": "{n} 轮",
      "stats.more.turnsHint": "轮数：至少有一个已结束步（step/end）的轮次数。",
      "stats.more.steps": "步数",
      "stats.more.stepsValue": "{n} 步",
      "stats.more.stepsHint": "步数：该轮 step/end 事件数，与宿主统计中的「步」一致。",
      "stats.more.model": "模型",
      "stats.more.modelHint": "模型：该轮 assistant/message 上报的提供方/模型，按首次出现顺序去重。",
      "stats.more.unknown": "—",
      "stats.more.firstToken": "本轮首字延迟",
      "stats.more.firstTokenHint": "本轮首字延迟：本轮第一个 step/start → 本轮第一个输出 token（文本、推理或工具调用）的时间，包含请求组装与排队。",
      "stats.more.llmTime": "模型用时",
      "stats.more.llmTimeHint": "模型用时：各步 step/start → assistant/message 的累计时长；未落定消息的步不计。",
      "stats.more.toolTime": "工具用时",
      "stats.more.toolTimeHint": "工具用时：tool/call → tool/result 按 callId 配对后的累计时长。",
      "stats.more.ttft": "首 token 平均",
      "stats.more.ttftHint": "首 token 平均：各步 step/start → 该步第一个输出 token（文本、推理或工具调用）的平均等待，只计有首 token 的步，与宿主同口径。",
      "stats.more.speed": "输出速度",
      "stats.more.speedValue": "{v} tok/s",
      "stats.more.speedHint": "输出速度：首 token → 消息落定期间，输出 token ÷ 解码时长。",
      "stats.more.tokens": "Token 用量",
      "stats.more.tokenTotal": "总量",
      "stats.more.tokenValue": "{count} tok",
      "stats.more.tokensHint": "Token 用量：提供方上报的 usage 累计；总量 = 未缓存输入 + 缓存读取 + 缓存写入 + 输出。",
      "stats.more.cacheHit": "缓存命中",
      "stats.more.cacheHitHint": "缓存命中：缓存读取 ÷（未缓存输入 + 缓存读取 + 缓存写入）。",
      "stats.more.input": "未缓存输入",
      "stats.more.inputHint": "未缓存输入：每次请求中未被缓存命中的 prompt token。",
      "stats.more.cacheRead": "缓存读取",
      "stats.more.cacheReadHint": "缓存读取：命中前缀缓存、按缓存价计费的 prompt token。",
      "stats.more.cacheWrite": "缓存写入",
      "stats.more.cacheWriteHint": "缓存写入：写入缓存的 prompt token，部分提供方不上报。",
      "stats.more.output": "输出",
      "stats.more.outputHint": "输出：模型生成的 completion token，含推理。",
      "stats.more.reasoning": "其中推理",
      "stats.more.reasoningHint": "推理：输出 token 中属于推理过程的部分，部分提供方不上报。",
      "stats.more.close": "关闭统计",
      "reference.types": "类型",
      "reference.types.title": "按类型筛选",
      "reference.types.all": "全部类型",
      "reference.types.remove": "移除该类型筛选",
      "reference.hideCommon.title": "隐藏几乎每轮都出现的资源（如每轮默认注入的记忆），只显示各轮独有的引用",
      "todo.pending": "待办",
      "todo.in_progress": "进行中",
      "todo.completed": "已完成",
      "goal.active": "进行中",
      "goal.paused": "已暂停",
      "goal.blocked": "受阻",
      "goal.complete": "已完成",
      "goal.mode": "目标模式",
      "goal.modeTip": "会话级目标：每轮结束后自动续跑，直到目标达成、受阻、暂停或到达轮次上限",
      "goal.modeLine": "每轮结束后自动续跑，直到达成、受阻、暂停或到达轮次上限",
      "goal.rounds": "自动续跑 {n} / 上限 {max} 轮",
      "goal.roundsNoLimit": "已自动续跑 {n} 轮",
      "goal.done": "目标已达成",
      "goal.pausedLine": "目标已暂停，恢复后继续自动续跑",
      "goal.blockedReason": "受阻原因：{reason}",
      "artifact.presented": "交付",
      "artifact.plan": "计划",
      "artifact.memory": "记忆",
      "artifact.change": "变更",
      "artifact.changeHint": "Git 快照记录的改动，包含尚未纳入 Git 的新文件；点击查看对比",
      "artifact.menu.reveal": "在上层文件夹中显示",
      "artifact.menu.openWith": "打开方式",
      "artifact.menu.loading": "正在读取可用应用…",
      "artifact.menu.unavailable": "当前部署不支持系统打开",
      "artifact.menu.noApps": "未找到关联应用",
      "artifact.menu.default": "默认",
      "artifact.menu.revealError": "无法在上层文件夹中显示，请重试",
      "artifact.menu.openError": "无法用该应用打开，请重试",
      "artifact.produced": "生成",
      "artifact.binary": "二进制",
      "reference.kind.context": "上下文",
      "reference.kind.memory": "记忆",
      "reference.kind.skill": "技能",
      "reference.kind.file": "文件",
      "reference.kind.session": "会话",
      "reference.form.instructions": "注入",
      "reference.form.catalog": "目录",
      "reference.form.snapshot": "快照",
      "reference.form.notice": "通知",
      "reference.form.relay": "转发",
      "reference.form.recall": "召回",
      "reference.producer.runtimeContext": "运行时上下文",
      "reference.producer.skillCatalog": "技能目录",
      "reference.producer.agentInstructions": "Agent 指令",
      "reference.more": "+{n} 条",
      "reference.times": "×{n}",
      "reference.turns": "{n} 轮",
      "reference.turnsTitle": "出现在 {turns} 轮对话中，共 {times} 次",
      "reference.timesTitle": "本轮出现 {times} 次",
      "action.openInSidebar": "在侧边栏打开",
      "state.loadingHistory": "正在载入更早的记录…",
      "state.reloadHistory": "重新加载",
      "state.loadingStalled": "更早的记录未能载入",
      "state.reloadHistory.title": "重新开始载入更早的记录",
      "intro.newTurn": "第 {n} 轮对话开始",
      "progress.stepPurpose": "作用",
      "progress.waitEnded": "等待已结束",
      "progress.waitTimeout": "等待已超时",
      "progress.agentCount": "{n} 个智能体",
      "progress.waitingSubagents": "等待 {n} 个子代理",
      "progress.waitingAgents": "等待子代理",
      "progress.listingAgents": "查询智能体",
      "progress.expandCalls": "展开查看各次调用",
      "progress.collapseCalls": "收起各次调用",
      "subagent.mode.oneShot": "一次性",
      "subagent.mode.continuable": "可继续",
      "subagent.mode.external": "外部",
      "subagent.mode.unknown": "未知",
      "progress.stepCommand": "命令 / 参数",
      "progress.stepResult": "输出",
      "progress.stepError": "错误",
      "progress.stepDuration": "耗时 {v}",
      "progress.stepChars": "{n} 字符",
      "progress.stepTruncated": "输出较长，仅显示前段",
      "progress.stepSkipped": "输出过大，未保留内容",
      "progress.expandStep": "展开查看命令与输出",
      "progress.collapseStep": "收起命令与输出",
      "role.main": "主代理",
      "role.subagent": "子代理",
      "role.children": "子代理 {n}",
      "role.childrenToggle": "展开/收起本会话的子代理",
      "role.switchTitle": "切换到该子代理的概览",
      "role.openParent": "返回主代理",
      "role.openParentHint": "查看主会话",
      "doc.openFile": "在侧边栏打开 {name}",
      "role.openParentTitle": "切换到父会话的概览",
      "role.parentPrefix": "·",
      "state.noSession": "当前没有打开的会话",
      "state.error": "概览渲染失败",
      "planWorkbench.action": "批注并修改",
      "planWorkbench.actionHint": "逐段批注或直接改写计划，提交后请求模型修订；与「要求修改」同级的细粒度方式",
      "planWorkbench.openFailed": "侧边栏不可用，无法打开计划工作台",
      "planWorkbench.tabTitle": "计划工作台",
      "planWorkbench.reviewPending": "待审阅",
      "planWorkbench.reviewClosed": "审阅已结束",
      "planWorkbench.modes": "工作台模式",
      "planWorkbench.modeAnnotate": "批注",
      "planWorkbench.modeEdit": "改写",
      "planWorkbench.openOriginal": "打开原计划",
      "planWorkbench.open": "计划操作",
      "planWorkbench.whole": "整体意见",
      "planWorkbench.preface": "开头",
      "planWorkbench.addHere": "在此处批注",
      "planWorkbench.addAria": "在「{heading}」处批注",
      "planWorkbench.commentPlaceholder": "这一节要怎么改…",
      "planWorkbench.commentAria": "批注「{heading}」",
      "planWorkbench.save": "保存批注",
      "planWorkbench.cancel": "取消",
      "planWorkbench.remove": "删除批注",
      "planWorkbench.editHint": "直接改写全文；提交时以这份修订稿为准。",
      "planWorkbench.editAria": "编辑计划全文",
      "planWorkbench.editSave": "保存草稿",
      "planWorkbench.editSaved": "草稿已保存",
      "planWorkbench.revert": "恢复原文",
      "planWorkbench.count": "{n} 条批注",
      "planWorkbench.empty": "还没有批注或改写",
      "planWorkbench.submitReview": "提交批注并请求修订",
      "planWorkbench.submitDraft": "带入输入框",
      "planWorkbench.submitComposer": "插入输入框",
      "planWorkbench.submitting": "提交中…",
      "planWorkbench.copyFeedback": "复制反馈",
      "planWorkbench.submitted": "已提交，等待模型修订计划",
      "planWorkbench.drafted": "已带入输入框，检查后可发送",
      "planWorkbench.copied": "已复制",
      "planWorkbench.copyFailed": "复制失败，请手动选择文本",
      "planWorkbench.failed": "提交失败",
      "planWorkbench.unavailable": "计划内容不可用（宿主计划页或会话记录缺失），可打开原计划查看。",
      "planWorkbench.untitled": "未命名计划",
      "planWorkbench.menuAnnotate": "批注修改",
      "planWorkbench.menuCopy": "复制计划",
      "planWorkbench.feedbackIntro": "我在计划《{title}》上做了批注，请据此修订计划；若仍处于计划模式，修订后请重新调用 exit_plan_mode 提交，先不要执行。",
      "planWorkbench.feedbackHead": "{n}. 「{heading}」",
      "planWorkbench.feedbackQuote": "原文：{quote}",
      "planWorkbench.feedbackComment": "批注：{comment}",
      "planWorkbench.feedbackEdit": "另外，我直接改写了计划，请以这份修订稿为准（并回应上面的批注）：",
      "planWorkbench.feedbackOutro": "未涉及的部分保持不变。",
    };

    const en = {
      "view.tab": "Overview",
      "panel.title": "Overview",
      "guide.title": "Conversation Overview",
      "guide.description": "Progress, artifacts & references",
      "section.progress": "Progress",
      "section.artifacts": "Artifacts",
      "section.references": "References",
      "progress.empty": "Progress appears here once tasks or todos are generated",
      "progress.emptyTurn": "No task plan was created in this turn",
      "progress.recentSteps": "Key steps in this turn (latest 6)",
      "step.compact": "Context compaction",
      "step.approvalApproved": "Approved",
      "step.approvalPending": "Awaiting approval",
      "step.approvalGated": "Approval",
      "step.approvalDenied": "Denied",
      "step.approval": "User approval",
      "progress.allSteps": "Key steps in this turn (all)",
      "progress.showEarlierSteps": "Show earlier steps",
      "progress.moreStepsCount": "{n} more steps",
      "progress.hideEarlierSteps": "Hide earlier steps",
      "progress.expandTeam": "Expand team details",
      "progress.collapseTeam": "Collapse team details",
      "progress.todoHint": "Double-click to fill the composer with a re-run prompt for this step",
      "progress.todoInserted": "Added to the composer",
      "progress.todoCopied": "Composer not found — prompt copied to the clipboard",
      "progress.todoFailed": "Could not fill the composer, try again",
      "progress.waiting": "Waiting for confirmation",
      "progress.live": "Live",
      "progress.liveThinking": "Generating…",
      "progress.liveElapsed": "{v} in",
      "progress.liveElapsedTitle": "Elapsed for the current step; for this turn while no step is running",
      "team.phase.provisioning": "Provisioning",
      "team.phase.active": "Active",
      "team.phase.inactive": "Inactive",
      "team.phase.failed": "Failed",
      "team.blocked": "Blocked {n}",
      "progress.counts": "{completed} of {total} completed",
      "progress.meterTitle": "{completed} of {total} completed · {running} in progress · {pending} pending",
      "progress.leftover": "{running} in progress · {pending} pending",
      "progress.staleHint": "Todo state follows the agent's last update; items were still open when the turn ended",
      "artifacts.empty": "Files produced or changed in this conversation appear here",
      "artifacts.viewAll": "Review all changes",
      "settings.summary": "Control the overview sections and where they appear",
      "settings.nav": "Overview",
      "settings.pageTitle": "Conversation Overview (dsh-conversation-overview)",
      "settings.sections": "Sections",
      "settings.showProgress": "Progress (tasks and todos)",
      "settings.showArtifacts": "Artifacts (files produced or changed)",
      "settings.showReferences": "References (context, memories)",
      "settings.showStats": "Stats (duration, tool calls, …)",
      "settings.timeMode": "Time display",
      "settings.stepAnchors": "Pin milestone steps",
      "settings.stepAnchorsNote": "When on, context compaction, user approvals, and failed tool calls stay pinned above the latest-steps window instead of scrolling out. Off by default.",
      "settings.timeMode.clock": "Clock time",
      "settings.timeMode.elapsed": "Turn elapsed",
      "settings.timeModeNote": "'Turn elapsed' counts from 0s at the start of the turn; hover a time to see its clock value.",
      "settings.currentVersion": "Current version",
      "settings.latestBadge": "New version",
      "settings.latestTitle": "View the latest release on GitHub",
      "update.title": "Update Conversation Overview",
      "update.action": "Update",
      "update.tip": "Version {version} is available — click to update",
      "update.checkingTitle": "Check for updates",
      "update.checking": "Checking for updates…",
      "update.confirmTitle": "Version v{version} is available",
      "update.confirmText": "You are on v{current}. Update to v{version}? The plugin briefly stops and reloads, and the page refreshes when it finishes. Restart dsh too if the release changed the host side.",
      "update.cancel": "Cancel",
      "update.confirmAction": "Update now",
      "update.running": "Updating to v{version}…",
      "update.runningHint": "Please wait; the plugin may disappear briefly.",
      "update.doneApplied": "Updated to v{version}. The page will refresh.",
      "update.doneRestart": "Installed v{version}. Restart dsh to apply it.",
      "update.close": "Close",
      "update.failed": "Update failed",
      "update.latest": "You are on the latest version (v{version}).",
      "update.manualTitle": "Update manually",
      "update.manualLink": "This plugin is installed from a local link, so DSH cannot update it online. Run these commands in a terminal:",
      "update.manualGit": "This plugin is installed from Git, so DSH cannot update it online. Run these commands in a terminal:",
      "update.manualUnavailable": "DSH cannot update this plugin online here. Run these commands in a terminal:",
      "update.manualNote": "Your local sources are not modified. Restart dsh afterwards; replace web when your profile has another name.",
      "update.copy": "Copy commands",
      "update.copied": "Copied",
      "update.release": "Release notes",
      "update.unavailable": "This DSH does not expose online plugin updates.",
      "settings.feedbackGroup": "Feedback",
      "settings.feedback": "Report an issue (GitHub Issues)",
      "settings.fullHeightRow": "Show sections in full (no max height)",
      "settings.fullHeightNote": "When off, Progress/Artifacts/References cap their height and scroll inside each section.",
      "settings.layout": "Layout",
      "settings.placement.conversation": "Conversation tab",
      "settings.placement.sidebar": "Sidebar",
      "settings.placement.both": "Both",
      "settings.loading": "Loading settings…",
      "settings.localNote": "The host settings channel is unavailable: changes are stored in this browser and merge into the plugin configuration after a host restart.",
      "settings.localNoteBrief": "(stored in this browser until the host channel returns)",
      "settings.hint": "Changes are saved to the profile configuration and apply immediately.",
      "settings.on": "Show",
      "settings.off": "Hide",
      "settings.quickNav": "Quick navigation",
      "settings.quickNavRow": "Conversation turn rail",
      "settings.quickNavLinkRow": "Link rail with overview",
      "settings.quickNavNote": "The turn rail on the right edge of the chat: hover for a turn preview, click to jump. When enabled it stays visible in narrow windows too, and ticks show their turn number on hover.",
      "markdown.copy": "Copy",
      "markdown.copied": "Copied",
      "markdown.code": "Code",
      "markdown.wrap": "Wrap",
      "markdown.unwrap": "No wrap",
      "markdown.footnotes": "Footnotes",
      "settings.quickNavLinkNote": "When you click a rail tick to jump, an open overview switches to that turn as well.",
      "settings.interaction": "Interaction",
      "settings.todoPromptRow": "Double-click todo",
      "settings.todoPromptOn": "Prompt",
      "settings.todoPromptOff": "Off",
      "settings.todoPromptHint": "Show the built-in default template",
      "settings.todoPromptDefault": "Built-in default template",
      "settings.todoPromptPlaceholder": "Double-click a todo row in Progress to fill the rerun prompt into the composer.\nLeave empty for the built-in prompt; placeholders: {index} (step number), {content} (step text).",
      "settings.placementRow": "Show the overview in",
      "settings.placementNote": "Below the conversation = one overview card inside the chat; Right sidebar = its own page in the right sidebar; Both = shown in both places with the same content.",
      "settings.viking": "OpenViking memory preview",
      "settings.vikingEnable": "Enable memory preview",
      "settings.vikingUrl": "Server URL",
      "settings.vikingAccount": "Account",
      "settings.vikingUser": "User",
      "settings.vikingNote": "viking:// memories in References become clickable and preview their markdown in a sidebar tab. The Host proxies the read, so the API key stays on this machine (~/.openviking/ovcli.conf).",
      "settings.vikingOffNote": "Off: viking:// memories in References are no longer clickable.",
      "viking.loading": "Loading memory content…",
      "viking.error": "Could not load the memory content",
      "viking.retry": "Retry",
      "viking.badAddress": "Invalid memory address",
      "viking.preview": "Preview",
      "viking.source": "Source",
      "viking.dirEmpty": "This directory is empty",
      "viking.field.scenarios": "Usage scenarios",
      "viking.field.keywords": "Keywords",
      "viking.field.source": "Source",
      "reference.sort.time": "Time",
      "reference.sort.count": "Turns",
      "reference.sort.hits": "Count",
      "reference.sort.time.title": "Sort by most recently referenced",
      "reference.sort.count.title": "Sort by how many turns mention it",
      "reference.sort.hits.title": "Sort by mentions in this turn",
      "reference.sort.cancel": "Click again to clear",
      "reference.previewHint": "Click to preview the injected content snapshot",
      "scope.label": "Scope",
      "scope.latest": "Latest turn",
      "scope.all": "All turns",
      "scope.turn": "Turn {n}",
      "viking.revealTitle": "Open the containing directory in the system file manager",
      "viking.revealHint": "Open directory",
      "viking.revealFailed": "Could not open the directory",
      "viking.revealRestart": "Host route not ready — restart DSH and try again",
      "viking.proxyRestart": "Memory proxy not ready — restart DSH and try again",
      "artifact.conclusion": "Conclusion",
      "artifact.conclusionTurn": "Turn {n} conclusion",
      "artifact.conclusionChars": "{n} chars",
      "artifact.conclusionHint": "This turn's closing answer as a document — click to open in a tab",
      "context.subtitleConclusion": "Turn conclusion · Markdown document",
      "settings.conclusionTabRow": "Open the conclusion when a turn ends",
      "settings.conclusionTabOn": "New tab",
      "settings.conclusionTabOff": "Off",
      "settings.conclusionTabNote": "When a turn finishes, its closing answer opens as a Markdown tab; it also stays one click away in Artifacts.",
      "settings.conclusionTabOffNote": "No tab opens. The turn conclusion still appears in Artifacts, one click away.",
      "viking.eventMemory": "Memory",
      "viking.prefMemory": "Preference",
      "viking.entityMemory": "Entity",
      "viking.sessionMemory": "Session memory",
      "viking.genericMemory": "Memory",
      "viking.revealed": "Opened in the system",
      "context.tab": "Context preview",
      "context.subtitle": "Injected content snapshot",
      "context.subtitlePlan": "Plan snapshot",
      "context.unavailable": "Content snapshot unavailable (return to the session to reload after a page refresh)",
      "skill.revealTitle": "Open the directory of skill {name} in the system",
      "skill.revealFailed": "Could not open the skill directory",
      "skill.revealPending": "Opening the directory…",
      "references.empty": "Context, memories and other references appear here",
      "references.onlyCommon": "Every reference in this view is a cross-turn common item and has been filtered out",
      "reference.hideCommon": "Filter common",
      "stats.duration": "{v} elapsed",
      "stats.duration.title": "Turn duration (first to last event)",
      "stats.duration.timeline": "Open the timeline to review progress, artifacts, and references at any moment",
      "timeline.live": "Live",
      "timeline.reset": "Back to live",
      "timeline.prevTurn": "Previous turn",
      "timeline.prevTurnTitle": "Switch to turn {n} and keep the timeline open",
      "timeline.close": "Close timeline",
      "stats.tools": "{n} tools",
      "stats.tools.title": "Tool calls",
      "stats.commands": "{n} cmds",
      "stats.commands.title": "Command executions",
      "stats.files": "{n} files",
      "stats.files.title": "Files changed",
      "stats.errors": "{n} failed",
      "stats.errors.title": "Failed tool calls",
      "stats.errors.popTitle": "Click for failure details",
      "stats.errors.list": "Failure details ({n})",
      "stats.errors.truncated": "Only failures within the step window are listed",
      "stats.errors.close": "Close",
      "stats.more": "More",
      "stats.more.title": "Turn statistics: steps, model, timings and token usage",
      "stats.more.head": "Turn statistics",
      "stats.more.headAll": "Session statistics",
      "stats.more.turn": "Turn {n}",
      "stats.more.allTurns": "All turns",
      "stats.more.turns": "Turns",
      "stats.more.turnsValue": "{n} turns",
      "stats.more.turnsHint": "Turns: turns with at least one closed step (step/end).",
      "stats.more.steps": "Steps",
      "stats.more.stepsValue": "{n} steps",
      "stats.more.stepsHint": "Steps: step/end events in this scope, the harness's step count.",
      "stats.more.model": "Model",
      "stats.more.modelHint": "Models: provider/model reported by assistant/message, deduplicated in first-seen order.",
      "stats.more.unknown": "—",
      "stats.more.firstToken": "First token",
      "stats.more.firstTokenHint": "Time from this turn's first step/start to its first output token (text, reasoning or tool call), including request assembly and queueing.",
      "stats.more.llmTime": "Model time",
      "stats.more.llmTimeHint": "Summed step/start to assistant/message wall time; steps whose message never settled are not counted.",
      "stats.more.toolTime": "Tool time",
      "stats.more.toolTimeHint": "Summed tool/call to tool/result wall time, paired by callId.",
      "stats.more.ttft": "Avg first token",
      "stats.more.ttftHint": "Average step/start to first output token per step (text, reasoning or tool call), over steps that reported a first token; matches the harness rule.",
      "stats.more.speed": "Output speed",
      "stats.more.speedValue": "{v} tok/s",
      "stats.more.speedHint": "Output tokens divided by decode time from the first token to the assembled message.",
      "stats.more.tokens": "Token usage",
      "stats.more.tokenTotal": "Total",
      "stats.more.tokenValue": "{count} tok",
      "stats.more.tokensHint": "Provider-reported usage; total = uncached input + cache read + cache write + output.",
      "stats.more.cacheHit": "Cache hit",
      "stats.more.cacheHitHint": "Cache read divided by (uncached input + cache read + cache write).",
      "stats.more.input": "Uncached input",
      "stats.more.inputHint": "Prompt tokens that were not served from cache.",
      "stats.more.cacheRead": "Cache read",
      "stats.more.cacheReadHint": "Prompt tokens served from the prefix cache, billed at the cache rate.",
      "stats.more.cacheWrite": "Cache write",
      "stats.more.cacheWriteHint": "Prompt tokens written to cache; not every provider reports them.",
      "stats.more.output": "Output",
      "stats.more.outputHint": "Generated completion tokens, including reasoning.",
      "stats.more.reasoning": "Reasoning",
      "stats.more.reasoningHint": "Output tokens spent on reasoning; not every provider reports them.",
      "stats.more.close": "Close statistics",
      "reference.types": "Types",
      "reference.types.title": "Filter by type",
      "reference.types.all": "All types",
      "reference.types.remove": "Remove this type filter",
      "reference.hideCommon.title": "Hide resources that appear in (almost) every turn — such as the per-turn memory injection — and keep only turn-specific references",
      "todo.pending": "Pending",
      "todo.in_progress": "In progress",
      "todo.completed": "Completed",
      "goal.active": "Active",
      "goal.paused": "Paused",
      "goal.blocked": "Blocked",
      "goal.complete": "Completed",
      "goal.mode": "Goal mode",
      "goal.modeTip": "Session goal: rounds run automatically until the goal completes, blocks, pauses, or spends its round budget",
      "goal.modeLine": "Rounds run automatically until the goal completes, blocks, pauses, or hits the round cap",
      "goal.rounds": "Auto rounds {n} / max {max}",
      "goal.roundsNoLimit": "{n} auto rounds",
      "goal.done": "Goal reached",
      "goal.pausedLine": "Goal paused — resume to continue the auto rounds",
      "goal.blockedReason": "Blocked: {reason}",
      "artifact.presented": "Delivered",
      "artifact.plan": "Plan",
      "artifact.memory": "Memory",
      "artifact.change": "Changed",
      "artifact.changeHint": "Recorded by the Git snapshot, including files Git does not track yet; click to review the comparison",
      "artifact.menu.reveal": "Show in Enclosing Folder",
      "artifact.menu.openWith": "Open With",
      "artifact.menu.loading": "Loading applications…",
      "artifact.menu.unavailable": "System open is unavailable in this deployment",
      "artifact.menu.noApps": "No associated applications found",
      "artifact.menu.default": "Default",
      "artifact.menu.revealError": "Could not reveal the file; try again",
      "artifact.menu.openError": "Could not open with this application; try again",
      "artifact.produced": "Produced",
      "artifact.binary": "binary",
      "reference.kind.context": "Context",
      "reference.kind.memory": "Memory",
      "reference.kind.skill": "Skill",
      "reference.kind.file": "File",
      "reference.kind.session": "Session",
      "reference.form.instructions": "instructions",
      "reference.form.catalog": "catalog",
      "reference.form.snapshot": "snapshot",
      "reference.form.notice": "notice",
      "reference.form.relay": "relay",
      "reference.form.recall": "recall",
      "reference.producer.runtimeContext": "Runtime context",
      "reference.producer.skillCatalog": "Skill catalog",
      "reference.producer.agentInstructions": "Agent instructions",
      "reference.more": "+{n} more",
      "reference.times": "×{n}",
      "reference.turns": "{n} turns",
      "reference.turnsTitle": "Seen in {turns} turns · {times} mentions",
      "reference.timesTitle": "{times} mentions in this turn",
      "action.openInSidebar": "Open in sidebar",
      "state.loadingHistory": "Loading earlier history…",
      "state.reloadHistory": "Reload",
      "state.loadingStalled": "Earlier history could not be loaded",
      "state.reloadHistory.title": "Restart loading earlier history",
      "intro.newTurn": "Turn {n} started",
      "progress.stepPurpose": "Purpose",
      "progress.waitEnded": "Wait ended",
      "progress.waitTimeout": "Wait timed out",
      "progress.agentCount": "{n} agents",
      "progress.waitingSubagents": "Waiting for {n} subagents",
      "progress.waitingAgents": "Waiting for subagents",
      "progress.listingAgents": "List agents",
      "progress.expandCalls": "Show individual calls",
      "progress.collapseCalls": "Hide individual calls",
      "subagent.mode.oneShot": "One-shot",
      "subagent.mode.continuable": "Continuable",
      "subagent.mode.external": "External",
      "subagent.mode.unknown": "Unknown",
      "progress.stepCommand": "Command / args",
      "progress.stepResult": "Output",
      "progress.stepError": "Error",
      "progress.stepDuration": "took {v}",
      "progress.stepChars": "{n} chars",
      "progress.stepTruncated": "long output, showing the head",
      "progress.stepSkipped": "output too large, not kept",
      "progress.expandStep": "Show command and output",
      "progress.collapseStep": "Hide command and output",
      "role.main": "Main agent",
      "role.subagent": "Subagent",
      "role.children": "Subagents {n}",
      "role.childrenToggle": "Show/hide this session's subagents",
      "role.switchTitle": "Switch to this subagent's overview",
      "role.openParent": "Back to main agent",
      "role.openParentHint": "Open main session",
      "doc.openFile": "Open {name} in sidebar",
      "role.openParentTitle": "Switch to the parent session's overview",
      "role.parentPrefix": "·",
      "state.noSession": "No session is open",
      "state.error": "Overview failed to render",
      "planWorkbench.action": "Annotate & revise",
      "planWorkbench.actionHint": "Annotate each section or rewrite the plan, then request the revision; a finer-grained alternative to Request changes",
      "planWorkbench.openFailed": "No sidebar available to open the plan workbench",
      "planWorkbench.tabTitle": "Plan workbench",
      "planWorkbench.reviewPending": "Awaiting review",
      "planWorkbench.reviewClosed": "Review closed",
      "planWorkbench.modes": "Workbench mode",
      "planWorkbench.modeAnnotate": "Annotate",
      "planWorkbench.modeEdit": "Rewrite",
      "planWorkbench.openOriginal": "Open plan",
      "planWorkbench.open": "Plan actions",
      "planWorkbench.whole": "Whole plan",
      "planWorkbench.preface": "Opening",
      "planWorkbench.addHere": "Annotate here",
      "planWorkbench.addAria": "Annotate “{heading}”",
      "planWorkbench.commentPlaceholder": "How should this section change…",
      "planWorkbench.commentAria": "Annotation for “{heading}”",
      "planWorkbench.save": "Save annotation",
      "planWorkbench.cancel": "Cancel",
      "planWorkbench.remove": "Delete annotation",
      "planWorkbench.editHint": "Rewrite the plan directly; submitting sends this revision as the plan.",
      "planWorkbench.editAria": "Edit the plan markdown",
      "planWorkbench.editSave": "Save draft",
      "planWorkbench.editSaved": "Draft saved",
      "planWorkbench.revert": "Revert to original",
      "planWorkbench.count": "{n} annotation(s)",
      "planWorkbench.empty": "No annotations or rewrite yet",
      "planWorkbench.submitReview": "Submit for revision",
      "planWorkbench.submitDraft": "Put in composer",
      "planWorkbench.submitComposer": "Insert into composer",
      "planWorkbench.submitting": "Submitting…",
      "planWorkbench.copyFeedback": "Copy feedback",
      "planWorkbench.submitted": "Submitted; waiting for the revised plan",
      "planWorkbench.drafted": "Put in the composer; review before sending",
      "planWorkbench.copied": "Copied",
      "planWorkbench.copyFailed": "Copy failed; select the text manually",
      "planWorkbench.failed": "Submit failed",
      "planWorkbench.unavailable": "Plan text unavailable (host plan page or session log missing). Open the original plan instead.",
      "planWorkbench.untitled": "Untitled plan",
      "planWorkbench.menuAnnotate": "Annotate",
      "planWorkbench.menuCopy": "Copy plan",
      "planWorkbench.feedbackIntro": "I annotated the plan “{title}”. Please revise the plan accordingly; if still in plan mode, call exit_plan_mode again with the revision and do not start executing yet.",
      "planWorkbench.feedbackHead": "{n}. “{heading}”",
      "planWorkbench.feedbackQuote": "Quote: {quote}",
      "planWorkbench.feedbackComment": "Annotation: {comment}",
      "planWorkbench.feedbackEdit": "I also rewrote the plan directly; treat this revision as the source of truth (and address the annotations above):",
      "planWorkbench.feedbackOutro": "Keep everything else unchanged.",
    };

    /* ------------------------------------------------------------------ */
    /* Runtime handle                                                      */
    /* ------------------------------------------------------------------ */

    let runtime = null; // { ctx, t }

    /* Cordis' context proxy throws for services this entry never injected, and the
       optional ones here are enhancements (desktop actions, session navigation,
       conversation view switching) that must degrade instead of break. `ctx.get()`
       reads a provided service without the inject requirement. */
    function hostService(name) {
      const ctx = runtime === null || runtime === undefined ? null : runtime.ctx;
      if (ctx === null || ctx === undefined || typeof name !== "string" || name === "") return null;
      try {
        if (typeof ctx.get === "function") {
          const service = ctx.get(name);
          if (service !== undefined && service !== null) return service;
        }
      } catch (_notProvided) {
        /* fall through to the proxy read best effort */
      }
      try {
        const service = ctx[name];
        return service === undefined || service === null ? null : service;
      } catch (_notInjected) {
        return null;
      }
    }

    function translate(key, params) {
      const t = runtime && runtime.t;
      return typeof t === "function" ? t(key, params) : key;
    }

    /* ------------------------------------------------------------------ */
    /* Display configuration (host Config -> boot global, live via forms)  */
    /* ------------------------------------------------------------------ */

    function normalizeConfig(raw) {
      const source = typeof raw === "object" && raw !== null && !Array.isArray(raw) ? raw : {};
      const flag = (value) => (typeof value === "boolean" ? value : true);
      const text = (value, fallback) => (typeof value === "string" && value.trim() !== "" ? value.trim() : fallback);
      return {
        showProgress: flag(source.showProgress),
        showArtifacts: flag(source.showArtifacts),
        showReferences: flag(source.showReferences),
        showStats: flag(source.showStats),
        timeMode: TIME_MODES.indexOf(source.timeMode) !== -1 ? source.timeMode : "clock",
        stepAnchors: source.stepAnchors === true,
        placement: PLACEMENTS.indexOf(source.placement) !== -1 ? source.placement : "both",
        sectionFullHeight: source.sectionFullHeight === true,
        todoPrompt: typeof source.todoPrompt === "boolean" ? source.todoPrompt : true,
        todoPromptTemplate: typeof source.todoPromptTemplate === "string" ? source.todoPromptTemplate : "",
        quickNav: typeof source.quickNav === "boolean" ? source.quickNav : true,
        quickNavLink: typeof source.quickNavLink === "boolean" ? source.quickNavLink : true,
        vikingPreview: typeof source.vikingPreview === "boolean" ? source.vikingPreview : true,
        conclusionTab: typeof source.conclusionTab === "boolean" ? source.conclusionTab : true,
        vikingUrl: text(source.vikingUrl, VIKING_DEFAULTS.vikingUrl).replace(/\/+$/, ""),
        vikingAccount: text(source.vikingAccount, VIKING_DEFAULTS.vikingAccount),
        vikingUser: text(source.vikingUser, VIKING_DEFAULTS.vikingUser),
      };
    }

    function readOverlay() {
      try {
        const raw = globalThis.localStorage ? globalThis.localStorage.getItem(OVERLAY_KEY) : null;
        if (typeof raw !== "string" || raw === "") return null;
        const parsed = JSON.parse(raw);
        return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? normalizeConfig(parsed) : null;
      } catch (_unreadable) {
        return null;
      }
    }

    function writeOverlay(value) {
      try {
        if (globalThis.localStorage) globalThis.localStorage.setItem(OVERLAY_KEY, JSON.stringify(value));
      } catch (_unwritable) {
        /* private mode: the edit still applies for this page load */
      }
    }

    function clearOverlay() {
      try {
        if (globalThis.localStorage) globalThis.localStorage.removeItem(OVERLAY_KEY);
      } catch (_unwritable) {
        /* nothing to clear */
      }
    }

    const configStore = {
      boot: normalizeConfig(typeof globalThis !== "undefined" ? globalThis[CONFIG_GLOBAL] : undefined),
      formReady: false,
      formValue: null,
      overlay: null,
      current: null,
      listeners: new Set(),
    };
    configStore.overlay = readOverlay();
    configStore.current = configStore.overlay !== null ? configStore.overlay : configStore.boot;

    function resolveConfigValue() {
      if (configStore.formReady && configStore.formValue !== null) return configStore.formValue;
      if (configStore.overlay !== null) return configStore.overlay;
      return configStore.boot;
    }

    function notifyConfig() {
      const next = resolveConfigValue();
      const prev = configStore.current;
      if (CONFIG_FIELDS.every((field) => next[field] === prev[field])) {
        return;
      }
      configStore.current = next;
      for (const listener of [...configStore.listeners]) listener();
    }

    /** Adopt the Host form value (profile config) as the authoritative source. */
    function setFormConfig(raw) {
      configStore.formReady = true;
      configStore.formValue = normalizeConfig(raw);
      notifyConfig();
    }

    /** Local fallback edit while the Host settings namespace is unavailable. */
    function setOverlayConfig(raw) {
      configStore.overlay = normalizeConfig(raw);
      writeOverlay(configStore.overlay);
      notifyConfig();
    }

    function clearOverlayConfig() {
      if (configStore.overlay === null) return;
      configStore.overlay = null;
      clearOverlay();
      notifyConfig();
    }

    function subscribeConfig(listener) {
      configStore.listeners.add(listener);
      return () => {
        configStore.listeners.delete(listener);
      };
    }

    const readConfig = () => configStore.current;

    function useConfig() {
      return React.useSyncExternalStore(subscribeConfig, readConfig);
    }

    /* ------------------------------------------------------------------ */
    /* Small helpers                                                       */
    /* ------------------------------------------------------------------ */

    function isRecord(value) {
      return typeof value === "object" && value !== null && !Array.isArray(value);
    }

    function pathValue(value) {
      return typeof value === "string" && value.trim().length > 0 ? value : null;
    }

    function basename(path) {
      const at = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
      return at === -1 ? path : path.slice(at + 1);
    }

    function parseArgs(raw) {
      if (typeof raw !== "string" || raw.length === 0) return null;
      try {
        const value = JSON.parse(raw);
        return isRecord(value) ? value : null;
      } catch {
        return null;
      }
    }

    function pad2(value) {
      return String(value).padStart(2, "0");
    }

    /** Compact "since turn start" reading: 0s → 59s → 3m05s → 1h02m. */
    function formatElapsed(ms) {
      const sec = Math.max(0, Math.floor(ms / 1000));
      if (sec < 60) return `${sec}s`;
      const min = Math.floor(sec / 60);
      if (min < 60) return `${min}m${pad2(sec % 60)}s`;
      return `${Math.floor(min / 60)}h${pad2(min % 60)}m`;
    }

    function formatTime(time, mode, base) {
      if (typeof time !== "number" || !Number.isFinite(time) || time <= 0) return "";
      if (mode === "elapsed" && typeof base === "number" && base > 0 && time >= base) return formatElapsed(time - base);
      const date = new Date(time);
      const now = new Date();
      const hm = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
      if (date.toDateString() === now.toDateString()) return hm;
      return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${hm}`;
    }

    function textOf(content) {
      if (!Array.isArray(content)) return "";
      const parts = [];
      for (const block of content) {
        if (isRecord(block) && block.type === "text" && typeof block.text === "string") parts.push(block.text);
      }
      return parts.join("\n");
    }

    /** Closing reply text: the chat renders each text block as its own paragraph with a
        16px gap, so a document reusing the same body must separate them by a blank line. */
    function conclusionTextOf(content) {
      if (!Array.isArray(content)) return "";
      const parts = [];
      for (const block of content) {
        if (!isRecord(block) || block.type !== "text" || typeof block.text !== "string") continue;
        const text = block.text.trim();
        if (text !== "") parts.push(text);
      }
      return parts.join("\n\n");
    }

    function collect(source, member, field) {
      const list = isRecord(source) ? source[member] : null;
      if (!Array.isArray(list)) return [];
      const out = [];
      for (const entry of list) {
        const value = isRecord(entry) && typeof entry[field] === "string" ? entry[field] : null;
        if (value !== null && !out.includes(value)) out.push(value);
      }
      return out;
    }

    /* ------------------------------------------------------------------ */
    /* Mutation paths (mirrors the deliverables package's validated rules) */
    /* ------------------------------------------------------------------ */

    function validEditArgs(args) {
      return (
        typeof args.old_string === "string" &&
        args.old_string.length > 0 &&
        typeof args.new_string === "string" &&
        args.old_string !== args.new_string &&
        (args.replace_all === undefined || typeof args.replace_all === "boolean")
      );
    }

    function editorMutationPath(args) {
      const path = pathValue(args.path);
      if (path === null) return null;
      switch (args.command) {
        case "create":
          return typeof args.file_text === "string" ? path : null;
        case "str_replace":
          return typeof args.old_str === "string" && args.old_str.length > 0 && (args.new_str === undefined || typeof args.new_str === "string") ? path : null;
        case "insert":
          return typeof args.insert_line === "number" && Number.isInteger(args.insert_line) && args.insert_line >= 0 && typeof args.new_str === "string" ? path : null;
        default:
          return null;
      }
    }

    function mutationPath(name, argsRaw) {
      const args = parseArgs(argsRaw);
      if (args === null) return null;
      switch (name) {
        case "write":
          return typeof args.content === "string" ? pathValue(args.file_path) : null;
        case "edit":
          return validEditArgs(args) ? pathValue(args.file_path) : null;
        case "str_replace_editor":
          return editorMutationPath(args);
        default:
          return null;
      }
    }

    /* ------------------------------------------------------------------ */
    /* File addresses (mirrors the chat package's address composition)     */
    /* ------------------------------------------------------------------ */

    const FILE_ADDRESS_PREFIX = "dsh-resource://file/";

    function encodeSegment(segment) {
      return encodeURIComponent(segment).replace(/%3A/gi, ":");
    }

    function encodePath(path) {
      return path.split("/").map(encodeSegment).join("/");
    }

    function sessionFileAddress(sessionId, path) {
      const normalized = path.replace(/\\/g, "/").replace(/^(?:\.\/)+/, "");
      return `${FILE_ADDRESS_PREFIX}session/${encodeSegment(sessionId)}/${encodePath(normalized)}`;
    }

    function isWindowsStylePath(value) {
      return /^[A-Za-z]:[/\\]/.test(value) || value.startsWith("\\\\");
    }

    function isAbsoluteWorkspacePath(path) {
      return path.startsWith("/") || isWindowsStylePath(path);
    }

    function fileAddressFor(sessionId, cwd, path) {
      const normalized = path.replace(/\\/g, "/");
      if (!isAbsoluteWorkspacePath(normalized)) return sessionFileAddress(sessionId, normalized);
      const root = cwd === undefined || cwd === null ? "" : String(cwd).replace(/\\/g, "/").replace(/\/+$/, "");
      if (root !== "" && normalized === root) return sessionFileAddress(sessionId, "");
      if (root !== "" && normalized.startsWith(`${root}/`)) return sessionFileAddress(sessionId, normalized.slice(root.length + 1));
      return sessionFileAddress(sessionId, normalized);
    }

    function sessionCwd(sessionId) {
      const ctx = runtime && runtime.ctx;
      if (!ctx) return undefined;
      try {
        const row = ctx.sessions.list.getSnapshot().byId[sessionId];
        return row ? row.cwd : undefined;
      } catch {
        return undefined;
      }
    }

    function openSessionFile(sessionId, path) {
      const ctx = runtime && runtime.ctx;
      if (!ctx || typeof sessionId !== "string" || typeof path !== "string") return;
      const sidebar = ctx.sidebarRight;
      if (!sidebar || typeof sidebar.openResource !== "function") return;
      try {
        sidebar.openResource(fileAddressFor(sessionId, sessionCwd(sessionId), path));
      } catch {
        /* an unopenable address is a host-side concern; stay inert */
      }
    }

    /* ------------------------------------------------------------------ */
    /* Host desktop file actions (reveal / open with) via the session remote */
    /* ------------------------------------------------------------------ */

    const desktopOpenState = { value: null, inflight: null };
    /* `remote.session` is a cordis ACCESSOR: reading it without a declared inject
       throws ("cannot get property \"remote.session\" without inject"), and the artifact
       file menu reads it during render. Mount it as an optional injected dependency
       once, keep the resolved namespace here, and degrade to no desktop actions. */
    const desktopRemote = { session: null };

    function mountDesktopRemote(ctx) {
      /* a fresh mount owns the cache: never inherit a previous host's namespace */
      desktopRemote.session = null;
      desktopOpenState.value = null;
      desktopOpenState.inflight = null;
      if (ctx === null || ctx === undefined || typeof ctx.inject !== "function") return;
      const mount = (scoped) => {
        let session = null;
        /* the accessor is reachable as a flat property name, and as the nested member
           of the `remote` service; read whichever this cordis build exposes */
        try {
          const direct = scoped["remote.session"];
          if (isRecord(direct)) session = direct;
        } catch (_flatNotInjected) {
          session = null;
        }
        if (!isRecord(session)) {
          try {
            const remote = scoped.remote;
            if (isRecord(remote) && isRecord(remote.session)) session = remote.session;
          } catch (_nestedNotInjected) {
            session = null;
          }
        }
        desktopRemote.session = isRecord(session) ? session : null;
        /* reset the cached capability probe so a re-mount re-asks the new host */
        desktopOpenState.value = null;
        desktopOpenState.inflight = null;
        return () => {
          desktopRemote.session = null;
          desktopOpenState.value = null;
          desktopOpenState.inflight = null;
        };
      };
      try {
        const fiber = ctx.inject(["remote", "remote.session"], mount);
        if (fiber !== null && fiber !== undefined && typeof fiber.catch === "function") fiber.catch(() => {});
      } catch (_unavailable) {
        desktopRemote.session = null;
      }
    }

    /** The desktop RPC namespace, or null when the host/profile has no such route. */
    function hostSessionRemote() {
      const session = desktopRemote.session;
      return isRecord(session) ? session : null;
    }

    function desktopCanOpen() {
      const remote = hostSessionRemote();
      if (remote === null || typeof remote.canOpenWorkspacePath !== "function") return Promise.resolve(false);
      if (desktopOpenState.value !== null) return Promise.resolve(desktopOpenState.value);
      if (desktopOpenState.inflight !== null) return desktopOpenState.inflight;
      desktopOpenState.inflight = Promise.resolve()
        .then(() => remote.canOpenWorkspacePath())
        .then((result) => {
          desktopOpenState.value = isRecord(result) && result.ok === true && result.value === true;
          desktopOpenState.inflight = null;
          return desktopOpenState.value;
        })
        .catch(() => {
          desktopOpenState.inflight = null;
          return false;
        });
      return desktopOpenState.inflight;
    }

    function desktopOpenPath(path, action, application) {
      const remote = hostSessionRemote();
      if (remote === null || typeof remote.openWorkspacePath !== "function" || typeof path !== "string" || path === "") return Promise.resolve(false);
      const request = action === "reveal" ? { path, action } : application === undefined ? { path } : { path, application };
      return Promise.resolve()
        .then(() => remote.openWorkspacePath(request))
        .then((result) => isRecord(result) && result.ok === true)
        .catch(() => false);
    }

    function desktopApplications(path, signal) {
      const remote = hostSessionRemote();
      if (remote === null || typeof remote.workspacePathApplications !== "function") return Promise.resolve(null);
      return Promise.resolve()
        .then(() => remote.workspacePathApplications({ path }, signal))
        .then((result) => (isRecord(result) && result.ok === true && Array.isArray(result.value) ? result.value : null))
        .catch(() => null);
    }

    /* Right-click menu on an artifact row: reveal in the enclosing folder, or pick
       one of the OS-registered applications to open the file with. */
    function ArtifactFileMenu({ menu, t, onClose }) {
      const [phase, setPhase] = React.useState("loading"); /* loading | ready | unavailable */
      const [apps, setApps] = React.useState([]);
      const [failed, setFailed] = React.useState(null);
      const pathRef = React.useRef(menu.path);
      React.useEffect(() => {
        let cancelled = false;
        const controller = typeof AbortController === "function" ? new AbortController() : null;
        desktopCanOpen().then((can) => {
          if (cancelled) return undefined;
          if (!can) {
            setPhase("unavailable");
            return undefined;
          }
          return desktopApplications(pathRef.current, controller !== null ? controller.signal : undefined).then((list) => {
            if (cancelled || (controller !== null && controller.signal.aborted)) return;
            setApps(list === null ? [] : list.filter((app) => isRecord(app) && typeof app.id === "string" && app.id !== "" && typeof app.name === "string"));
            setPhase("ready");
          });
        });
        return () => {
          cancelled = true;
          if (controller !== null) controller.abort();
        };
      }, []);
      const runAction = (action, application) => {
        desktopOpenPath(menu.path, action, application).then((ok) => {
          if (ok) onClose();
          else setFailed(action === "reveal" ? t("artifact.menu.revealError") : t("artifact.menu.openError"));
        });
      };
      const clamp = (value, max) => Math.max(8, Math.min(value, max));
      const style = {
        left: `${clamp(menu.x, (typeof window !== "undefined" ? window.innerWidth : 1200) - 250)}px`,
        top: `${clamp(menu.y, (typeof window !== "undefined" ? window.innerHeight : 800) - 320)}px`,
      };
      return h(
        "div",
        { className: "dsov-fileMenu", style, onMouseDown: (event) => event.stopPropagation(), onContextMenu: (event) => event.preventDefault() },
        h("button", { type: "button", className: "dsov-fileMenuItem", onClick: () => runAction("reveal") }, t("artifact.menu.reveal")),
        h("div", { className: "dsov-fileMenuSep" }),
        h("div", { className: "dsov-fileMenuHead" }, t("artifact.menu.openWith")),
        phase === "loading" ? h("div", { className: "dsov-fileMenuHint" }, t("artifact.menu.loading")) : null,
        phase === "unavailable" ? h("div", { className: "dsov-fileMenuHint" }, t("artifact.menu.unavailable")) : null,
        phase === "ready" && apps.length === 0 ? h("div", { className: "dsov-fileMenuHint" }, t("artifact.menu.noApps")) : null,
        phase === "ready"
          ? apps.map((app) =>
              h(
                "button",
                { type: "button", className: "dsov-fileMenuItem", key: app.id, onClick: () => runAction("open", app.id) },
                typeof app.icon === "string" && app.icon !== "" ? h("img", { className: "dsov-fileMenuIcon", src: app.icon, alt: "" }) : h("span", { className: "dsov-fileMenuIcon" }),
                h("span", { className: "dsov-fileMenuName" }, app.name),
                app.default === true ? h("span", { className: "dsov-fileMenuTag" }, t("artifact.menu.default")) : null
              )
            )
          : null,
        failed !== null ? h("div", { className: "dsov-fileMenuErr" }, failed) : null
      );
    }

    function openOverviewTab() {
      const ctx = runtime && runtime.ctx;
      const sidebar = ctx && ctx.sidebarRight;
      if (!sidebar || typeof sidebar.openTab !== "function") return;
      try {
        sidebar.openTab(TAB_KIND);
      } catch {
        /* no on-screen session: nothing to open into */
      }
    }

    /* ------------------------------------------------------------------ */
    /* Turn change summaries (served by the Host's changes routes)         */
    /* ------------------------------------------------------------------ */

    const CHANGES_REVIEW_ADDRESS = "dsh-resource://changes-review/session/";

    function isChangedFile(value) {
      if (!isRecord(value)) return false;
      const { path, display, added, deleted, binary, oversized } = value;
      return (
        typeof path === "string" &&
        path.length > 0 &&
        typeof display === "string" &&
        display.length > 0 &&
        Number.isSafeInteger(added) &&
        Number.isSafeInteger(deleted) &&
        (binary === undefined || binary === true) &&
        (oversized === undefined || oversized === true)
      );
    }

    function isChangesSummary(value) {
      if (!isRecord(value)) return false;
      const { turn, files, total, added, deleted } = value;
      return (
        Number.isSafeInteger(turn) &&
        turn >= 1 &&
        Number.isSafeInteger(total) &&
        Number.isSafeInteger(added) &&
        Number.isSafeInteger(deleted) &&
        Array.isArray(files) &&
        files.every(isChangedFile)
      );
    }

    /** Completed-turn summaries are immutable; only the newest (possibly running) turn is refetched. */
    const turnSummaryCache = new Map();

    function fetchTurnSummary(sessionId, seq, cacheable) {
      const key = `${sessionId}:${seq}`;
      if (cacheable && turnSummaryCache.has(key)) return turnSummaryCache.get(key);
      const promise = (async () => {
        try {
          const response = await fetch(`api/changes.summary?${new URLSearchParams({ sessionId, seq: String(seq) })}`);
          if (!response.ok) return null;
          const value = await response.json();
          return isChangesSummary(value) ? value : null;
        } catch {
          return null;
        }
      })();
      if (cacheable) turnSummaryCache.set(key, promise);
      return promise;
    }

    function changesReviewAddress(sessionId, seq, turn) {
      return `${CHANGES_REVIEW_ADDRESS}${encodeURIComponent(sessionId)}/${seq}/${turn}`;
    }

    function openChangesReview(sessionId, coords, index) {
      const ctx = runtime && runtime.ctx;
      const sidebar = ctx && ctx.sidebarRight;
      if (!sidebar || typeof sidebar.openResource !== "function" || !coords) return false;
      try {
        sidebar.openResource(changesReviewAddress(sessionId, coords.seq, coords.turn), index === undefined ? {} : { params: { index } });
        return true;
      } catch {
        return false;
      }
    }

    /* ------------------------------------------------------------------ */
    /* OpenViking memory preview (viking:// markdown in a sidebar tab)     */
    /* ------------------------------------------------------------------ */

    function isVikingUri(value) {
      return typeof value === "string" && value.startsWith("viking://");
    }

    /** Display name for a viking:// URI: last path segment without the .md suffix. */
    function vikingName(uri) {
      const trimmed = String(uri).replace(/\/+$/, "");
      const at = trimmed.lastIndexOf("/");
      const segment = at === -1 ? trimmed : trimmed.slice(at + 1);
      const name = segment.endsWith(".md") ? segment.slice(0, -3) : segment;
      return name === "" ? String(uri) : name;
    }

    /** SKILL.md refs read as their skill folder name so several skills stay distinguishable. */
    function vikingSkillName(uri) {
      const match = /\/skills\/([^/]+)\/SKILL\.md$/i.exec(String(uri));
      return match !== null ? match[1] : null;
    }

    /** Which memory tree a viking:// URI lives in; a locale key for its label prefix. */
    function vikingMemoryBucket(uri) {
      const value = String(uri);
      if (/\/memories\/preferences(\/|$)/i.test(value)) return "viking.prefMemory";
      if (/\/memories\/entities(\/|$)/i.test(value)) return "viking.entityMemory";
      if (/\/memories\/sessions(\/|$)/i.test(value) || /^viking:\/\/(?:user\/[^/]+|agent)\/sessions(\/|$)/i.test(value)) return "viking.sessionMemory";
      if (/\/memories\/events(\/|$)/i.test(value)) return "viking.eventMemory";
      if (/\/memories(\/|$)/i.test(value)) return "viking.genericMemory";
      return null;
    }

    /** Display name for a viking:// URI, read from the memory tree it lives in: a dated
        folder must not show up as its last segment ("29"). */
    function vikingLabel(uri) {
      const value = String(uri).replace(/\/+$/, "");
      const skill = vikingSkillName(value);
      if (skill !== null) return skill;
      const dated = /\/memories\/events\/(\d{4})\/(\d{2})\/(\d{2})(\/.+)?$/i.exec(value);
      if (dated !== null) {
        const day = `${dated[1]}-${dated[2]}-${dated[3]}`;
        const tail = typeof dated[4] === "string" ? vikingName(dated[4]) : "";
        if (tail !== "" && tail !== day) return `${tail} · ${day}`;
        return `${translate("viking.eventMemory")} · ${day}`;
      }
      const bucket = vikingMemoryBucket(value);
      const name = vikingName(value);
      if (bucket === null) return name;
      /* entities keep a category folder above the leaf; show only the leaf, prefixed */
      return `${translate(bucket)} · ${name}`;
    }

    /** Ref kind: anything under a skills/ root reads as SKILL, the rest stays a memory file. */
    function vikingRefKind(uri) {
      const value = String(uri);
      return /\/skills\/[^/]+(\/SKILL\.md)?\/?$/i.test(value) ? "skill" : "memory-file";
    }

    /** Folder URIs end with "/" or their last segment carries no file extension. */
    function vikingIsDir(uri) {
      const value = String(uri);
      if (value.endsWith("/")) return true;
      const parts = value.split("/").filter((part) => part !== "");
      const last = parts.length > 0 ? parts[parts.length - 1] : "";
      return last !== "" && last.indexOf(".") === -1;
    }

    function vikingAddress(uri) {
      return `${VIKING_ADDRESS_PREFIX}${encodeURIComponent(uri)}`;
    }

    function parseVikingAddress(address) {
      if (typeof address !== "string" || !address.startsWith(VIKING_ADDRESS_PREFIX)) return undefined;
      let uri;
      try {
        uri = decodeURIComponent(address.slice(VIKING_ADDRESS_PREFIX.length));
      } catch (_malformed) {
        return undefined;
      }
      return isVikingUri(uri) ? uri : undefined;
    }

    /** Ask the plugin's Host route to reveal one viking:// directory or skill folder in the system file manager. */
    async function revealInSystem(params) {
      const response = await fetch(`/api/overview.reveal?${new URLSearchParams(params)}`, { method: "POST" });
      if (response.ok) return null;
      if (response.status === 404) return translate("viking.revealRestart");
      const text = await response.text().catch(() => "");
      return text !== "" && text.length < 200 ? text : `HTTP ${response.status}`;
    }

    /** Containing directory URI of a viking:// file, or null at/above the scheme root. */
    function vikingParentUri(uri) {
      const trimmed = String(uri).replace(/\/+$/, "");
      const cut = trimmed.lastIndexOf("/");
      const schemeEnd = trimmed.indexOf("://");
      if (schemeEnd < 0 || cut <= schemeEnd + 3) return null;
      return `${trimmed.slice(0, cut)}/`;
    }

    function openVikingPreview(uri) {
      const ctx = runtime && runtime.ctx;
      const sidebar = ctx && ctx.sidebarRight;
      if (!sidebar || typeof sidebar.openResource !== "function" || !isVikingUri(uri)) return false;
      if (configStore.current.vikingUrl === "") return false;
      try {
        sidebar.openResource(vikingAddress(uri));
        return true;
      } catch {
        return false;
      }
    }

    /** Same-origin Host route that reaches OpenViking with the host's API key. */
    const VIKING_PROXY_PATH = "/api/overview.viking";

    /** Run one OpenViking JSON operation through the Host proxy; op is "read" or "ls". */
    async function fetchVikingJson(op, uri, signal) {
      const params = new URLSearchParams({ op, uri });
      const response = await fetch(`${VIKING_PROXY_PATH}?${params}`, { signal });
      if (!response.ok) {
        if (response.status === 404) throw new Error(translate("viking.proxyRestart"));
        const detail = await response.text().catch(() => "");
        throw new Error(detail !== "" && detail.length < 200 ? detail : `HTTP ${response.status}`);
      }
      return response.json().catch(() => null);
    }

    /** Fetch raw markdown for a viking:// URI; directory URIs reject with error.directory. */
    async function fetchVikingContent(uri, signal) {
      const value = await fetchVikingJson("read", uri, signal);
      if (isRecord(value) && value.status === "ok" && typeof value.result === "string") return value.result;
      const failure = isRecord(value) && isRecord(value.error) ? value.error : null;
      const details = failure !== null && isRecord(failure.details) ? failure.details : null;
      const message = failure !== null && typeof failure.message === "string" && failure.message !== "" ? failure.message : "error";
      const error = new Error(message);
      error.directory = (details !== null && details.actual === "directory") || /Directory URI/i.test(message);
      throw error;
    }

    /** List one viking:// directory through the Host proxy; entries are {uri, name, isDir, size, time, abstract}. */
    async function fetchVikingDir(uri, signal) {
      const value = await fetchVikingJson("ls", uri, signal);
      if (!isRecord(value) || value.status !== "ok" || !Array.isArray(value.result)) {
        throw new Error(isRecord(value) && isRecord(value.error) && typeof value.error.message === "string" ? value.error.message : "error");
      }
      const entries = [];
      for (const item of value.result) {
        if (!isRecord(item) || !isVikingUri(item.uri)) continue;
        entries.push({
          uri: item.uri,
          name: vikingName(item.uri),
          isDir: item.isDir === true,
          size: Number.isSafeInteger(item.size) ? item.size : null,
          time: typeof item.modTime === "string" ? Date.parse(item.modTime) : 0,
          abstract: typeof item.abstract === "string" && item.abstract !== "" ? item.abstract : undefined,
        });
      }
      entries.sort((left, right) => (left.isDir === right.isDir ? 0 : left.isDir ? -1 : 1) || left.name.localeCompare(right.name));
      return entries;
    }

    /** Breadcrumb segments: cumulative directory prefixes plus the leaf name. */
    function vikingSegments(uri) {
      const body = String(uri).replace(/^viking:\/\/+/, "").replace(/\/+$/, "");
      const parts = body.split("/").filter((part) => part !== "");
      const segments = [];
      let prefix = "viking://";
      for (let index = 0; index < parts.length; index += 1) {
        prefix = `${prefix.replace(/\/$/, "")}/${parts[index]}`;
        segments.push({
          name: parts[index],
          uri: index === parts.length - 1 ? String(uri).replace(/\/+$/, "") : `${prefix}/`,
          leaf: index === parts.length - 1,
        });
      }
      return segments;
    }

    function formatBytes(size) {
      if (!Number.isSafeInteger(size) || size < 0) return "";
      if (size < 1024) return `${size} B`;
      if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
      return `${(size / (1024 * 1024)).toFixed(1)} MB`;
    }

    /** Split a leading --- YAML frontmatter block into ordered fields plus the body. */
    function parseFrontmatter(text) {
      const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(String(text));
      if (!match) return { fields: [], body: String(text) };
      const fields = [];
      let current = null;
      for (const raw of match[1].split("\n")) {
        const line = raw.replace(/\s+$/, "");
        if (/^\s*-\s+/.test(line) && current !== null) {
          current.items.push(unquoteText(line.replace(/^\s*-\s+/, "").trim()));
          continue;
        }
        const kv = /^([A-Za-z0-9_.-]+):\s*(.*)$/.exec(line);
        if (kv) {
          current = { key: kv[1], value: unquoteText(kv[2].trim()), items: [] };
          fields.push(current);
          continue;
        }
        if (current !== null && /^\s+\S/.test(raw) && line.trim() !== "") {
          current.value = current.value === "" ? unquoteText(line.trim()) : `${current.value} ${unquoteText(line.trim())}`;
        }
      }
      return { fields, body: String(text).slice(match[0].length) };
    }

    function unquoteText(value) {
      if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) {
        return value.slice(1, -1);
      }
      return value;
    }

    /* Minimal, escape-first markdown renderer for memory previews. */
    function escapeHtml(text) {
      return String(text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    function inlineMd(text) {
      return text
        .replace(/`([^`]+)`/g, '<code class="dsov-md-code">$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>")
        .replace(
          /\[([^\]]+)\]\((https?:[^)\s]+)\)/g,
          '<a href="$2" target="_blank" rel="noreferrer noopener">$1</a>'
        )
        /* file destinations (relative or absolute paths): never print the raw
           `[label](path)` syntax — render the label and let the body open it */
        .replace(/\[([^\]]+)\]\(([^)#][^)\s]*)\)/g, (match, label, destination) => {
          if (/^[a-z][a-z\d+.-]*:/i.test(destination) && !/^[a-z]:[\\/]/i.test(destination)) return match;
          if (!looksLikePath(destination)) return match;
          return `<span class="dsov-md-fileLink" data-file-path="${destination.replace(/"/g, "&quot;")}">${label}</span>`;
        });
    }

    /**
     * Convert markdown to sanitized HTML: input is escaped first, so only the
     * markup this function introduces reaches the DOM.
     */
    function mdToHtml(markdown) {
      const lines = escapeHtml(markdown).split("\n");
      const out = [];
      let fence = null;
      let fenceLang = "";
      let list = null; // "ul" | "ol"
      let paragraph = [];
      const closeList = () => {
        if (list !== null) {
          out.push(`</${list}>`);
          list = null;
        }
      };
      const flushParagraph = () => {
        if (paragraph.length > 0) {
          out.push(`<p>${inlineMd(paragraph.join(" "))}</p>`);
          paragraph = [];
        }
      };
      for (const line of lines) {
        const trimmed = line.trim();
        if (fence !== null) {
          if (trimmed.startsWith("```")) {
            const body = fence.join("\n");
            if (fenceLang === "mermaid") {
              /* the inner <pre> is the fallback view until mermaid replaces it */
              out.push(`<div class="dsov-mermaid" data-src="${body}"><pre class="dsov-md-pre"><code>${body}</code></pre></div>`);
            } else {
              out.push(`<pre class="dsov-md-pre"><code>${body}</code></pre>`);
            }
            fence = null;
            fenceLang = "";
          } else {
            fence.push(line);
          }
          continue;
        }
        if (trimmed.startsWith("```")) {
          flushParagraph();
          closeList();
          fence = [];
          fenceLang = trimmed.slice(3).trim().toLowerCase();
          continue;
        }
        if (trimmed === "") {
          flushParagraph();
          closeList();
          continue;
        }
        const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
        if (heading) {
          flushParagraph();
          closeList();
          const level = Math.min(heading[1].length + 1, 6);
          out.push(`<h${level} class="dsov-md-h">${inlineMd(heading[2])}</h${level}>`);
          continue;
        }
        if (/^(---+|\*\*\*+|___+)$/.test(trimmed)) {
          flushParagraph();
          closeList();
          out.push('<hr class="dsov-md-hr">');
          continue;
        }
        const quote = /^&gt;\s?(.*)$/.exec(trimmed);
        if (quote) {
          flushParagraph();
          closeList();
          out.push(`<blockquote class="dsov-md-quote">${inlineMd(quote[1])}</blockquote>`);
          continue;
        }
        const unordered = /^[-*+]\s+(.*)$/.exec(trimmed);
        const ordered = /^(\d+)[.)]\s+(.*)$/.exec(trimmed);
        if (unordered || ordered) {
          flushParagraph();
          const want = unordered ? "ul" : "ol";
          if (list !== want) {
            closeList();
            out.push(`<${want} class="dsov-md-list">`);
            list = want;
          }
          out.push(`<li>${inlineMd(unordered ? unordered[1] : ordered[2])}</li>`);
          continue;
        }
        closeList();
        paragraph.push(trimmed);
      }
      if (fence !== null) out.push(`<pre class="dsov-md-pre"><code>${fence.join("\n")}</code></pre>`);
      flushParagraph();
      closeList();
      return out.join("");
    }

    /** Absolute posix form used to match summary paths against tool-event paths. */
    function absPath(cwd, path) {
      const normalized = String(path).replace(/\\/g, "/");
      if (isAbsoluteWorkspacePath(normalized)) return normalized;
      const root = cwd === undefined || cwd === null ? "" : String(cwd).replace(/\\/g, "/").replace(/\/+$/, "");
      return root === "" ? normalized : `${root}/${normalized}`;
    }

    /** Open the host's own plan viewer — the exact page the turn-tail plan banner
        opens. The plan plugin re-resolves the markdown from the session log by
        tool-call id, so this address stays valid across reloads. */
    function openNativePlan(sessionId, callId) {
      const address = planResourceAddress(sessionId, callId);
      if (address === undefined) return false;
      const sidebar = runtime && runtime.ctx ? runtime.ctx.sidebarRight : undefined;
      if (sidebar === undefined || typeof sidebar.openResource !== "function") return false;
      try {
        sidebar.openResource(address);
        return true;
      } catch {
        return false;
      }
    }

    /* The plan plugin's preview page is also the product's read-only Markdown
       document page: besides logged plans it serves a temporary address whose
       body renders caller-supplied Markdown through the harness' own MarkdownText
       and chrome — the very page a turn-tail plan banner's 「打开」 reveals. Sending
       our documents there makes 「点击打开」 the same page instead of a lookalike. */
    const DOCUMENT_ADDRESS_PREFIX = "dsh-resource://plan-review/";

    /** Address of the host document page for one caller-supplied Markdown snapshot. */
    function documentAddress(sessionId, docKey) {
      if (typeof sessionId !== "string" || sessionId === "" || typeof docKey !== "string" || docKey === "") return undefined;
      return `${DOCUMENT_ADDRESS_PREFIX}${encodeURIComponent(sessionId)}/${encodeURIComponent(docKey)}`;
    }

    /** Open a Markdown snapshot on the host's own document page; false when unavailable. */
    function openNativeDocument(sessionId, docKey, title, markdown) {
      const address = documentAddress(sessionId, docKey);
      if (address === undefined || typeof markdown !== "string" || markdown === "") return false;
      const sidebar = contextSidebar();
      if (sidebar === null) return false;
      try {
        sidebar.openResource(address, { params: { planReview: { markdown, title: typeof title === "string" && title !== "" ? title : docKey } } });
        return true;
      } catch (_unavailable) {
        /* no tab type claims the address (plan plugin disabled): caller falls back */
        return false;
      }
    }

    function openArtifact(binding, artifact, stats) {
      const sessionId = binding ? binding.sessionId : undefined;
      if (artifact.kind === "conclusion") {
        /* The plugin's own tab is restorable: its body is mirrored into localStorage,
           while the host's plan-review page keeps its payload in tab params only and
           turns into the expired "计划" page after a reload. */
        if (typeof artifact.previewKey === "string" && artifact.previewKey !== "" && openContextPreview(artifact.previewKey)) return;
        const entry = typeof artifact.previewKey === "string" ? readContextPreview(artifact.previewKey) : null;
        const docKey = `conclusion:${typeof artifact.turn === "number" ? artifact.turn : artifact.previewKey}`;
        openNativeDocument(sessionId, docKey, artifact.title, entry === null ? undefined : entry.text);
        return;
      }
      if (artifact.plan === true) {
        if (openNativePlan(sessionId, artifact.planCallId)) return;
        /* host plan viewer unavailable (plugin disabled, no sidebar): the document
           page over the same snapshot, then the plugin's own tab */
        if (typeof artifact.previewKey === "string" && artifact.previewKey !== "" && openContextPreview(artifact.previewKey)) return;
        const entry = typeof artifact.previewKey === "string" ? readContextPreview(artifact.previewKey) : null;
        const docKey = `plan:${typeof artifact.planCallId === "string" && artifact.planCallId !== "" ? artifact.planCallId : artifact.previewKey}`;
        openNativeDocument(sessionId, docKey, entry !== null ? entry.title : artifact.planTitle, entry === null ? undefined : entry.text);
        return;
      }
      if (typeof artifact.path === "string" && artifact.path.startsWith("viking://")) {
        openVikingPreview(artifact.path);
        return;
      }
      if (!binding) return;
      const stat = stats ? stats.get(absPath(sessionCwd(binding.sessionId), artifact.path)) : undefined;
      if (stat && stat.coords && openChangesReview(binding.sessionId, stat.coords, stat.index)) return;
      openSessionFile(binding.sessionId, artifact.path);
    }

    /* ------------------------------------------------------------------ */
    /* @mention extraction from user prompts                               */
    /* ------------------------------------------------------------------ */

    const SESSION_MENTION_RE = /@\[([^\]\n]{1,200})\]\(dsh-session:[^)\s]*\)/g;
    const QUOTED_MENTION_RE = /(?<![\w.\-])@"([^"\n]{1,400})"/g;
    const BARE_MENTION_RE = /(?<![\w.\-])@([^\s@<>|"'[()]+)/g;

    function trimTrailingPunctuation(token) {
      return token.replace(/[.,;:!?，。；：！？]+$/, "");
    }

    function looksLikePath(token) {
      if (token.indexOf("://") !== -1) return false;
      if (token.indexOf("/") !== -1) return true;
      return /\.[A-Za-z0-9]{1,10}$/.test(token);
    }

    function mentionsOfUserText(text) {
      const files = [];
      const sessions = [];
      if (typeof text !== "string" || text.indexOf("@") === -1) return { files, sessions };
      const withoutSessionMentions = text.replace(SESSION_MENTION_RE, (_match, label) => {
        const trimmed = label.trim();
        if (trimmed.length > 0 && !sessions.includes(trimmed)) sessions.push(trimmed);
        return " ";
      });
      const stripped = withoutSessionMentions
        .replace(/```[\s\S]*?```/g, " ")
        .replace(/`[^`\n]*`/g, " ");
      const seen = new Set();
      let match;
      QUOTED_MENTION_RE.lastIndex = 0;
      while ((match = QUOTED_MENTION_RE.exec(stripped)) !== null && files.length < 20) {
        const token = match[1].trim();
        if (token.length === 0 || token.indexOf("://") !== -1 || seen.has(token)) continue;
        seen.add(token);
        files.push(token);
      }
      BARE_MENTION_RE.lastIndex = 0;
      while ((match = BARE_MENTION_RE.exec(stripped)) !== null && files.length < 20) {
        const token = trimTrailingPunctuation(match[1]);
        if (token.length === 0 || seen.has(token) || !looksLikePath(token)) continue;
        seen.add(token);
        files.push(token);
      }
      return { files, sessions };
    }

    /* ------------------------------------------------------------------ */
    /* Context injection labeling                                          */
    /* ------------------------------------------------------------------ */

    const VIKING_URI_RE = /viking:\/\/[^\s"'<>)\]。，、；：！？（）「」『』【】《》…]+/g;
    /* URIs may contain spaces (e.g. "…/大 json 前端渲染方案.md"); inside quoted attributes
       the full value can be recovered. Quoted hits win; bare hits that are a
       space-truncated prefix of a quoted URI are dropped. */
    const VIKING_QUOTED_RE = /["'](viking:\/\/[^"'<>]+)["']/g;

    function extractVikingUris(text) {
      const uris = [];
      const push = (candidate) => {
        const uri = String(candidate).replace(/[.,;:!?。，；：！？]+$/, "");
        if (!isVikingUri(uri) || uris.length >= 12) return;
        if (uris.includes(uri)) return;
        if (uris.some((existing) => existing.startsWith(uri) && existing.charAt(uri.length) === " ")) return;
        uris.push(uri);
      };
      let match;
      VIKING_QUOTED_RE.lastIndex = 0;
      while ((match = VIKING_QUOTED_RE.exec(text)) !== null) push(match[1].split(/[。，、；：！？（）「」『』【】《》…]/)[0]);
      VIKING_URI_RE.lastIndex = 0;
      while ((match = VIKING_URI_RE.exec(text)) !== null) push(match[0]);
      return uris;
    }

    function memoryToolsOf(name) {
      const match = /^mcp__openviking__(\w+)$/i.exec(name);
      if (!match) return null;
      return match[1].toLowerCase();
    }

    const MEMORY_REFERENCE_TOOLS = new Set(["search", "find", "read", "glob", "grep", "list", "tree"]);
    /* viking write tools produce durable memory files: they fold into the artifacts section */
    const MEMORY_MUTATION_TOOLS = new Set(["write", "edit", "add_resource", "add_skill"]);

    function refKindForSource(source, kind) {
      if (kind.startsWith("plugin:openviking") || kind.startsWith("plugin:ov")) return "memory";
      if (kind === "session-reference") return "session";
      if (kind === "skill-invocation") return "skill";
      return "context";
    }

    function contextLabel(source, kind) {
      if (!isRecord(source)) return kind;
      if (kind === "session-reference") {
        const labels = collect(source, "references", "label");
        return labels.length > 0 ? labels.join(", ") : kind;
      }
      if (kind === "agent-instructions") {
        const paths = collect(source, "changes", "path");
        return paths.length > 0 ? paths.join(", ") : kind;
      }
      if (kind === "skill-invocation") return typeof source.name === "string" && source.name.length > 0 ? source.name : kind;
      if (kind.startsWith("plugin:")) return typeof source.plugin === "string" && source.plugin.length > 0 ? source.plugin : kind.slice("plugin:".length);
      return kind;
    }

    function contextDetail(source, content) {
      const kind = isRecord(source) && typeof source.kind === "string" ? source.kind : "";
      if (kind.startsWith("plugin:openviking") || kind.startsWith("plugin:ov")) {
        const text = textOf(content);
        /* The memory plugin's URI-guard notice quotes example URIs; they are meta text, not injected memories. */
        if (text.includes("[OpenViking memory plugin]") || text.includes("URI guard:")) return [];
        return extractVikingUris(text);
      }
      if (kind === "skill-catalog") return collect(source, "entries", "name").slice(0, 8);
      if (kind === "runtime-context") return collect(source, "sections", "name").slice(0, 8);
      if (kind === "session-reference") return collect(source, "references", "label").slice(0, 8);
      if (kind === "agent-instructions") return collect(source, "changes", "path").slice(0, 8);
      return [];
    }

    /* ------------------------------------------------------------------ */
    /* Event folding                                                       */
    /* ------------------------------------------------------------------ */

    const SURFACE_EVENT_TYPES = new Set(["system/message", "developer/message", "user/message", "assistant/message", "tool/result"]);

    function isAppendSurfaceEvent(event) {
      if (!SURFACE_EVENT_TYPES.has(event.type)) return false;
      return event.surfaceOp === undefined || event.surfaceOp === "append";
    }

    /** Per-scope counters behind the turn stats bar. */
    function createStats() {
      return { start: 0, end: 0, toolCalls: 0, commands: 0, errors: 0, files: new Set() };
    }

    function bumpStatTime(stats, time) {
      if (stats.start === 0 || time < stats.start) stats.start = time;
      if (time > stats.end) stats.end = time;
    }

    function createFolder() {
      return {
        sessionId: null,
        currentTurn: 0,
        todos: null,
        todosTime: 0,
        todosSeq: 0,
        todoRecords: [],
        artifacts: new Map(),
        refs: new Map(),
        refOrder: [],
        pending: new Map(),
        changes: [],
        steps: [],
        anchors: [],
        stepByCall: new Map(),
        byTurn: new Map(),
        members: new Map(),
        teamTasks: new Map(),
        subagents: new Map(),
        stats: createStats(),
        conclusion: null,
        goal: null,
        goalRoundSeen: 0,
        changed: false,
      };
    }

    /** Upsert one team/member, team/task or subagent/catalog record; first observation time is kept. */
    function upsertTeamRecord(map, key, record) {
      const existing = map.get(key);
      map.set(key, existing === undefined ? { ...record, firstTime: record.time } : { ...existing, ...record, firstTime: existing.firstTime });
    }

    function createTurnBucket() {
      return { artifacts: new Map(), refs: new Map(), refOrder: [], changes: [], steps: [], anchors: [], members: new Map(), teamTasks: new Map(), subagents: new Map(), stats: createStats(), metrics: createTurnMetrics(), conclusion: null, lastReply: null, ended: false };
    }

    const EMPTY_BUCKET = Object.freeze({ artifacts: new Map(), refs: new Map(), refOrder: [], changes: [], steps: [], anchors: [], members: new Map(), teamTasks: new Map(), subagents: new Map(), stats: Object.freeze(createStats()) });

    function turnBucket(folder, turn) {
      let bucket = folder.byTurn.get(turn);
      if (bucket === undefined) {
        bucket = createTurnBucket();
        folder.byTurn.set(turn, bucket);
      }
      return bucket;
    }

    /* ------------------------------------------------------------------ */
    /* Per-turn session statistics (the 「更多」 panel)                    */
    /* ------------------------------------------------------------------ */

    /** The readings behind the chat's session-statistics pill, folded per turn:
        closed steps, model/tool wall time, first-token latency, decode throughput
        and provider-reported token usage. The rules mirror the host's
        `sessionStats` / `tokenUsage` folds so both surfaces agree. */
    function createTurnMetrics() {
      return {
        steps: 0,
        llmMs: 0,
        toolMs: 0,
        ttftMs: 0,
        ttftSteps: 0,
        decodeMs: 0,
        decodeTokens: 0,
        /* the turn's first step/start and the first token after it: 「本轮首字延迟」 */
        firstStepStartTime: null,
        firstTokenMs: null,
        tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0, samples: 0 },
        routes: [],
        openStep: null,
        pendingCalls: new Map(),
      };
    }

    /** Record the turn's very first output token once; later steps never overwrite it.
        The clock starts at the turn's first `step/start`, so the wait includes that
        step's request assembly, not the pause between turns. */
    function recordTurnFirstToken(metrics, tokenTime) {
      if (tokenTime === null || metrics.firstTokenMs !== null || metrics.firstStepStartTime === null) return;
      metrics.firstTokenMs = Math.max(0, tokenTime - metrics.firstStepStartTime);
    }

    /** Whether one stream chunk carries the model's first output token (the host's
        `isTokenDelta`): non-empty text/reasoning delta, or a tool-call delta that
        already names its tool. */
    function isTokenDelta(chunk) {
      switch (chunk.type) {
        case "text-delta":
        case "reasoning-delta":
          return chunk.text !== "";
        case "tool-call-delta":
          return chunk.argumentsDelta !== "" || chunk.name !== undefined;
        default:
          return false;
      }
    }

    /** Time of the first token in one compact durable stream, expanding packed
        delta runs through their `dt` gaps exactly like the host helper. */
    function streamFirstTokenTime(stream) {
      if (!Array.isArray(stream)) return null;
      for (const record of stream) {
        if (!isRecord(record)) continue;
        if (record.type === "chunk") {
          if (isRecord(record.chunk) && isTokenDelta(record.chunk) && typeof record.time === "number") return record.time;
          continue;
        }
        if (record.type === "text-chunks" || record.type === "reasoning-chunks") {
          const texts = Array.isArray(record.texts) ? record.texts : [];
          const dt = Array.isArray(record.dt) ? record.dt : [];
          let time = typeof record.time0 === "number" ? record.time0 : null;
          for (let index = 0; index < texts.length && time !== null; index += 1) {
            if (index > 0) time += typeof dt[index - 1] === "number" ? dt[index - 1] : 0;
            if (texts[index] !== "") return time;
          }
          continue;
        }
        if (record.type === "tool-call-chunks") {
          if (typeof record.time0 !== "number") continue;
          if (record.name !== undefined) return record.time0;
          const args = Array.isArray(record.args) ? record.args : [];
          const dt = Array.isArray(record.dt) ? record.dt : [];
          let time = record.time0;
          for (let index = 0; index < args.length; index += 1) {
            if (index > 0) time += typeof dt[index - 1] === "number" ? dt[index - 1] : 0;
            if (args[index] !== "") return time;
          }
        }
      }
      return null;
    }

    /** The last raw chunk of one never-packed type in a compact stream. */
    function lastStreamChunk(stream, type) {
      if (!Array.isArray(stream)) return null;
      for (let index = stream.length - 1; index >= 0; index -= 1) {
        const record = stream[index];
        if (isRecord(record) && record.type === "chunk" && isRecord(record.chunk) && record.chunk.type === type) return record.chunk;
      }
      return null;
    }

    /** A provider count, or null when the adapter did not report a usable value. */
    function usableCount(value) {
      return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
    }

    /** Fold one provider usage sample into a turn's token buckets. */
    function addTurnTokens(metrics, usage) {
      if (!isRecord(usage)) return;
      const input = usableCount(usage.inputTokens);
      const output = usableCount(usage.outputTokens);
      if (input === null || output === null) return;
      metrics.tokens.input += input;
      metrics.tokens.output += output;
      const cacheRead = usableCount(usage.cacheReadTokens);
      const cacheWrite = usableCount(usage.cacheWriteTokens);
      const reasoning = usableCount(usage.reasoningTokens);
      if (cacheRead !== null) metrics.tokens.cacheRead += cacheRead;
      if (cacheWrite !== null) metrics.tokens.cacheWrite += cacheWrite;
      if (reasoning !== null) metrics.tokens.reasoning += reasoning;
      metrics.tokens.samples += 1;
    }

    /** Read one stream's trailing usage chunk, when the adapter embedded one. */
    function streamUsage(stream) {
      const chunk = lastStreamChunk(stream, "usage");
      return chunk !== null && isRecord(chunk.usage) ? chunk.usage : null;
    }

    /** Fold the boundary events that carry per-turn session statistics. Runs beside
        the display fold: it only reads event data, never changes the message view. */
    function foldTurnMetrics(folder, event) {
      if (!isRecord(event) || !isRecord(event.data)) return;
      const data = event.data;
      const time = typeof event.time === "number" && Number.isFinite(event.time) ? event.time : null;
      const turnOf = () => {
        if (typeof data.turn === "number" && Number.isSafeInteger(data.turn) && data.turn >= 1) return data.turn;
        return folder.currentTurn >= 1 ? folder.currentTurn : null;
      };
      switch (event.type) {
        case "step/start": {
          const turn = turnOf();
          if (turn === null || time === null) return;
          const metrics = turnBucket(folder, turn).metrics;
          metrics.openStep = { turn, step: typeof data.step === "number" ? data.step : 0, startTime: time, firstTokenTime: null };
          if (metrics.firstStepStartTime === null) metrics.firstStepStartTime = time;
          touch(folder);
          return;
        }
        case "assistant/attempt": {
          const turn = turnOf();
          if (turn === null) return;
          const metrics = turnBucket(folder, turn).metrics;
          const open = metrics.openStep;
          if (open === null || open.turn !== turn || open.step !== data.step) return;
          if (open.firstTokenTime === null) open.firstTokenTime = streamFirstTokenTime(data.stream);
          recordTurnFirstToken(metrics, open.firstTokenTime);
          return;
        }
        case "assistant/message": {
          const turn = turnOf();
          if (turn === null) return;
          const metrics = turnBucket(folder, turn).metrics;
          const sample = isRecord(data.usage) ? data.usage : streamUsage(data.stream);
          addTurnTokens(metrics, sample);
          const body = isRecord(data.message) ? data.message : null;
          const source = body !== null && isRecord(body.source) ? body.source : null;
          if (source !== null && typeof source.provider === "string" && source.provider !== "" && typeof source.model === "string" && source.model !== "") {
            const route = `${source.provider}/${source.model}`;
            if (!metrics.routes.includes(route)) metrics.routes.push(route);
          }
          const open = metrics.openStep;
          if (open !== null && open.turn === turn && open.step === data.step && time !== null) {
            metrics.llmMs += Math.max(0, time - open.startTime);
            const firstToken = open.firstTokenTime !== null ? open.firstTokenTime : streamFirstTokenTime(data.stream);
            recordTurnFirstToken(metrics, firstToken);
            if (firstToken !== null) {
              metrics.ttftMs += Math.max(0, firstToken - open.startTime);
              metrics.ttftSteps += 1;
              const outputTokens = sample === null ? null : usableCount(sample.outputTokens);
              if (outputTokens !== null) {
                metrics.decodeMs += Math.max(0, time - firstToken);
                metrics.decodeTokens += outputTokens;
              }
            }
            metrics.openStep = null;
          }
          touch(folder);
          return;
        }
        case "tool/call": {
          const turn = turnOf();
          const callId = typeof data.callId === "string" && data.callId !== "" ? data.callId : null;
          if (turn === null || callId === null || time === null) return;
          turnBucket(folder, turn).metrics.pendingCalls.set(callId, time);
          return;
        }
        case "tool/result": {
          const turn = turnOf();
          const message = isRecord(data.message) ? data.message : null;
          const source = message !== null && isRecord(message.source) ? message.source : null;
          const callId =
            source !== null && typeof source.callId === "string" && source.callId !== ""
              ? source.callId
              : typeof data.callId === "string" && data.callId !== ""
                ? data.callId
                : null;
          if (turn === null || callId === null || time === null) return;
          const metrics = turnBucket(folder, turn).metrics;
          const dispatched = metrics.pendingCalls.get(callId);
          if (dispatched === undefined) return;
          metrics.pendingCalls.delete(callId);
          metrics.toolMs += Math.max(0, time - dispatched);
          return;
        }
        case "step/end": {
          const turn = turnOf();
          if (turn === null) return;
          const metrics = turnBucket(folder, turn).metrics;
          metrics.steps += 1;
          metrics.openStep = null;
          touch(folder);
          return;
        }
        case "turn/end": {
          const turn = turnOf();
          if (turn === null) return;
          const metrics = turnBucket(folder, turn).metrics;
          /* A call whose result never landed belongs to a cancelled turn. */
          metrics.pendingCalls.clear();
          metrics.openStep = null;
          return;
        }
        default:
          return;
      }
    }

    /** Snapshot one turn's metrics for the 「更多」 panel. */
    function turnDetailOf(turn, metrics) {
      if (!isRecord(metrics)) return null;
      const tokens =
        metrics.tokens.samples > 0
          ? {
              input: metrics.tokens.input,
              output: metrics.tokens.output,
              cacheRead: metrics.tokens.cacheRead,
              cacheWrite: metrics.tokens.cacheWrite,
              reasoning: metrics.tokens.reasoning,
              total: metrics.tokens.input + metrics.tokens.output + metrics.tokens.cacheRead + metrics.tokens.cacheWrite,
            }
          : null;
      return {
        scope: "turn",
        turn,
        turns: 1,
        steps: metrics.steps,
        llmMs: metrics.llmMs,
        toolMs: metrics.toolMs,
        ttftMs: metrics.ttftMs,
        ttftSteps: metrics.ttftSteps,
        firstTokenMs: metrics.firstTokenMs,
        decodeMs: metrics.decodeMs,
        decodeTokens: metrics.decodeTokens,
        models: metrics.routes.slice(),
        tokens,
      };
    }

    /** Sum every observed turn into one session-wide detail (the 「全部轮次」 scope).
        A turn counts once it has a closed step, matching the host's counter. */
    function aggregateTurnDetail(entries) {
      const totals = { scope: "all", turn: null, turns: 0, steps: 0, llmMs: 0, toolMs: 0, ttftMs: 0, ttftSteps: 0, firstTokenMs: null, decodeMs: 0, decodeTokens: 0, models: [], tokens: null };
      let input = 0;
      let output = 0;
      let cacheRead = 0;
      let cacheWrite = 0;
      let reasoning = 0;
      let samples = 0;
      const models = [];
      for (const metrics of entries) {
        if (!isRecord(metrics)) continue;
        totals.steps += metrics.steps;
        if (metrics.steps > 0) totals.turns += 1;
        totals.llmMs += metrics.llmMs;
        totals.toolMs += metrics.toolMs;
        totals.ttftMs += metrics.ttftMs;
        totals.ttftSteps += metrics.ttftSteps;
        totals.decodeMs += metrics.decodeMs;
        totals.decodeTokens += metrics.decodeTokens;
        input += metrics.tokens.input;
        output += metrics.tokens.output;
        cacheRead += metrics.tokens.cacheRead;
        cacheWrite += metrics.tokens.cacheWrite;
        reasoning += metrics.tokens.reasoning;
        samples += metrics.tokens.samples;
        for (const route of metrics.routes) if (!models.includes(route)) models.push(route);
      }
      totals.models = models;
      totals.tokens = samples > 0 ? { input, output, cacheRead, cacheWrite, reasoning, total: input + output + cacheRead + cacheWrite } : null;
      return totals;
    }

    /** The 「更多」 detail for the current selection: one turn, or every loaded turn. */
    function turnDetailFor(folder, selection, latestTurn) {
      if (selection === "all") {
        const entries = [...folder.byTurn.entries()].filter(([turn, bucket]) => turn >= 1 && isRecord(bucket) && isRecord(bucket.metrics)).map(([, bucket]) => bucket.metrics);
        return entries.length > 0 ? aggregateTurnDetail(entries) : null;
      }
      const turn = selection.startsWith("turn:") ? Number.parseInt(selection.slice(5), 10) : latestTurn;
      if (typeof turn !== "number" || !Number.isSafeInteger(turn) || turn < 1) return null;
      const bucket = folder.byTurn.get(turn);
      return bucket === undefined || !isRecord(bucket.metrics) ? null : turnDetailOf(turn, bucket.metrics);
    }

    /** Snapshot text for context-injection previews, keyed by session plus reference key. */
    const contextPreviews = new Map();
    const CONTEXT_PREVIEW_LIMIT = 400;
    const CONTEXT_TEXT_LIMIT = 120000;

    /* Mermaid is loaded lazily from a CDN the first time a preview contains a
       diagram; if the load fails (offline / blocked) the raw source <pre>
       fallback inside every .dsov-mermaid block simply stays visible. */
    let mermaidPromise = null;
    let mermaidSeq = 0;
    function loadMermaid() {
      if (mermaidPromise === null) {
        mermaidPromise = import("https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs")
          .then((mod) => {
            const mermaid = mod !== null && typeof mod === "object" && typeof mod.default === "object" ? mod.default : mod;
            const dark = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches === true;
            mermaid.initialize({ startOnLoad: false, theme: dark === true ? "dark" : "default", fontFamily: "inherit" });
            return mermaid;
          })
          .catch((error) => {
            mermaidPromise = null;
            throw error;
          });
      }
      return mermaidPromise;
    }

    async function renderMermaidNodes(root) {
      if (root === null || typeof root.querySelectorAll !== "function") return;
      const nodes = root.querySelectorAll(".dsov-mermaid[data-src]");
      if (nodes.length === 0) return;
      let mermaid;
      try {
        mermaid = await loadMermaid();
      } catch {
        return;
      }
      for (const node of nodes) {
        if (node.getAttribute("data-rendered") === "true") continue;
        const source = node.getAttribute("data-src") || "";
        if (source.trim() === "") continue;
        try {
          mermaidSeq += 1;
          const result = await mermaid.render(`dsov-mmd-${mermaidSeq}`, source);
          const svg = result !== null && typeof result === "object" && typeof result.svg === "string" ? result.svg : "";
          if (svg === "") continue;
          node.innerHTML = svg;
          node.setAttribute("data-rendered", "true");
        } catch {
          node.classList.add("dsov-mermaidFailed");
        }
      }
    }

    /** Markdown block that upgrades ```mermaid fences to rendered diagrams after mount. */
    function MarkdownBody({ text, onOpenFile }) {
      const ref = React.useRef(null);
      const html = React.useMemo(() => mdToHtml(typeof text === "string" ? text : ""), [text]);
      React.useEffect(() => {
        const node = ref.current;
        if (node === null) return undefined;
        const timer = setTimeout(() => renderMermaidNodes(node), 0);
        return () => clearTimeout(timer);
      }, [html]);
      const onClick = (event) => {
        if (typeof onOpenFile !== "function") return;
        const target = event.target;
        const link = target !== null && target !== undefined && typeof target.closest === "function" ? target.closest("[data-file-path]") : null;
        if (link === null) return;
        event.preventDefault();
        onOpenFile(link.getAttribute("data-file-path") || "");
      };
      return h("div", { className: "dsov-md", ref, onClick, dangerouslySetInnerHTML: { __html: html } });
    }

    /** File paths a turn produced, capped for the document tab's file chips. */
    function docFilesOf(artifacts) {
      const files = [];
      for (const artifact of Array.isArray(artifacts) ? artifacts : []) {
        if (!isRecord(artifact) || typeof artifact.path !== "string" || artifact.path === "") continue;
        if (artifact.path.startsWith("viking://") || artifact.path.startsWith("plan:") || artifact.path.startsWith("conclusion:")) continue;
        if (files.includes(artifact.path) || files.length >= 40) continue;
        files.push(artifact.path);
      }
      return files;
    }

    function rememberContextPreview(sessionId, refKey, title, text, kind, files) {
      if (typeof sessionId !== "string" || sessionId === "" || typeof text !== "string" || text === "") return undefined;
      const globalKey = `${sessionId}|${refKey}`;
      const docFiles = Array.isArray(files) ? files.filter((file) => typeof file === "string" && file !== "").slice(0, 40) : [];
      const entry = {
        title: typeof title === "string" && title !== "" ? title : refKey,
        text: text.length > CONTEXT_TEXT_LIMIT ? `${text.slice(0, CONTEXT_TEXT_LIMIT)}\n…` : text,
        ...(typeof kind === "string" && kind !== "" ? { kind } : {}),
        ...(docFiles.length === 0 ? {} : { files: docFiles }),
      };
      contextPreviews.set(globalKey, entry);
      /* Documents (turn conclusion, plan snapshot) open as tabs the host restores
         after a reload, and their body lives only here — mirror them into
         localStorage so a refreshed tab does not render the "unavailable" state. */
      if (entry.kind === "conclusion" || entry.kind === "plan") persistDocPreview(globalKey, entry);
      while (contextPreviews.size > CONTEXT_PREVIEW_LIMIT) {
        const oldest = contextPreviews.keys().next();
        if (oldest.done === true) break;
        contextPreviews.delete(oldest.value);
      }
      return globalKey;
    }

    const DOC_PREVIEW_STORE_KEY = "dsh.conversationOverview.docPreviews";
    const DOC_PREVIEW_STORE_LIMIT = 8;
    const DOC_PREVIEW_TEXT_LIMIT = 20000;

    function readDocPreviewStore() {
      try {
        const raw = window.localStorage.getItem(DOC_PREVIEW_STORE_KEY);
        const parsed = typeof raw === "string" ? JSON.parse(raw) : null;
        if (!Array.isArray(parsed)) return [];
        return parsed.filter((item) => Array.isArray(item) && typeof item[0] === "string" && isRecord(item[1]));
      } catch {
        return [];
      }
    }

    function persistDocPreview(globalKey, entry) {
      try {
        const kept = readDocPreviewStore().filter((item) => item[0] !== globalKey);
        const text = entry.text.length > DOC_PREVIEW_TEXT_LIMIT ? `${entry.text.slice(0, DOC_PREVIEW_TEXT_LIMIT)}\n…` : entry.text;
        kept.push([globalKey, { title: entry.title, text, kind: entry.kind, ...(Array.isArray(entry.files) && entry.files.length > 0 ? { files: entry.files.slice(0, 40) } : {}) }]);
        window.localStorage.setItem(DOC_PREVIEW_STORE_KEY, JSON.stringify(kept.slice(-DOC_PREVIEW_STORE_LIMIT)));
      } catch {
        /* storage full or unavailable: the in-memory copy still serves this page */
      }
    }

    function readContextPreview(globalKey) {
      const entry = contextPreviews.get(globalKey);
      if (entry !== undefined) return entry;
      /* a tab restored after a reload finds its body here */
      const stored = readDocPreviewStore().find((item) => item[0] === globalKey);
      if (stored === undefined) return null;
      const revived = isRecord(stored[1]) && typeof stored[1].text === "string" ? stored[1] : null;
      if (revived === null || revived.text === "") return null;
      const restored = {
        title: typeof revived.title === "string" && revived.title !== "" ? revived.title : globalKey,
        text: revived.text,
        ...(typeof revived.kind === "string" && revived.kind !== "" ? { kind: revived.kind } : {}),
        ...(Array.isArray(revived.files) ? { files: revived.files.filter((file) => typeof file === "string" && file !== "").slice(0, 40) } : {}),
      };
      contextPreviews.set(globalKey, restored);
      return restored;
    }

    const CONTEXT_ADDRESS_PREFIX = "dsh-resource://overview-context/";

    function contextPreviewAddress(globalKey) {
      return `${CONTEXT_ADDRESS_PREFIX}${encodeURIComponent(globalKey)}`;
    }

    function parseContextAddress(address) {
      if (typeof address !== "string" || !address.startsWith(CONTEXT_ADDRESS_PREFIX)) return undefined;
      try {
        const key = decodeURIComponent(address.slice(CONTEXT_ADDRESS_PREFIX.length));
        return key === "" ? undefined : key;
      } catch {
        return undefined;
      }
    }

    /** The host surface that holds preview tabs; null when this context has none. */
    function contextSidebar() {
      try {
        const sidebar = runtime && runtime.ctx ? runtime.ctx.sidebarRight : undefined;
        return sidebar && typeof sidebar.openResource === "function" ? sidebar : null;
      } catch {
        return null;
      }
    }

    function openContextPreview(globalKey) {
      const sidebar = contextSidebar();
      if (sidebar === null) return false;
      try {
        sidebar.openResource(contextPreviewAddress(globalKey));
        return true;
      } catch (_unavailable) {
        /* no tab type claims our address (plugin half not mounted): caller falls back */
        return false;
      }
    }

    /* An overview can be mounted twice (inline card + sidebar tab); only the first
       instance may pop the turn-conclusion tab. */
    const conclusionAutoOpened = new Set();

    function claimConclusionTab(key) {
      if (conclusionAutoOpened.has(key)) return false;
      if (conclusionAutoOpened.size > 200) conclusionAutoOpened.clear();
      conclusionAutoOpened.add(key);
      return true;
    }

    /* Auto-open decision for the turn-conclusion tab. Guard shape:
       { ready, opened:Set, sawRunning }. A conclusion only earns a tab when this
       overview watched the session run at some point after mounting — history that
       is replayed on mount/refresh (even when it arrives in several flushes, after
       the first paint) must never pop a tab. Returns the key to open, else null. */
    function conclusionAutoOpenKey(guard, conclusion, sessionId, sawRunning) {
      if (!isRecord(guard) || !(guard.opened instanceof Set)) return null;
      const record = isRecord(conclusion) ? conclusion : null;
      const key = `${sessionId}|${record === null ? "" : record.turn}`;
      if (guard.ready !== true) {
        /* first paint: whatever already exists is history, never re-opened */
        guard.ready = true;
        if (record !== null) guard.opened.add(key);
        return null;
      }
      if (record === null || record.ended !== true || guard.opened.has(key)) return null;
      guard.opened.add(key);
      if (sawRunning !== true) return null;
      return key;
    }

    /* Quick-nav linkage: a click on the built-in turn rail broadcasts a scope request
       that every mounted overview follows (module-level, cross-instance). */
    const navScopeStore = { rev: 0, selection: null, listeners: new Set() };

    function requestNavScope(selection) {
      navScopeStore.selection = selection;
      navScopeStore.rev += 1;
      for (const listener of [...navScopeStore.listeners]) listener();
    }

    /* Re-run prompt for one todo step. Placeholder {index}/{content} are substituted;
       an empty template falls back to the built-in default. */
    const DEFAULT_TODO_TEMPLATE = [
      "请查看当前任务的完整 TODO 计划，重新执行以下指定步骤：",
      "",
      "**目标步骤：{index}. {content}**",
      "",
      "要求：",
      "1. 查看完整计划及相关上下文，明确目标步骤的执行要求和前置依赖。",
      "2. 无论该步骤当前状态如何，都必须重新检查并实际执行，不得直接跳过。",
      "3. 仅处理目标步骤所需内容，避免重复执行其他步骤或修改无关内容。",
      "4. 执行必要的测试或验证，如实反馈结果。",
      "5. 更新目标步骤的 TODO 状态，保持其他步骤状态不变。",
      "6. 汇报执行结果、修改内容及未解决的问题。",
      "",
      "**请直接执行，不要只提供方案。**",
    ].join("\n");

    function rerunPrompt(number, content, template) {
      const source = typeof template === "string" && template.trim() !== "" ? template : DEFAULT_TODO_TEMPLATE;
      return source.split("{index}").join(String(number)).split("{content}").join(String(content));
    }

    /** The visible Lexical chat composer root (contenteditable textbox), or null. */
    function findComposerRoot() {
      if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") return null;
      let roots;
      try {
        roots = document.querySelectorAll('[contenteditable="true"][role="textbox"]');
      } catch {
        return null;
      }
      for (const root of roots) {
        if (root.offsetParent !== null && root.offsetParent !== undefined) return root;
      }
      return roots.length > 0 ? roots[0] : null;
    }

    /** Fill text into the composer without sending. Returns "inserted" | "copied" | "failed". */
    function insertIntoComposer(text) {
      const root = findComposerRoot();
      if (root !== null) {
        try {
          root.focus();
        } catch {
          /* focus best-effort */
        }
        try {
          const transfer = new DataTransfer();
          transfer.setData("text/plain", text);
          const event = new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true });
          if (event.clipboardData !== null && event.clipboardData !== undefined) {
            root.dispatchEvent(event);
            return "inserted";
          }
          const editor = root.__lexicalEditor;
          if (editor !== null && editor !== undefined && typeof editor.dispatchCommand === "function") {
            const handled = editor.dispatchCommand("PASTE_COMMAND", { clipboardData: transfer, preventDefault() {}, stopPropagation() {} });
            if (handled === true) return "inserted";
          }
        } catch {
          /* synthetic paste unavailable; fall through to clipboard */
        }
      }
      try {
        if (typeof navigator !== "undefined" && navigator.clipboard !== undefined && typeof navigator.clipboard.writeText === "function") {
          navigator.clipboard.writeText(text).catch(() => {});
          return "copied";
        }
      } catch {
        /* no clipboard access */
      }
      return "failed";
    }

    function subscribeNavScope(listener) {
      navScopeStore.listeners.add(listener);
      return () => {
        navScopeStore.listeners.delete(listener);
      };
    }

    const readNavScopeRev = () => navScopeStore.rev;

    function useNavScopeRev() {
      return React.useSyncExternalStore(subscribeNavScope, readNavScopeRev);
    }

    /** True while the session has a pending interaction (approval / question / plan exit). */
    function readSessionStatusSource() {
      const ctx = runtime && runtime.ctx;
      if (!ctx) return undefined;
      try {
        return ctx.uiSession && ctx.uiSession.sessionStatus ? ctx.uiSession.sessionStatus : undefined;
      } catch {
        return undefined;
      }
    }

    function useSessionWaiting(sessionId) {
      const source = readSessionStatusSource();
      const subscribe = React.useCallback(
        (onChange) => (source !== undefined && typeof source.subscribe === "function" ? source.subscribe(onChange) : () => {}),
        [source]
      );
      const read = React.useCallback(() => {
        if (source === undefined || typeof source.getSnapshot !== "function" || typeof sessionId !== "string") return false;
        try {
          const snapshot = source.getSnapshot();
          const status = snapshot !== null && snapshot !== undefined && typeof snapshot.get === "function" ? snapshot.get(sessionId) : undefined;
          return status !== undefined && status !== null && status.pendingInteraction !== undefined;
        } catch {
          return false;
        }
      }, [source, sessionId]);
      return React.useSyncExternalStore(subscribe, read);
    }

    /** True while the session is actively producing a turn (running flag of sessionStatus). */
    function useSessionRunning(sessionId) {
      const source = readSessionStatusSource();
      const subscribe = React.useCallback(
        (onChange) => (source !== undefined && typeof source.subscribe === "function" ? source.subscribe(onChange) : () => {}),
        [source]
      );
      const read = React.useCallback(() => {
        if (source === undefined || typeof source.getSnapshot !== "function" || typeof sessionId !== "string") return false;
        try {
          const snapshot = source.getSnapshot();
          const status = snapshot !== null && snapshot !== undefined && typeof snapshot.get === "function" ? snapshot.get(sessionId) : undefined;
          return status !== null && status !== undefined && status.running === true;
        } catch {
          return false;
        }
      }, [source, sessionId]);
      return React.useSyncExternalStore(subscribe, read);
    }

    function touch(folder) {
      folder.changed = true;
    }

    /** First heading (or first non-empty line) of a plan markdown, trimmed for row display. */
    function planTitleOf(text) {
      for (const line of String(text).split("\n")) {
        const trimmed = line.trim();
        if (trimmed === "") continue;
        const heading = /^#{1,6}\s+(.*)$/.exec(trimmed);
        return (heading ? heading[1] : trimmed).replace(/[#*`]/g, "").trim().slice(0, 80);
      }
      return "";
    }

    function upsertArtifact(folder, bucket, path, update) {
      const existing = folder.artifacts.get(path);
      if (existing) {
        if (typeof update.description === "string" && update.description.length > 0) existing.description = update.description;
        if (update.presented) existing.presented = true;
        if (update.produced) existing.produced = true;
        if (update.plan === true) existing.plan = true;
        if (typeof update.planTitle === "string" && update.planTitle !== "") existing.planTitle = update.planTitle;
        if (typeof update.previewKey === "string" && update.previewKey !== "") existing.previewKey = update.previewKey;
        if (typeof update.planCallId === "string" && update.planCallId !== "") existing.planCallId = update.planCallId;
        if (typeof update.time === "number" && update.time > 0) existing.time = update.time;
        if (typeof update.seq === "number") existing.seq = Math.max(existing.seq, update.seq);
        const bucketExisting = bucket.artifacts.get(path);
        if (bucketExisting) {
          if (typeof update.description === "string" && update.description.length > 0) bucketExisting.description = update.description;
          if (update.presented) bucketExisting.presented = true;
          if (update.produced) bucketExisting.produced = true;
          if (update.plan === true) bucketExisting.plan = true;
          if (typeof update.planTitle === "string" && update.planTitle !== "") bucketExisting.planTitle = update.planTitle;
          if (typeof update.previewKey === "string" && update.previewKey !== "") bucketExisting.previewKey = update.previewKey;
          if (typeof update.planCallId === "string" && update.planCallId !== "") bucketExisting.planCallId = update.planCallId;
          if (typeof update.time === "number" && update.time > 0) bucketExisting.time = update.time;
          if (typeof update.seq === "number") bucketExisting.seq = Math.max(bucketExisting.seq, update.seq);
        } else {
          bucket.artifacts.set(path, { ...folder.artifacts.get(path) });
        }
        touch(folder);
        return;
      }
      const artifact = {
        path,
        description: typeof update.description === "string" ? update.description : undefined,
        presented: update.presented === true,
        produced: update.produced === true,
        ...(update.plan === true ? { plan: true } : {}),
        ...(typeof update.planTitle === "string" && update.planTitle !== "" ? { planTitle: update.planTitle } : {}),
        ...(typeof update.previewKey === "string" && update.previewKey !== "" ? { previewKey: update.previewKey } : {}),
        ...(typeof update.planCallId === "string" && update.planCallId !== "" ? { planCallId: update.planCallId } : {}),
        time: typeof update.time === "number" ? update.time : 0,
        firstTime: typeof update.time === "number" ? update.time : 0,
        seq: typeof update.seq === "number" ? update.seq : 0,
      };
      folder.artifacts.set(path, artifact);
      bucket.artifacts.set(path, { ...artifact });
      touch(folder);
    }

    /** Record that one global ref appeared in the folder's current turn (unique, ascending). */
    /** A turn bucket keeps its own mention count and turn list: the folder entry spans
        every turn, while one bucket must answer "in THIS turn" for the per-turn view. */
    function withOwnTurns(stored, folder, current) {
      const turn = folder.currentTurn;
      const at = isRecord(current) && typeof current.time === "number" && current.time > 0 ? current.time : 0;
      const seq = isRecord(current) && typeof current.seq === "number" ? current.seq : null;
      return {
        ...stored,
        count: 1,
        turns: typeof turn === "number" && turn >= 1 ? [turn] : [],
        ...(at > 0 ? { time: at, firstTime: at } : {}),
        ...(seq === null ? {} : { seq }),
      };
    }

    function noteRefTurn(stored, folder) {
      const turn = folder.currentTurn;
      if (typeof turn !== "number" || turn < 1) return;
      if (!Array.isArray(stored.turns)) stored.turns = [];
      if (stored.turns.indexOf(turn) === -1) stored.turns.push(turn);
    }

    function addReference(folder, bucket, ref) {
      const existing = folder.refs.get(ref.key);
      if (existing) {
        existing.count += 1;
        noteRefTurn(existing, folder);
        if (typeof ref.time === "number" && ref.time >= existing.time) {
          existing.time = ref.time;
          existing.seq = ref.seq;
        }
        if ((!existing.detail || existing.detail.length === 0) && ref.detail && ref.detail.length > 0) existing.detail = ref.detail;
        if (typeof ref.previewKey === "string") existing.previewKey = ref.previewKey;
        const bucketExisting = bucket.refs.get(ref.key);
        if (bucketExisting) {
          bucketExisting.count += 1;
          noteRefTurn(bucketExisting, folder);
          if (typeof ref.time === "number" && ref.time >= bucketExisting.time) {
            bucketExisting.time = ref.time;
            bucketExisting.seq = ref.seq;
          }
          if (typeof ref.previewKey === "string") bucketExisting.previewKey = ref.previewKey;
        } else {
          bucket.refs.set(ref.key, withOwnTurns(existing, folder, ref));
          bucket.refOrder.push(ref.key);
        }
        touch(folder);
        return;
      }
      const stored = { ...ref, count: 1, firstTime: typeof ref.time === "number" ? ref.time : 0 };
      noteRefTurn(stored, folder);
      folder.refs.set(ref.key, stored);
      folder.refOrder.push(ref.key);
      bucket.refs.set(ref.key, withOwnTurns(stored, folder, ref));
      bucket.refOrder.push(ref.key);
      touch(folder);
    }

    /* Key-step stream: every tool call is one step; the result marks it done. Shown by
       the Progress section when a turn has no todo plan of its own. */
    const STEP_CAP = 200;
    /** Steps shown when the progress list is collapsed: the last six *gated* steps
        (approval rows are gates of a tool call, not steps of their own) plus the
        approvals that belong to them. Slicing the raw stream put an orphan approval
        at the top of the window whenever the cut fell between a call and its gate. */
    const STEP_WINDOW = 6;
    function recentStepWindow(allSteps) {
      const source = Array.isArray(allSteps) ? allSteps : [];
      const picked = new Set();
      let budget = STEP_WINDOW;
      for (let index = source.length - 1; index >= 0 && budget > 0; index -= 1) {
        const step = source[index];
        if (!isRecord(step) || step.name === "approval") continue;
        picked.add(step);
        budget -= 1;
      }
      const pickedCalls = new Set();
      for (const step of picked) if (typeof step.callId === "string" && step.callId !== "") pickedCalls.add(step.callId);
      return source.filter((step) => {
        if (picked.has(step)) return true;
        return isRecord(step) && step.name === "approval" && typeof step.parentCallId === "string" && pickedCalls.has(step.parentCallId);
      });
    }

    /** Polling/listing control tools whose consecutive calls read as one step. */
    const CONTROL_STEP_NAMES = new Set(["wait_agent", "list_agents"]);

    /**
     * Collapse one consecutive run of control tool calls into one display entry.
     * A lone wait/list stays a normal step row; runs of two or more share a row
     * holding their original steps and raw indices (for keys and waiting state).
     */
    function groupControlSteps(steps) {
      const list = Array.isArray(steps) ? steps : [];
      const groups = [];
      let index = 0;
      while (index < list.length) {
        const step = list[index];
        if (isRecord(step) && CONTROL_STEP_NAMES.has(step.name)) {
          let end = index + 1;
          while (end < list.length && isRecord(list[end]) && CONTROL_STEP_NAMES.has(list[end].name)) end += 1;
          if (end - index > 1) {
            groups.push({ steps: list.slice(index, end), start: index });
            index = end;
            continue;
          }
        }
        groups.push({ steps: [step], start: index });
        index += 1;
      }
      return groups;
    }

    /** Stable identity of one step across renders (callless rows fall back to name|seq). */
    function stepIdentityOf(step) {
      if (!isRecord(step)) return "";
      if (typeof step.callId === "string" && step.callId !== "") return step.callId;
      return `${typeof step.name === "string" ? step.name : ""}|${typeof step.seq === "number" ? step.seq : ""}`;
    }

    /** What the sliding step window gained and lost between two renders. */
    function stepWindowDelta(previous, current) {
      const before = Array.isArray(previous) ? previous.filter((step) => isRecord(step)) : [];
      const after = Array.isArray(current) ? current.filter((step) => isRecord(step)) : [];
      const beforeIds = new Set(before.map(stepIdentityOf));
      const afterIds = new Set(after.map(stepIdentityOf));
      return {
        added: after.filter((step) => !beforeIds.has(stepIdentityOf(step))),
        dropped: before.filter((step) => !afterIds.has(stepIdentityOf(step))),
      };
    }

    /** Running keys that just finished successfully (their rows earn a completion pop). */
    function completedStepKeys(previousKeys, currentKeys, stepByKey) {
      const before = Array.isArray(previousKeys) ? previousKeys : [];
      const now = new Set(Array.isArray(currentKeys) ? currentKeys : []);
      const hits = [];
      for (const key of before) {
        if (now.has(key)) continue;
        const step = stepByKey !== null && typeof stepByKey.get === "function" ? stepByKey.get(key) : undefined;
        if (!isRecord(step) || step.done !== true || step.error === true) continue;
        hits.push(key);
      }
      return hits;
    }

    /** The last step still running (approval children are rendered under their call). */
    function liveStepOf(steps) {
      const list = Array.isArray(steps) ? steps : [];
      for (let index = list.length - 1; index >= 0; index -= 1) {
        const step = list[index];
        if (!isRecord(step) || step.name === "approval") continue;
        if (step.done !== true && step.error !== true) return step;
      }
      return null;
    }

    /** Whether a live cue makes sense for this scope: whole session / latest / current turn. */
    function liveScopeMatches(scope, latestTurn) {
      if (scope === "all" || scope === "latest") return true;
      if (typeof scope !== "string" || !scope.startsWith("turn:")) return false;
      const turn = Number.parseInt(scope.slice(5), 10);
      return Number.isFinite(turn) && Number.isFinite(latestTurn) && turn === latestTurn;
    }

    /** Todo counters for the progress status row: the meter, its label and leftover hint
        must always describe the same snapshot, so they read from one place. */
    function summarizeTodos(todos) {
      const list = Array.isArray(todos) ? todos.filter((item) => isRecord(item)) : [];
      let completed = 0;
      let running = 0;
      for (const item of list) {
        if (item.status === "completed") completed += 1;
        else if (item.status === "in_progress") running += 1;
      }
      const total = list.length;
      const pending = total - completed - running;
      return { total, completed, running, pending, leftover: running + pending };
    }

    /** Ticking clock for the live strip; zero when inactive or without a base time. */
    function useLiveElapsed(active, start) {
      const [now, setNow] = React.useState(() => (typeof Date === "function" ? Date.now() : 0));
      React.useEffect(() => {
        if (active !== true) return undefined;
        setNow(Date.now());
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
      }, [active, start]);
      if (active !== true || typeof start !== "number" || !Number.isFinite(start) || start <= 0) return 0;
      return Math.max(0, now - start);
    }

    /** One-line human target for a tool call: file, command, query, url, name… */
    /** Team-record key a tool call creates: teammate name / task subject / subagent label. */
    /** Word/bigram tokens of one todo or delegate text: latin words plus CJK bigrams, so
        「直播域底稿」/「直播域技术底稿分析」 share evidence without full containment. */
    function planTokens(text) {
      const tokens = new Set();
      const source = String(typeof text === "string" ? text : "").toLowerCase();
      for (const word of source.match(/[a-z][a-z0-9]{2,}/g) || []) tokens.add(word);
      for (const run of source.match(/[\u4e00-\u9fff]+/g) || []) {
        if (run.length === 1) tokens.add(run);
        for (let index = 0; index + 1 < run.length; index += 1) tokens.add(run.slice(index, index + 2));
      }
      return tokens;
    }

    /** Index of the todo that was open (not yet completed) at `time`, from the todo log. */
    function planActiveAt(todoHistory, time) {
      if (!Array.isArray(todoHistory) || typeof time !== "number" || time <= 0) return null;
      let active = null;
      for (const record of todoHistory) {
        if (!isRecord(record) || !Array.isArray(record.todos)) continue;
        if (typeof record.time === "number" && record.time > time) break;
        active = new Set();
        record.todos.forEach((todo, index) => {
          if (isRecord(todo) && todo.status !== "completed") active.add(index);
        });
      }
      return active;
    }

    /** Match team delegates (members, subagents, tasks) to todos: IDF-weighted token
        coverage, preferring the todo that was in progress when the delegate appeared, so
        each delegate renders under the todo it belongs to instead of a flat tail list. */
    function planTodoAttachments(todos, members, teamTasks, subagents, todoHistory) {
      const attachments = new Map();
      if (!Array.isArray(todos) || todos.length === 0) return attachments;
      const todoTokens = todos.map((todo) => planTokens(isRecord(todo) ? todo.content : ""));
      /* rare words are the evidence: 「直播域」 in one todo says more than 「多端」 in four */
      const docFrequency = new Map();
      for (const set of todoTokens) for (const token of set) docFrequency.set(token, (docFrequency.get(token) || 0) + 1);
      const weightOf = (token) => Math.log((todos.length + 1) / ((docFrequency.get(token) || 0) + 0.5)) + 0.2;
      const coverage = (tokens, index) => {
        let covered = 0;
        let total = 0;
        for (const token of tokens) {
          const weight = weightOf(token);
          total += weight;
          if (todoTokens[index].has(token)) covered += weight;
        }
        return total === 0 ? 0 : covered / total;
      };
      const MATCH_MIN = 0.08;
      const bestFor = (texts, time) => {
        const scores = new Array(todos.length).fill(0);
        let best = -1;
        let bestScore = MATCH_MIN;
        for (const text of texts) {
          const tokens = planTokens(text);
          for (let index = 0; index < todos.length; index += 1) {
            if (todos[index] === undefined) continue;
            scores[index] = Math.max(scores[index], coverage(tokens, index));
            if (scores[index] > bestScore) {
              bestScore = scores[index];
              best = index;
            }
          }
        }
        if (best < 0) return -1;
        /* the delegate appeared while one plan row was being worked on: prefer it */
        const active = planActiveAt(todoHistory, time);
        if (active !== null && active.size > 0 && !active.has(best)) {
          let activeBest = -1;
          let activeScore = bestScore * 0.6;
          for (const index of active) {
            if (todos[index] === undefined) continue;
            if (scores[index] > activeScore) {
              activeScore = scores[index];
              activeBest = index;
            }
          }
          if (activeBest >= 0) return activeBest;
        }
        return best;
      };
      const ownedBy = (id) => teamTasks.filter((task) => isRecord(task) && task.ownerId === id);
      const timeOf = (record) => (isRecord(record) && typeof record.time === "number" ? record.time : 0);
      const attach = (index, item) => {
        const list = attachments.get(index);
        if (list === undefined) attachments.set(index, [item]);
        else list.push(item);
      };
      for (const member of members.filter(isRecord)) {
        const owned = ownedBy(member.id);
        const index = bestFor([member.name, member.description, ...owned.map((task) => task.subject)], timeOf(member));
        if (index >= 0) attach(index, { kind: "member", record: member, owned });
      }
      for (const sub of subagents.filter(isRecord)) {
        const index = bestFor([sub.label], timeOf(sub));
        if (index >= 0) attach(index, { kind: "sub", record: sub, owned: [] });
      }
      const memberOwned = new Set();
      for (const list of attachments.values()) {
        for (const item of list) {
          if (item.kind === "member") for (const task of item.owned) memberOwned.add(task.id);
        }
      }
      for (const task of teamTasks.filter(isRecord)) {
        if (memberOwned.has(task.id)) continue;
        if (typeof task.ownerId === "string" && members.some((member) => isRecord(member) && member.id === task.ownerId)) continue;
        const index = bestFor([task.subject], timeOf(task));
        if (index >= 0) attach(index, { kind: "task", record: task, owned: [] });
      }
      for (const list of attachments.values()) list.sort((left, right) => timeOf(left.record) - timeOf(right.record));
      return attachments;
    }

    function teamStepKey(name, args) {
      if (!isRecord(args)) return undefined;
      if (name === "spawn_teammate" && typeof args.name === "string" && args.name !== "") return args.name;
      if (name === "team_task_create" && typeof args.subject === "string" && args.subject !== "") return args.subject;
      if ((name === "subagent" || name === "subagent_fork") && typeof args.description === "string" && args.description !== "") return args.description;
      return undefined;
    }

    function stepDetail(name, args) {
      if (!isRecord(args)) return "";
      /* `description` is the short, tool-supplied label (what the host chat row shows);
         `prompt` is the full instruction. Prefer the label for the one-line row, then
         fall back to the prompt for tools that do not carry one. `subject` still wins
         for board tasks, whose description is body text rather than a title. */
      const keys = ["file_path", "path", "command", "pattern", "url", "query", "subject", "description", "prompt", "agent", "task_id", "job_id", "name", "uri", "target", "id"];
      let text = "";
      for (const key of keys) {
        const value = args[key];
        if (typeof value === "string" && value.trim() !== "") {
          text = value;
          break;
        }
      }
      if (text === "" && Array.isArray(args.queries) && typeof args.queries[0] === "string") text = args.queries[0];
      text = text.replace(/\s+/g, " ").trim();
      return text.length > 64 ? `${text.slice(0, 61)}…` : text;
    }

    /** Untruncated target text for hover/copy (whitespace preserved, hard cap 4000). */
    function stepFull(name, args) {
      if (!isRecord(args)) return "";
      const keys = ["file_path", "path", "command", "pattern", "url", "query", "prompt", "subject", "description", "agent", "task_id", "job_id", "name", "uri", "target", "id"];
      let text = "";
      for (const key of keys) {
        const value = args[key];
        if (typeof value === "string" && value.trim() !== "") {
          text = value;
          break;
        }
      }
      if (text === "" && Array.isArray(args.queries) && typeof args.queries[0] === "string") text = args.queries[0];
      return text.length > 4000 ? text.slice(0, 4000) : text;
    }

    /** Code points kept for the one-line purpose shown atop an expanded step. */
    const STEP_PURPOSE_LIMIT = 160;

    /**
     * The tool call's own one-line purpose summary. bash/pwsh (and the
     * delegation tools) take a `description` argument written for exactly this:
     * a short active-voice label of what the call does. The host chat row shows
     * it, so the overview's expanded body leads with the same sentence. Only
     * the first non-empty line is kept, since longer task descriptions carry
     * their title there.
     */
    function stepPurpose(name, args) {
      if (!isRecord(args)) return "";
      let source = typeof args.description === "string" ? args.description : "";
      /* Shared-board descriptions are task body text, not display labels: the
         subject is the concise purpose for create/edit, and other transitions carry
         no one-line purpose at all. */
      if ((name === "team_task_create" || name === "team_task_update") && typeof args.subject === "string" && args.subject.trim() !== "") {
        source = args.subject;
      }
      if (source === "") return "";
      let line = "";
      for (const part of source.split(/\r?\n/)) {
        const trimmed = part.trim();
        if (trimmed !== "") {
          line = trimmed;
          break;
        }
      }
      if (line === "") return "";
      /* Count code points, not UTF-16 units: the cap must never split a surrogate
         pair and leave an isolated half (an emoji would render as a replacement). */
      const chars = Array.from(line);
      return chars.length > STEP_PURPOSE_LIMIT ? `${chars.slice(0, STEP_PURPOSE_LIMIT - 1).join("")}…` : line;
    }

    /** Shorter assistant messages are asides (status lines, "done."), not documents. */
    const CONCLUSION_MIN_CHARS = 32;
    /** Chars kept per step for the expanded detail (kept small: every step carries one). */
    const STEP_RESULT_LIMIT = 1600;
    /** Stop collecting once a result is clearly huge; only the size is remembered. */
    const STEP_RESULT_SKIP = 40000;
    function stepResultOf(content) {
      if (!Array.isArray(content)) return null;
      let text = "";
      let chars = 0;
      for (const part of content) {
        if (!isRecord(part) || part.type !== "text" || typeof part.text !== "string") continue;
        chars += part.text.length;
        if (chars > STEP_RESULT_SKIP) return { text: "", chars, truncated: true, skipped: true };
        if (text.length < STEP_RESULT_LIMIT) text += part.text.slice(0, STEP_RESULT_LIMIT - text.length);
      }
      if (chars === 0) return null;
      return { text, chars, truncated: chars > text.length, skipped: false };
    }

    const ANCHOR_CAP = 8;
    function addStep(folder, bucket, step) {
      if (typeof step.teamKey === "string") {
        folder.anchors.push(step);
        if (folder.anchors.length > ANCHOR_CAP) folder.anchors.shift();
        if (isRecord(bucket) && Array.isArray(bucket.anchors)) {
          bucket.anchors.push(step);
          if (bucket.anchors.length > ANCHOR_CAP) bucket.anchors.shift();
        }
      }
      folder.steps.push(step);
      if (folder.steps.length > STEP_CAP) {
        const dropped = folder.steps.shift();
        if (dropped !== undefined && typeof dropped.callId === "string") folder.stepByCall.delete(dropped.callId);
      }
      if (typeof step.callId === "string") folder.stepByCall.set(step.callId, step);
      if (isRecord(bucket) && Array.isArray(bucket.steps)) {
        bucket.steps.push(step);
        if (bucket.steps.length > STEP_CAP) bucket.steps.shift();
      }
      touch(folder);
    }

    function markStepDone(folder, callId, time, failed, errText) {
      const step = folder.stepByCall.get(callId);
      if (step === undefined) return;
      step.done = true;
      if (failed === true) {
        step.error = true;
        if (typeof errText === "string" && errText.trim() !== "") step.err = errText.trim().slice(0, 400);
      }
      if (typeof time === "number") step.endTime = time;
      touch(folder);
    }

    function foldEvent(folder, event, cwd) {
      if (!isRecord(event) || typeof event.type !== "string") return;
      const data = event.data;
      /* Session statistics fold in parallel: boundary events (step, stream, tool
         and usage records) never reach the message fold below. */
      foldTurnMetrics(folder, event);
      /* Tool work after a reply proves that reply was not the turn's closing word:
         the candidate stays provisional until a fresh reply replaces it. */
      if ((event.type === "tool/call" || event.type === "tool/result") && folder.currentTurn >= 1) {
        const running = folder.byTurn.get(folder.currentTurn);
        if (running !== undefined && isRecord(running.lastReply)) running.lastReply.provisional = true;
      }
      if (typeof event.time === "number" && Number.isFinite(event.time)) {
        bumpStatTime(folder.stats, event.time);
        const statsTurn =
          event.type === "turn/start" && isRecord(data) && typeof data.turn === "number" && Number.isSafeInteger(data.turn) && data.turn >= 1
            ? data.turn
            : folder.currentTurn;
        if (statsTurn >= 1) {
          const statsBucket = event.type === "turn/start" ? turnBucket(folder, statsTurn) : folder.byTurn.get(statsTurn);
          if (statsBucket !== undefined) bumpStatTime(statsBucket.stats, event.time);
        }
      }
      switch (event.type) {
        case "turn/start": {
          if (!isRecord(data) || typeof data.turn !== "number" || !Number.isSafeInteger(data.turn) || data.turn < 1) return;
          folder.currentTurn = data.turn;
          turnBucket(folder, data.turn);
          touch(folder);
          return;
        }
        case "assistant/message": {
          /* A reply is only a candidate while the turn runs: 「本轮结论」 is published
             at turn/end, so 产物 never shows a provisional document mid-turn. */
          if (!isRecord(data) || !isAppendSurfaceEvent(event)) return;
          /* Two shapes carry the reply: plugin-level {content} and the durable log's
             {message:{content}}. Reading only the first left every real turn without a
             conclusion document, so the auto-open never fired. */
          const body = isRecord(data.message) ? data.message : data;
          const text = (typeof body.text === "string" && body.text !== "" ? body.text : conclusionTextOf(body.content)).trim();
          if (text === "") return;
          const turn = folder.currentTurn >= 1 ? folder.currentTurn : Number.isSafeInteger(data.turn) && data.turn >= 1 ? data.turn : 0;
          const bucket = folder.byTurn.get(turn) ?? turnBucket(folder, folder.currentTurn);
          bucket.lastReply = {
            turn,
            text,
            seq: typeof event.seq === "number" ? event.seq : 0,
            time: typeof event.time === "number" ? event.time : 0,
            provisional: false,
          };
          touch(folder);
          return;
        }
        case "turn/end": {
          if (!isRecord(data) || typeof data.turn !== "number" || !Number.isSafeInteger(data.turn) || data.turn < 1) return;
          const bucket = folder.byTurn.get(data.turn);
          if (bucket === undefined) return;
          bucket.ended = true;
          const reply = isRecord(bucket.lastReply) ? bucket.lastReply : null;
          /* Publish the closing reply only now that the turn is over. A provisional
             reply (tool work followed it) still counts when it is substantive, so a
             turn whose last action was a tool call keeps its readable document. */
          if (reply !== null && typeof reply.text === "string" && reply.text !== "" && (reply.provisional !== true || reply.text.length >= CONCLUSION_MIN_CHARS)) {
            const record = { turn: data.turn, text: reply.text, seq: reply.seq, time: reply.time, ended: true };
            bucket.conclusion = record;
            folder.conclusion = record;
          }
          touch(folder);
          return;
        }
        case "todo/write": {
          if (!isRecord(data) || !Array.isArray(data.todos)) return;
          const todos = [];
          for (const item of data.todos) {
            if (isRecord(item) && typeof item.content === "string" && item.content.length > 0 && typeof item.status === "string") {
              todos.push({ content: item.content, status: item.status });
            }
          }
          folder.todos = todos;
          folder.todosTime = typeof event.time === "number" ? event.time : 0;
          folder.todosSeq = typeof event.seq === "number" ? event.seq : 0;
          folder.todoRecords.push({ turn: folder.currentTurn, todos, time: folder.todosTime, seq: folder.todosSeq });
          touch(folder);
          return;
        }
        case "goal/change": {
          /* A session-level goal: every round is driven automatically until the goal
             completes, blocks, pauses, or spends its round budget. Folding the durable
             change lets a historical session show the same banner the live projection does. */
          if (!isRecord(data)) return;
          const goal = isRecord(data.goal) ? data.goal : null;
          if (goal === null || typeof goal.objective !== "string" || goal.objective.trim() === "" || typeof goal.phase !== "string") return;
          folder.goal = {
            id: typeof goal.id === "string" ? goal.id : "",
            revision: typeof goal.revision === "number" ? goal.revision : 0,
            objective: goal.objective,
            phase: goal.phase,
            maxGoalRounds: typeof goal.maxGoalRounds === "number" ? goal.maxGoalRounds : 0,
            blockedReason:
              isRecord(goal.blockedReason) && typeof goal.blockedReason.message === "string" && goal.blockedReason.message !== "" ? goal.blockedReason.message : "",
            roundsStarted: typeof data.roundsStarted === "number" ? data.roundsStarted : 0,
            createdAt: typeof data.createdAt === "number" ? data.createdAt : 0,
            updatedAt: typeof data.updatedAt === "number" ? data.updatedAt : 0,
            turn: folder.currentTurn,
          };
          touch(folder);
          return;
        }
        case "team/member": {
          if (!isRecord(data) || !isRecord(data.member)) return;
          const member = data.member;
          if (typeof member.id !== "string" || member.id === "" || typeof member.name !== "string") return;
          const memberRecord = {
            id: member.id,
            name: member.name,
            description: typeof member.description === "string" ? member.description : "",
            phase: typeof member.phase === "string" ? member.phase : "",
            seq: event.seq,
            time: typeof event.time === "number" ? event.time : 0,
          };
          upsertTeamRecord(folder.members, member.id, memberRecord);
          upsertTeamRecord(turnBucket(folder, folder.currentTurn).members, member.id, memberRecord);
          touch(folder);
          return;
        }
        case "team/task": {
          if (!isRecord(data) || !isRecord(data.task)) return;
          const task = data.task;
          if (typeof task.id !== "string" || task.id === "" || typeof task.subject !== "string") return;
          const taskRecord = {
            id: task.id,
            subject: task.subject,
            description: typeof task.description === "string" ? task.description : "",
            status: typeof task.status === "string" ? task.status : "",
            ownerId: typeof task.ownerId === "string" ? task.ownerId : undefined,
            blockedBy: Array.isArray(task.blockedBy) ? task.blockedBy.filter((item) => typeof item === "string") : [],
            revision: typeof task.revision === "number" ? task.revision : 0,
            seq: event.seq,
            time: typeof event.time === "number" ? event.time : 0,
          };
          upsertTeamRecord(folder.teamTasks, task.id, taskRecord);
          upsertTeamRecord(turnBucket(folder, folder.currentTurn).teamTasks, task.id, taskRecord);
          touch(folder);
          return;
        }
        case "subagent/catalog": {
          if (!isRecord(data) || typeof data.childId !== "string" || data.childId === "") return;
          const subRecord = {
            childId: data.childId,
            label: typeof data.label === "string" ? data.label : "",
            /* v3 catalogs carry the agent name (e.g. the station agent or the
               subagent's chosen name); older records leave it empty. */
            name: typeof data.name === "string" ? data.name : "",
            mode: typeof data.mode === "string" ? data.mode : "",
            seq: event.seq,
            time: typeof event.time === "number" ? event.time : 0,
          };
          upsertTeamRecord(folder.subagents, data.childId, subRecord);
          upsertTeamRecord(turnBucket(folder, folder.currentTurn).subagents, data.childId, subRecord);
          touch(folder);
          return;
        }
        case "approval/asked": {
          if (!isRecord(data) || typeof data.id !== "string" || data.id === "") return;
          const approvalBucket = turnBucket(folder, folder.currentTurn);
          const toolName = typeof data.toolName === "string" ? data.toolName : "";
          addStep(folder, approvalBucket, {
            callId: `approval-${data.id}`,
            name: "approval",
            /* the tool call this gate blocks: the approval renders nested under it so
               a child never appears to finish before its own parent */
            ...(typeof data.callId === "string" && data.callId !== "" ? { parentCallId: data.callId } : {}),
            detail: toolName,
            full: typeof data.reason === "string" && data.reason !== "" ? `${toolName} · ${data.reason}` : toolName,
            approvalTool: toolName,
            ...(typeof data.reason === "string" && data.reason !== "" ? { approvalReason: data.reason } : {}),
            milestone: true,
            done: false,
            seq: event.seq,
            time: event.time,
          });
          return;
        }
        case "approval/decided": {
          if (!isRecord(data) || typeof data.id !== "string" || data.id === "") return;
          const outcome = typeof data.outcome === "string" ? data.outcome : "";
          const approvalStep = folder.stepByCall.get(`approval-${data.id}`);
          if (approvalStep !== undefined && outcome !== "") approvalStep.approvalOutcome = outcome;
          if (approvalStep !== undefined && outcome !== "" && typeof approvalStep.detail === "string" && !approvalStep.detail.includes(outcome)) {
            approvalStep.detail = approvalStep.detail === "" ? outcome : `${approvalStep.detail} · ${outcome}`;
          }
          markStepDone(folder, `approval-${data.id}`, event.time, /denied|reject/i.test(outcome), outcome);
          return;
        }
        case "workspace/changes": {
          if (!isRecord(data) || typeof data.turn !== "number" || !Number.isSafeInteger(data.turn) || data.turn < 1) return;
          if (typeof event.seq !== "number") return;
          /* the announcing event's time orders change-only artifact rows and gates them while scrubbing */
          const change = { seq: event.seq, turn: data.turn, time: typeof event.time === "number" ? event.time : 0 };
          folder.changes.push(change);
          const changesBucket = folder.byTurn.get(data.turn);
          if (changesBucket !== undefined) changesBucket.changes.push(change);
          touch(folder);
          return;
        }
        case "deliverables/presented": {
          if (!isRecord(data) || !Array.isArray(data.files)) return;
          const bucket = turnBucket(folder, folder.currentTurn);
          for (const file of data.files) {
            if (!isRecord(file) || pathValue(file.path) === null) continue;
            upsertArtifact(folder, bucket, absPath(cwd, file.path), {
              description: typeof file.description === "string" ? file.description : undefined,
              presented: true,
              seq: event.seq,
              time: event.time,
            });
          }
          return;
        }
        case "tool/call": {
          if (!isRecord(data) || typeof data.callId !== "string" || typeof data.name !== "string") return;
          const callId = data.callId;
          const name = data.name;
          const args = parseArgs(data.arguments);
          const callBucket = turnBucket(folder, folder.currentTurn);
          addStep(folder, callBucket, {
            callId,
            name,
            detail: stepDetail(name, args),
            full: stepFull(name, args),
            purpose: stepPurpose(name, args),
            teamKey: teamStepKey(name, args),
            done: false,
            seq: event.seq,
            time: event.time,
          });
          folder.stats.toolCalls += 1;
          callBucket.stats.toolCalls += 1;
          if (name === "bash") {
            folder.stats.commands += 1;
            callBucket.stats.commands += 1;
          }
          const produced = mutationPath(name, data.arguments);
          if (produced !== null) {
            const producedPath = absPath(cwd, produced);
            folder.stats.files.add(producedPath);
            callBucket.stats.files.add(producedPath);
            folder.pending.set(callId, { type: "artifact", path: producedPath });
            return;
          }
          if (name === "exit_plan_mode") {
            folder.pending.set(callId, { type: "plan", callId, text: args !== null && isRecord(args) && typeof args.plan === "string" ? args.plan : "" });
            return;
          }
          if (name === "skill" && args && typeof args.name === "string" && args.name.length > 0) {
            folder.pending.set(callId, {
              type: "reference",
              refs: [{ kind: "skill", label: args.name, detail: [], key: `skill|${args.name}`, seq: event.seq, time: event.time }],
            });
            return;
          }
          const memoryTool = memoryToolsOf(name);
          if (memoryTool !== null && MEMORY_MUTATION_TOOLS.has(memoryTool)) {
            const uri =
              args !== null && isRecord(args)
                ? isVikingUri(args.uri)
                  ? args.uri
                  : isVikingUri(args.to)
                    ? args.to
                    : isVikingUri(args.parent)
                      ? args.parent
                      : null
                : null;
            if (uri !== null) {
              const description = typeof args.description === "string" ? args.description : "";
              folder.pending.set(callId, { type: "artifact", path: uri, description });
            }
            return;
          }
          if (memoryTool !== null && MEMORY_REFERENCE_TOOLS.has(memoryTool)) {
            const detail = [];
            const uris = [];
            if (args) {
              if (typeof args.query === "string") detail.push(args.query);
              if (isVikingUri(args.uri)) uris.push(args.uri);
              else if (typeof args.uri === "string") detail.push(args.uri);
              if (Array.isArray(args.uris)) {
                for (const uri of args.uris) {
                  if (!isVikingUri(uri)) continue;
                  if (!uris.includes(uri)) uris.push(uri);
                }
              }
              if (typeof args.pattern === "string") detail.push(args.pattern);
              if (Array.isArray(args.pattern)) for (const pattern of args.pattern) if (typeof pattern === "string") detail.push(pattern);
            }
            const refs = [];
            for (const uri of uris.slice(0, 8)) {
              refs.push({
                kind: vikingRefKind(uri),
                uri,
                producer: `openviking · ${memoryTool}`,
                label: vikingLabel(uri),
                detail: [],
                key: `memory-file|${uri}`,
                seq: event.seq,
                time: event.time,
              });
            }
            if (detail.length > 0 || refs.length === 0) {
              refs.push({
                kind: "memory",
                label: `openviking · ${memoryTool}`,
                detail: detail.slice(0, 6),
                key: `memory-tool|${memoryTool}|${detail[0] ?? ""}`,
                seq: event.seq,
                time: event.time,
              });
            }
            folder.pending.set(callId, { type: "reference", refs });
          }
          return;
        }
        case "tool/result": {
          if (!isAppendSurfaceEvent(event) || !isRecord(data)) return;
          const message = data.message;
          if (!isRecord(message)) return;
          const source = message.source;
          const callId = isRecord(source) && typeof source.callId === "string" ? source.callId : undefined;
          if (callId === undefined) return;
          markStepDone(folder, callId, event.time, message.isError === true, message.isError === true ? textOf(message.content) : undefined);
          const resultStep = folder.stepByCall.get(callId);
          if (resultStep !== undefined && resultStep.result === undefined) {
            const captured = stepResultOf(message.content);
            if (captured !== null) {
              resultStep.result = captured.text;
              resultStep.resultChars = captured.chars;
              resultStep.resultTruncated = captured.truncated;
              resultStep.resultSkipped = captured.skipped;
            }
          }
          if (message.isError === true) {
            folder.stats.errors += 1;
            const errorBucket = folder.byTurn.get(folder.currentTurn);
            if (errorBucket !== undefined) errorBucket.stats.errors += 1;
          }
          const pending = folder.pending.get(callId);
          if (pending === undefined) return;
          folder.pending.delete(callId);
          if (message.isError === true) return;
          const bucket = turnBucket(folder, folder.currentTurn);
          if (pending.type === "artifact") {
            upsertArtifact(folder, bucket, pending.path, {
              produced: true,
              ...(typeof pending.description === "string" && pending.description !== "" ? { description: pending.description } : {}),
              seq: event.seq,
              time: event.time,
            });
          } else if (pending.type === "plan" && typeof pending.text === "string" && pending.text.trim() !== "") {
            const planTitle = planTitleOf(pending.text);
            const planRefKey = `plan|${typeof event.seq === "number" ? event.seq : folder.currentTurn}`;
            const previewKey = rememberContextPreview(folder.sessionId, planRefKey, planTitle, pending.text, "plan");
            upsertArtifact(folder, bucket, `plan:${planTitle === "" ? planRefKey : planTitle}`, {
              plan: true,
              ...(planTitle === "" ? {} : { planTitle }),
              ...(previewKey === undefined ? {} : { previewKey }),
              ...(typeof pending.callId === "string" && pending.callId !== "" ? { planCallId: pending.callId } : {}),
              seq: event.seq,
              time: event.time,
            });
          } else {
            const resultText = textOf(message.content);
            for (const ref of pending.refs) {
              const committed = { ...ref, seq: typeof event.seq === "number" ? event.seq : ref.seq, time: typeof event.time === "number" ? event.time : ref.time };
              if (committed.kind !== "memory-file" && resultText !== "") {
                const previewKey = rememberContextPreview(folder.sessionId, committed.key, committed.label, resultText);
                if (previewKey !== undefined) committed.previewKey = previewKey;
              }
              addReference(folder, bucket, committed);
            }
          }
          return;
        }
        case "user/message": {
          if (!isRecord(data)) return;
          const source = isRecord(data.source) ? data.source : null;
          const kind = source !== null && typeof source.kind === "string" ? source.kind : "user";
          /* a compact checkpoint replaces the event span it summarizes; every other message must append */
          if (kind !== "compact-checkpoint" && !isAppendSurfaceEvent(event)) return;
          const bucket = turnBucket(folder, folder.currentTurn);
          if (kind === "goal" && source !== null) {
            /* an admitted goal round: keep the banner's round counter live even when
               the projection (or a paused goal) lags the event log */
            const round = typeof source.round === "number" && Number.isSafeInteger(source.round) && source.round > 0 ? source.round : 0;
            if (round > folder.goalRoundSeen) folder.goalRoundSeen = round;
            if (folder.goal !== null && typeof folder.goal === "object" && round > folder.goal.roundsStarted) {
              folder.goal = { ...folder.goal, roundsStarted: round };
              touch(folder);
            }
          }
          if (kind === "user") {
            const mentions = mentionsOfUserText(textOf(data.content));
            for (const label of mentions.sessions) {
              addReference(folder, bucket, { kind: "session", label, detail: [], key: `session|${label}`, seq: event.seq, time: event.time });
            }
            for (const file of mentions.files) {
              addReference(folder, bucket, { kind: "file", label: file, detail: [], key: `file|${file}`, seq: event.seq, time: event.time });
            }
            return;
          }
          if (kind === "compact-checkpoint") {
            /* context compaction is a milestone: anchor it as a durable key step */
            const compactionId = source !== null && typeof source.compactionId === "string" ? source.compactionId : `seq-${event.seq}`;
            const summaryText = textOf(data.content);
            addStep(folder, bucket, {
              name: "compact-checkpoint",
              detail: summaryText.length > 1024 ? `≈${Math.round(summaryText.length / 1024)} KB` : "",
              full: compactionId,
              teamKey: `compact:${compactionId}`,
              milestone: true,
              done: true,
              seq: event.seq,
              time: event.time,
            });
            return;
          }
          const label = contextLabel(source, kind);
          const detail = contextDetail(source, data.content);
          const refKind = refKindForSource(source, kind);
          const producer = kind;
          const form = source !== null && typeof source.form === "string" ? source.form : undefined;
          if (refKind === "memory" && detail.length > 0 && detail.every(isVikingUri)) {
            for (const uri of detail) {
              addReference(folder, bucket, {
                kind: vikingRefKind(uri),
                uri,
                producer,
                form,
                label: vikingLabel(uri),
                detail: [],
                key: `memory-file|${uri}`,
                seq: event.seq,
                time: event.time,
              });
            }
            return;
          }
          const key = `context|${kind}|${label}|${detail.join(",")}`;
          const previewKey = rememberContextPreview(folder.sessionId, key, label, textOf(data.content));
          addReference(folder, bucket, {
            kind: refKind,
            producer,
            form,
            label,
            detail,
            key,
            ...(previewKey === undefined ? {} : { previewKey }),
            seq: event.seq,
            time: event.time,
          });
          return;
        }
        default:
          return;
      }
    }

    function foldEntry(folder, entry, cwd) {
      if (!isRecord(entry) || entry.type === "transient") return;
      foldEvent(folder, entry.event, cwd);
    }

    function normalizeSelection(selection) {
      if (selection === "all") return "all";
      if (typeof selection === "string" && selection.startsWith("turn:")) {
        const turn = Number.parseInt(selection.slice(5), 10);
        if (Number.isSafeInteger(turn) && turn >= 0) return `turn:${turn}`;
      }
      return "latest";
    }

    /** Last todo/write record produced inside one exact turn, or null when that turn planned nothing. */
    function todosOfTurn(folder, turn) {
      let found = null;
      for (const record of folder.todoRecords) {
        if (record.turn === turn) found = record;
      }
      return found;
    }

    function buildState(folder, windowSnapshot, localeRev, selection) {
      const scope = normalizeSelection(selection);
      const turns = [...folder.byTurn.keys()].filter((turn) => turn >= 1).sort((left, right) => left - right);
      const latestTurn = turns.length > 0 ? turns[turns.length - 1] : null;
      let source = folder;
      let todos = folder.todos;
      let todosTime = folder.todosTime;
      let changeTurns = folder.changes;
      if (scope.startsWith("turn:")) {
        const requested = Number.parseInt(scope.slice(5), 10);
        source = folder.byTurn.get(requested) ?? EMPTY_BUCKET;
        const own = todosOfTurn(folder, requested);
        todos = own !== null ? own.todos : null;
        todosTime = own !== null ? own.time : 0;
        changeTurns = source.changes;
      } else if (scope === "latest" && latestTurn !== null) {
        source = folder.byTurn.get(latestTurn) ?? EMPTY_BUCKET;
        changeTurns = source.changes;
        const own = todosOfTurn(folder, latestTurn);
        todos = own !== null ? own.todos : null;
        todosTime = own !== null ? own.time : 0;
      }
      const artifacts = [...source.artifacts.values()].sort((left, right) => (right.time || right.seq) - (left.time || left.seq) || right.seq - left.seq);
      /* 「本轮结论」: the closing reply is offered as a document, newest scope first. */
      const rawConclusion = isRecord(source.conclusion) ? source.conclusion : null;
      let conclusion = null;
      if (rawConclusion !== null && typeof rawConclusion.text === "string" && rawConclusion.text !== "") {
        const title = translate("artifact.conclusionTurn", { n: rawConclusion.turn });
        const previewKey = rememberContextPreview(folder.sessionId, `conclusion|${rawConclusion.turn}`, title, rawConclusion.text, "conclusion", docFilesOf(artifacts));
        conclusion = {
          path: `conclusion:${rawConclusion.turn}`,
          kind: "conclusion",
          title,
          description: "",
          chars: rawConclusion.text.length,
          turn: rawConclusion.turn,
          seq: rawConclusion.seq,
          time: rawConclusion.time,
          ended: rawConclusion.ended === true,
          ...(previewKey === undefined ? {} : { previewKey }),
        };
        artifacts.unshift(conclusion);
      }
      /* A ref is ubiquitous when it shows up in at least two turns covering >= 60% of
         all observed turns — the per-turn OpenViking/runtime injections match this. */
      const turnCount = turns.length;
      const ubiquitousFrom = turnCount >= 2 ? Math.max(2, Math.ceil(turnCount * 0.6)) : Infinity;
      const references = [];
      for (let index = source.refOrder.length - 1; index >= 0; index -= 1) {
        const key = source.refOrder[index];
        const ref = source.refs.get(key);
        if (ref === undefined) continue;
        const refTurns = Array.isArray(ref.turns) ? ref.turns.length : 0;
        /* "common" is a session-wide property: a ref injected every turn stays common
           even while the view is narrowed to one turn. */
        const global = source === folder ? ref : folder.refs.get(key);
        const globalTurns = global !== undefined && Array.isArray(global.turns) ? global.turns.length : refTurns;
        references.push({ ...ref, refTurns, ubiquitous: globalTurns >= 2 && globalTurns >= ubiquitousFrom });
      }
      const st = isRecord(source.stats) ? source.stats : EMPTY_BUCKET.stats;
      const stats = {
        durationMs: st.end > st.start ? st.end - st.start : 0,
        toolCalls: st.toolCalls,
        commands: st.commands,
        errors: st.errors,
        files: st.files.size,
      };
      /* Agent-team projections: members, shared board tasks, and non-team subagents. */
      const byFirstTime = (left, right) => (left.firstTime || left.time || 0) - (right.firstTime || right.time || 0) || (left.seq || 0) - (right.seq || 0);
      const mapValues = (map) => (map instanceof Map ? [...map.values()] : []);
      const members = mapValues(source.members).sort(byFirstTime);
      const subagents = mapValues(source.subagents)
        .filter((sub) => !(source.members instanceof Map && source.members.has(sub.childId)))
        .sort(byFirstTime);
      const team = { members, tasks: mapValues(source.teamTasks).sort(byFirstTime), subagents };
      /* team anchor steps (spawn/task-create/subagent) stay pinned above the recent window
         so member/task rows can nest under their creating step */
      const allSteps = Array.isArray(source.steps) ? source.steps : [];
      const recentSteps = recentStepWindow(allSteps);
      const anchorCandidates = [...(Array.isArray(source.anchors) ? source.anchors : []), ...allSteps].filter(
        (step, index, list) =>
          isRecord(step) && typeof step.teamKey === "string" && step.milestone !== true && list.indexOf(step) === index && recentSteps.indexOf(step) === -1
      );
      const anchorSteps = anchorCandidates.slice(-6);
      /* milestone steps (compaction, approvals) ride the anchor lane for retention only;
         whether they pin above the window is a display choice (cfg.stepAnchors) */
      const milestoneSteps = (Array.isArray(source.anchors) ? source.anchors : []).filter((step) => isRecord(step) && step.milestone === true);
      const goalState =
        isRecord(folder.goal) && typeof folder.goal.objective === "string"
          ? { ...folder.goal, roundsStarted: Math.max(typeof folder.goal.roundsStarted === "number" ? folder.goal.roundsStarted : 0, folder.goalRoundSeen || 0) }
          : null;
      return {
        todos,
        todosTime,
        goal: goalState,
        artifacts,
        references,
        steps: [...anchorSteps, ...recentSteps],
        stepsAll: allSteps.slice(),
        team,
        stats,
        turnStart: st.start > 0 ? st.start : null,
        turnEnd: st.end > 0 ? st.end : null,
        milestones: milestoneSteps,
        todoHistory: folder.todoRecords.slice(-300),
        changeTurns: changeTurns.slice(),
        hasMore: windowSnapshot.hasMore === true,
        localeRev,
        turns,
        latestTurn,
        scope,
        /* how many turns this scope spans: "all" covers the session, a turn view spans 1 */
        scopeTurns: source === folder ? turns.length : 1,
        /* the 「更多」 panel's per-turn (or per-session) session statistics */
        turnDetail: turnDetailFor(folder, scope, latestTurn),
        conclusion,
      };
    }

    const EMPTY_STATE = { todos: null, todosTime: 0, goal: null, artifacts: [], references: [], steps: [], stepsAll: [], team: { members: [], tasks: [], subagents: [] }, stats: { durationMs: 0, toolCalls: 0, commands: 0, errors: 0, files: 0 }, turnStart: null, turnEnd: null, milestones: [], todoHistory: [], changeTurns: [], hasMore: false, localeRev: 0, turns: [], latestTurn: null, scope: "latest", scopeTurns: 1, turnDetail: null, conclusion: null };

    function createSummaryStore(binding) {
      const source = binding.eventSource;
      const listeners = new Set();
      const views = new Map();
      let folder = createFolder();
      folder.sessionId = typeof binding.sessionId === "string" ? binding.sessionId : null;
      /* The feed snapshot's `change` is a delta against the snapshot it was derived
         from, not against this folder: a store mounted mid-turn (or a missed publish)
         must not fold a delta into an empty/older window. `lastRevision` lets a single
         skipped publish fall back to a full rebuild instead of appending out of order. */
      let lastWindow = null;
      let lastRevision = null;
      let localeRev = 0;

      const store = {
        subscribe(listener) {
          listeners.add(listener);
          attachLocale();
          return () => {
            listeners.delete(listener);
            if (listeners.size === 0) detachLocale();
          };
        },
        getView(selection) {
          const key = normalizeSelection(selection);
          let view = views.get(key);
          if (view === undefined) {
            view = buildState(folder, lastWindow, localeRev, key);
            views.set(key, view);
          }
          return view;
        },
        getSnapshot() {
          return store.getView("latest");
        },
      };

      const notify = () => {
        for (const listener of [...listeners]) listener();
      };

      const fullRebuild = (windowSnapshot) => {
        folder = createFolder();
        folder.sessionId = typeof binding.sessionId === "string" ? binding.sessionId : null;
        const cwd = sessionCwd(binding.sessionId);
        for (const entry of windowSnapshot.entries) foldEntry(folder, entry, cwd);
        folder.changed = false;
        lastWindow = windowSnapshot;
        lastRevision = typeof windowSnapshot.revision === "number" ? windowSnapshot.revision : null;
        views.clear();
        notify();
      };

      const recompute = () => {
        const windowSnapshot = source.getSnapshot();
        if (windowSnapshot === lastWindow) return;
        const previous = lastWindow;
        const change = isRecord(windowSnapshot.change) ? windowSnapshot.change : null;
        const revision = typeof windowSnapshot.revision === "number" ? windowSnapshot.revision : null;
        /* A delta is only usable when this store consumed the snapshot it was derived
           from: first read, replace, or a revision gap means rebuild from entries. */
        const contiguous =
          previous !== null &&
          previous.entries !== undefined &&
          change !== null &&
          change.kind !== "replace" &&
          (revision === null || lastRevision === null || revision === lastRevision + 1);
        if (contiguous === true && change.kind === "append") {
          const appended = Array.isArray(change.entries) ? change.entries : [];
          // Live streaming rows carry nothing durable; skip them without a rebuild.
          if (appended.length > 0 && appended.every((entry) => isRecord(entry) && entry.type === "transient")) {
            lastWindow = windowSnapshot;
            if (revision !== null) lastRevision = revision;
            return;
          }
          if (appended.length > 0 && appended.every((entry) => isRecord(entry) && entry.type !== "transient" && isRecord(entry.event))) {
            const cwd = sessionCwd(binding.sessionId);
            try {
              for (const entry of appended) foldEntry(folder, entry, cwd);
            } catch {
              /* A half-folded folder cannot be trusted; rebuild from the snapshot. */
              fullRebuild(windowSnapshot);
              return;
            }
            const hasMoreChanged = (previous.hasMore === true) !== (windowSnapshot.hasMore === true);
            lastWindow = windowSnapshot;
            if (revision !== null) lastRevision = revision;
            if (folder.changed || hasMoreChanged) {
              folder.changed = false;
              views.clear();
              notify();
            }
            return;
          }
        }
        fullRebuild(windowSnapshot);
      };

      const unsubscribeEvents = source.subscribe(recompute);
      let unsubscribeLocale = null;
      const attachLocale = () => {
        if (unsubscribeLocale !== null) return;
        const locale = runtime && runtime.ctx ? runtime.ctx.locale : undefined;
        if (!locale || typeof locale.subscribe !== "function") {
          unsubscribeLocale = () => {};
          return;
        }
        unsubscribeLocale = locale.subscribe(() => {
          localeRev += 1;
          views.clear();
          notify();
        });
      };
      const detachLocale = () => {
        if (unsubscribeLocale === null) return;
        unsubscribeLocale();
        unsubscribeLocale = null;
      };
      recompute();
      store.dispose = () => {
        unsubscribeEvents();
        detachLocale();
        listeners.clear();
        views.clear();
      };
      return store;
    }

    const summaryCache = new WeakMap();

    function summaryFor(binding) {
      if (!binding) return null;
      const cached = summaryCache.get(binding);
      if (cached !== undefined) return cached;
      const store = createSummaryStore(binding);
      summaryCache.set(binding, store);
      return store;
    }

    function resolveBinding(sessionId) {
      const ctx = runtime && runtime.ctx;
      if (!ctx || typeof sessionId !== "string") return null;
      try {
        return ctx.sessions.binding(sessionId) || null;
      } catch {
        return null;
      }
    }

    /* ------------------------------------------------------------------ */
    /* Hooks                                                               */
    /* ------------------------------------------------------------------ */

    const noopSubscribe = () => () => {};
    const undefinedSnapshot = () => undefined;

    function useSummary(binding, selection) {
      const store = React.useMemo(() => summaryFor(binding), [binding]);
      const getSnapshot = React.useCallback(
        store ? () => store.getView(selection) : () => EMPTY_STATE,
        [store, selection]
      );
      return React.useSyncExternalStore(store ? store.subscribe : noopSubscribe, getSnapshot, getSnapshot);
    }

    function useGoal(binding) {
      const face = React.useMemo(() => {
        try {
          const projections = binding && binding.session ? binding.session.projections : undefined;
          return projections && typeof projections.faceOf === "function" ? projections.faceOf("goal") : null;
        } catch {
          return null;
        }
      }, [binding]);
      const value = React.useSyncExternalStore(
        face ? face.subscribe : noopSubscribe,
        face ? face.getSnapshot : undefinedSnapshot,
        face ? face.getSnapshot : undefinedSnapshot
      );
      if (!isRecord(value)) return null;
      const goal = value.goal;
      if (!isRecord(goal) || typeof goal.objective !== "string" || goal.objective.trim() === "") return null;
      return {
        ...goal,
        roundsStarted: typeof value.roundsStarted === "number" ? value.roundsStarted : 0,
        createdAt: typeof value.createdAt === "number" ? value.createdAt : 0,
        updatedAt: typeof value.updatedAt === "number" ? value.updatedAt : 0,
      };
    }

    /** Merge the folded goal (history) with the live projection (current truth): the
        projection owns phase/rounds while the event log keeps a historical session's
        banner readable. */
    function mergeGoalState(folded, live) {
      const recorded = isRecord(folded) && typeof folded.objective === "string" && folded.objective.trim() !== "" ? folded : null;
      const projected = isRecord(live) && typeof live.objective === "string" && live.objective.trim() !== "" ? live : null;
      if (recorded === null && projected === null) return null;
      const number = (value) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
      const source = projected !== null ? projected : recorded;
      const roundsStarted = Math.max(
        number(projected === null ? undefined : projected.roundsStarted),
        number(recorded === null ? undefined : recorded.roundsStarted)
      );
      const maxGoalRounds = Math.max(
        number(projected === null ? undefined : projected.maxGoalRounds),
        number(recorded === null ? undefined : recorded.maxGoalRounds)
      );
      const blockedReason =
        projected !== null && typeof projected.blockedReason === "string" && projected.blockedReason !== ""
          ? projected.blockedReason
          : recorded !== null && typeof recorded.blockedReason === "string"
            ? recorded.blockedReason
            : "";
      return {
        id: typeof source.id === "string" ? source.id : "",
        objective: source.objective,
        phase: typeof source.phase === "string" ? source.phase : "",
        maxGoalRounds,
        roundsStarted,
        blockedReason,
        createdAt: Math.max(number(projected === null ? undefined : projected.createdAt), number(recorded === null ? undefined : recorded.createdAt)),
        updatedAt: Math.max(number(projected === null ? undefined : projected.updatedAt), number(recorded === null ? undefined : recorded.updatedAt)),
        turn: recorded !== null && typeof recorded.turn === "number" ? recorded.turn : 0,
      };
    }

    /** Backfills older history. Returns true once several consecutive loads made no
        progress, so the UI can surface 「重新加载」 instead of an endless spinner. */
    function useBackfill(binding, hasMore, retryToken) {
      const [stalled, setStalled] = React.useState(false);
      React.useEffect(() => {
        setStalled(false);
        if (!binding || !hasMore) return undefined;
        let cancelled = false;
        const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        /* every host read is guarded: a throwing getSnapshot would kill the loop and
           leave the status line up with no way back */
        const readSnapshot = () => {
          try {
            const source = binding.eventSource;
            return source !== undefined && typeof source.getSnapshot === "function" ? source.getSnapshot() : null;
          } catch {
            return null;
          }
        };
        const sizeOf = (snapshot) => (isRecord(snapshot) && Array.isArray(snapshot.entries) ? snapshot.entries.length : 0);
        const session = binding.session;
        const canLoadThrough = isRecord(session) && typeof session.loadThrough === "function";
        const canLoadOlder = isRecord(session) && typeof session.loadOlder === "function";
        const run = async () => {
          if (!canLoadThrough && !canLoadOlder) {
            /* no loader at all: this can never converge, so say so instead of spinning */
            setStalled(true);
            return;
          }
          /* The jump loader pages back inside one call until the window covers the
             target seq. Event seqs are dense and ZERO-based, so the target must be
             0: aiming at 1 leaves baseSeq stuck at 1, and from then on the host's
             own `baseSeq <= seq` guard makes every retry a permanent no-op. */
          let lastSize = sizeOf(readSnapshot());
          let noProgress = 0;
          let usedOlder = 0;
          let resynced = false;
          const deadline = Date.now() + 45000;
          for (let attempt = 0; attempt < 400 && !cancelled && Date.now() < deadline; attempt += 1) {
            const snapshot = readSnapshot();
            if (!isRecord(snapshot) || snapshot.hasMore !== true) return;
            try {
              /* A no-op page means the jump loader is blocked (another loader holds
                 the lock, or the seq target is already covered): loadOlder() is
                 seq-free and still prepends a real page, so alternate to it. If even
                 that stalls, rebuild the history source once. */
              if (usedOlder < 2 || !canLoadOlder) {
                if (canLoadThrough) await session.loadThrough(0);
                else await session.loadOlder();
              } else if (!resynced && typeof session.resync === "function") {
                resynced = true;
                await session.resync();
              } else {
                await session.loadOlder();
              }
            } catch {
              /* a rejected page must not kill the loop; count it as no progress */
            }
            if (cancelled) return;
            const after = readSnapshot();
            if (isRecord(after) && after.hasMore !== true) return;
            const size = sizeOf(after);
            const grew = size > lastSize;
            lastSize = size;
            noProgress = grew ? 0 : noProgress + 1;
            usedOlder = grew ? 0 : usedOlder + 1;
            if (noProgress === 4) setStalled(true);
            await sleep(grew ? 60 : 200);
          }
        };
        run().catch(() => {});
        return () => {
          cancelled = true;
        };
      }, [binding, hasMore, retryToken]);
      return stalled;
    }

    /** Class map mirroring the copied FileTypeIcon.module.css, renamed under dsov-ft-*. */
    const FT_CSS = {
      icon: "dsov-ft-icon",
      code: "dsov-ft-code",
      excel: "dsov-ft-excel",
      folder: "dsov-ft-folder",
      html: "dsov-ft-html",
      image: "dsov-ft-image",
      markdown: "dsov-ft-markdown",
      other: "dsov-ft-other",
      pdf: "dsov-ft-pdf",
      ppt: "dsov-ft-ppt",
      video: "dsov-ft-video",
      word: "dsov-ft-word",
    };

	/* ------------------------------------------------------------------ */
	/* FileTypeIcon system — copied from @deepseek-ai/dsh-client-ui-primitives */
	/* (practices: copy the primitive into the plugin; classes renamed dsov-ft-*) */
	/* ------------------------------------------------------------------ */
/** Placeholder replaced with one React-instance id before SVG insertion. */
const CODE_FILE_ICON_ID_TOKEN = "__DSH_CODE_ICON_INSTANCE__";
/** Validated inner SVG markup for the established detailed code categories. */
const CODE_FILE_ARTWORK = Object.freeze({
	"angular": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#F8ECEF\" stroke=\"#DDE2E8\" stroke-width=\".5\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#DD0031\" d=\"M16.712 17.711H7.288l-1.204 2.916L12 24l5.916-3.373-1.204-2.916ZM14.692 0l7.832 16.855.814-12.856L14.692 0ZM9.308 0 .662 3.999l.814 12.856L9.308 0Zm-.405 13.93h6.198L12 6.396 8.903 13.93Z\"/></g>",
	"c": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#EEF4F8\" stroke=\"#DDE2E8\" stroke-width=\".5\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#659AD2\" d=\"M16.5921 9.1962s-.354-3.298-3.627-3.39c-3.2741-.09-4.9552 2.474-4.9552 6.14 0 3.6651 1.858 6.5972 5.0451 6.5972 3.184 0 3.5381-3.665 3.5381-3.665l6.1041.365s.36 3.31-2.196 5.836c-2.552 2.5241-5.6901 2.9371-7.8762 2.9201-2.19-.017-5.2261.034-8.1602-2.97-2.938-3.0101-3.436-5.9302-3.436-8.8002 0-2.8701.556-6.6702 4.047-9.5502C7.444.72 9.849 0 12.254 0c10.0422 0 10.7172 9.2602 10.7172 9.2602z\"/></g>",
	"clojure": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#F1F7EC\" stroke=\"#DCEAD2\" stroke-width=\".5\"/><svg x=\"2.75\" y=\"2.75\" width=\"14.5\" height=\"14.5\" viewBox=\"0 0 128 128\" preserveAspectRatio=\"xMidYMid meet\"><g fill=\"none\"><path d=\"M64 0C28.712 0 0 28.6 0 63.751c0 35.155 28.712 63.753 64 63.753s64-28.598 64-63.753C128 28.6 99.288 0 64 0\" fill=\"#FFF\"/><path d=\"M61.659 64.898a265.825 265.825 0 00-1.867 4.12c-2.322 5.241-4.894 11.62-5.834 15.706-.337 1.455-.546 3.258-.542 5.258 0 .79.043 1.622.11 2.469a30.74 30.74 0 0010.533 1.87 30.796 30.796 0 009.642-1.566 18.09 18.09 0 01-2.011-2.12c-4.11-5.221-6.403-12.872-10.031-25.737M46.485 38.96c-7.85 5.51-12.986 14.6-13.005 24.9.019 10.145 5.001 19.116 12.653 24.65 1.877-7.789 6.582-14.92 13.637-29.214a114.691 114.691 0 00-1.43-3.72c-1.955-4.884-4.776-10.556-7.294-13.124-1.283-1.342-2.84-2.502-4.561-3.492\" fill=\"#91DC47\"/><path d=\"M90.697 98.798c-4.05-.506-7.392-1.116-10.317-2.144a36.708 36.708 0 01-16.32 3.807c-20.293 0-36.742-16.383-36.745-36.602 0-10.97 4.852-20.805 12.528-27.512-2.053-.495-4.194-.783-6.38-.779-10.782.101-22.162 6.044-26.9 22.095-.443 2.337-.337 4.103-.337 6.197 0 31.818 25.895 57.613 57.835 57.613 19.561 0 36.841-9.682 47.305-24.489-5.66 1.405-11.103 2.077-15.763 2.091-1.747 0-3.387-.093-4.906-.277\" fill=\"#63B132\"/><path d=\"M79.829 87.634c.357.176 1.167.464 2.293.783 7.579-5.542 12.504-14.469 12.523-24.558h-.003c-.028-16.82-13.693-30.43-30.582-30.462a30.765 30.765 0 00-9.602 1.554c6.21 7.05 9.196 17.127 12.084 28.148l.005.013c.005.009.924 3.06 2.501 7.11 1.566 4.042 3.797 9.048 6.23 12.696 1.597 2.444 3.354 4.2 4.551 4.716\" fill=\"#90B4FE\"/><path d=\"M17.057 30.311c5.463-3.408 11.04-4.637 15.908-4.593 6.722.02 12.008 2.096 14.544 3.516.612.352 1.194.73 1.764 1.12a36.714 36.714 0 0114.786-3.096c20.295.003 36.747 16.386 36.75 36.601-.003 10.192-4.188 19.408-10.934 26.044a45.3 45.3 0 005.225.29c6.406.004 13.329-1.404 18.52-5.753 3.384-2.84 6.22-6.998 7.792-13.233.307-2.408.484-4.856.484-7.347 0-31.817-25.892-57.614-57.835-57.614-19.372 0-36.508 9.5-47.004 24.065z\" fill=\"#5881D8\"/></g></svg>",
	"cmake": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#F2F5F7\" stroke=\"#D9E1E7\" stroke-width=\".5\"/><svg x=\"2.75\" y=\"2.75\" width=\"14.5\" height=\"14.5\" viewBox=\"0 0 128 128\" preserveAspectRatio=\"xMidYMid meet\"><path fill=\"#064F8C\" d=\"M62.8.4L.3 123.8l68.1-57.9z\"/><path fill=\"#249847\" d=\"M123.8 127.7l-84-33.9L0 127.7z\"/><path fill=\"#BE2128\" d=\"M128 126.6L65.6 2.5l9.2 102.6z\"/><path fill=\"#CDCDCE\" d=\"M71.9 104l-3.1-34.9L42 92z\"/></svg>",
	"cpp": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#E8F2F8\" stroke=\"#DDE2E8\" stroke-width=\".5\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#00599C\" d=\"M22.394 6c-.167-.29-.398-.543-.652-.69L12.926.22c-.509-.294-1.34-.294-1.848 0L2.26 5.31c-.508.293-.923 1.013-.923 1.6v10.18c0 .294.104.62.271.91.167.29.398.543.652.69l8.816 5.09c.508.293 1.34.293 1.848 0l8.816-5.09c.254-.147.485-.4.652-.69.167-.29.27-.616.27-.91V6.91c.003-.294-.1-.62-.268-.91zM12 19.11c-3.92 0-7.109-3.19-7.109-7.11 0-3.92 3.19-7.11 7.11-7.11a7.133 7.133 0 016.156 3.553l-3.076 1.78a3.567 3.567 0 00-3.08-1.78A3.56 3.56 0 008.444 12 3.56 3.56 0 0012 15.555a3.57 3.57 0 003.08-1.778l3.078 1.78A7.135 7.135 0 0112 19.11zm7.11-6.715h-.79v.79h-.79v-.79h-.79v-.79h.79v-.79h.79v.79h.79zm2.962 0h-.79v.79h-.79v-.79h-.79v-.79h.79v-.79h.79v.79h.79z\"/></g>",
	"csharp": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#F3EEF7\" stroke=\"#E2D7EA\" stroke-width=\".5\"/><svg x=\"2.75\" y=\"2.75\" width=\"14.5\" height=\"14.5\" viewBox=\"0 0 128 128\" preserveAspectRatio=\"xMidYMid meet\"><path fill=\"#9B4F96\" d=\"M115.4 30.7L67.1 2.9c-.8-.5-1.9-.7-3.1-.7-1.2 0-2.3.3-3.1.7l-48 27.9c-1.7 1-2.9 3.5-2.9 5.4v55.7c0 1.1.2 2.4 1 3.5l106.8-62c-.6-1.2-1.5-2.1-2.4-2.7z\"/><path fill=\"#68217A\" d=\"M10.7 95.3c.5.8 1.2 1.5 1.9 1.9l48.2 27.9c.8.5 1.9.7 3.1.7 1.2 0 2.3-.3 3.1-.7l48-27.9c1.7-1 2.9-3.5 2.9-5.4V36.1c0-.9-.1-1.9-.6-2.8l-106.6 62z\"/><path fill=\"#fff\" d=\"M85.3 76.1C81.1 83.5 73.1 88.5 64 88.5c-13.5 0-24.5-11-24.5-24.5s11-24.5 24.5-24.5c9.1 0 17.1 5 21.3 12.5l13-7.5c-6.8-11.9-19.6-20-34.3-20-21.8 0-39.5 17.7-39.5 39.5s17.7 39.5 39.5 39.5c14.6 0 27.4-8 34.2-19.8l-12.9-7.6zM97 66.2l.9-4.3h-4.2v-4.7h5.1L100 51h4.9l-1.2 6.1h3.8l1.2-6.1h4.8l-1.2 6.1h2.4v4.7h-3.3l-.9 4.3h4.2v4.7h-5.1l-1.2 6h-4.9l1.2-6h-3.8l-1.2 6h-4.8l1.2-6h-2.4v-4.7H97zm4.8 0h3.8l.9-4.3h-3.8l-.9 4.3z\"/></svg>",
	"css": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#1572B6\"/><text x=\"10\" y=\"12.8\" text-anchor=\"middle\" font-family=\"Arial,sans-serif\" font-size=\"6.2\" font-weight=\"900\" fill=\"#fff\">CSS</text>",
	"dart": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#ECF7FA\" stroke=\"#D5EAF0\" stroke-width=\".5\"/><svg x=\"2.75\" y=\"2.75\" width=\"14.5\" height=\"14.5\" viewBox=\"0 0 128 128\" preserveAspectRatio=\"xMidYMid meet\"><path fill=\"#00c4b3\" d=\"M35.2 34.9l-8.3-8.3v59.7l.1 2.8c0 1.3.2 2.8.7 4.3l65.6 23.1 16.3-7.2-74.4-74.4z\"/><path d=\"M27.7 93.4zm81.9 15.9l-16.3 7.2-65.4-23.1c1.3 4.8 4 10.1 7 13.2l21.3 21.2 47.6.1 5.8-18.6z\" fill=\"#22d3c5\"/><path fill=\"#0075c9\" d=\"M1.7 65.1C-.4 67.3.7 72 4 75.5l14.7 14.8 9.2 3.3c-.3-1.5-.7-3-.7-4.3l-.1-2.8-.2-59.8m82.7 82.6l7.2-16.4-23-65.6c-1.5-.3-3-.6-4.3-.7l-2.9-.1-59.6.1\"/><path d=\"M93.6 27.3c.2 0 .2 0 0 0 .2 0 .2 0 0 0zm16 82l17.7-5.8V54.8l-20.4-20.5c-3-3-8.3-5.8-13.2-7l23.1 65.6\" fill=\"#00a8e1\"/><path fill=\"#00c4b3\" d=\"M90.5 18.2L75.7 3.5c-3.4-3.4-8-4.4-10.4-2.3L26.9 26.6h59.5l2.9.1c1.3 0 2.8.2 4.3.7l-3.1-9.2z\"/></svg>",
	"docker": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#E8F4FC\" stroke=\"#DDE2E8\" stroke-width=\".5\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#2496ED\" d=\"M13.983 11.078h2.119a.186.186 0 00.186-.185V9.006a.186.186 0 00-.186-.186h-2.119a.185.185 0 00-.185.185v1.888c0 .102.083.185.185.185m-2.954-5.43h2.118a.186.186 0 00.186-.186V3.574a.186.186 0 00-.186-.185h-2.118a.185.185 0 00-.185.185v1.888c0 .102.082.185.185.185m0 2.716h2.118a.187.187 0 00.186-.186V6.29a.186.186 0 00-.186-.185h-2.118a.185.185 0 00-.185.185v1.887c0 .102.082.185.185.186m-2.93 0h2.12a.186.186 0 00.184-.186V6.29a.185.185 0 00-.185-.185H8.1a.185.185 0 00-.185.185v1.887c0 .102.083.185.185.186m-2.964 0h2.119a.186.186 0 00.185-.186V6.29a.185.185 0 00-.185-.185H5.136a.186.186 0 00-.186.185v1.887c0 .102.084.185.186.186m5.893 2.715h2.118a.186.186 0 00.186-.185V9.006a.186.186 0 00-.186-.186h-2.118a.185.185 0 00-.185.185v1.888c0 .102.082.185.185.185m-2.93 0h2.12a.185.185 0 00.184-.185V9.006a.185.185 0 00-.184-.186h-2.12a.185.185 0 00-.184.185v1.888c0 .102.083.185.185.185m-2.964 0h2.119a.185.185 0 00.185-.185V9.006a.185.185 0 00-.184-.186h-2.12a.186.186 0 00-.186.186v1.887c0 .102.084.185.186.185m-2.92 0h2.12a.185.185 0 00.184-.185V9.006a.185.185 0 00-.184-.186h-2.12a.185.185 0 00-.184.185v1.888c0 .102.082.185.185.185M23.763 9.89c-.065-.051-.672-.51-1.954-.51-.338.001-.676.03-1.01.087-.248-1.7-1.653-2.53-1.716-2.566l-.344-.199-.226.327c-.284.438-.49.922-.612 1.43-.23.97-.09 1.882.403 2.661-.595.332-1.55.413-1.744.42H.751a.751.751 0 00-.75.748 11.376 11.376 0 00.692 4.062c.545 1.428 1.355 2.48 2.41 3.124 1.18.723 3.1 1.137 5.275 1.137.983.003 1.963-.086 2.93-.266a12.248 12.248 0 003.823-1.389c.98-.567 1.86-1.288 2.61-2.136 1.252-1.418 1.998-2.997 2.553-4.4h.221c1.372 0 2.215-.549 2.68-1.009.309-.293.55-.65.707-1.046l.098-.288Z\"/></g>",
	"elixir": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#F3EEF6\" stroke=\"#E3D9E8\" stroke-width=\".5\"/><svg x=\"2.75\" y=\"2.75\" width=\"14.5\" height=\"14.5\" viewBox=\"0 0 128 128\" preserveAspectRatio=\"xMidYMid meet\"><linearGradient id=\"__DSH_CODE_ICON_INSTANCE__elixir-original-a\" gradientUnits=\"userSpaceOnUse\" x1=\"835.592\" y1=\"-36.546\" x2=\"821.211\" y2=\"553.414\" gradientTransform=\"matrix(.1297 0 0 .2 -46.03 17.198)\"><stop offset=\"0\" stop-color=\"#d9d8dc\"/><stop offset=\"1\" stop-color=\"#fff\" stop-opacity=\".385\"/></linearGradient><path fill-rule=\"evenodd\" clip-rule=\"evenodd\" fill=\"url(#__DSH_CODE_ICON_INSTANCE__elixir-original-a)\" d=\"M64.4.5C36.7 13.9 1.9 83.4 30.9 113.9c26.8 33.5 85.4 1.3 68.4-40.5-21.5-36-35-37.9-34.9-72.9z\"/><linearGradient id=\"__DSH_CODE_ICON_INSTANCE__elixir-original-b\" gradientUnits=\"userSpaceOnUse\" x1=\"942.357\" y1=\"-40.593\" x2=\"824.692\" y2=\"472.243\" gradientTransform=\"matrix(.1142 0 0 .2271 -47.053 17.229)\"><stop offset=\"0\" stop-color=\"#8d67af\" stop-opacity=\".672\"/><stop offset=\"1\" stop-color=\"#9f8daf\"/></linearGradient><path fill-rule=\"evenodd\" clip-rule=\"evenodd\" fill=\"url(#__DSH_CODE_ICON_INSTANCE__elixir-original-b)\" d=\"M64.4.2C36.8 13.6 1.9 82.9 31 113.5c10.7 12.4 28 16.5 37.7 9.1 26.4-18.8 7.4-53.1 10.4-78.5C68.1 33.9 64.2 11.3 64.4.2z\"/><linearGradient id=\"__DSH_CODE_ICON_INSTANCE__elixir-original-c\" gradientUnits=\"userSpaceOnUse\" x1=\"924.646\" y1=\"120.513\" x2=\"924.646\" y2=\"505.851\" gradientTransform=\"matrix(.1227 0 0 .2115 -46.493 17.206)\"><stop offset=\"0\" stop-color=\"#26053d\" stop-opacity=\".762\"/><stop offset=\"1\" stop-color=\"#b7b4b4\" stop-opacity=\".278\"/></linearGradient><path fill-rule=\"evenodd\" clip-rule=\"evenodd\" fill=\"url(#__DSH_CODE_ICON_INSTANCE__elixir-original-c)\" d=\"M56.7 4.3c-22.3 15.9-28.2 75-24.1 94.2 8.2 48.1 75.2 28.3 69.6-16.5-6-29.2-48.8-39.2-45.5-77.7z\"/><linearGradient id=\"__DSH_CODE_ICON_INSTANCE__elixir-original-d\" gradientUnits=\"userSpaceOnUse\" x1=\"428.034\" y1=\"198.448\" x2=\"607.325\" y2=\"559.255\" gradientTransform=\"matrix(.1848 0 0 .1404 -42.394 17.138)\"><stop offset=\"0\" stop-color=\"#91739f\" stop-opacity=\".46\"/><stop offset=\"1\" stop-color=\"#32054f\" stop-opacity=\".54\"/></linearGradient><path fill-rule=\"evenodd\" clip-rule=\"evenodd\" fill=\"url(#__DSH_CODE_ICON_INSTANCE__elixir-original-d)\" d=\"M78.8 49.8c10.4 13.4 12.7 22.6 6.8 27.9-27.7 19.4-61.3 7.4-54-37.3C22.1 63 4.5 96.8 43.3 101.6c20.8 3.6 54 2 58.9-16.1-.2-15.9-10.8-22.9-23.4-35.7z\"/><linearGradient id=\"__DSH_CODE_ICON_INSTANCE__elixir-original-e\" gradientUnits=\"userSpaceOnUse\" x1=\"907.895\" y1=\"540.636\" x2=\"590.242\" y2=\"201.281\" gradientTransform=\"matrix(.1418 0 0 .1829 -45.23 17.18)\"><stop offset=\"0\" stop-color=\"#463d49\" stop-opacity=\".331\"/><stop offset=\"1\" stop-color=\"#340a50\" stop-opacity=\".821\"/></linearGradient><path fill-rule=\"evenodd\" clip-rule=\"evenodd\" fill=\"url(#__DSH_CODE_ICON_INSTANCE__elixir-original-e)\" d=\"M38.1 36.4c-2.9 21.2 35.1 77.9 58.3 71-17.7 35.6-56.9-21.2-64-41.7 1.5-11 2.2-16.4 5.7-29.3z\"/><linearGradient id=\"__DSH_CODE_ICON_INSTANCE__elixir-original-f\" gradientUnits=\"userSpaceOnUse\" x1=\"1102.297\" y1=\"100.542\" x2=\"1008.071\" y2=\"431.648\" gradientTransform=\"matrix(.106 0 0 .2448 -47.595 17.242)\"><stop offset=\"0\" stop-color=\"#715383\" stop-opacity=\".145\"/><stop offset=\"1\" stop-color=\"#f4f4f4\" stop-opacity=\".234\"/></linearGradient><path fill-rule=\"evenodd\" clip-rule=\"evenodd\" fill=\"url(#__DSH_CODE_ICON_INSTANCE__elixir-original-f)\" d=\"M60.4 49.7c.8 7.9 3.9 20.5 0 28.8S38.7 102 43.6 115.3c11.4 24.8 37.1-4.4 36.9-19 1.1-11.8-6.6-38.7-1.8-52.5L76.5 41l-13.6-4c-2.2 3.2-3 7.5-2.5 12.7z\"/><linearGradient id=\"__DSH_CODE_ICON_INSTANCE__elixir-original-g\" gradientUnits=\"userSpaceOnUse\" x1=\"1354.664\" y1=\"140.06\" x2=\"1059.233\" y2=\"84.466\" gradientTransform=\"matrix(.09173 0 0 .2828 -48.536 17.28)\"><stop offset=\"0\" stop-color=\"#a5a1a8\" stop-opacity=\".356\"/><stop offset=\"1\" stop-color=\"#370c50\" stop-opacity=\".582\"/></linearGradient><path fill-rule=\"evenodd\" clip-rule=\"evenodd\" fill=\"url(#__DSH_CODE_ICON_INSTANCE__elixir-original-g)\" d=\"M65.3 10.8C36 27.4 48 53.4 49.3 81.6l19.1-55.4c-1.4-5.7-2.3-9.5-3.1-15.4z\"/><path fill-rule=\"evenodd\" clip-rule=\"evenodd\" fill=\"#330A4C\" fill-opacity=\".316\" d=\"M68.3 26.1c-14.8 11.7-14.1 31.3-18.6 54 8.1-21.3 4.1-38.2 18.6-54z\"/><path fill-rule=\"evenodd\" clip-rule=\"evenodd\" fill=\"#FFF\" d=\"M45.8 119.7c8 1.1 12.1 2.2 12.5 3 .3 4.2-11.1 1.2-12.5-3z\"/><path fill-rule=\"evenodd\" clip-rule=\"evenodd\" fill=\"#EDEDED\" fill-opacity=\".603\" d=\"M49.8 10.8c-6.9 7.7-14.4 21.8-18.2 29.7-1 6.5-.5 15.7.6 23.5.9-18.2 7.5-39.2 17.6-53.2z\"/></svg>",
	"env": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#ECD53F\"/><text x=\"10\" y=\"12.9\" text-anchor=\"middle\" font-family=\"Arial,sans-serif\" font-size=\"5.7\" font-weight=\"900\" fill=\"#24292F\">.ENV</text>",
	"erlang": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#FAEDF1\" stroke=\"#EED6DE\" stroke-width=\".5\"/><svg x=\"2.75\" y=\"2.75\" width=\"14.5\" height=\"14.5\" viewBox=\"0 0 128 128\" preserveAspectRatio=\"xMidYMid meet\"><path d=\"M20.7 103.9C11 93.5 5.2 79.2 5.3 62.1 5.2 47 10 34 18.2 24.1H1v79.7l19.7.1zm90.4 0c4.2-4.5 8-9.8 11.4-15.9l-19-9.5c-6.7 10.8-16.4 20.8-29.9 20.9-19.6-.1-27.3-16.9-27.3-38.5h73.3c.1-2.4.1-3.6 0-4.7.5-12.9-2.9-23.7-9.1-32.1H127v79.7l-15.9.1zM47.5 42.4c.8-9.8 8.5-16.3 17.6-16.4 9.1 0 15.7 6.6 15.9 16.4H47.5z\" fill=\"#A90533\"/></svg>",
	"flutter": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#EEF7FD\" stroke=\"#D7EAF6\" stroke-width=\".5\"/><svg x=\"2.75\" y=\"2.75\" width=\"14.5\" height=\"14.5\" viewBox=\"0 0 128 128\" preserveAspectRatio=\"xMidYMid meet\"><g fill=\"#3FB6D3\"><path d=\"M12.3 64.2L76.3 0h39.4L32.1 83.6zM76.3 128h39.4L81.6 93.9l34.1-34.8H76.3L42.2 93.5z\"/></g><path fill=\"#27AACD\" d=\"M81.6 93.9l-20-20-19.4 19.6 19.4 19.6z\"/><path fill=\"#19599A\" d=\"M115.7 128L81.6 93.9l-20 19.2L76.3 128z\"/><linearGradient id=\"__DSH_CODE_ICON_INSTANCE__flutter-original-a\" gradientUnits=\"userSpaceOnUse\" x1=\"59.365\" y1=\"116.36\" x2=\"86.825\" y2=\"99.399\"><stop offset=\"0\" stop-color=\"#1b4e94\"/><stop offset=\".63\" stop-color=\"#1a5497\"/><stop offset=\"1\" stop-color=\"#195a9b\"/></linearGradient><path fill=\"url(#__DSH_CODE_ICON_INSTANCE__flutter-original-a)\" d=\"M61.6 113.1l30.8-8.4-10.8-10.8z\"/></svg>",
	"git": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#FFF0EC\" stroke=\"#DDE2E8\" stroke-width=\".5\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#F05032\" d=\"M13.09 23.549a1.54 1.54 0 0 1-2.18 0L.451 13.089a1.54 1.54 0 0 1 0-2.179l7.191-7.19 2.733 2.733a1.85 1.85 0 0 0 .964 2.326v6.66a1.849 1.849 0 1 0 1.54 0V8.957l2.508 2.508a1.85 1.85 0 1 0 1.09-1.09l-2.634-2.634a1.85 1.85 0 0 0-2.378-2.377L8.73 2.63 10.91.451a1.54 1.54 0 0 1 2.179 0l10.459 10.46a1.54 1.54 0 0 1 0 2.179z\"/></g>",
	"go": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#E7F9FC\" stroke=\"#DDE2E8\" stroke-width=\".5\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#00ADD8\" d=\"M1.811 10.231c-.047 0-.058-.023-.035-.059l.246-.315c.023-.035.081-.058.128-.058h4.172c.046 0 .058.035.035.07l-.199.303c-.023.036-.082.07-.117.07zM.047 11.306c-.047 0-.059-.023-.035-.058l.245-.316c.023-.035.082-.058.129-.058h5.328c.047 0 .07.035.058.07l-.093.28c-.012.047-.058.07-.105.07zm2.828 1.075c-.047 0-.059-.035-.035-.07l.163-.292c.023-.035.07-.07.117-.07h2.337c.047 0 .07.035.07.082l-.023.28c0 .047-.047.082-.082.082zm12.129-2.36c-.736.187-1.239.327-1.963.514-.176.046-.187.058-.34-.117-.174-.199-.303-.327-.548-.444-.737-.362-1.45-.257-2.115.175-.795.514-1.204 1.274-1.192 2.22.011.935.654 1.706 1.577 1.835.795.105 1.46-.175 1.987-.77.105-.13.198-.27.315-.434H10.47c-.245 0-.304-.152-.222-.35.152-.362.432-.97.596-1.274a.315.315 0 01.292-.187h4.253c-.023.316-.023.631-.07.947a4.983 4.983 0 01-.958 2.29c-.841 1.11-1.94 1.8-3.33 1.986-1.145.152-2.209-.07-3.143-.77-.865-.655-1.356-1.52-1.484-2.595-.152-1.274.222-2.419.993-3.424.83-1.086 1.928-1.776 3.272-2.02 1.098-.2 2.15-.07 3.096.571.62.41 1.063.97 1.356 1.648.07.105.023.164-.117.2m3.868 6.461c-1.064-.024-2.034-.328-2.852-1.029a3.665 3.665 0 01-1.262-2.255c-.21-1.32.152-2.489.947-3.529.853-1.122 1.881-1.706 3.272-1.95 1.192-.21 2.314-.095 3.33.595.923.63 1.496 1.484 1.648 2.605.198 1.578-.257 2.863-1.344 3.962-.771.783-1.718 1.273-2.805 1.495-.315.06-.63.07-.934.106zm2.78-4.72c-.011-.153-.011-.27-.034-.387-.21-1.157-1.274-1.81-2.384-1.554-1.087.245-1.788.935-2.045 2.033-.21.912.234 1.835 1.075 2.21.643.28 1.285.244 1.905-.07.923-.48 1.425-1.228 1.484-2.233z\"/></g>",
	"graphql": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#FCEAF6\" stroke=\"#DDE2E8\" stroke-width=\".5\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#E10098\" d=\"M12.002 0a2.138 2.138 0 1 0 0 4.277 2.138 2.138 0 1 0 0-4.277zm8.54 4.931a2.138 2.138 0 1 0 0 4.277 2.138 2.138 0 1 0 0-4.277zm0 9.862a2.138 2.138 0 1 0 0 4.277 2.138 2.138 0 1 0 0-4.277zm-8.54 4.931a2.138 2.138 0 1 0 0 4.276 2.138 2.138 0 1 0 0-4.276zm-8.542-4.93a2.138 2.138 0 1 0 0 4.276 2.138 2.138 0 1 0 0-4.277zm0-9.863a2.138 2.138 0 1 0 0 4.277 2.138 2.138 0 1 0 0-4.277zm8.542-3.378L2.953 6.777v10.448l9.049 5.224 9.047-5.224V6.777zm0 1.601 7.66 13.27H4.34zm-1.387.371L3.97 15.037V7.363zm2.774 0 6.646 3.838v7.674zM5.355 17.44h13.293l-6.646 3.836z\"/></g>",
	"haskell": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#F3F0F7\" stroke=\"#E1D9EA\" stroke-width=\".5\"/><svg x=\"2.75\" y=\"2.75\" width=\"14.5\" height=\"14.5\" viewBox=\"0 0 128 128\" preserveAspectRatio=\"xMidYMid meet\"><path fill=\"#463B63\" d=\"M0 110.2L30.1 65 0 19.9h22.6L52.7 65l-30.1 45.1H0z\"/><path fill=\"#5E5187\" d=\"M30.1 110.2L60.2 65 30.1 19.9h22.6l60.2 90.3H90.4L71.5 81.9l-18.8 28.2H30.1z\"/><path fill=\"#904F8C\" d=\"M102.9 83.8l-10-15.1H128v15.1h-25.1zM87.8 61.3l-10-15.1H128v15.1H87.8z\"/></svg>",
	"ini": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#6E7781\"/><text x=\"10\" y=\"13.2\" text-anchor=\"middle\" font-family=\"Arial,sans-serif\" font-size=\"7.2\" font-weight=\"800\" fill=\"#fff\">INI</text>",
	"java": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#F4F7FA\" stroke=\"#D9E2E8\" stroke-width=\".5\"/><svg x=\"2.5\" y=\"2.5\" width=\"15\" height=\"15\" viewBox=\"0 0 128 128\" preserveAspectRatio=\"xMidYMid meet\"><path fill=\"#0074BD\" d=\"M47.617 98.12s-4.767 2.774 3.397 3.71c9.892 1.13 14.947.968 25.845-1.092 0 0 2.871 1.795 6.873 3.351-24.439 10.47-55.308-.607-36.115-5.969zm-2.988-13.665s-5.348 3.959 2.823 4.805c10.567 1.091 18.91 1.18 33.354-1.6 0 0 1.993 2.025 5.132 3.131-29.542 8.64-62.446.68-41.309-6.336z\"/><path fill=\"#EA2D2E\" d=\"M69.802 61.271c6.025 6.935-1.58 13.17-1.58 13.17s15.289-7.891 8.269-17.777c-6.559-9.215-11.587-13.792 15.635-29.58 0 .001-42.731 10.67-22.324 34.187z\"/><path fill=\"#0074BD\" d=\"M102.123 108.229s3.529 2.91-3.888 5.159c-14.102 4.272-58.706 5.56-71.094.171-4.451-1.938 3.899-4.625 6.526-5.192 2.739-.593 4.303-.485 4.303-.485-4.953-3.487-32.013 6.85-13.743 9.815 49.821 8.076 90.817-3.637 77.896-9.468zM49.912 70.294s-22.686 5.389-8.033 7.348c6.188.828 18.518.638 30.011-.326 9.39-.789 18.813-2.474 18.813-2.474s-3.308 1.419-5.704 3.053c-23.042 6.061-67.544 3.238-54.731-2.958 10.832-5.239 19.644-4.643 19.644-4.643zm40.697 22.747c23.421-12.167 12.591-23.86 5.032-22.285-1.848.385-2.677.72-2.677.72s.688-1.079 2-1.543c14.953-5.255 26.451 15.503-4.823 23.725 0-.002.359-.327.468-.617z\"/><path fill=\"#EA2D2E\" d=\"M76.491 1.587S89.459 14.563 64.188 34.51c-20.266 16.006-4.621 25.13-.007 35.559-11.831-10.673-20.509-20.07-14.688-28.815C58.041 28.42 81.722 22.195 76.491 1.587z\"/><path fill=\"#0074BD\" d=\"M52.214 126.021c22.476 1.437 57-.8 57.817-11.436 0 0-1.571 4.032-18.577 7.231-19.186 3.612-42.854 3.191-56.887.874 0 .001 2.875 2.381 17.647 3.331z\"/></svg>",
	"javascript": "<defs><clipPath id=\"__DSH_CODE_ICON_INSTANCE__a\"><rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\"/></clipPath></defs><g clip-path=\"url(#__DSH_CODE_ICON_INSTANCE__a)\"><svg x=\"1\" y=\"1\" width=\"18\" height=\"18\" viewBox=\"0 0 128 128\" preserveAspectRatio=\"xMidYMid meet\"><path fill=\"#F0DB4F\" d=\"M1.408 1.408h125.184v125.185H1.408z\"/><path fill=\"#323330\" d=\"M116.347 96.736c-.917-5.711-4.641-10.508-15.672-14.981-3.832-1.761-8.104-3.022-9.377-5.926-.452-1.69-.512-2.642-.226-3.665.821-3.32 4.784-4.355 7.925-3.403 2.023.678 3.938 2.237 5.093 4.724 5.402-3.498 5.391-3.475 9.163-5.879-1.381-2.141-2.118-3.129-3.022-4.045-3.249-3.629-7.676-5.498-14.756-5.355l-3.688.477c-3.534.893-6.902 2.748-8.877 5.235-5.926 6.724-4.236 18.492 2.975 23.335 7.104 5.332 17.54 6.545 18.873 11.531 1.297 6.104-4.486 8.08-10.234 7.378-4.236-.881-6.592-3.034-9.139-6.949-4.688 2.713-4.688 2.713-9.508 5.485 1.143 2.499 2.344 3.63 4.26 5.795 9.068 9.198 31.76 8.746 35.83-5.176.165-.478 1.261-3.666.38-8.581zM69.462 58.943H57.753l-.048 30.272c0 6.438.333 12.34-.714 14.149-1.713 3.558-6.152 3.117-8.175 2.427-2.059-1.012-3.106-2.451-4.319-4.485-.333-.584-.583-1.036-.667-1.071l-9.52 5.83c1.583 3.249 3.915 6.069 6.902 7.901 4.462 2.678 10.459 3.499 16.731 2.059 4.082-1.189 7.604-3.652 9.448-7.401 2.666-4.915 2.094-10.864 2.07-17.444.06-10.735.001-21.468.001-32.237z\"/></svg></g>",
	"json": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#F4F4F4\" stroke=\"#DDDDDD\" stroke-width=\".5\"/><svg x=\"2.75\" y=\"2.75\" width=\"14.5\" height=\"14.5\" viewBox=\"0 0 128 128\" preserveAspectRatio=\"xMidYMid meet\"><linearGradient id=\"__DSH_CODE_ICON_INSTANCE__a\" x1=\"-670.564\" x2=\"-583.105\" y1=\"-280.831\" y2=\"-368.306\" gradientTransform=\"matrix(.9988 0 0 -.9987 689.011 -259.008)\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\"/><stop offset=\"1\" stop-color=\"#fff\"/></linearGradient><path fill=\"url(#__DSH_CODE_ICON_INSTANCE__a)\" fill-rule=\"evenodd\" d=\"M63.895 94.303c27.433 37.398 54.281-10.438 54.241-39.205-.046-34.012-34.518-53.021-54.263-53.021C32.182 2.077 2 28.269 2 64.105 2 103.937 36.596 126 63.873 126c-6.172-.889-26.742-5.296-27.019-52.674-.186-32.044 10.453-44.846 26.974-39.214.37.137 18.223 7.18 18.223 30.187 0 22.908-18.156 30.004-18.156 30.004z\" clip-rule=\"evenodd\"/><linearGradient id=\"__DSH_CODE_ICON_INSTANCE__b\" x1=\"-579.148\" x2=\"-666.607\" y1=\"-364.34\" y2=\"-276.873\" gradientTransform=\"matrix(.9988 0 0 -.9987 689.011 -259.008)\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\"/><stop offset=\"1\" stop-color=\"#fff\"/></linearGradient><path fill=\"url(#__DSH_CODE_ICON_INSTANCE__b)\" fill-rule=\"evenodd\" d=\"M63.863 34.086C45.736 27.838 23.53 42.778 23.53 72.703 23.53 121.565 59.739 126 64.128 126 95.818 126 126 99.808 126 63.972 126 24.14 91.404 2.077 64.127 2.077c7.555-1.046 40.719 8.176 40.719 53.504 0 29.559-24.764 45.651-40.87 38.776-.37-.137-18.223-7.18-18.223-30.187 0-22.91 18.11-30.085 18.11-30.084z\" clip-rule=\"evenodd\"/></svg>",
	"kotlin": "<defs><linearGradient id=\"__DSH_CODE_ICON_INSTANCE__k\" x1=\"1\" y1=\"19\" x2=\"19\" y2=\"1\"><stop stop-color=\"#0095D5\"/><stop offset=\".5\" stop-color=\"#7F52FF\"/><stop offset=\"1\" stop-color=\"#F88909\"/></linearGradient></defs><rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"url(#__DSH_CODE_ICON_INSTANCE__k)\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#FFFFFF\" d=\"M24 24H0V0h24L12 12Z\"/></g>",
	"lua": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#ECECF7\" stroke=\"#DDE2E8\" stroke-width=\".5\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#000080\" d=\"M.38 10.377l-.272-.037c-.048.344-.082.695-.101 1.041l.275.016c.018-.34.051-.682.098-1.02zM4.136 3.289l-.184-.205c-.258.232-.509.48-.746.734l.202.188c.231-.248.476-.49.728-.717zM5.769 2.059l-.146-.235c-.296.186-.586.385-.863.594l.166.219c.27-.203.554-.399.843-.578zM1.824 18.369c.185.297.384.586.593.863l.22-.164c-.205-.271-.399-.555-.58-.844l-.233.145zM1.127 16.402l-.255.104c.129.318.274.635.431.943l.005.01.245-.125-.005-.01c-.153-.301-.295-.611-.421-.922zM.298 9.309l.269.063c.076-.332.168-.664.272-.986l-.261-.087c-.108.332-.202.672-.28 1.01zM.274 12.42l-.275.01c.012.348.04.699.083 1.043l.273-.033c-.042-.336-.069-.68-.081-1.02zM.256 14.506c.073.34.162.682.264 1.014l.263-.08c-.1-.326-.187-.658-.258-.99l-.269.056zM11.573.275L11.563 0c-.348.012-.699.039-1.044.082l.034.273c.338-.041.68-.068 1.02-.08zM23.221 8.566c.1.326.186.66.256.992l.27-.059c-.072-.34-.16-.682-.262-1.014l-.264.081zM17.621 1.389c-.309-.164-.627-.314-.947-.449l-.107.252c.314.133.625.281.926.439l.128-.242zM15.693.572c-.332-.105-.67-.199-1.01-.277l-.063.268c.332.076.664.168.988.273l.085-.264zM6.674 1.545c.298-.15.606-.291.916-.418L7.486.873c-.317.127-.632.272-.937.428l-.015.008.125.244.015-.008zM23.727 11.588l.275-.01a11.797 11.797 0 0 0-.082-1.045l-.273.033c.041.338.068.682.08 1.022zM13.654.105c-.346-.047-.696-.08-1.043-.098l-.014.273c.339.018.683.051 1.019.098l.038-.273zM9.544.527l-.058-.27c-.34.072-.681.16-1.014.264l.081.262c.325-.099.659-.185.991-.256zM1.921 5.469l.231.15c.185-.285.384-.566.592-.834l-.217-.17c-.213.276-.417.563-.606.854zM.943 7.318l.253.107c.132-.313.28-.625.439-.924l-.243-.128c-.163.307-.314.625-.449.945zM18.223 21.943l.145.234c.295-.186.586-.385.863-.594l-.164-.219c-.272.204-.557.4-.844.579zM21.248 19.219l.217.17c.215-.273.418-.561.607-.854l-.23-.148c-.186.285-.385.564-.594.832zM19.855 20.715l.184.203c.258-.23.51-.479.746-.732l-.201-.188c-.23.248-.477.488-.729.717zM22.359 17.504l.244.129c.162-.307.314-.625.449-.945l-.254-.107a11.27 11.27 0 0 1-.439.923zM23.617 13.629l.273.039c.049-.346.082-.695.102-1.043l-.275-.014c-.018.338-.051.682-.1 1.018zM23.156 15.621l.264.086c.107-.332.201-.67.279-1.01l-.268-.063c-.077.333-.169.665-.275.987zM22.453 6.672c.154.303.297.617.424.932l.256-.104c-.131-.322-.277-.643-.436-.953l-.244.125zM8.296 23.418c.331.107.67.201 1.009.279l.062-.268c-.331-.076-.663-.168-.986-.273l-.085.262zM10.335 23.889c.345.049.696.082 1.043.102l.014-.275c-.339-.018-.682-.051-1.019-.098l-.038.271zM17.326 22.449c-.303.154-.613.297-.926.424l.104.256c.318-.131.639-.275.947-.434l.004-.002-.123-.246-.006.002zM4.613 21.467c.274.213.562.418.854.605l.149-.23c-.285-.184-.565-.385-.833-.592l-.17.217zM12.417 23.725l.009.275c.348-.014.699-.041 1.045-.084l-.035-.271c-.336.041-.68.068-1.019.08zM6.37 22.604c.307.162.625.314.946.449l.107-.254c-.313-.133-.624-.279-.924-.439l-.129.244zM3.083 20.041c.233.258.48.51.734.746l.188-.201c-.249-.23-.49-.477-.717-.729l-.205.184zM14.445 23.475l.059.27c.34-.074.68-.162 1.014-.266l-.082-.262c-.325.099-.659.185-.991.258zM21.18.129A2.689 2.689 0 1 0 21.18 5.507 2.689 2.689 0 1 0 21.18.129zM15.324 15.447c0 .471.314.66.852.66.67 0 1.297-.396 1.297-1.016v-.645c-.23.107-.379.141-1.107.24-.735.109-1.042.306-1.042.761zM12 2.818c-5.07 0-9.18 4.109-9.18 9.18 0 5.068 4.11 9.18 9.18 9.18 5.07 0 9.18-4.111 9.18-9.18 0-5.07-4.11-9.18-9.18-9.18zm-2.487 13.77H5.771v-6.023h.769v5.346h2.974v.677zm4.13 0h-.619v-.67c-.405.57-.811.793-1.446.793-.843 0-1.38-.463-1.38-1.182v-3.271h.686v3c0 .52.347.85.893.85.719 0 1.181-.578 1.181-1.461v-2.389h.686v4.33zm-.53-8.393c0-1.484 1.205-2.689 2.689-2.689s2.688 1.205 2.688 2.689-1.203 2.688-2.688 2.688-2.689-1.203-2.689-2.688zm5.567 7.856v.52c-.223.059-.33.074-.471.074-.34 0-.637-.238-.711-.57-.381.406-.918.637-1.471.637-.877 0-1.422-.463-1.422-1.248 0-.527.256-.916.76-1.123.266-.107.414-.141 1.389-.264.545-.066.719-.191.719-.48v-.182c0-.412-.348-.645-.967-.645-.645 0-.957.24-1.016.77h-.693c.041-1 .686-1.404 1.734-1.404 1.066 0 1.627.412 1.627 1.182v2.412c0 .215.133.338.373.338.041-.002.074-.002.149-.017z\"/></g>",
	"makefile": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#427819\"/><path fill=\"#fff\" d=\"m5 4.5 2.3 2.3 2.3-2.3L11 5.9 8.7 8.2l2.4 2.4L9.7 12l-2.4-2.4L5 11.9 3.6 10.5l2.3-2.3-2.3-2.3zm7 6.5h4v1.5h-4zm0 2.8h4v1.5h-4z\"/>",
	"node": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#EDF7EA\" stroke=\"#DDE2E8\" stroke-width=\".5\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#539E43\" d=\"M11.998,24c-0.321,0-0.641-0.084-0.922-0.247l-2.936-1.737c-0.438-0.245-0.224-0.332-0.08-0.383 c0.585-0.203,0.703-0.25,1.328-0.604c0.065-0.037,0.151-0.023,0.218,0.017l2.256,1.339c0.082,0.045,0.197,0.045,0.272,0l8.795-5.076 c0.082-0.047,0.134-0.141,0.134-0.238V6.921c0-0.099-0.053-0.192-0.137-0.242l-8.791-5.072c-0.081-0.047-0.189-0.047-0.271,0 L3.075,6.68C2.99,6.729,2.936,6.825,2.936,6.921v10.15c0,0.097,0.054,0.189,0.139,0.235l2.409,1.392 c1.307,0.654,2.108-0.116,2.108-0.89V7.787c0-0.142,0.114-0.253,0.256-0.253h1.115c0.139,0,0.255,0.112,0.255,0.253v10.021 c0,1.745-0.95,2.745-2.604,2.745c-0.508,0-0.909,0-2.026-0.551L2.28,18.675c-0.57-0.329-0.922-0.945-0.922-1.604V6.921 c0-0.659,0.353-1.275,0.922-1.603l8.795-5.082c0.557-0.315,1.296-0.315,1.848,0l8.794,5.082c0.57,0.329,0.924,0.944,0.924,1.603 v10.15c0,0.659-0.354,1.273-0.924,1.604l-8.794,5.078C12.643,23.916,12.324,24,11.998,24z M19.099,13.993 c0-1.9-1.284-2.406-3.987-2.763c-2.731-0.361-3.009-0.548-3.009-1.187c0-0.528,0.235-1.233,2.258-1.233 c1.807,0,2.473,0.389,2.747,1.607c0.024,0.115,0.129,0.199,0.247,0.199h1.141c0.071,0,0.138-0.031,0.186-0.081 c0.048-0.054,0.074-0.123,0.067-0.196c-0.177-2.098-1.571-3.076-4.388-3.076c-2.508,0-4.004,1.058-4.004,2.833 c0,1.925,1.488,2.457,3.895,2.695c2.88,0.282,3.103,0.703,3.103,1.269c0,0.983-0.789,1.402-2.642,1.402 c-2.327,0-2.839-0.584-3.011-1.742c-0.02-0.124-0.126-0.215-0.253-0.215h-1.137c-0.141,0-0.254,0.112-0.254,0.253 c0,1.482,0.806,3.248,4.655,3.248C17.501,17.007,19.099,15.91,19.099,13.993z\"/></g>",
	"objective-c": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#438EFF\"/><text x=\"10\" y=\"13.2\" text-anchor=\"middle\" font-family=\"Arial,sans-serif\" font-size=\"7.2\" font-weight=\"800\" fill=\"#fff\">OC</text>",
	"perl": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#EAF2F7\" stroke=\"#DDE2E8\" stroke-width=\".5\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#0073A1\" d=\"M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0m.157 1.103a10.91 10.91 0 0 1 9.214 5.404c-1.962.152-3.156 1.698-5.132 3.553-2.81 2.637-4.562.582-5.288-.898-.447-1.004-.847-2.117-1.544-2.769A.4.4 0 0 1 9.3 6.02l.08-.37a.083.083 0 0 0-.074-.1c-.33-.022-.601.093-.84.368a2.5 2.5 0 0 0-.375-.064c-.863-.093-1.036.345-1.873.345H5.81c-.758 0-1.391.361-1.7.892-.248.424-.257.884.15.93-.126.445.292.62 1.224.192 0 0 .733.421 1.749.421.549 0 .712.087.914.967.486 2.138 2.404 5.655 6.282 5.655l.118.166c.659.934.86 2.113.48 3.184-.307.867-.697 1.531-.697 1.531q.01.178.01.349c0 .81-.175 1.553-.387 2.23a10.91 10.91 0 0 1-11.989-6.342A10.91 10.91 0 0 1 7.608 2.01a10.9 10.9 0 0 1 4.55-.907M7.524 6.47c.288 0 .575.231.477.272a.4.4 0 0 1-.1.02.38.38 0 0 1-.375.327.384.384 0 0 1-.378-.326.4.4 0 0 1-.101-.02c-.098-.042.19-.273.477-.273m10.193 10.49q.05 0 .101.007.326.054.694.096.135.01.269.026a13.4 13.4 0 0 0 2.846-.007 10.9 10.9 0 0 1-2.007 2.705c-.11-.23-.547-1.19-.573-2.196q-.156-.01-.313-.026-.13-.014-.256-.022a18 18 0 0 1-.735-.102h-.003c-.032 0-.06.01-.074.035l-.003.012q-.081.265-.182.544c.428 1.084.652 2.078.652 2.078.14.22.258.432.363.64a11 11 0 0 1-2.168 1.264 11 11 0 0 1-1.205.426 13.3 13.3 0 0 1 1.055-2.531s.678-1.445 1.027-2.564v-.004a.55.55 0 0 1 .512-.38\"/></g>",
	"php": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#F0EFF8\" stroke=\"#DDDCEB\" stroke-width=\".5\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#777BB4\" d=\"M7.01 10.207h-.944l-.515 2.648h.838c.556 0 .97-.105 1.242-.314.272-.21.455-.559.55-1.049.092-.47.05-.802-.124-.995-.175-.193-.523-.29-1.047-.29zM12 5.688C5.373 5.688 0 8.514 0 12s5.373 6.313 12 6.313S24 15.486 24 12c0-3.486-5.373-6.312-12-6.312zm-3.26 7.451c-.261.25-.575.438-.917.551-.336.108-.765.164-1.285.164H5.357l-.327 1.681H3.652l1.23-6.326h2.65c.797 0 1.378.209 1.744.628.366.418.476 1.002.33 1.752a2.836 2.836 0 0 1-.305.847c-.143.255-.33.49-.561.703zm4.024.715l.543-2.799c.063-.318.039-.536-.068-.651-.107-.116-.336-.174-.687-.174H11.46l-.704 3.625H9.388l1.23-6.327h1.367l-.327 1.682h1.218c.767 0 1.295.134 1.586.401s.378.7.263 1.299l-.572 2.944h-1.389zm7.597-2.265a2.782 2.782 0 0 1-.305.847c-.143.255-.33.49-.561.703a2.44 2.44 0 0 1-.917.551c-.336.108-.765.164-1.286.164h-1.18l-.327 1.682h-1.378l1.23-6.326h2.649c.797 0 1.378.209 1.744.628.366.417.477 1.001.331 1.751zM17.766 10.207h-.943l-.516 2.648h.838c.557 0 .971-.105 1.242-.314.272-.21.455-.559.551-1.049.092-.47.049-.802-.125-.995s-.524-.29-1.047-.29z\"/></g>",
	"powershell": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#2671BE\"/><path fill=\"#fff\" fill-opacity=\".16\" d=\"M5.5 4h11l-3.5 12H2z\"/><path d=\"m6.5 6.5 3 3-4.2 3.2m4 1h4\" fill=\"none\" stroke=\"#fff\" stroke-width=\"1.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>",
	"protobuf": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#4285F4\"/><path fill=\"none\" stroke=\"#fff\" stroke-width=\"1.2\" stroke-linejoin=\"round\" d=\"m10 3.5 6 3.3v6.4l-6 3.3-6-3.3V6.8z\"/><path fill=\"#fff\" d=\"M6.5 6.5h4.4c2.3 0 3.6 1.2 3.6 3.1s-1.3 3.1-3.6 3.1H9v2H6.5zM9 8.4v2.4h1.6c.8 0 1.2-.4 1.2-1.2s-.4-1.2-1.2-1.2z\"/>",
	"python": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#F2F4F7\" stroke=\"#D5DBE5\" stroke-width=\".5\"/><g transform=\"matrix(.126 0 0 .126 2.30 2.24)\"><path fill=\"#3776AB\" d=\"M 60.510156,6.3979729 C 55.926503,6.4192712 51.549217,6.8101906 47.697656,7.4917229 C 36.35144,9.4962267 34.291407,13.691825 34.291406,21.429223 L 34.291406,31.647973 L 61.103906,31.647973 L 61.103906,35.054223 L 34.291406,35.054223 L 24.228906,35.054223 C 16.436447,35.054223 9.6131468,39.73794 7.4789058,48.647973 C 5.0170858,58.860939 4.9078907,65.233996 7.4789058,75.897973 C 9.3848341,83.835825 13.936449,89.491721 21.728906,89.491723 L 30.947656,89.491723 L 30.947656,77.241723 C 30.947656,68.391821 38.6048,60.585475 47.697656,60.585473 L 74.478906,60.585473 C 81.933857,60.585473 87.885159,54.447309 87.885156,46.960473 L 87.885156,21.429223 C 87.885156,14.162884 81.755176,8.7044455 74.478906,7.4917229 C 69.872919,6.7249976 65.093809,6.3766746 60.510156,6.3979729 z M 46.010156,14.616723 C 48.779703,14.616723 51.041406,16.915369 51.041406,19.741723 C 51.041404,22.558059 48.779703,24.835473 46.010156,24.835473 C 43.23068,24.835472 40.978906,22.558058 40.978906,19.741723 C 40.978905,16.91537 43.23068,14.616723 46.010156,14.616723 z \"/><path fill=\"#FFD43B\" d=\"M 91.228906,35.054223 L 91.228906,46.960473 C 91.228906,56.191228 83.403011,63.960472 74.478906,63.960473 L 47.697656,63.960473 C 40.361823,63.960473 34.291407,70.238956 34.291406,77.585473 L 34.291406,103.11672 C 34.291406,110.38306 40.609994,114.65704 47.697656,116.74172 C 56.184987,119.23733 64.323893,119.68835 74.478906,116.74172 C 81.229061,114.78733 87.885159,110.85411 87.885156,103.11672 L 87.885156,92.897973 L 61.103906,92.897973 L 61.103906,89.491723 L 87.885156,89.491723 L 101.29141,89.491723 C 109.08387,89.491723 111.98766,84.056315 114.69765,75.897973 C 117.49698,67.499087 117.37787,59.422197 114.69765,48.647973 C 112.77187,40.890532 109.09378,35.054223 101.29141,35.054223 L 91.228906,35.054223 z M 76.166406,99.710473 C 78.945884,99.710476 81.197656,101.98789 81.197656,104.80422 C 81.197654,107.63057 78.945881,109.92922 76.166406,109.92922 C 73.396856,109.92922 71.135156,107.63057 71.135156,104.80422 C 71.135158,101.98789 73.396853,99.710473 76.166406,99.710473 z \"/></g>",
	"r": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#EEF2F6\" stroke=\"#DDE2E8\" stroke-width=\".5\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#276DC3\" d=\"M12 2.746c-6.627 0-12 3.599-12 8.037 0 3.897 4.144 7.144 9.64 7.88V16.26c-2.924-.915-4.925-2.755-4.925-4.877 0-3.035 4.084-5.494 9.12-5.494 5.038 0 8.757 1.683 8.757 5.494 0 1.976-.999 3.379-2.662 4.272.09.066.174.128.258.216.169.149.25.363.372.544 2.128-1.45 3.44-3.437 3.44-5.631 0-4.44-5.373-8.038-12-8.038zm-2.111 4.99v13.516l4.093-.002-.002-5.291h1.1c.225 0 .321.066.549.25.272.22.715.982.715.982l2.164 4.063 4.627-.002-2.864-4.826s-.086-.193-.265-.383a2.22 2.22 0 00-.582-.416c-.422-.214-1.149-.434-1.149-.434s3.578-.264 3.578-3.826c0-3.562-3.744-3.63-3.744-3.63zm4.127 2.93l2.478.002s1.149-.062 1.149 1.127c0 1.165-1.149 1.17-1.149 1.17h-2.478zm1.754 6.119c-.494.049-1.012.079-1.54.088v1.807a16.622 16.622 0 002.37-.473l-.471-.891s-.108-.183-.248-.394c-.039-.054-.08-.098-.111-.137z\"/></g>",
	"react": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#20232A\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#61DAFB\" d=\"M14.23 12.004a2.236 2.236 0 0 1-2.235 2.236 2.236 2.236 0 0 1-2.236-2.236 2.236 2.236 0 0 1 2.235-2.236 2.236 2.236 0 0 1 2.236 2.236zm2.648-10.69c-1.346 0-3.107.96-4.888 2.622-1.78-1.653-3.542-2.602-4.887-2.602-.41 0-.783.093-1.106.278-1.375.793-1.683 3.264-.973 6.365C1.98 8.917 0 10.42 0 12.004c0 1.59 1.99 3.097 5.043 4.03-.704 3.113-.39 5.588.988 6.38.32.187.69.275 1.102.275 1.345 0 3.107-.96 4.888-2.624 1.78 1.654 3.542 2.603 4.887 2.603.41 0 .783-.09 1.106-.275 1.374-.792 1.683-3.263.973-6.365C22.02 15.096 24 13.59 24 12.004c0-1.59-1.99-3.097-5.043-4.032.704-3.11.39-5.587-.988-6.38-.318-.184-.688-.277-1.092-.278zm-.005 1.09v.006c.225 0 .406.044.558.127.666.382.955 1.835.73 3.704-.054.46-.142.945-.25 1.44-.96-.236-2.006-.417-3.107-.534-.66-.905-1.345-1.727-2.035-2.447 1.592-1.48 3.087-2.292 4.105-2.295zm-9.77.02c1.012 0 2.514.808 4.11 2.28-.686.72-1.37 1.537-2.02 2.442-1.107.117-2.154.298-3.113.538-.112-.49-.195-.964-.254-1.42-.23-1.868.054-3.32.714-3.707.19-.09.4-.127.563-.132zm4.882 3.05c.455.468.91.992 1.36 1.564-.44-.02-.89-.034-1.345-.034-.46 0-.915.01-1.36.034.44-.572.895-1.096 1.345-1.565zM12 8.1c.74 0 1.477.034 2.202.093.406.582.802 1.203 1.183 1.86.372.64.71 1.29 1.018 1.946-.308.655-.646 1.31-1.013 1.95-.38.66-.773 1.288-1.18 1.87-.728.063-1.466.098-2.21.098-.74 0-1.477-.035-2.202-.093-.406-.582-.802-1.204-1.183-1.86-.372-.64-.71-1.29-1.018-1.946.303-.657.646-1.313 1.013-1.954.38-.66.773-1.286 1.18-1.868.728-.064 1.466-.098 2.21-.098zm-3.635.254c-.24.377-.48.763-.704 1.16-.225.39-.435.782-.635 1.174-.265-.656-.49-1.31-.676-1.947.64-.15 1.315-.283 2.015-.386zm7.26 0c.695.103 1.365.23 2.006.387-.18.632-.405 1.282-.66 1.933-.2-.39-.41-.783-.64-1.174-.225-.392-.465-.774-.705-1.146zm3.063.675c.484.15.944.317 1.375.498 1.732.74 2.852 1.708 2.852 2.476-.005.768-1.125 1.74-2.857 2.475-.42.18-.88.342-1.355.493-.28-.958-.646-1.956-1.1-2.98.45-1.017.81-2.01 1.085-2.964zm-13.395.004c.278.96.645 1.957 1.1 2.98-.45 1.017-.812 2.01-1.086 2.964-.484-.15-.944-.318-1.37-.5-1.732-.737-2.852-1.706-2.852-2.474 0-.768 1.12-1.742 2.852-2.476.42-.18.88-.342 1.356-.494zm11.678 4.28c.265.657.49 1.312.676 1.948-.64.157-1.316.29-2.016.39.24-.375.48-.762.705-1.158.225-.39.435-.788.636-1.18zm-9.945.02c.2.392.41.783.64 1.175.23.39.465.772.705 1.143-.695-.102-1.365-.23-2.006-.386.18-.63.406-1.282.66-1.933zM17.92 16.32c.112.493.2.968.254 1.423.23 1.868-.054 3.32-.714 3.708-.147.09-.338.128-.563.128-1.012 0-2.514-.807-4.11-2.28.686-.72 1.37-1.536 2.02-2.44 1.107-.118 2.154-.3 3.113-.54zm-11.83.01c.96.234 2.006.415 3.107.532.66.905 1.345 1.727 2.035 2.446-1.595 1.483-3.092 2.295-4.11 2.295-.22-.005-.406-.05-.553-.132-.666-.38-.955-1.834-.73-3.703.054-.46.142-.944.25-1.438zm4.56.64c.44.02.89.034 1.345.034.46 0 .915-.01 1.36-.034-.44.572-.895 1.095-1.345 1.565-.455-.47-.91-.993-1.36-1.565z\"/></g>",
	"ruby": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#FCEDEC\" stroke=\"#DDE2E8\" stroke-width=\".5\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#CC342D\" d=\"M20.156.083c3.033.525 3.893 2.598 3.829 4.77L24 4.822 22.635 22.71 4.89 23.926h.016C3.433 23.864.15 23.729 0 19.139l1.645-3 2.819 6.586.503 1.172 2.805-9.144-.03.007.016-.03 9.255 2.956-1.396-5.431-.99-3.9 8.82-.569-.615-.51L16.5 2.114 20.159.073l-.003.01zM0 19.089zM5.13 5.073c3.561-3.533 8.157-5.621 9.922-3.84 1.762 1.777-.105 6.105-3.673 9.636-3.563 3.532-8.103 5.734-9.864 3.957-1.766-1.777.045-6.217 3.612-9.75l.003-.003z\"/></g>",
	"rust": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#F3E6DD\" stroke=\"#DDE2E8\" stroke-width=\".5\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#2B2B2B\" d=\"M23.8346 11.7033l-1.0073-.6236a13.7268 13.7268 0 00-.0283-.2936l.8656-.8069a.3483.3483 0 00-.1154-.578l-1.1066-.414a8.4958 8.4958 0 00-.087-.2856l.6904-.9587a.3462.3462 0 00-.2257-.5446l-1.1663-.1894a9.3574 9.3574 0 00-.1407-.2622l.49-1.0761a.3437.3437 0 00-.0274-.3361.3486.3486 0 00-.3006-.154l-1.1845.0416a6.7444 6.7444 0 00-.1873-.2268l.2723-1.153a.3472.3472 0 00-.417-.4172l-1.1532.2724a14.0183 14.0183 0 00-.2278-.1873l.0415-1.1845a.3442.3442 0 00-.49-.328l-1.076.491c-.0872-.0476-.1742-.0952-.2623-.1407l-.1903-1.1673A.3483.3483 0 0016.256.955l-.9597.6905a8.4867 8.4867 0 00-.2855-.086l-.414-1.1066a.3483.3483 0 00-.5781-.1154l-.8069.8666a9.2936 9.2936 0 00-.2936-.0284L12.2946.1683a.3462.3462 0 00-.5892 0l-.6236 1.0073a13.7383 13.7383 0 00-.2936.0284L9.9803.3374a.3462.3462 0 00-.578.1154l-.4141 1.1065c-.0962.0274-.1903.0567-.2855.086L7.744.955a.3483.3483 0 00-.5447.2258L7.009 2.348a9.3574 9.3574 0 00-.2622.1407l-1.0762-.491a.3462.3462 0 00-.49.328l.0416 1.1845a7.9826 7.9826 0 00-.2278.1873L3.8413 3.425a.3472.3472 0 00-.4171.4171l.2713 1.1531c-.0628.075-.1255.1509-.1863.2268l-1.1845-.0415a.3462.3462 0 00-.328.49l.491 1.0761a9.167 9.167 0 00-.1407.2622l-1.1662.1894a.3483.3483 0 00-.2258.5446l.6904.9587a13.303 13.303 0 00-.087.2855l-1.1065.414a.3483.3483 0 00-.1155.5781l.8656.807a9.2936 9.2936 0 00-.0283.2935l-1.0073.6236a.3442.3442 0 000 .5892l1.0073.6236c.008.0982.0182.1964.0283.2936l-.8656.8079a.3462.3462 0 00.1155.578l1.1065.4141c.0273.0962.0567.1914.087.2855l-.6904.9587a.3452.3452 0 00.2268.5447l1.1662.1893c.0456.088.0922.1751.1408.2622l-.491 1.0762a.3462.3462 0 00.328.49l1.1834-.0415c.0618.0769.1235.1528.1873.2277l-.2713 1.1541a.3462.3462 0 00.4171.4161l1.153-.2713c.075.0638.151.1255.2279.1863l-.0415 1.1845a.3442.3442 0 00.49.327l1.0761-.49c.087.0486.1741.0951.2622.1407l.1903 1.1662a.3483.3483 0 00.5447.2268l.9587-.6904a9.299 9.299 0 00.2855.087l.414 1.1066a.3452.3452 0 00.5781.1154l.8079-.8656c.0972.0111.1954.0203.2936.0294l.6236 1.0073a.3472.3472 0 00.5892 0l.6236-1.0073c.0982-.0091.1964-.0183.2936-.0294l.8069.8656a.3483.3483 0 00.578-.1154l.4141-1.1066a8.4626 8.4626 0 00.2855-.087l.9587.6904a.3452.3452 0 00.5447-.2268l.1903-1.1662c.088-.0456.1751-.0931.2622-.1407l1.0762.49a.3472.3472 0 00.49-.327l-.0415-1.1845a6.7267 6.7267 0 00.2267-.1863l1.1531.2713a.3472.3472 0 00.4171-.416l-.2713-1.1542c.0628-.0749.1255-.1508.1863-.2278l1.1845.0415a.3442.3442 0 00.328-.49l-.49-1.076c.0475-.0872.0951-.1742.1407-.2623l1.1662-.1893a.3483.3483 0 00.2258-.5447l-.6904-.9587.087-.2855 1.1066-.414a.3462.3462 0 00.1154-.5781l-.8656-.8079c.0101-.0972.0202-.1954.0283-.2936l1.0073-.6236a.3442.3442 0 000-.5892zm-6.7413 8.3551a.7138.7138 0 01.2986-1.396.714.714 0 11-.2997 1.396zm-.3422-2.3142a.649.649 0 00-.7715.5l-.3573 1.6685c-1.1035.501-2.3285.7795-3.6193.7795a8.7368 8.7368 0 01-3.6951-.814l-.3574-1.6684a.648.648 0 00-.7714-.499l-1.473.3158a8.7216 8.7216 0 01-.7613-.898h7.1676c.081 0 .1356-.0141.1356-.088v-2.536c0-.074-.0536-.0881-.1356-.0881h-2.0966v-1.6077h2.2677c.2065 0 1.1065.0587 1.394 1.2088.0901.3533.2875 1.5044.4232 1.8729.1346.413.6833 1.2381 1.2685 1.2381h3.5716a.7492.7492 0 00.1296-.0131 8.7874 8.7874 0 01-.8119.9526zM6.8369 20.024a.714.714 0 11-.2997-1.396.714.714 0 01.2997 1.396zM4.1177 8.9972a.7137.7137 0 11-1.304.5791.7137.7137 0 011.304-.579zm-.8352 1.9813l1.5347-.6824a.65.65 0 00.33-.8585l-.3158-.7147h1.2432v5.6025H3.5669a8.7753 8.7753 0 01-.2834-3.348zm6.7343-.5437V8.7836h2.9601c.153 0 1.0792.1772 1.0792.8697 0 .575-.7107.7815-1.2948.7815zm10.7574 1.4862c0 .2187-.008.4363-.0243.651h-.9c-.09 0-.1265.0586-.1265.1477v.413c0 .973-.5487 1.1846-1.0296 1.2382-.4576.0517-.9648-.1913-1.0275-.4717-.2704-1.5186-.7198-1.8436-1.4305-2.4034.8817-.5599 1.799-1.386 1.799-2.4915 0-1.1936-.819-1.9458-1.3769-2.3153-.7825-.5163-1.6491-.6195-1.883-.6195H5.4682a8.7651 8.7651 0 014.907-2.7699l1.0974 1.151a.648.648 0 00.9182.0213l1.227-1.1743a8.7753 8.7753 0 016.0044 4.2762l-.8403 1.8982a.652.652 0 00.33.8585l1.6178.7188c.0283.2875.0425.577.0425.8717zm-9.3006-9.5993a.7128.7128 0 11.984 1.0316.7137.7137 0 01-.984-1.0316zm8.3389 6.71a.7107.7107 0 01.9395-.3625.7137.7137 0 11-.9405.3635z\"/></g>",
	"scala": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#FCECEB\" stroke=\"#DDE2E8\" stroke-width=\".5\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#DC322F\" d=\"M4.589 24c4.537 0 13.81-1.516 14.821-3v-5.729c-.957 1.408-10.284 2.912-14.821 2.912V24zM4.589 16.365c4.537 0 13.81-1.516 14.821-3V7.636c-.957 1.408-10.284 2.912-14.821 2.912v5.817zM4.589 8.729c4.537 0 13.81-1.516 14.821-3V0C18.453 1.408 9.126 2.912 4.589 2.912v5.817z\"/></g>",
	"shell": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#303642\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#7EE787\" d=\"M21.038,4.9l-7.577-4.498C13.009,0.134,12.505,0,12,0c-0.505,0-1.009,0.134-1.462,0.403L2.961,4.9 C2.057,5.437,1.5,6.429,1.5,7.503v8.995c0,1.073,0.557,2.066,1.462,2.603l7.577,4.497C10.991,23.866,11.495,24,12,24 c0.505,0,1.009-0.134,1.461-0.402l7.577-4.497c0.904-0.537,1.462-1.529,1.462-2.603V7.503C22.5,6.429,21.943,5.437,21.038,4.9z M15.17,18.946l0.013,0.646c0.001,0.078-0.05,0.167-0.111,0.198l-0.383,0.22c-0.061,0.031-0.111-0.007-0.112-0.085L14.57,19.29 c-0.328,0.136-0.66,0.169-0.872,0.084c-0.04-0.016-0.057-0.075-0.041-0.142l0.139-0.584c0.011-0.046,0.036-0.092,0.069-0.121 c0.012-0.011,0.024-0.02,0.036-0.026c0.022-0.011,0.043-0.014,0.062-0.006c0.229,0.077,0.521,0.041,0.802-0.101 c0.357-0.181,0.596-0.545,0.592-0.907c-0.003-0.328-0.181-0.465-0.613-0.468c-0.55,0.001-1.064-0.107-1.072-0.917 c-0.007-0.667,0.34-1.361,0.889-1.8l-0.007-0.652c-0.001-0.08,0.048-0.168,0.111-0.2l0.37-0.236 c0.061-0.031,0.111,0.007,0.112,0.087l0.006,0.653c0.273-0.109,0.511-0.138,0.726-0.088c0.047,0.012,0.067,0.076,0.048,0.151 l-0.144,0.578c-0.011,0.044-0.036,0.088-0.065,0.116c-0.012,0.012-0.025,0.021-0.038,0.028c-0.019,0.01-0.038,0.013-0.057,0.009 c-0.098-0.022-0.332-0.073-0.699,0.113c-0.385,0.195-0.52,0.53-0.517,0.778c0.003,0.297,0.155,0.387,0.681,0.396 c0.7,0.012,1.003,0.318,1.01,1.023C16.105,17.747,15.736,18.491,15.17,18.946z M19.143,17.859c0,0.06-0.008,0.116-0.058,0.145 l-1.916,1.164c-0.05,0.029-0.09,0.004-0.09-0.056v-0.494c0-0.06,0.037-0.093,0.087-0.122l1.887-1.129 c0.05-0.029,0.09-0.004,0.09,0.056V17.859z M20.459,6.797l-7.168,4.427c-0.894,0.523-1.553,1.109-1.553,2.187v8.833 c0,0.645,0.26,1.063,0.66,1.184c-0.131,0.023-0.264,0.039-0.398,0.039c-0.42,0-0.833-0.114-1.197-0.33L3.226,18.64 c-0.741-0.44-1.201-1.261-1.201-2.142V7.503c0-0.881,0.46-1.702,1.201-2.142l7.577-4.498c0.363-0.216,0.777-0.33,1.197-0.33 c0.419,0,0.833,0.114,1.197,0.33l7.577,4.498c0.624,0.371,1.046,1.013,1.164,1.732C21.686,6.557,21.12,6.411,20.459,6.797z\"/></g>",
	"solidity": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#F0F0F0\" stroke=\"#DDE2E8\" stroke-width=\".5\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#363636\" d=\"M4.409 6.608L7.981.255l3.572 6.353H4.409zM8.411 0l3.569 6.348L15.552 0H8.411zm4.036 17.392l3.572 6.354 3.575-6.354h-7.147zm-.608-10.284h-7.43l3.715 6.605 3.715-6.605zm.428-.25h7.428L15.982.255l-3.715 6.603zM15.589 24l-3.569-6.349L8.448 24h7.141zm-3.856-6.858H4.306l3.712 6.603 3.715-6.603zm.428-.25h7.433l-3.718-6.605-3.715 6.605z\"/></g>",
	"sql": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#336791\"/><ellipse cx=\"10\" cy=\"5.5\" rx=\"5.8\" ry=\"2.1\" fill=\"#fff\"/><path fill=\"#fff\" fill-opacity=\".88\" d=\"M4.2 5.5v8.9c0 1.2 2.6 2.1 5.8 2.1s5.8-.9 5.8-2.1V5.5c0 1.2-2.6 2.1-5.8 2.1s-5.8-.9-5.8-2.1z\"/><path d=\"M4.2 9.2c0 1.2 2.6 2.1 5.8 2.1s5.8-.9 5.8-2.1M4.2 12.9c0 1.2 2.6 2.1 5.8 2.1s5.8-.9 5.8-2.1\" fill=\"none\" stroke=\"#336791\" stroke-opacity=\".7\" stroke-width=\".7\"/>",
	"svelte": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#FFF0EB\" stroke=\"#DDE2E8\" stroke-width=\".5\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#FF3E00\" d=\"M10.354 21.125a4.44 4.44 0 0 1-4.765-1.767 4.109 4.109 0 0 1-.703-3.107 3.898 3.898 0 0 1 .134-.522l.105-.321.287.21a7.21 7.21 0 0 0 2.186 1.092l.208.063-.02.208a1.253 1.253 0 0 0 .226.83 1.337 1.337 0 0 0 1.435.533 1.231 1.231 0 0 0 .343-.15l5.59-3.562a1.164 1.164 0 0 0 .524-.778 1.242 1.242 0 0 0-.211-.937 1.338 1.338 0 0 0-1.435-.533 1.23 1.23 0 0 0-.343.15l-2.133 1.36a4.078 4.078 0 0 1-1.135.499 4.44 4.44 0 0 1-4.765-1.766 4.108 4.108 0 0 1-.702-3.108 3.855 3.855 0 0 1 1.742-2.582l5.589-3.563a4.072 4.072 0 0 1 1.135-.499 4.44 4.44 0 0 1 4.765 1.767 4.109 4.109 0 0 1 .703 3.107 3.943 3.943 0 0 1-.134.522l-.105.321-.286-.21a7.204 7.204 0 0 0-2.187-1.093l-.208-.063.02-.207a1.255 1.255 0 0 0-.226-.831 1.337 1.337 0 0 0-1.435-.532 1.231 1.231 0 0 0-.343.15L8.62 9.368a1.162 1.162 0 0 0-.524.778 1.24 1.24 0 0 0 .211.937 1.338 1.338 0 0 0 1.435.533 1.235 1.235 0 0 0 .344-.151l2.132-1.36a4.067 4.067 0 0 1 1.135-.498 4.44 4.44 0 0 1 4.765 1.766 4.108 4.108 0 0 1 .702 3.108 3.857 3.857 0 0 1-1.742 2.583l-5.589 3.562a4.072 4.072 0 0 1-1.135.499m10.358-17.95C18.484-.015 14.082-.96 10.9 1.068L5.31 4.63a6.412 6.412 0 0 0-2.896 4.295 6.753 6.753 0 0 0 .666 4.336 6.43 6.43 0 0 0-.96 2.396 6.833 6.833 0 0 0 1.168 5.167c2.229 3.19 6.63 4.135 9.812 2.108l5.59-3.562a6.41 6.41 0 0 0 2.896-4.295 6.756 6.756 0 0 0-.665-4.336 6.429 6.429 0 0 0 .958-2.396 6.831 6.831 0 0 0-1.167-5.168Z\"/></g>",
	"swift": "<defs><clipPath id=\"__DSH_CODE_ICON_INSTANCE__a\"><rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\"/></clipPath></defs><g clip-path=\"url(#__DSH_CODE_ICON_INSTANCE__a)\"><svg x=\"1\" y=\"1\" width=\"18\" height=\"18\" viewBox=\"0 0 128 128\" preserveAspectRatio=\"xMidYMid meet\"><path fill=\"#f05138\" d=\"M126.33 34.06a39.32 39.32 0 00-.79-7.83 28.78 28.78 0 00-2.65-7.58 28.84 28.84 0 00-4.76-6.32 23.42 23.42 0 00-6.62-4.55 27.27 27.27 0 00-7.68-2.53c-2.65-.51-5.56-.51-8.21-.76H30.25a45.46 45.46 0 00-6.09.51 21.82 21.82 0 00-5.82 1.52c-.53.25-1.32.51-1.85.76a33.82 33.82 0 00-5 3.28c-.53.51-1.06.76-1.59 1.26a22.41 22.41 0 00-4.76 6.32 23.61 23.61 0 00-2.65 7.58 78.5 78.5 0 00-.79 7.83v60.39a39.32 39.32 0 00.79 7.83 28.78 28.78 0 002.65 7.58 28.84 28.84 0 004.76 6.32 23.42 23.42 0 006.62 4.55 27.27 27.27 0 007.68 2.53c2.65.51 5.56.51 8.21.76h63.22a45.08 45.08 0 008.21-.76 27.27 27.27 0 007.68-2.53 30.13 30.13 0 006.62-4.55 22.41 22.41 0 004.76-6.32 23.61 23.61 0 002.65-7.58 78.49 78.49 0 00.79-7.83V34.06z\"/><path fill=\"#fefefe\" d=\"M85 96.5c-11.11 6.13-26.38 6.76-41.75.47A64.53 64.53 0 0113.84 73a50 50 0 0010.85 6.32c15.87 7.1 31.73 6.61 42.9 0-15.9-11.66-29.4-26.82-39.46-39.2a43.47 43.47 0 01-5.29-6.82c12.16 10.61 31.5 24 38.38 27.79a271.77 271.77 0 01-27-32.34 266.8 266.8 0 0044.47 34.87c.71.38 1.26.7 1.7 1a32.7 32.7 0 001.21-3.51c3.71-12.89-.53-27.54-9.79-39.67C93.25 33.81 106 57.05 100.66 76.51c-.14.53-.29 1-.45 1.55l.19.22c10.59 12.63 7.68 26 6.35 23.5C101 91 90.37 94.33 85 96.5z\"/></svg></g>",
	"toml": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#F6EEEA\" stroke=\"#DDE2E8\" stroke-width=\".5\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#9C4121\" d=\"M.014 0h5.34v2.652H2.888v18.681h2.468V24H.015V0Zm17.622 5.049v2.78h-4.274v12.935h-3.008V7.83H6.059V5.05h11.577ZM23.986 24h-5.34v-2.652h2.467V2.667h-2.468V0h5.34v24Z\"/></g>",
	"typescript": "<defs><clipPath id=\"__DSH_CODE_ICON_INSTANCE__a\"><rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\"/></clipPath></defs><g clip-path=\"url(#__DSH_CODE_ICON_INSTANCE__a)\"><svg x=\"1\" y=\"1\" width=\"18\" height=\"18\" viewBox=\"0 0 128 128\" preserveAspectRatio=\"xMidYMid meet\"><path fill=\"#fff\" d=\"M22.67 47h99.67v73.67H22.67z\"/><path data-name=\"original\" fill=\"#007acc\" d=\"M1.5 63.91v62.5h125v-125H1.5zm100.73-5a15.56 15.56 0 017.82 4.5 20.58 20.58 0 013 4c0 .16-5.4 3.81-8.69 5.85-.12.08-.6-.44-1.13-1.23a7.09 7.09 0 00-5.87-3.53c-3.79-.26-6.23 1.73-6.21 5a4.58 4.58 0 00.54 2.34c.83 1.73 2.38 2.76 7.24 4.86 8.95 3.85 12.78 6.39 15.16 10 2.66 4 3.25 10.46 1.45 15.24-2 5.2-6.9 8.73-13.83 9.9a38.32 38.32 0 01-9.52-.1 23 23 0 01-12.72-6.63c-1.15-1.27-3.39-4.58-3.25-4.82a9.34 9.34 0 011.15-.73L82 101l3.59-2.08.75 1.11a16.78 16.78 0 004.74 4.54c4 2.1 9.46 1.81 12.16-.62a5.43 5.43 0 00.69-6.92c-1-1.39-3-2.56-8.59-5-6.45-2.78-9.23-4.5-11.77-7.24a16.48 16.48 0 01-3.43-6.25 25 25 0 01-.22-8c1.33-6.23 6-10.58 12.82-11.87a31.66 31.66 0 019.49.26zm-29.34 5.24v5.12H56.66v46.23H45.15V69.26H28.88v-5a49.19 49.19 0 01.12-5.17C29.08 59 39 59 51 59h21.83z\"/></svg></g>",
	"vue": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#ECF8F3\" stroke=\"#D5EAE0\" stroke-width=\".5\"/><path fill=\"#41B883\" d=\"M3.5 5h3.2l3.3 5.7L13.3 5h3.2L10 16z\"/><path fill=\"#35495E\" d=\"M6.7 5H9l1 1.8L11 5h2.3L10 10.7z\"/>",
	"wasm": "<defs><clipPath id=\"__DSH_CODE_ICON_INSTANCE__a\"><rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\"/></clipPath></defs><g clip-path=\"url(#__DSH_CODE_ICON_INSTANCE__a)\"><svg x=\"1\" y=\"1\" width=\"18\" height=\"18\" viewBox=\"0 0 128 128\" preserveAspectRatio=\"xMidYMid meet\"><path fill=\"#654ff0\" d=\"M.223.222v127.555h127.555V.222H78.594c.014.227.036.455.036.686 0 8.08-6.55 14.626-14.63 14.626-8.078 0-14.625-6.546-14.625-14.626 0-.231.022-.459.031-.686zm29.595 68.746h8.445l5.782 30.738h.107l6.968-30.738h7.908l6.265 31.119h.106l6.597-31.119h8.284l-10.765 45.156H61.12l-6.213-30.738H54.8l-6.7 30.738h-8.557zm59.994 0h13.334l13.284 45.156h-8.77l-2.879-10.051H89.59l-2.212 10.05h-8.5ZM94.895 80.1l-3.684 16.57h11.473L98.448 80.1Z\"/></svg></g>",
	"xml": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#EAF3FA\" stroke=\"#DDE2E8\" stroke-width=\".5\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#005FAD\" d=\"M4.345 7.053c-.495.02-.44.725-.536 1.081-.157.583-.3 1.325-.347 1.926-.046.585-.008 1.127.066 1.719.058.46.191.767.07.89-.108.11-3.216 2.962-3.466 3.123-.26.169-.08.584.069.817.157.246.23.373.557.33.306-.042.405-.409.583-.606.228-.252 2.421-2.401 2.616-2.401.077.544.367 1.064.67 1.513.15.222.314.439.505.629.175.175.4.317.587.45.44.024.795-.301.35-.67-.17-.14-.735-.971-.927-1.43-.18-.43-.574-1.076-.146-1.428 1.494-1.23 3.72-2.262 4.247-2.313-.257 1.024-1.356 3.048-1.757 4.012-.14.333-.231.732-.185 1.094.055.434.383.774.587.806.417-.023.7-.387.946-.645.343-.357.634-.685.974-1.043.339-.356.672-.731.971-1.07.184-.207.674-.713.963-.713-.11.693-.716 1.552-.839 2.254-.125.716.531 1.596 1.217.956.623-.58 1.255-1.129 1.867-1.72.217-.208.175.037.224.242.05.208.176.91.275 1.1.18.346.496.592.897.598.362.006.727-.161.982-.414.19-.187.513-.699.154-.832-.23-.086-.217-.176-.495-.129-.172.029-.362.074-.507.179-.367-.003-.381-.89-.324-1.161.068-.327.207-.659.185-.998-.026-.418-.478-.69-.582-.72-.156-.076-.253.023-.458.212-.173.161-.363.332-.535.495-.34.322-.768.813-.942.813.305-.705.708-2.652-.643-2.48-.563.071-.95.377-1.394.71-.29.28-.683.641-.936.87-.236.216-.371.404-.496.404.132-.747 1.685-3.167.885-3.853-.158-.136-.313-.325-.515-.349a4.637 4.637 0 0 0-.833.19c-.565.18-2.78 1.28-4.19 2.289-.131.094-.214-.085-.231-.29-.087-1.058.199-2.19.496-3.188.208-.696-.557-1.225-.659-1.249zm18.177.874c-.166.364-.2.894-.248 1.319a24.307 24.307 0 0 0-1.246-.115c.238.296.691.588 1.056.724-.048.366-.434.67-.599 1.021.458-.127.676-.47.989-.821.362.22.791.627 1.26.636-.177-.376-.334-.695-.658-.966.269-.175.717-.362.924-.633-.345-.074-.718-.093-1.052-.015-.258-.284-.3-.772-.426-1.15zm-2.92.079c-.23.02-.613.49-.832.773-.807 1.039-1.542 3.15-1.661 3.542-.363 1.195-.502 2.672.28 3.722.456.612 1.258.66 2.041.434.405-.116.812-.406.95-.723.114-.263.174-.753-.404-.38-.224.145-.634.304-1.37.291-.247-.004-.651-.357-.76-.722-.192-.595-.11-1.393-.11-1.393.167-1.028.642-2.146 1.061-3.076.163-.36.658-1.259.842-1.546 0 0 .239-.373.131-.77-.031-.116-.091-.16-.168-.152zm3.072 2.976c-.12.264-.144.648-.18.956-.274-.031-.63-.066-.904-.083.172.215.501.426.766.525-.034.265-.314.486-.434.741.332-.092.49-.34.717-.596.263.16.575.456.914.462-.127-.273-.242-.504-.477-.701.195-.127.52-.262.67-.46a1.77 1.77 0 0 0-.763-.01c-.187-.206-.217-.56-.309-.834zm-1.123 2.422c-.083.183-.1.449-.125.662a12.6 12.6 0 0 0-.624-.058c.119.148.346.295.53.363-.025.184-.219.336-.301.513.23-.064.339-.236.496-.413.181.11.397.316.632.32-.088-.19-.168-.349-.33-.485.135-.087.36-.181.463-.317a1.22 1.22 0 0 0-.527-.008c-.13-.142-.151-.387-.214-.576z\"/></g>",
	"yaml": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#FCEEEF\" stroke=\"#F0D8DB\" stroke-width=\".5\"/><svg x=\"2.75\" y=\"2.75\" width=\"14.5\" height=\"14.5\" viewBox=\"0 0 128 128\" preserveAspectRatio=\"xMidYMid meet\">\n<polygon transform=\"matrix(.24805 0 0 .24805 .5 5.6287)\" points=\"87.702 137.67 0 0 63.25 0 119.02 88.646 175.24 0 235.79 0 143.98 137.67 143.98 224.95 87.702 224.95\"/>\n<path d=\"m82.428 49.149h-25.266l-5.1388 12.408h-11.188l23.659-55.798h11.444l22.699 55.798h-11.956l-4.2525-12.408zm-4.197-11.14-7.7455-20.476-8.6412 20.476z\" fill=\"#cb171e\"/>\n<polygon transform=\"matrix(.24805 0 0 .24805 .5 5.6287)\" points=\"87.701 250.18 87.701 470.65 135 470.65 135 318.57 184.51 420.79 221.74 420.79 272.94 314.98 272.94 470.6 318.32 470.6 318.32 250.18 256.36 250.18 201.38 349.88 149.02 250.18\"/>\n<polygon transform=\"matrix(.24805 0 0 .24805 .5 5.6287)\" points=\"512 422.74 512 422.74 395.64 422.74 395.64 250.12 347.44 250.12 347.44 469.65 512 469.65\"/>\n</svg>",
	"zig": "<rect x=\"1\" y=\"1\" width=\"18\" height=\"18\" rx=\"4\" fill=\"#FFF4DF\" stroke=\"#DDE2E8\" stroke-width=\".5\"/><g transform=\"translate(3 3) scale(.5833333333)\"><path fill=\"#E18A00\" d=\"m23.53 1.02-7.686 3.45h-7.06l-2.98 3.452h7.173L.47 22.98l7.681-3.607h7.065v-.002l2.978-3.45-7.148-.001 12.482-14.9zM0 4.47v14.901h1.883l2.98-3.45H3.451v-8h.942l2.824-3.45H0zm22.117 0-2.98 3.608h1.412v7.844h-.942l-2.98 3.45H24V4.47h-1.883z\"/></g>"
});
//#endregion
//#region lib/types/CodeFileIcon.js
/**
* Render one full-color square code-file glyph from the embedded icon set.
* @param props - Detailed code type, optional size, and optional CSS class.
* @returns The selected decorative SVG with its identifying palette intact.
*/
function CodeFileIcon({ type, size = 20, className }) {
	const instanceId = `dsh-code-icon-${React.useId().replaceAll(":", "")}`;
	return jsx("svg", {
		width: size,
		height: size,
		className,
		viewBox: "0 0 20 20",
		xmlns: "http://www.w3.org/2000/svg",
		"aria-hidden": true,
		dangerouslySetInnerHTML: { __html: CODE_FILE_ARTWORK[type].replaceAll(CODE_FILE_ICON_ID_TOKEN, instanceId) }
	});
}
const CODE_FILE_TYPE_SET = new Set([
	"angular",
	"c",
	"clojure",
	"cmake",
	"cpp",
	"csharp",
	"css",
	"dart",
	"docker",
	"elixir",
	"env",
	"erlang",
	"flutter",
	"git",
	"go",
	"graphql",
	"haskell",
	"ini",
	"java",
	"javascript",
	"json",
	"kotlin",
	"lua",
	"makefile",
	"node",
	"objective-c",
	"perl",
	"php",
	"powershell",
	"protobuf",
	"python",
	"r",
	"react",
	"ruby",
	"rust",
	"scala",
	"shell",
	"solidity",
	"sql",
	"svelte",
	"swift",
	"toml",
	"typescript",
	"vue",
	"wasm",
	"xml",
	"yaml",
	"zig"
]);
const FILE_NAME_TYPES = {
	".bash_profile": "shell",
	".bashrc": "shell",
	".env": "env",
	".gitattributes": "git",
	".gitconfig": "git",
	".gitignore": "git",
	".gitmodules": "git",
	".mailmap": "git",
	".profile": "shell",
	".zprofile": "shell",
	".zshrc": "shell",
	"bsdmakefile": "makefile",
	"cmakelists.txt": "cmake",
	"commit_editmsg": "git",
	"compose.yaml": "docker",
	"compose.yml": "docker",
	"docker-compose.yaml": "docker",
	"docker-compose.yml": "docker",
	"dockerfile": "docker",
	"gemfile": "ruby",
	"gnumakefile": "makefile",
	"guardfile": "ruby",
	"makefile": "makefile",
	"npm-shrinkwrap.json": "node",
	"package-lock.json": "node",
	"package.json": "node",
	"podfile": "ruby",
	"rakefile": "ruby"
};
const FILE_NAME_PREFIX_TYPES = [["dockerfile.", "docker"], [".env.", "env"]];
const FILE_NAME_SUFFIX_TYPES = [
	[".component.ts", "angular"],
	[".component.html", "angular"],
	[".directive.ts", "angular"],
	[".service.ts", "angular"],
	[".module.ts", "angular"],
	[".pipe.ts", "angular"],
	[".guard.ts", "angular"],
	[".interceptor.ts", "angular"],
	[".dockerfile", "docker"]
];
const EXTENSION_TYPES$1 = {
	"bash": "shell",
	"c": "c",
	"c++": "cpp",
	"cc": "cpp",
	"cfg": "ini",
	"cjs": "javascript",
	"clj": "clojure",
	"cljc": "clojure",
	"cljs": "clojure",
	"cmake": "cmake",
	"cpp": "cpp",
	"cs": "csharp",
	"csh": "shell",
	"css": "css",
	"csx": "csharp",
	"cts": "typescript",
	"cxx": "cpp",
	"dart": "dart",
	"dtd": "xml",
	"edn": "clojure",
	"env": "env",
	"erl": "erlang",
	"es6": "javascript",
	"escript": "erlang",
	"ex": "elixir",
	"exs": "elixir",
	"fish": "shell",
	"gemspec": "ruby",
	"go": "go",
	"gql": "graphql",
	"graphql": "graphql",
	"h": "c",
	"h++": "cpp",
	"hh": "cpp",
	"hpp": "cpp",
	"hrl": "erlang",
	"hs": "haskell",
	"hxx": "cpp",
	"ini": "ini",
	"ipp": "cpp",
	"java": "java",
	"js": "javascript",
	"json": "json",
	"json5": "json",
	"jsonc": "json",
	"jsx": "react",
	"ksh": "shell",
	"kt": "kotlin",
	"kts": "kotlin",
	"lhs": "haskell",
	"lua": "lua",
	"m": "objective-c",
	"mak": "makefile",
	"mjs": "javascript",
	"mk": "makefile",
	"mm": "objective-c",
	"mts": "typescript",
	"node": "node",
	"pch": "objective-c",
	"php": "php",
	"php3": "php",
	"php4": "php",
	"php5": "php",
	"phps": "php",
	"phtml": "php",
	"pl": "perl",
	"plist": "xml",
	"pm": "perl",
	"pod": "perl",
	"proto": "protobuf",
	"ps1": "powershell",
	"psd1": "powershell",
	"psm1": "powershell",
	"py": "python",
	"pyi": "python",
	"pyw": "python",
	"pyx": "python",
	"r": "r",
	"rake": "ruby",
	"rb": "ruby",
	"rmd": "r",
	"rs": "rust",
	"sc": "scala",
	"scala": "scala",
	"sh": "shell",
	"sol": "solidity",
	"sql": "sql",
	"svelte": "svelte",
	"swift": "swift",
	"t": "perl",
	"tcsh": "shell",
	"toml": "toml",
	"tpp": "cpp",
	"ts": "typescript",
	"tsx": "react",
	"vue": "vue",
	"wasm": "wasm",
	"wast": "wasm",
	"wat": "wasm",
	"xml": "xml",
	"xsd": "xml",
	"xsl": "xml",
	"xslt": "xml",
	"yaml": "yaml",
	"yml": "yaml",
	"zig": "zig",
	"zsh": "shell"
};
/**
* Test whether a resolved file type uses the full-color code-icon set.
* @param type - Resolved file-type string.
* @returns Whether the value is a detailed code-file type.
*/
function isCodeFileType(type) {
	return CODE_FILE_TYPE_SET.has(type);
}
/**
* Resolve the most specific code/configuration icon according to the supplied map priority.
* @param name - Lowercase basename.
* @param extension - Lowercase extension without the leading dot.
* @param context - Optional project-file snapshot for context-sensitive matches.
* @returns The detailed code type, or null when the traditional file classifier owns the path.
*/
function classifyCodeFileType(name, extension, context) {
	const exact = FILE_NAME_TYPES[name];
	if (exact !== void 0) return exact;
	for (const [prefix, type] of FILE_NAME_PREFIX_TYPES) if (name.startsWith(prefix)) return type;
	for (const [suffix, type] of FILE_NAME_SUFFIX_TYPES) if (name.endsWith(suffix)) return type;
	if (extension === "dart" && context !== void 0) {
		if ((Object.entries(context.files).find(([path]) => basename(path).toLowerCase() === "pubspec.yaml")?.[1])?.includes("flutter:") === true) return "flutter";
	}
	return EXTENSION_TYPES$1[extension] ?? null;
}
const EXTENSION_TYPES = {
	scss: "code",
	sass: "code",
	less: "code",
	vue: "code",
	svelte: "code",
	astro: "code",
	bat: "code",
	cmd: "code",
	csv: "excel",
	tsv: "excel",
	html: "html",
	htm: "html",
	png: "image",
	jpg: "image",
	jpeg: "image",
	gif: "image",
	svg: "image",
	webp: "image",
	avif: "image",
	bmp: "image",
	ico: "image",
	tif: "image",
	tiff: "image",
	heic: "image",
	heif: "image",
	md: "markdown",
	mdx: "markdown",
	markdown: "markdown",
	pdf: "pdf",
	ppt: "ppt",
	pptx: "ppt",
	key: "ppt",
	mp4: "video",
	mov: "video",
	m4v: "video",
	webm: "video",
	mkv: "video",
	avi: "video",
	mpg: "video",
	mpeg: "video",
	doc: "word",
	docx: "word",
	rtf: "word",
	odt: "word",
	pages: "word",
	xls: "excel",
	xlsx: "excel",
	xlsm: "excel",
	xlsb: "excel",
	xlt: "excel",
	xltx: "excel",
	xltm: "excel",
	ods: "excel",
	ots: "excel",
	fods: "excel",
	numbers: "excel"
};
const NAME_TYPES = {
	changelog: "markdown",
	contributing: "markdown",
	readme: "markdown"
};
/**
* Extract the final suffix from a file path without changing its case.
* A leading dot starts a suffix, while a missing or trailing dot returns an empty string.
* @param path - File path or basename using either path separator.
* @returns The characters after the basename's final dot.
*/
function fileExtension(path) {
	const name = basename(path);
	const dot = name.lastIndexOf(".");
	return dot < 0 ? "" : name.slice(dot + 1);
}
/**
* Classify a file path or name for file-card presentation.
* Matching is case-insensitive and applies code filename rules before extension rules;
* unknown names fall back to `other`.
* @param path - File path or basename using either path separator.
* @param context - Optional project files used by context-sensitive code mappings.
* @returns The file's closed presentation category.
*/
function classifyFileType(path, context) {
	const name = basename(path).toLowerCase();
	const extension = fileExtension(name).toLowerCase();
	return classifyCodeFileType(name, extension, context) ?? NAME_TYPES[name] ?? EXTENSION_TYPES[extension] ?? "other";
}
const FILE_BODY = "M8.48924 28H19.5108C21.6479 28 22.7165 28 23.5594 27.6509C24.6833 27.1853 25.5762 26.2924 26.0417 25.1685C26.3909 24.3256 26.3909 23.257 26.3909 21.1199V8.79443C26.3909 8.32877 26.3909 8.09593 26.3471 7.87507C26.2887 7.58058 26.173 7.30042 26.0067 7.05048C25.882 6.86303 25.7177 6.69799 25.3893 6.36792L20.0611 1.01354C19.7304 0.681235 19.5651 0.515081 19.3769 0.38885C19.126 0.220541 18.8443 0.103463 18.5481 0.0443412C18.3259 0 18.0915 0 17.6226 0H8.48924C6.35209 0 5.28351 0 4.4406 0.349145C3.31672 0.814671 2.4238 1.70759 1.95828 2.83147C1.60913 3.67438 1.60913 4.74296 1.60913 6.88011V21.1199C1.60913 23.257 1.60913 24.3256 1.95828 25.1685C2.4238 26.2924 3.31672 27.1853 4.4406 27.6509C5.28351 28 6.35209 28 8.48924 28Z";
const FILE_FOLD = "M26.3909 7.37445L19.0525 0V3.77445C19.0525 4.89271 19.0525 5.45184 19.2352 5.89289C19.4788 6.48096 19.946 6.94818 20.5341 7.19176C20.9751 7.37445 21.5342 7.37445 22.6525 7.37445H26.3909Z";
const FILE_MARK_TRANSFORM = "translate(14 16) scale(1.12) translate(-14 -16)";
const LARGE_FILE_MARK_TRANSFORM = "translate(14 16) scale(1.22) translate(-14 -16)";
const FOLDER_MARK_TRANSFORM = "translate(14 13.0693) scale(1.12) translate(-14 -13.0693)";
function FileGlyph({ size, className, children, markTransform, muted = false }) {
	return jsxs("svg", {
		width: size,
		height: size,
		className,
		viewBox: "0 0 28 28",
		fill: "none",
		xmlns: "http://www.w3.org/2000/svg",
		"aria-hidden": true,
		children: [
			jsx("path", {
				d: FILE_BODY,
				fill: "currentColor"
			}),
			muted ? jsx("path", {
				d: FILE_FOLD,
				fill: "var(--dsw-static-neutral-400)"
			}) : jsx("path", {
				d: FILE_FOLD,
				fill: "var(--dsw-static-neutral-00)",
				fillOpacity: ".7"
			}),
			children !== void 0 && jsx("g", {
				color: "var(--dsw-static-neutral-00)",
				"data-file-type-mark": true,
				transform: markTransform,
				children
			})
		]
	});
}
function FolderGlyph({ size, className }) {
	return jsxs("svg", {
		width: size,
		height: size,
		className,
		viewBox: "0 0 28 28",
		fill: "none",
		xmlns: "http://www.w3.org/2000/svg",
		"aria-hidden": true,
		children: [jsx("path", {
			d: "M2.80078 10.2112C2.80078 9.52802 2.80078 9.18642 2.85314 8.866C2.98648 8.05 3.36942 7.29538 3.94925 6.70595C4.17694 6.4745 4.45264 6.2728 5.00404 5.86939C5.29197 5.65874 5.43594 5.55342 5.58711 5.46632C5.97089 5.24521 6.39638 5.10618 6.83667 5.05803C7.01011 5.03906 7.18849 5.03906 7.54524 5.03906H11.6543C12.4669 5.03906 12.8732 5.03906 13.2599 5.13697C13.3882 5.16945 13.5143 5.20986 13.6375 5.25795C14.0091 5.40294 14.3398 5.63902 15.0012 6.1112L16.2632 7.01224C16.5526 7.21881 16.6972 7.3221 16.8598 7.38553C16.9137 7.40657 16.9689 7.42425 17.025 7.43846C17.1942 7.4813 17.372 7.4813 17.7275 7.4813H19.8008C22.0506 7.4813 23.1755 7.4813 23.9641 8.05425C24.2188 8.23928 24.4428 8.46326 24.6278 8.71794C25.2008 9.50654 25.2008 10.6315 25.2008 12.8813V18.7283C25.2008 20.9781 25.2008 22.1031 24.6278 22.8917C24.4428 23.1463 24.2188 23.3703 23.9641 23.5554C23.1755 24.1283 22.0506 24.1283 19.8008 24.1283H8.20077C5.95094 24.1283 4.82602 24.1283 4.03743 23.5554C3.78274 23.3703 3.55877 23.1463 3.37373 22.8917C2.80078 22.1031 2.80078 20.9781 2.80078 18.7283V10.2112Z",
			fill: "currentColor"
		}), jsx("g", {
			color: "var(--dsw-static-neutral-00)",
			"data-file-type-mark": true,
			transform: FOLDER_MARK_TRANSFORM,
			children: jsx("path", {
				d: "M6.31445 13.0693H21.6893",
				stroke: "currentColor",
				strokeWidth: "2.38"
			})
		})]
	});
}
function SpreadsheetGlyph({ size, className }) {
	return jsx(FileGlyph, {
		size,
		className,
		children: jsx("path", {
			d: "M14 11.5H11.4C10.5599 11.5 10.1399 11.5 9.81901 11.6635C9.53677 11.8073 9.3073 12.0368 9.16349 12.319C9 12.6399 9 13.0599 9 13.9V16.5M14 11.5H16.6C17.4401 11.5 17.8601 11.5 18.181 11.6635C18.4632 11.8073 18.6927 12.0368 18.8365 12.319C19 12.6399 19 13.0599 19 13.9V16.5M14 11.5V21.5M14 21.5H16.6C17.4401 21.5 17.8601 21.5 18.181 21.3365C18.4632 21.1927 18.6927 20.9632 18.8365 20.681C19 20.3601 19 19.9401 19 19.1V16.5M14 21.5H11.4C10.5599 21.5 10.1399 21.5 9.81901 21.3365C9.53677 21.1927 9.3073 20.9632 9.16349 20.681C9 20.3601 9 19.9401 9 19.1V16.5M19 16.5H9",
			stroke: "currentColor",
			strokeWidth: "1.2"
		})
	});
}
function glyph(type, size, className) {
	switch (type) {
		case "code": return jsxs(FileGlyph, {
			size,
			className,
			children: [
				jsx("path", {
					d: "M10.0053 13.126L7.0236 16.3788C6.96052 16.4476 6.96052 16.5532 7.0236 16.622L10.0053 19.8748",
					stroke: "currentColor",
					strokeWidth: "1.35"
				}),
				jsx("path", {
					d: "M17.9941 13.126L20.9759 16.3788C21.039 16.4476 21.039 16.5532 20.9759 16.622L17.9941 19.8748",
					stroke: "currentColor",
					strokeWidth: "1.35"
				}),
				jsx("path", {
					d: "M15.2652 12.957L12.7344 20.0433",
					stroke: "currentColor",
					strokeWidth: "1.35"
				})
			]
		});
		case "excel": return jsx(SpreadsheetGlyph, {
			size,
			className
		});
		case "folder": return jsx(FolderGlyph, {
			size,
			className
		});
		case "html": return jsx(FileGlyph, {
			size,
			className,
			markTransform: FILE_MARK_TRANSFORM,
			children: jsx("path", {
				fillRule: "evenodd",
				clipRule: "evenodd",
				d: "M13.9994 9.68298C17.212 9.68298 19.8167 12.2872 19.8168 15.4997C19.8168 18.7123 17.2121 21.3171 13.9994 21.3171C10.7869 21.3169 8.18274 18.7122 8.18274 15.4997C8.1829 12.2873 10.787 9.68315 13.9994 9.68298ZM9.26213 16.0247C9.47025 17.9241 10.7936 19.4876 12.5639 20.0463C12.42 19.7977 12.2952 19.5152 12.1879 19.2116C11.885 18.3541 11.693 17.2434 11.6424 16.0247H9.26213ZM16.3565 16.0247C16.3059 17.2434 16.1145 18.3542 15.8116 19.2116C15.7044 19.5151 15.5788 19.7971 15.435 20.0456C17.2054 19.487 18.5293 17.9242 18.7374 16.0247H16.3565ZM12.6938 16.0247C12.7439 17.1459 12.9212 18.1334 13.1784 18.8616C13.332 19.2962 13.503 19.61 13.6686 19.805C13.834 19.9996 13.9473 20.0256 13.9994 20.0258C14.0514 20.0258 14.1651 20.0002 14.331 19.805C14.4966 19.61 14.6676 19.2962 14.8211 18.8616C15.0784 18.1334 15.2557 17.1459 15.3058 16.0247H12.6938ZM13.9994 10.733C13.9473 10.7331 13.834 10.7598 13.6686 10.9545C13.503 11.1494 13.3319 11.4633 13.1784 11.8978C12.903 12.6777 12.7188 13.7545 12.6849 14.9747H15.3147C15.2808 13.7545 15.0966 12.6777 14.8211 11.8978C14.6676 11.4633 14.4965 11.1494 14.331 10.9545C14.1651 10.7593 14.0514 10.733 13.9994 10.733ZM15.5888 11.0051C15.6701 11.1756 15.7444 11.3576 15.8116 11.5478C16.1343 12.4613 16.3308 13.6619 16.3647 14.9747H18.7374C18.5352 13.1307 17.2817 11.6036 15.5888 11.0051ZM12.4101 11.0051C10.7174 11.6037 9.46428 13.1308 9.26213 14.9747H11.6349C11.6688 13.6619 11.8652 12.4613 12.1879 11.5478C12.2551 11.3577 12.3288 11.1756 12.4101 11.0051Z",
				fill: "currentColor"
			})
		});
		case "image": return jsxs(FileGlyph, {
			size,
			className,
			markTransform: FILE_MARK_TRANSFORM,
			children: [
				jsx("path", {
					d: "M10.4212 15.9204C10.5756 15.6558 10.9579 15.6558 11.1123 15.9204L13.6493 20.2696C13.8048 20.5362 13.6125 20.8711 13.3037 20.8711H8.22974C7.92102 20.8711 7.72868 20.5362 7.88423 20.2696L10.4212 15.9204Z",
					fill: "currentColor"
				}),
				jsx("path", {
					d: "M15.4981 13.186C15.6505 12.9117 16.0451 12.9117 16.1975 13.186L20.1368 20.2769C20.2849 20.5435 20.0922 20.8711 19.7872 20.8711H11.9084C11.6034 20.8711 11.4107 20.5435 11.5588 20.2769L15.4981 13.186Z",
					fill: "currentColor"
				}),
				jsx("path", {
					d: "M11.8603 11.3997C11.8603 12.286 11.1418 13.0045 10.2555 13.0045C9.36924 13.0045 8.65076 12.286 8.65076 11.3997C8.65076 10.5134 9.36924 9.79492 10.2555 9.79492C11.1418 9.79492 11.8603 10.5134 11.8603 11.3997Z",
					fill: "currentColor"
				})
			]
		});
		case "markdown": return jsx(FileGlyph, {
			size,
			className,
			markTransform: LARGE_FILE_MARK_TRANSFORM,
			children: jsx("path", {
				d: "M8.7588 19.5V14.6H9.8998L11.9298 17.932H11.3278L13.3018 14.6H14.4428L14.4568 19.5H13.1828L13.1688 16.539H13.3858L11.9088 19.017H11.2928L9.7738 16.539H10.0398V19.5H8.7588ZM15.4375 19.5V14.6H17.7545C18.2958 14.6 18.7718 14.7003 19.1825 14.901C19.5932 15.1017 19.9128 15.384 20.1415 15.748C20.3748 16.112 20.4915 16.546 20.4915 17.05C20.4915 17.5493 20.3748 17.9833 20.1415 18.352C19.9128 18.716 19.5932 18.9983 19.1825 19.199C18.7718 19.3997 18.2958 19.5 17.7545 19.5H15.4375ZM16.8235 18.394H17.6985C17.9785 18.394 18.2212 18.3427 18.4265 18.24C18.6365 18.1327 18.7998 17.9787 18.9165 17.778C19.0332 17.5727 19.0915 17.33 19.0915 17.05C19.0915 16.7653 19.0332 16.5227 18.9165 16.322C18.7998 16.1213 18.6365 15.9697 18.4265 15.867C18.2212 15.7597 17.9785 15.706 17.6985 15.706H16.8235V18.394Z",
				fill: "currentColor"
			})
		});
		case "other": return jsx(FileGlyph, {
			size,
			className,
			muted: true
		});
		case "pdf": return jsx(FileGlyph, {
			size,
			className,
			markTransform: LARGE_FILE_MARK_TRANSFORM,
			children: jsx("path", {
				d: "M6.80616 19.5V14.6H9.04616C9.49416 14.6 9.87916 14.6723 10.2012 14.817C10.5278 14.9617 10.7798 15.1717 10.9572 15.447C11.1345 15.7177 11.2232 16.0397 11.2232 16.413C11.2232 16.7817 11.1345 17.1013 10.9572 17.372C10.7798 17.6427 10.5278 17.8527 10.2012 18.002C9.87916 18.1467 9.49416 18.219 9.04616 18.219H7.57616L8.19216 17.617V19.5H6.80616ZM8.19216 17.764L7.57616 17.127H8.96216C9.2515 17.127 9.46616 17.064 9.60616 16.938C9.75083 16.812 9.82316 16.637 9.82316 16.413C9.82316 16.1843 9.75083 16.007 9.60616 15.881C9.46616 15.755 9.2515 15.692 8.96216 15.692H7.57616L8.19216 15.055V17.764ZM11.8989 19.5V14.6H14.2159C14.7573 14.6 15.2333 14.7003 15.6439 14.901C16.0546 15.1017 16.3743 15.384 16.6029 15.748C16.8363 16.112 16.9529 16.546 16.9529 17.05C16.9529 17.5493 16.8363 17.9833 16.6029 18.352C16.3743 18.716 16.0546 18.9983 15.6439 19.199C15.2333 19.3997 14.7573 19.5 14.2159 19.5H11.8989ZM13.2849 18.394H14.1599C14.4399 18.394 14.6826 18.3427 14.8879 18.24C15.0979 18.1327 15.2613 17.9787 15.3779 17.778C15.4946 17.5727 15.5529 17.33 15.5529 17.05C15.5529 16.7653 15.4946 16.5227 15.3779 16.322C15.2613 16.1213 15.0979 15.9697 14.8879 15.867C14.6826 15.7597 14.4399 15.706 14.1599 15.706H13.2849V18.394ZM17.6821 19.5V14.6H21.5251V15.671H19.0681V19.5H17.6821ZM18.9701 17.82V16.749H21.2311V17.82H18.9701Z",
				fill: "currentColor"
			})
		});
		case "ppt": return jsx(FileGlyph, {
			size,
			className,
			markTransform: LARGE_FILE_MARK_TRANSFORM,
			children: jsx("path", {
				d: "M11.0132 20.5V13.5H14.2132C14.8532 13.5 15.4032 13.6033 15.8632 13.81C16.3299 14.0167 16.6899 14.3167 16.9432 14.71C17.1966 15.0967 17.3232 15.5567 17.3232 16.09C17.3232 16.6167 17.1966 17.0733 16.9432 17.46C16.6899 17.8467 16.3299 18.1467 15.8632 18.36C15.4032 18.5667 14.8532 18.67 14.2132 18.67H12.1132L12.9932 17.81V20.5H11.0132ZM12.9932 18.02L12.1132 17.11H14.0932C14.5066 17.11 14.8132 17.02 15.0132 16.84C15.2199 16.66 15.3232 16.41 15.3232 16.09C15.3232 15.7633 15.2199 15.51 15.0132 15.33C14.8132 15.15 14.5066 15.06 14.0932 15.06H12.1132L12.9932 14.15V18.02Z",
				fill: "currentColor"
			})
		});
		case "video": return jsx(FileGlyph, {
			size,
			className,
			markTransform: FILE_MARK_TRANSFORM,
			children: jsx("path", {
				d: "M17.5 14.634C18.1667 15.0189 18.1667 15.9811 17.5 16.366L11.5 19.8301C10.8333 20.215 10 19.7339 10 18.9641L10 12.0359C10 11.2661 10.8333 10.785 11.5 11.1699L17.5 14.634Z",
				fill: "currentColor"
			})
		});
		case "word": return jsx(FileGlyph, {
			size,
			className,
			markTransform: LARGE_FILE_MARK_TRANSFORM,
			children: jsx("path", {
				d: "M10.5118 20.5L8.24179 13.5H10.2818L12.1918 19.56H11.1618L13.1718 13.5H14.9918L16.8918 19.56H15.9018L17.8718 13.5H19.7618L17.4918 20.5H15.3718L13.7518 15.35H14.3218L12.6318 20.5H10.5118Z",
				fill: "currentColor"
			})
		});
		/* v8 ignore next -- closed-union backstop; only reached if a type is forged */
		default: return assertNever$2(type);
	}
}
/** Closed-union exhaustiveness guard for traditional file artwork. */
/* v8 ignore next 3 -- only reachable when an untyped caller forges a traditional file type */
function assertNever$2(value) {
	throw new Error(`unreachable traditional file type: ${String(value)}`);
}
/**
* Render a decorative file-type glyph for a path or an explicitly resolved kind.
* @param props - Path or kind selection, optional project context, size, and CSS class.
* @returns The category-colored SVG; the caller owns the accessible name and may override
* the color through `--dsh-file-type-icon-color`.
*/
function FileTypeIcon(props) {
	const { size = 28, className } = props;
	const resolvedType = "path" in props ? classifyFileType(props.path, props.context) : props.kind;
	return isCodeFileType(resolvedType) ? jsx(CodeFileIcon, {
		type: resolvedType,
		size,
		className
	}) : glyph(resolvedType, size, cx(FT_CSS.icon, FT_CSS[resolvedType], className));
}

    /* ------------------------------------------------------------------ */
    /* Icons (stroke glyphs on currentColor, host-style)                   */
    /* ------------------------------------------------------------------ */

    /** No change summaries loaded (or served): artifacts render alone, as before. */
    const EMPTY_TURN_CHANGES = { stats: null, files: [] };

    /**
     * Per-turn change summaries behind the Artifacts section: `stats` merges each
     * file's line counts across the scope, while `files` keeps the files themselves.
     * The Host records these per turn from Git snapshots — untracked and
     * Git-ignored files included — so a modification no file tool produced (a bash
     * script, a new untracked file) still becomes an artifact row. The Host serves
     * them only while the Session lives: a replayed historical Session has neither.
     * @param binding - the viewed Session binding.
     * @param changeTurns - the scope's `workspace/changes` events ({ seq, turn, time }).
     * @returns merged file stats and the changed-file records.
     */
    function useTurnChanges(binding, changeTurns) {
      const [changes, setChanges] = React.useState(EMPTY_TURN_CHANGES);
      const sessionId = binding ? binding.sessionId : undefined;
      const turns = Array.isArray(changeTurns) ? changeTurns : [];
      const turnsKey = turns.map((turn) => turn.seq).join(",");
      React.useEffect(() => {
        if (sessionId === undefined || turnsKey === "") {
          setChanges(EMPTY_TURN_CHANGES);
          return undefined;
        }
        let cancelled = false;
        const queued = turnsKey.split(",").map((seq, position) => {
          const entry = turns[position];
          return {
            seq: Number(seq),
            turn: Number(entry !== null && entry !== undefined ? entry.turn : 0),
            time: Number(entry !== null && entry !== undefined && typeof entry.time === "number" ? entry.time : 0),
          };
        });
        const load = async () => {
          const cwd = sessionCwd(sessionId);
          const merged = new Map();
          for (let position = 0; position < queued.length; position += 1) {
            const { seq, turn, time } = queued[position];
            const cacheable = position < queued.length - 1; // the newest turn may still be running
            const summary = await fetchTurnSummary(sessionId, seq, cacheable);
            if (cancelled) return;
            if (summary) {
              summary.files.forEach((file, index) => {
                const key = absPath(cwd, file.path);
                const existing = merged.get(key);
                if (existing) {
                  existing.added += file.added;
                  existing.deleted += file.deleted;
                  existing.binary = existing.binary && file.binary === true;
                  existing.oversized = existing.oversized || file.oversized === true;
                  existing.path = file.path;
                  existing.display = file.display;
                  existing.coords = { seq, turn };
                  existing.index = index;
                  existing.time = time;
                  existing.turn = turn;
                } else {
                  merged.set(key, {
                    path: file.path,
                    display: file.display,
                    added: file.added,
                    deleted: file.deleted,
                    binary: file.binary === true,
                    oversized: file.oversized === true,
                    coords: { seq, turn },
                    index,
                    time,
                    turn,
                  });
                }
              });
              setChanges({ stats: new Map(merged), files: [...merged.values()] });
            }
          }
        };
        load().catch(() => {});
        return () => {
          cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [sessionId, turnsKey]);
      return changes;
    }

    /**
     * The Artifacts rows: tool-produced artifacts in view order, then every file the
     * Scope's Git snapshots recorded that no artifact already names. A file changed
     * by a bash command, or a new file Git does not track yet, has no artifact of its
     * own — the snapshot is the only record that it changed, and the harness' own
     * turn-tail changed-files card lists it from the same summary.
     * @param cwd - Session working directory the summaries' relative paths resolve against.
     * @param artifacts - the Scope's artifact rows in view order.
     * @param files - the Scope's changed-file records from `useTurnChanges`.
     * @param asOfTime - timeline scrub point; files recorded later are not shown yet.
     * @returns artifact rows followed by change-only rows, deduped by absolute path.
     */
    function artifactRows(cwd, artifacts, files, asOfTime) {
      const rows = Array.isArray(artifacts) ? artifacts.slice() : [];
      /* a file an artifact already names keeps the artifact row: counts merge into it */
      const named = new Set();
      const namedPaths = [];
      for (const artifact of rows) {
        if (!isRecord(artifact) || typeof artifact.path !== "string" || artifact.path === "") continue;
        /* plans, conclusions and viking memories are not work-tree files */
        if (artifact.plan === true || artifact.kind === "conclusion" || artifact.path.startsWith("viking://")) continue;
        named.add(absPath(cwd, artifact.path));
        namedPaths.push(artifact.path);
      }
      /* an unknown working directory leaves relative and absolute spellings to suffix match */
      const namesFile = (path) => named.has(absPath(cwd, path)) || namedPaths.some((known) => known === path || known.endsWith(`/${path}`));
      for (const file of Array.isArray(files) ? files : []) {
        if (!isRecord(file) || typeof file.path !== "string" || file.path === "") continue;
        if (typeof asOfTime === "number" && asOfTime > 0 && (file.time || 0) > asOfTime) continue;
        if (namesFile(file.path)) continue;
        named.add(absPath(cwd, file.path));
        namedPaths.push(file.path);
        rows.push({
          path: file.path,
          display: typeof file.display === "string" && file.display !== "" ? file.display : file.path,
          kind: "change",
          changed: true,
          added: file.added,
          deleted: file.deleted,
          ...(file.binary ? { binary: true } : {}),
          ...(file.oversized ? { oversized: true } : {}),
          seq: isRecord(file.coords) ? file.coords.seq : 0,
          time: typeof file.time === "number" ? file.time : 0,
          turn: file.turn,
        });
      }
      return rows;
    }

    function svg(size, className, children, viewBox) {
      return h(
        "svg",
        { width: size, height: size, viewBox: viewBox || `0 0 16 16`, fill: "none", "aria-hidden": "true", className },
        ...children
      );
    }

    /* Same artwork as icon.svg, the icon the plugin list and settings show. */
    function OverviewGlyph({ size = 16, className }) {
      return svg(
        size,
        className,
        [
          h("rect", { key: "r", x: 8, y: 8, width: 48, height: 48, rx: 12, stroke: "#565e6d", strokeWidth: 3 }),
          h("path", { key: "l", d: "M20 24h24M20 33h24M20 42h14", stroke: "#247bbf", strokeWidth: 3, strokeLinecap: "round" }),
          h("circle", { key: "c", cx: 43, cy: 42, r: 4, fill: "#2ea36a" }),
        ],
        "0 0 64 64"
      );
    }

    function IconProgress({ size = 16, className }) {
      return svg(size, className, [
        h("path", { key: "a", d: "M2.5 4.2 4 5.7l2.3-2.4", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" }),
        h("path", { key: "b", d: "M2.5 10.2 4 11.7l2.3-2.4", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" }),
        h("path", { key: "c", d: "M8.6 4.6h5M8.6 10.6h5", stroke: "currentColor", strokeLinecap: "round" }),
      ]);
    }

    function IconArtifact({ size = 16, className }) {
      return svg(size, className, [
        h("path", { key: "a", d: "M8 1.8 13.6 5v6L8 14.2 2.4 11V5L8 1.8Z", stroke: "currentColor", strokeLinejoin: "round" }),
        h("path", { key: "b", d: "M2.6 5.1 8 8.2l5.4-3.1M8 8.2v5.9", stroke: "currentColor", strokeLinejoin: "round" }),
      ]);
    }

    function IconReference({ size = 16, className }) {
      return svg(size, className, [
        h("path", { key: "a", d: "M5.8 3.4 2 8l3.8 4.6", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" }),
        h("path", { key: "b", d: "M10.2 3.4 14 8l-3.8 4.6", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" }),
      ]);
    }

    function IconFile({ size = 16, className }) {
      return svg(size, className, [
        h("path", { key: "a", d: "M9 1.9H4.6c-.7 0-1.2.5-1.2 1.2v9.8c0 .7.5 1.2 1.2 1.2h6.8c.7 0 1.2-.5 1.2-1.2V5.3L9 1.9Z", stroke: "currentColor", strokeLinejoin: "round" }),
        h("path", { key: "b", d: "M8.8 2v3.4h3.4", stroke: "currentColor", strokeLinejoin: "round" }),
      ]);
    }

    function IconMemory({ size = 16, className }) {
      return svg(size, className, [
        h("path", { key: "a", d: "M3.4 2.5h9.2v11l-4.6-2.6-4.6 2.6v-11Z", stroke: "currentColor", strokeLinejoin: "round" }),
      ]);
    }

    function IconPlan({ size = 16, className }) {
      return svg(size, className, [
        h("rect", { key: "a", x: 3.2, y: 2.2, width: 9.6, height: 11.6, rx: 1.5, stroke: "currentColor", fill: "none" }),
        h("path", { key: "b", d: "M5.6 5.6h4.8M5.6 8.1h4.8M5.6 10.6h2.9", stroke: "currentColor", strokeLinecap: "round" }),
      ]);
    }

    function IconInfo({ size = 14, className }) {
      return svg(size, className, [
        h("circle", { key: "a", cx: 8, cy: 8, r: 6.1, stroke: "currentColor", fill: "none" }),
        h("path", { key: "b", d: "M8 7.2v3.9", stroke: "currentColor", strokeLinecap: "round" }),
        h("circle", { key: "c", cx: 8, cy: 5.1, r: 0.85, fill: "currentColor" }),
      ], "0 0 16 16");
    }

    /** Chrome copy the chat Markdown component expects (code banner, footnotes). */
    function chatMarkdownLabels(t) {
      return {
        code: {
          copyLabel: t("markdown.copy"),
          copiedLabel: t("markdown.copied"),
          toolbarLabels: {
            codeLabel: t("markdown.code"),
            wrapLabel: t("markdown.wrap"),
            unwrapLabel: t("markdown.unwrap"),
          },
        },
        footnotes: t("markdown.footnotes"),
      };
    }

    /** Turn conclusion: a written page with a sealed tick on its corner. */
    function IconConclusion({ size = 16, className }) {
      return svg(size, className, [
        h("path", { key: "a", d: "M9.2 1.6H4.3c-.85 0-1.5.65-1.5 1.5v9.8c0 .85.65 1.5 1.5 1.5h4.6", stroke: "currentColor", strokeLinejoin: "round", fill: "none", strokeWidth: 1.25 }),
        h("path", { key: "b", d: "M9.1 1.8v3.7h3.9", stroke: "currentColor", strokeLinejoin: "round", fill: "none", strokeWidth: 1.25 }),
        h("path", { key: "c", d: "M9.1 1.8v3.7h3.6V5.6L9.1 1.8Z", stroke: "currentColor", strokeLinejoin: "round", fill: "none", strokeWidth: 1.25 }),
        h("path", { key: "d", d: "M5.2 7.3h4.7M5.2 9.4h3", stroke: "currentColor", strokeLinecap: "round", strokeWidth: 1.25 }),
        h("circle", { key: "e", cx: 11.7, cy: 12.1, r: 2.55, fill: "currentColor" }),
        h("path", { key: "f", d: "M10.5 12.1l.85.9 1.6-1.8", stroke: "#fff", strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 1.15, fill: "none" }),
      ], "0 0 16 16");
    }

    function IconSkill({ size = 16, className }) {
      return svg(size, className, [
        h("path", { key: "a", d: "M8.8 1.6 3.4 9h4l-.8 5.4L12.6 7h-4.2l.4-5.4Z", stroke: "currentColor", strokeLinejoin: "round" }),
      ]);
    }

    function IconContext({ size = 16, className }) {
      return svg(size, className, [
        h("path", { key: "a", d: "m8 2 5.6 3.2L8 8.4 2.4 5.2 8 2Z", stroke: "currentColor", strokeLinejoin: "round" }),
        h("path", { key: "b", d: "m2.4 8.4 5.6 3.2 5.6-3.2", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" }),
        h("path", { key: "c", d: "m2.4 11.2 5.6 3.2 5.6-3.2", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" }),
      ]);
    }

    function IconSession({ size = 16, className }) {
      return svg(size, className, [
        h("path", { key: "a", d: "M13.8 7.6c0 2.9-2.6 5.2-5.8 5.2-.8 0-1.6-.15-2.3-.4L2.2 13.6l1.3-3A4.9 4.9 0 0 1 2.2 7.6c0-2.9 2.6-5.2 5.8-5.2s5.8 2.3 5.8 5.2Z", stroke: "currentColor", strokeLinejoin: "round" }),
      ]);
    }

    function IconTarget({ size = 16, className }) {
      return svg(size, className, [
        h("circle", { key: "a", cx: 8, cy: 8, r: 5.8, stroke: "currentColor" }),
        h("circle", { key: "b", cx: 8, cy: 8, r: 2.2, fill: "currentColor" }),
      ]);
    }

    function IconChevron({ size = 16, className }) {
      return svg(size, className, [h("path", { key: "a", d: "m5.8 3.6 4.4 4.4-4.4 4.4", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" })]);
    }

    function IconCompact({ size = 16, className }) {
      return svg(size, className, [
        h("path", { key: "a", d: "M3.2 8h9.6", stroke: "currentColor", strokeLinecap: "round" }),
        h("path", { key: "b", d: "M8 2.4v3.4M6.3 4.1 8 5.8l1.7-1.7", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" }),
        h("path", { key: "c", d: "M8 13.6v-3.4M6.3 11.9 8 10.2l1.7 1.7", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" }),
      ]);
    }

    function IconHistory({ size = 16, className }) {
      return svg(size, className, [
        h("path", { key: "a", d: "M2.6 8a5.4 5.4 0 1 0 5.4-5.4A5.9 5.9 0 0 0 3.9 4.3L2.6 5.6", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" }),
        h("path", { key: "b", d: "M2.6 2.4v3.2h3.2", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" }),
        h("path", { key: "c", d: "M8 4.9v3.2l2.7 1.5", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" }),
      ]);
    }

    function IconCompare({ size = 16, className }) {
      return svg(size, className, [
        h("path", { key: "a", d: "M3 5.4h8.2M9.2 3.4l2 2-2 2", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" }),
        h("path", { key: "b", d: "M13 10.6H4.8M6.8 8.6l-2 2 2 2", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" }),
      ]);
    }

    function IconOpenSidebar({ size = 16, className }) {
      return svg(size, className, [
        h("rect", { key: "a", x: 1.9, y: 2.9, width: 12.2, height: 10.2, rx: 2, stroke: "currentColor" }),
        h("path", { key: "b", d: "M9.6 2.9v10.2", stroke: "currentColor" }),
        h("path", { key: "c", d: "M4.6 6.4 6.4 8l-1.8 1.6", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" }),
      ]);
    }

    function IconFilter({ size = 16, className }) {
      return svg(size, className, [
        h("path", { key: "a", d: "M2.6 3.6h10.8L9.2 8.6v4.2l-2.4-1.3V8.6Z", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" }),
      ]);
    }

    function IconAgent({ size = 16, className }) {
      return svg(size, className, [
        h("circle", { key: "a", cx: 8, cy: 5.4, r: 2.5, stroke: "currentColor" }),
        h("path", { key: "b", d: "M3.4 13c.7-2.2 2.4-3.4 4.6-3.4S12 10.8 12.6 13", stroke: "currentColor", strokeLinecap: "round" }),
      ]);
    }

    function TodoStatusIcon({ status }) {
      if (status === "completed") {
        return svg(15, undefined, [
          h("circle", { key: "a", cx: 7.5, cy: 7.5, r: 6, stroke: "currentColor" }),
          h("path", { key: "b", d: "m4.8 7.6 1.9 1.9 3.6-4", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" }),
        ]);
      }
      if (status === "in_progress") {
        return svg(15, undefined, [
          h("circle", { key: "a", cx: 7.5, cy: 7.5, r: 6, stroke: "currentColor", opacity: 0.22 }),
          h("circle", { key: "b", className: "dsov-todoSpin", cx: 7.5, cy: 7.5, r: 6, stroke: "currentColor", strokeLinecap: "round", strokeDasharray: "9.4 28.3" }),
          h("circle", { key: "c", className: "dsov-todoPulse", cx: 7.5, cy: 7.5, r: 2.2, fill: "currentColor" }),
        ]);
      }
      return svg(15, undefined, [h("circle", { key: "a", cx: 7.5, cy: 7.5, r: 6, stroke: "currentColor" })]);
    }

    function RefIcon({ kind, size }) {
      if (kind === "memory" || kind === "memory-file") return h(IconMemory, { size });
      if (kind === "skill") return h(IconSkill, { size });
      if (kind === "file") return h(IconFile, { size });
      if (kind === "session") return h(IconSession, { size });
      return h(IconContext, { size });
    }

    /* ------------------------------------------------------------------ */
    /* Sections                                                            */
    /* ------------------------------------------------------------------ */

    /** Collapse memory shared by both surfaces for the lifetime of the page. */
    const collapsedSections = new Map();

    /* References ordering, shared by both surfaces and persisted per browser. */
    const REF_SORT_KEY = "dsh.conversationOverview.refSort";
    const REF_SORT_MODES = ["time", "count"];
    const KIND_ORDER = ["memory-file", "memory", "file", "skill", "session", "context"];

    function readStoredRefSort() {
      try {
        const value = globalThis.localStorage ? globalThis.localStorage.getItem(REF_SORT_KEY) : null;
        if (value === "none") return "";
        return REF_SORT_MODES.indexOf(value) !== -1 ? value : "time";
      } catch (_unreadable) {
        return "time";
      }
    }

    const refSortStore = { mode: readStoredRefSort(), listeners: new Set() };

    function setRefSort(mode) {
      const next = mode === "" ? "" : REF_SORT_MODES.indexOf(mode) !== -1 ? mode : undefined;
      if (next === undefined || refSortStore.mode === next) return;
      refSortStore.mode = next;
      try {
        if (globalThis.localStorage) globalThis.localStorage.setItem(REF_SORT_KEY, next === "" ? "none" : next);
      } catch (_unwritable) {
        /* the choice still applies for this page load */
      }
      for (const listener of [...refSortStore.listeners]) listener();
    }

    function subscribeRefSort(listener) {
      refSortStore.listeners.add(listener);
      return () => {
        refSortStore.listeners.delete(listener);
      };
    }

    const readRefSort = () => refSortStore.mode;

    function useRefSort() {
      return React.useSyncExternalStore(subscribeRefSort, readRefSort);
    }

    /* Hide-ubiquitous-refs toggle: refs that appear in (almost) every turn — e.g. the
       per-turn OpenViking memory injection — are noise when reviewing a single turn. */
    const REF_COMMON_KEY = "dsh.conversationOverview.hideCommonRefs";

    function readStoredHideCommon() {
      try {
        return globalThis.localStorage ? globalThis.localStorage.getItem(REF_COMMON_KEY) === "1" : false;
      } catch (_unreadable) {
        return false;
      }
    }

    const refCommonStore = { hidden: readStoredHideCommon(), listeners: new Set() };

    function setHideCommonRefs(hidden) {
      const next = hidden === true;
      if (refCommonStore.hidden === next) return;
      refCommonStore.hidden = next;
      try {
        if (globalThis.localStorage) globalThis.localStorage.setItem(REF_COMMON_KEY, next ? "1" : "0");
      } catch (_unwritable) {
        /* the choice still applies for this page load */
      }
      for (const listener of [...refCommonStore.listeners]) listener();
    }

    function subscribeHideCommon(listener) {
      refCommonStore.listeners.add(listener);
      return () => {
        refCommonStore.listeners.delete(listener);
      };
    }

    const readHideCommon = () => refCommonStore.hidden;

    function useHideCommonRefs() {
      return React.useSyncExternalStore(subscribeHideCommon, readHideCommon);
    }

    /* Type multi-select for the references section; empty selection = every type. */
    const REF_TYPES_KEY = "dsh.conversationOverview.refTypes";

    function readStoredRefTypes() {
      try {
        const raw = globalThis.localStorage ? globalThis.localStorage.getItem(REF_TYPES_KEY) : null;
        if (typeof raw !== "string" || raw === "") return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.filter((kind) => typeof kind === "string" && kind !== "") : [];
      } catch (_unreadable) {
        return [];
      }
    }

    const refTypesStore = { kinds: readStoredRefTypes(), listeners: new Set() };

    function setRefTypes(kinds) {
      const next = Array.isArray(kinds) ? [...new Set(kinds.filter((kind) => typeof kind === "string" && kind !== ""))].sort() : [];
      if (next.join("|") === refTypesStore.kinds.join("|")) return;
      refTypesStore.kinds = next;
      try {
        if (globalThis.localStorage) {
          if (next.length === 0) globalThis.localStorage.removeItem(REF_TYPES_KEY);
          else globalThis.localStorage.setItem(REF_TYPES_KEY, JSON.stringify(next));
        }
      } catch (_unwritable) {
        /* the choice still applies for this page load */
      }
      for (const listener of [...refTypesStore.listeners]) listener();
    }

    function subscribeRefTypes(listener) {
      refTypesStore.listeners.add(listener);
      return () => {
        refTypesStore.listeners.delete(listener);
      };
    }

    const readRefTypes = () => refTypesStore.kinds;

    function useRefTypes() {
      return React.useSyncExternalStore(subscribeRefTypes, readRefTypes);
    }

    /** Display-level type: memory-file rows group with memory refs. */
    function refDisplayType(ref) {
      const kind = isRecord(ref) && typeof ref.kind === "string" ? ref.kind : "";
      return kind === "memory-file" ? "memory" : kind;
    }

    function kindRank(kind) {
      const index = KIND_ORDER.indexOf(kind);
      return index === -1 ? KIND_ORDER.length : index;
    }

    /** Incoming order is newest-first; kind/count modes re-rank, breaking ties by recency. */
    /** Mentions of one reference: folds can count one turn twice, so this is not turn coverage. */
    function refHitsOf(ref) {
      return isRecord(ref) && typeof ref.count === "number" && ref.count > 0 ? ref.count : 1;
    }

    /** Distinct turns that mentioned one reference; a single turn can fold it twice. */
    function refTurnsOf(ref) {
      if (isRecord(ref) && typeof ref.refTurns === "number") return ref.refTurns;
      return isRecord(ref) && Array.isArray(ref.turns) ? ref.turns.length : 0;
    }

    function sortReferences(refs, mode, multiTurn) {
      const byRecency = (left, right) => (right.time || right.seq || 0) - (left.time || left.seq || 0) || (right.seq || 0) - (left.seq || 0);
      if (mode === "count") {
        if (multiTurn !== true) return refs.slice().sort((left, right) => refHitsOf(right) - refHitsOf(left) || byRecency(left, right));
        return refs.slice().sort((left, right) => refTurnsOf(right) - refTurnsOf(left) || refHitsOf(right) - refHitsOf(left) || byRecency(left, right));
      }
      return refs;
    }

    /** Alternating animation names let the CSS entrance replay without remounting
        (a keyed remount would drop collapse/scroll state on every new turn). */
    function sectionIntroProps(introSeq, delayMs) {
      if (!Number.isFinite(introSeq) || introSeq <= 0) return {};
      return { introAttr: introSeq % 2 === 0 ? "even" : "odd", introDelay: delayMs };
    }

    function Section({ id, icon, title, badge, empty, action, children, introAttr, introDelay, live, bodyMode }) {
      const [open, setOpen] = React.useState(() => collapsedSections.get(id) !== true);
      const cfg = useConfig();
      const kids = Array.isArray(children) ? children.filter((child) => child !== null && child !== undefined && child !== false) : children ? [children] : [];
      const toggle = () => {
        const next = !open;
        collapsedSections.set(id, !next);
        setOpen(next);
      };
      return h(
        "section",
        {
          className: "dsov-section",
          "data-full": cfg.sectionFullHeight === true ? "true" : "false",
          "data-live": live === true ? "true" : undefined,
          "data-body": bodyMode,
          "data-intro": introAttr,
          style: typeof introDelay === "number" ? { animationDelay: `${introDelay}ms` } : undefined,
        },
        h(
          "div",
          { className: "dsov-sectionHead" },
          h(
            "button",
            { type: "button", className: "dsov-sectionToggle", "aria-expanded": open, onClick: toggle },
            h("span", { className: "dsov-chevron", "data-open": open ? "true" : "false" }, h(IconChevron, { size: 13 })),
            h("span", { className: "dsov-sectionIcon" }, icon),
            h("span", { className: "dsov-sectionTitle" }, title),
            badge !== undefined && badge !== null && badge !== "" ? h("span", { className: "dsov-count" }, badge) : null
          ),
          action || null
        ),
        open ? (kids.length > 0 ? h("div", { className: "dsov-secBody" }, kids) : h("div", { className: "dsov-empty" }, empty)) : null
      );
    }

    const TODO_KEYS = {
      pending: "todo.pending",
      in_progress: "todo.in_progress",
      completed: "todo.completed",
    };

    /* Agent-team member phases (tooltip text; status is conveyed by icons). */
    const MEMBER_PHASE_KEYS = {
      provisioning: "team.phase.provisioning",
      active: "team.phase.active",
      inactive: "team.phase.inactive",
      failed: "team.phase.failed",
    };

    /* Subagent catalog modes are internal tokens; show the localized label. */
    const SUBAGENT_MODE_KEYS = {
      "one-shot": "subagent.mode.oneShot",
      continuable: "subagent.mode.continuable",
      external: "subagent.mode.external",
      unknown: "subagent.mode.unknown",
    };

    const GOAL_PHASE_KEYS = {
      active: "goal.active",
      paused: "goal.paused",
      blocked: "goal.blocked",
      complete: "goal.complete",
    };

    const GOAL_PHASE_TONES = {
      active: "brand",
      paused: "warn",
      blocked: "error",
      complete: "success",
    };

    function ProgressSection({ summary, goal, t, waiting, running, cfg, asOf, introSeq }) {
      const fmtTime = (ts) => formatTime(ts, cfg.timeMode, summary.turnStart);
      const timeTitle = (ts) => (cfg.timeMode === "elapsed" ? formatTime(ts) : undefined);
      /* timeline scrubbing: only what already happened at `asOf` is shown */
      const asOfTime = typeof asOf === "number" && asOf > 0 ? asOf : null;
      const pinMilestones = isRecord(cfg) && cfg.stepAnchors === true;
      const inTime = (record) => asOfTime === null || ((record.firstTime || record.time || 0) <= asOfTime);
      /* todo → composer prompt flash */
      const [promptFlash, setPromptFlash] = React.useState(null);
      const flashTimer = React.useRef(undefined);
      /* step → copy summary flash */
      const [stepFlash, setStepFlash] = React.useState(null);
      const copyTimer = React.useRef(undefined);
      /* per-member expansion overrides for the merged team rows */
      const [teamExpanded, setTeamExpanded] = React.useState(null);
      React.useEffect(
        () => () => {
          if (flashTimer.current !== undefined) clearTimeout(flashTimer.current);
          if (copyTimer.current !== undefined) clearTimeout(copyTimer.current);
        },
        []
      );
      const todoPromptOn = !isRecord(cfg) || cfg.todoPrompt !== false;
      const todoPromptTemplate = isRecord(cfg) && typeof cfg.todoPromptTemplate === "string" ? cfg.todoPromptTemplate : "";
      const onTodoClick = (index, content) => {
        if (!todoPromptOn) return;
        const result = insertIntoComposer(rerunPrompt(index + 1, content, todoPromptTemplate));
        if (flashTimer.current !== undefined) clearTimeout(flashTimer.current);
        setPromptFlash({ index, state: result });
        flashTimer.current = setTimeout(() => {
          flashTimer.current = undefined;
          setPromptFlash(null);
        }, 1600);
      };
      const onStepClick = (step) => {
        const detail = typeof step.full === "string" && step.full !== "" ? step.full : typeof step.detail === "string" && step.detail !== "" ? step.detail : typeof step.name === "string" ? step.name : "";
        if (detail === "") return;
        const key = typeof step.callId === "string" && step.callId !== "" ? step.callId : `${step.name}|${step.seq}`;
        const setFlash = (state) => {
          setStepFlash({ key, state });
          if (copyTimer.current !== undefined) clearTimeout(copyTimer.current);
          copyTimer.current = setTimeout(() => {
            copyTimer.current = undefined;
            setStepFlash(null);
          }, 1200);
        };
        let handled = false;
        try {
          if (typeof navigator !== "undefined" && navigator.clipboard !== undefined && typeof navigator.clipboard.writeText === "function") {
            handled = true;
            navigator.clipboard.writeText(detail).then(
              () => setFlash("ok"),
              () => setFlash("err")
            );
          }
        } catch {
          handled = false;
        }
        if (!handled) setFlash("err");
      };
      /* steps: newest-first window; keep the evicted bottom row as a fading ghost */
      const stepsRaw = Array.isArray(summary.steps) ? summary.steps.filter((step) => isRecord(step)) : [];
      const stepsAllRaw = Array.isArray(summary.stepsAll) ? summary.stepsAll.filter((step) => isRecord(step)) : [];
      /* Live cues only describe work happening now: never while scrubbing the
         timeline, viewing a historical session, or looking at an older turn. */
      const liveRunning = running === true && asOfTime === null && liveScopeMatches(summary.scope, summary.latestTurn);
      const liveWaiting = waiting === true && liveScopeMatches(summary.scope, summary.latestTurn);
      const liveVisible = liveRunning || liveWaiting;
      const liveState = liveWaiting ? "waiting" : "running";
      /* clock base: the running step's own start, else the latest turn's start; the
         session-wide scope has no single turn, so it only clocks a running step */
      const liveClockStep = liveRunning ? liveStepOf(stepsRaw) : null;
      const liveClockBase =
        liveClockStep !== null && typeof liveClockStep.time === "number" && liveClockStep.time > 0
          ? liveClockStep.time
          : summary.scope === "all"
            ? null
            : typeof summary.turnStart === "number" && summary.turnStart > 0
              ? summary.turnStart
              : null;
      const liveElapsed = useLiveElapsed(liveRunning && liveClockBase !== null, liveClockBase);
      const stepAt = (step) => asOfTime === null || (typeof step.time === "number" ? step.time <= asOfTime : true);
      /* a step whose result landed after the scrub point reads as still running */
      const stepClamped = (step) => {
        if (asOfTime === null || step.done !== true) return step;
        const end = typeof step.endTime === "number" ? step.endTime : typeof step.time === "number" ? step.time : 0;
        return end <= asOfTime ? step : { ...step, done: false, error: false, endTime: undefined };
      };
      const stepsAll = stepsAllRaw.filter(stepAt).map(stepClamped);
      /* while scrubbing, rebuild the "latest 6" window as it looked at time T:
         the live window sits near the turn end, so filtering it by T would empty
         the section mid-drag even though earlier steps already happened */
      const steps =
        asOfTime === null
          ? stepsRaw.filter(stepAt).map(stepClamped)
          : (() => {
              const visible = stepsAllRaw.filter(stepAt);
              const recent = recentStepWindow(visible);
              const anchors = stepsRaw.filter(
                (step) => stepAt(step) && typeof step.teamKey === "string" && step.milestone !== true && recent.indexOf(step) === -1
              );
              return [...anchors, ...recent].map(stepClamped);
            })();
      const [ghost, setGhost] = React.useState(null);
      const [stepsExpanded, setStepsExpanded] = React.useState(false);
      const [listTick, setListTick] = React.useState(0);
      const [doneHits, setDoneHits] = React.useState(null);
      const ghostTimer = React.useRef(undefined);
      const hitTimer = React.useRef(undefined);
      const prevSteps = React.useRef([]);
      const prevScope = React.useRef(summary.scope);
      /* enter animation only for rows that arrive while mounted; first paint per scope is silent */
      const stepKeyOf = (step, index) => (typeof step.callId === "string" && step.callId !== "" ? `step-${step.callId}` : `step-idx-${index}`);
      const milestoneKeyOf = (step) => (typeof step.callId === "string" && step.callId !== "" ? step.callId : `${step.name}|${step.seq}`);
      const seenSteps = React.useRef(null);
      /* full retained history for the expander: anchors outside the window + the whole bucket */
      const allStepIds = new Set(stepsAll.map((step) => step.callId).filter((id) => typeof id === "string"));
      const anchorExtras = steps.filter((step) => typeof step.callId === "string" && !allStepIds.has(step.callId));
      const expandedSteps = [...anchorExtras, ...stepsAll];
      const canExpand = expandedSteps.length > steps.length;
      const stepsOpen = stepsExpanded && canExpand;
      /* cfg.stepAnchors pins compaction/approval/failure steps above the window */
      const milestoneExtras = [];
      if (pinMilestones) {
        const baseSteps = stepsOpen ? expandedSteps : steps;
        const baseKeys = new Set(baseSteps.map(milestoneKeyOf));
        const candidates = [
          ...(Array.isArray(summary.milestones) ? summary.milestones.filter((step) => isRecord(step) && step.milestone === true) : []),
          ...stepsAll.filter((step) => step.error === true),
        ];
        for (const candidate of candidates) {
          if (!stepAt(candidate)) continue;
          const key = milestoneKeyOf(candidate);
          if (baseKeys.has(key)) continue;
          if (typeof candidate.callId === "string" && nestedApprovalCallIds.has(candidate.callId)) continue;
          baseKeys.add(key);
          milestoneExtras.push(stepClamped(candidate));
        }
        milestoneExtras.sort((left, right) => (left.time || 0) - (right.time || 0));
      }
      const displaySteps = milestoneExtras.length > 0 ? [...milestoneExtras, ...(stepsOpen ? expandedSteps : steps)] : stepsOpen ? expandedSteps : steps;
      /* An approval gates one tool call; render it directly under that call so a
         child row can never look like it finished before its own parent. */
      const approvalChildren = new Map();
      const nestedApprovalKeys = new Set();
      const nestedApprovalCallIds = new Set();
      {
        const keyByCall = new Map();
        displaySteps.forEach((step, index) => {
          if (typeof step.callId === "string" && step.callId !== "") keyByCall.set(step.callId, stepKeyOf(step, index));
        });
        displaySteps.forEach((step, index) => {
          if (step.name !== "approval" || typeof step.parentCallId !== "string" || step.parentCallId === "") return;
          const parentKey = keyByCall.get(step.parentCallId);
          const ownKey = stepKeyOf(step, index);
          if (parentKey === undefined || parentKey === ownKey) return;
          const list = approvalChildren.get(parentKey);
          if (list === undefined) approvalChildren.set(parentKey, [step]);
          else list.push(step);
          nestedApprovalKeys.add(ownKey);
          if (typeof step.callId === "string") nestedApprovalCallIds.add(step.callId);
        });
      }
      const renderSteps = nestedApprovalKeys.size === 0 ? displaySteps : displaySteps.filter((step, index) => !nestedApprovalKeys.has(stepKeyOf(step, index)));
      /* A step the user expanded while it ran closes itself once it succeeds; a failed
         step stays open so the error stays readable. */
      const runningKeys = [];
      const stepByKey = new Map();
      renderSteps.forEach((step, index) => {
        const key = stepKeyOf(step, index);
        stepByKey.set(key, step);
        if (step.done !== true && step.error !== true) runningKeys.push(key);
      });
      const runningSig = runningKeys.join("|");
      const liveStep = liveVisible ? liveStepOf(renderSteps) : null;
      const prevRunningKeys = React.useRef(new Set());
      React.useEffect(() => {
        const now = new Set(runningKeys);
        const wasRunning = [...prevRunningKeys.current];
        const finished = completedStepKeys(wasRunning, [...now], stepByKey);
        for (const key of prevRunningKeys.current) {
          if (now.has(key)) continue;
          const step = stepByKey.get(key);
          if (step === undefined || step.done !== true || step.error === true) continue;
          if (overrideOf(`step:${key}`, false)) toggleKey(`step:${key}`, false);
        }
        prevRunningKeys.current = now;
        if (finished.length === 0) return;
        setDoneHits((current) => {
          const next = { ...(current !== null && isRecord(current) ? current : {}) };
          for (const key of finished) next[key] = true;
          return next;
        });
        if (hitTimer.current !== undefined) clearTimeout(hitTimer.current);
        hitTimer.current = setTimeout(() => {
          hitTimer.current = undefined;
          setDoneHits(null);
        }, 800);
      }, [runningSig]);
      if (seenSteps.current === null || seenSteps.current.scope !== summary.scope) {
        seenSteps.current = { scope: summary.scope, keys: new Set(renderSteps.map(stepKeyOf)) };
      }
      React.useEffect(
        () => () => {
          if (ghostTimer.current !== undefined) clearTimeout(ghostTimer.current);
          if (hitTimer.current !== undefined) clearTimeout(hitTimer.current);
        },
        []
      );
      React.useEffect(() => {
        const previous = prevSteps.current;
        prevSteps.current = steps;
        if (prevScope.current !== summary.scope) {
          prevScope.current = summary.scope;
          return;
        }
        if (asOfTime !== null || previous.length === 0) return;
        const delta = stepWindowDelta(previous, steps);
        if (delta.dropped.length > 0) {
          setGhost(delta.dropped[delta.dropped.length - 1]);
          if (ghostTimer.current !== undefined) clearTimeout(ghostTimer.current);
          ghostTimer.current = setTimeout(() => {
            ghostTimer.current = undefined;
            setGhost(null);
          }, 520);
        }
        /* alternate two identical keyframes so the conveyor nudge replays on every slide */
        if (delta.added.length > 0 || delta.dropped.length > 0) setListTick((value) => value + 1);
      }, [steps]);
      /* team data + todos drive both the merged list and the step nesting */
      const team = isRecord(summary.team) ? summary.team : null;
      const members = team && Array.isArray(team.members) ? team.members.filter((member) => isRecord(member) && inTime(member)) : [];
      const teamTasks = team && Array.isArray(team.tasks) ? team.tasks.filter((task) => isRecord(task) && inTime(task)) : [];
      const subagents = team && Array.isArray(team.subagents) ? team.subagents.filter((sub) => isRecord(sub) && inTime(sub)) : [];
      const todoHistory = Array.isArray(summary.todoHistory) ? summary.todoHistory : [];
      let todos = Array.isArray(summary.todos) ? summary.todos : null;
      if (asOfTime !== null) {
        /* mirror buildState's turn scoping: a turn without its own todos must
           not inherit an earlier turn's snapshot while scrubbing */
        const scopeText = typeof summary.scope === "string" ? summary.scope : "";
        const scopedTurn = scopeText.startsWith("turn:")
          ? Number.parseInt(scopeText.slice(5), 10)
          : scopeText === "latest" && Number.isFinite(summary.latestTurn)
            ? summary.latestTurn
            : null;
        let snapshot = null;
        for (const record of todoHistory) {
          if (!isRecord(record) || !Array.isArray(record.todos)) continue;
          if (scopedTurn !== null && record.turn !== scopedTurn) continue;
          if ((record.time || 0) <= asOfTime) snapshot = record;
        }
        todos = snapshot !== null ? snapshot.todos : null;
      }
      const hasTodos = todos !== null && todos.length > 0;
      const hasTeam = members.length + teamTasks.length + subagents.length > 0;
      const showSteps = !hasTodos && steps.length > 0;
      const flashOf = (key) => (stepFlash !== null && isRecord(stepFlash) && stepFlash.key === key ? stepFlash.state : null);
      const overrideOf = (key, fallback) => {
        const stored = teamExpanded !== null && isRecord(teamExpanded) ? teamExpanded[key] : undefined;
        return typeof stored === "boolean" ? stored : fallback;
      };
      const toggleKey = (key, next) => setTeamExpanded({ ...(teamExpanded !== null && isRecord(teamExpanded) ? teamExpanded : {}), [key]: next });
      const ownedBy = (id) => teamTasks.filter((task) => task.ownerId === id);
      const taskRow = (task, depth) => {
        const status = TODO_KEYS[task.status] ? task.status : "pending";
        const blocked = Array.isArray(task.blockedBy) ? task.blockedBy.length : 0;
        const flash = flashOf(`teamtask-${task.id}`);
        const titleParts = [task.subject];
        if (task.description !== "") titleParts.push(task.description);
        titleParts.push(blocked > 0 ? `${t(TODO_KEYS[status])} · ${t("team.blocked", { n: blocked })}` : t(TODO_KEYS[status]));
        return h(
          "div",
          {
            className: "dsov-todo dsov-task",
            key: `task-${task.id}`,
            "data-status": status,
            "data-depth": depth > 0 ? String(depth) : undefined,
            "data-flash": flash === "ok" ? "ok" : flash === "err" ? "err" : undefined,
            title: titleParts.join("\n\n"),
            onClick: () => onStepClick({ callId: `teamtask-${task.id}`, name: task.subject, full: task.subject, seq: task.seq }),
          },
          h("span", { className: "dsov-todoIcon", "data-status": status }, h(TodoStatusIcon, { status })),
          h("span", { className: "dsov-taskSubject" }, task.subject),
          h("span", { className: "dsov-time", title: timeTitle(task.time) }, fmtTime(task.time))
        );
      };
      /* Whether a subagent child is still working right now. The parent log has no
         settled event for a continuable child, so the live roster is the only
         truthful source; historical or scrubbed views never consult it. */
      const liveWindow = asOfTime === null && liveScopeMatches(summary.scope, summary.latestTurn);
      const liveSubagentRunning = (childId) => {
        if (liveWindow !== true || typeof childId !== "string" || childId === "") return false;
        const rosterRow = sessionListRow(childId);
        return rosterRow !== null && rosterRow.running === true;
      };
      const runningSubagents = liveWindow === true ? subagents.filter((sub) => liveSubagentRunning(sub.childId)) : [];
      const subRow = (sub, depth, nested) => {
        const flash = flashOf(`subagent-${sub.childId}`);
        const label = sub.label !== "" ? sub.label : sub.childId;
        const agentName = typeof sub.name === "string" && sub.name !== "" ? sub.name : "";
        /* Nested under the creating step the parent row already carries the task
           label, so the child's own agent name leads; standalone rows keep the label. */
        const shown = nested === true && agentName !== "" ? agentName : label;
        const running = liveSubagentRunning(sub.childId);
        const external = sub.mode === "external";
        /* External catalog entries are not local sessions: only local children can
           be opened in the workspace. */
        const canSwitch = typeof sub.childId === "string" && sub.childId !== "" && !external && canNavigateSession();
        const modeLabel = sub.mode !== "" ? (SUBAGENT_MODE_KEYS[sub.mode] ? t(SUBAGENT_MODE_KEYS[sub.mode]) : sub.mode) : "";
        const detailParts = [label];
        if (agentName !== "" && agentName !== shown) detailParts.push(agentName);
        if (modeLabel !== "") detailParts.push(modeLabel);
        return h(
          "div",
          {
            className: "dsov-todo dsov-subagent",
            key: `subagent-${sub.childId}`,
            "data-depth": depth > 0 ? String(depth) : undefined,
            "data-flash": flash === "ok" ? "ok" : flash === "err" ? "err" : undefined,
            "data-running": running ? "true" : undefined,
            title: `${detailParts.join(" · ")}${canSwitch ? ` · ${t("role.switchTitle")}` : ""}`,
            /* An agent row is an entry point: on the Web it opens that child's
               overview, just like the roster items in the role bar. */
            onClick: canSwitch
              ? () => openSessionOverview(sub.childId)
              : () => onStepClick({ callId: `subagent-${sub.childId}`, name: sub.label, full: label, seq: sub.seq }),
          },
          h("span", { className: "dsov-todoIcon dsov-agentIcon" }, h(IconAgent, { size: 14 })),
          h("span", { className: "dsov-memberName" }, shown),
          modeLabel !== "" ? h("span", { className: "dsov-badge", "data-tone": "quiet" }, modeLabel) : null,
          /* Nested under the spawning step, the parent's status icon is the one
             running state; flat and todo rows have no such parent and keep the badge. */
          running && nested !== true ? h("span", { className: "dsov-badge", "data-tone": "brand" }, t("team.phase.active")) : null,
          h("span", { className: "dsov-time", title: timeTitle(sub.time) }, fmtTime(sub.time))
        );
      };
      /* members and subagents always read as agents: person icon, tinted red on failure */
      const memberIcon = (member, owned) => {
        const phase = typeof member.phase === "string" ? member.phase : "";
        if (phase === "failed") {
          return h("span", { className: "dsov-todoIcon dsov-agentIcon", "data-status": "failed" }, h(IconAgent, { size: 14 }));
        }
        return h("span", { className: "dsov-todoIcon dsov-agentIcon" }, h(IconAgent, { size: 14 }));
      };
      const memberRow = (member, depth, expandable, open) => {
        const owned = ownedBy(member.id);
        const phase = typeof member.phase === "string" ? member.phase : "";
        const titleParts = [];
        if (member.description !== "") titleParts.push(member.description);
        if (MEMBER_PHASE_KEYS[phase]) titleParts.push(t(MEMBER_PHASE_KEYS[phase]));
        /* Expandable member rows use the same hover swap as todo rows: the agent
           icon is the affordance, and the chevron only takes its place on hover or
           while the owned tasks are open. */
        const leading = expandable
          ? h(
              "span",
              { className: "dsov-todoIconSlot" },
              memberIcon(member, owned),
              h(
                "span",
                {
                  className: "dsov-chevron dsov-todoChevron",
                  "data-open": open ? "true" : "false",
                  title: t(open ? "progress.collapseTeam" : "progress.expandTeam"),
                  onClick: (event) => {
                    event.stopPropagation();
                    toggleKey(`member:${member.id}`, !open);
                  },
                },
                h(IconChevron, { size: 11 })
              )
            )
          : memberIcon(member, owned);
        return h(
          "div",
          {
            className: "dsov-todo dsov-member",
            key: `member-${member.id}`,
            "data-depth": depth > 0 ? String(depth) : undefined,
            "data-expandable": expandable ? "true" : "false",
            "data-open": expandable ? (open ? "true" : "false") : undefined,
            title: titleParts.length > 0 ? titleParts.join(" · ") : member.name,
            onClick: expandable ? () => toggleKey(`member:${member.id}`, !open) : undefined,
          },
          leading,
          h("span", { className: "dsov-memberName" }, member.name),
          h("span", { className: "dsov-memberDesc" }, member.description),
          h("span", { className: "dsov-time", title: timeTitle(member.time) }, fmtTime(member.time))
        );
      };
      /* attach team records under their creating step (steps view only) */
      const consumedMembers = new Set();
      const consumedTasks = new Set();
      const consumedSubs = new Set();
      /* delegates matched to a todo render nested under it and skip the flat tail */
      const todoAttachments = hasTodos && hasTeam ? planTodoAttachments(todos, members, teamTasks, subagents, todoHistory) : new Map();
      for (const list of todoAttachments.values()) {
        for (const item of list) {
          if (item.kind === "member") {
            consumedMembers.add(item.record.id);
            item.owned.forEach((task) => consumedTasks.add(task.id));
          } else if (item.kind === "sub") {
            consumedSubs.add(item.record.childId);
          } else {
            consumedTasks.add(item.record.id);
          }
        }
      }
      const stepAttachments = new Map();
      /* the subagent a step spawned: its live state drives the step's status chip */
      const stepSubagents = new Map();
      if (showSteps && hasTeam) {
        displaySteps.forEach((step, index) => {
          const teamKey = typeof step.teamKey === "string" ? step.teamKey : "";
          if (teamKey === "" || typeof step.name !== "string") return;
          const attached = [];
          if (step.name === "spawn_teammate") {
            const member = members.find((candidate) => candidate.name === teamKey && !consumedMembers.has(candidate.id));
            if (member !== undefined) {
              consumedMembers.add(member.id);
              const phase = typeof member.phase === "string" ? member.phase : "";
              attached.push({ row: memberRow(member, 1, false, false), unfinished: phase === "provisioning" || phase === "active" });
              ownedBy(member.id).forEach((task) => {
                if (consumedTasks.has(task.id)) return;
                consumedTasks.add(task.id);
                attached.push({ row: taskRow(task, 2), unfinished: task.status !== "completed" });
              });
            }
          } else if (step.name === "subagent" || step.name === "subagent_fork") {
            const sub = subagents.find((candidate) => (candidate.label === teamKey || candidate.childId === teamKey) && !consumedSubs.has(candidate.childId));
            if (sub !== undefined) {
              consumedSubs.add(sub.childId);
              stepSubagents.set(stepKeyOf(step, index), sub);
              attached.push({ row: subRow(sub, 1, true), unfinished: false });
            }
          } else if (step.name === "team_task_create") {
            /* owned tasks nest under their member instead; only unowned tasks attach here */
            const task = teamTasks.find(
              (candidate) =>
                candidate.subject === teamKey &&
                !consumedTasks.has(candidate.id) &&
                !(typeof candidate.ownerId === "string" && members.some((member) => member.id === candidate.ownerId))
            );
            if (task !== undefined) {
              consumedTasks.add(task.id);
              attached.push({ row: taskRow(task, 1), unfinished: task.status !== "completed" });
            }
          }
          if (attached.length > 0) stepAttachments.set(stepKeyOf(step, index), attached);
        });
      }
      /* records not attached to a visible step render flat in the list */
      const pushFlatTeam = (target) => {
        teamTasks.forEach((task) => {
          if (consumedTasks.has(task.id)) return;
          const ownerKnown = typeof task.ownerId === "string" && members.some((member) => member.id === task.ownerId);
          if (ownerKnown) return;
          target.push(taskRow(task, 0));
        });
        members.forEach((member) => {
          if (consumedMembers.has(member.id)) return;
          const owned = ownedBy(member.id).filter((task) => !consumedTasks.has(task.id));
          const expandable = owned.length > 0;
          const phase = typeof member.phase === "string" ? member.phase : "";
          const open = expandable ? overrideOf(`member:${member.id}`, owned.some((task) => task.status !== "completed") || phase === "provisioning") : false;
          target.push(memberRow(member, 0, expandable, open));
          if (expandable && open) owned.forEach((task) => target.push(taskRow(task, 1)));
        });
        subagents.forEach((sub) => {
          if (consumedSubs.has(sub.childId)) return;
          target.push(subRow(sub, 0));
        });
      };
      /* What an expanded step reveals: the full command/arg text plus the result. */
      const stepBodyOf = (step) => {
        if (step.name === "approval") return null;
        const command = typeof step.full === "string" ? step.full.trim() : "";
        const rawResult = step.error === true && typeof step.err === "string" && step.err !== "" ? step.err : typeof step.result === "string" ? step.result : "";
        const result = rawResult.trim();
        const purpose = typeof step.purpose === "string" ? step.purpose.trim() : "";
        if (command === "" && result === "" && purpose === "") return null;
        const duration = typeof step.endTime === "number" && typeof step.time === "number" ? Math.max(0, step.endTime - step.time) : null;
        return {
          purpose,
          command,
          result,
          error: step.error === true,
          duration,
          chars: typeof step.resultChars === "number" ? step.resultChars : null,
          truncated: step.resultTruncated === true,
          skipped: step.resultSkipped === true,
        };
      };
      /* Control tools carry no identifying argument: their row reads best from the
         recorded result (the same wait result/agent count the host chat shows). */
      const controlOutcomeOf = (step) => {
        if (step.error === true) return "";
        if (typeof step.result !== "string" || step.result.trim() === "" || step.resultTruncated === true || step.resultSkipped === true) return "";
        const text = step.result.trim();
        if (step.name === "wait_agent") {
          try {
            const parsed = JSON.parse(text);
            if (isRecord(parsed) && typeof parsed.timedOut === "boolean") return t(parsed.timedOut ? "progress.waitTimeout" : "progress.waitEnded");
          } catch {
            /* not a JSON result */
          }
          return "";
        }
        if (step.name === "list_agents") {
          if (text.startsWith("[") || text.startsWith("{")) {
            try {
              const parsed = JSON.parse(text);
              if (Array.isArray(parsed)) return t("progress.agentCount", { n: parsed.length });
            } catch {
              /* not JSON */
            }
            return "";
          }
          if (text === "(no subagents)") return t("progress.agentCount", { n: 0 });
          const lines = text.split(/\r?\n/).filter((line) => /^\S+ \[[^\]]+\]/.test(line));
          return lines.length > 0 ? t("progress.agentCount", { n: lines.length }) : "";
        }
        return "";
      };
      /* 审批 is part of the step it gates, not a neighbour: after the step's purpose
         line it leads the detail panel, so the gate reads before the command it
         unlocked, and the row carries a chip. */
      const approvalToneOf = (child) => {
        if (child.done !== true && child.error !== true) return "warn";
        return /denied|reject|deny/i.test(typeof child.approvalOutcome === "string" ? child.approvalOutcome : "") ? "err" : "ok";
      };
      const approvalTitleOf = (approvals, tr) => {
        const parts = [];
        for (const child of approvals) {
          const tool = typeof child.approvalTool === "string" && child.approvalTool !== "" ? child.approvalTool : typeof child.detail === "string" ? child.detail : "";
          const reason = typeof child.approvalReason === "string" ? child.approvalReason : "";
          const outcome = typeof child.approvalOutcome === "string" ? child.approvalOutcome : "";
          const tone = approvalToneOf(child);
          const state = tone === "warn" ? tr("step.approvalPending") : outcome;
          const line = [tool, reason, state].filter((part) => typeof part === "string" && part !== "").join(" · ");
          if (line !== "") parts.push(line);
        }
        return parts.length === 0 ? undefined : parts.join("\n");
      };
      const approvalBlock = (approvals) => {
        if (!Array.isArray(approvals) || approvals.length === 0) return null;
        return h(
          "div",
          { className: "dsov-stepApproval", key: "approval" },
          approvals.map((child) => {
            const tone = approvalToneOf(child);
            const tool = typeof child.approvalTool === "string" && child.approvalTool !== "" ? child.approvalTool : typeof child.detail === "string" ? child.detail : "";
            const reason = typeof child.approvalReason === "string" ? child.approvalReason : "";
            const outcome = typeof child.approvalOutcome === "string" ? child.approvalOutcome : "";
            const label = tone === "warn" ? t("step.approvalPending") : tone === "err" ? t("step.approvalDenied") : t("step.approvalApproved");
            const stamp = typeof child.endTime === "number" ? child.endTime : child.time;
            return h(
              "div",
              { className: "dsov-stepApprovalItem", key: typeof child.callId === "string" ? child.callId : "approval", "data-tone": tone },
              h(
                "div",
                { className: "dsov-stepApprovalHead" },
                h("span", { className: "dsov-stepApprovalIcon" }, h(IconTarget, { size: 11 })),
                h("span", { className: "dsov-stepApprovalName" }, t("step.approval")),
                tool !== "" ? h("span", { className: "dsov-stepApprovalTool" }, tool) : null,
                h("span", { className: "dsov-stepApprovalBadge", "data-tone": tone }, label),
                h("span", { className: "dsov-stepApprovalTime" }, fmtTime(stamp))
              ),
              reason !== "" ? h("div", { className: "dsov-stepApprovalReason" }, reason) : null,
              outcome !== "" && tone !== "warn" ? h("div", { className: "dsov-stepApprovalOutcome" }, outcome) : null
            );
          })
        );
      };
      const stepBodyBlock = (step, key, approvals) => {
        const body = stepBodyOf(step);
        const gated = approvalBlock(approvals);
        if (body === null && gated === null) return null;
        const meta = [];
        if (body !== null && body.duration !== null) meta.push(t("progress.stepDuration", { v: formatElapsed(body.duration) }));
        if (body !== null && body.chars !== null && body.chars > 0) meta.push(t("progress.stepChars", { n: body.chars }));
        if (body !== null && body.skipped) meta.push(t("progress.stepSkipped"));
        else if (body !== null && body.truncated) meta.push(t("progress.stepTruncated"));
        return h(
          "div",
          { className: "dsov-stepBody", key: `${key}-body` },
          body !== null && body.purpose !== ""
            ? h(
                "div",
                { className: "dsov-stepBodyPurpose" },
                h("span", { className: "dsov-stepBodyPurposeLabel" }, t("progress.stepPurpose")),
                h("span", { className: "dsov-stepBodyPurposeText" }, body.purpose)
              )
            : null,
          gated,
          /* A tool whose only label is its description would otherwise print the
             same sentence twice: once as the purpose and again as the command. */
          body !== null && body.command !== "" && body.command !== body.purpose
            ? h(
                "div",
                { className: "dsov-stepBodySec" },
                h("div", { className: "dsov-stepBodyLabel" }, t("progress.stepCommand")),
                h("pre", { className: "dsov-stepBodyText" }, body.command)
              )
            : null,
          body !== null && body.result !== ""
            ? h(
                "div",
                { className: "dsov-stepBodySec" },
                h("div", { className: "dsov-stepBodyLabel" }, t(body.error ? "progress.stepError" : "progress.stepResult")),
                h("pre", { className: body.error ? "dsov-stepBodyText dsov-stepBodyErr" : "dsov-stepBodyText" }, body.result)
              )
            : null,
          meta.length > 0 ? h("div", { className: "dsov-stepBodyMeta" }, meta.join(" · ")) : null
        );
      };

      const stepRow = (step, key, extraProps, isWaiting) => {
        const stepRunning = step.done !== true;
        const failed = step.error === true;
        const waitingRow = isWaiting === true && stepRunning && !failed;
        const detail = typeof step.detail === "string" && step.detail !== "" ? step.detail : controlOutcomeOf(step);
        const full = typeof step.full === "string" && step.full !== "" ? step.full : detail !== "" ? detail : typeof step.name === "string" ? step.name : "";
        const flash = stepFlash !== null && isRecord(stepFlash) && stepFlash.key === (typeof step.callId === "string" && step.callId !== "" ? step.callId : `${step.name}|${step.seq}`) ? stepFlash.state : null;
        const attached = stepAttachments.get(key);
        const approvals = approvalChildren.get(key);
        /* The call that spawned a subagent finishes as soon as the child starts;
           the child's own live state is what the row can meaningfully report. */
        const linkedSubagent = stepSubagents.get(key);
        const subagentActive = linkedSubagent !== undefined && liveSubagentRunning(linkedSubagent.childId);
        const dying = extraProps !== undefined && extraProps["data-exit"] === "true";
        const activeRow =
          dying !== true &&
          liveRunning === true &&
          liveState !== "waiting" &&
          stepRunning === true &&
          failed !== true &&
          waitingRow !== true &&
          liveStep !== null &&
          stepIdentityOf(step) === stepIdentityOf(liveStep);
        const hitRow = dying !== true && doneHits !== null && isRecord(doneHits) && doneHits[key] === true;
        const body = dying ? null : stepBodyOf(step);
        const gated = !dying && Array.isArray(approvals) && approvals.length > 0;
        const pendingApproval = gated && approvals.some((child) => approvalToneOf(child) === "warn");
        const expandable = (Array.isArray(attached) && attached.length > 0) || body !== null || gated;
        const open = expandable ? overrideOf(`step:${key}`, (Array.isArray(attached) && attached.some((item) => item.unfinished)) || pendingApproval) : false;
        /* The spawning call is already done, but the row stands for its child:
           while that child runs, the single running state lives in this status
           icon. The nested agent row then carries no second running badge. */
        const rowRunning = stepRunning || (subagentActive && failed !== true);
        const statusIcon =
          step.name === "compact-checkpoint"
            ? h("span", { className: "dsov-todoIcon dsov-compactIcon" }, h(IconCompact, { size: 15 }))
            : waitingRow
            ? h(
                "span",
                { className: "dsov-todoIcon", "data-status": "waiting" },
                h(
                  "svg",
                  { width: 15, height: 15, viewBox: "0 0 15 15", fill: "none", "aria-hidden": "true" },
                  h("circle", { cx: 7.5, cy: 7.5, r: 6, stroke: "currentColor", strokeWidth: 1.3, opacity: 0.45 }),
                  h("circle", { cx: 7.5, cy: 7.5, r: 2.4, fill: "currentColor", className: "dsov-todoPulse" })
                )
              )
            : h(
                "span",
                { className: "dsov-todoIcon", "data-status": rowRunning ? "in_progress" : "completed" },
                h(TodoStatusIcon, { status: rowRunning ? "in_progress" : "completed" })
              );
        /* The expand affordance is the status icon itself: hovering swaps it for a
           chevron in place, so nothing shifts and no second column appears. Every
           expandable step behaves this way, including the ones that spawned team
           members or subagents; the chevron stays visible while the step is open. */
        const swapChevron = h(
          "span",
          { className: "dsov-chevron dsov-stepSwapChevron", "data-open": open ? "true" : "false", "aria-hidden": "true" },
          h(IconChevron, { size: 12 })
        );
        const leading = !expandable
          ? statusIcon
          : h(
              "span",
              {
                className: "dsov-stepIconSwap",
                key: "swap",
                "data-open": open ? "true" : "false",
                title: t(open ? "progress.collapseStep" : "progress.expandStep"),
                onClick: (event) => {
                  event.stopPropagation();
                  toggleKey(`step:${key}`, !open);
                },
              },
              statusIcon,
              swapChevron
            );
        const row = h(
          "div",
          {
            className: "dsov-step",
            key,
            "data-error": failed ? "true" : "false",
            "data-waiting": waitingRow ? "true" : "false",
            "data-active": activeRow ? "true" : undefined,
            "data-hit": hitRow ? "true" : undefined,
            "data-flash": flash === "ok" ? "ok" : flash === "err" ? "err" : undefined,
            title: full === "" ? undefined : waitingRow ? `${t("progress.waiting")} · ${full}` : full,
            ...(extraProps === undefined ? {} : extraProps),
            onClick: () => onStepClick(step),
          },
          leading,
          h(
            "span",
            { className: "dsov-stepName" },
            step.name === "compact-checkpoint" ? t("step.compact") : step.name === "approval" ? t("step.approval") : typeof step.name === "string" ? step.name : ""
          ),
          h("span", { className: "dsov-stepDetail" }, detail),
          gated
            ? h(
                "span",
                {
                  className: "dsov-stepChip",
                  "data-tone": approvalToneOf(approvals[0]),
                  title: approvalTitleOf(approvals, t),
                },
                approvalToneOf(approvals[0]) === "warn" ? t("step.approvalPending") : t("step.approvalGated")
              )
            : null,
          h("span", { className: "dsov-time", title: timeTitle(typeof step.endTime === "number" ? step.endTime : step.time) }, fmtTime(typeof step.endTime === "number" ? step.endTime : step.time))
        );
        if (!open) return row;
        const extras = [];
        if (body !== null || gated) {
          const block = stepBodyBlock(step, key, approvals);
          if (block !== null) extras.push(block);
        }
        if (Array.isArray(attached)) for (const item of attached) extras.push(item.row);
        return extras.length === 0 ? row : [row, ...extras];
      };
      /* Nested approval row: its own two-line layout, because reusing the flat step
         row squeezed the reason into the ellipsised detail column (~38px in a 332px
         sidebar) and the text looked clipped away. The reason now wraps on its own
         line; the outcome becomes a small badge instead of trailing detail text. */
      const approvalChildRow = (step, key, isWaiting) => {
        const running = step.done !== true;
        const failed = step.error === true;
        const waitingRow = isWaiting === true && running && !failed;
        const tool = typeof step.approvalTool === "string" && step.approvalTool !== "" ? step.approvalTool : typeof step.detail === "string" ? step.detail : "";
        const reason = typeof step.approvalReason === "string" ? step.approvalReason : "";
        const outcome = typeof step.approvalOutcome === "string" ? step.approvalOutcome : "";
        const outcomeText =
          outcome === ""
            ? ""
            : /approved|allow/i.test(outcome)
            ? t("step.approvalApproved")
            : /denied|reject|deny/i.test(outcome)
            ? t("step.approvalDenied")
            : outcome;
        const outcomeOk = !/denied|reject|deny/i.test(outcome);
        const stamp = typeof step.endTime === "number" ? step.endTime : step.time;
        const hoverText = [tool, reason, outcome].filter((part) => typeof part === "string" && part !== "").join(" · ");
        return h(
          "div",
          {
            className: "dsov-step dsov-stepChild",
            key,
            "data-error": failed ? "true" : "false",
            "data-waiting": waitingRow ? "true" : "false",
            title: hoverText === "" ? undefined : hoverText,
          },
          waitingRow
            ? h(
                "span",
                { className: "dsov-todoIcon", "data-status": "waiting" },
                h(
                  "svg",
                  { width: 15, height: 15, viewBox: "0 0 15 15", fill: "none", "aria-hidden": "true" },
                  h("circle", { cx: 7.5, cy: 7.5, r: 6, stroke: "currentColor", strokeWidth: 1.3, opacity: 0.45 }),
                  h("circle", { cx: 7.5, cy: 7.5, r: 2.4, fill: "currentColor", className: "dsov-todoPulse" })
                )
              )
            : h(
                "span",
                { className: "dsov-todoIcon", "data-status": running ? "in_progress" : "completed" },
                h(TodoStatusIcon, { status: running ? "in_progress" : "completed" })
              ),
          h(
            "div",
            { className: "dsov-stepChildBody" },
            h(
              "div",
              { className: "dsov-stepChildTop" },
              h("span", { className: "dsov-stepName" }, t("step.approval")),
              tool !== "" ? h("span", { className: "dsov-stepChildTool" }, tool) : null,
              outcomeText !== ""
                ? h("span", { className: "dsov-stepChildOutcome", "data-ok": outcomeOk ? "true" : "false" }, outcomeText)
                : null,
              h("span", { className: "dsov-time", title: timeTitle(stamp) }, fmtTime(stamp))
            ),
            reason !== "" ? h("div", { className: "dsov-stepChildNote" }, reason) : null
          )
        );
      };

      const pushStepRow = (target, step, key, extraProps, isWaiting) => {
        const rendered = stepRow(step, key, extraProps, isWaiting);
        if (Array.isArray(rendered)) target.push(...rendered);
        else target.push(rendered);
      };
      /* Live HUD: one persistent status row above the goal/todos/steps so a long turn
         stays visibly alive between durable events (a step's own row can be off-window). */
      const liveName =
        liveStep === null
          ? ""
          : liveStep.name === "compact-checkpoint"
            ? t("step.compact")
            : liveStep.name === "approval"
              ? t("step.approval")
              : typeof liveStep.name === "string"
                ? liveStep.name
                : "";
      const liveDetail =
        liveStep !== null && typeof liveStep.detail === "string" && liveStep.detail !== "" ? liveStep.detail : "";
      const liveFull =
        liveStep !== null && typeof liveStep.full === "string" && liveStep.full !== "" ? liveStep.full : liveDetail;
      /* While the parent waits on wait_agent, naming the count of running children
         says more than the tool name alone; without live children the raw step
         label stays, exactly as before. */
      const liveWaitingOnSubagents = liveState !== "waiting" && liveStep !== null && liveStep.name === "wait_agent" && runningSubagents.length > 0;
      const liveNowText = liveWaitingOnSubagents
        ? t("progress.waitingSubagents", { n: runningSubagents.length })
        : liveState === "waiting"
          ? [liveName, liveDetail].filter((part) => part !== "").join(" · ")
          : liveStep !== null
            ? [liveName, liveDetail].filter((part) => part !== "").join(" · ")
            : t("progress.liveThinking");
      /* The status row is the section's only chrome: live while the turn runs or
         waits, and a neutral summary once it ends — the todo counter lives inside it
         (meter) instead of a second, differently styled progress bar. */
      const todoSummary = hasTodos ? summarizeTodos(todos) : null;
      const statusLive = liveVisible === true;
      const statusState = statusLive ? liveState : "summary";
      const meterText =
        todoSummary === null
          ? ""
          : t("progress.meterTitle", {
              completed: todoSummary.completed,
              total: todoSummary.total,
              running: todoSummary.running,
              pending: todoSummary.pending,
            });
      const summaryLeftover =
        todoSummary !== null && todoSummary.leftover > 0
          ? t("progress.leftover", { running: todoSummary.running, pending: todoSummary.pending })
          : "";
      const statusTitle =
        todoSummary !== null
          ? summaryLeftover !== "" && !statusLive
            ? `${meterText} · ${t("progress.staleHint")}`
            : meterText
          : liveFull === ""
            ? undefined
            : liveFull;
      const statusLabel = statusLive
        ? liveState === "waiting"
          ? t("progress.waiting")
          : t("progress.live")
        : todoSummary !== null
          ? t("progress.counts", { completed: todoSummary.completed, total: todoSummary.total })
          : "";
      const statusNow = statusLive ? liveNowText : summaryLeftover;
      const meterPercent =
        todoSummary === null || todoSummary.total === 0 ? 0 : Math.round((todoSummary.completed / todoSummary.total) * 100);
      const liveMeter =
        todoSummary !== null
          ? h(
              "span",
              {
                className: "dsov-liveMeter",
                role: "progressbar",
                "aria-valuemin": 0,
                "aria-valuemax": todoSummary.total,
                "aria-valuenow": todoSummary.completed,
                "aria-valuetext": meterText,
              },
              h("span", { className: "dsov-liveMeterTrack" }, h("span", { className: "dsov-liveMeterFill", style: { width: `${meterPercent}%` } })),
              statusLive
                ? h("span", { className: "dsov-liveMeterCount", "aria-hidden": "true" }, `${todoSummary.completed}/${todoSummary.total}`)
                : null
            )
          : null;
      const liveStrip =
        statusLive || todoSummary !== null
          ? h(
              "div",
              {
                className: "dsov-live",
                key: "live",
                "data-state": statusState,
                "data-complete": todoSummary !== null && todoSummary.leftover === 0 ? "true" : undefined,
                role: statusLive ? "status" : undefined,
                title: statusTitle,
              },
              h("span", { className: "dsov-livePulse", "aria-hidden": "true" }, h("span", { className: "dsov-liveDot" })),
              h(
                "span",
                { className: "dsov-liveText", "aria-live": statusLive ? "polite" : undefined },
                h("span", { className: "dsov-liveLabel" }, statusLabel),
                statusNow !== "" ? h("span", { className: "dsov-liveNow" }, statusNow) : null
              ),
              liveMeter !== null
                ? liveMeter
                : h(
                    "span",
                    { className: "dsov-liveBars", "aria-hidden": "true" },
                    [0, 1, 2, 3, 4].map((index) => h("i", { key: `bar-${index}` }))
                  ),
              statusLive && liveElapsed > 0
                ? h(
                    "span",
                    { className: "dsov-liveClock", title: t("progress.liveElapsedTitle"), "aria-hidden": "true" },
                    t("progress.liveElapsed", { v: formatElapsed(liveElapsed) })
                  )
                : null
            )
          : null;
      const kids = liveStrip !== null ? [liveStrip] : [];
      if (goal) {
        /* A session goal is a mode, not a todo: rounds are re-driven automatically.
           The banner says so, carries the phase and the round budget, and names the
           blocker/pause instead of leaving a bare objective line. */
        const phase = typeof goal.phase === "string" ? goal.phase : "";
        const roundsStarted = typeof goal.roundsStarted === "number" && goal.roundsStarted > 0 ? goal.roundsStarted : 0;
        const maxRounds = typeof goal.maxGoalRounds === "number" && goal.maxGoalRounds > 0 ? goal.maxGoalRounds : 0;
        const blockedReason = phase === "blocked" && typeof goal.blockedReason === "string" ? goal.blockedReason.trim() : "";
        const phaseLabel = GOAL_PHASE_KEYS[phase] ? t(GOAL_PHASE_KEYS[phase]) : phase || "—";
        const fact = maxRounds > 0 ? t("goal.rounds", { n: roundsStarted, max: maxRounds }) : roundsStarted > 0 ? t("goal.roundsNoLimit", { n: roundsStarted }) : "";
        const metaLine =
          phase === "complete"
            ? t("goal.done")
            : phase === "blocked"
              ? (blockedReason !== "" ? t("goal.blockedReason", { reason: blockedReason }) : t("goal.modeTip"))
              : phase === "paused"
                ? t("goal.pausedLine")
                : t("goal.modeLine");
        kids.push(
          h(
            "div",
            { className: "dsov-goal", key: "goal", "data-phase": phase === "" ? "unknown" : phase, title: t("goal.modeTip") },
            h(
              "div",
              { className: "dsov-goalHead" },
              h("span", { className: "dsov-goalIcon" }, h(IconTarget, { size: 13 })),
              h("span", { className: "dsov-goalMode" }, t("goal.mode")),
              h("span", { className: "dsov-goalPhase", "data-tone": GOAL_PHASE_TONES[phase] ?? "idle" }, phaseLabel),
              fact === "" ? null : h("span", { className: "dsov-goalFacts" }, fact)
            ),
            h("div", { className: "dsov-goalObjective" }, typeof goal.objective === "string" ? goal.objective : ""),
            h("div", { className: "dsov-goalMeta", "data-phase": phase === "" ? "unknown" : phase }, metaLine)
          )
        );
      }
      if (hasTodos) {
        const todoRows = [];
        todos.forEach((todo, index) => {
          const status = TODO_KEYS[todo.status] ? todo.status : "pending";
          const flash = promptFlash !== null && isRecord(promptFlash) && promptFlash.index === index ? promptFlash.state : null;
          const title = !todoPromptOn
            ? todo.content
            : flash === "inserted"
              ? t("progress.todoInserted")
              : flash === "copied"
                ? t("progress.todoCopied")
                : flash === "failed"
                  ? t("progress.todoFailed")
                  : t("progress.todoHint");
          const attached = todoAttachments.get(index);
          const expandable = Array.isArray(attached) && attached.length > 0;
          const open = expandable
            ? overrideOf(
                `todo:${index}`,
                attached.some((item) =>
                  item.kind === "task"
                    ? item.record.status !== "completed"
                    : item.kind === "member"
                      ? item.record.phase === "provisioning" || item.record.phase === "active" || item.owned.some((task) => task.status !== "completed")
                      : item.kind === "sub"
                        ? liveSubagentRunning(item.record.childId)
                        : false
                )
              )
            : false;
          todoRows.push(
            h(
              "div",
              {
                className: "dsov-todo",
                key: `todo-${index}`,
                "data-status": status,
                "data-flash": flash === "inserted" || flash === "copied" ? "ok" : flash === "failed" ? "err" : undefined,
                "data-expandable": expandable ? "true" : undefined,
                "data-open": expandable ? (open ? "true" : "false") : undefined,
                role: "button",
                tabIndex: todoPromptOn ? 0 : undefined,
                title,
                onClick: expandable ? () => toggleKey(`todo:${index}`, !open) : undefined,
                onDoubleClick: () => onTodoClick(index, todo.content),
                onKeyDown: (event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onTodoClick(index, todo.content);
                  }
                },
              },
              h(
                "span",
                { className: "dsov-todoIconSlot" },
                h("span", { className: "dsov-todoIcon", "data-status": status }, h(TodoStatusIcon, { status })),
                expandable
                  ? h(
                      "span",
                      {
                        className: "dsov-chevron dsov-todoChevron",
                        "data-open": open ? "true" : "false",
                        title: t(open ? "progress.collapseTeam" : "progress.expandTeam"),
                        onClick: (event) => {
                          event.stopPropagation();
                          toggleKey(`todo:${index}`, !open);
                        },
                      },
                      h(IconChevron, { size: 11 })
                    )
                  : null
              ),
              h("span", { className: "dsov-todoText" }, todo.content),
              h("span", { className: "dsov-todoStatus" }, t(TODO_KEYS[status]))
            )
          );
          if (expandable && open) {
            attached.forEach((item) => {
              if (item.kind === "member") {
                const memberExpandable = item.owned.length > 0;
                const memberOpen = memberExpandable ? overrideOf(`member:${item.record.id}`, item.owned.some((task) => task.status !== "completed")) : false;
                todoRows.push(memberRow(item.record, 1, memberExpandable, memberOpen));
                if (memberExpandable && memberOpen) item.owned.forEach((task) => todoRows.push(taskRow(task, 2)));
              } else if (item.kind === "sub") {
                todoRows.push(subRow(item.record, 1));
              } else {
                todoRows.push(taskRow(item.record, 1));
              }
            });
          }
        });
        kids.push(h("div", { className: "dsov-todos", key: "todos" }, todoRows));
      }
      if (hasTeam && !showSteps) pushFlatTeam(kids);
      if (showSteps) {
        const markWaiting = waiting === true && summary.scope === "latest";
        /* a step blocked on an approval is not the thing being waited on: the
           nested approval row carries the waiting state instead */
        const approvalBlocked = new Set();
        for (const [parentKey, list] of approvalChildren) {
          if (list.some((child) => child.done !== true && child.error !== true)) approvalBlocked.add(parentKey);
        }
        let waitingIndex = -1;
        if (markWaiting) {
          for (let index = renderSteps.length - 1; index >= 0; index -= 1) {
            if (approvalBlocked.has(stepKeyOf(renderSteps[index], index))) continue;
            if (renderSteps[index].done !== true && renderSteps[index].error !== true) {
              waitingIndex = index;
              break;
            }
          }
        }
        const rows = [];
        let freshCount = 0;
        for (const run of groupControlSteps(renderSteps)) {
          const items = run.steps.map((step, offset) => {
            const index = run.start + offset;
            return { step, index, key: stepKeyOf(step, index) };
          });
          let fresh = false;
          if (asOfTime === null) {
            /* A growing run animates only when its first row is new; a newly
               appended poll updates the same row in place instead of replaying
               its entrance on every long wait loop. */
            fresh = !seenSteps.current.keys.has(items[0].key);
            for (const item of items) {
              if (!seenSteps.current.keys.has(item.key)) seenSteps.current.keys.add(item.key);
            }
          }
          if (fresh) freshCount += 1;
          const enterProps = fresh ? { "data-enter": "true", style: { animationDelay: `${(freshCount - 1) * 45}ms` } } : undefined;
          if (items.length === 1) {
            const { step, key, index } = items[0];
            if (step.name === "approval") {
              /* an approval whose tool call fell outside the window still needs a row */
              rows.push(approvalChildRow(step, key, step.done !== true && step.error !== true));
              continue;
            }
            pushStepRow(rows, step, key, enterProps, index === waitingIndex);
            continue;
          }
          /* A consecutive polling/listing run reads as one row; its individual
             calls stay one click away through the shared expand affordance. */
          const groupId = `control-${items[0].key}`;
          const toggleName = `control:${items[0].key}`;
          const open = overrideOf(toggleName, false);
          const waitCount = items.filter((item) => item.step.name === "wait_agent").length;
          const listCount = items.length - waitCount;
          const primary = waitCount > 0 ? t("progress.waitingAgents") : t("progress.listingAgents");
          const detail = waitCount > 0 && listCount > 0
            ? `×${waitCount} · ${t("progress.listingAgents")} ×${listCount}`
            : `×${items.length}`;
          const groupRunning = items.some((item) => item.step.done !== true);
          const groupFailed = items.some((item) => item.step.error === true);
          const waitingInGroup = waitingIndex >= run.start && waitingIndex < run.start + items.length;
          const groupWaiting = !open && waitingInGroup;
          const groupActive =
            !open &&
            liveRunning === true &&
            liveState !== "waiting" &&
            liveStep !== null &&
            items.some((item) => stepIdentityOf(item.step) === stepIdentityOf(liveStep));
          const groupHit = !open && doneHits !== null && isRecord(doneHits) && items.some((item) => doneHits[item.key] === true);
          const last = items[items.length - 1].step;
          const stamp = typeof last.endTime === "number" ? last.endTime : last.time;
          const statusIcon = groupWaiting
            ? h(
                "span",
                { className: "dsov-todoIcon", "data-status": "waiting" },
                h(
                  "svg",
                  { width: 15, height: 15, viewBox: "0 0 15 15", fill: "none", "aria-hidden": "true" },
                  h("circle", { cx: 7.5, cy: 7.5, r: 6, stroke: "currentColor", strokeWidth: 1.3, opacity: 0.45 }),
                  h("circle", { cx: 7.5, cy: 7.5, r: 2.4, fill: "currentColor", className: "dsov-todoPulse" })
                )
              )
            : h(
                "span",
                { className: "dsov-todoIcon", "data-status": groupRunning ? "in_progress" : "completed" },
                h(TodoStatusIcon, { status: groupRunning ? "in_progress" : "completed" })
              );
          const swapChevron = h(
            "span",
            { className: "dsov-chevron dsov-stepSwapChevron", "data-open": open ? "true" : "false", "aria-hidden": "true" },
            h(IconChevron, { size: 12 })
          );
          rows.push(
            h(
              "div",
              {
                className: "dsov-step dsov-stepGroup",
                key: groupId,
                "data-error": groupFailed ? "true" : "false",
                "data-waiting": groupWaiting ? "true" : "false",
                "data-active": groupActive ? "true" : undefined,
                "data-hit": groupHit ? "true" : undefined,
                "data-group": "true",
                title: t(open ? "progress.collapseCalls" : "progress.expandCalls"),
                ...(enterProps === undefined ? {} : enterProps),
                onClick: () => toggleKey(toggleName, !open),
              },
              h(
                "span",
                {
                  className: "dsov-stepIconSwap",
                  key: "swap",
                  "data-open": open ? "true" : "false",
                  title: t(open ? "progress.collapseCalls" : "progress.expandCalls"),
                  onClick: (event) => {
                    event.stopPropagation();
                    toggleKey(toggleName, !open);
                  },
                },
                statusIcon,
                swapChevron
              ),
              h("span", { className: "dsov-stepName" }, primary),
              h("span", { className: "dsov-stepDetail" }, detail),
              h("span", { className: "dsov-time", title: timeTitle(stamp) }, fmtTime(stamp))
            )
          );
          if (!open) continue;
          const memberRows = [];
          for (const item of items) {
            pushStepRow(memberRows, item.step, item.key, undefined, item.index === waitingIndex);
          }
          rows.push(h("div", { className: "dsov-stepGroupBody", key: `${groupId}-rows` }, memberRows));
        }
        if (ghost !== null && isRecord(ghost) && !stepsOpen) {
          pushStepRow(rows, ghost, `ghost-${ghost.callId}`, { "data-exit": "true" }, false);
        }
        if (hasTeam) pushFlatTeam(rows);
        const stepsHeadText = t(stepsOpen ? "progress.allSteps" : "progress.recentSteps");
        const stepsToggle = (suffix) =>
          canExpand
            ? h(
                "button",
                {
                  type: "button",
                  key: `stepsToggle-${suffix}`,
                  className: "dsov-moreSteps",
                  title: stepsOpen ? t("progress.hideEarlierSteps") : t("progress.moreStepsCount", { n: expandedSteps.length - steps.length }),
                  "aria-expanded": stepsOpen ? "true" : "false",
                  onClick: () => setStepsExpanded(!stepsOpen),
                },
                t(stepsOpen ? "progress.hideEarlierSteps" : "progress.showEarlierSteps"),
                h(IconHistory, { size: 12, className: "dsov-moreIcon" })
              )
            : null;
        kids.push(
          h(
            "div",
            { className: "dsov-stepsHead", key: "stepsHead" },
            h("span", { className: "dsov-stepsHeadLabel", title: stepsHeadText }, stepsHeadText),
            stepsToggle("head")
          )
        );
        kids.push(h("div", { className: "dsov-steps", key: "steps", "data-nudge": listTick === 0 ? undefined : listTick % 2 === 0 ? "even" : "odd" }, rows));
        /* An expanded list is long enough to scroll away from its own header control,
           so the collapse action is repeated where the reading ends. */
        if (stepsOpen && canExpand) kids.push(h("div", { className: "dsov-stepsFoot", key: "stepsFoot" }, stepsToggle("foot")));
      }
      return h(
        Section,
        {
          id: "progress",
          ...sectionIntroProps(introSeq, 0),
          icon: h(IconProgress, { size: 15 }),
          title: t("section.progress"),
          empty: t(summary.scope === "all" ? "progress.empty" : "progress.emptyTurn"),
          live: liveVisible,
          /* the collapsed list never overflows (six-step window / full todo list), so the
             body keeps its natural height and can never flash a scrollbar; the expanded
             list is pinned to one height so arriving steps scroll inside it instead of
             resizing the section */
          bodyMode: stepsOpen ? "fixed" : "auto",
        },
        kids
      );
    }

    function ArtifactsSection({ summary, t, binding, stats, changeFiles, asOf, introSeq }) {
      const cfg = useConfig();
      const asOfTime = typeof asOf === "number" && asOf > 0 ? asOf : null;
      const fmtTime = (ts) => formatTime(ts, cfg.timeMode, summary.turnStart);
      const timeTitle = (ts) => (cfg.timeMode === "elapsed" ? formatTime(ts) : undefined);
      const sessionId = binding ? binding.sessionId : undefined;
      const cwd = sessionCwd(sessionId);
      /* files the Scope's Git snapshots recorded but no artifact names join the list */
      const visibleArtifacts = artifactRows(
        cwd,
        asOfTime === null ? summary.artifacts : summary.artifacts.filter((artifact) => (artifact.firstTime || artifact.time || 0) <= asOfTime),
        changeFiles,
        asOfTime
      );
      const canFileMenu = hostSessionRemote() !== null;
      const [fileMenu, setFileMenu] = React.useState(null);
      const [planMenu, setPlanMenu] = React.useState(null);
      React.useEffect(() => {
        if (fileMenu === null && planMenu === null) return undefined;
        const close = () => {
          setFileMenu(null);
          setPlanMenu(null);
        };
        const onKey = (event) => {
          if (event.key === "Escape") close();
        };
        document.addEventListener("mousedown", close);
        document.addEventListener("keydown", onKey);
        window.addEventListener("scroll", close, true);
        window.addEventListener("resize", close);
        return () => {
          document.removeEventListener("mousedown", close);
          document.removeEventListener("keydown", onKey);
          window.removeEventListener("scroll", close, true);
          window.removeEventListener("resize", close);
        };
      }, [fileMenu, planMenu]);
      const turns = summary.changeTurns;
      const latest = turns.length > 0 ? turns[turns.length - 1] : null;
      const action =
        latest && latest.turn >= 1
          ? h(
              "button",
              { type: "button", className: "dsov-headAction", onClick: () => openChangesReview(sessionId, latest) },
              h(IconCompare, { size: 13 }),
              t("artifacts.viewAll")
            )
          : null;
      const rows = visibleArtifacts.map((artifact, index) => {
        const stat = stats ? stats.get(absPath(cwd, artifact.path)) : undefined;
        const showCounts = stat !== undefined && !stat.binary && !stat.oversized && (stat.added > 0 || stat.deleted > 0);
        const isMemory = typeof artifact.path === "string" && artifact.path.startsWith("viking://");
        const isConclusion = artifact.kind === "conclusion";
        const isPlan = artifact.plan === true;
        const isChange = artifact.changed === true;
        const planName = isPlan ? (typeof artifact.planTitle === "string" && artifact.planTitle !== "" ? artifact.planTitle : t("artifact.plan")) : "";
        const buttonProps = {
          type: "button",
          className: "dsov-row",
          title: isConclusion
            ? `${artifact.title} · ${t("artifact.conclusionHint")}`
            : isPlan
              ? planName
              : isChange
                ? `${typeof artifact.display === "string" && artifact.display !== "" ? artifact.display : artifact.path} · ${t("artifact.changeHint")}`
                : artifact.description
                  ? `${artifact.path} — ${artifact.description}`
                  : artifact.path,
          onClick: () => openArtifact(binding, artifact, stats),
          onContextMenu:
            canFileMenu && !isMemory && !isPlan && !isConclusion
              ? (event) => {
                  event.preventDefault();
                  setFileMenu({ x: event.clientX, y: event.clientY, path: absPath(cwd, artifact.path) });
                }
              : undefined,
        };
        const children = [
          h(
            "span",
            { className: "dsov-fileIcon" },
            isConclusion
              ? h("span", { className: "dsov-fileMark", "data-kind": "conclusion" }, h(IconConclusion, { size: 15 }))
              : isPlan
                ? h(IconPlan, { size: 20 })
                : h(FileTypeIcon, { path: artifact.path, size: 20 })
          ),
          h("span", { className: "dsov-artifactName" }, isConclusion ? artifact.title : isPlan ? planName : basename(artifact.path)),
          showCounts
            ? h(
                "span",
                { className: "dsov-counts" },
                stat.added > 0 ? h("span", { className: "dsov-added" }, `+${stat.added}`) : null,
                stat.deleted > 0 ? h("span", { className: "dsov-deleted" }, `-${stat.deleted}`) : null
              )
            : stat !== undefined && (stat.binary || stat.oversized)
              ? h("span", { className: "dsov-badge", "data-tone": "quiet" }, t("artifact.binary"))
              : null,
          isMemory ? h("span", { className: "dsov-badge", "data-tone": "quiet" }, t("artifact.memory")) : null,
          isChange ? h("span", { className: "dsov-badge", "data-tone": "quiet" }, t("artifact.change")) : null,
          artifact.presented ? h("span", { className: "dsov-badge", "data-tone": "brand" }, t("artifact.presented")) : null,
          isPlan ? h("span", { className: "dsov-badge", "data-tone": "plan" }, t("artifact.plan")) : null,
          isConclusion ? h("span", { className: "dsov-badge", "data-tone": "brand" }, t("artifact.conclusion")) : null,
          isConclusion && typeof artifact.chars === "number" ? h("span", { className: "dsov-badge", "data-tone": "quiet" }, t("artifact.conclusionChars", { n: artifact.chars })) : null,
          h("span", { className: "dsov-rowTail" }, h("span", { className: "dsov-time", title: timeTitle(artifact.time) }, fmtTime(artifact.time))),
        ];
        const rowKey = `${artifact.path}#${index}`;
        if (!isPlan) return h("button", { ...buttonProps, key: rowKey }, ...children);
        /* Plan rows keep their click (the host plan page) and gain a hover entry:
           the workbench needs no new surface to reach already-approved plans. */
        const hasPlanIdentity =
          (typeof artifact.planCallId === "string" && artifact.planCallId !== "") || (typeof artifact.previewKey === "string" && artifact.previewKey !== "");
        return h(
          "div",
          { className: "dsov-planRow", key: rowKey },
          h("button", buttonProps, ...children),
          hasPlanIdentity
            ? h(
                "button",
                {
                  type: "button",
                  className: "dsov-planRowAction",
                  title: t("planWorkbench.open"),
                  "aria-label": t("planWorkbench.open"),
                  onClick: (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setPlanMenu({ x: event.clientX, y: event.clientY, artifact, sessionId });
                  },
                },
                h(IconPlan, { size: 14 })
              )
            : null
        );
      });
      if (fileMenu !== null) rows.push(h(ArtifactFileMenu, { key: "dsov-file-menu", menu: fileMenu, t, onClose: () => setFileMenu(null) }));
      if (planMenu !== null) rows.push(h(PlanRowMenu, { key: "dsov-plan-menu", menu: planMenu, t, onClose: () => setPlanMenu(null) }));
      return h(
        Section,
        {
          id: "artifacts",
          ...sectionIntroProps(introSeq, 70),
          icon: h(IconArtifact, { size: 15 }),
          title: t("section.artifacts"),
          badge: visibleArtifacts.length > 0 ? String(visibleArtifacts.length) : undefined,
          empty: t("artifacts.empty"),
          action,
        },
        rows
      );
    }

    const PRODUCER_KEYS = {
      "runtime-context": "reference.producer.runtimeContext",
      "skill-catalog": "reference.producer.skillCatalog",
      "agent-instructions": "reference.producer.agentInstructions",
    };

    const KIND_KEYS = {
      context: "reference.kind.context",
      memory: "reference.kind.memory",
      "memory-file": "reference.kind.memory",
      skill: "reference.kind.skill",
      file: "reference.kind.file",
      session: "reference.kind.session",
    };

    function refTitle(ref, t) {
      if (ref.kind === "context" && typeof ref.producer === "string") {
        const key = PRODUCER_KEYS[ref.producer];
        if (key) return t(key);
      }
      return ref.label || (KIND_KEYS[ref.kind] ? t(KIND_KEYS[ref.kind]) : "");
    }

    /* Multi-select dropdown filtering references by display type; menu stays open while toggling. */
    function RefTypeFilter({ types, selected, label, t }) {
      const [open, setOpen] = React.useState(false);
      const rootRef = React.useRef(null);
      React.useEffect(() => {
        if (!open || typeof document === "undefined") return undefined;
        const onDocDown = (event) => {
          const root = rootRef.current;
          if (root && event.target instanceof Node && !root.contains(event.target)) setOpen(false);
        };
        document.addEventListener("pointerdown", onDocDown, true);
        return () => document.removeEventListener("pointerdown", onDocDown, true);
      }, [open]);
      const toggle = (kind) => {
        if (selected.indexOf(kind) === -1) setRefTypes([...selected, kind]);
        else setRefTypes(selected.filter((item) => item !== kind));
      };
      return h(
        "div",
        { className: "dsov-typeFilter", ref: rootRef },
        h(
          "button",
          {
            type: "button",
            className: "dsov-filterBtn",
            "data-active": selected.length > 0 ? "true" : "false",
            "aria-haspopup": "menu",
            "aria-expanded": open === true,
            title: t("reference.types.title"),
            onClick: () => setOpen(!open),
          },
          t("reference.types"),
          selected.length > 0 ? h("span", { className: "dsov-typeCount" }, String(selected.length)) : null,
          h("span", { className: "dsov-set-caret", "data-open": open === true ? "true" : "false" }, h(IconChevron, { size: 10 }))
        ),
        open === true
          ? h(
              "div",
              { className: "dsov-set-menu dsov-typeMenu", role: "menu" },
              h(
                "button",
                {
                  type: "button",
                  role: "menuitem",
                  className: "dsov-set-menuItem",
                  "data-selected": selected.length === 0 ? "true" : "false",
                  onClick: () => {
                    setRefTypes([]);
                    setOpen(false);
                  },
                },
                h("span", { className: "dsov-typeCheck", "aria-hidden": "true" }, selected.length === 0 ? "✓" : ""),
                t("reference.types.all")
              ),
              types.map((kind) =>
                h(
                  "button",
                  {
                    type: "button",
                    role: "menuitemcheckbox",
                    key: kind,
                    className: "dsov-set-menuItem",
                    "aria-checked": selected.indexOf(kind) !== -1,
                    "data-selected": selected.indexOf(kind) !== -1 ? "true" : "false",
                    onClick: () => toggle(kind),
                  },
                  h("span", { className: "dsov-typeCheck", "aria-hidden": "true" }, selected.indexOf(kind) !== -1 ? "✓" : ""),
                  label(kind)
                )
              )
            )
          : null
      );
    }

    /** Ref tile: viking rows get file/folder icons, other kinds keep their type icon. */
    function refTile(ref) {
      if (ref.kind === "file") return h(FileTypeIcon, { path: ref.label, size: 18 });
      if ((ref.kind === "memory-file" || ref.kind === "skill") && typeof ref.uri === "string" && isVikingUri(ref.uri)) {
        return vikingIsDir(ref.uri) ? h(FileTypeIcon, { kind: "folder", size: 18 }) : h(FileTypeIcon, { path: ref.uri, size: 18 });
      }
      return h(RefIcon, { kind: ref.kind, size: 14 });
    }

    /* per-session memory of reference keys whose entrance already animated
       (page lifetime): collapsing, scope switching and tab remounts never replay */
    const seenRefKeys = new Map();
    function seenRefKeysFor(sessionId) {
      const storeKey = typeof sessionId === "string" && sessionId !== "" ? sessionId : "-";
      let set = seenRefKeys.get(storeKey);
      if (set === undefined) {
        set = new Set();
        seenRefKeys.set(storeKey, set);
      }
      return set;
    }
    function refKeyOf(ref) {
      return isRecord(ref) && typeof ref.key === "string" && ref.key !== "" ? ref.key : `label:${isRecord(ref) ? ref.label : ""}`;
    }

    function ReferencesSection({ summary, t, sessionId, asOf, introSeq }) {
      const cfg = useConfig();
      const asOfTime = typeof asOf === "number" && asOf > 0 ? asOf : null;
      const allRefs = asOfTime === null ? summary.references : summary.references.filter((ref) => (ref.firstTime || ref.time || 0) <= asOfTime);
      const fmtTime = (ts) => formatTime(ts, cfg.timeMode, summary.turnStart);
      const timeTitle = (ts) => (cfg.timeMode === "elapsed" ? formatTime(ts) : undefined);
      const sortMode = useRefSort();
      const hideCommon = useHideCommonRefs();
      /* "all" spans the session (count turns); a turn view reports that turn's mentions. */
      const multiTurn = summary.scope === "all";
      /* "count" means turn coverage across the session, or mentions inside one turn. */
      const sortLabelOf = (mode) =>
        mode === "count" && multiTurn === false ? t("reference.sort.hits.title") : t(`reference.sort.${mode}.title`);
      const typeFilter = useRefTypes();
      const [revealState, setRevealState] = React.useState({});
      const revealTimers = React.useRef({});
      React.useEffect(() => {
        const timers = revealTimers.current;
        return () => {
          for (const key of Object.keys(timers)) clearTimeout(timers[key]);
        };
      }, []);
      /* Per-key flash: a new click never keeps an older chip lit; ok/err fade after 1.2s. */
      const flashChip = (chip, value) => {
        setRevealState((previous) => {
          const base = isRecord(previous) ? previous : {};
          if (value === undefined) {
            if (!(chip in base)) return previous;
            const next = { ...base };
            delete next[chip];
            return next;
          }
          return { ...base, [chip]: value };
        });
        const existing = revealTimers.current[chip];
        if (existing !== undefined) {
          clearTimeout(existing);
          delete revealTimers.current[chip];
        }
        if (value !== undefined && value !== "pending") {
          revealTimers.current[chip] = setTimeout(() => {
            delete revealTimers.current[chip];
            flashChip(chip, undefined);
          }, 1200);
        }
      };
      const scoped = hideCommon ? allRefs.filter((ref) => ref.ubiquitous !== true) : allRefs;
      const selectedTypes = Array.isArray(typeFilter) ? typeFilter : [];
      const filtered = selectedTypes.length === 0 ? scoped : scoped.filter((ref) => selectedTypes.indexOf(refDisplayType(ref)) !== -1);
      const sorted = sortReferences(filtered, sortMode, multiTurn);
      /* first-appearance animation: brand-new rows rise in with a small stagger;
         scrubbing the timeline never animates (rows would flicker in and out) */
      const seenRefs = seenRefKeysFor(sessionId);
      const enterDelays = new Map();
      if (asOfTime === null) {
        let batch = 0;
        for (const ref of sorted) {
          const refKey = refKeyOf(ref);
          if (seenRefs.has(refKey)) continue;
          enterDelays.set(refKey, Math.min(batch, 11) * 45);
          batch += 1;
        }
      }
      React.useEffect(() => {
        if (asOfTime !== null) {
          for (const ref of sorted) seenRefs.add(refKeyOf(ref));
          return undefined;
        }
        /* mark after the longest animation finished so quick re-renders keep the
           attribute (a CSS animation never restarts while the attribute stays) */
        const timer = setTimeout(() => {
          for (const ref of sorted) seenRefs.add(refKeyOf(ref));
        }, 900);
        return () => clearTimeout(timer);
      });
      const rows = sorted.map((ref, index) => {
        const detail = Array.isArray(ref.detail) ? ref.detail : [];
        const shown = detail.slice(0, 8);
        const extra = detail.length - shown.length;
        const skillCatalog = ref.producer === "skill-catalog" && shown.length > 0;
        const content = [
          h("span", { className: "dsov-tile", key: "tile" }, refTile(ref)),
          h(
            "span",
            { className: "dsov-rowText", key: "text" },
            h(
              "span",
              { className: "dsov-rowTitle" },
              h("span", { className: "dsov-rowName" }, refTitle(ref, t)),
              h("span", { className: "dsov-badge" }, t(KIND_KEYS[ref.kind] ?? "reference.kind.context")),
              ref.form ? h("span", { className: "dsov-badge", "data-tone": "quiet" }, t(`reference.form.${ref.form}`) === `reference.form.${ref.form}` ? ref.form : t(`reference.form.${ref.form}`)) : null,
              (multiTurn ? refTurnsOf(ref) > 1 : refHitsOf(ref) > 1)
                ? h(
                    "span",
                    {
                      className: "dsov-badge",
                      "data-tone": "quiet",
                      title: multiTurn
                        ? t("reference.turnsTitle", { turns: refTurnsOf(ref), times: refHitsOf(ref) })
                        : t("reference.timesTitle", { times: refHitsOf(ref) }),
                    },
                    multiTurn ? t("reference.turns", { n: refTurnsOf(ref) }) : t("reference.times", { n: refHitsOf(ref) })
                  )
                : null
            ),
            shown.length > 0
              ? h(
                  "span",
                  { className: "dsov-chips" },
                  shown.map((chip, chipIndex) => {
                    if (!skillCatalog) return h("span", { className: "dsov-chip", key: `${chip}#${chipIndex}`, title: chip }, chip);
                    const state = isRecord(revealState) ? revealState[chip] : undefined;
                    const failed = typeof state === "string" && state !== "pending" && state !== "ok";
                    const title =
                      state === "ok"
                        ? t("viking.revealed")
                        : failed
                          ? `${t("skill.revealFailed")}: ${state}`
                          : state === "pending"
                            ? t("skill.revealPending")
                            : t("skill.revealTitle", { name: chip });
                    return h(
                      "button",
                      {
                        type: "button",
                        className: "dsov-chip dsov-chipBtn",
                        key: `${chip}#${chipIndex}`,
                        title,
                        "data-flash": state === "ok" ? "ok" : failed ? "err" : state === "pending" ? "pending" : undefined,
                        onClick: (event) => {
                          event.stopPropagation();
                          flashChip(chip, "pending");
                          revealInSystem({ kind: "skill", name: chip, account: cfg.vikingAccount, user: cfg.vikingUser })
                            .then((failure) => flashChip(chip, failure === null ? "ok" : failure))
                            .catch(() => flashChip(chip, "error"));
                        },
                      },
                      chip
                    );
                  }),
                  extra > 0 ? h("span", { className: "dsov-chip" }, t("reference.more", { n: extra })) : null
                )
              : null
          ),
          h("span", { className: "dsov-time", key: "time", title: timeTitle(ref.time) }, fmtTime(ref.time)),
        ];
        const isFile = ref.kind === "file";
        const enterDelay = enterDelays.get(refKeyOf(ref));
        const enterProps = enterDelay === undefined ? { key: `ref-${refKeyOf(ref)}` } : { key: `ref-${refKeyOf(ref)}`, "data-enter": "true", style: { animationDelay: `${enterDelay}ms` } };
        if (isFile) {
          return h(
            "button",
            {
              type: "button",
              className: "dsov-row",
              ...enterProps,
              title: ref.label,
              onClick: () => openSessionFile(sessionId, ref.label),
            },
            ...content
          );
        }
        if ((ref.kind === "memory-file" || ref.kind === "skill") && isVikingUri(ref.uri) && cfg.vikingPreview && cfg.vikingUrl !== "") {
          return h(
            "button",
            {
              type: "button",
              className: "dsov-row",
              ...enterProps,
              title: ref.uri,
              onClick: () => openVikingPreview(ref.uri),
            },
            ...content
          );
        }
        if (typeof ref.previewKey === "string" && readContextPreview(ref.previewKey) !== null) {
          return h(
            "button",
            {
              type: "button",
              className: "dsov-row",
              ...enterProps,
              title: t("reference.previewHint"),
              onClick: () => openContextPreview(ref.previewKey),
            },
            ...content
          );
        }
        return h(
          "div",
          { className: "dsov-row dsov-rowStatic", ...enterProps, title: isVikingUri(ref.uri) ? ref.uri : ref.label },
          ...content
        );
      });
      const ubiquitousCount = allRefs.filter((ref) => ref.ubiquitous === true).length;
      const typeSet = [];
      for (const ref of allRefs) {
        const kind = refDisplayType(ref);
        if (kind !== "" && typeSet.indexOf(kind) === -1) typeSet.push(kind);
      }
      typeSet.sort((left, right) => kindRank(left) - kindRank(right));
      const typeLabel = (kind) => (KIND_KEYS[kind] ? t(KIND_KEYS[kind]) : kind);
      const chips =
        selectedTypes.length > 0
          ? h(
              "div",
              { className: "dsov-typeChips", key: "typeChips" },
              selectedTypes.map((kind) =>
                h(
                  "button",
                  {
                    type: "button",
                    key: kind,
                    className: "dsov-typeChip",
                    title: t("reference.types.remove"),
                    onClick: () => setRefTypes(selectedTypes.filter((item) => item !== kind)),
                  },
                  typeLabel(kind),
                  h("span", { className: "dsov-typeChipX", "aria-hidden": "true" }, "×")
                )
              )
            )
          : null;
      return h(
        Section,
        {
          id: "references",
          ...sectionIntroProps(introSeq, 140),
          icon: h(IconReference, { size: 15 }),
          title: t("section.references"),
          badge: filtered.length > 0 ? String(filtered.length) : undefined,
          empty: hideCommon && ubiquitousCount > 0 && scoped.length === 0 ? t("references.onlyCommon") : t("references.empty"),
          action:
            allRefs.length > 1
              ? h(
                  "div",
                  { className: "dsov-refControls" },
                  typeSet.length > 1
                    ? h(RefTypeFilter, { types: typeSet, selected: selectedTypes, label: typeLabel, t })
                    : null,
                  ubiquitousCount > 0
                    ? h(
                        "button",
                        {
                          type: "button",
                          className: "dsov-filterBtn",
                          "data-active": hideCommon ? "true" : "false",
                          title: t("reference.hideCommon.title"),
                          onClick: () => setHideCommonRefs(!hideCommon),
                        },
                        h(IconFilter, { size: 11 }),
                        t("reference.hideCommon")
                      )
                    : null,
                  h(
                    "div",
                    { className: "dsov-seg" },
                    REF_SORT_MODES.map((mode) =>
                      h(
                        "button",
                        {
                          type: "button",
                          key: mode,
                          className: "dsov-segBtn",
                          "data-active": sortMode === mode ? "true" : "false",
                          title:
                            (sortMode === mode ? `${sortLabelOf(mode)} · ${t("reference.sort.cancel")}` : sortLabelOf(mode)),
                          onClick: () => setRefSort(sortMode === mode ? "" : mode),
                        },
                        mode === "count" && multiTurn === false ? t("reference.sort.hits") : t(`reference.sort.${mode}`)
                      )
                    )
                  )
                )
              : null,
        },
        chips,
        ...rows
      );
    }

    /* ------------------------------------------------------------------ */
    /* Composed content                                                    */
    /* ------------------------------------------------------------------ */

    function formatDuration(ms) {
      const total = Math.max(0, Math.round((Number.isFinite(ms) ? ms : 0) / 1000));
      const hours = Math.floor(total / 3600);
      const minutes = Math.floor((total % 3600) / 60);
      const seconds = total % 60;
      if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}m`;
      if (minutes > 0) return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
      return `${seconds}s`;
    }

    /** Sub-minute durations keep one decimal so first-token latency stays readable. */
    function formatDurationPrecise(ms) {
      const seconds = Math.max(0, (Number.isFinite(ms) ? ms : 0) / 1000);
      if (seconds < 60) return `${Math.round(seconds * 10) / 10}s`;
      const whole = Math.round(seconds);
      return `${Math.floor(whole / 60)}m ${String(whole % 60).padStart(2, "0")}s`;
    }

    /** Compact token count, matching the host pills: 517 / 12.2K / 1.2M. */
    function formatTokensCompact(value) {
      const count = Math.max(0, Math.round(Number.isFinite(value) ? value : 0));
      const scaled = (candidate) => (candidate >= 100 ? String(Math.round(candidate)) : String(Math.round(candidate * 10) / 10));
      if (count < 1e3) return String(count);
      if (count < 1e6) return `${scaled(count / 1e3)}K`;
      return `${scaled(count / 1e6)}M`;
    }

    /** Exact token count with thousands separators for the breakdown rows. */
    function formatTokenGroups(value) {
      const digits = String(Math.max(0, Math.round(Number.isFinite(value) ? value : 0)));
      const groups = [];
      for (let end = digits.length; end > 0; end -= 3) groups.unshift(digits.slice(Math.max(0, end - 3), end));
      return groups.join(",");
    }

    /** Decode throughput: whole tokens from ten up, one decimal below. */
    function formatTokensPerSecond(tps) {
      const clamped = Math.max(0, Number.isFinite(tps) ? tps : 0);
      return clamped >= 10 ? String(Math.round(clamped)) : String(Math.round(clamped * 10) / 10);
    }

    /** Cache-read share of prompt-side input; partial hits never round up to 100%. */
    function cacheHitPercentOf(tokens) {
      const prompt = tokens.input + tokens.cacheRead + tokens.cacheWrite;
      if (prompt <= 0 || tokens.cacheRead <= 0) return null;
      if (tokens.cacheRead >= prompt) return 100;
      const rounded = Math.round((tokens.cacheRead / prompt) * 1000) / 10;
      return rounded >= 100 ? 99.9 : rounded;
    }

    /** Rows of the 「更多」 panel: one turn's session statistics in reading order.
        Section rows carry `section: true` and render as a group heading. */
    function turnDetailRows(detail, t) {
      if (!isRecord(detail)) return [];
      const rows = [];
      if (detail.scope === "all") {
        rows.push({ key: "turns", label: t("stats.more.turns"), value: t("stats.more.turnsValue", { n: detail.turns }), hint: t("stats.more.turnsHint") });
      }
      rows.push({ key: "steps", label: t("stats.more.steps"), value: t("stats.more.stepsValue", { n: detail.steps }), hint: t("stats.more.stepsHint") });
      rows.push({
        key: "model",
        label: t("stats.more.model"),
        value: detail.models.length > 0 ? detail.models.join(", ") : t("stats.more.unknown"),
        hint: t("stats.more.modelHint"),
      });
      /* turn-only: no single start point exists once the scope aggregates turns */
      if (detail.scope === "turn" && detail.firstTokenMs !== null) {
        rows.push({ key: "firstToken", label: t("stats.more.firstToken"), value: formatDurationPrecise(detail.firstTokenMs), hint: t("stats.more.firstTokenHint") });
      }
      if (detail.llmMs > 0) rows.push({ key: "llm", label: t("stats.more.llmTime"), value: formatDurationPrecise(detail.llmMs), hint: t("stats.more.llmTimeHint") });
      if (detail.toolMs > 0) rows.push({ key: "tool", label: t("stats.more.toolTime"), value: formatDurationPrecise(detail.toolMs), hint: t("stats.more.toolTimeHint") });
      if (detail.ttftSteps > 0) {
        rows.push({ key: "ttft", label: t("stats.more.ttft"), value: formatDurationPrecise(detail.ttftMs / detail.ttftSteps), hint: t("stats.more.ttftHint") });
      }
      if (detail.decodeMs > 0 && detail.decodeTokens > 0) {
        rows.push({
          key: "speed",
          label: t("stats.more.speed"),
          value: t("stats.more.speedValue", { v: formatTokensPerSecond(detail.decodeTokens / (detail.decodeMs / 1000)) }),
          hint: t("stats.more.speedHint"),
        });
      }
      if (isRecord(detail.tokens)) {
        const tokens = detail.tokens;
        rows.push({ key: "tokensHead", section: true, label: t("stats.more.tokens"), hint: t("stats.more.tokensHint") });
        rows.push({
          key: "tokenTotal",
          label: t("stats.more.tokenTotal"),
          value: t("stats.more.tokenValue", { count: formatTokensCompact(tokens.total) }),
          hint: t("stats.more.tokensHint"),
        });
        const cacheHit = cacheHitPercentOf(tokens);
        if (cacheHit !== null) rows.push({ key: "cacheHit", label: t("stats.more.cacheHit"), value: `${cacheHit}%`, hint: t("stats.more.cacheHitHint") });
        rows.push({ key: "input", label: t("stats.more.input"), value: t("stats.more.tokenValue", { count: formatTokenGroups(tokens.input) }), hint: t("stats.more.inputHint") });
        if (tokens.cacheRead > 0) {
          rows.push({ key: "cacheRead", label: t("stats.more.cacheRead"), value: t("stats.more.tokenValue", { count: formatTokenGroups(tokens.cacheRead) }), hint: t("stats.more.cacheReadHint") });
        }
        if (tokens.cacheWrite > 0) {
          rows.push({ key: "cacheWrite", label: t("stats.more.cacheWrite"), value: t("stats.more.tokenValue", { count: formatTokenGroups(tokens.cacheWrite) }), hint: t("stats.more.cacheWriteHint") });
        }
        rows.push({ key: "output", label: t("stats.more.output"), value: t("stats.more.tokenValue", { count: formatTokenGroups(tokens.output) }), hint: t("stats.more.outputHint") });
        if (tokens.reasoning > 0) {
          rows.push({ key: "reasoning", label: t("stats.more.reasoning"), value: t("stats.more.tokenValue", { count: formatTokenGroups(tokens.reasoning) }), hint: t("stats.more.reasoningHint") });
        }
      }
      return rows;
    }

    /**
     * Whether a press belongs to the pill that anchors the popover or to the
     * popover panel itself. The panel is portaled to the body, so the toolbar
     * wrapper around the pill is not its parent: the panel ref must be checked
     * directly, otherwise every press inside it counts as an outside dismissal
     * and the failure details can never be selected or copied.
     */
    function popoverPressStays(anchor, panel, target) {
      if (panel && typeof panel.contains === "function" && panel.contains(target)) return true;
      if (anchor && typeof anchor.contains === "function" && anchor.contains(target)) return true;
      return false;
    }

    /** One fixed-position popover anchored under a pill. The toolbar wrappers clip
        absolutely positioned children, so this anchors to the viewport, follows its
        pill while the chat auto-scrolls, and closes on an outside press/Escape.
        A press inside the floating panel itself never dismisses it, so the failure
        details can be read and their text selected or copied. */
    function useAnchoredPopover(heightGuess) {
      const [open, setOpen] = React.useState(false);
      const [pos, setPos] = React.useState(null);
      const anchorRef = React.useRef(null);
      const popRef = React.useRef(null);
      const place = React.useCallback(() => {
        const button = anchorRef.current;
        if (button === null || button.isConnected !== true) return false;
        const rect = button.getBoundingClientRect();
        if (rect.bottom < 0 || rect.top > window.innerHeight) return false;
        /* After the first paint the mounted popover knows its own height, which is
           what keeps a long list (every row of the 全部轮次 scope) inside the view. */
        const height = popRef.current !== null && popRef.current.offsetHeight > 0 ? popRef.current.offsetHeight : heightGuess;
        setPos({
          top: Math.min(rect.bottom + 5, Math.max(8, window.innerHeight - height)),
          right: Math.max(8, window.innerWidth - rect.right),
        });
        return true;
      }, [heightGuess]);
      const close = React.useCallback(() => {
        setOpen(false);
        setPos(null);
      }, []);
      React.useEffect(() => {
        if (!open) return undefined;
        /* the popover is mounted by now: re-place with its measured height */
        if (!place()) {
          close();
          return undefined;
        }
        const onDown = (event) => {
          /* The panel is portaled to the body, so it must be matched by the ref on
             the panel itself — never by the toolbar wrapper that owns the pill.
             Pressing the pill belongs to its onClick toggle, not to dismissal. */
          if (popoverPressStays(anchorRef.current, popRef.current, event.target)) return;
          close();
        };
        const onKey = (event) => {
          if (event.key === "Escape") close();
        };
        /* Following the anchor instead of dismissing: the chat auto-scrolls on every
           streamed event, so closing on scroll made the popover impossible to read
           while a turn was running. Reposition, and only close once the pill itself
           left the viewport (or unmounted). */
        let frame = 0;
        const follow = (event) => {
          /* The panel scrolls on its own; only the page moving under the pill
             changes the anchor position, so an inner scroll must not re-place
             (and re-render) the panel while its text is being selected. */
          if (event !== undefined && event.type === "scroll" && popRef.current !== null && popRef.current.contains(event.target)) return;
          if (frame !== 0) return;
          if (typeof requestAnimationFrame !== "function") {
            if (!place()) close();
            return;
          }
          frame = requestAnimationFrame(() => {
            frame = 0;
            if (!place()) close();
          });
        };
        document.addEventListener("mousedown", onDown);
        document.addEventListener("keydown", onKey);
        window.addEventListener("scroll", follow, true);
        window.addEventListener("resize", follow);
        return () => {
          if (frame !== 0 && typeof cancelAnimationFrame === "function") cancelAnimationFrame(frame);
          document.removeEventListener("mousedown", onDown);
          document.removeEventListener("keydown", onKey);
          window.removeEventListener("scroll", follow, true);
          window.removeEventListener("resize", follow);
        };
      }, [open, place, close]);
      return { open, setOpen, pos, anchorRef, popRef, place, close };
    }

    /** Left-hand stat pills on the scope row: duration, tool calls, commands, files, failures. */
    function StatsBar({ stats, t, canTimeline, timelineOpen, scrubbing, onToggleTimeline, prevJump, onPrevTurn, failedSteps, detail }) {
      /* both popovers keep their hooks above every early return */
      const failed = Array.isArray(failedSteps) ? failedSteps.filter((step) => isRecord(step)) : [];
      const err = useAnchoredPopover(292);
      const more = useAnchoredPopover(360);
      if (!isRecord(stats)) return null;
      const duration = typeof stats.durationMs === "number" ? stats.durationMs : 0;
      const toolCalls = typeof stats.toolCalls === "number" ? stats.toolCalls : 0;
      const commands = typeof stats.commands === "number" ? stats.commands : 0;
      const files = typeof stats.files === "number" ? stats.files : 0;
      const errors = typeof stats.errors === "number" ? stats.errors : 0;
      /* scrubbed to 0s: every pill is zero and the bar would vanish — keep it
         alive with the "previous turn" jump instead */
      const jumpBtn =
        Number.isFinite(prevJump) && typeof onPrevTurn === "function"
          ? h(
              "button",
              { type: "button", className: "dsov-stat dsov-statBtn dsov-prevTurn", key: "prevTurn", title: t("timeline.prevTurnTitle", { n: prevJump }), onClick: onPrevTurn },
              `\u2039 ${t("timeline.prevTurn")}`
            )
          : null;
      if (duration === 0 && toolCalls === 0) return jumpBtn === null ? null : h("div", { className: "dsov-stats" }, jumpBtn);
      const pill = (key, text, title, tone) => h("span", { className: "dsov-stat", key, title, ...(tone === undefined ? {} : { "data-tone": tone }) }, text);
      const scrubable = canTimeline === true && typeof onToggleTimeline === "function";
      /* the aggregate scope is a session reading, not a single turn's */
      const moreHead = detail !== null && isRecord(detail) && detail.scope === "all" ? t("stats.more.headAll") : t("stats.more.head");
      return h(
        "div",
        { className: "dsov-stats" },
        jumpBtn,
        duration > 0
          ? scrubable
            ? h(
                "button",
                {
                  type: "button",
                  className: "dsov-stat dsov-statBtn",
                  key: "duration",
                  title: t("stats.duration.timeline"),
                  "data-active": timelineOpen === true ? "true" : undefined,
                  "data-scrub": scrubbing === true ? "true" : undefined,
                  onClick: onToggleTimeline,
                },
                t("stats.duration", { v: formatDuration(duration) })
              )
            : pill("duration", t("stats.duration", { v: formatDuration(duration) }), t("stats.duration.title"))
          : null,
        pill("tools", t("stats.tools", { n: toolCalls }), t("stats.tools.title")),
        commands > 0 ? pill("commands", t("stats.commands", { n: commands }), t("stats.commands.title")) : null,
        files > 0 ? pill("files", t("stats.files", { n: files }), t("stats.files.title")) : null,
        errors > 0
          ? h(
              "span",
              { className: "dsov-statWrap", key: "errors" },
              h(
                "button",
                {
                  type: "button",
                  className: "dsov-stat dsov-statBtn",
                  "data-tone": "err",
                  "data-active": err.open ? "true" : undefined,
                  "aria-haspopup": "dialog",
                  "aria-expanded": err.open ? "true" : "false",
                  ref: err.anchorRef,
                  disabled: failed.length === 0,
                  title: failed.length > 0 ? t("stats.errors.popTitle") : t("stats.errors.title"),
                  onClick:
                    failed.length > 0
                      ? () => {
                          if (err.open) {
                            err.close();
                            return;
                          }
                          err.setOpen(true);
                          if (!err.place()) err.close();
                        }
                      : undefined,
                },
                t("stats.errors", { n: errors })
              ),
              err.open && err.pos !== null && failed.length > 0
                ? renderOverlay(
                    h(
                    "div",
                    { className: "dsov-errPop", ref: err.popRef, role: "dialog", "aria-label": t("stats.errors.list", { n: failed.length }), style: { top: `${err.pos.top}px`, right: `${err.pos.right}px` } },
                    h(
                      "div",
                      { className: "dsov-errPopHead" },
                      h("span", null, t("stats.errors.list", { n: failed.length }), errors > failed.length ? h("span", { className: "dsov-errPopHint" }, t("stats.errors.truncated")) : null),
                      h("button", { type: "button", className: "dsov-errPopClose", "aria-label": t("stats.errors.close"), title: t("stats.errors.close"), onClick: err.close }, "\u00d7")
                    ),
                    ...failed
                      .slice()
                      .reverse()
                      .map((step, index) =>
                        h(
                          "div",
                          { className: "dsov-errPopRow", key: typeof step.callId === "string" && step.callId !== "" ? step.callId : `err-${index}`, title: typeof step.full === "string" && step.full !== "" ? step.full : step.detail },
                          h(
                            "div",
                            { className: "dsov-errPopTop" },
                            h(
                              "span",
                              { className: "dsov-errPopName" },
                              step.name === "compact-checkpoint" ? t("step.compact") : step.name === "approval" ? t("step.approval") : typeof step.name === "string" ? step.name : ""
                            ),
                            h("span", { className: "dsov-errPopTime" }, typeof step.timeText === "string" ? step.timeText : "")
                          ),
                          step.detail ? h("div", { className: "dsov-errPopDetail" }, step.detail) : null,
                          step.err ? h("div", { className: "dsov-errPopMsg" }, step.err) : null
                        )
                      )
                  )
                )
                : null
            )
          : null,
        detail !== null && isRecord(detail)
          ? h(
              "span",
              { className: "dsov-statWrap", key: "more" },
              h(
                "button",
                {
                  type: "button",
                  className: "dsov-stat dsov-statBtn dsov-moreBtn",
                  "aria-haspopup": "dialog",
                  "aria-expanded": more.open ? "true" : "false",
                  "data-active": more.open ? "true" : undefined,
                  ref: more.anchorRef,
                  title: t("stats.more.title"),
                  onClick: () => {
                    if (more.open) {
                      more.close();
                      return;
                    }
                    more.setOpen(true);
                    if (!more.place()) more.close();
                  },
                },
                t("stats.more"),
                h(IconChevron, { size: 10, className: "dsov-moreChevron" })
              ),
              more.open && more.pos !== null
                ? renderOverlay(
                    h(
                    "div",
                    { className: "dsov-morePop", ref: more.popRef, style: { top: `${more.pos.top}px`, right: `${more.pos.right}px` }, role: "dialog", "aria-label": moreHead },
                    h(
                      "div",
                      { className: "dsov-moreHead" },
                      h("span", { className: "dsov-moreTitle" }, moreHead),
                      h("span", { className: "dsov-moreSub" }, detail.scope === "all" ? t("stats.more.allTurns") : t("stats.more.turn", { n: detail.turn })),
                      h("button", { type: "button", className: "dsov-errPopClose", "aria-label": t("stats.more.close"), title: t("stats.more.close"), onClick: more.close }, "\u00d7")
                    ),
                    h("div", { className: "dsov-moreRule" }),
                    ...turnDetailRows(detail, t).map((row) =>
                      row.section === true
                        ? h("div", { className: "dsov-moreSection", key: row.key, title: row.hint }, row.label)
                        : h(
                            "div",
                            { className: "dsov-moreRow", key: row.key, title: row.hint },
                            h("span", { className: "dsov-moreLabel" }, row.label),
                            h("span", { className: "dsov-moreValue" }, row.value)
                          )
                    )
                  )
                )
                : null
            )
          : null
      );
    }

    /** Which side of a subagent lineage the bound session is on, read from catalog
        metadata only (never an Agent-bound RPC). */
    function sessionRoleOf(sessionId) {
      const empty = { kind: "main", parentId: null, parentTitle: "", mode: "", children: [] };
      if (typeof sessionId !== "string" || sessionId === "") return empty;
      let ctx = null;
      try {
        ctx = runtime === null ? null : runtime.ctx;
      } catch {
        ctx = null;
      }
      let snapshot = null;
      try {
        snapshot = ctx === null || ctx === undefined ? null : ctx.sessions.list.getSnapshot();
      } catch {
        snapshot = null;
      }
      let address = null;
      try {
        address = ctx === null || ctx === undefined ? null : ctx.sessions.subagentAddress(sessionId);
      } catch {
        address = null;
      }
      const byId = isRecord(snapshot) && isRecord(snapshot.byId) ? snapshot.byId : {};
      const self = isRecord(byId[sessionId]) ? byId[sessionId] : null;
      const entryTitle = (entry, fallback) =>
        entry !== null && typeof entry.title === "string" && entry.title !== ""
          ? entry.title
          : entry !== null && typeof entry.displayTitle === "string" && entry.displayTitle !== ""
          ? entry.displayTitle
          : fallback;
      const entryParent = (entry) =>
        typeof entry.parentSessionId === "string" && entry.parentSessionId !== ""
          ? entry.parentSessionId
          : typeof entry.parentId === "string" && entry.parentId !== ""
          ? entry.parentId
          : null;
      /* `origin: "subagent"` is the durable marker. A branched/forked conversation
         also carries a parentSessionId (and the host even hands out a subagent
         address for it), but it is a main session with lineage — not a subagent. */
      const isSubagent = self !== null && self.origin === "subagent";
      const parentId = isSubagent
        ? (isRecord(address) && typeof address.parentSessionId === "string" && address.parentSessionId !== "" ? address.parentSessionId : entryParent(self))
        : null;
      const parent = parentId !== null && isRecord(byId[parentId]) ? byId[parentId] : null;
      const ids = isRecord(snapshot) && Array.isArray(snapshot.ids) ? snapshot.ids : [];
      const children = [];
      const seen = new Set();
      for (const id of ids) {
        const entry = isRecord(byId[id]) ? byId[id] : null;
        if (entry === null || entry.origin !== "subagent" || entryParent(entry) !== sessionId) continue;
        seen.add(id);
        children.push({ id, title: entryTitle(entry, id), running: entry.running === true });
      }
      /* A child can exist in the parent's catalog projection before the list is
         projected; the catalog is the same metadata the host itself reads. */
      const projections = isRecord(snapshot) && isRecord(snapshot.projectionsBySession) ? snapshot.projectionsBySession : null;
      const parentProjection = projections !== null && isRecord(projections[sessionId]) ? projections[sessionId] : null;
      const catalog = parentProjection !== null && isRecord(parentProjection.values) && Array.isArray(parentProjection.values.subagentCatalog) ? parentProjection.values.subagentCatalog : [];
      for (const entry of catalog) {
        if (!isRecord(entry) || typeof entry.id !== "string" || entry.id === "" || seen.has(entry.id)) continue;
        if (entry.mode === "external") continue;
        seen.add(entry.id);
        const listed = isRecord(byId[entry.id]) ? byId[entry.id] : null;
        const label = typeof entry.title === "string" && entry.title !== "" ? entry.title : typeof entry.label === "string" ? entry.label : "";
        children.push({
          id: entry.id,
          title:
            listed !== null && typeof listed.displayTitle === "string" && listed.displayTitle !== ""
              ? listed.displayTitle
              : label !== ""
              ? label
              : entry.id,
          running: listed !== null ? listed.running === true : false,
        });
      }
      if (parentId === null) return { ...empty, children };
      return {
        kind: "sub",
        parentId,
        parentTitle: parent !== null ? entryTitle(parent, "") : "",
        mode: isRecord(address) && typeof address.mode === "string" ? address.mode : "",
        children,
      };
    }

    /** Whether the workspace service can move the main conversation to another session. */
    function canNavigateSession() {
      const workspace = hostService("uiWorkspace");
      return isRecord(workspace) && typeof workspace.openSession === "function";
    }

    function openSessionById(sessionId) {
      if (typeof sessionId !== "string" || sessionId === "") return false;
      const workspace = hostService("uiWorkspace");
      if (!isRecord(workspace) || typeof workspace.openSession !== "function") return false;
      try {
        workspace.openSession(sessionId);
        return true;
      } catch (_navigationRejected) {
        return false;
      }
    }

    /* The host remembers the active conversation view per session under
       `<conversation store key>.<sessionId>`, and restores it when the session is
       revealed. Writing the overview there is what makes a subagent link land on
       its 概览 tab instead of whatever view that session last showed. */
    function preferSessionOverview(sessionId) {
      if (typeof sessionId !== "string" || sessionId === "") return false;
      try {
        if (typeof window === "undefined" || window.localStorage === undefined) return false;
        const key = `dsh.conversation.${sessionId}`;
        const raw = window.localStorage.getItem(key);
        const stored = raw === null ? {} : JSON.parse(raw);
        const next = isRecord(stored) ? { ...stored, view: VIEW_ID } : { view: VIEW_ID };
        window.localStorage.setItem(key, JSON.stringify(next));
        return true;
      } catch (_unavailable) {
        return false;
      }
    }

    /** Ask the running conversation to activate a view once that session is bound. */
    function activateSessionView(sessionId, view, attempts) {
      const sessions = hostService("sessions");
      const conversationService = hostService("uiConversation");
      try {
        const binding = sessions !== null && typeof sessions.binding === "function" ? sessions.binding(sessionId) : undefined;
        if (binding !== undefined && conversationService !== null && typeof conversationService.binding === "function") {
          const conversation = conversationService.binding(sessionId);
          if (conversation !== null && conversation !== undefined && typeof conversation.activate === "function") {
            conversation.activate(view);
            return true;
          }
        }
      } catch (_notBoundYet) {
        /* the session is still materializing: retry below */
      }
      if (attempts <= 0 || typeof setTimeout !== "function") return false;
      setTimeout(() => {
        activateSessionView(sessionId, view, attempts - 1);
      }, 80);
      return false;
    }

    /** Open one session and land on its 概览 (main agent ⇄ subagent navigation). */
    function openSessionOverview(sessionId) {
      if (typeof sessionId !== "string" || sessionId === "") return false;
      preferSessionOverview(sessionId);
      const opened = openSessionById(sessionId);
      activateSessionView(sessionId, VIEW_ID, 25);
      return opened;
    }

    /* Whether this session's visible scope actually involved subagents: agent-team
       members, subagent-catalog records, or real subagent/spawn tool calls. A
       context-compaction milestone also carries a teamKey, so teamKey alone is not
       evidence (that used to announce a subagent in single-agent conversations). */
    function subagentWorkInScope(summary) {
      const team = isRecord(summary) && isRecord(summary.team) ? summary.team : null;
      if (team !== null && Array.isArray(team.members) && team.members.length > 0) return true;
      if (team !== null && Array.isArray(team.subagents) && team.subagents.length > 0) return true;
      const steps = isRecord(summary) && Array.isArray(summary.stepsAll) ? summary.stepsAll : [];
      return steps.some(
        (step) =>
          isRecord(step) &&
          (step.name === "subagent" || step.name === "subagent_fork" || step.name === "spawn_teammate" || step.name === "team_task_create")
      );
    }

    /** One compact line that says whether this overview belongs to the main agent or to
        a subagent, and offers to switch to the other side of that lineage. */
    function SessionRoleBar({ t, sessionId, hasWork }) {
      const role = sessionRoleOf(sessionId);
      const [open, setOpen] = React.useState(false);
      const canSwitch = canNavigateSession();
      const children =
        role.children.length === 0
          ? null
          : h(
              "button",
              {
                type: "button",
                className: "dsov-roleBtn",
                "data-open": open ? "true" : "false",
                title: t("role.childrenToggle"),
                onClick: () => setOpen((value) => !value),
              },
              t("role.children", { n: role.children.length }),
              h(IconChevron, { size: 11, className: "dsov-roleChevron" })
            );
      const list =
        !open || role.children.length === 0
          ? null
          : h(
              "div",
              { className: "dsov-roleList" },
              role.children.map((child) =>
                h(
                  "button",
                  {
                    type: "button",
                    className: "dsov-roleItem",
                    key: child.id,
                    title: canSwitch ? t("role.switchTitle") : child.title,
                    disabled: !canSwitch,
                    onClick: canSwitch ? () => openSessionOverview(child.id) : undefined,
                  },
                  h("span", { className: "dsov-roleDot", "data-running": child.running ? "true" : "false" }),
                  h("span", { className: "dsov-roleItemTitle" }, child.title)
                )
              )
            );
      if (role.kind === "sub") {
        const parentName = role.parentTitle !== "" ? role.parentTitle : role.parentId;
        return h(
          "div",
          { className: "dsov-role", "data-kind": "sub" },
          h("span", { className: "dsov-roleBadge" }, t("role.subagent")),
          role.mode !== "" && role.mode !== "unknown" ? h("span", { className: "dsov-roleMode" }, role.mode) : null,
          canSwitch
            ? h(
                "button",
                { type: "button", className: "dsov-roleBtn", "data-link": "true", title: t("role.openParentTitle"), onClick: () => openSessionOverview(role.parentId) },
                t("role.openParent"),
                h("span", { className: "dsov-roleParent" }, parentName)
              )
            : h("span", { className: "dsov-roleHint" }, t("role.openParentHint"), h("span", { className: "dsov-roleParent" }, parentName)),
          children,
          list
        );
      }
      /* A plain main session with no subagents in this scope has no identity to
         announce: the badge, the child list, and the parent link are all noise. */
      /* A finished child session from an older turn is lineage, not status: only an
         actually running subagent (or subagent work in the visible scope) is announced. */
      if (role.children.length === 0 || hasWork === false) return null;
      return h("div", { className: "dsov-role", "data-kind": "main" }, h("span", { className: "dsov-roleBadge" }, t("role.main")), children, list);
    }

    function OverviewContent({ binding, t, variant }) {
      const [selection, setSelection] = React.useState("latest");
      /* timeline scrubbing: a null asOf always means "live/latest state" */
      const [asOf, setAsOf] = React.useState(null);
      const [timelineOpen, setTimelineOpen] = React.useState(false);
      const sessionWaiting = useSessionWaiting(binding ? binding.sessionId : undefined);
      /* Follow quick-nav linkage clicks issued after this instance mounted. */
      const navRev = useNavScopeRev();
      const mountNavRev = React.useRef(navRev);
      React.useEffect(() => {
        if (navScopeStore.rev === mountNavRev.current) return;
        if (typeof navScopeStore.selection === "string") setSelection(navScopeStore.selection);
      }, [navRev]);
      React.useEffect(() => {
        /* new scope: back to live, but keep the timeline row open so a
           "上一轮" jump lands ready to drag in the previous turn */
        setAsOf(null);
      }, [selection]);
      const summary = useSummary(binding, selection);
      /* 「重新加载」restarts the backfill loop from zero — the escape hatch when the
         host loader silently no-ops (another loader holds the lock) or a page fails. */
      const [historyRetry, setHistoryRetry] = React.useState(0);
      const historyStalled = useBackfill(binding, summary.hasMore, historyRetry);
      /* A freshly opened conversation can mount this surface before the host installs
         its event window: the window then reads empty WITH hasMore=false, so the
         backfill loop has nothing to do and the panel stays blank even though the
         session already has content. Ask for the first page once in that situation. */
      const hydratedFor = React.useRef(null);
      React.useEffect(() => {
        const id = binding === null || binding === undefined ? undefined : binding.sessionId;
        if (typeof id !== "string" || id === "" || hydratedFor.current === id) return;
        const source = binding.eventSource;
        let window = null;
        try {
          window = source !== null && source !== undefined && typeof source.getSnapshot === "function" ? source.getSnapshot() : null;
        } catch (_unavailable) {
          window = null;
        }
        const size = isRecord(window) && Array.isArray(window.entries) ? window.entries.length : 0;
        if (size > 0) {
          hydratedFor.current = id;
          return;
        }
        const row = sessionListRow(id);
        if (row === null || row.blank === true) return;
        hydratedFor.current = id;
        const session = binding.session;
        if (session === null || session === undefined) return;
        const load = async () => {
          try {
            if (typeof session.loadThrough === "function") await session.loadThrough(0);
            else if (typeof session.loadOlder === "function") await session.loadOlder();
          } catch (_pageFailed) {
            /* the 「重新加载」 escape hatch covers a permanent failure */
          }
        };
        load();
      }, [binding, summary]);
      const goalProjection = useGoal(binding);
      /* the live projection wins; a historical session falls back to the folded goal */
      const goal = React.useMemo(() => mergeGoalState(summary.goal, goalProjection), [summary.goal, goalProjection]);
      /* the Host's per-turn change summaries: merged line counts plus the changed files */
      const turnChanges = useTurnChanges(binding, summary.changeTurns);
      const stats = turnChanges.stats;
      const cfg = useConfig();
      const sessionId = binding ? binding.sessionId : undefined;
      /* 本轮结论 as a document: only a turn this overview actually watched finish
         pops its closing reply into a tab, once. A conclusion replayed from history
         on mount/refresh — even when it arrives in a late flush after the first
         paint — is never opened. */
      const sessionRunning = useSessionRunning(binding ? binding.sessionId : undefined);
      const conclusionGuard = React.useRef({ ready: false, opened: new Set(), sawRunning: false });
      React.useEffect(() => {
        if (sessionRunning === true) conclusionGuard.current.sawRunning = true;
      }, [sessionRunning]);
      React.useEffect(() => {
        const conclusion = isRecord(summary.conclusion) ? summary.conclusion : null;
        const guard = conclusionGuard.current;
        const key = conclusionAutoOpenKey(guard, conclusion, sessionId, guard.sawRunning);
        if (key === null) return;
        if (cfg.conclusionTab !== true) return;
        if (typeof conclusion.previewKey !== "string" || conclusion.previewKey === "") return;
        if (contextSidebar() === null) return;
        if (!claimConclusionTab(key)) return;
        /* a failed open must not eat the claim: another instance may still show the tab */
        const entry = readContextPreview(conclusion.previewKey);
        const docKey = `conclusion:${typeof conclusion.turn === "number" ? conclusion.turn : conclusion.previewKey}`;
        const opened = openContextPreview(conclusion.previewKey) || openNativeDocument(sessionId, docKey, conclusion.title, entry === null ? undefined : entry.text);
        if (!opened) conclusionAutoOpened.delete(key);
      }, [summary, cfg.conclusionTab, sessionId, sessionRunning]);
      /* Agent identity only earns its row when a subagent actually took part in the
         visible scope (see subagentWorkInScope). */
      const roleWork = React.useMemo(() => subagentWorkInScope(summary), [summary]);
      const rootClass = variant === "panel" ? "dsov-panel" : "dsov-view";
      const rootRef = React.useRef(null);
      const scope = summary.scope === selection || selection === "latest" ? summary.scope : selection;
      const hasTurns = Array.isArray(summary.turns) && summary.turns.length >= 2;
      const turnOptions = Array.isArray(summary.turns) ? summary.turns.slice().reverse() : [];
      const scopeTurn = typeof scope === "string" && scope.startsWith("turn:") ? Number.parseInt(scope.slice(5), 10) : null;
      if (scopeTurn !== null && Number.isFinite(scopeTurn) && !turnOptions.includes(scopeTurn)) turnOptions.unshift(scopeTurn);
      const scopeSelect = hasTurns || scopeTurn !== null
        ? h(
            "select",
            {
              className: "dsov-turnSelect",
              value: scope,
              title: t("scope.label"),
              "aria-label": t("scope.label"),
              onChange: (event) => setSelection(event.target.value),
            },
            h("option", { value: "latest", key: "latest" }, t("scope.latest")),
            ...turnOptions.map((turn) => h("option", { value: `turn:${turn}`, key: `turn:${turn}` }, t("scope.turn", { n: turn }))),
            h("option", { value: "all", key: "all" }, t("scope.all"))
          )
        : null;
      /* while scrubbing, the stats pills recompute from the steps that already happened */
      const viewStats = React.useMemo(() => {
        /* 「文件」 counts what the Scope's Git snapshots recorded, not only the files a
           file tool touched: a bash edit or an untracked new file still counts. The
           file-tool count stays a floor — a file Git ignores never reaches a snapshot. */
        const base =
          stats === null
            ? summary.stats
            : {
                ...summary.stats,
                files: Math.max(
                  turnChanges.files.filter((file) => asOf === null || (isRecord(file) && (file.time || 0) <= asOf)).length,
                  typeof summary.stats.files === "number" ? summary.stats.files : 0
                ),
              };
        if (asOf === null || typeof summary.turnStart !== "number") return base;
        const list = (Array.isArray(summary.stepsAll) ? summary.stepsAll : []).filter((step) => isRecord(step) && (step.time || 0) <= asOf);
        return {
          ...base,
          durationMs: Math.max(0, asOf - summary.turnStart),
          toolCalls: list.length,
          commands: list.filter((step) => step.name === "bash").length,
          errors: list.filter((step) => step.error === true && (step.endTime || step.time || 0) <= asOf).length,
        };
      }, [asOf, summary, stats, turnChanges]);
      /* A new turn gets a staged entrance for the three sections plus a short
         「第 N 轮对话开始」 cue. First paint of an already-running turn stays silent,
         and nothing replays on re-renders, scope switches or tab remounts. */
      const [introSeq, setIntroSeq] = React.useState(0);
      const [introBanner, setIntroBanner] = React.useState(null);
      const introTurn = React.useRef(null);
      React.useEffect(() => {
        const turn = Number.isFinite(summary.latestTurn) ? summary.latestTurn : null;
        if (turn === null || asOf !== null) return;
        if (introTurn.current === null) {
          introTurn.current = turn;
          return;
        }
        if (turn === introTurn.current) return;
        introTurn.current = turn;
        setIntroSeq((value) => value + 1);
        setIntroBanner(turn);
      }, [summary.latestTurn, asOf]);
      React.useEffect(() => {
        if (introBanner === null) return undefined;
        const timer = setTimeout(() => setIntroBanner(null), 2200);
        return () => clearTimeout(timer);
      }, [introBanner, introSeq]);
      const canTimeline = typeof summary.turnStart === "number" && typeof summary.turnEnd === "number" && summary.turnEnd > summary.turnStart;
      /* the errors pill drills into these: failed steps of the scope, honoring the scrub point */
      const failedSteps = React.useMemo(() => {
        const list = Array.isArray(summary.stepsAll) ? summary.stepsAll : [];
        const cut = asOf === null ? Number.POSITIVE_INFINITY : asOf;
        return list
          .filter((step) => isRecord(step) && step.error === true && (step.endTime || step.time || 0) <= cut)
          .slice(-50)
          .map((step) => ({ ...step, timeText: formatTime(step.time, cfg.timeMode, summary.turnStart) }));
      }, [summary, asOf, cfg]);
      /* at the 0s point nothing has happened yet in this turn: offer a jump to
         the previous turn, rendered inside the (otherwise empty) stats bar */
      const turnNums = Array.isArray(summary.turns) ? summary.turns.filter((value) => Number.isFinite(value)) : [];
      let prevTurn = null;
      if (scopeTurn !== null) {
        const oldest = turnNums.length > 0 ? turnNums[0] : 1;
        if (scopeTurn - 1 >= oldest) prevTurn = scopeTurn - 1;
      } else if (scope === "latest" && turnNums.length >= 2) {
        prevTurn = turnNums[turnNums.length - 2];
      }
      const statsBar =
        cfg.showStats !== false
          ? h(StatsBar, {
              stats: viewStats,
              t,
              canTimeline,
              timelineOpen,
              scrubbing: asOf !== null,
              failedSteps,
              /* the 「更多」 panel: per-turn session statistics for this scope */
              detail: summary.turnDetail,
              prevJump: asOf !== null && asOf <= summary.turnStart ? prevTurn : null,
              onPrevTurn: () => {
                setSelection(`turn:${prevTurn}`);
                setAsOf(null);
                setTimelineOpen(true);
              },
              onToggleTimeline: () => {
                setTimelineOpen((open) => {
                  if (open) setAsOf(null);
                  return !open;
                });
              },
            })
          : null;
      const timelineTotal = canTimeline ? summary.turnEnd - summary.turnStart : 0;
      const timelineValue = asOf === null ? summary.turnEnd : Math.min(Math.max(asOf, summary.turnStart), summary.turnEnd);
      const timelinePct = timelineTotal > 0 ? ((timelineValue - summary.turnStart) / timelineTotal) * 100 : 100;
      const timelineBubble = asOf === null ? t("timeline.live") : `${formatElapsed(asOf - summary.turnStart)} · ${formatTime(asOf)}`;
      const timelineRow =
        timelineOpen && canTimeline
          ? h(
              "div",
              { className: "dsov-timeline" },
              /* fixed-width label: the scope's total duration never changes while scrubbing */
              h("span", { className: "dsov-timelineLabel" }, t("stats.duration", { v: formatDuration(timelineTotal) })),
              h(
                "div",
                { className: "dsov-timelineTrack" },
                h("input", {
                  type: "range",
                  className: "dsov-timelineSlider",
                  min: summary.turnStart,
                  max: summary.turnEnd,
                  step: Math.max(1, Math.floor(timelineTotal / 1000)),
                  value: timelineValue,
                  title: timelineBubble,
                  onChange: (event) => {
                    const next = Number(event.target.value);
                    setAsOf(next >= summary.turnEnd ? null : next);
                  },
                }),
                h("span", { className: "dsov-timelineBubble", style: { left: `${timelinePct}%` } }, timelineBubble)
              ),
              h(
                "button",
                { type: "button", className: "dsov-moreSteps", title: t("timeline.reset"), disabled: asOf === null, onClick: () => setAsOf(null) },
                t("timeline.reset")
              ),
              h(
                "button",
                {
                  type: "button",
                  className: "dsov-moreSteps",
                  title: t("timeline.close"),
                  "aria-label": t("timeline.close"),
                  onClick: () => {
                    setTimelineOpen(false);
                    setAsOf(null);
                  },
                },
                "\u00d7"
              )
            )
          : null;
      const hasStats = cfg.showStats !== false && isRecord(summary.stats) && (summary.stats.durationMs > 0 || summary.stats.toolCalls > 0);
      const barPresent = variant === "panel" ? scopeSelect !== null || hasStats : !(scopeSelect === null && cfg.placement === "conversation" && !hasStats);
      /* toggle data-stuck on the sticky wrapper: background only shows while pinned */
      React.useEffect(() => {
        const root = rootRef.current;
        if (root === null || typeof window === "undefined" || typeof getComputedStyle !== "function") return undefined;
        const wrapper = root.querySelector('[data-sticky-bar="true"]');
        if (wrapper === null) return undefined;
        let scroller = root;
        while (scroller !== null && scroller !== document.body && scroller !== document.documentElement) {
          const oy = getComputedStyle(scroller).overflowY;
          if (oy === "auto" || oy === "scroll" || oy === "overlay") break;
          /* an overflow:hidden ancestor only counts when it actually scrolls; otherwise the
             search continues to the real scroller (the conversation tab has hidden wrappers) */
          if (oy === "hidden" && scroller.scrollHeight > scroller.clientHeight + 1) break;
          scroller = scroller.parentElement;
        }
        const target = scroller !== null && scroller !== document.body && scroller !== document.documentElement ? scroller : null;
        /* Transform-based pinning: CSS sticky binds to the nearest scrollport, which an
           overflow:hidden wrapper can hijack, leaving the bar to slide under the tab bar. */
        let lastDelta = 0;
        const update = () => {
          const frameTop = target === null ? 0 : target.getBoundingClientRect().top;
          const scrolled = target === null ? window.scrollY : target.scrollTop;
          const natural = wrapper.getBoundingClientRect().top - lastDelta - frameTop + scrolled;
          const delta = Math.max(0, scrolled - natural);
          if (delta !== lastDelta) {
            wrapper.style.transform = delta > 0 ? `translateY(${delta}px)` : "";
            lastDelta = delta;
          }
          const flag = delta > 0.5 ? "true" : "false";
          if (wrapper.getAttribute("data-stuck") !== flag) wrapper.setAttribute("data-stuck", flag);
        };
        update();
        const host = target === null ? window : target;
        host.addEventListener("scroll", update, { passive: true });
        window.addEventListener("resize", update);
        return () => {
          host.removeEventListener("scroll", update);
          window.removeEventListener("resize", update);
          wrapper.style.transform = "";
        };
      }, [variant, barPresent]);
      return h(
        "div",
        { className: rootClass, ref: rootRef, "data-conversation-overview": variant === "panel" ? "panel" : "view" },
        variant === "panel"
          ? scopeSelect !== null || hasStats
            ? h(
                "div",
                { className: "dsov-turnbarWrap", "data-sticky-bar": "true", "data-stuck": "false" },
                h(
                  "div",
                  { className: "dsov-turnbar" },
                  statsBar !== null ? h("div", { className: "dsov-turnbarScroll" }, statsBar) : null,
                  scopeSelect !== null ? h("div", { className: "dsov-turnbarFixed" }, h(SelfUpdateButton, { t }), scopeSelect) : null
                ),
                timelineRow
              )
            : null
          : scopeSelect === null && cfg.placement === "conversation" && !hasStats
            ? null
            : h(
                "div",
                { className: "dsov-toolbarWrap", "data-sticky-bar": "true", "data-stuck": "false" },
                h(
                  "div",
                  { className: "dsov-toolbar" },
                  statsBar !== null ? h("div", { className: "dsov-toolbarScroll" }, statsBar) : null,
                  h(
                    "div",
                    { className: "dsov-toolbarFixed" },
                    h(SelfUpdateButton, { t }),
                    scopeSelect,
                    cfg.placement === "conversation"
                      ? null
                      : h(
                          "button",
                          { type: "button", className: "dsov-iconBtn", onClick: openOverviewTab, title: t("action.openInSidebar") },
                          h(IconOpenSidebar, { size: 14 }),
                          t("action.openInSidebar")
                        )
                  )
                ),
                timelineRow
              ),
        binding && typeof binding.sessionId === "string" && binding.sessionId !== "" ? h(SessionRoleBar, { key: "roleBar", t, sessionId: binding.sessionId, hasWork: roleWork }) : null,
        summary.hasMore
          ? h(
              "div",
              { className: "dsov-loading" },
              h("span", { className: "dsov-loadingText" }, t(historyStalled ? "state.loadingStalled" : "state.loadingHistory")),
              h(
                "button",
                {
                  type: "button",
                  className: "dsov-loadingReload",
                  title: t("state.reloadHistory.title"),
                  onClick: () => {
                    /* Re-arming alone is not enough: the loop would issue the same
                       call that just no-oped. Pull one page directly first, using the
                       seq-free loader when available, then let the loop take over. */
                    const session = binding ? binding.session : undefined;
                    try {
                      if (isRecord(session) && typeof session.loadOlder === "function") Promise.resolve(session.loadOlder()).catch(() => {});
                      else if (isRecord(session) && typeof session.loadThrough === "function") Promise.resolve(session.loadThrough(0)).catch(() => {});
                    } catch {
                      /* the re-arm below still gives the loop another chance */
                    }
                    setHistoryRetry((value) => value + 1);
                  },
                },
                t("state.reloadHistory")
              )
            )
          : null,
        introBanner !== null ? h("div", { className: "dsov-turnStart", key: `turnStart-${introSeq}` }, h("span", { className: "dsov-turnStartDot" }), t("intro.newTurn", { n: introBanner })) : null,
        cfg.showProgress
          ? h(ProgressSection, {
              summary,
              goal,
              t,
              waiting: sessionWaiting && asOf === null,
              running: sessionRunning && asOf === null,
              cfg,
              asOf,
              introSeq,
            })
          : null,
        cfg.showArtifacts ? h(ArtifactsSection, { summary, t, binding, stats, changeFiles: turnChanges.files, asOf, introSeq }) : null,
        cfg.showReferences ? h(ReferencesSection, { summary, t, sessionId, asOf, introSeq }) : null
      );
    }

    class OverviewBoundary extends React.Component {
      constructor(props) {
        super(props);
        this.state = { failed: false, message: "" };
      }
      static getDerivedStateFromError(error) {
        return { failed: true, message: error && typeof error.message === "string" ? error.message : String(error) };
      }
      componentDidCatch(error, info) {
        /* surface the real cause: in the console and inside the fallback panel */
        try {
          console.error("[dsh-conversation-overview] overview render failed:", error, info && info.componentStack);
        } catch {
          /* console is best-effort */
        }
      }
      render() {
        if (this.state.failed) {
          return h(
            "div",
            { className: this.props.variant === "panel" ? "dsov-panel" : "dsov-view" },
            h("div", { className: "dsov-empty" }, translate("state.error")),
            this.state.message !== "" ? h("pre", { className: "dsov-renderErr" }, this.state.message) : null
          );
        }
        return this.props.children;
      }
    }

    /** The host's reactive session roster (`sessions.list`), or null when unavailable. */
    function sessionListStore() {
      try {
        const ctx = runtime === null || runtime === undefined ? null : runtime.ctx;
        const sessions = ctx === null || ctx === undefined ? undefined : ctx.sessions;
        const list = sessions === undefined || sessions === null ? undefined : sessions.list;
        return list !== undefined && list !== null && typeof list.subscribe === "function" && typeof list.getSnapshot === "function" ? list : null;
      } catch (_unavailable) {
        return null;
      }
    }

    /** One roster row for a session id (blank/running/origin/title), or null. */
    function sessionListRow(sessionId) {
      const list = sessionListStore();
      if (list === null || typeof sessionId !== "string" || sessionId === "") return null;
      try {
        const snapshot = list.getSnapshot();
        const byId = isRecord(snapshot) && isRecord(snapshot.byId) ? snapshot.byId : {};
        return isRecord(byId[sessionId]) ? byId[sessionId] : null;
      } catch (_unavailable) {
        return null;
      }
    }

    /** Bind the surface to its session, re-resolving while the host materializes a
        just-opened conversation: a brand-new chat mounts the overview before the
        session scope exists, and without this the panel stuck on 「未选择会话」. */
    function useSessionBinding(sessionId) {
      const list = sessionListStore();
      const subscribe = React.useCallback((onChange) => (list === null ? () => {} : list.subscribe(onChange)), [list]);
      const readRoster = React.useCallback(() => (list === null ? null : list.getSnapshot()), [list]);
      React.useSyncExternalStore(subscribe, readRoster, readRoster);
      const binding = resolveBinding(sessionId);
      const [attempt, setAttempt] = React.useState(0);
      React.useEffect(() => {
        if (binding !== null || typeof sessionId !== "string" || sessionId === "") return undefined;
        if (typeof setInterval !== "function") return undefined;
        let tries = 0;
        const timer = setInterval(() => {
          tries += 1;
          if (resolveBinding(sessionId) !== null) setAttempt((value) => value + 1);
          if (tries >= 30) clearInterval(timer);
        }, 100);
        return () => clearInterval(timer);
      }, [binding, sessionId, attempt]);
      return binding;
    }

    function OverviewSurface(props, variant) {
      const t = typeof props.t === "function" ? props.t : translate;
      const binding = useSessionBinding(props.sessionId);
      if (!binding) {
        return h("div", { className: variant === "panel" ? "dsov-panel" : "dsov-view" }, h("div", { className: "dsov-empty" }, t("state.noSession")));
      }
      return h(OverviewBoundary, { variant }, h(OverviewContent, { binding, t, variant }));
    }

    function ConversationOverviewView(props) {
      return OverviewSurface(props, "view");
    }

    function SidebarOverviewBody(props) {
      return OverviewSurface(props, "panel");
    }

    /** Sidebar tab body previewing one viking:// memory: file (frontmatter + markdown) or directory listing. */
    function VikingPreviewBody(props) {
      const t = typeof props.t === "function" ? props.t : translate;
      const info = typeof props.useTabInfo === "function" ? props.useTabInfo() : null;
      const uri = info && isRecord(info.tab) ? parseVikingAddress(info.tab.contentId) : undefined;
      const [state, setState] = React.useState({ status: "loading", mode: "file", text: "", entries: [], error: "", directory: false });
      const [reload, setReload] = React.useState(0);
      const [source, setSource] = React.useState(false);
      const [revealMsg, setRevealMsg] = React.useState(null);
      React.useEffect(() => {
        if (!uri) return undefined;
        const controller = typeof AbortController === "function" ? new AbortController() : null;
        const signal = controller ? controller.signal : undefined;
        setState({ status: "loading", mode: "file", text: "", entries: [], error: "", directory: false });
        (async () => {
          try {
            const text = await fetchVikingContent(uri, signal);
            setState({ status: "ready", mode: "file", text, entries: [], error: "", directory: false });
          } catch (error) {
            if (error && error.name === "AbortError") return;
            if (error && error.directory === true) {
              try {
                const entries = await fetchVikingDir(uri, signal);
                setState({ status: "ready", mode: "dir", text: "", entries, error: "", directory: true });
              } catch (dirError) {
                if (dirError && dirError.name === "AbortError") return;
                setState({ status: "error", mode: "dir", text: "", entries: [], error: errorMessageOf(dirError), directory: true });
              }
              return;
            }
            setState({ status: "error", mode: "file", text: "", entries: [], error: errorMessageOf(error), directory: false });
          }
        })();
        return () => {
          if (controller) controller.abort();
        };
      }, [uri, reload]);
      if (!uri) {
        return h("div", { className: "dsov-viking" }, h("div", { className: "dsov-vikingError" }, t("viking.badAddress")));
      }
      const view = isRecord(state) ? state : { status: "loading", mode: "file", text: "", entries: [], error: "", directory: false };
      const parsed = view.status === "ready" && view.mode === "file" ? parseFrontmatter(view.text) : null;
      const titleText = (parsed ? frontmatterTitle(parsed.fields) : null) || vikingName(uri);
      const revealTarget = view.directory ? `${uri.replace(/\/+$/, "")}/` : vikingParentUri(uri);
      return h(
        "div",
        { className: "dsov-viking" },
        h(
          "div",
          { className: "dsov-vikingHead" },
          h("span", { className: "dsov-vikingIcon" }, view.directory ? h(FileTypeIcon, { kind: "folder", size: 16 }) : h(IconMemory, { size: 15 })),
          h(
            "span",
            { className: "dsov-vikingHeadText" },
            h("span", { className: "dsov-vikingName" }, titleText),
            revealTarget !== null
              ? h(
                  "button",
                  {
                    type: "button",
                    className: "dsov-vikingPathBtn",
                    title: t("viking.revealTitle"),
                    onClick: () => {
                      setRevealMsg(null);
                      revealInSystem({ kind: "viking", uri: revealTarget, account: readConfig().vikingAccount })
                        .then((failure) => setRevealMsg(failure === null ? "ok" : failure))
                        .catch(() => setRevealMsg("error"));
                    },
                  },
                  h("span", { className: "dsov-vikingPathText" }, uri),
                  h("span", { className: "dsov-vikingPathHint" }, t("viking.revealHint"))
                )
              : h("span", { className: "dsov-vikingPathText", title: uri }, uri),
            revealMsg !== null && revealMsg !== "ok"
              ? h("span", { className: "dsov-revealErr" }, `${t("viking.revealFailed")}: ${revealMsg}`)
              : revealMsg === "ok"
                ? h("span", { className: "dsov-revealOk" }, t("viking.revealed"))
                : null
          ),
          view.status === "ready" && view.mode === "file"
            ? h(
                "span",
                { className: "dsov-seg dsov-vikingMode" },
                h("button", { type: "button", className: "dsov-segBtn", "data-active": source !== true, onClick: () => setSource(false) }, t("viking.preview")),
                h("button", { type: "button", className: "dsov-segBtn", "data-active": source === true, onClick: () => setSource(true) }, t("viking.source"))
              )
            : null
        ),
        view.status === "loading" ? h("div", { className: "dsov-loading" }, t("viking.loading")) : null,
        view.status === "error"
          ? h(
              "div",
              { className: "dsov-vikingError" },
              h("div", null, t("viking.error")),
              view.error ? h("div", { className: "dsov-vikingErrorDetail" }, view.error) : null,
              h(
                "button",
                { type: "button", className: "dsov-headAction", onClick: () => setReload((value) => value + 1) },
                t("viking.retry")
              )
            )
          : null,
        view.status === "ready" && view.mode === "dir"
          ? view.entries.length === 0
            ? h("div", { className: "dsov-empty" }, t("viking.dirEmpty"))
            : h(
                "div",
                { className: "dsov-vikingList" },
                view.entries.map((entry) =>
                  h(
                    "button",
                    {
                      type: "button",
                      className: "dsov-row",
                      key: entry.uri,
                      title: entry.abstract || entry.uri,
                      onClick: () => openVikingPreview(entry.isDir ? `${entry.uri.replace(/\/+$/, "")}/` : entry.uri),
                    },
                    h("span", { className: "dsov-tile" }, entry.isDir ? h(FileTypeIcon, { kind: "folder", size: 18 }) : h(FileTypeIcon, { path: entry.name, size: 18 })),
                    h("span", { className: "dsov-rowText" }, h("span", { className: "dsov-rowTitle" }, h("span", { className: "dsov-rowName" }, entry.name))),
                    h(
                      "span",
                      { className: "dsov-rowTail" },
                      entry.isDir || entry.size === null ? null : h("span", { className: "dsov-vikingSize" }, formatBytes(entry.size)),
                      h("span", { className: "dsov-time" }, formatTime(entry.time))
                    )
                  )
                )
              )
          : null,
        view.status === "ready" && view.mode === "file" && source === true ? h("pre", { className: "dsov-vikingSource" }, view.text) : null,
        view.status === "ready" && view.mode === "file" && source !== true && parsed ? renderFrontmatterFields(parsed, t) : null,
        view.status === "ready" && view.mode === "file" && source !== true && parsed
          ? h(MarkdownBody, { text: parsed.body })
          : null
      );
    }

    function errorMessageOf(error) {
      if (error && typeof error.message === "string" && error.message !== "") return error.message;
      return String(error);
    }

    const FRONTMATTER_TITLE_KEYS = ["title", "name"];
    const FRONTMATTER_TAG_KEYS = ["keywords", "tags"];
    const FRONTMATTER_SCENARIO_KEYS = ["usage_scenario", "when_to_use"];
    const FRONTMATTER_SOURCE_KEYS = ["source", "sources"];
    const FRONTMATTER_SKIP_KEYS = new Set([...FRONTMATTER_TITLE_KEYS, ...FRONTMATTER_TAG_KEYS, ...FRONTMATTER_SCENARIO_KEYS, ...FRONTMATTER_SOURCE_KEYS, "description"]);

    function frontmatterTitle(fields) {
      for (const key of FRONTMATTER_TITLE_KEYS) {
        const field = fields.find((candidate) => candidate.key === key);
        if (field && field.value !== "") return field.value;
      }
      return null;
    }

    /** Structured preview of frontmatter fields: description paragraph, scenario list, keyword tags, then leftovers. */
    function renderFrontmatterFields(parsed, t) {
      const fields = parsed.fields;
      if (fields.length === 0) return null;
      const blocks = [];
      const description = fields.find((field) => field.key === "description");
      if (description && description.value !== "") {
        blocks.push(h("p", { className: "dsov-vikingDesc", key: "description" }, description.value));
      }
      const sourceField = fields.find((field) => FRONTMATTER_SOURCE_KEYS.indexOf(field.key) !== -1 && (field.value !== "" || field.items.length > 0));
      if (sourceField) {
        const values = sourceField.items.length > 0 ? sourceField.items : [sourceField.value];
        blocks.push(
          h(
            "div",
            { className: "dsov-vikingField", key: "source" },
            h("div", { className: "dsov-vikingFieldLabel" }, t("viking.field.source")),
            h(
              "div",
              { className: "dsov-vikingSource" },
              values.map((value, index) =>
                /^https?:\/\//i.test(value)
                  ? h("a", { key: `${value}#${index}`, className: "dsov-vikingSourceLink", href: value, target: "_blank", rel: "noreferrer" }, value)
                  : h("span", { key: `${value}#${index}`, className: "dsov-vikingFieldValue" }, value)
              )
            )
          )
        );
      }
      const scenarios = fields.filter((field) => FRONTMATTER_SCENARIO_KEYS.indexOf(field.key) !== -1 && field.items.length > 0);
      if (scenarios.length > 0) {
        blocks.push(
          h(
            "div",
            { className: "dsov-vikingField", key: "scenarios" },
            h("div", { className: "dsov-vikingFieldLabel" }, t("viking.field.scenarios")),
            h(
              "ul",
              { className: "dsov-vikingScenarios" },
              scenarios.flatMap((field) => field.items).map((item, index) => h("li", { key: `${item}#${index}` }, item))
            )
          )
        );
      }
      const tags = fields.filter((field) => FRONTMATTER_TAG_KEYS.indexOf(field.key) !== -1 && field.items.length > 0);
      if (tags.length > 0) {
        blocks.push(
          h(
            "div",
            { className: "dsov-vikingField", key: "tags" },
            h("div", { className: "dsov-vikingFieldLabel" }, t("viking.field.keywords")),
            h(
              "div",
              { className: "dsov-vikingTags" },
              tags.flatMap((field) => field.items).map((item, index) => h("span", { className: "dsov-tag", key: `${item}#${index}` }, item))
            )
          )
        );
      }
      const others = fields.filter((field) => !FRONTMATTER_SKIP_KEYS.has(field.key) && (field.value !== "" || field.items.length > 0));
      for (const field of others) {
        blocks.push(
          h(
            "div",
            { className: "dsov-vikingField", key: field.key },
            h("div", { className: "dsov-vikingFieldLabel" }, field.key),
            field.items.length > 0
              ? h("ul", { className: "dsov-vikingScenarios" }, field.items.map((item, index) => h("li", { key: `${item}#${index}` }, item)))
              : h("div", { className: "dsov-vikingFieldValue" }, field.value)
          )
        );
      }
      return blocks.length > 0 ? h("div", { className: "dsov-vikingFields" }, ...blocks) : null;
    }

    /** Chat parity: a document's inline file link opens the same sidebar file preview. */
    function openDocLinkedFile(sessionId, path) {
      if (typeof path !== "string" || path.trim() === "") return;
      openSessionFile(typeof sessionId === "string" ? sessionId : undefined, path.trim());
    }

    /** Chat parity: external links in a document open in a new tab, like the chat's. */
    function openDocExternalLink(url) {
      if (typeof url !== "string" || !/^https?:/iu.test(url)) return;
      try {
        if (typeof window !== "undefined" && typeof window.open === "function") window.open(url, "_blank", "noopener,noreferrer");
      } catch (_popupBlocked) {
        /* a blocked popup must not break rendering */
      }
    }

    /** Chat parity: inline `path` code resolves to a file chip when the turn produced it.
        Mirrors the host resolver: an exact path or a unique basename match, never a guess
        between two same-named files. */
    function docFileMentionResolver(entry, sessionId, translator) {
      const files = isRecord(entry) && Array.isArray(entry.files) ? entry.files.filter((file) => typeof file === "string" && file !== "") : [];
      if (files.length === 0) return undefined;
      const t = typeof translator === "function" ? translator : translate;
      const baseName = (path) => path.replace(/\\/g, "/").split("/").pop();
      return {
        resolve: (value) => {
          const text = String(typeof value === "string" ? value : "").trim().replace(/\\/g, "/").replace(/^\.\//, "");
          if (text === "") return undefined;
          const matches = new Set();
          for (const file of files) if (file === text || baseName(file) === text) matches.add(file);
          if (matches.size !== 1) return undefined;
          const path = matches.values().next().value;
          return {
            title: path,
            label: t("doc.openFile", { name: baseName(path) }),
            open: () => {
              if (typeof sessionId === "string" && sessionId !== "") openSessionFile(sessionId, path);
            },
          };
        },
      };
    }

    /** Chat parity: local image destinations resolve through the host file API. */
    function docPathImages() {
      if (typeof document === "undefined" || typeof document.baseURI !== "string") return undefined;
      const base = document.baseURI;
      if (!/^https?:/u.test(base) && !base.startsWith("dsh-app://app/")) return undefined;
      return {
        resolve: (value) => {
          try {
            const path = decodeURIComponent(String(typeof value === "string" ? value : "").split(/[?#]/u)[0] ?? "");
            if (path === "" || !isAbsoluteWorkspacePath(path) || /^[/\\]{2}/u.test(path)) return undefined;
            if (/[\u0000-\u001f\u007f]/u.test(path)) return undefined;
            return new URL(`api/file?path=${encodeURIComponent(path)}`, base).href;
          } catch (_bad) {
            return undefined;
          }
        },
      };
    }

    /** Sidebar tab body previewing one captured context injection snapshot as markdown. */
    function ContextPreviewBody(props) {
      const t = typeof props.t === "function" ? props.t : translate;
      const info = typeof props.useTabInfo === "function" ? props.useTabInfo() : null;
      const key = info && isRecord(info.tab) ? parseContextAddress(info.tab.contentId) : undefined;
      const entry = key === undefined ? null : readContextPreview(key);
      if (entry === null) {
        return h("div", { className: "dsov-viking" }, h("div", { className: "dsov-vikingError" }, t("context.unavailable")));
      }
      if (entry.kind === "conclusion") {
        /* Just the turn's closing answer, rendered through the chat's own Markdown
           component inside the chat's own typographic wrapper and delegate provider,
           so the document page reads exactly like the message on the left: same font
           ladder, same line height, same image resolution, same file chips and same
           external links. */
        const sessionSeparator = typeof key === "string" ? key.indexOf("|") : -1;
        const docSessionId = sessionSeparator > 0 ? key.slice(0, sessionSeparator) : undefined;
        const docFileMentions = docFileMentionResolver(entry, docSessionId, t);
        const docImages = docPathImages();
        const markdown = ChatMarkdown
          ? h(ChatMarkdown, {
              text: entry.text,
              labels: chatMarkdownLabels(t),
              ...(docFileMentions === undefined ? {} : { fileMentions: docFileMentions }),
              ...(docImages === undefined ? {} : { pathImages: docImages }),
            })
          : h(MarkdownBody, { text: entry.text, onOpenFile: (path) => openDocLinkedFile(docSessionId, path) });
        /* the chat's own link delegates: inline file links become sidebar chips,
           external links open in a new tab */
        const content =
          ChatMarkdown !== null && ChatMarkdownProvider !== null
            ? h(ChatMarkdownProvider, {
                openFile: (path) => openDocLinkedFile(docSessionId, path),
                openExternalLink: openDocExternalLink,
                children: markdown,
              })
            : markdown;
        return h(
          "section",
          { className: "dsov-docPage", "data-doc-preview": "conclusion", "aria-label": entry.title },
          h("div", { className: "dsov-docDocument" }, h("div", { className: "dsov-docChat" }, content))
        );
      }
      return h(
        "div",
        { className: "dsov-viking" },
        h(
          "div",
          { className: "dsov-vikingHead" },
          h("span", { className: "dsov-vikingIcon" }, entry.kind === "plan" ? h(IconPlan, { size: 15 }) : h(IconReference, { size: 15 })),
          h(
            "span",
            { className: "dsov-vikingHeadText" },
            h("span", { className: "dsov-vikingName" }, entry.title),
            h(
              "span",
              { className: "dsov-vikingPathText" },
              entry.kind === "plan" ? t("context.subtitlePlan") : t("context.subtitle")
            )
          )
        ),
        h(MarkdownBody, { text: entry.text })
      );
    }

    /** Tab chip for a captured snapshot: the file glyph the host's document tabs carry. */
    function ContextTabTitle(props) {
      const t = typeof props.t === "function" ? props.t : translate;
      const info = typeof props.useTabInfo === "function" ? props.useTabInfo() : null;
      const key = info && isRecord(info.tab) ? parseContextAddress(info.tab.contentId) : undefined;
      const entry = key === undefined ? null : readContextPreview(key);
      const title = entry !== null ? entry.title : t("context.tab");
      /* only documents carry the glyph; reference snapshots keep a plain caption */
      if (entry === null || (entry.kind !== "conclusion" && entry.kind !== "plan")) return title;
      return h(React.Fragment, null, h(FileTypeIcon, { kind: "other", size: 16, className: "dsov-docTitleIcon" }), title);
    }

    /* ------------------------------------------------------------------ */
    /* Settings form (settings page + Plugins row config slot)             */
    /* ------------------------------------------------------------------ */

    let configFormsRef = null;
    let settingsFormCache = { snap: null, handle: null };

    /** Live {state, mutate} handle for this plugin's Host config form, or null. */
    function useSettingsForm() {
      useConfig(); // form pulls notify through the config store; ride it for re-renders
      const subscribe = React.useCallback((onChange) => {
        const forms = configFormsRef;
        if (!forms) return () => {};
        let form = null;
        try {
          form = forms.get(ROW_ID);
        } catch (_missing) {
          return () => {};
        }
        if (!form || typeof form.subscribe !== "function") return () => {};
        return form.subscribe(onChange);
      }, []);
      const get = React.useCallback(() => {
        const forms = configFormsRef;
        if (!forms) return null;
        let form = null;
        try {
          form = forms.get(ROW_ID);
        } catch (_missing) {
          return null;
        }
        if (!form || typeof form.getSnapshot !== "function") return null;
        const snap = form.getSnapshot();
        if (settingsFormCache.snap !== snap) {
          settingsFormCache = {
            snap,
            handle: { state: snap, mutate: (ops, revision) => form.mutate(ops, revision) },
          };
        }
        return settingsFormCache.handle;
      }, []);
      return React.useSyncExternalStore(subscribe, get);
    }

    function SettingsSection() {
      return h(
        "div",
        { className: "dsov-settingsPage" },
        h("h2", { className: "dsov-settingsHeading" }, translate("settings.pageTitle")),
        h(SettingsForm, { view: "page" })
      );
    }

    /* dsh-context style settings rows: label left, pill-select control right. */
    function SettingSelect({ label, value, options, onPick, hint }) {
      const [open, setOpen] = React.useState(false);
      const rootRef = React.useRef(null);
      React.useEffect(() => {
        if (!open || typeof document === "undefined") return undefined;
        const onDocDown = (event) => {
          const root = rootRef.current;
          if (root && event.target instanceof Node && !root.contains(event.target)) setOpen(false);
        };
        document.addEventListener("pointerdown", onDocDown, true);
        return () => document.removeEventListener("pointerdown", onDocDown, true);
      }, [open]);
      const current = options.find((option) => option.id === value);
      return h(
        "div",
        { className: "dsov-set-row" },
        h("span", { className: "dsov-set-label" }, h("span", { className: "dsov-set-labelText" }, label), hint ?? null),
        h(
          "div",
          { className: "dsov-set-control", ref: rootRef },
          h(
            "button",
            {
              type: "button",
              className: "dsov-set-select",
              "aria-haspopup": "menu",
              "aria-expanded": open === true,
              onClick: () => setOpen(!open),
            },
            h("span", { className: "dsov-set-selectLabel" }, current ? current.label : String(value)),
            h("span", { className: "dsov-set-caret", "data-open": open === true ? "true" : "false" }, h(IconChevron, { size: 13 }))
          ),
          open === true
            ? h(
                "div",
                { className: "dsov-set-menu", role: "menu" },
                options.map((option) =>
                  h(
                    "button",
                    {
                      type: "button",
                      role: "menuitem",
                      key: option.id,
                      className: "dsov-set-menuItem",
                      "data-selected": option.id === value ? "true" : "false",
                      onClick: () => {
                        setOpen(false);
                        if (option.id !== value) onPick(option.id);
                      },
                    },
                    option.label
                  )
                )
              )
            : null
        )
      );
    }

    /* Column text row committing on blur and on unmount, like the context plugin's textarea row. */
    function SettingText({ label, value, onCommit }) {
      const [draft, setDraft] = React.useState(value);
      const [focused, setFocused] = React.useState(false);
      const pending = React.useRef({ draft: value, value, commit: onCommit });
      pending.current = { draft, value, commit: onCommit };
      React.useEffect(
        () => () => {
          const state = pending.current;
          if (typeof state.draft === "string" && state.draft !== state.value) state.commit(state.draft);
        },
        []
      );
      return h(
        "div",
        { className: "dsov-set-row dsov-set-textrow" },
        h("span", { className: "dsov-set-label" }, label),
        h("input", {
          className: "dsov-set-input",
          type: "text",
          value: focused === true ? draft : value,
          onFocus: () => {
            setDraft(value);
            setFocused(true);
          },
          onBlur: () => {
            setFocused(false);
            if (typeof draft === "string" && draft !== value) onCommit(draft);
          },
          onChange: (event) => setDraft(event.target.value),
        })
      );
    }

    /* Multi-line text row committing on blur and on unmount (prompt template). */
    function SettingTextarea({ label, value, placeholder, onCommit }) {
      const [draft, setDraft] = React.useState(value);
      const [focused, setFocused] = React.useState(false);
      const pending = React.useRef({ draft: value, value, commit: onCommit });
      pending.current = { draft, value, commit: onCommit };
      React.useEffect(
        () => () => {
          const state = pending.current;
          if (typeof state.draft === "string" && state.draft !== state.value) state.commit(state.draft);
        },
        []
      );
      return h(
        "div",
        { className: "dsov-set-row dsov-set-arearow" },
        label === "" ? null : h("span", { className: "dsov-set-label" }, label),
        h("textarea", {
          className: "dsov-set-textarea",
          rows: 7,
          value: focused === true ? draft : value,
          placeholder,
          onFocus: () => {
            setDraft(value);
            setFocused(true);
          },
          onBlur: () => {
            setFocused(false);
            if (typeof draft === "string" && draft !== value) onCommit(draft);
          },
          onChange: (event) => setDraft(event.target.value),
        })
      );
    }

    function SettingsForm(props) {
      const t = typeof props.t === "function" ? props.t : translate;
      const hookForm = useSettingsForm();
      const [showDefaultPrompt, setShowDefaultPrompt] = React.useState(false);
      if (props.view === "summary") {
        return h("span", null, t("settings.summary"));
      }
      const form = props.form || hookForm;
      const state = form && isRecord(form.state) ? form.state : null;
      const status = state && typeof state.status === "string" ? state.status : "unavailable";
      const ready = status === "ready";
      const formUsable = ready && state.writable !== false && form && typeof form.mutate === "function";
      const cfg = ready ? normalizeConfig(state.value) : configStore.current;
      const set = (field, value) => {
        if (formUsable) {
          form.mutate([{ op: "set", path: [field], value }], state.revision);
          return;
        }
        setOverlayConfig({ ...configStore.current, [field]: value });
      };
      const boolOptions = [
        { id: "on", label: t("settings.on") },
        { id: "off", label: t("settings.off") },
      ];
      const placeOptions = [
        { id: "conversation", label: t("settings.placement.conversation") },
        { id: "sidebar", label: t("settings.placement.sidebar") },
        { id: "both", label: t("settings.placement.both") },
      ];
      const timeOptions = [
        { id: "clock", label: t("settings.timeMode.clock") },
        { id: "elapsed", label: t("settings.timeMode.elapsed") },
      ];
      const todoPromptOptions = [
        { id: "prompt", label: t("settings.todoPromptOn") },
        { id: "off", label: t("settings.todoPromptOff") },
      ];
      const conclusionTabOptions = [
        { id: "newtab", label: t("settings.conclusionTabOn") },
        { id: "off", label: t("settings.conclusionTabOff") },
      ];
      const boolRow = (label, field) =>
        h(SettingSelect, {
          label,
          value: cfg[field] ? "on" : "off",
          options: boolOptions,
          onPick: (id) => set(field, id === "on"),
        });
      const note = (text) => h("div", { className: "dsov-set-note" }, text);
      const group = (title, ...rows) =>
        h("div", { className: "dsov-set-group" }, h("div", { className: "dsov-set-group-title" }, title), ...rows);
      return h(
        "div",
        { className: "dsov-set-prefs" },
        status === "loading" ? note(t("settings.loading")) : null,
        formUsable ? null : note(t(status === "loading" ? "settings.localNoteBrief" : "settings.localNote")),
        group(
          t("settings.sections"),
          boolRow(t("settings.showProgress"), "showProgress"),
          boolRow(t("settings.showArtifacts"), "showArtifacts"),
          boolRow(t("settings.showReferences"), "showReferences"),
          boolRow(t("settings.showStats"), "showStats")
        ),
        group(
          t("settings.interaction"),
          h(SettingSelect, { label: t("settings.timeMode"), value: cfg.timeMode, options: timeOptions, onPick: (id) => set("timeMode", id) }),
          note(t("settings.timeModeNote")),
          boolRow(t("settings.stepAnchors"), "stepAnchors"),
          note(t("settings.stepAnchorsNote")),
          h(SettingSelect, {
            label: t("settings.todoPromptRow"),
            value: cfg.todoPrompt ? "prompt" : "off",
            options: todoPromptOptions,
            onPick: (id) => set("todoPrompt", id === "prompt"),
            hint: h(
              "button",
              {
                type: "button",
                className: "dsov-set-hint",
                title: t("settings.todoPromptHint"),
                "aria-label": t("settings.todoPromptHint"),
                "data-active": showDefaultPrompt ? "true" : "false",
                onClick: () => setShowDefaultPrompt(!showDefaultPrompt),
              },
              h(IconInfo, { size: 13 })
            ),
          }),
          cfg.todoPrompt
            ? h(SettingTextarea, {
                label: "",
                value: cfg.todoPromptTemplate,
                placeholder: t("settings.todoPromptPlaceholder"),
                onCommit: (value) => set("todoPromptTemplate", value),
              })
            : h("div", { className: "dsov-set-note dsov-set-noteWrap" }, t("settings.todoPromptPlaceholder")),
          showDefaultPrompt
            ? h(
                "div",
                { className: "dsov-set-defaultPrompt" },
                h("div", { className: "dsov-set-defaultPromptHead" }, t("settings.todoPromptDefault")),
                h("pre", { className: "dsov-set-defaultPromptBody" }, DEFAULT_TODO_TEMPLATE.trim())
              )
            : null,
          h(SettingSelect, {
            label: t("settings.conclusionTabRow"),
            value: cfg.conclusionTab ? "newtab" : "off",
            options: conclusionTabOptions,
            onPick: (id) => set("conclusionTab", id === "newtab"),
          }),
          note(t(cfg.conclusionTab ? "settings.conclusionTabNote" : "settings.conclusionTabOffNote"))
        ),
        group(
          t("settings.quickNav"),
          boolRow(t("settings.quickNavRow"), "quickNav"),
          note(t("settings.quickNavNote")),
          boolRow(t("settings.quickNavLinkRow"), "quickNavLink"),
          note(t("settings.quickNavLinkNote"))
        ),
        group(
          t("settings.layout"),
          h(SettingSelect, {
            label: t("settings.placementRow"),
            value: cfg.placement,
            options: placeOptions,
            onPick: (id) => set("placement", id),
          }),
          note(t("settings.placementNote")),
          boolRow(t("settings.fullHeightRow"), "sectionFullHeight"),
          note(t("settings.fullHeightNote"))
        ),
        group(
          t("settings.viking"),
          boolRow(t("settings.vikingEnable"), "vikingPreview"),
          cfg.vikingPreview
            ? h(SettingText, { label: t("settings.vikingUrl"), value: cfg.vikingUrl, onCommit: (value) => set("vikingUrl", value) })
            : null,
          cfg.vikingPreview
            ? h(SettingText, { label: t("settings.vikingAccount"), value: cfg.vikingAccount, onCommit: (value) => set("vikingAccount", value) })
            : null,
          cfg.vikingPreview
            ? h(SettingText, { label: t("settings.vikingUser"), value: cfg.vikingUser, onCommit: (value) => set("vikingUser", value) })
            : null,
          note(cfg.vikingPreview ? t("settings.vikingNote") : t("settings.vikingOffNote"))
        ),
        group(
          t("settings.feedbackGroup"),
          h(VersionRow, { t }),
          h(
            "a",
            { className: "dsov-set-link", href: FEEDBACK_URL, target: "_blank", rel: "noreferrer", title: FEEDBACK_URL },
            h("span", null, t("settings.feedback")),
            h(
              "svg",
              { width: 11, height: 11, viewBox: "0 0 12 12", fill: "none", "aria-hidden": "true" },
              h("path", { d: "M4.6 2.4H2.8c-.7 0-1.3.6-1.3 1.3v5.5c0 .7.6 1.3 1.3 1.3h5.5c.7 0 1.3-.6 1.3-1.3V7.4M7.2 1.5h3.3v3.3M6.3 5.7 10.2 1.8", stroke: "currentColor", strokeWidth: 1.1, strokeLinecap: "round", strokeLinejoin: "round" })
            )
          )
        ),
        formUsable ? note(t("settings.hint")) : null
      );
    }

    /* ------------------------------------------------------------------ */
    /* Styles (theme tokens only)                                          */
    /* ------------------------------------------------------------------ */

    const CSS = `
.dsov-view{box-sizing:border-box;width:100%;max-width:880px;margin:0 auto;padding:20px 28px 64px;display:flex;flex-direction:column;gap:14px}
.dsov-panel{box-sizing:border-box;height:100%;min-height:0;overflow-y:auto;scrollbar-gutter:stable;padding:14px 16px 28px;display:flex;flex-direction:column;gap:12px}
.dsov-panel,.dsov-viking,.dsov-secBody,.dsov-planWbBody,.dsov-typeMenu,.dsov-md-pre,.dsov-turnbarScroll,.dsov-toolbarScroll{scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--dsw-alias-label-secondary) 35%,transparent) transparent}
.dsov-panel::-webkit-scrollbar,.dsov-viking::-webkit-scrollbar,.dsov-secBody::-webkit-scrollbar,.dsov-planWbBody::-webkit-scrollbar,.dsov-typeMenu::-webkit-scrollbar,.dsov-md-pre::-webkit-scrollbar,.dsov-turnbarScroll::-webkit-scrollbar,.dsov-toolbarScroll::-webkit-scrollbar{width:6px;height:5px}
.dsov-panel::-webkit-scrollbar-thumb,.dsov-viking::-webkit-scrollbar-thumb,.dsov-secBody::-webkit-scrollbar-thumb,.dsov-planWbBody::-webkit-scrollbar-thumb,.dsov-typeMenu::-webkit-scrollbar-thumb,.dsov-md-pre::-webkit-scrollbar-thumb,.dsov-turnbarScroll::-webkit-scrollbar-thumb,.dsov-toolbarScroll::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--dsw-alias-label-secondary) 35%,transparent);border-radius:3px}
.dsov-panel::-webkit-scrollbar-track,.dsov-viking::-webkit-scrollbar-track,.dsov-secBody::-webkit-scrollbar-track,.dsov-planWbBody::-webkit-scrollbar-track,.dsov-typeMenu::-webkit-scrollbar-track,.dsov-md-pre::-webkit-scrollbar-track,.dsov-turnbarScroll::-webkit-scrollbar-track,.dsov-toolbarScroll::-webkit-scrollbar-track{background:transparent}
.dsov-toolbar{display:flex;align-items:center;gap:8px}
.dsov-toolbarScroll{flex:1 1 auto;min-width:0;display:flex;align-items:center;overflow-x:auto;overflow-y:hidden;padding-bottom:5px}
.dsov-toolbarFixed{flex:none;display:flex;align-items:center;gap:8px;margin-left:auto;padding-bottom:5px}
.dsov-iconBtn{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border-radius:8px;border:.5px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap;flex:none}
.dsov-turnSelect{flex:none}
.dsov-iconBtn:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent);color:var(--dsw-alias-label-primary)}
.dsov-section{position:relative;background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l1);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:8px}
.dsov-sectionHead{display:flex;align-items:center;gap:6px}
.dsov-sectionToggle{flex:1;min-width:0;display:flex;align-items:center;gap:8px;background:transparent;border:none;margin:0;padding:2px 4px;border-radius:8px;font:inherit;color:inherit;text-align:left;cursor:pointer}
.dsov-sectionToggle:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 6%,transparent)}
.dsov-chevron{flex:none;display:inline-flex;color:var(--dsw-alias-label-secondary);transition:transform .15s ease}
.dsov-chevron[data-open=true]{transform:rotate(90deg)}
.dsov-moreSteps{appearance:none;background:transparent;border:none;cursor:pointer;display:inline-flex;align-items:center;gap:4px;flex:none;margin-left:auto;padding:1px 6px;border-radius:8px;font-size:10.5px;line-height:16px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.dsov-moreSteps:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsov-moreSteps:focus-visible{outline:1.5px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dsov-moreIcon{flex:none;display:inline-flex;opacity:.75}
.dsov-sectionIcon{flex:none;display:inline-flex;color:var(--dsw-alias-label-secondary)}
.dsov-sectionTitle{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary);white-space:nowrap}
.dsov-count{flex:none;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);border-radius:999px;padding:0 8px;font-variant-numeric:tabular-nums}
.dsov-headAction{flex:none;display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 9px;border-radius:8px;border:.5px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.dsov-headAction:hover{color:var(--dsw-alias-brand-primary);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,transparent);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,transparent)}
.dsov-empty{font-size:12.5px;line-height:1.6;color:var(--dsw-alias-label-secondary);padding:4px 2px}
.dsov-secBody{max-height:320px;overflow-y:auto;overflow-x:hidden;scrollbar-gutter:stable;margin:0 -12px 0 -8px;padding:0 12px 0 8px}
.dsov-section[data-full=true] .dsov-secBody{max-height:none;overflow:visible;margin:0;padding:0}
.dsov-section[data-body=auto] .dsov-secBody{max-height:none;overflow:visible}
.dsov-section[data-body=auto] .dsov-live{position:relative;top:0}
.dsov-section[data-body=fixed] .dsov-secBody{height:320px;max-height:320px;overflow-y:auto}
.dsov-section[data-full=true][data-body=fixed] .dsov-secBody{height:auto;max-height:none;overflow:visible}
.dsov-loading{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;color:var(--dsw-alias-label-secondary)}
.dsov-goal{display:flex;flex-direction:column;gap:3px;margin:0 0 6px;box-sizing:border-box;border:.5px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 32%,transparent);border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 6%,transparent);padding:7px 9px 8px;color:var(--dsw-alias-label-primary)}
.dsov-goal[data-phase=paused]{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#ff9f0a) 40%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#ff9f0a) 7%,transparent)}
.dsov-goal[data-phase=blocked]{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ff453a) 40%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ff453a) 7%,transparent)}
.dsov-goal[data-phase=complete]{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea36a) 40%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea36a) 7%,transparent)}
.dsov-goalHead{display:flex;align-items:center;gap:5px;min-width:0}
.dsov-goalIcon{flex:none;display:inline-flex;color:var(--dsw-alias-brand-primary)}
.dsov-goal[data-phase=paused] .dsov-goalIcon{color:var(--dsw-alias-state-warn-primary,#ff9f0a)}
.dsov-goal[data-phase=blocked] .dsov-goalIcon{color:var(--dsw-alias-state-error-primary,#ff453a)}
.dsov-goal[data-phase=complete] .dsov-goalIcon{color:var(--dsw-alias-state-success-primary,#2ea36a)}
.dsov-goalMode{flex:none;font-size:10.5px;line-height:16px;font-weight:600;color:var(--dsw-alias-brand-primary)}
.dsov-goal[data-phase=paused] .dsov-goalMode{color:var(--dsw-alias-state-warn-primary,#ff9f0a)}
.dsov-goal[data-phase=blocked] .dsov-goalMode{color:var(--dsw-alias-state-error-primary,#ff453a)}
.dsov-goal[data-phase=complete] .dsov-goalMode{color:var(--dsw-alias-state-success-primary,#2ea36a)}
.dsov-goalPhase{flex:none;font-size:9.5px;line-height:14px;padding:0 5px;border-radius:4px;border:.5px solid transparent}
.dsov-goalPhase[data-tone=brand]{color:var(--dsw-alias-brand-primary);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,transparent)}
.dsov-goalPhase[data-tone=warn]{color:var(--dsw-alias-state-warn-primary,#ff9f0a);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#ff9f0a) 45%,transparent)}
.dsov-goalPhase[data-tone=error]{color:var(--dsw-alias-state-error-primary,#ff453a);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ff453a) 45%,transparent)}
.dsov-goalPhase[data-tone=success]{color:var(--dsw-alias-state-success-primary,#2ea36a);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea36a) 45%,transparent)}
.dsov-goalFacts{margin-left:auto;flex:none;font-size:9.5px;line-height:14px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;font-variant-numeric:tabular-nums}
.dsov-goalObjective{font-size:12px;line-height:1.5;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.dsov-goalMeta{font-size:10px;line-height:1.45;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.dsov-goalMeta[data-phase=blocked]{color:var(--dsw-alias-state-error-primary,#ff453a)}
.dsov-goalMeta[data-phase=complete]{color:var(--dsw-alias-state-success-primary,#2ea36a)}
.dsov-badge{flex:none;font-size:10.5px;line-height:17px;padding:0 7px;border-radius:999px;border:.5px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.dsov-badge[data-tone=brand]{color:var(--dsw-alias-brand-primary);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,transparent)}
.dsov-badge[data-tone=success]{color:var(--dsw-alias-state-success-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 45%,transparent)}
.dsov-badge[data-tone=warn]{color:var(--dsw-alias-state-warn-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 45%,transparent)}
.dsov-badge[data-tone=error]{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,transparent)}
.dsov-badge[data-tone=quiet]{border-color:transparent;background:var(--dsw-alias-bg-layer-2)}
.dsov-todo{display:flex;align-items:flex-start;gap:8px;font-size:13px;line-height:1.55;color:var(--dsw-alias-label-primary);padding:4px 6px;border-radius:8px;cursor:pointer;transition:background-color .18s ease,color .18s ease}
.dsov-todo+.dsov-todo{margin-top:3px}
.dsov-todo:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 6%,transparent)}
.dsov-todo:focus-visible{outline:1.5px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dsov-todo[data-flash=ok]{background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#34c759) 12%,transparent)}
.dsov-todo[data-flash=err]{background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ff453a) 12%,transparent)}
.dsov-todoIcon{flex:none;display:inline-flex;margin-top:2px}
.dsov-todoIcon[data-status=pending]{color:var(--dsw-alias-state-idle-primary)}
.dsov-todoIcon[data-status=in_progress]{color:var(--dsw-alias-brand-primary)}
.dsov-todoIcon[data-status=completed]{color:var(--dsw-alias-state-success-primary)}
.dsov-todoText{flex:1;min-width:0;overflow-wrap:anywhere}
.dsov-todo[data-status=completed] .dsov-todoText{color:var(--dsw-alias-label-secondary)}
.dsov-todoStatus{flex:none;font-size:11px;line-height:20px;color:var(--dsw-alias-label-secondary)}
.dsov-stepsHead{display:flex;align-items:center;gap:8px;font-size:10.5px;line-height:16px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));letter-spacing:.02em;padding:2px 2px 6px}
.dsov-stepsHeadLabel{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsov-stepsFoot{display:flex;justify-content:flex-end;padding:4px 2px 0}
.dsov-steps{position:relative;display:flex;flex-direction:column;gap:3px}
.dsov-step{display:flex;align-items:center;gap:6px;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-primary);padding:3px 6px;min-width:0;border-radius:8px;cursor:pointer;transition:background-color .18s ease}
.dsov-step:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 5%,transparent)}
.dsov-step[data-flash=ok]{background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#34c759) 12%,transparent)}
.dsov-step[data-flash=err]{background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ff453a) 12%,transparent)}
.dsov-stepName{flex:none;font-weight:500}
.dsov-stepGroupBody{display:flex;flex-direction:column;gap:3px;margin:0 0 3px 21px;padding-left:8px;border-left:1px solid var(--dsw-alias-border-l2)}
.dsov-stepDetail{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.dsov-step .dsov-time{flex:none;margin-left:auto}
.dsov-step[data-error=true] .dsov-stepName{color:var(--dsw-alias-state-error-primary,#ff453a)}
.dsov-step[data-error=true] .dsov-todoIcon[data-status=completed]{color:var(--dsw-alias-state-error-primary,#ff453a)}
.dsov-step[data-waiting=true]{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#ff9f0a) 9%,transparent)}
.dsov-step[data-waiting=true] .dsov-stepName{color:var(--dsw-alias-state-warn-primary,#ff9f0a)}
.dsov-step[data-waiting=true] .dsov-todoIcon[data-status=waiting]{color:var(--dsw-alias-state-warn-primary,#ff9f0a)}
.dsov-agentIcon{color:var(--dsw-alias-brand-primary)}
.dsov-memberName{flex:none;font-weight:500}
.dsov-subagent .dsov-memberName{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsov-memberDesc{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--dsw-alias-label-secondary)}
.dsov-todo .dsov-chevron{margin-top:4px}
.dsov-todoIcon[data-status=failed]{color:var(--dsw-alias-state-error-primary)}
.dsov-taskSubject{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsov-todo[data-depth="1"]{position:relative;margin-left:26px}
.dsov-todo[data-depth="2"]{position:relative;margin-left:46px}
.dsov-todo[data-depth]::before{content:"";position:absolute;left:-15px;top:-4px;bottom:50%;width:9px;border-left:1px solid var(--dsw-alias-border-l2);border-bottom:1px solid var(--dsw-alias-border-l2);border-bottom-left-radius:6px}
.dsov-member[data-expandable=false]{cursor:default}
.dsov-member[data-expandable=false]:hover{background:transparent}
.dsov-stepIconSwap{position:relative;flex:none;display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;cursor:pointer;border-radius:5px}
.dsov-stepIconSwap::after{content:"";position:absolute;inset:-4px}
.dsov-stepIconSwap>.dsov-todoIcon{transition:opacity .12s ease}
.dsov-stepSwapChevron{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;opacity:0;transition:opacity .12s ease,transform .15s ease;pointer-events:none}
.dsov-step:hover .dsov-stepIconSwap>.dsov-todoIcon,.dsov-stepIconSwap:focus-visible>.dsov-todoIcon{opacity:0}
.dsov-step:hover .dsov-stepSwapChevron{opacity:1}
.dsov-stepIconSwap[data-open=true]>.dsov-todoIcon{opacity:0}
.dsov-stepIconSwap[data-open=true] .dsov-stepSwapChevron{opacity:1}
.dsov-stepBody{display:flex;flex-direction:column;gap:6px;margin:1px 6px 5px 21px;padding:7px 9px;border-radius:9px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l1)}
.dsov-stepBodySec{display:flex;flex-direction:column;gap:2px;min-width:0}
.dsov-stepBodyLabel{font-size:10px;line-height:14px;letter-spacing:.02em;color:var(--dsw-alias-label-tertiary)}
.dsov-stepBodyPurpose{display:flex;align-items:baseline;gap:6px;padding:4px 7px;border-radius:6px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 7%,transparent);font-size:11px;line-height:1.5}
.dsov-stepBodyPurposeLabel{flex:none;font-size:10px;line-height:14px;letter-spacing:.02em;font-weight:600;color:var(--dsw-alias-brand-primary)}
.dsov-stepBodyPurposeText{min-width:0;font-weight:500;color:var(--dsw-alias-label-primary);white-space:pre-wrap;overflow-wrap:anywhere}
.dsov-stepBodyText{margin:0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:1.5;color:var(--dsw-alias-label-primary);white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;max-height:168px;overflow-y:auto;overflow-x:hidden}
.dsov-stepBodyErr{color:var(--dsw-alias-state-error-primary,#ff453a)}
.dsov-stepBodyMeta{font-size:10px;line-height:14px;color:var(--dsw-alias-label-tertiary)}
.dsov-stepChip{flex:none;display:inline-flex;align-items:center;height:16px;padding:0 5px;border-radius:5px;font-size:10px;line-height:1;letter-spacing:.01em;white-space:nowrap}
.dsov-stepChip[data-tone=warn]{color:var(--dsw-alias-state-warn-primary,#ff7d00);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#ff7d00) 13%,transparent)}
.dsov-stepChip[data-tone=ok]{color:var(--dsw-alias-state-success-primary,#00b42a);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#00b42a) 12%,transparent)}
.dsov-stepChip[data-tone=err]{color:var(--dsw-alias-state-error-primary,#f53f3f);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#f53f3f) 12%,transparent)}
.dsov-stepApproval{display:flex;flex-direction:column;gap:4px;padding:6px 8px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#ff7d00) 7%,transparent);border:.5px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary,#ff7d00) 26%,transparent)}
.dsov-stepApprovalItem[data-tone=ok]{background:transparent}
.dsov-stepApprovalHead{display:flex;align-items:center;gap:5px;min-width:0}
.dsov-stepApprovalIcon{flex:none;display:inline-flex;color:var(--dsw-alias-label-secondary)}
.dsov-stepApprovalName{flex:none;font-size:11px;font-weight:500;color:var(--dsw-alias-label-primary)}
.dsov-stepApprovalTool{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:10.5px;color:var(--dsw-alias-label-tertiary)}
.dsov-stepApprovalBadge{flex:none;padding:0 5px;height:15px;display:inline-flex;align-items:center;border-radius:4px;font-size:10px;white-space:nowrap}
.dsov-stepApprovalBadge[data-tone=warn]{color:var(--dsw-alias-state-warn-primary,#ff7d00);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#ff7d00) 16%,transparent)}
.dsov-stepApprovalBadge[data-tone=ok]{color:var(--dsw-alias-state-success-primary,#00b42a);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#00b42a) 14%,transparent)}
.dsov-stepApprovalBadge[data-tone=err]{color:var(--dsw-alias-state-error-primary,#f53f3f);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#f53f3f) 14%,transparent)}
.dsov-stepApprovalTime{flex:none;margin-left:auto;font-size:10px;color:var(--dsw-alias-label-tertiary)}
.dsov-stepApprovalReason{margin-left:16px;font-size:11px;line-height:1.5;color:var(--dsw-alias-label-secondary);white-space:pre-wrap;overflow-wrap:anywhere}
.dsov-stepApprovalOutcome{margin-left:16px;font-size:10.5px;line-height:1.45;color:var(--dsw-alias-label-tertiary);white-space:pre-wrap;overflow-wrap:anywhere;max-height:60px;overflow-y:auto}
.dsov-compactIcon{color:var(--dsw-alias-label-secondary)}
.dsov-todoIconSlot{position:relative;flex:none;display:inline-flex;margin-top:2px}
.dsov-todoIconSlot .dsov-todoIcon{margin-top:0}
.dsov-todoChevron{position:absolute;inset:0;display:inline-flex;align-items:center;justify-content:center;opacity:0;pointer-events:none;transition:opacity .12s ease}
.dsov-todo[data-expandable=true]:hover .dsov-todoChevron,.dsov-todo[data-expandable=true][data-open=true] .dsov-todoChevron{opacity:1;pointer-events:auto}
.dsov-todo[data-expandable=true]:hover .dsov-todoIconSlot .dsov-todoIcon,.dsov-todo[data-expandable=true][data-open=true] .dsov-todoIconSlot .dsov-todoIcon{visibility:hidden}
.dsov-row{display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:6px 8px;margin:0 -8px;border-radius:10px;border:none;background:transparent;cursor:pointer;font:inherit;color:inherit;box-sizing:content-box}
.dsov-row:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 6%,transparent)}
.dsov-rowStatic{cursor:default}
.dsov-rowStatic:hover{background:transparent}
.dsov-tile{flex:none;width:28px;height:28px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l1);display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-secondary)}
.dsov-fileIcon{flex:none;width:22px;display:inline-flex;justify-content:center;align-items:center}
.dsov-fileMark{display:inline-flex;align-items:center;justify-content:center;flex:none;width:20px;height:20px;border-radius:6px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 14%,transparent);color:var(--dsw-alias-brand-primary)}
.dsov-fileIcon svg{display:block}
.dsov-artifactName{flex:1;min-width:0;font-size:13px;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsov-counts{flex:none;display:inline-flex;gap:6px;font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:11.5px;font-variant-numeric:tabular-nums}
.dsov-added{color:var(--dsw-alias-state-success-primary)}
.dsov-deleted{color:var(--dsw-alias-state-error-primary)}
.dsov-rowTail{flex:none;display:inline-flex;align-items:center;gap:8px;margin-left:auto}
.dsov-rowText{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.dsov-rowTitle{display:flex;align-items:center;gap:6px;min-width:0;font-size:13px;color:var(--dsw-alias-label-primary)}
.dsov-rowName{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.dsov-rowSub{font-size:11.5px;color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsov-time{flex:none;font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;align-self:flex-start;margin-top:2px}
.dsov-chips{display:flex;flex-wrap:wrap;gap:4px}
.dsov-chip{font-size:10.5px;line-height:17px;padding:0 6px;border-radius:5px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsov-settingsPage{display:flex;flex-direction:column;gap:14px;padding:6px 2px;max-width:560px}
.dsov-settingsHeading{font-size:16px;font-weight:600;color:var(--dsw-alias-label-primary);margin:0}
.dsov-set-prefs{padding:4px 0}
.dsov-set-group{border-top:.5px solid var(--dsw-alias-border-l2);margin-top:20px;padding-top:16px}
.dsov-set-group:first-child{border-top:none;margin-top:0;padding-top:0}
.dsov-set-link{display:inline-flex;align-items:center;gap:6px;padding:6px 0;font-size:13px;line-height:20px;color:var(--dsw-alias-brand-primary);text-decoration:none;width:fit-content}
.dsov-set-link:hover{text-decoration:underline}
.dsov-set-group-title{color:var(--dsw-alias-label-primary);font-size:13px;font-weight:600;line-height:18px;letter-spacing:.02em;margin-bottom:10px}
.dsov-set-row{align-items:center;gap:10px;padding:8px 0;display:flex}
.dsov-set-label{min-width:0;color:var(--dsw-alias-label-primary);flex:1;font-size:13px;font-weight:400;line-height:20px;display:flex;align-items:center;gap:6px}
.dsov-set-labelText{min-width:0;overflow-wrap:anywhere}
.dsov-set-control{position:relative;flex:none;display:inline-flex}
.dsov-set-select{background:var(--dsw-alias-bg-module-platform,var(--dsw-alias-bg-layer-2));height:32px;font:inherit;color:var(--dsw-alias-label-primary);cursor:pointer;transition:background-color var(--ds-transition-duration,.2s) var(--ds-ease-in-out,ease-in-out);border:none;border-radius:16px;align-items:center;gap:10px;padding:0 12px;font-size:13px;line-height:20px;display:inline-flex}
.dsov-set-select:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent))}
.dsov-set-selectLabel{max-width:180px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsov-set-caret{flex:none;display:inline-flex;color:var(--dsw-alias-label-secondary);transform:rotate(90deg);transition:transform .15s ease}
.dsov-set-caret[data-open=true]{transform:rotate(-90deg)}
.dsov-set-menu{position:absolute;top:calc(100% + 4px);right:0;z-index:30;min-width:140px;display:flex;flex-direction:column;padding:4px;border:.5px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-overlay);box-shadow:0 6px 20px color-mix(in srgb,var(--dsw-alias-label-primary) 14%,transparent)}
.dsov-set-menuItem{display:flex;align-items:center;gap:8px;width:100%;padding:7px 10px;border:none;border-radius:7px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;text-align:left;cursor:pointer}
.dsov-set-menuItem:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent)}
.dsov-set-menuItem[data-selected=true]{color:var(--dsw-alias-brand-primary);font-weight:500}
.dsov-set-note{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));margin:4px 0 0;font-size:12px;line-height:1.55}
.dsov-set-note+.dsov-set-note{margin-top:2px}
.dsov-set-labelText{min-width:0}
.dsov-set-hint{display:inline-flex;align-items:center;justify-content:center;flex:none;width:16px;height:16px;margin:0;padding:0;border:none;border-radius:50%;background:transparent;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));cursor:pointer;transition:color .15s ease,background-color .15s ease}
.dsov-set-noteWrap{white-space:pre-line}
.dsov-set-hint:hover,.dsov-set-hint[data-active=true]{color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent)}
.dsov-set-defaultPrompt{margin:2px 0 6px;border:.5px solid var(--dsw-alias-border-l4,var(--dsw-alias-border-l2));border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2));padding:8px 12px}
.dsov-set-defaultPromptHead{font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-secondary);margin-bottom:4px}
.dsov-set-defaultPromptBody{max-height:220px;overflow-y:auto;margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.dsov-set-textrow{flex-direction:column;align-items:stretch;gap:6px}
.dsov-set-input{box-sizing:border-box;border:.5px solid var(--dsw-alias-border-l4,var(--dsw-alias-border-l2));border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2));width:100%;color:var(--dsw-alias-label-primary);font:inherit;padding:6px 12px;font-size:13px;line-height:1.5}
.dsov-set-input:focus{outline:none;border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 55%,transparent)}
.dsov-set-arearow{display:block}
.dsov-set-arearow .dsov-set-label{display:block;margin-bottom:6px}
.dsov-set-textarea{box-sizing:border-box;border:.5px solid var(--dsw-alias-border-l4,var(--dsw-alias-border-l2));border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2));width:100%;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;line-height:1.55;padding:8px 12px;resize:vertical}
.dsov-set-textarea:focus{outline:none;border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 55%,transparent)}
.dsov-set-textarea::placeholder{color:var(--dsw-alias-label-quaternary,var(--dsw-alias-label-secondary));opacity:.75}
html[data-dsov-quicknav="on"] nav:has(button[data-index][aria-label]),html[data-dsov-quicknav="on"] nav[class*="_frame"]{display:block!important}
html[data-dsov-quicknav="off"] nav:has(button[data-index][aria-label]),html[data-dsov-quicknav="off"] nav[class*="_frame"]{display:none!important}
.dsov-viking{box-sizing:border-box;height:100%;min-height:0;overflow-y:auto;padding:14px 16px 28px;display:flex;flex-direction:column;gap:10px}
.dsov-docPage{box-sizing:border-box;height:100%;padding:20px 24px 40px;position:relative;overflow:auto}
.dsov-docDocument{min-width:0;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere;font-size:14px;line-height:1.75}
.dsov-docChat{display:flex;flex-direction:column;font-size:var(--dsh-content-font-size,14px);line-height:calc(24px + var(--dsh-content-font-delta,0px));color:var(--dsw-alias-label-primary)}
.dsov-docTitleIcon{flex:none}
@media (width<=767px){.dsov-docPage{padding:16px 18px 32px}}
.dsov-vikingHead{display:flex;align-items:flex-start;gap:8px}
.dsov-vikingIcon{flex:none;display:inline-flex;margin-top:2px;color:var(--dsw-alias-brand-primary)}
.dsov-vikingHeadText{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.dsov-vikingName{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.dsov-vikingUri{font-size:11px;color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow-wrap:anywhere}
.dsov-vikingPath{display:flex;flex-wrap:wrap;align-items:center;font-size:11px;line-height:1.6;color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.dsov-vikingPathBtn{display:inline-flex;align-items:baseline;gap:6px;max-width:100%;border:none;background:transparent;padding:1px 4px;margin:0 0 0 -4px;font:inherit;text-align:left;cursor:pointer;border-radius:6px}
.dsov-vikingPathBtn:hover{background:var(--dsw-alias-bg-layer-2)}
.dsov-vikingPathBtn:hover .dsov-vikingPathText{color:var(--dsw-alias-brand-primary);text-decoration:underline}
.dsov-vikingPathText{font-size:11px;line-height:1.6;color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow-wrap:anywhere}
.dsov-vikingPathHint{flex:none;font-size:10px;line-height:16px;color:var(--dsw-alias-label-secondary);opacity:.75;white-space:nowrap}
.dsov-revealErr{font-size:11px;color:var(--dsw-alias-state-error-primary,var(--dsw-alias-label-secondary));overflow-wrap:anywhere}
.dsov-revealOk{font-size:11px;color:var(--dsw-alias-state-success-primary,var(--dsw-alias-label-secondary))}
.dsov-chipBtn{font-family:inherit;font-size:9.5px;line-height:15px;padding:0 5px;border-radius:4px;cursor:pointer;border:none;margin:0;transition:color .18s ease,background-color .18s ease,opacity .18s ease}
.dsov-chipBtn:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent);color:var(--dsw-alias-label-primary)}
.dsov-chipBtn[data-flash=pending]{opacity:.5}
.dsov-chipBtn[data-flash=ok]{color:var(--dsw-alias-state-success-primary,#34c759);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#34c759) 14%,transparent)}
.dsov-chipBtn[data-flash=err]{color:var(--dsw-alias-state-error-primary,#ff453a);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ff453a) 14%,transparent)}
.dsov-refControls{display:flex;align-items:center;gap:6px}
.dsov-typeFilter{position:relative;display:inline-flex}
.dsov-typeCount{flex:none;min-width:14px;height:14px;padding:0 3px;border-radius:7px;background:var(--dsw-alias-brand-primary);color:#fff;font-size:9.5px;line-height:14px;text-align:center;font-variant-numeric:tabular-nums}
.dsov-typeMenu{min-width:118px;max-height:240px;overflow-y:auto}
.dsov-typeCheck{flex:none;width:12px;font-size:11px;color:var(--dsw-alias-brand-primary)}
.dsov-typeChips{display:flex;flex-wrap:wrap;gap:5px;padding:2px 2px 6px}
.dsov-typeChip{display:inline-flex;align-items:center;gap:4px;font-family:inherit;font-size:10.5px;line-height:18px;padding:0 7px;border-radius:999px;cursor:pointer;color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 9%,transparent);border:.5px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 32%,transparent);transition:background-color .15s ease}
.dsov-typeChip:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent)}
.dsov-typeChipX{font-size:11.5px;opacity:.7;line-height:1}
.dsov-filterBtn{display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 8px;border:.5px solid var(--dsw-alias-border-l2);border-radius:10px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:10.5px;line-height:1;cursor:pointer;white-space:nowrap}
.dsov-filterBtn:hover{color:var(--dsw-alias-label-primary);background:color-mix(in srgb,var(--dsw-alias-label-primary) 6%,transparent)}
.dsov-filterBtn[data-active=true]{color:var(--dsw-alias-brand-primary);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,transparent);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,transparent)}
.dsov-turnbar{display:flex;justify-content:flex-start;align-items:center;gap:8px;padding:0}
.dsov-turnbarScroll{flex:1 1 auto;min-width:0;display:flex;align-items:center;overflow-x:auto;overflow-y:hidden;padding-bottom:5px}
.dsov-turnbarFixed{flex:none;display:flex;align-items:center;gap:8px;margin-left:auto;padding-bottom:5px}
.dsov-panel .dsov-turnbarWrap{position:relative;z-index:5;margin:-14px -16px 0;padding:8px 16px 3px;background:transparent;transition:background-color .18s ease,box-shadow .18s ease}
.dsov-panel .dsov-turnbarWrap[data-stuck=true]{background:var(--dsw-specific-sidebar-fill,var(--dsw-alias-bg-base));box-shadow:0 6px 10px -8px color-mix(in srgb,var(--dsw-alias-label-primary) 25%,transparent)}
.dsov-view .dsov-toolbarWrap{position:relative;z-index:4;margin:-20px -28px 0;padding:10px 28px 5px;background:transparent;transition:background-color .18s ease,box-shadow .18s ease}
.dsov-view .dsov-toolbarWrap[data-stuck=true]{background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-1));backdrop-filter:var(--dsw-menu-backdrop-filter,none);box-shadow:0 6px 10px -8px color-mix(in srgb,var(--dsw-alias-label-primary) 22%,transparent)}
.dsov-stats{display:flex;align-items:center;gap:5px;margin-right:auto;flex:none}
.dsov-stat{flex:none;font-size:10.5px;line-height:18px;padding:0 8px;border-radius:999px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);white-space:nowrap;font-variant-numeric:tabular-nums}
.dsov-stat[data-tone=err]{color:var(--dsw-alias-state-error-primary,#ff453a);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ff453a) 10%,transparent)}
.dsov-statBtn{cursor:pointer;border:none;margin:0;font-family:inherit;transition:color .15s ease,background-color .15s ease}
.dsov-statBtn:hover{color:var(--dsw-alias-label-primary)}
.dsov-statBtn[data-active=true]{color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,transparent)}
.dsov-statBtn[data-scrub=true]{color:var(--dsw-alias-brand-primary)}
.dsov-timeline{display:flex;align-items:center;gap:8px;margin-top:6px}
.dsov-timelineLabel{flex:none;font-size:10.5px;line-height:16px;color:var(--dsw-alias-label-secondary);white-space:nowrap;font-variant-numeric:tabular-nums}
.dsov-prevTurn{color:var(--dsw-alias-brand-primary,#247bbf)}
.dsov-timelineTrack{position:relative;flex:1 1 auto;min-width:0;display:flex;align-items:center}
.dsov-timelineSlider{flex:1 1 auto;min-width:0;height:18px;margin:0;cursor:pointer;accent-color:var(--dsw-alias-brand-primary)}
.dsov-timelineBubble{position:absolute;bottom:19px;left:0;transform:translateX(-50%);z-index:6;padding:1px 7px;border-radius:6px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-primary);font-size:10.5px;line-height:16px;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .12s ease;font-variant-numeric:tabular-nums}
.dsov-timelineTrack:hover .dsov-timelineBubble,.dsov-timelineSlider:focus-visible+.dsov-timelineBubble{opacity:1}
.dsov-moreSteps[disabled]{opacity:.45;cursor:default;pointer-events:none}
.dsov-newVer{display:inline-flex;align-items:center;flex:none;padding:1px 8px;border-radius:999px;font-size:11px;line-height:18px;text-decoration:none;white-space:nowrap;color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent);border:.5px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 40%,transparent)}
.dsov-newVer:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent)}
.dsov-set-ver{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary);padding:3px 0}
.dsov-updPill{flex:none;display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 9px;border-radius:999px;border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;line-height:1;cursor:pointer;white-space:nowrap}
.dsov-updPill:hover{color:var(--dsw-alias-brand-primary);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,transparent)}
.dsov-updVer{font-variant-numeric:tabular-nums;font-weight:600}
.dsov-updOverlay{position:fixed;inset:0;z-index:90;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.34);pointer-events:auto}
.dsov-updCard{box-sizing:border-box;width:min(460px,100%);max-height:min(82vh,620px);overflow-y:auto;padding:15px 17px 13px;border-radius:12px;background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l2);box-shadow:0 18px 48px rgba(0,0,0,.30);color:var(--dsw-alias-label-primary);font-size:12.5px;line-height:1.55;pointer-events:auto;user-select:text}
.dsov-updTitle{display:flex;align-items:center;gap:7px;margin:0 0 10px;font-size:13.5px;font-weight:600}
.dsov-updClose{margin-left:auto;width:22px;height:22px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font-size:15px;line-height:1;cursor:pointer}
.dsov-updClose:hover{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}
.dsov-updText{margin:0 0 8px;color:var(--dsw-alias-label-secondary)}
.dsov-updNote{margin:8px 0 0;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.dsov-updVersions{display:flex;align-items:center;gap:8px;margin:10px 0 2px;font-size:13px;font-variant-numeric:tabular-nums}
.dsov-updArrow{color:var(--dsw-alias-label-tertiary)}
.dsov-updTarget{font-weight:600;color:var(--dsw-alias-brand-primary)}
.dsov-updCode{margin:8px 0;padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l1);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:10.5px;line-height:1.6;white-space:pre;overflow-x:auto;word-break:normal;user-select:all;color:var(--dsw-alias-label-primary)}
.dsov-updRow{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:4px 0 0}
.dsov-updLink{color:var(--dsw-alias-link,var(--dsw-alias-brand-primary));text-decoration:none;font-size:11.5px}
.dsov-updLink:hover{text-decoration:underline}
.dsov-updFoot{display:flex;justify-content:flex-end;align-items:center;gap:8px;margin-top:14px}
.dsov-updPrimary{height:28px;padding:0 12px;border:0;border-radius:8px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-onbrand,#fff);font:inherit;font-size:12px;cursor:pointer}
.dsov-updPrimary:hover{filter:brightness(1.06)}
.dsov-updSecondary{height:28px;padding:0 12px;border:.5px solid var(--dsw-alias-border-l2);border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer}
.dsov-updSecondary:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dsov-updSmall{height:24px;padding:0 9px;font-size:11.5px}
.dsov-updProgress{display:flex;align-items:center;gap:8px;color:var(--dsw-alias-label-secondary);padding:2px 0 4px}
.dsov-updSpinner{width:13px;height:13px;flex:none;border:1.5px solid color-mix(in srgb,var(--dsw-alias-label-secondary) 30%,transparent);border-top-color:var(--dsw-alias-brand-primary);border-radius:50%;animation:dsov-upd-spin .8s linear infinite}
@keyframes dsov-upd-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion: reduce){.dsov-updSpinner{animation:none}}
.dsov-updErr{margin:0 0 8px;color:var(--dsw-alias-state-error-primary,#ff453a);white-space:pre-wrap;word-break:break-word}
.dsov-updOk{margin:2px 0;color:var(--dsw-alias-state-success-primary,#2ea36a)}
.dsov-updCard-running .dsov-updClose{display:none}
.dsov-fileMenu{position:fixed;z-index:80;min-width:190px;max-width:260px;max-height:320px;overflow-y:auto;padding:4px;border-radius:9px;background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l1);box-shadow:0 10px 30px rgba(0,0,0,.30)}
.dsov-fileMenuItem{display:flex;align-items:center;gap:7px;width:100%;padding:5px 8px;border:none;margin:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-primary);font-family:inherit;font-size:12px;line-height:18px;text-align:left;cursor:pointer}
.dsov-fileMenuItem:hover{background:var(--dsw-alias-bg-layer-2)}
.dsov-fileMenuIcon{flex:none;width:16px;height:16px;border-radius:4px;object-fit:contain;background:var(--dsw-alias-bg-layer-2)}
.dsov-fileMenuName{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsov-fileMenuTag{flex:none;font-size:10px;line-height:14px;padding:0 5px;border-radius:999px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2)}
.dsov-fileMenuHead{padding:5px 8px 3px;font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.dsov-fileMenuSep{height:1px;margin:4px 6px;background:var(--dsw-alias-border-l1)}
.dsov-fileMenuHint{padding:5px 8px;font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.dsov-fileMenuErr{padding:5px 8px;font-size:11px;color:var(--dsw-alias-state-error-primary,#ff453a)}
.dsov-statWrap{position:relative;display:inline-flex}
.dsov-statBtn[disabled]{cursor:default}
.dsov-overlayHost{position:fixed;top:0;left:0;width:0;height:0;z-index:80;pointer-events:none}
.dsov-errPop{position:fixed;z-index:80;pointer-events:auto;width:min(360px,78vw);max-height:280px;overflow-y:auto;padding:4px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l1);box-shadow:0 8px 22px rgba(0,0,0,.20);user-select:text}
.dsov-errPopHead{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:2px 4px 4px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.dsov-errPopHint{margin-left:6px;font-size:10px;color:var(--dsw-alias-label-tertiary)}
.dsov-errPopClose{border:0;background:none;cursor:pointer;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1;padding:2px 5px;border-radius:4px}
.dsov-errPopClose:hover{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}
.dsov-errPopRow{padding:4px 6px;border-radius:6px;font-size:11px;line-height:1.5}
.dsov-errPopRow:hover{background:var(--dsw-alias-bg-layer-3)}
.dsov-errPopTop{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.dsov-errPopName{font-weight:600;color:var(--dsw-alias-label-primary)}
.dsov-errPopTime{color:var(--dsw-alias-label-tertiary);font-size:10px;white-space:nowrap}
.dsov-errPopDetail{color:var(--dsw-alias-label-secondary);word-break:break-all;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.dsov-errPopMsg{margin-top:2px;color:var(--dsw-alias-state-error-primary,#ff453a);white-space:pre-wrap;word-break:break-all;font-size:10.5px;max-height:76px;overflow-y:auto}
.dsov-moreBtn{display:inline-flex;align-items:center;gap:3px}
.dsov-moreChevron{flex:none;opacity:.7;transition:transform .15s ease}
.dsov-moreBtn[data-active=true] .dsov-moreChevron{transform:rotate(180deg)}
.dsov-morePop{position:fixed;z-index:80;pointer-events:auto;width:min(300px,82vw);max-height:min(72vh,430px);overflow-y:auto;padding:7px 9px 8px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l1);box-shadow:0 8px 22px rgba(0,0,0,.20);color:var(--dsw-alias-label-primary);font-size:11.5px;line-height:1.5;user-select:text}
.dsov-moreHead{display:flex;align-items:center;gap:8px;padding:1px 1px 3px}
.dsov-moreTitle{flex:none;font-weight:600;font-size:12px;color:var(--dsw-alias-label-primary)}
.dsov-moreSub{flex:1 1 auto;min-width:0;color:var(--dsw-alias-label-tertiary);font-size:10.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsov-moreRule{height:.5px;background:var(--dsw-alias-border-l1);margin:1px 0 5px}
.dsov-moreSection{margin:7px 0 3px;font-size:10px;line-height:16px;letter-spacing:.04em;color:var(--dsw-alias-label-tertiary);font-weight:600}
.dsov-moreSection:first-of-type{margin-top:2px}
.dsov-moreRow{display:flex;align-items:baseline;gap:10px;padding:2px 2px;border-radius:5px}
.dsov-moreRow:hover{background:var(--dsw-alias-bg-layer-3)}
.dsov-moreLabel{flex:none;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.dsov-moreValue{flex:1 1 auto;min-width:0;text-align:right;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;overflow-wrap:anywhere;word-break:break-word}
.dsov-role{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:0 2px;font-size:10.5px;line-height:16px;color:var(--dsw-alias-label-secondary)}
.dsov-roleBadge{flex:none;display:inline-flex;align-items:center;padding:1px 7px;border-radius:999px;font-weight:500;color:var(--dsw-alias-brand-primary,#247bbf);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#247bbf) 12%,transparent)}
.dsov-role[data-kind=sub] .dsov-roleBadge{color:var(--dsw-alias-state-warn-primary,#ff9f0a);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#ff9f0a) 15%,transparent)}
.dsov-roleMode{flex:none;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:10px;color:var(--dsw-alias-label-tertiary)}
.dsov-roleBtn{display:inline-flex;align-items:center;gap:3px;flex:none;max-width:100%;min-width:0;border:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;cursor:pointer;padding:1px 6px;border-radius:999px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:background-color .16s ease,color .16s ease}
.dsov-roleBtn:hover{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}
.dsov-roleBtn[data-link=true]{color:var(--dsw-alias-brand-primary,#247bbf)}
.dsov-roleBtn:disabled{cursor:default;opacity:.65}
.dsov-roleChevron{flex:none;transition:transform .16s ease}
.dsov-roleBtn[data-open=true] .dsov-roleChevron{transform:rotate(90deg)}
.dsov-roleParent{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary)}
.dsov-roleHint{display:inline-flex;align-items:center;gap:4px;min-width:0;color:var(--dsw-alias-label-tertiary)}
.dsov-roleList{display:flex;flex-direction:column;gap:1px;width:100%;margin:1px 0 0}
.dsov-roleItem{display:flex;align-items:center;gap:6px;width:100%;min-width:0;border:none;background:transparent;font:inherit;color:inherit;text-align:left;cursor:pointer;padding:3px 6px;border-radius:8px}
.dsov-roleItem:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-label-primary) 6%,transparent)}
.dsov-roleItem:disabled{cursor:default}
.dsov-roleDot{flex:none;width:5px;height:5px;border-radius:50%;background:color-mix(in srgb,var(--dsw-alias-label-secondary) 45%,transparent)}
.dsov-roleDot[data-running=true]{background:var(--dsw-alias-state-success-primary,#00b42a)}
.dsov-roleItemTitle{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsov-loadingReload{border:.5px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.4;padding:2px 8px;border-radius:999px;cursor:pointer;transition:background-color .16s ease,color .16s ease}
.dsov-loadingReload:hover{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}
@keyframes dsov-secIntroA{0%{opacity:0;transform:translateY(9px);box-shadow:0 0 0 1px color-mix(in srgb,var(--dsw-alias-brand-primary,#247bbf) 60%,transparent)}55%{opacity:1;transform:none;box-shadow:0 0 0 1px color-mix(in srgb,var(--dsw-alias-brand-primary,#247bbf) 45%,transparent)}100%{opacity:1;transform:none;box-shadow:0 0 0 0 transparent}}
@keyframes dsov-secIntroB{0%{opacity:0;transform:translateY(9px);box-shadow:0 0 0 1px color-mix(in srgb,var(--dsw-alias-brand-primary,#247bbf) 60%,transparent)}55%{opacity:1;transform:none;box-shadow:0 0 0 1px color-mix(in srgb,var(--dsw-alias-brand-primary,#247bbf) 45%,transparent)}100%{opacity:1;transform:none;box-shadow:0 0 0 0 transparent}}
.dsov-section[data-intro=even]{animation:dsov-secIntroA .44s cubic-bezier(.22,.61,.36,1) both}
.dsov-section[data-intro=odd]{animation:dsov-secIntroB .44s cubic-bezier(.22,.61,.36,1) both}
@keyframes dsov-turnStart{0%{opacity:0;transform:translateY(-4px)}12%{opacity:1;transform:none}80%{opacity:1;transform:none}100%{opacity:0;transform:translateY(-2px)}}
.dsov-turnStart{display:flex;align-items:center;gap:6px;font-size:11px;line-height:1.5;color:var(--dsw-alias-brand-primary,#247bbf);padding:0 2px;animation:dsov-turnStart 2.2s ease both}
.dsov-turnStartDot{flex:none;width:6px;height:6px;border-radius:50%;background:currentColor;box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary,#247bbf) 20%,transparent)}
.dsov-stepChild{margin-left:21px;padding:3px 6px;border-radius:8px;align-items:flex-start;cursor:default;font-size:11.5px}
.dsov-stepChild:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 3.5%,transparent)}
.dsov-stepChild[data-waiting=true]{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#ff9f0a) 8%,transparent)}
.dsov-stepChild .dsov-stepName{font-weight:400;color:var(--dsw-alias-label-secondary)}
.dsov-stepChild .dsov-time{font-size:10.5px;color:var(--dsw-alias-label-tertiary)}
.dsov-stepChild>.dsov-todoIcon{margin-top:1px;flex:none}
.dsov-stepChildBody{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.dsov-stepChildTop{display:flex;align-items:center;gap:6px;min-width:0}
.dsov-stepChildTool{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10.5px;color:var(--dsw-alias-label-tertiary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.dsov-stepChildOutcome{flex:none;font-size:10px;line-height:1.6;padding:0 5px;border-radius:999px;color:var(--dsw-alias-state-success-primary,#00b42a);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#00b42a) 13%,transparent)}
.dsov-stepChildOutcome[data-ok=false]{color:var(--dsw-alias-state-error-primary,#ff453a);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ff453a) 13%,transparent)}
.dsov-stepChildNote{font-size:11px;line-height:1.5;color:var(--dsw-alias-label-secondary);white-space:normal;overflow-wrap:anywhere;word-break:break-word}
.dsov-mermaid{margin:6px 0;text-align:center;overflow-x:auto}
.dsov-mermaid svg{max-width:100%;height:auto}
.dsov-mermaid .dsov-md-pre{text-align:left}
.dsov-mermaidFailed>.dsov-md-pre{border-left:2px solid var(--dsw-alias-state-warning-primary,#e6a23c)}
.dsov-badge[data-tone=plan]{color:var(--dsw-alias-state-success-primary,#2ea36a);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea36a) 45%,transparent)}
.dsov-renderErr{margin:8px 12px 0;padding:6px 8px;border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-state-error-primary,#ff453a);font-size:11px;line-height:1.5;white-space:pre-wrap;word-break:break-all;text-align:left;max-height:140px;overflow:auto}
.dsov-turnSelect{flex:none;max-width:150px;height:24px;padding:0 22px 0 9px;border:.5px solid var(--dsw-alias-border-l2);border-radius:12px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;cursor:pointer;appearance:none;-webkit-appearance:none;background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),linear-gradient(135deg,currentColor 50%,transparent 50%);background-position:calc(100% - 12px) 10px,calc(100% - 8px) 10px;background-size:4px 4px,4px 4px;background-repeat:no-repeat}
.dsov-turnSelect:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l3,var(--dsw-alias-border-l2))}
@keyframes dsov-spin{to{transform:rotate(360deg)}}
@keyframes dsov-pulse{0%,100%{opacity:1}50%{opacity:.3}}
@keyframes dsov-stepIn{0%{opacity:0;transform:translateY(14px) scale(.97);filter:blur(1.5px)}60%{opacity:1;filter:blur(0)}100%{opacity:1;transform:none;filter:blur(0)}}
@keyframes dsov-stepOut{0%{opacity:1;transform:none;filter:blur(0)}100%{opacity:0;transform:translateY(-16px) scale(.96);filter:blur(2px)}}
@keyframes dsov-refIn{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
@keyframes dsov-liveSweep{0%{transform:translateX(-120%)}55%,100%{transform:translateX(120%)}}
@keyframes dsov-liveHalo{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--dsw-alias-brand-primary,#247bbf) 45%,transparent)}70%{box-shadow:0 0 0 7px transparent}100%{box-shadow:0 0 0 0 transparent}}
@keyframes dsov-liveBar{0%,100%{transform:scaleY(.35)}50%{transform:scaleY(1)}}
@keyframes dsov-liveRim{0%,100%{opacity:0}35%{opacity:.55}65%{opacity:.22}}
@keyframes dsov-stepScan{0%{background-position:180% 0}100%{background-position:-80% 0}}
@keyframes dsov-stepRailPulse{0%,100%{opacity:.4}50%{opacity:1}}
@keyframes dsov-stepsNudgeA{0%{transform:translateY(5px)}55%{transform:translateY(-2px)}100%{transform:none}}
@keyframes dsov-stepsNudgeB{0%{transform:translateY(5px)}55%{transform:translateY(-2px)}100%{transform:none}}
@keyframes dsov-stepHit{0%{background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea36a) 22%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea36a) 75%,transparent),0 0 14px color-mix(in srgb,var(--dsw-alias-state-success-primary,#2ea36a) 40%,transparent)}100%{background:transparent;box-shadow:0 0 0 0 transparent}}
@keyframes dsov-hitPop{0%{transform:scale(1)}40%{transform:scale(1.35)}100%{transform:scale(1)}}
.dsov-row[data-enter=true]{animation:dsov-refIn .32s ease both}
.dsov-step[data-enter=true]{animation:dsov-stepIn .42s cubic-bezier(.22,.61,.36,1) both}
.dsov-step[data-exit=true]{position:absolute;top:0;left:0;right:0;animation:dsov-stepOut .5s cubic-bezier(.22,.61,.36,1) both;pointer-events:none;z-index:1}
.dsov-steps[data-nudge=odd]{animation:dsov-stepsNudgeA .34s cubic-bezier(.22,.61,.36,1)}
.dsov-steps[data-nudge=even]{animation:dsov-stepsNudgeB .34s cubic-bezier(.22,.61,.36,1)}
.dsov-step[data-active=true]{position:relative;isolation:isolate;background:color-mix(in srgb,var(--dsw-alias-brand-primary,#247bbf) 9%,transparent)}
.dsov-step[data-active=true]::before{content:"";position:absolute;top:3px;bottom:3px;left:1px;width:2px;border-radius:1px;background:var(--dsw-alias-brand-primary,#247bbf);animation:dsov-stepRailPulse 1.8s ease-in-out infinite;pointer-events:none}
.dsov-step[data-active=true]:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#247bbf) 13%,transparent)}
.dsov-step[data-active=true]::after{content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;background:linear-gradient(95deg,color-mix(in srgb,var(--dsw-alias-brand-primary,#247bbf) 20%,transparent),transparent 55%);background-size:220% 100%;animation:dsov-stepScan 2.2s linear infinite;pointer-events:none}
.dsov-step[data-active=true] .dsov-stepName{font-weight:600;color:var(--dsw-alias-brand-primary,#247bbf)}
.dsov-step[data-hit=true]{animation:dsov-stepHit .8s ease-out}
.dsov-step[data-hit=true] .dsov-todoIcon{animation:dsov-hitPop .45s cubic-bezier(.2,1.6,.4,1)}
.dsov-live{position:sticky;top:-1px;z-index:3;isolation:isolate;display:flex;align-items:center;gap:8px;min-width:0;box-sizing:border-box;margin:0 0 6px;padding:6px 9px;border-radius:10px;border:.5px solid color-mix(in srgb,var(--dsw-alias-brand-primary,#247bbf) 42%,transparent);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#247bbf) 7%,var(--dsw-alias-bg-layer-1));color:var(--dsw-alias-label-primary);font-size:11.5px;line-height:1.5;overflow:hidden}
.dsov-live::before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(100deg,transparent 0%,color-mix(in srgb,var(--dsw-alias-brand-primary,#247bbf) 22%,transparent) 45%,transparent 70%);transform:translateX(-120%);animation:dsov-liveSweep 2.4s ease-in-out infinite;pointer-events:none}
.dsov-section[data-full=true] .dsov-live{position:relative;top:0}
.dsov-live[data-state=waiting]{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#ff9f0a) 48%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#ff9f0a) 9%,var(--dsw-alias-bg-layer-1))}
.dsov-live[data-state=waiting]::before{background:linear-gradient(100deg,transparent 0%,color-mix(in srgb,var(--dsw-alias-state-warn-primary,#ff9f0a) 22%,transparent) 45%,transparent 70%);animation:none;transform:translateX(-120%)}
.dsov-livePulse{position:relative;flex:none;display:inline-flex;align-items:center;justify-content:center;width:8px;height:8px}
.dsov-liveDot{width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-brand-primary,#247bbf);animation:dsov-liveHalo 1.6s ease-out infinite}
.dsov-live[data-state=waiting] .dsov-liveDot{background:var(--dsw-alias-state-warn-primary,#ff9f0a);animation-duration:2.6s}
.dsov-liveText{display:flex;align-items:baseline;gap:7px;min-width:0;flex:1}
.dsov-liveLabel{flex:none;font-weight:600;color:var(--dsw-alias-brand-primary,#247bbf);letter-spacing:.02em}
.dsov-live[data-state=waiting] .dsov-liveLabel{color:var(--dsw-alias-state-warn-primary,#ff9f0a)}
.dsov-liveNow{min-width:0;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}
.dsov-liveBars{flex:none;display:inline-flex;align-items:flex-end;gap:1.5px;height:12px}
.dsov-liveBars i{width:2.5px;height:100%;border-radius:1px;background:var(--dsw-alias-brand-primary,#247bbf);transform-origin:bottom;animation:dsov-liveBar 1s ease-in-out infinite}
.dsov-liveBars i:nth-child(2){animation-delay:.12s}
.dsov-liveBars i:nth-child(3){animation-delay:.24s}
.dsov-liveBars i:nth-child(4){animation-delay:.36s}
.dsov-liveBars i:nth-child(5){animation-delay:.48s}
.dsov-live[data-state=waiting] .dsov-liveBars i{background:var(--dsw-alias-state-warn-primary,#ff9f0a);animation:none;transform:scaleY(.42);opacity:.55}
.dsov-liveClock{flex:none;font-size:10.5px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font-variant-numeric:tabular-nums;padding-left:7px;border-left:.5px solid color-mix(in srgb,var(--dsw-alias-label-primary) 12%,transparent)}
.dsov-liveMeter{flex:none;display:inline-flex;align-items:center;gap:5px;min-width:0}
.dsov-liveMeterTrack{flex:none;width:44px;height:5px;border-radius:3px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 12%,transparent);overflow:hidden}
.dsov-liveMeterFill{display:block;height:100%;border-radius:3px;background:var(--dsw-alias-brand-primary,#247bbf);transition:width .3s ease}
.dsov-live[data-state=waiting] .dsov-liveMeterFill{background:var(--dsw-alias-state-warn-primary,#ff9f0a)}
.dsov-live[data-state=summary] .dsov-liveMeterFill{background:var(--dsw-alias-state-success-primary,#2ea36a)}
.dsov-liveMeterCount{flex:none;font-size:10.5px;line-height:1;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font-variant-numeric:tabular-nums}
.dsov-live[data-state=summary]{border-color:var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.dsov-live[data-state=summary]::before{display:none}
.dsov-live[data-state=summary] .dsov-liveDot{background:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));animation:none}
.dsov-live[data-state=summary][data-complete=true] .dsov-liveDot{background:var(--dsw-alias-state-success-primary,#2ea36a)}
.dsov-live[data-state=summary] .dsov-liveLabel{color:var(--dsw-alias-label-secondary);font-weight:600}
.dsov-live[data-state=summary] .dsov-liveNow{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}
.dsov-section[data-live=true]::after{content:"";position:absolute;inset:-1px;border-radius:13px;border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary,#247bbf) 55%,transparent);opacity:0;pointer-events:none;animation:dsov-liveRim 2.6s ease-in-out infinite}
.dsov-section[data-live=true] .dsov-sectionIcon{animation:dsov-pulse 2s ease-in-out infinite}
.dsov-todoSpin{transform-origin:7.5px 7.5px;animation:dsov-spin 1.1s linear infinite}
.dsov-todoPulse{animation:dsov-pulse 1.4s ease-in-out infinite}
@media (prefers-reduced-motion: reduce){.dsov-todoSpin,.dsov-todoPulse,.dsov-step[data-enter=true],.dsov-row[data-enter=true],.dsov-section[data-intro],.dsov-turnStart{animation:none}.dsov-step[data-exit=true]{animation:none;opacity:0}.dsov-live::before,.dsov-liveDot,.dsov-liveBars i,.dsov-step[data-active=true],.dsov-step[data-active=true]::before,.dsov-step[data-active=true]::after,.dsov-steps[data-nudge],.dsov-step[data-hit=true],.dsov-step[data-hit=true] .dsov-todoIcon,.dsov-section[data-live=true]::after,.dsov-section[data-live=true] .dsov-sectionIcon{animation:none}.dsov-liveMeterFill{transition:none}}
.dsov-vikingMode{align-self:flex-start;margin-left:auto}
.dsov-seg{flex:none;display:inline-flex;gap:2px;padding:2px;border-radius:8px;background:var(--dsw-alias-bg-layer-2)}
.dsov-segBtn{border:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:18px;padding:0 8px;border-radius:6px;cursor:pointer;white-space:nowrap}
.dsov-segBtn:hover{color:var(--dsw-alias-label-primary)}
.dsov-segBtn[data-active=true]{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-weight:500;box-shadow:0 0 0 .5px var(--dsw-alias-border-l1)}
.dsov-refControls .dsov-seg{display:inline-flex;align-items:stretch;gap:0;padding:0;border:.5px solid var(--dsw-alias-border-l2);border-radius:10px;background:transparent;overflow:hidden}
.dsov-refControls .dsov-segBtn{height:19px;align-self:center;line-height:1;padding:0 9px;border:none;border-radius:0;background:transparent;color:var(--dsw-alias-label-secondary);font-size:10.5px}
.dsov-refControls .dsov-segBtn+.dsov-segBtn{border-left:.5px solid var(--dsw-alias-border-l2)}
.dsov-refControls .dsov-segBtn:hover{color:var(--dsw-alias-label-primary);background:color-mix(in srgb,var(--dsw-alias-label-primary) 6%,transparent)}
.dsov-refControls .dsov-segBtn[data-active=true]{color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,transparent);font-weight:500;box-shadow:none}
.dsov-refControls .dsov-segBtn[data-active=true]:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent)}
.dsov-vikingList{display:flex;flex-direction:column}
.dsov-vikingSize{font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.dsov-vikingSource{white-space:pre-wrap;overflow-wrap:anywhere;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l1);border-radius:8px;padding:10px 12px;margin:0}
.dsov-vikingFields{display:flex;flex-direction:column;gap:10px}
.dsov-vikingDesc{font-size:13px;line-height:1.65;color:var(--dsw-alias-label-primary);margin:0;overflow-wrap:anywhere}
.dsov-vikingField{display:flex;flex-direction:column;gap:5px}
.dsov-vikingFieldLabel{font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.dsov-vikingScenarios{margin:0;padding-left:18px;font-size:12.5px;line-height:1.7;color:var(--dsw-alias-label-primary)}
.dsov-vikingTags{display:flex;flex-wrap:wrap;gap:5px}
.dsov-tag{font-size:11px;line-height:19px;padding:0 8px;border-radius:999px;color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent);border:.5px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 30%,transparent)}
.dsov-vikingFieldValue{font-size:12.5px;line-height:1.6;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.dsov-vikingSource{display:flex;flex-direction:column;gap:2px}
.dsov-vikingSourceLink{font-size:12.5px;line-height:1.6;color:var(--dsw-alias-brand-primary);text-decoration:none;overflow-wrap:anywhere}
.dsov-vikingSourceLink:hover{text-decoration:underline}
.dsov-vikingError{display:flex;flex-direction:column;align-items:flex-start;gap:8px;font-size:13px;color:var(--dsw-alias-state-error-primary)}
.dsov-vikingErrorDetail{font-size:12px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.dsov-md{font-size:13.5px;line-height:1.65;color:var(--dsw-alias-label-primary);display:flex;flex-direction:column;gap:2px}
.dsov-md-h{font-size:14px;font-weight:600;margin:14px 0 4px;color:var(--dsw-alias-label-primary)}
.dsov-md p{margin:4px 0}
.dsov-md-list{margin:4px 0;padding-left:20px}
.dsov-md-fileLink{color:var(--dsw-alias-link,var(--dsw-alias-brand-primary));cursor:pointer;text-decoration:none;border-bottom:.5px dotted currentColor}
.dsov-md-code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;background:var(--dsw-alias-bg-layer-2);border-radius:4px;padding:1px 4px}
.dsov-md-pre{background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l1);border-radius:8px;padding:10px 12px;overflow-x:auto;margin:6px 0}
.dsov-md-pre code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.5;background:none;padding:0}
.dsov-md-quote{border-left:2px solid var(--dsw-alias-border-l2);padding-left:10px;color:var(--dsw-alias-label-secondary);margin:6px 0}
.dsov-md-hr{border:none;border-top:.5px solid var(--dsw-alias-border-l2);margin:10px 0}
.dsov-md a{color:var(--dsw-alias-brand-primary);text-decoration:none}
.dsov-md a:hover{text-decoration:underline}
.dsov-ft-icon{--dsh-file-type-violet:rgb(139,118,246);color:var(--dsh-file-type-icon-color,var(--dsh-file-type-default-color))}
.dsov-ft-code{--dsh-file-type-default-color:var(--dsw-static-deepseek-500)}
.dsov-ft-excel{--dsh-file-type-default-color:var(--dsw-static-green-500)}
.dsov-ft-folder{--dsh-file-type-default-color:var(--dsw-static-amber-400)}
.dsov-ft-html{--dsh-file-type-default-color:var(--dsw-static-deepseek-500)}
.dsov-ft-image{--dsh-file-type-default-color:var(--dsh-file-type-violet)}
.dsov-ft-markdown{--dsh-file-type-default-color:var(--dsw-static-deepseek-500)}
.dsov-ft-other{--dsh-file-type-default-color:var(--dsw-static-neutral-bluish-300)}
.dsov-ft-pdf{--dsh-file-type-default-color:var(--dsw-static-red-600)}
.dsov-ft-ppt{--dsh-file-type-default-color:var(--dsw-static-amber-500)}
.dsov-ft-video{--dsh-file-type-default-color:var(--dsh-file-type-violet)}
.dsov-ft-word{--dsh-file-type-default-color:var(--dsw-static-deepseek-450)}
.dsov-planActionWrap{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}
.dsov-planActionHost{display:flex;align-items:center;gap:6px;min-width:0}
.dsov-planAction{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px;border-radius:8px;border:.5px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;cursor:pointer}
.dsov-planAction:hover{background:var(--dsw-alias-bg-layer-2)}
.dsov-planActionError{font-size:11.5px;color:var(--dsw-alias-state-error-primary)}
.dsov-planRow{position:relative;display:flex;align-items:center;margin:0 -8px}
.dsov-planRow .dsov-row{flex:1;min-width:0;margin:0}
.dsov-planRowAction{position:absolute;right:0;top:50%;transform:translateY(-50%);width:26px;height:26px;border-radius:7px;border:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-secondary);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;opacity:0;transition:opacity .12s ease;z-index:1}
.dsov-planRow:hover .dsov-planRowAction,.dsov-planRow:focus-within .dsov-planRowAction{opacity:1}
.dsov-planRow:hover .dsov-rowTail{visibility:hidden}
.dsov-planWb{box-sizing:border-box;height:100%;min-height:0;overflow:hidden;padding:0 16px;display:flex;flex-direction:column;font-size:13px}
.dsov-planWbHead{flex:none;display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:14px 0 10px;border-bottom:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.dsov-planWbTitle{font-size:13.5px;font-weight:600;color:var(--dsw-alias-label-primary);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
.dsov-planWbState{font-size:11px;line-height:18px;padding:0 7px;border-radius:999px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);white-space:nowrap;flex:none}
.dsov-planWbState[data-tone=live]{color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent)}
.dsov-planWbModes{display:inline-flex;flex:none;padding:2px;gap:2px;border-radius:8px;background:var(--dsw-alias-bg-layer-2)}
.dsov-planWbMode{border:none;background:transparent;cursor:pointer;font:inherit;font-size:12px;line-height:20px;padding:0 9px;border-radius:6px;color:var(--dsw-alias-label-secondary)}
.dsov-planWbMode[data-active=true]{background:var(--dsw-alias-bg-layer-1,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-primary);font-weight:600}
.dsov-planWbBody{flex:1;min-height:0;overflow-y:auto;scrollbar-gutter:stable;padding:2px 0 12px}
.dsov-planWbSections{display:flex;flex-direction:column;gap:2px;padding:6px 0 10px}
.dsov-planWbSection{position:relative;padding:4px 30px 4px 0;border-radius:8px}
.dsov-planWbSection:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 4%,transparent)}
.dsov-planWbSectionBody{min-width:0;overflow-wrap:anywhere}
.dsov-planWbWhole{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-secondary);border-bottom:.5px dashed var(--dsw-alias-border-l2);padding-bottom:2px;margin:2px 0 6px}
.dsov-planWbAdd{position:absolute;top:6px;right:2px;width:22px;height:22px;border-radius:6px;border:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1,transparent);color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:14px;line-height:1;display:inline-flex;align-items:center;justify-content:center;opacity:0;transition:opacity .12s ease}
.dsov-planWbSection:hover .dsov-planWbAdd,.dsov-planWbSection:focus-within .dsov-planWbAdd{opacity:1}
.dsov-planWbNote{margin:6px 0 4px 12px;padding:6px 10px;border-left:2px solid var(--dsw-alias-brand-primary);border-radius:0 8px 8px 0;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 6%,transparent)}
.dsov-planWbNoteHead{display:flex;align-items:flex-start;gap:6px}
.dsov-planWbNoteQuote{flex:1;min-width:0;font-size:11.5px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsov-planWbNoteDel{flex:none;border:none;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:13px;line-height:16px;padding:0 2px;border-radius:4px}
.dsov-planWbNoteDel:hover{color:var(--dsw-alias-state-error-primary);background:var(--dsw-alias-bg-layer-2)}
.dsov-planWbNoteText{font-size:12.5px;line-height:1.55;color:var(--dsw-alias-label-primary);white-space:pre-wrap;overflow-wrap:anywhere;margin-top:2px}
.dsov-planWbEditor{margin:6px 0 6px 12px;display:flex;flex-direction:column;gap:6px}
.dsov-planWbTextarea,.dsov-planWbEditText{width:100%;box-sizing:border-box;resize:vertical;border:.5px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1,transparent);color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;line-height:1.55;padding:7px 9px;outline:none}
.dsov-planWbTextarea:focus,.dsov-planWbEditText:focus{border-color:var(--dsw-alias-brand-primary)}
.dsov-planWbEdit{display:flex;flex-direction:column;gap:8px;padding:8px 0}
.dsov-planWbEditText{min-height:52vh;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px}
.dsov-planWbEditorFoot{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dsov-planWbHint{flex:1;min-width:120px;font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.dsov-planWbPrimary{flex:none;border:none;border-radius:8px;padding:0 12px;height:28px;font:inherit;font-size:12.5px;cursor:pointer;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-onbrand,#fff)}
.dsov-planWbPrimary:disabled{opacity:.5;cursor:default}
.dsov-planWbGhost{flex:none;border:.5px solid var(--dsw-alias-border-l1);border-radius:8px;padding:0 10px;height:28px;font:inherit;font-size:12.5px;cursor:pointer;background:transparent;color:var(--dsw-alias-label-secondary)}
.dsov-planWbGhost:disabled{opacity:.5;cursor:default}
.dsov-planWbFoot{flex:none;display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 0 14px;border-top:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.dsov-planWbCount{font-size:12px;color:var(--dsw-alias-label-secondary);flex:none}
.dsov-planWbErr{flex:1;min-width:120px;font-size:12px;color:var(--dsw-alias-state-error-primary);overflow-wrap:anywhere}
.dsov-planWbNotice{flex:1;min-width:120px;font-size:12px;color:var(--dsw-alias-state-success-primary)}
.dsov-planWbUnavailable{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;align-items:flex-start;gap:10px;font-size:13px;color:var(--dsw-alias-label-secondary);padding:14px 2px}
`;

    /* ------------------------------------------------------------------ */
    /* Plan workbench (extractable)                                        */
    /*                                                                    */
    /* Review-card annotation + revision for plan-mode plans. This whole  */
    /* region reaches the rest of the module only through planTitleOf,     */
    /* rememberContextPreview / readContextPreview, MarkdownBody,          */
    /* ChatMarkdown, insertIntoComposer, openNativePlan and translate, so  */
    /* it can be lifted into its own plugin without touching anything      */
    /* else. DocumentWorkbench (render/annotate/rewrite) stays free of     */
    /* plan-mode knowledge; the delivery helpers below are the plan half.  */
    /* ------------------------------------------------------------------ */

    const PLAN_TAB_ID = "dsh-conversation-overview/plan";
    const PLAN_TAB_KIND = "overview-plan";
    const PLAN_REVIEW_ACTION_ID = "dsh-conversation-overview/plan-review";
    const PLAN_ADDRESS_PREFIX = "dsh-resource://overview-plan/";
    const PLAN_WB_REF_PREFIX = "planwb|";
    /* a resource address no protocol claims: the body then keeps to its snapshot */
    const PLAN_NO_RESOURCE = "sidebar://no-plan-resource";
    const PLAN_ANNOTATION_STORE_KEY = "dsh.conversationOverview.planAnnotations.v1";
    const PLAN_ANNOTATION_STORE_VERSION = 1;
    const PLAN_ANNOTATION_PLANS_LIMIT = 40;
    const PLAN_ANNOTATION_PER_PLAN_LIMIT = 50;
    const PLAN_COMMENT_LIMIT = 4000;
    const PLAN_EDIT_TEXT_LIMIT = 40000;
    const PLAN_SECTION_QUOTE_LIMIT = 200;
    /* sectionIndex used by an opinion on the whole plan */
    const PLAN_WHOLE = -1;

    /** Resource address of one logged plan; mirrors the plan plugin's own scheme. */
    function planResourceAddress(sessionId, callId) {
      if (typeof sessionId !== "string" || sessionId === "" || typeof callId !== "string" || callId === "") return undefined;
      let segments;
      try {
        const sessions = runtime && runtime.ctx ? runtime.ctx.sessions : undefined;
        const child = sessions !== undefined && sessions !== null && typeof sessions.subagentAddress === "function" ? sessions.subagentAddress(sessionId) : undefined;
        segments = child === undefined || child === null ? [sessionId, callId] : ["subagent", child.parentSessionId, child.childSessionId, child.mode, callId];
      } catch {
        segments = [sessionId, callId]; /* uninjected ctx access throws; plain sessions are the common case */
      }
      return `dsh-resource://plan/${segments.map(encodeURIComponent).join("/")}`;
    }

    /* ---------------------------------------------------------------- */
    /* Identity + address                                               */
    /* ---------------------------------------------------------------- */

    /** Stable per-plan identity: the logged call id wins, then the review request, then the snapshot. */
    function planWorkbenchIdentity(callId, requestKey, previewKey) {
      if (typeof callId === "string" && callId !== "") return `call:${callId}`;
      if (typeof requestKey === "string" && requestKey !== "") return `review:${requestKey}`;
      if (typeof previewKey === "string" && previewKey !== "") return `artifact:${previewKey}`;
      return undefined;
    }

    function planWorkbenchKey(sessionId, identity) {
      return `${sessionId}|${PLAN_WB_REF_PREFIX}${identity}`;
    }

    function parsePlanWorkbenchKey(key) {
      if (typeof key !== "string") return undefined;
      const separator = key.indexOf("|");
      if (separator <= 0) return undefined;
      const sessionId = key.slice(0, separator);
      const rest = key.slice(separator + 1);
      if (!rest.startsWith(PLAN_WB_REF_PREFIX)) return undefined;
      const identity = rest.slice(PLAN_WB_REF_PREFIX.length);
      const colon = identity.indexOf(":");
      if (colon <= 0) return undefined;
      const kind = identity.slice(0, colon);
      const id = identity.slice(colon + 1);
      if (id === "" || (kind !== "call" && kind !== "review" && kind !== "artifact")) return undefined;
      return { sessionId, kind, id };
    }

    function planWorkbenchAddress(key) {
      return `${PLAN_ADDRESS_PREFIX}${encodeURIComponent(key)}`;
    }

    function parsePlanWorkbenchAddress(address) {
      if (typeof address !== "string" || !address.startsWith(PLAN_ADDRESS_PREFIX)) return undefined;
      try {
        const key = decodeURIComponent(address.slice(PLAN_ADDRESS_PREFIX.length));
        return key === "" ? undefined : key;
      } catch {
        return undefined;
      }
    }

    /* ---------------------------------------------------------------- */
    /* Sectioning                                                       */
    /* ---------------------------------------------------------------- */

    /** Split a plan into heading-anchored sections; fences never open a section. */
    function planSections(text) {
      const source = typeof text === "string" ? text : "";
      const lines = source.split("\n");
      const sections = [];
      let start = 0;
      let level = 0;
      let heading = "";
      let fence = null;
      const push = (endLine) => {
        const body = lines.slice(start, endLine + 1).join("\n").replace(/^\s*\n+/, "").replace(/\n+\s*$/, "");
        if (body.trim() === "") return;
        const section = { index: sections.length, level, heading, startLine: start, endLine };
        section.text = body;
        section.quote = planSectionQuote(section);
        sections.push(section);
      };
      for (let index = 0; index < lines.length; index += 1) {
        const trimmed = lines[index].trim();
        if (fence !== null) {
          if (trimmed.startsWith(fence)) fence = null;
          continue;
        }
        if (trimmed.startsWith("```") || trimmed.startsWith("~~~")) {
          fence = trimmed.slice(0, 3);
          continue;
        }
        const match = /^(#{1,6})[ \t]+(.*)$/.exec(trimmed);
        if (match === null) continue;
        push(index - 1);
        start = index;
        level = match[1].length;
        heading = match[2].replace(/[#*`]/g, "").trim().slice(0, 120);
      }
      push(lines.length - 1);
      return sections;
    }

    /** First body line of a section, collapsed for the feedback message and note cards. */
    function planSectionQuote(section) {
      if (!isRecord(section)) return "";
      const heading = typeof section.heading === "string" ? section.heading : "";
      const lines = (typeof section.text === "string" ? section.text : "").split("\n");
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed === "" || /^#{1,6}[ \t]+/.test(trimmed)) continue;
        return trimmed.replace(/\s+/g, " ").slice(0, PLAN_SECTION_QUOTE_LIMIT);
      }
      return heading.slice(0, PLAN_SECTION_QUOTE_LIMIT);
    }

    /* ---------------------------------------------------------------- */
    /* Annotation storage (browser-local)                               */
    /* ---------------------------------------------------------------- */

    function emptyPlanBook() {
      return { annotations: [], edited: "" };
    }

    function sanitizePlanBook(value) {
      const source = isRecord(value) ? value : {};
      const raw = Array.isArray(source.annotations) ? source.annotations : [];
      const annotations = [];
      for (const item of raw) {
        if (annotations.length >= PLAN_ANNOTATION_PER_PLAN_LIMIT) break;
        if (!isRecord(item)) continue;
        const comment = typeof item.comment === "string" ? item.comment.trim().slice(0, PLAN_COMMENT_LIMIT) : "";
        if (comment === "") continue;
        annotations.push({
          id: typeof item.id === "string" && item.id !== "" ? item.id : `a${annotations.length}`,
          sectionIndex: Number.isSafeInteger(item.sectionIndex) ? item.sectionIndex : PLAN_WHOLE,
          heading: typeof item.heading === "string" ? item.heading.slice(0, 120) : "",
          quote: typeof item.quote === "string" ? item.quote.slice(0, PLAN_SECTION_QUOTE_LIMIT) : "",
          comment,
          createdAt: typeof item.createdAt === "number" ? item.createdAt : 0,
        });
      }
      const edited = typeof source.edited === "string" ? source.edited.slice(0, PLAN_EDIT_TEXT_LIMIT) : "";
      return { annotations, edited };
    }

    function readPlanAnnotationStore() {
      try {
        const raw = window.localStorage.getItem(PLAN_ANNOTATION_STORE_KEY);
        const parsed = typeof raw === "string" ? JSON.parse(raw) : null;
        if (!isRecord(parsed) || !isRecord(parsed.byPlan)) return { version: PLAN_ANNOTATION_STORE_VERSION, byPlan: {} };
        return { version: PLAN_ANNOTATION_STORE_VERSION, byPlan: parsed.byPlan };
      } catch {
        return { version: PLAN_ANNOTATION_STORE_VERSION, byPlan: {} };
      }
    }

    function readPlanBook(key) {
      if (typeof key !== "string" || key === "") return emptyPlanBook();
      return sanitizePlanBook(readPlanAnnotationStore().byPlan[key]);
    }

    function writePlanBook(key, book) {
      if (typeof key !== "string" || key === "") return;
      try {
        const store = readPlanAnnotationStore();
        const next = sanitizePlanBook(book);
        if (next.annotations.length === 0 && next.edited === "") delete store.byPlan[key];
        else store.byPlan[key] = { ...next, updatedAt: Date.now() };
        const keys = Object.keys(store.byPlan);
        if (keys.length > PLAN_ANNOTATION_PLANS_LIMIT) {
          keys.sort((a, b) => (Number(store.byPlan[a].updatedAt) || 0) - (Number(store.byPlan[b].updatedAt) || 0));
          for (const stale of keys.slice(0, keys.length - PLAN_ANNOTATION_PLANS_LIMIT)) delete store.byPlan[stale];
        }
        window.localStorage.setItem(PLAN_ANNOTATION_STORE_KEY, JSON.stringify({ version: PLAN_ANNOTATION_STORE_VERSION, byPlan: store.byPlan }));
      } catch {
        /* storage full or unavailable: the in-memory book still serves this tab */
      }
    }

    /* ---------------------------------------------------------------- */
    /* Feedback + delivery                                              */
    /* ---------------------------------------------------------------- */

    /** Structured revision request, or null when there is nothing to send. */
    function buildPlanFeedback(data, translator) {
      const t = typeof translator === "function" ? translator : translate;
      const record = isRecord(data) ? data : {};
      const annotations = Array.isArray(record.annotations) ? record.annotations : [];
      const edited = typeof record.edited === "string" ? record.edited.trim() : "";
      if (annotations.length === 0 && edited === "") return null;
      const title = typeof record.title === "string" && record.title !== "" ? record.title : t("planWorkbench.untitled");
      const ordered = annotations.slice().sort((a, b) => {
        const left = a.sectionIndex === PLAN_WHOLE ? -1 : a.sectionIndex;
        const right = b.sectionIndex === PLAN_WHOLE ? -1 : b.sectionIndex;
        return left - right;
      });
      const lines = [t("planWorkbench.feedbackIntro", { title })];
      ordered.forEach((annotation, index) => {
        const heading = typeof annotation.heading === "string" && annotation.heading !== "" ? annotation.heading : t("planWorkbench.whole");
        lines.push("");
        lines.push(t("planWorkbench.feedbackHead", { n: index + 1, heading }));
        if (typeof annotation.quote === "string" && annotation.quote !== "") lines.push(t("planWorkbench.feedbackQuote", { quote: annotation.quote }));
        lines.push(t("planWorkbench.feedbackComment", { comment: annotation.comment }));
      });
      if (edited !== "") {
        lines.push("");
        lines.push(t("planWorkbench.feedbackEdit"));
        lines.push("");
        lines.push(edited);
      }
      lines.push("");
      lines.push(t("planWorkbench.feedbackOutro"));
      return lines.join("\n");
    }

    /** The live plan-review interaction this workbench may answer, or null. */
    function findLivePlanReview(pending, key, text) {
      if (!isRecord(pending) || pending.kind !== "plan-review" || typeof pending.answer !== "function") return null;
      try {
        const snapshot = typeof pending.snapshot === "function" ? pending.snapshot() : null;
        if (isRecord(snapshot) && snapshot.channel === "none") return null;
      } catch {
        /* snapshot is best-effort; answer() reports the real channel */
      }
      const questions = Array.isArray(pending.questions) ? pending.questions : [];
      const question = questions.find((item) => isRecord(item) && typeof item.id === "string" && item.id !== "");
      if (question === undefined) return null;
      const intent = isRecord(question.intent) ? question.intent : null;
      const callId = intent !== null && intent.kind === "plan-review" && typeof intent.callId === "string" && intent.callId !== "" ? intent.callId : undefined;
      const identity = parsePlanWorkbenchKey(key);
      if (callId !== undefined && identity !== undefined && identity.kind === "call") {
        return callId === identity.id ? { interaction: pending, reviewId: question.id } : null;
      }
      /* no call id on either side (or a snapshot identity): fall back to the plan text */
      const detail = typeof question.detail === "string" ? question.detail : "";
      if (detail === "" || text === "") return null;
      const same = detail === text || (text.length >= 200 && detail.startsWith(text.slice(0, Math.min(text.length, 2000))));
      return same ? { interaction: pending, reviewId: question.id } : null;
    }

    /** Where the feedback can go: the live review, the composer draft, or the clipboard. */
    function planDelivery(options) {
      const record = isRecord(options) ? options : {};
      if (record.live !== null && record.live !== undefined) return "review";
      if (record.hasInputActions === true) return "draft";
      return "copy";
    }

    function planErrorMessage(cause) {
      if (cause instanceof Error && cause.message !== "") return cause.message;
      return typeof cause === "string" && cause !== "" ? cause : translate("planWorkbench.failed");
    }

    function useSessionPendingInteraction(sessionId) {
      const source = readSessionStatusSource();
      const subscribe = React.useCallback(
        (onChange) => (source !== undefined && typeof source.subscribe === "function" ? source.subscribe(onChange) : () => {}),
        [source]
      );
      const read = React.useCallback(() => {
        if (source === undefined || typeof source.getSnapshot !== "function" || typeof sessionId !== "string") return undefined;
        try {
          const snapshot = source.getSnapshot();
          const status = snapshot !== null && snapshot !== undefined && typeof snapshot.get === "function" ? snapshot.get(sessionId) : undefined;
          return status !== null && status !== undefined ? status.pendingInteraction : undefined;
        } catch {
          return undefined;
        }
      }, [source, sessionId]);
      return React.useSyncExternalStore(subscribe, read);
    }

    /* ---------------------------------------------------------------- */
    /* Open entry                                                       */
    /* ---------------------------------------------------------------- */

    /** Capture the plan snapshot and open its workbench tab; false when no sidebar can hold it. */
    function openPlanWorkbench(payload) {
      const record = isRecord(payload) ? payload : {};
      const sessionId = typeof record.sessionId === "string" && record.sessionId !== "" ? record.sessionId : undefined;
      if (sessionId === undefined) return false;
      const identity = planWorkbenchIdentity(record.callId, record.requestKey, record.previewKey);
      if (identity === undefined) return false;
      const markdown = typeof record.markdown === "string" ? record.markdown : "";
      const title = typeof record.title === "string" && record.title !== "" ? record.title : planTitleOf(markdown);
      const stored = rememberContextPreview(sessionId, `${PLAN_WB_REF_PREFIX}${identity}`, title, markdown, "plan");
      const key = typeof stored === "string" && stored !== "" ? stored : planWorkbenchKey(sessionId, identity);
      const sidebar = contextSidebar();
      if (sidebar === null) return false;
      try {
        sidebar.openResource(planWorkbenchAddress(key));
        return true;
      } catch {
        return false;
      }
    }

    /** Leave the workbench once its review feedback has landed: replace this tab with
        the overview page so the approval tab closes and the column returns to 概览.
        Falls back to closing alone, and reports whether anything happened so the
        caller can keep the inline notice when no tab surface can act. */
    function finishPlanReviewTab(tab) {
      const actions = isRecord(tab) && isRecord(tab.actions) ? tab.actions : null;
      if (actions === null) return false;
      try {
        if (typeof actions.openTab === "function") {
          actions.openTab(TAB_KIND, { replaceTab: true });
          return true;
        }
      } catch {
        /* the overview page type is not registered in this placement: close instead */
      }
      try {
        if (typeof actions.close === "function") {
          actions.close();
          return true;
        }
      } catch {
        /* nothing left to act on */
      }
      return false;
    }

    /** The review card's footer button row, found without knowing the host's hashed
        CSS-module prefix. The card root carries `data-plan-review-key`. */
    function planReviewFooterActions(card) {
      if (card === null || typeof card !== "object") return null;
      if (typeof card.querySelector === "function") {
        const direct = card.querySelector('[class*="_footer"] [class*="_actions"]');
        if (direct !== null && direct !== undefined) return direct;
      }
      const groups = typeof card.querySelectorAll === "function" ? card.querySelectorAll('[class*="_actions"]') : null;
      if (groups !== null && typeof groups[Symbol.iterator] === "function") {
        for (const group of groups) {
          const buttons = typeof group.querySelectorAll === "function" ? group.querySelectorAll("button") : null;
          if (buttons !== null && buttons !== undefined && typeof buttons.length === "number" && buttons.length >= 2) return group;
        }
      }
      return null;
    }

    /** Review-card action: a pill in the shipped plan-review footer row. The slot seat
        itself is the warning strip's preview-actions area, so the pill is portalled into
        the card footer to sit beside 「要求修改」/「同意执行」 with the host's own button
        styling (falls back to the strip pill when that footer cannot be located). */
    function PlanReviewAnnotateAction(props) {
      const t = typeof props.t === "function" ? props.t : translate;
      const review = isRecord(props.review) ? props.review : null;
      const requestKey = typeof props.requestKey === "string" ? props.requestKey : "";
      const [failed, setFailed] = React.useState(false);
      /* false = render in the slot seat (first paint and no-DOM fallback) */
      const [mount, setMount] = React.useState(false);
      const useIsoLayoutEffect = typeof React.useLayoutEffect === "function" ? React.useLayoutEffect : React.useEffect;
      const open = () => {
        const ok = openPlanWorkbench({
          sessionId: props.sessionId,
          callId: review !== null && typeof review.callId === "string" ? review.callId : undefined,
          requestKey: props.requestKey,
          title: review !== null ? planTitleOf(review.plan) : "",
          markdown: review !== null && typeof review.plan === "string" ? review.plan : "",
        });
        setFailed(ok !== true);
      };
      useIsoLayoutEffect(() => {
        if (createPortal === null || requestKey === "" || typeof document === "undefined" || !document.body || typeof document.querySelectorAll !== "function") {
          return undefined;
        }
        let card = null;
        for (const node of document.querySelectorAll("[data-plan-review-key]")) {
          if (node.getAttribute("data-plan-review-key") === requestKey) {
            card = node;
            break;
          }
        }
        if (card === null) return undefined;
        const actions = planReviewFooterActions(card);
        if (actions === null || typeof actions.insertBefore !== "function") return undefined;
        const host = document.createElement("div");
        host.className = "dsov-planActionHost";
        try {
          actions.insertBefore(host, actions.lastElementChild);
        } catch {
          return undefined;
        }
        setMount(host);
        return () => {
          if (typeof host.remove === "function") host.remove();
          else if (host.parentNode !== null) host.parentNode.removeChild(host);
        };
      }, [requestKey]);
      const pill =
        primitives !== null && primitives.Button !== undefined && primitives.Button !== null
          ? h(
              primitives.Button,
              { type: "button", variant: "outline", icon: h(IconPlan, { size: 14 }), title: t("planWorkbench.actionHint"), onClick: open },
              t("planWorkbench.action")
            )
          : h(
              "button",
              { type: "button", className: "dsov-planAction", onClick: open, title: t("planWorkbench.actionHint") },
              h(IconPlan, { size: 14 }),
              h("span", null, t("planWorkbench.action"))
            );
      const wrap = h(
        "span",
        { className: "dsov-planActionWrap", "data-in-footer": mount === false ? undefined : "true" },
        pill,
        failed ? h("span", { className: "dsov-planActionError" }, t("planWorkbench.openFailed")) : null
      );
      return mount === false ? wrap : createPortal(wrap, mount);
    }

    /** Row menu beside one overview plan artifact. */
    function PlanRowMenu({ menu, t, onClose }) {
      const clamp = (value, max) => Math.max(8, Math.min(value, max));
      const style = {
        left: `${clamp(menu.x, (typeof window !== "undefined" ? window.innerWidth : 1200) - 220)}px`,
        top: `${clamp(menu.y, (typeof window !== "undefined" ? window.innerHeight : 800) - 170)}px`,
      };
      const artifact = isRecord(menu.artifact) ? menu.artifact : {};
      const run = (action) => {
        try {
          action();
        } finally {
          onClose();
        }
      };
      const entry = typeof artifact.previewKey === "string" && artifact.previewKey !== "" ? readContextPreview(artifact.previewKey) : null;
      return h(
        "div",
        { className: "dsov-fileMenu", style, onMouseDown: (event) => event.stopPropagation(), onContextMenu: (event) => event.preventDefault() },
        h(
          "button",
          {
            type: "button",
            className: "dsov-fileMenuItem",
            onClick: () =>
              run(() =>
                openPlanWorkbench({
                  sessionId: menu.sessionId,
                  callId: artifact.planCallId,
                  previewKey: artifact.previewKey,
                  title: artifact.planTitle,
                  markdown: entry !== null ? entry.text : "",
                })
              ),
          },
          t("planWorkbench.menuAnnotate")
        ),
        h("div", { className: "dsov-fileMenuSep" }),
        h(
          "button",
          {
            type: "button",
            className: "dsov-fileMenuItem",
            disabled: entry === null,
            onClick: () =>
              run(() => {
                if (entry === null) return;
                const result = insertIntoComposer(entry.text);
                void result;
              }),
          },
          t("planWorkbench.menuCopy")
        ),
        h(
          "button",
          { type: "button", className: "dsov-fileMenuItem", onClick: () => run(() => openNativePlan(menu.sessionId, artifact.planCallId)) },
          t("planWorkbench.openOriginal")
        )
      );
    }

    /* ---------------------------------------------------------------- */
    /* Workbench tab body                                               */
    /* ---------------------------------------------------------------- */

    function PlanWorkbenchBody(props) {
      const t = typeof props.t === "function" ? props.t : translate;
      const info = typeof props.useTabInfo === "function" ? props.useTabInfo() : null;
      const address = info !== null && isRecord(info.tab) ? info.tab.contentId : undefined;
      const key = parsePlanWorkbenchAddress(address);
      const identity = key === undefined ? undefined : parsePlanWorkbenchKey(key);
      const snapshot = key === undefined ? null : readContextPreview(key);
      const callId = identity !== undefined && identity.kind === "call" ? identity.id : undefined;
      const resourceAddress = identity !== undefined && callId !== undefined ? planResourceAddress(identity.sessionId, callId) : PLAN_NO_RESOURCE;
      const resource = typeof props.useResource === "function" ? props.useResource(resourceAddress) : null;
      const resourceValue = isRecord(resource) && resource.status === "live" && isRecord(resource.value) ? resource.value : null;
      const text = resourceValue !== null && typeof resourceValue.markdown === "string" ? resourceValue.markdown : snapshot !== null ? snapshot.text : "";
      const title =
        resourceValue !== null && typeof resourceValue.title === "string" && resourceValue.title !== ""
          ? resourceValue.title
          : snapshot !== null
            ? snapshot.title
            : t("planWorkbench.tabTitle");
      const foreign =
        identity !== undefined && typeof props.sessionId === "string" && props.sessionId !== "" && identity.sessionId !== props.sessionId;
      const pending = useSessionPendingInteraction(identity === undefined ? undefined : identity.sessionId);
      const live = findLivePlanReview(pending, key === undefined ? "" : key, text);
      const hasInputActions = isRecord(props.inputActions) && typeof props.inputActions.setDraft === "function";
      const delivery = planDelivery({ live, hasInputActions });

      const [mode, setMode] = React.useState("annotate");
      const [book, setBook] = React.useState(() => (key === undefined ? emptyPlanBook() : readPlanBook(key)));
      const [draftEdit, setDraftEdit] = React.useState(null);
      const [editingAt, setEditingAt] = React.useState(null);
      const [commentDraft, setCommentDraft] = React.useState("");
      const [busy, setBusy] = React.useState(false);
      const [error, setError] = React.useState(null);
      const [notice, setNotice] = React.useState(null);

      React.useEffect(() => {
        setBook(key === undefined ? emptyPlanBook() : readPlanBook(key));
        setDraftEdit(null);
        setEditingAt(null);
        setCommentDraft("");
        setBusy(false);
        setError(null);
        setNotice(null);
      }, [key]);

      const sections = React.useMemo(() => planSections(text), [text]);
      const editedValue = draftEdit !== null ? draftEdit : book.edited !== "" ? book.edited : text;
      const editedText = draftEdit !== null ? draftEdit : book.edited;
      const annotationCount = book.annotations.length;
      const saveBook = (next) => {
        const clean = sanitizePlanBook(next);
        setBook(clean);
        if (key !== undefined) writePlanBook(key, clean);
      };

      const openOriginal = () => {
        if (identity === undefined || identity.kind !== "call") return false;
        return openNativePlan(identity.sessionId, identity.id);
      };

      const markdownOf = (value) => (ChatMarkdown !== null ? h(ChatMarkdown, { text: value, labels: chatMarkdownLabels(t) }) : h(MarkdownBody, { text: value }));

      const addAnnotation = (sectionIndex, heading, quote) => {
        const comment = commentDraft.trim();
        if (comment === "") return;
        const item = {
          id: `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
          sectionIndex,
          heading,
          quote,
          comment,
          createdAt: Date.now(),
        };
        saveBook({ annotations: [...book.annotations, item], edited: book.edited });
        setCommentDraft("");
        setEditingAt(null);
        setError(null);
        setNotice(null);
      };

      const removeAnnotation = (id) => {
        saveBook({ annotations: book.annotations.filter((item) => item.id !== id), edited: book.edited });
      };

      const submit = () => {
        const feedback = buildPlanFeedback({ title, annotations: book.annotations, edited: editedText }, t);
        if (feedback === null) {
          setError(t("planWorkbench.empty"));
          return;
        }
        setError(null);
        setNotice(null);
        if (live !== null) {
          setBusy(true);
          let answer;
          try {
            answer = live.interaction.answer({ answers: [{ id: live.reviewId, selected: [], custom: feedback }] });
          } catch (cause) {
            setBusy(false);
            setError(planErrorMessage(cause));
            return;
          }
          Promise.resolve(answer).then(
            () => {
              setBusy(false);
              /* the feedback reached the live review: retire the approval tab and land
                 back on the overview instead of leaving the stale plan on screen */
              const tab = info !== null && isRecord(info.tab) ? info.tab : null;
              if (!finishPlanReviewTab(tab)) setNotice(t("planWorkbench.submitted"));
            },
            (cause) => {
              setBusy(false);
              setError(planErrorMessage(cause));
            }
          );
          return;
        }
        if (hasInputActions) {
          try {
            props.inputActions.setDraft(feedback);
            if (typeof props.inputActions.persistDraft === "function") props.inputActions.persistDraft();
            setNotice(t("planWorkbench.drafted"));
          } catch (cause) {
            setError(planErrorMessage(cause));
          }
          return;
        }
        const result = insertIntoComposer(feedback);
        if (result === "failed") setError(t("planWorkbench.copyFailed"));
        else setNotice(result === "copied" ? t("planWorkbench.copied") : t("planWorkbench.drafted"));
      };

      const copyFeedback = () => {
        const feedback = buildPlanFeedback({ title, annotations: book.annotations, edited: editedText }, t);
        if (feedback === null) {
          setError(t("planWorkbench.empty"));
          return;
        }
        setError(null);
        try {
          if (typeof navigator !== "undefined" && navigator.clipboard !== undefined && typeof navigator.clipboard.writeText === "function") {
            navigator.clipboard.writeText(feedback).then(
              () => setNotice(t("planWorkbench.copied")),
              () => setError(t("planWorkbench.copyFailed"))
            );
            return;
          }
        } catch {
          /* fall through to the error notice */
        }
        setError(t("planWorkbench.copyFailed"));
      };

      if (key === undefined || identity === undefined || text === "") {
        return h(
          "div",
          { className: "dsov-planWb" },
          h("div", { className: "dsov-planWbHead" }, h("span", { className: "dsov-planWbTitle" }, title)),
          h(
            "div",
            { className: "dsov-planWbUnavailable" },
            h("span", null, t("planWorkbench.unavailable")),
            identity !== undefined && identity.kind === "call"
              ? h("button", { type: "button", className: "dsov-headAction", onClick: openOriginal }, h(IconPlan, { size: 13 }), t("planWorkbench.openOriginal"))
              : null
          )
        );
      }

      const label = (section) => (section.heading !== "" ? section.heading : t("planWorkbench.preface")) || t("planWorkbench.whole");

      const noteCards = (sectionIndex) =>
        book.annotations
          .filter((item) => item.sectionIndex === sectionIndex)
          .map((item) =>
            h(
              "div",
              { className: "dsov-planWbNote", key: item.id },
              h(
                "div",
                { className: "dsov-planWbNoteHead" },
                h("span", { className: "dsov-planWbNoteQuote" }, item.quote !== "" ? item.quote : item.heading !== "" ? item.heading : t("planWorkbench.whole")),
                h(
                  "button",
                  { type: "button", className: "dsov-planWbNoteDel", title: t("planWorkbench.remove"), "aria-label": t("planWorkbench.remove"), onClick: () => removeAnnotation(item.id) },
                  "×"
                )
              ),
              h("div", { className: "dsov-planWbNoteText" }, item.comment)
            )
          );

      const editorFor = (sectionIndex, heading, quote) =>
        h(
          "div",
          { className: "dsov-planWbEditor" },
          h("textarea", {
            className: "dsov-planWbTextarea",
            rows: 3,
            value: commentDraft,
            placeholder: t("planWorkbench.commentPlaceholder"),
            "aria-label": t("planWorkbench.commentAria", { heading: heading !== "" ? heading : t("planWorkbench.whole") }),
            onChange: (event) => setCommentDraft(event.target.value),
            onKeyDown: (event) => {
              if (event.key === "Escape") {
                setEditingAt(null);
                setCommentDraft("");
              }
            },
          }),
          h(
            "div",
            { className: "dsov-planWbEditorFoot" },
            h("button", { type: "button", className: "dsov-planWbPrimary", disabled: commentDraft.trim() === "", onClick: () => addAnnotation(sectionIndex, heading, quote) }, t("planWorkbench.save")),
            h(
              "button",
              {
                type: "button",
                className: "dsov-planWbGhost",
                onClick: () => {
                  setEditingAt(null);
                  setCommentDraft("");
                },
              },
              t("planWorkbench.cancel")
            )
          )
        );

      const addButton = (sectionIndex, heading, quote) =>
        h(
          "button",
          {
            type: "button",
            className: "dsov-planWbAdd",
            title: t("planWorkbench.addHere"),
            "aria-label": t("planWorkbench.addAria", { heading: heading !== "" ? heading : t("planWorkbench.whole") }),
            onClick: () => {
              setEditingAt(editingAt === sectionIndex ? null : sectionIndex);
              setCommentDraft("");
            },
          },
          "+"
        );

      const wholeLabel = t("planWorkbench.whole");
      const sectionsNode = h(
        "div",
        { className: "dsov-planWbSections" },
        h(
          "section",
          { className: "dsov-planWbSection", "data-whole": "true" },
          h("div", { className: "dsov-planWbSectionBody" }, h("div", { className: "dsov-planWbWhole" }, wholeLabel)),
          addButton(PLAN_WHOLE, wholeLabel, ""),
          noteCards(PLAN_WHOLE),
          editingAt === PLAN_WHOLE ? editorFor(PLAN_WHOLE, wholeLabel, "") : null
        ),
        sections.map((section) =>
          h(
            "section",
            { className: "dsov-planWbSection", key: `s${section.index}`, "data-level": String(section.level) },
            h("div", { className: "dsov-planWbSectionBody" }, markdownOf(section.text)),
            addButton(section.index, section.heading, section.quote),
            noteCards(section.index),
            editingAt === section.index ? editorFor(section.index, section.heading, section.quote) : null
          )
        )
      );
      const annotateBody =
        ChatMarkdown !== null && ChatMarkdownProvider !== null
          ? h(ChatMarkdownProvider, {
              openFile: (path) => openDocLinkedFile(identity.sessionId, path),
              openExternalLink: openDocExternalLink,
              children: sectionsNode,
            })
          : sectionsNode;

      const editorBody = h(
        "div",
        { className: "dsov-planWbEdit" },
        h("textarea", {
          className: "dsov-planWbEditText",
          value: editedValue,
          readOnly: foreign,
          "aria-label": t("planWorkbench.editAria"),
          onChange: (event) => setDraftEdit(event.target.value),
        }),
        h(
          "div",
          { className: "dsov-planWbEditorFoot" },
          h("span", { className: "dsov-planWbHint" }, t("planWorkbench.editHint")),
          h(
            "button",
            {
              type: "button",
              className: "dsov-planWbGhost",
              disabled: book.edited === "",
              onClick: () => {
                setDraftEdit("");
                saveBook({ annotations: book.annotations, edited: "" });
              },
            },
            t("planWorkbench.revert")
          ),
          h(
            "button",
            {
              type: "button",
              className: "dsov-planWbPrimary",
              onClick: () => {
                saveBook({ annotations: book.annotations, edited: editedValue });
                setDraftEdit(null);
                setNotice(t("planWorkbench.editSaved"));
              },
            },
            t("planWorkbench.editSave")
          )
        )
      );

      const submitLabel =
        delivery === "review" ? t("planWorkbench.submitReview") : delivery === "draft" ? t("planWorkbench.submitDraft") : t("planWorkbench.submitComposer");
      const canSubmit = foreign !== true && busy !== true && (annotationCount > 0 || editedText !== "");

      return h(
        "div",
        { className: "dsov-planWb", "data-foreign": foreign === true ? "true" : "false" },
        h(
          "div",
          { className: "dsov-planWbHead" },
          h("span", { className: "dsov-planWbTitle", title }, title),
          h("span", { className: "dsov-planWbState", "data-tone": live !== null ? "live" : "quiet" }, live !== null ? t("planWorkbench.reviewPending") : t("planWorkbench.reviewClosed")),
          h(
            "div",
            { className: "dsov-planWbModes", role: "group", "aria-label": t("planWorkbench.modes") },
            h(
              "button",
              { type: "button", className: "dsov-planWbMode", "data-active": mode === "annotate" ? "true" : "false", onClick: () => setMode("annotate") },
              t("planWorkbench.modeAnnotate")
            ),
            h("button", { type: "button", className: "dsov-planWbMode", "data-active": mode === "edit" ? "true" : "false", onClick: () => setMode("edit") }, t("planWorkbench.modeEdit"))
          ),
          identity.kind === "call"
            ? h("button", { type: "button", className: "dsov-headAction", onClick: () => void openOriginal() }, h(IconPlan, { size: 13 }), t("planWorkbench.openOriginal"))
            : null
        ),
        h("div", { className: "dsov-planWbBody" }, mode === "edit" ? editorBody : annotateBody),
        h(
          "div",
          { className: "dsov-planWbFoot" },
          h("span", { className: "dsov-planWbCount" }, t("planWorkbench.count", { n: annotationCount })),
          error !== null ? h("span", { className: "dsov-planWbErr" }, error) : notice !== null ? h("span", { className: "dsov-planWbNotice" }, notice) : null,
          h("button", { type: "button", className: "dsov-planWbPrimary", disabled: canSubmit !== true, onClick: submit }, busy === true ? t("planWorkbench.submitting") : submitLabel),
          h("button", { type: "button", className: "dsov-planWbGhost", onClick: copyFeedback }, t("planWorkbench.copyFeedback"))
        )
      );
    }

    /** Tab chip for one plan workbench: the plan glyph plus the plan title. */
    function PlanTabTitle(props) {
      const t = typeof props.t === "function" ? props.t : translate;
      const info = typeof props.useTabInfo === "function" ? props.useTabInfo() : null;
      const address = info !== null && isRecord(info.tab) ? info.tab.contentId : undefined;
      const key = parsePlanWorkbenchAddress(address);
      const entry = key === undefined ? null : readContextPreview(key);
      const title = entry !== null ? entry.title : t("planWorkbench.tabTitle");
      return h(
        "span",
        { className: "dsov-vikingHead" },
        h("span", { className: "dsov-vikingIcon" }, h(IconPlan, { size: 14 })),
        h("span", { className: "dsov-vikingHeadText" }, h("span", { className: "dsov-vikingName" }, title))
      );
    }

    /* ------------------------------------------------------------------ */
    /* Plugin body                                                         */
    /* ------------------------------------------------------------------ */

    const inject = ["slots", "locale", "sessions", "sidebarRight", "sidebarRightTabs", "uiSession"];

    function apply(ctx) {
      runtime = { ctx, t: ctx.locale.bind(NS) };
      mountDesktopRemote(ctx);
      mountPluginManagerRemote(ctx);

      ctx.effect(() => ctx.locale.register(NS, { zh, en }), "conversation-overview: dictionaries");

      ctx.effect(() => {
        if (typeof document === "undefined") return undefined;
        if (document.querySelector(`style[data-plugin-css="${CSS_TAG}"]`) !== null) return undefined;
        const style = document.createElement("style");
        style.dataset.plugin = "dsh-conversation-overview";
        style.dataset.pluginCss = CSS_TAG;
        style.textContent = CSS;
        document.head.appendChild(style);
        return () => {
          style.remove();
          if (overlayHost !== null && typeof overlayHost.remove === "function") overlayHost.remove();
          overlayHost = null;
        };
      }, "conversation-overview: styles");

      ctx.effect(() => {
        let detached = null;
        let disposed = false;
        let migrated = false;
        const attach = (forms) => {
          if (disposed || !forms || typeof forms.get !== "function") return;
          configFormsRef = forms;
          const form = forms.get(ROW_ID);
          if (!form || typeof form.subscribe !== "function" || typeof form.getSnapshot !== "function") return;
          const pull = () => {
            const snapshot = form.getSnapshot();
            if (!snapshot || snapshot.status !== "ready") return;
            setFormConfig(snapshot.value);
            // Fold a browser-local fallback edit into the profile config once the Host serves the form.
            if (migrated) return;
            const overlay = readOverlay();
            if (overlay === null) return;
            migrated = true;
            if (snapshot.writable === false || typeof form.mutate !== "function") return;
            const host = normalizeConfig(snapshot.value);
            const ops = [];
            for (const field of CONFIG_FIELDS) {
              if (overlay[field] !== host[field]) ops.push({ op: "set", path: [field], value: overlay[field] });
            }
            if (ops.length === 0) {
              clearOverlayConfig();
              return;
            }
            Promise.resolve(form.mutate(ops, snapshot.revision)).then(
              (accepted) => {
                if (accepted === true) clearOverlayConfig();
              },
              () => {}
            );
          };
          detached = form.subscribe(pull);
          pull();
        };
        try {
          const pending = typeof ctx.inject === "function" ? ctx.inject(["configForms"], (deps) => attach(deps ? deps.configForms : undefined)) : null;
          if (pending && typeof pending.catch === "function") pending.catch(() => {});
        } catch (_missingSettings) {
          /* settings domain absent: boot global + local overlay stay authoritative */
        }
        return () => {
          disposed = true;
          configFormsRef = null;
          if (typeof detached === "function") detached();
        };
      }, "conversation-overview: settings sync");

      ctx.effect(() => {
        let disposeView = null;
        let disposeTabType = null;
        let disposeTabBody = null;
        const sync = () => {
          const cfg = configStore.current;
          const wantView = cfg.placement !== "sidebar";
          const wantSide = cfg.placement !== "conversation";
          if (wantView && disposeView === null) {
            disposeView = ctx.slots.inject(
              "conversation.view",
              () =>
                ctx.slots.register(
                  {
                    name: "conversation.view",
                    id: VIEW_ID,
                    order: 5,
                    locale: NS,
                    label: () => runtime.t("view.tab"),
                  },
                  ConversationOverviewView
                )
            );
          } else if (!wantView && disposeView !== null) {
            disposeView();
            disposeView = null;
          }
          if (wantSide && disposeTabType === null) {
            disposeTabType = ctx.sidebarRightTabs.register({
              id: TAB_ID,
              kind: TAB_KIND,
              title: () => runtime.t("panel.title"),
              keepMounted: true,
              guide: [
                {
                  id: "overview",
                  order: 15,
                  title: () => runtime.t("guide.title"),
                  description: () => runtime.t("guide.description"),
                  icon: OverviewGlyph,
                },
              ],
            });
            disposeTabBody = ctx.slots.inject(
              "sidebar.right.pane.tab",
              () =>
                ctx.slots.register(
                  {
                    name: "sidebar.right.pane.tab",
                    key: TAB_ID,
                    locale: NS,
                  },
                  SidebarOverviewBody
                )
            );
          } else if (!wantSide && disposeTabType !== null) {
            if (disposeTabBody !== null) {
              disposeTabBody();
              disposeTabBody = null;
            }
            disposeTabType();
            disposeTabType = null;
          }
        };
        sync();
        configStore.listeners.add(sync);
        return () => {
          configStore.listeners.delete(sync);
          if (disposeView !== null) disposeView();
          if (disposeTabBody !== null) disposeTabBody();
          if (disposeTabType !== null) disposeTabType();
        };
      }, "conversation-overview: surfaces");

      ctx.effect(
        () =>
          ctx.sidebarRightTabs.register({
            id: VIKING_TAB_ID,
            kind: VIKING_TAB_KIND,
            patterns: ["dsh-resource://viking-memory/**"],
            priority: "builtin",
            canOpen: (address) => parseVikingAddress(address) !== undefined,
            title: (address) => {
              const uri = parseVikingAddress(address);
              return uri === undefined ? String(address) : vikingName(uri);
            },
          }),
        "conversation-overview: viking tab type"
      );

      ctx.effect(
        () =>
          ctx.slots.inject(
            "sidebar.right.pane.tab",
            () =>
              ctx.slots.register(
                {
                  name: "sidebar.right.pane.tab",
                  key: VIKING_TAB_ID,
                  locale: NS,
                },
                VikingPreviewBody
              )
          ),
        "conversation-overview: viking tab body"
      );

      ctx.effect(
        () =>
          ctx.sidebarRightTabs.register({
            id: CONTEXT_TAB_ID,
            kind: CONTEXT_TAB_KIND,
            patterns: [`${CONTEXT_ADDRESS_PREFIX}**`],
            priority: "builtin",
            multiple: true,
            canOpen: (address) => parseContextAddress(address) !== undefined,
            title: (address) => {
              const key = parseContextAddress(address);
              if (key === undefined) return String(address);
              const entry = readContextPreview(key);
              return entry !== null ? entry.title : translate("context.tab");
            },
          }),
        "conversation-overview: context tab type"
      );

      ctx.effect(
        () =>
          ctx.slots.inject(
            "sidebar.right.pane.tab",
            () =>
              ctx.slots.register(
                {
                  name: "sidebar.right.pane.tab",
                  key: CONTEXT_TAB_ID,
                  locale: NS,
                },
                ContextPreviewBody
              )
          ),
        "conversation-overview: context tab body"
      );

      ctx.effect(
        () =>
          ctx.slots.inject(
            "sidebar.right.pane.tab.title",
            () =>
              ctx.slots.register(
                {
                  name: "sidebar.right.pane.tab.title",
                  key: CONTEXT_TAB_ID,
                },
                ContextTabTitle
              )
          ),
        "conversation-overview: context tab title"
      );

      ctx.effect(
        () =>
          ctx.sidebarRightTabs.register({
            id: PLAN_TAB_ID,
            kind: PLAN_TAB_KIND,
            patterns: [`${PLAN_ADDRESS_PREFIX}**`],
            priority: "builtin",
            multiple: true,
            canOpen: (address) => parsePlanWorkbenchAddress(address) !== undefined,
            title: (address) => {
              const key = parsePlanWorkbenchAddress(address);
              if (key === undefined) return String(address);
              const entry = readContextPreview(key);
              return entry !== null ? entry.title : translate("planWorkbench.tabTitle");
            },
          }),
        "conversation-overview: plan workbench tab type"
      );

      ctx.effect(
        () =>
          ctx.slots.inject(
            "sidebar.right.pane.tab",
            () =>
              ctx.slots.register(
                {
                  name: "sidebar.right.pane.tab",
                  key: PLAN_TAB_ID,
                  locale: NS,
                },
                PlanWorkbenchBody
              )
          ),
        "conversation-overview: plan workbench tab body"
      );

      ctx.effect(
        () =>
          ctx.slots.inject(
            "sidebar.right.pane.tab.title",
            () => ctx.slots.register({ name: "sidebar.right.pane.tab.title", key: PLAN_TAB_ID }, PlanTabTitle)
          ),
        "conversation-overview: plan workbench tab title"
      );

      /* The shipped plan-review footer keeps 「要求修改」(dismiss) and 「同意执行」;
         this pill opens the annotation workbench, whose submit path feeds the same
         PendingQuestion so the model revises inside the pending turn. */
      ctx.effect(
        () =>
          ctx.slots.inject(
            "conversation.plan-review.actions",
            () =>
              ctx.slots.register(
                {
                  name: "conversation.plan-review.actions",
                  id: PLAN_REVIEW_ACTION_ID,
                  order: 10,
                  locale: NS,
                },
                PlanReviewAnnotateAction
              )
          ),
        "conversation-overview: plan review annotation action"
      );

      ctx.effect(() => {
        if (typeof document === "undefined" || !document.documentElement) return undefined;
        const applyAttr = () => {
          if (typeof document === "undefined" || !document.documentElement) return;
          document.documentElement.dataset.dsovQuicknav = configStore.current.quickNav ? "on" : "off";
        };
        applyAttr();
        configStore.listeners.add(applyAttr);
        return () => {
          configStore.listeners.delete(applyAttr);
          delete document.documentElement.dataset.dsovQuicknav;
        };
      }, "conversation-overview: quick nav");

      /* Quick-nav linkage: give each rail tick a turn-number tooltip and broadcast rail
         clicks so every open overview switches to that turn (gated by quickNavLink). */
      ctx.effect(() => {
        if (typeof document === "undefined" || !document.documentElement) return undefined;
        const RAIL_BUTTON = 'nav[class*="_frame"] button[data-index]';
        const turnOf = (button) => {
          const label = typeof button.getAttribute === "function" ? button.getAttribute("aria-label") || "" : "";
          const match = /(\d+)/.exec(label);
          return match === null ? null : Number.parseInt(match[1], 10);
        };
        const onClick = (event) => {
          if (configStore.current.quickNavLink !== true) return;
          const target = event.target;
          if (target === null || typeof target !== "object" || typeof target.closest !== "function") return;
          const button = target.closest(RAIL_BUTTON);
          if (button === null) return;
          const turn = turnOf(button);
          if (turn === null || !Number.isFinite(turn)) return;
          requestNavScope(`turn:${turn}`);
        };
        let pending = 0;
        const annotate = () => {
          pending = 0;
          if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") return;
          let buttons;
          try {
            buttons = document.querySelectorAll(`${RAIL_BUTTON}[aria-label]`);
          } catch {
            return;
          }
          for (const button of buttons) {
            const label = button.getAttribute("aria-label");
            if (typeof label === "string" && label !== "" && button.getAttribute("title") !== label) button.setAttribute("title", label);
          }
        };
        const schedule = () => {
          if (pending !== 0 || typeof requestAnimationFrame !== "function") return;
          pending = requestAnimationFrame(annotate);
        };
        let observer = null;
        if (typeof MutationObserver === "function") {
          observer = new MutationObserver(schedule);
          try {
            observer.observe(document.documentElement, { childList: true, subtree: true });
          } catch {
            observer = null;
          }
        }
        document.addEventListener("click", onClick, true);
        schedule();
        return () => {
          document.removeEventListener("click", onClick, true);
          if (observer !== null) observer.disconnect();
          if (pending !== 0 && typeof cancelAnimationFrame === "function") cancelAnimationFrame(pending);
        };
      }, "conversation-overview: quick nav link");

      ctx.effect(
        () =>
          ctx.slots.inject(
            "plugins.detail.badge",
            () =>
              ctx.slots.register(
                {
                  name: "plugins.detail.badge",
                  id: "dsov-new-version",
                  order: 100,
                  locale: NS,
                },
                NewVersionBadge
              )
          ),
        "conversation-overview: new version badge"
      );

      ctx.effect(
        () =>
          ctx.slots.inject(
            "plugins.detail.actions",
            () =>
              ctx.slots.register(
                {
                  name: "plugins.detail.actions",
                  id: "dsov-self-update",
                  order: 90,
                  locale: NS,
                },
                SelfUpdateDetailAction
              )
          ),
        "conversation-overview: self update action"
      );

      ctx.effect(
        () =>
          ctx.slots.inject(
            "plugins.row.config",
            () =>
              ctx.slots.register(
                {
                  name: "plugins.row.config",
                  key: ROW_KEY,
                  locale: NS,
                },
                SettingsForm
              )
          ),
        "conversation-overview: settings form"
      );

      ctx.effect(
        () =>
          ctx.slots.inject(
            "settings.section",
            () =>
              ctx.slots.register(
                {
                  name: "settings.section",
                  id: "conversation-overview",
                  order: 90,
                  locale: NS,
                  label: () => runtime.t("settings.nav"),
                },
                SettingsSection
              )
          ),
        "conversation-overview: settings page"
      );
    }

    /** Diagnostics face for offline tests; the runner only reads `inject`/`apply`. */
    const _test = {
      zh,
      en,
      createFolder,
      createSummaryStore,
      foldEvent,
      foldEntry,
      buildState,
      planTodoAttachments,
      mergeGoalState,
      planTokens,
      planActiveAt,
      recentStepWindow,
      stepIdentityOf,
      stepWindowDelta,
      completedStepKeys,
      TAB_KIND,
      liveStepOf,
      liveScopeMatches,
      summarizeTodos,
      finishPlanReviewTab,
      vikingLabel,
      vikingRefKind,
      vikingIsDir,
      normalizeSelection,
      vikingParentUri,
      fetchVikingContent,
      fetchVikingDir,
      rememberContextPreview,
      readContextPreview,
      contextPreviewAddress,
      parseContextAddress,
      mentionsOfUserText,
      mutationPath,
      fileAddressFor,
      contextLabel,
      contextDetail,
      extractVikingUris,
      classifyFileType,
      isChangesSummary,
      artifactRows,
      changesReviewAddress,
      absPath,
      normalizeConfig,
      conclusionAutoOpenKey,
      subagentWorkInScope,
      persistDocPreview,
      readDocPreviewStore,
      DOC_PREVIEW_STORE_KEY,
      setFormConfig,
      setOverlayConfig,
      clearOverlayConfig,
      compareVersions,
      ProgressSection,
      ArtifactsSection,
      ReferencesSection,
      ContextPreviewBody,
      SettingsForm,
      chatMarkdown: ChatMarkdown,
      chatMarkdownProvider: ChatMarkdownProvider,
      openDocLinkedFile,
      openDocExternalLink,
      chatMarkdownLabels,
      StatsBar,
      ArtifactFileMenu,
      OverviewGlyph,
      OverviewContent,
      OverviewSurface,
      SessionRoleBar,
      MarkdownBody,
      mdToHtml,
      Section,
      sectionIntroProps,
      sessionRoleOf,
      canNavigateSession,
      openSessionById,
      openSessionOverview,
      hostService,
      hostSessionRemote,
      mountDesktopRemote,
      mountPluginManagerRemote,
      pluginManagerRemote,
      loadSelfBundle,
      inspectSelfUpdate,
      runSelfUpdate,
      updateCandidateOf,
      isOverviewSubject,
      SelfUpdateButton,
      SelfUpdateDialog,
      SelfUpdateDetailAction,
      SELF_UPDATE_MANUAL_COMMANDS: selfUpdateManualCommands,
      selfUpdateManualCommands,
      selfUpdateProfile,
      desktopCanOpen,
      sessionListRow,
      sessionListStore,
      preferSessionOverview,
      planTitleOf,
      openNativePlan,
      planResourceAddress,
      planWorkbenchIdentity,
      planWorkbenchKey,
      parsePlanWorkbenchKey,
      planWorkbenchAddress,
      parsePlanWorkbenchAddress,
      planSections,
      planSectionQuote,
      sanitizePlanBook,
      readPlanBook,
      writePlanBook,
      buildPlanFeedback,
      findLivePlanReview,
      planDelivery,
      openPlanWorkbench,
      PlanWorkbenchBody,
      PlanReviewAnnotateAction,
      planReviewFooterActions,
      documentAddress,
      openNativeDocument,
      openArtifact,
      ContextTabTitle,
      __setRuntime: (value) => {
        runtime = value;
      },
      OverviewBoundary,
      SettingsForm,
      SettingsSection,
      vikingName,
      vikingAddress,
      parseVikingAddress,
      mdToHtml,
      parseFrontmatter,
      frontmatterTitle,
      vikingSegments,
      formatBytes,
      sortReferences,
      setRefSort,
      getRefSort: () => refSortStore.mode,
      setHideCommonRefs,
      getHideCommonRefs: () => refCommonStore.hidden,
      setRefTypes,
      getRefTypes: () => refTypesStore.kinds,
      refDisplayType,
      stepDetail,
      stepFull,
      stepPurpose,
      groupControlSteps,
      teamStepKey,
      popoverPressStays,
      formatDuration,
      formatDurationPrecise,
      formatTokensCompact,
      formatTokenGroups,
      formatTokensPerSecond,
      cacheHitPercentOf,
      turnDetailRows,
      turnDetailFor,
      turnDetailOf,
      foldTurnMetrics,
      rerunPrompt,
      insertIntoComposer,
      requestNavScope,
      readNavScope: () => ({ rev: navScopeStore.rev, selection: navScopeStore.selection }),
      renderFrontmatterFields,
    };

    return { inject, apply, _test };
  },
});
