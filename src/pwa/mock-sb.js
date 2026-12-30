// Fake Supabase client for the test suites, the crawler and screenshot scripts. Exported as the script text with a
// __SEED__ placeholder: require('./mock-sb.js').replace('__SEED__', () => JSON.stringify(seed)).
// Test switches (set on window in the page):
//   __failNext = true | 'network' | 'jwt' | 'rls'  the next upsert, update or delete fails once with that error
//   __failNext = 503 (any HTTP status number)     the same, as a gateway reply: that status, a non-JSON body and no error
//                                                 code (520 sends an empty body)
//   __offline = true                              every select, upsert, update and delete fails as a network error
//   __delay = ms                                  each upsert or update waits this long before it lands (an upsert also
//                                                 before it fails)
//   __failNext = 'portal'                         a captive portal: status 0 and a JSON parse error (postgrest-js's shape)
//   __failAll = status                            every write fails with that status and a PostgREST code (an outage)
//   __writeN                                      counts write attempts (upsert, update, delete)
//   __failKey = {"coll/id": status}               every write to that row fails with that status and a PostgREST code
//   __readDelay = ms                              each one-row read waits this long
//   __rangeDelay = ms                             the full-table read takes its rows at once and answers this much later
//   __beforeWrite = fn                            called once just before the next upsert or update lands (another
//                                                 writer slipping in between a patch's read and its write); use __bump(k)
//   __ver[k], __bump(k)                           row versions: every write bumps one, as the docs_touch trigger does;
//                                                 update().eq('version', v) changes nothing when the version moved
//   localStorage 'mock-empty' = '1'               the full-table select returns no rows (signed-out RLS)
//   __refreshed                                   counts auth.refreshSession() calls
//   __authHang = true                             auth.getSession() never answers (expired token, no signal)
//   __authDelay = ms                              signInWithPassword waits this long
//   __authEnded = true                            the server ended the sign-in: SIGNED_OUT fires 30 ms after createClient
//                                                 (fp-auth removed then), reads wait 120 ms and return no rows, writes are refused (RLS)
//   __rtStatus(status)                            calls the realtime channel's subscribe callback ('SUBSCRIBED' again = rejoin)
//   navigator.onLine === false                    counts as __offline
// Signing in writes localStorage 'fp-auth' (as supabase-js does); signing out removes it.
function mockSupabase() {
  const LS = localStorage;
  const seed = __SEED__;
  window.__store = JSON.parse(LS.getItem("mock-store") || "null") || seed;
  window.__uploads = [];
  const save = () => LS.setItem("mock-store", JSON.stringify(window.__store));
  const NET = { error: { message: "Failed to fetch" }, data: null };
  const isOff = () => window.__offline || navigator.onLine === false;
  const offline = () => (isOff() ? NET : null);
  const failOnce = () => {
    if (isOff()) return NET;
    const f = window.__authEnded ? "rls" : window.__failNext;
    if (!f) return null;
    window.__failNext = false;
    if (f === "portal")
      return {
        error: {
          message:
            "SyntaxError: Unexpected token '<', \"<html>\" is not valid JSON",
          code: "",
        },
        status: 0,
        data: null,
      };
    if (typeof f === "number")
      return {
        error: {
          message: f === 520 ? "" : "<html><body>Bad gateway</body></html>",
        },
        status: f,
        data: null,
      };
    if (f === "jwt")
      return {
        error: { code: "PGRST301", message: "JWT expired" },
        status: 401,
        data: null,
      };
    if (f === "rls")
      return {
        error: {
          code: "42501",
          message: "new row violates row-level security policy",
        },
        status: 403,
        data: null,
      };
    return NET;
  };
  const failKey = (k) => {
    window.__writeN = (window.__writeN || 0) + 1;
    const st = window.__failAll || (window.__failKey || {})[k];
    return st
      ? {
          error: { code: "XX000", message: "internal error" },
          status: st,
          data: null,
        }
      : null;
  };
  window.__ver = {};
  const ver = (k) => window.__ver[k] || 1;
  window.__bump = (k) => (window.__ver[k] = ver(k) + 1);
  const before = () => {
    const fn = window.__beforeWrite;
    window.__beforeWrite = null;
    if (fn) fn();
  };
  const rows = () =>
    Object.entries(window.__store).map(([k, v]) => {
      const j = k.indexOf("/");
      return { coll: k.slice(0, j), id: k.slice(j + 1), data: v };
    });
  window.supabase = {
    createClient() {
      let sess = JSON.parse(LS.getItem("mock-sess") || "null");
      const cbs = [];
      if (window.__authEnded) {
        sess = null;
        setTimeout(() => {
          LS.removeItem("fp-auth");
          LS.removeItem("mock-sess");
          fire("SIGNED_OUT");
        }, 30);
      }
      const fire = (evt) =>
        cbs.forEach((cb) => {
          try {
            cb(evt, sess);
          } catch (e) {
            console.error(e);
          }
        });
      return {
        auth: {
          getSession: () =>
            window.__authHang
              ? new Promise(() => {})
              : Promise.resolve({ data: { session: sess } }),
          refreshSession: async () => {
            window.__refreshed = (window.__refreshed || 0) + 1;
            setTimeout(() => fire("TOKEN_REFRESHED"), 0);
            return { data: { session: sess }, error: null };
          },
          onAuthStateChange(cb) {
            cbs.push(cb);
            return { data: { subscription: { unsubscribe() {} } } };
          },
          signUp: async () => {
            if (LS.getItem("mock-users"))
              return { error: { message: "Database error saving new user" } };
            LS.setItem("mock-users", "1");
            return { data: {} };
          },
          signInWithPassword: async ({ password }) => {
            if (window.__authDelay)
              await new Promise((r) => setTimeout(r, window.__authDelay));
            if (isOff())
              return {
                error: {
                  name: "AuthRetryableFetchError",
                  message: "Failed to fetch",
                },
              };
            if (password !== "correct-horse-1")
              return { error: { message: "Invalid login credentials" } };
            sess = { user: { id: "u1" } };
            LS.setItem("mock-sess", JSON.stringify(sess));
            LS.setItem("fp-auth", JSON.stringify(sess));
            return { data: { session: sess } };
          },
          // __pwErr = message: updateUser({password}) returns that error; __pwSet holds the last password set
          updateUser: async ({ password }) => {
            if (isOff())
              return {
                error: {
                  name: "AuthRetryableFetchError",
                  message: "Failed to fetch",
                },
              };
            if (window.__pwErr) return { error: { message: window.__pwErr } };
            window.__pwSet = password;
            return { data: { user: sess && sess.user }, error: null };
          },
          signOut: async () => {
            LS.removeItem("mock-sess");
            LS.removeItem("fp-auth");
            sess = null;
            fire("SIGNED_OUT");
          },
        },
        from() {
          return {
            select() {
              const f = {};
              const nf = [];
              const b = {
                neq(k, v) {
                  nf.push([k, v]);
                  return b;
                },
                range: async (a, z) => {
                  if (window.__authEnded)
                    return new Promise((r) =>
                      setTimeout(() => r({ data: [], error: null }), 120),
                    );
                  const res = offline() || {
                    data: LS.getItem("mock-empty")
                      ? []
                      : JSON.parse(
                          JSON.stringify(
                            rows()
                              .filter((r) => !nf.some(([k, v]) => r[k] === v))
                              .slice(a, z + 1),
                          ),
                        ),
                    error: null,
                  };
                  const d = window.__rangeDelay;
                  if (d) await new Promise((r) => setTimeout(r, d));
                  return res;
                },
                eq(k, v) {
                  f[k] = v;
                  return b;
                },
                maybeSingle: async () => {
                  const rd = window.__readDelay;
                  if (rd) await new Promise((r) => setTimeout(r, rd));
                  const o = offline();
                  if (o) return o;
                  const v = window.__store[f.coll + "/" + f.id];
                  return {
                    data:
                      v === undefined
                        ? null
                        : {
                            data: JSON.parse(JSON.stringify(v)),
                            version: ver(f.coll + "/" + f.id),
                          },
                    error: null,
                  };
                },
              };
              return b;
            },
            delete() {
              return {
                match: async (m) => {
                  const e = failOnce() || failKey(m.coll + "/" + m.id);
                  if (e) return e;
                  delete window.__store[m.coll + "/" + m.id];
                  window.__bump(m.coll + "/" + m.id);
                  save();
                  return { error: null };
                },
              };
            },
            upsert(row, opts) {
              const p = (async () => {
                const d = window.__delay;
                if (d) await new Promise((r) => setTimeout(r, d));
                const e = failOnce() || failKey(row.coll + "/" + row.id);
                if (e) return e;
                before();
                const k = row.coll + "/" + row.id;
                if (opts && opts.ignoreDuplicates && k in window.__store)
                  return { data: [], error: null, status: 201 };
                window.__store[k] = JSON.parse(JSON.stringify(row.data));
                window.__bump(k);
                save();
                return { data: [{ id: row.id }], error: null, status: 201 };
              })();
              p.select = () => p;
              return p;
            },
            update(patch) {
              const f = {};
              const b = {
                eq(k, v) {
                  f[k] = v;
                  return b;
                },
                select: async () => {
                  const e = failOnce() || failKey(f.coll + "/" + f.id);
                  if (e) return e;
                  const d = window.__delay;
                  if (d) await new Promise((r) => setTimeout(r, d));
                  before();
                  const k = f.coll + "/" + f.id;
                  if (
                    !(k in window.__store) ||
                    ("version" in f && f.version !== ver(k))
                  )
                    return { data: [], error: null, status: 200 };
                  window.__store[k] = JSON.parse(JSON.stringify(patch.data));
                  window.__bump(k);
                  save();
                  return { data: [{ id: f.id }], error: null, status: 200 };
                },
              };
              return b;
            },
          };
        },
        channel() {
          const ch = {
            on(a, b, cb) {
              window.__rt = cb;
              return ch;
            },
            subscribe(cb) {
              window.__rtStatus = (st) => cb && cb(st);
              setTimeout(() => cb && cb("SUBSCRIBED"), 0);
              return ch;
            },
          };
          return ch;
        },
        storage: {
          from() {
            return {
              upload: async (p, b, o) => {
                window.__uploads.push({ p, type: o.contentType, size: b.size });
                return { error: null };
              },
              createSignedUrl: async () => ({
                data: {
                  signedUrl:
                    "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==",
                },
              }),
            };
          },
        },
      };
    },
  };
}
module.exports = "(" + mockSupabase.toString() + ")();";
