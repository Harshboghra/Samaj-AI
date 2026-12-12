// Compare retained, published topic snapshots. A missing entry is not a retraction.
const changeKinds = new Set(['new_fact', 'correction', 'policy_change', 'major_decision', 'minor_update']);

function validDate(value) {
  return typeof value === 'string' && value.trim() !== '' && Number.isFinite(Date.parse(value));
}

function safeSource(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : null;
  } catch { return null; }
}

function entries(snapshot, now) {
  const result = new Map();
  if (!Array.isArray(snapshot.developments)) return null;
  for (const item of snapshot.developments) {
    if (!item || !Number.isSafeInteger(item.article_id) || item.article_id <= 0 ||
        typeof item.summary !== 'string' || !item.summary.trim() ||
        !validDate(item.source_date) || Date.parse(item.source_date) > Date.parse(snapshot.created_at) ||
        Date.parse(item.source_date) > now || !safeSource(item.source_url) || result.has(item.article_id)) {
      return null; // Do not infer a change from an invalid or ambiguous snapshot.
    }
    result.set(item.article_id, {
      articleId: item.article_id, summary: item.summary.trim(),
      sourceUrl: safeSource(item.source_url), sourceDate: item.source_date,
      changeKind: changeKinds.has(item.change) ? item.change : null
    });
  }
  return result;
}

export function compareTopicVersions(versions, topic, now = Date.now()) {
  if (!Array.isArray(versions) || !topic || !Number.isFinite(now)) return null;
  const eligible = versions.filter(v => v && v.topic_slug === topic &&
    Number.isSafeInteger(v.version) && v.version > 0 && validDate(v.created_at) &&
    Date.parse(v.created_at) <= now).sort((a, b) => b.version - a.version);
  const latest = eligible[0], previous = eligible[1];
  // Do not compare across missing versions, duplicates or reversed publication time.
  if (!latest || !previous || latest.version !== previous.version + 1 ||
      eligible.filter(v => v.version === latest.version || v.version === previous.version).length !== 2 ||
      Date.parse(latest.created_at) <= Date.parse(previous.created_at)) return null;
  const before = entries(previous, now), after = entries(latest, now);
  if (!before || !after || !before.size || !after.size) return null;
  const changes = [...after.values()].flatMap(item => {
    const old = before.get(item.articleId);
    if (!old) return [{ ...item, type: 'added' }];
    if (old.summary !== item.summary || old.sourceUrl !== item.sourceUrl ||
        Date.parse(old.sourceDate) !== Date.parse(item.sourceDate) ||
        old.changeKind !== item.changeKind) return [{ ...item, type: 'revised' }];
    return [];
  }).sort((a, b) => Date.parse(b.sourceDate) - Date.parse(a.sourceDate) || b.articleId - a.articleId);
  return { latestVersion: latest.version, previousVersion: previous.version,
    latestAt: latest.created_at, previousAt: previous.created_at, changes };
}
