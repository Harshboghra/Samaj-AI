import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeFeedXml} from '../supabase/functions/_shared/feed-xml.js';
const b = s => new TextEncoder().encode(s);
test('ordinary RSS and Atom including Gujarati and standard XML entities are preserved',()=>{for(const s of ['<?xml version="1.0" encoding="UTF-8"?><rss><channel><title>સમાચાર &amp; માહિતી</title></channel></rss>','<feed xmlns="http://www.w3.org/2005/Atom"><title>News</title></feed>'])assert.equal(decodeFeedXml(b(s)),s);});
test('DTD and custom entity declarations are held before parsing',()=>{for(const s of ['<!DOCTYPE rss><rss/>','<!ENTITY sample "value"><rss/>','<!doctype rss><rss/>'])assert.throws(()=>decodeFeedXml(b(s)),/unsupported_feed_declaration/);});
test('empty, oversized, invalid UTF-8 and NUL input are rejected',()=>{for(const s of [new Uint8Array(),new Uint8Array(1000001),new Uint8Array([255]),b('<rss>\0</rss>')])assert.throws(()=>decodeFeedXml(s));});
test('non UTF-8 XML declaration fails closed',()=>assert.throws(()=>decodeFeedXml(b('<?xml version="1.0" encoding="UTF-16"?><rss/>')),/unsupported_feed_encoding/));
