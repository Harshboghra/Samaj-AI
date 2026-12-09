import { parseFeedEntries } from "./parse-feed.ts";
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
