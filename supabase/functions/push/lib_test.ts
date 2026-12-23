// deno test supabase/functions/push/lib_test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import { routeOf, safeEqual, vapidPair } from "./lib.ts";

Deno.test("route is the last path part, trailing slash or not", () => {
  assertEquals(routeOf("/functions/v1/push/vapid"), "vapid");
  assertEquals(routeOf("/functions/v1/push/send/"), "send");
  assertEquals(routeOf("/"), "");
});

Deno.test("a VAPID pair needs both halves", () => {
  assertEquals(vapidPair("pub", "prv"), { publicKey: "pub", privateKey: "prv" });
  assertEquals(vapidPair("pub", null), null);
  assertEquals(vapidPair(null, "prv"), null);
  assertEquals(vapidPair("", "prv"), null);
});

Deno.test("push key compare", () => {
  assert(safeEqual("k1", "k1"));
  assert(!safeEqual("k1", "k2"));
  assert(!safeEqual("", ""));
});
