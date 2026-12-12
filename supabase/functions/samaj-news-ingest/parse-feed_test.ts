import { parseFeedEntries } from "./parse-feed.ts";
import {fetchCatalogFeed} from "../_shared/primary-document.js";
import assert from "node:assert/strict";

const bytes = (xml: string) => new TextEncoder().encode(xml);

Deno.test("RSS preserves Gujarati and standard entities", () => {
  const [entry] = parseFeedEntries(bytes("<rss><channel><item><title>સોનું &amp; ચાંદી</title></item></channel></rss>"));
  assert.equal(entry.title, "સોનું & ચાંદી");
});

Deno.test("Atom preserves alternate link attributes", () => {
  const [entry] = parseFeedEntries(bytes('<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>ગુજરાતી</title><link rel="alternate" href="https://example.org/article"/></entry></feed>'));
  assert.equal(entry.link["@href"], "https://example.org/article");
});

Deno.test("invalid feed data is held", () => {
  assert.throws(() => parseFeedEntries(bytes("<rss><channel></rss>")), /invalid_feed_xml/);
  assert.throws(() => parseFeedEntries(bytes("<!DOCTYPE rss><rss/>")), /unsupported_feed_declaration/);
  assert.throws(() => parseFeedEntries(new Uint8Array([255])));
});

Deno.test("feed follows approved HTTPS redirects using the same deadline", async () => {
  const requests: string[] = [];
  const signals = new Set<AbortSignal>();
  const feed = await fetchCatalogFeed("https://fixture.invalid/feed", ["rss.fixture.invalid"], (url, init) => {
    assert.ok(init?.signal);
    assert.equal(init.redirect, "manual");
    signals.add(init.signal);
    requests.push(String(url));
    if (requests.length === 1) return Promise.resolve(Response.redirect("https://rss.fixture.invalid/current", 302));
    return Promise.resolve(new Response("<rss><channel><item><title>પરીક્ષણ</title></item></channel></rss>"));
  });
  assert.deepEqual(requests, ["https://fixture.invalid/feed", "https://rss.fixture.invalid/current"]);
  assert.equal(signals.size, 1);
  assert.equal(parseFeedEntries(new Uint8Array(await feed.arrayBuffer()))[0].title, "પરીક્ષણ");
});

Deno.test("feed stops at an unapproved redirect without contacting its destination", async () => {
  let calls = 0;
  await assert.rejects(fetchCatalogFeed("https://fixture.invalid/feed", [], () => {
    calls++;
    return Promise.resolve(Response.redirect("https://unlisted.invalid/feed", 301));
  }), /feed_host_not_allowed/);
  assert.equal(calls, 1);
});
