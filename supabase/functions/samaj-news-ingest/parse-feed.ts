import { XMLParser, XMLValidator } from "npm:fast-xml-parser@5.12.1";
import { decodeFeedXml } from "../_shared/feed-xml.js";
import { feedEntries } from "../_shared/pipeline.js";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  removeNSPrefix: true,
  trimValues: true,
});

export function parseFeedEntries(bytes: Uint8Array) {
  const xml = decodeFeedXml(bytes);
  if (XMLValidator.validate(xml) !== true) throw new Error("invalid_feed_xml");
  return feedEntries(parser.parse(xml));
}
