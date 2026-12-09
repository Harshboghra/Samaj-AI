// Only UTF-8 RSS/Atom; reject DTDs before invoking the XML parser.
// Deliberately conservative: a declaration-like string in CDATA is also rejected.
export function decodeFeedXml(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0 || bytes.length > 1000000) throw Error('invalid_feed_size');
  const xml = new TextDecoder('utf-8', {fatal:true}).decode(bytes);
  if (xml.includes('\0') || /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) throw Error('unsupported_feed_declaration');
  const encoding = xml.match(/^\s*<\?xml\s+[^?]*?\bencoding\s*=\s*(['"])([^'"]+)\1/i);
  if (encoding && !/^utf-8$/i.test(encoding[2])) throw Error('unsupported_feed_encoding');
  return xml;
}
