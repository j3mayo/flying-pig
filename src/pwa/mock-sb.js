// Fake Supabase client for the test suites, the crawler and screenshot scripts. Exported as the script text with a
// __SEED__ placeholder: require('./mock-sb.js').replace('__SEED__', () => JSON.stringify(seed)).
// Test switches (set on window in the page):
//   __failNext = true | 'network' | 'jwt' | 'rls'  the next upsert or delete fails once with that error
//   __offline = true                              every select, upsert and delete fails as a network error
//   __delay = ms                                  each upsert waits this long before it lands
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
              const b = {
                range: async (a, z) =>
                  window.__authEnded
                    ? new Promise((r) =>
                        setTimeout(() => r({ data: [], error: null }), 120),
                      )
                    : offline() || {
                    data: LS.getItem("mock-empty")
                      ? []
                      : rows().slice(a, z + 1),
                    error: null,
                  },
                eq(k, v) {
                  f[k] = v;
                  return b;
                },
                maybeSingle: async () => {
                  const o = offline();
                  if (o) return o;
                  const v = window.__store[f.coll + "/" + f.id];
                  return {
                    data:
                      v === undefined
                        ? null
                        : { data: JSON.parse(JSON.stringify(v)) },
                    error: null,
                  };
                },
              };
              return b;
            },
            delete() {
              return {
                match: async (m) => {
                  const e = failOnce();
                  if (e) return e;
                  delete window.__store[m.coll + "/" + m.id];
                  save();
                  return { error: null };
                },
              };
            },
            upsert: async (row) => {
              const e = failOnce();
              if (e) return e;
              const d = window.__delay;
              if (d) await new Promise((r) => setTimeout(r, d));
              window.__store[row.coll + "/" + row.id] = JSON.parse(
                JSON.stringify(row.data),
              );
              save();
              return { error: null, status: 201 };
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
